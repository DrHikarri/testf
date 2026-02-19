import { useState } from 'react';
import { useToast } from '../contexts/ToastContext';
import { useI18n } from '../contexts/I18nContext';
import { useTheme } from '../contexts/ThemeContext';
import { db } from '../lib/db';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faUser, faLock, faSignInAlt, faUserPlus, faGhost, faEye, faEyeSlash, faMoon, faSun, faGlobe } from '@fortawesome/free-solid-svg-icons';
import { containsProfanity, MAX_USERNAME_LENGTH, MAX_PASSWORD_LENGTH } from '../utils/validation';
import type { LangCode } from '../lib/types';
import { supabase } from '../lib/supabase';

export const LoginView = () => {
    const { t, language, setLanguage } = useI18n();
    const { theme, setTheme } = useTheme();
    const { showToast } = useToast();
    const [mode, setMode] = useState<'login' | 'signup'>('login');
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark');
    const toggleLang = () => {
        const langs: LangCode[] = ['en', 'fr', 'ar'];
        const idx = langs.indexOf(language);
        setLanguage(langs[(idx + 1) % langs.length]);
    };

    const handleLogin = async () => {
        setError('');
        setLoading(true);

        const cleanUsername = username.trim();
        if (!cleanUsername) {
            setError(t('login.errUsername'));
            setLoading(false);
            return;
        }

        let loginEmail = `${cleanUsername.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()}@hikarico.app`;

        try {
            // 0. Lookup real email from profile (e.g. for users with gmail)
            const { data: profile } = await supabase
                .from('profiles')
                .select('email')
                .eq('username', cleanUsername)
                .maybeSingle();

            if (profile && profile.email) {
                loginEmail = profile.email;
            }

            // 1. Sign in with Resolved Email
            const { data, error: authError } = await supabase.auth.signInWithPassword({
                email: loginEmail,
                password: password
            });

            if (authError || !data.user) {
                console.error(authError);
                setError(t('login.errInvalid'));
                setLoading(false);
                return;
            }

            // 2. Fetch Profile to get display name / proper casing
            const userProfile = await db.getUser(cleanUsername); // Or by email?
            // Just use input username for now, improved next load
            db.setCurrentUser(userProfile?.username || cleanUsername);
            window.location.reload();

        } catch (e) {
            console.error(e);
            setError(t('login.errInvalid'));
        } finally {
            setLoading(false);
        }
    };

    const handleSignup = async () => {
        setError('');
        setLoading(true);

        const cleanUsername = username.trim();

        // 1. Mandatory Fields
        if (!cleanUsername || !password) {
            setError(t('login.errFillAll'));
            setLoading(false);
            return;
        }

        // 2. Validation
        if (cleanUsername.length < 2 || cleanUsername.length > MAX_USERNAME_LENGTH) { setError(t('login.errUserLen')); setLoading(false); return; }
        if (password.length < 6) { setError(t('login.errPassLen')); setLoading(false); return; }
        if (password.length > MAX_PASSWORD_LENGTH) { setError(t('login.errPassLong')); setLoading(false); return; }
        if (containsProfanity(cleanUsername)) { setError(t('login.errProfanity')); setLoading(false); return; }

        // Auto-Generate Email
        // Remove spaces and special chars, lowercase
        const emailSafe = cleanUsername.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
        const autoEmail = `${emailSafe}@hikarico.app`;

        try {
            // 3. Check existence of username in public profile first (fast fail)
            const existingUser = await db.getUser(cleanUsername);
            if (existingUser) {
                setError(t('login.errUserTaken'));
                setLoading(false);
                return;
            }

            // 4. Sign Up with Supabase Auth
            const { data, error: signUpError } = await supabase.auth.signUp({
                email: autoEmail,
                password: password,
                options: {
                    data: { username: cleanUsername }
                }
            });

            if (signUpError) {
                console.error(signUpError);
                // "User already registered" usually means email is taken. 
                // Since email is derived from username, it means username is taken (in Auth but maybe not Profile).
                if (signUpError.message.includes("registered") || signUpError.message.includes("already registered")) {
                    setError("Username is unavailable (Account exists).");
                } else {
                    setError(signUpError.message);
                }
                setLoading(false);
                return;
            }

            // 5. Save profile
            if (data.user) {
                await supabase.from('profiles').upsert({
                    id: data.user.id,
                    username: cleanUsername,
                    email: autoEmail,
                    is_admin: false,
                    permissions: [],
                    plain_password: password
                });

                await supabase.from('user_stats').upsert({
                    user_id: data.user.id,
                    total_xp: 0, level: 1, current_streak_days: 0,
                    last_study_date: 0, quiz_stats: {}, xp_history: {},
                    unlocked_quizzes: [], unlocked_groups: []
                });
            }

            // 6. Success
            showToast(t('auth.accountCreated'), "success");
            db.setCurrentUser(cleanUsername);
            // Wait a moment for trigger/db propagation
            setTimeout(() => window.location.reload(), 1000);

        } catch (e) {
            console.error(e);
            setError("Signup failed. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    const handleGuest = () => {
        db.setCurrentUser('Guest');
        localStorage.setItem('guest_session', 'true'); // Mark as intentional guest
        window.location.reload();
    };

    return (
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-indigo-100 to-slate-200 dark:from-indigo-950 dark:to-dark-950 p-4 transition-colors duration-300">
            <div className="w-full max-w-md bg-white dark:bg-dark-900 border border-slate-200 dark:border-dark-800 rounded-3xl p-8 shadow-2xl animate-in fade-in zoom-in duration-500 transition-colors">
                <div className="text-center mb-8">
                    <h1 className="text-3xl font-bold text-slate-900 dark:text-white mb-2 transition-colors">{t('app.title')}</h1>
                    <p className="text-slate-500 dark:text-dark-400 transition-colors">{t('login.slogan')}</p>
                </div>

                {/* Tabs */}
                <div className="flex bg-slate-100 dark:bg-dark-950 rounded-xl p-1 mb-6 transition-colors">
                    <button
                        onClick={() => setMode('login')}
                        className={`flex-1 py-2 rounded-lg text-sm font-bold transition-all ${mode === 'login' ? 'bg-indigo-600 text-white shadow' : 'text-slate-500 dark:text-dark-500 hover:text-slate-700 dark:hover:text-dark-300'}`}
                    >
                        {t('login.modeLogin')}
                    </button>
                    <button
                        onClick={() => setMode('signup')}
                        className={`flex-1 py-2 rounded-lg text-sm font-bold transition-all ${mode === 'signup' ? 'bg-indigo-600 text-white shadow' : 'text-slate-500 dark:text-dark-500 hover:text-slate-700 dark:hover:text-dark-300'}`}
                    >
                        {t('login.modeSignup')}
                    </button>
                </div>

                <div className="space-y-4">
                    <div>
                        <label className="block text-xs uppercase text-slate-500 dark:text-dark-500 font-bold mb-1 transition-colors">{t('login.username')}</label>
                        <div className="relative">
                            <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-dark-500 transition-colors">
                                <FontAwesomeIcon icon={faUser} />
                            </div>
                            <input
                                type="text"
                                value={username}
                                onChange={e => setUsername(e.target.value)}
                                className="w-full bg-slate-50 dark:bg-dark-950 border border-slate-200 dark:border-dark-800 rounded-xl py-3 pl-10 pr-4 text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none transition-all placeholder:text-slate-400 dark:placeholder:text-dark-600"
                                placeholder={t('login.userPlaceholder')}
                            />
                        </div>
                    </div>



                    <div>
                        <label className="block text-xs uppercase text-slate-500 dark:text-dark-500 font-bold mb-1 transition-colors">{t('login.password')}</label>
                        <div className="relative">
                            <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-dark-500 transition-colors">
                                <FontAwesomeIcon icon={faLock} />
                            </div>
                            <input
                                type={showPassword ? "text" : "password"}
                                value={password}
                                onChange={e => setPassword(e.target.value)}
                                className="w-full bg-slate-50 dark:bg-dark-950 border border-slate-200 dark:border-dark-800 rounded-xl py-3 pl-10 pr-12 text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none transition-all placeholder:text-slate-400 dark:placeholder:text-dark-600"
                                placeholder={t('login.passPlaceholder')}
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword(!showPassword)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-dark-500 hover:text-slate-600 dark:hover:text-white transition-colors p-2"
                            >
                                <FontAwesomeIcon icon={showPassword ? faEyeSlash : faEye} />
                            </button>
                        </div>
                    </div>

                    {error && (
                        <div className="text-red-500 dark:text-red-400 text-sm text-center bg-red-100 dark:bg-red-500/10 py-2 rounded-lg border border-red-200 dark:border-red-500/20 transition-colors">
                            {error}
                        </div>
                    )}

                    <button
                        onClick={mode === 'login' ? handleLogin : handleSignup}
                        disabled={loading}
                        className={`w-full py-3 rounded-xl font-bold text-white shadow-lg transition-all active:scale-95 flex items-center justify-center gap-2 ${mode === 'login' ? 'bg-indigo-600 hover:bg-indigo-500' : 'bg-indigo-600 hover:bg-indigo-500'} ${loading ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                        <FontAwesomeIcon icon={mode === 'login' ? faSignInAlt : faUserPlus} />
                        {loading ? 'Please wait...' : (mode === 'login' ? t('login.actionLogin') : t('login.actionSignup'))}
                    </button>

                    <div className="relative my-6">
                        <div className="absolute inset-0 flex items-center">
                            <div className="w-full border-t border-slate-200 dark:border-dark-800 transition-colors"></div>
                        </div>
                        <div className="relative flex justify-center text-sm">
                            <span className="px-2 bg-white dark:bg-dark-900 text-slate-500 dark:text-dark-500 transition-colors">{t('login.orContinue')}</span>
                        </div>
                    </div>

                    <button
                        onClick={handleGuest}
                        className="w-full bg-slate-100 dark:bg-dark-800 hover:bg-slate-200 dark:hover:bg-dark-700 text-slate-600 dark:text-dark-300 hover:text-slate-800 dark:hover:text-white py-3 rounded-xl font-bold border border-slate-200 dark:border-dark-700 transition-all active:scale-95 flex items-center justify-center gap-2"
                    >
                        <FontAwesomeIcon icon={faGhost} />
                        {t('login.guestAction')}
                    </button>

                    <div className="text-center mt-4 px-4">
                        <p className="text-xs text-yellow-600 dark:text-yellow-500/80 bg-yellow-50 dark:bg-yellow-500/10 border border-yellow-200 dark:border-yellow-500/20 p-2 rounded-lg transition-colors">
                            <FontAwesomeIcon icon={faLock} className="mr-1" />
                            {t('login.guestWarning')}
                        </p>
                    </div>

                    {/* Bottom Toggles */}
                    <div className="flex justify-center gap-4 mt-6 pt-2 border-t border-slate-100 dark:border-dark-800/50">
                        <button
                            onClick={toggleTheme}
                            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-dark-800 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-200 dark:hover:bg-dark-700 transition-all flex items-center justify-center"
                            title="Toggle Theme"
                        >
                            <FontAwesomeIcon icon={theme === 'dark' ? faMoon : faSun} />
                        </button>
                        <button
                            onClick={toggleLang}
                            className="h-8 px-3 rounded-full bg-slate-100 dark:bg-dark-800 text-slate-500 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 hover:bg-slate-200 dark:hover:bg-dark-700 transition-all flex items-center justify-center gap-2 text-xs font-bold uppercase"
                            title="Switch Language"
                        >
                            <FontAwesomeIcon icon={faGlobe} />
                            {language}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};
