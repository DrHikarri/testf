import { useState, useEffect } from 'react';
import { useRouter } from '../contexts/RouterContext';
import { useI18n } from '../contexts/I18nContext';
import { db } from '../lib/db';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faLock, faArrowLeft, faEye, faEyeSlash } from '@fortawesome/free-solid-svg-icons';

export const AdminLoginView = () => {
    const { navigate } = useRouter();
    const { t } = useI18n();
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState(false);
    const [storedAdminPass, setStoredAdminPass] = useState('HikariFrench2026');

    useEffect(() => {
        db.getSettings().then(s => {
            if (s.adminPassword) setStoredAdminPass(s.adminPassword);
        });
    }, []);

    const handleUnlock = () => {
        if (password === storedAdminPass) {
            const expiresAt = Date.now() + 20 * 60 * 1000;
            localStorage.setItem('admin_session', expiresAt.toString());
            navigate('adminDashboard');
        } else {
            setError(true);
            setPassword('');
        }
    };

    return (
        <div className="flex flex-col items-center justify-center min-h-[70vh] animate-in fade-in zoom-in duration-500">
            <div className="w-full max-w-md bg-dark-900 border border-dark-800 p-8 rounded-3xl shadow-2xl">
                <div className="flex justify-center mb-8">
                    <div className="w-20 h-20 bg-dark-800 rounded-full flex items-center justify-center text-primary-500 text-3xl shadow-inner border border-dark-700">
                        <FontAwesomeIcon icon={faLock} />
                    </div>
                </div>

                <h2 className="text-3xl font-bold text-white text-center mb-2">
                    {t('admin.unlock_title') || "Admin Access"}
                </h2>

                <p className="text-center text-dark-200 mb-8">
                    {t('admin.unlock_desc') || "Enter security key to manage content."}
                </p>

                <div className="space-y-4">
                    <div className="relative">
                        <input
                            type={showPassword ? "text" : "password"}
                            value={password}
                            onChange={(e) => { setPassword(e.target.value); setError(false); }}
                            placeholder={t('admin.securityKeyPlaceholder') || "Hikari Security Key"}
                            className="w-full px-5 py-4 rounded-xl border border-dark-700 bg-dark-950 text-white placeholder-dark-500 focus:ring-2 focus:ring-primary-500 focus:border-transparent focus:outline-none transition-all pr-12"
                            onKeyDown={(e) => e.key === 'Enter' && handleUnlock()}
                        />
                        <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-4 top-1/2 -translate-y-1/2 text-dark-400 hover:text-white transition-colors"
                        >
                            <FontAwesomeIcon icon={showPassword ? faEyeSlash : faEye} />
                        </button>

                        {error && (
                            <p className="absolute -bottom-6 left-0 right-0 text-red-500 text-xs text-center font-bold animate-pulse">
                                {t('admin.accessDenied') || "Access Denied: Incorrect Key"}
                            </p>
                        )}
                    </div>

                    <div className="pt-4 flex gap-4">
                        <button
                            onClick={() => navigate('dashboard')}
                            className="flex-1 py-3 px-4 rounded-xl border border-dark-700 text-dark-200 hover:bg-dark-800 hover:text-white font-bold transition-colors"
                        >
                            <FontAwesomeIcon icon={faArrowLeft} className="mr-2" />
                            {t('action.back') || "Back"}
                        </button>

                        <button
                            onClick={handleUnlock}
                            className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-primary-600 to-secondary-600 hover:from-primary-500 hover:to-secondary-500 text-white font-bold shadow-lg shadow-primary-900/50 active:scale-95 transition-all"
                        >
                            {t('action.unlock') || "Unlock"}
                        </button>
                    </div>
                </div>
            </div>

        </div>
    );
};
