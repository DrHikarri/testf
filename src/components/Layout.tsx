import React, { useEffect, useState } from 'react';
import { db } from '../lib/db';
import { useRouter } from '../contexts/RouterContext';
import { useI18n } from '../contexts/I18nContext';
import { useTheme } from '../contexts/ThemeContext';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faHome, faBook, faCog, faLock, faGraduationCap, faMoon, faSun, faGlobe, faTrash, faUser } from '@fortawesome/free-solid-svg-icons';
import { ConfirmModal } from '../components/ConfirmModal';
import type { ViewState } from '../lib/types';
import clsx from 'clsx';

export const Layout = ({ children }: { children: React.ReactNode }) => {
    const { t, dir, language, setLanguage } = useI18n();
    const { currentView, navigate } = useRouter();
    const { theme, setTheme } = useTheme();

    // Navigation Confirm State
    const [isExitConfirmOpen, setIsExitConfirmOpen] = useState(false);
    const [pendingView, setPendingView] = useState<ViewState | null>(null);

    // Admin & Permissions Check
    const [isAdmin, setIsAdmin] = useState(false);
    const [permissions, setPermissions] = useState<string[]>([]);

    useEffect(() => {
        const checkAuth = async () => {
            let adminStatus = false;
            let currentPermissions: string[] = [];

            const username = db.getCurrentUser();
            if (username && username !== 'Guest') {
                const user = await db.getUser(username);
                if (user) {
                    adminStatus = !!user.isAdmin;
                    currentPermissions = user.permissions || [];
                }
            }

            // Check for legacy Admin Session (from AdminLoginView unlock)
            const adminSession = localStorage.getItem('admin_session');
            if (adminSession) {
                if (parseInt(adminSession) > Date.now()) {
                    adminStatus = true;
                    // Grant critical permissions to session-based admin
                    if (!currentPermissions.includes('create_quiz')) currentPermissions.push('create_quiz');
                    if (!currentPermissions.includes('delete_users')) currentPermissions.push('delete_users');
                } else {
                    localStorage.removeItem('admin_session'); // Expired
                }
            }

            setIsAdmin(adminStatus);
            setPermissions(currentPermissions);
        };
        checkAuth();
    }, [currentView]);

    // To make this cleaner, let's use a hook or read from localStorage if we cached permissions?
    // BETTER IDEA: Just use the `db` import to check permissions.
    // I need to add `import { db } from '../lib/db';`

    const handleNavigation = (view: ViewState) => {
        if (currentView === 'practice' && view !== 'practice') {
            setPendingView(view);
            setIsExitConfirmOpen(true);
        } else {
            navigate(view);
        }
    };

    const confirmExit = () => {
        if (pendingView) {
            navigate(pendingView);
        }
        setIsExitConfirmOpen(false);
        setPendingView(null);
    };

    const cancelExit = () => {
        setIsExitConfirmOpen(false);
        setPendingView(null);
    };

    // Sidebar Nav Item
    const NavItem = ({ view, icon, label, hidden = false }: { view: any; icon: any; label: string, hidden?: boolean }) => {
        if (hidden) return null;

        const isActive = currentView === view;
        return (
            <button
                onClick={() => handleNavigation(view)}
                className={clsx(
                    "flex items-center gap-4 w-full px-5 py-3.5 transition-all duration-300 group relative rounded-2xl mx-auto",
                    isActive
                        ? "glass-button border-primary-500/30 text-white shadow-lg shadow-primary-500/10"
                        : "text-slate-400 hover:text-white hover:bg-white/5"
                )}
            >
                <div className={clsx(
                    "w-8 h-8 flex items-center justify-center rounded-xl transition-all shadow-inner",
                    isActive ? "bg-primary-500 text-white shadow-primary-600/50" : "bg-white/5 group-hover:bg-white/10"
                )}>
                    <FontAwesomeIcon icon={icon} className="text-sm" />
                </div>
                <span className={clsx("font-medium tracking-wide text-sm", isActive ? "text-white" : "text-slate-400 group-hover:text-slate-200")}>{label}</span>

                {isActive && (
                    <div className="absolute right-4 w-2 h-2 rounded-full bg-primary-400 shadow-[0_0_10px_rgba(167,139,250,0.8)] animate-pulse" />
                )}
            </button>
        );
    }

    const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark');
    const toggleLang = () => {
        const langs = ['en', 'fr', 'ar'];
        const idx = langs.indexOf(language);
        setLanguage(langs[(idx + 1) % langs.length] as any);
    };

    return (
        <div className="flex h-screen bg-transparent text-slate-200 font-sans overflow-hidden" dir={dir}>
            <div className="bg-mesh" /> {/* Global Animated Background */}

            {/* Sidebar (Desktop) - Modern Floating Glass Panel */}
            <aside className="w-72 flex-none hidden md:flex flex-col z-20 m-4 rounded-3xl glass-panel relative overflow-hidden transition-all duration-300">
                {/* Logo Area */}
                <div className="p-8 pb-6 relative z-10">
                    <div className="flex items-center gap-4">
                        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-primary-500 to-secondary-500 flex items-center justify-center text-white shadow-lg shadow-primary-500/20 animate-pulse-glow">
                            <FontAwesomeIcon icon={faBook} className="text-xl" />
                        </div>
                        <div>
                            <h1 className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-400 tracking-tight">
                                {t('app.title')}
                            </h1>
                            <div className="text-[10px] text-slate-400 font-bold tracking-[0.2em] uppercase">{t('app.slogan')}</div>
                        </div>
                    </div>
                </div>

                {/* Nav Links */}
                <nav className="flex-1 px-4 space-y-2 py-4 overflow-y-auto custom-scrollbar relative z-10">
                    <NavItem view="dashboard" icon={faHome} label={t('nav.dashboard')} />
                    <NavItem view="library" icon={faGraduationCap} label={t('nav.practice')} />
                    <NavItem view="study" icon={faBook} label={t('nav.study')} />
                    <NavItem view="translator" icon={faGlobe} label={t('nav.translator') || "Translator"} />


                    {/* Admin Only Tabs */}
                    <div className="px-4 py-2 mt-4 mb-2">
                        {/* Spacer or Label if needed */}
                    </div>

                    {(isAdmin || permissions.includes('create_quiz')) && (
                        <NavItem view="adminDashboard" icon={faBook} label={t('nav.create_quiz') || "Create Quiz"} hidden={!isAdmin && !permissions.includes('create_quiz')} />
                    )}

                    {(isAdmin || permissions.includes('view_users_tab')) && (
                        <NavItem view="adminUsers" icon={faUser} label={t('nav.users') || "Users"} />
                    )}

                    {isAdmin && (
                        <>
                            <NavItem view="trash" icon={faTrash} label={t('nav.trash') || "Trash"} />
                            <NavItem view="settings" icon={faCog} label={t('nav.settings')} />
                        </>
                    )}
                </nav>

                {/* Global Toggles in Sidebar Footer */}
                <div className="p-4 mt-auto relative z-10 bg-black/20 backdrop-blur-md m-2 rounded-2xl border border-white/5">
                    <div className="flex gap-2 mb-4">
                        <button
                            onClick={toggleTheme}
                            className="flex-1 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-all flex items-center justify-center gap-2 text-xs font-bold border border-white/5"
                        >
                            <FontAwesomeIcon icon={theme === 'dark' ? faMoon : faSun} />
                            {theme === 'dark' ? t('theme.dark') : t('theme.light')}
                        </button>
                        <button
                            onClick={toggleLang}
                            className="flex-1 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-all flex items-center justify-center gap-2 text-xs font-bold uppercase border border-white/5"
                        >
                            <FontAwesomeIcon icon={faGlobe} />
                            {language}
                        </button>
                    </div>

                    {/* Footer Version & Admin Access */}
                    <div className="text-center flex items-center justify-between px-2 text-slate-500">
                        <div className="text-[10px] uppercase tracking-widest font-mono">v1.2.0</div>
                        {!isAdmin && (
                            <button
                                onClick={() => handleNavigation('adminLogin')}
                                className="text-[10px] text-slate-500 hover:text-white transition-colors flex items-center gap-1.5 uppercase font-bold tracking-wider hover:bg-white/5 px-2 py-1 rounded-lg"
                                title="Admin Access"
                            >
                                <FontAwesomeIcon icon={faLock} className="text-xs" />
                                <span>{t('nav.admin_access') || "Admin"}</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* Decorative Glow behind sidebar */}
                <div className="absolute top-0 left-0 w-full h-full bg-gradient-to-b from-primary-500/5 to-transparent pointer-events-none" />
            </aside>

            {/* Main Content */}
            <main className="flex-1 relative overflow-hidden flex flex-col transition-all duration-300 m-4 rounded-3xl glass shadow-2xl">
                {/* Mobile Header (Visible only on small screens) */}
                <header className="md:hidden flex items-center justify-between p-4 glass-panel border-b border-white/5 rounded-t-3xl z-50">
                    <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary-500 to-secondary-500 flex items-center justify-center text-white shadow-lg">
                            <FontAwesomeIcon icon={faBook} className="text-xs" />
                        </div>
                        <h1 className="text-lg font-bold text-white">{t('app.title')}</h1>
                    </div>
                    <div className="flex gap-2">
                        <button onClick={toggleTheme} className="w-8 h-8 rounded-full bg-white/5 text-white flex items-center justify-center border border-white/10"><FontAwesomeIcon icon={theme === 'dark' ? faMoon : faSun} /></button>
                        <button onClick={toggleLang} className="w-8 h-8 rounded-full bg-white/5 text-white flex items-center justify-center uppercase text-xs font-bold border border-white/10">{language}</button>
                    </div>
                </header>

                <div className="flex-1 overflow-y-auto custom-scrollbar relative">
                    <div className="max-w-6xl mx-auto p-6 md:p-8 pb-32">
                        {children}
                    </div>
                </div>

                {/* Mobile Bottom Nav - Glassmorphism */}
                <nav className="md:hidden fixed bottom-4 left-4 right-4 glass-panel rounded-2xl flex justify-around p-2 z-50 shadow-2xl">
                    <button onClick={() => handleNavigation('dashboard')} className={clsx("p-3 rounded-xl transition-all", currentView === 'dashboard' ? "text-white bg-primary-500/20 shadow-lg shadow-primary-500/10" : "text-slate-400")}><FontAwesomeIcon icon={faHome} /></button>
                    <button onClick={() => handleNavigation('library')} className={clsx("p-3 rounded-xl transition-all", currentView === 'library' ? "text-white bg-primary-500/20 shadow-lg shadow-primary-500/10" : "text-slate-400")}><FontAwesomeIcon icon={faGraduationCap} /></button>
                    <button onClick={() => handleNavigation('translator')} className={clsx("p-3 rounded-xl transition-all", currentView === 'translator' ? "text-white bg-primary-500/20 shadow-lg shadow-primary-500/10" : "text-slate-400")}><FontAwesomeIcon icon={faGlobe} /></button>
                    {isAdmin && (
                        <button onClick={() => handleNavigation('settings')} className={clsx("p-3 rounded-xl transition-all", currentView === 'settings' ? "text-white bg-primary-500/20 shadow-lg shadow-primary-500/10" : "text-slate-400")}><FontAwesomeIcon icon={faCog} /></button>
                    )}
                </nav>
            </main>

            <ConfirmModal
                isOpen={isExitConfirmOpen}
                title={t('runner.exitConfirmTitle') || "Quit Practice?"}
                message={t('runner.exitConfirmMsg') || "You are currently in a practice session. Leaving now will end the current session. Are you sure?"}
                onConfirm={confirmExit}
                onCancel={cancelExit}
                confirmText={t('action.quit') || "Quit Session"}
                cancelText={t('action.stay') || "Stay"}
            />
        </div>
    );
};
