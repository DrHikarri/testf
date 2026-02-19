import { useEffect, useState } from 'react';
import { useRouter } from '../contexts/RouterContext';
import { useI18n } from '../contexts/I18nContext';
import { db } from '../lib/db';
import { sessionManager } from '../lib/storage';
import type { UserStats, Quiz, UserProfile } from '../lib/types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faFire, faTrophy, faPlay, faBolt, faBullseye, faLayerGroup, faChartLine, faSignOutAlt, faLock, faTrash, faEye, faEyeSlash, faCheckCircle, faExclamationCircle, faTimes } from '@fortawesome/free-solid-svg-icons';
import { ActivityChart } from '../components/ActivityChart';

// Audio sounds for feedback
import { playSuccess, playError } from '../lib/audio';

// --- SessionStorage helpers (shared with Practice/Study tabs) ---
const SESSION_KEY = 'hikari_unlocked_groups';
const getSessionUnlockedGroups = (): string[] => {
    try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || '[]'); } catch { return []; }
};
const addSessionUnlockedGroup = (groupId: string) => {
    const current = getSessionUnlockedGroups();
    if (!current.includes(groupId)) {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify([...current, groupId]));
    }
};

export const DashboardView = () => {
    const { navigate } = useRouter();
    const { t, formatNumber } = useI18n();

    // User State
    const [currentUser] = useState(db.getCurrentUser());

    // Data State
    const [stats, setStats] = useState<UserStats | null>(null);
    const [resumeQuiz, setResumeQuiz] = useState<Quiz | null>(null);
    const [groupProgress, setGroupProgress] = useState<Record<string, { total: number, played: number }>>({});
    const [userLeaderboard, setUserLeaderboard] = useState<{ username: string; xp: number; level: number; streak: number }[]>([]);
    const [globalAccuracy, setGlobalAccuracy] = useState(0);

    // UI State
    const [isProfileOpen, setIsProfileOpen] = useState(false);
    const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
    const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
    const [newPassword, setNewPassword] = useState('');
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [notification, setNotification] = useState<{ show: boolean; message: string; type: 'success' | 'error' } | null>(null);

    // Group Lock State
    const [isGroupPasswordModalOpen, setIsGroupPasswordModalOpen] = useState(false);
    const [groupToUnlock, setGroupToUnlock] = useState<string | null>(null);
    const [groupPasswordInput, setGroupPasswordInput] = useState('');
    const [groupPasswordError, setGroupPasswordError] = useState('');
    const [showGroupPassword, setShowGroupPassword] = useState(false);
    const [pendingGroupUnlockQuiz, setPendingGroupUnlockQuiz] = useState<{ id: string, type: 'new' | 'resume' } | null>(null);

    // Profile Visibility State
    const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
    const [showPlainPassword, setShowPlainPassword] = useState(false);


    useEffect(() => {
        const loadData = async () => {
            const s = await db.getStats();
            setStats(s);

            if (currentUser) {
                const p = await db.getUser(currentUser);
                if (p) setUserProfile(p);
            }

            // Calculate Group Progress
            const allQuizzes = await db.getAllQuizzes();
            const progress: Record<string, { total: number, played: number }> = {};

            allQuizzes.forEach(q => {
                const gName = q.group || 'General';
                if (!progress[gName]) progress[gName] = { total: 0, played: 0 };
                progress[gName].total++;
                if (s.quizStats[q.id]?.timesPlayed > 0) {
                    progress[gName].played++;
                }
            });
            setGroupProgress(progress);

            // Calculate Global Accuracy
            let totalAccuracy = 0;
            let quizzesPlayed = 0;
            Object.values(s.quizStats).forEach(stat => {
                if (stat.timesPlayed > 0) {
                    totalAccuracy += stat.lastScore;
                    quizzesPlayed++;
                }
            });
            const avgAccuracy = quizzesPlayed > 0 ? Math.round(totalAccuracy / quizzesPlayed) : 0;
            setGlobalAccuracy(avgAccuracy);

            // Recent Activity logic removed as recentQuizzes is unused
            // const playedQuizzes = allQuizzes.filter(q => s.quizStats[q.id]);
            // playedQuizzes.sort((a, b) => (s.quizStats[b.id].lastPlayedAt || 0) - (s.quizStats[a.id].lastPlayedAt || 0));
            // setRecentQuizzes(playedQuizzes.slice(0, 3));

            // Leaderboard (All Users)
            const leaderboard = await db.getAllUserStats();
            setUserLeaderboard(leaderboard);
        };
        loadData();
    }, []);

    // Get Resume Quiz
    useEffect(() => {
        const allSessions = sessionManager.getAllSessions();
        if (allSessions.length > 0) {
            const lastSession = allSessions.sort((a, b) => b.lastActiveAt - a.lastActiveAt)[0];
            if (lastSession) {
                db.getQuiz(lastSession.quizId).then(q => {
                    if (q) setResumeQuiz(q);
                });
            }
        }
    }, [stats]);


    const checkGroupLock = async (quizId: string): Promise<boolean> => {
        const quiz = await db.getQuiz(quizId);
        if (!quiz || !quiz.group) return true;

        const group = await db.getGroup(quiz.group);
        if (!group || !group.password) return true;

        // Check sessionStorage first (shared with Practice/Study tabs)
        if (getSessionUnlockedGroups().includes(quiz.group)) return true;

        const stats = await db.getStats();
        if (stats.unlockedGroups && stats.unlockedGroups.includes(quiz.group)) return true;

        setGroupToUnlock(quiz.group);
        // We are only resuming from Dashboard usually
        setPendingGroupUnlockQuiz({ id: quizId, type: 'resume' });
        setIsGroupPasswordModalOpen(true);
        setGroupPasswordInput('');
        setGroupPasswordError('');
        setShowGroupPassword(false);
        return false;
    };


    const handleGroupUnlock = async () => {
        if (!groupToUnlock) return;
        const group = await db.getGroup(groupToUnlock);
        if (!group || group.password !== groupPasswordInput) {
            setGroupPasswordError(t('runner.incorrectPassword'));
            playError();
            return;
        }

        // 1. Save to sessionStorage immediately (shared across all tabs)
        addSessionUnlockedGroup(groupToUnlock);

        // 2. Persist to Supabase
        const stats = await db.getStats();
        if (!stats.unlockedGroups) stats.unlockedGroups = [];
        if (!stats.unlockedGroups.includes(groupToUnlock)) {
            stats.unlockedGroups.push(groupToUnlock);
            await db.saveStats(stats);
        }
        setStats(stats);

        playSuccess();
        setIsGroupPasswordModalOpen(false);
        setPendingGroupUnlockQuiz(null);

        // Resume if pending
        if (pendingGroupUnlockQuiz) {
            navigate('practice', { quizId: pendingGroupUnlockQuiz.id, mode: pendingGroupUnlockQuiz.type });
        }
    };


    const handleResume = async () => {
        if (resumeQuiz) {
            // Check Lock
            const isUnlocked = await checkGroupLock(resumeQuiz.id);
            if (isUnlocked) {
                navigate('practice', { quizId: resumeQuiz.id, mode: 'resume' });
            }
        }
    };

    // ... existing helpers ...

    const showNotification = (message: string, type: 'success' | 'error') => {
        setNotification({ show: true, message, type });
        setTimeout(() => setNotification(null), 3000);
    };

    const handleDeleteAccount = async () => {
        if (!currentUser) return;
        await db.deleteUser(currentUser);
        await db.signOut(); // Ensure session is cleared
        db.setCurrentUser('');
        window.location.reload();
    };

    const handleSavePassword = async () => {
        if (!newPassword || newPassword.length < 6) {
            showNotification("Password must be at least 6 characters.", 'error');
            return;
        }
        try {
            const user = await db.getUser(currentUser);
            if (user) {
                // updateUser now calls supabase.auth.updateUser() to change the real password
                await db.updateUser({ ...user, passwordHash: newPassword });
                setIsChangePasswordOpen(false);
                setNewPassword('');
                showNotification("Password updated successfully!", 'success');
            }
        } catch (e: any) {
            showNotification(e?.message || "Failed to update password.", 'error');
        }
    };

    // Activity Data
    const activityData = stats?.xpHistory || {};

    // My Groups derivation
    const myGroups = Object.entries(groupProgress).map(([name, p]) => ({
        id: name,
        name: name,
        progress: Math.round((p.played / p.total) * 100) || 0
    })).filter(g => g.progress > 0);


    // Leaderboard Logic
    const sortedLeaderboard = userLeaderboard; // Already sorted
    const top5 = sortedLeaderboard.slice(0, 5);
    const userRankIndex = sortedLeaderboard.findIndex(u => u.username === currentUser);
    const showUserFooter = userRankIndex >= 5;

    return (
        <div className="space-y-4 md:space-y-8 animate-in fade-in duration-500 pb-12">
            {/* Header with Profile */}
            <div className="flex justify-between items-center">
                <h1 className="text-2xl font-bold text-white hidden md:block">{t('app.title')}</h1>
                <div className="flex items-center gap-3 ml-auto">
                    <div className="relative">
                        <button
                            onClick={() => setIsProfileOpen(!isProfileOpen)}
                            className="flex items-center gap-2 bg-dark-800 hover:bg-dark-700 px-2 md:px-4 py-2 rounded-full border border-dark-700 transition-colors"
                        >
                            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary-500 to-secondary-500 flex items-center justify-center text-white font-bold text-sm flex-shrink-0">
                                {currentUser.charAt(0).toUpperCase()}
                            </div>
                            <span className="text-white font-medium hidden md:inline">{currentUser}</span>
                        </button>

                        {/* Desktop dropdown */}
                        {isProfileOpen && (
                            <div className="hidden md:block absolute right-0 top-full mt-2 w-72 bg-dark-900 border border-dark-700 rounded-2xl shadow-2xl z-50 p-4 animate-in zoom-in-95 duration-200">
                                <h3 className="text-dark-200 text-xs uppercase font-bold mb-3">{t('profile.account')}</h3>
                                <div className="text-white text-sm mb-4">
                                    {t('profile.loggedInAs')} <span className="font-bold text-primary-400">{currentUser}</span>
                                </div>

                                {currentUser !== 'Guest' && (
                                    <div className="bg-white/5 rounded-xl p-3 mb-6 border border-white/5">
                                        <div className="text-[10px] uppercase text-slate-500 font-bold mb-1">{t('profile.password')}</div>
                                        <div className="flex items-center justify-between">
                                            <span className="font-mono text-sm tracking-widest text-white/90">
                                                {showPlainPassword ? (userProfile?.plainPassword || t('profile.notSynced')) : "••••••••"}
                                            </span>
                                            <button
                                                onClick={() => setShowPlainPassword(!showPlainPassword)}
                                                className="text-slate-400 hover:text-white transition-colors p-1"
                                            >
                                                <FontAwesomeIcon icon={showPlainPassword ? faEyeSlash : faEye} className="text-xs" />
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {currentUser !== 'Guest' && (
                                    <>
                                        <button
                                            onClick={() => {
                                                setIsProfileOpen(false);
                                                setNewPassword('');
                                                setIsChangePasswordOpen(true);
                                            }}
                                            className="w-full bg-dark-800 hover:bg-dark-700 text-white text-sm font-bold py-3 rounded-xl mb-3 transition-colors flex items-center justify-center gap-2"
                                        >
                                            <FontAwesomeIcon icon={faLock} />
                                            {t('profile.changePassword')}
                                        </button>
                                        <button
                                            onClick={() => {
                                                setIsProfileOpen(false);
                                                setIsDeleteConfirmOpen(true);
                                            }}
                                            className="w-full bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-400 text-sm font-bold py-3 rounded-xl mb-3 transition-colors flex items-center justify-center gap-2"
                                        >
                                            <FontAwesomeIcon icon={faTrash} />
                                            {t('profile.deleteAccount')}
                                        </button>
                                    </>
                                )}
                                <button
                                    onClick={async () => {
                                        await db.signOut();
                                        window.location.reload();
                                    }}
                                    className="w-full bg-dark-800 hover:bg-dark-700 text-white text-sm font-bold py-3 rounded-xl transition-colors flex items-center justify-center gap-2"
                                >
                                    <FontAwesomeIcon icon={faSignOutAlt} />
                                    {t('profile.logout')}
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Mobile bottom-sheet profile panel */}
                    {isProfileOpen && (
                        <div className="md:hidden fixed inset-0 z-[200] flex flex-col justify-end animate-in fade-in duration-200">
                            {/* Backdrop */}
                            <div
                                className="absolute inset-0 bg-black/70 backdrop-blur-sm"
                                onClick={() => setIsProfileOpen(false)}
                            />
                            {/* Sheet */}
                            <div className="relative bg-dark-900 border-t border-dark-700 rounded-t-3xl p-6 pb-10 space-y-3 animate-in slide-in-from-bottom-8 duration-300 shadow-2xl">
                                {/* Handle bar */}
                                <div className="w-10 h-1 bg-dark-600 rounded-full mx-auto mb-4" />

                                {/* User info */}
                                <div className="flex items-center gap-4 mb-4 p-3 bg-white/5 rounded-2xl border border-white/5">
                                    <div className="w-12 h-12 rounded-full bg-gradient-to-br from-primary-500 to-secondary-500 flex items-center justify-center text-white font-black text-xl flex-shrink-0">
                                        {currentUser.charAt(0).toUpperCase()}
                                    </div>
                                    <div className="min-w-0">
                                        <div className="font-bold text-white text-base truncate">{currentUser}</div>
                                        <div className="text-xs text-slate-400">{t('profile.loggedInAs').replace(':', '')}</div>
                                    </div>
                                </div>

                                {currentUser !== 'Guest' && (
                                    <div className="bg-white/5 rounded-2xl p-4 border border-white/5">
                                        <div className="text-[10px] uppercase text-slate-500 font-bold mb-2">{t('profile.password')}</div>
                                        <div className="flex items-center justify-between">
                                            <span className="font-mono text-base tracking-widest text-white/90">
                                                {showPlainPassword ? (userProfile?.plainPassword || t('profile.notSynced')) : "••••••••"}
                                            </span>
                                            <button
                                                onClick={() => setShowPlainPassword(!showPlainPassword)}
                                                className="text-slate-400 hover:text-white transition-colors w-10 h-10 flex items-center justify-center rounded-xl hover:bg-white/10"
                                            >
                                                <FontAwesomeIcon icon={showPlainPassword ? faEyeSlash : faEye} />
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {currentUser !== 'Guest' && (
                                    <>
                                        <button
                                            onClick={() => {
                                                setIsProfileOpen(false);
                                                setNewPassword('');
                                                setIsChangePasswordOpen(true);
                                            }}
                                            className="w-full bg-dark-800 active:bg-dark-700 text-white text-sm font-bold py-4 rounded-2xl transition-colors flex items-center justify-center gap-3 border border-white/5"
                                        >
                                            <FontAwesomeIcon icon={faLock} />
                                            {t('profile.changePassword')}
                                        </button>
                                        <button
                                            onClick={() => {
                                                setIsProfileOpen(false);
                                                setIsDeleteConfirmOpen(true);
                                            }}
                                            className="w-full bg-red-500/10 active:bg-red-500/20 border border-red-500/20 text-red-400 text-sm font-bold py-4 rounded-2xl transition-colors flex items-center justify-center gap-3"
                                        >
                                            <FontAwesomeIcon icon={faTrash} />
                                            {t('profile.deleteAccount')}
                                        </button>
                                    </>
                                )}
                                <button
                                    onClick={async () => {
                                        await db.signOut();
                                        window.location.reload();
                                    }}
                                    className="w-full bg-dark-800 active:bg-dark-700 text-white text-sm font-bold py-4 rounded-2xl transition-colors flex items-center justify-center gap-3 border border-white/5"
                                >
                                    <FontAwesomeIcon icon={faSignOutAlt} />
                                    {t('profile.logout')}
                                </button>

                                <button
                                    onClick={() => setIsProfileOpen(false)}
                                    className="w-full py-4 rounded-2xl font-bold text-slate-500 text-sm active:bg-white/5 transition-colors"
                                >
                                    {t('action.cancel')}
                                </button>
                            </div>
                        </div>
                    )}

                    <button
                        onClick={async () => {
                            await db.signOut();
                            window.location.reload();
                        }}
                        className="text-dark-400 hover:text-white transition-colors p-2"
                        title="Logout"
                    >
                        <FontAwesomeIcon icon={faSignOutAlt} />
                    </button>
                </div>
            </div>

            {/* Welcome Section */}
            <div className="relative overflow-hidden bg-gradient-to-br from-indigo-900 to-purple-900 rounded-2xl md:rounded-3xl p-5 md:p-8 shadow-2xl border border-white/5">
                <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 md:gap-6">
                    <div className="flex-1 min-w-0">
                        <h1 className="text-2xl md:text-5xl font-bold text-white mb-2 md:mb-4 leading-tight">
                            {t('dashboard.welcome')}, <span className="text-transparent bg-clip-text bg-gradient-to-r from-pink-400 to-purple-400">{currentUser}</span>!
                        </h1>
                        <p className="text-indigo-200 text-sm md:text-lg mb-4 md:mb-6 max-w-lg">
                            {t('dashboard.streakMsg')} <span className="font-bold text-white bg-white/20 px-1.5 py-0.5 rounded text-sm">{formatNumber(stats?.currentStreakDays || 0)} {t('dashboard.streakDays')}</span>.
                            {t('dashboard.momentum')}
                        </p>

                        {resumeQuiz ? (
                            <button
                                onClick={handleResume}
                                className="bg-white text-indigo-900 px-5 md:px-8 py-2.5 md:py-3 rounded-xl font-bold text-sm md:text-lg shadow-[0_0_20px_rgba(255,255,255,0.3)] hover:shadow-[0_0_30px_rgba(255,255,255,0.5)] hover:scale-105 transition-all flex items-center gap-2 md:gap-3 animate-pulse"
                            >
                                <FontAwesomeIcon icon={faPlay} />
                                {t('dashboard.continue')}
                            </button>
                        ) : (
                            <button
                                onClick={() => navigate('library')}
                                className="bg-white text-indigo-900 px-5 md:px-8 py-2.5 md:py-3 rounded-xl font-bold text-sm md:text-lg shadow-lg hover:shadow-xl hover:scale-105 transition-all flex items-center gap-2 md:gap-3"
                            >
                                <FontAwesomeIcon icon={faPlay} />
                                {t('dashboard.startNew')}
                            </button>
                        )}
                    </div>
                </div>

                <div className="absolute top-0 right-0 w-[300px] md:w-[500px] h-[300px] md:h-[500px] bg-purple-500/20 blur-[80px] md:blur-[120px] rounded-full mix-blend-screen pointer-events-none" />
                <div className="absolute bottom-0 left-0 w-[200px] md:w-[400px] h-[200px] md:h-[400px] bg-indigo-500/20 blur-[60px] md:blur-[100px] rounded-full mix-blend-screen pointer-events-none" />
            </div>

            {/* Stats Grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-6">
                <div className="glass-card p-3 md:p-6 flex flex-col items-center justify-center text-center group hover:bg-amber-500/10 hover:border-amber-500/20">
                    <div className="w-9 h-9 md:w-12 md:h-12 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center text-lg md:text-2xl mb-2 md:mb-3 group-hover:scale-110 transition-transform shadow-lg shadow-amber-500/10">
                        <FontAwesomeIcon icon={faFire} />
                    </div>
                    <div className="text-xl md:text-2xl font-bold text-white mb-0.5 md:mb-1 group-hover:text-amber-400 transition-colors">{stats?.currentStreakDays || 0}</div>
                    <div className="text-[10px] md:text-xs font-bold text-slate-500 uppercase tracking-widest">{t('dashboard.dayStreak')}</div>
                </div>
                <div className="glass-card p-3 md:p-6 flex flex-col items-center justify-center text-center group hover:bg-yellow-500/10 hover:border-yellow-500/20">
                    <div className="w-9 h-9 md:w-12 md:h-12 rounded-full bg-yellow-500/20 text-yellow-400 flex items-center justify-center text-lg md:text-2xl mb-2 md:mb-3 group-hover:scale-110 transition-transform shadow-lg shadow-yellow-500/10">
                        <FontAwesomeIcon icon={faTrophy} />
                    </div>
                    <div className="text-xl md:text-2xl font-bold text-white mb-0.5 md:mb-1 group-hover:text-yellow-400 transition-colors">{formatNumber(stats?.totalXP || 0)}</div>
                    <div className="text-[10px] md:text-xs font-bold text-slate-500 uppercase tracking-widest">{t('dashboard.totalXP')}</div>
                </div>
                <div className="glass-card p-3 md:p-6 flex flex-col items-center justify-center text-center group hover:bg-blue-500/10 hover:border-blue-500/20">
                    <div className="w-9 h-9 md:w-12 md:h-12 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center text-lg md:text-2xl mb-2 md:mb-3 group-hover:scale-110 transition-transform shadow-lg shadow-blue-500/10">
                        <FontAwesomeIcon icon={faBullseye} />
                    </div>
                    <div className="text-xl md:text-2xl font-bold text-white mb-0.5 md:mb-1 group-hover:text-blue-400 transition-colors">{globalAccuracy}%</div>
                    <div className="text-[10px] md:text-xs font-bold text-slate-500 uppercase tracking-widest">{t('dashboard.accuracy')}</div>
                </div>
                <div className="glass-card p-3 md:p-6 flex flex-col items-center justify-center text-center group hover:bg-purple-500/10 hover:border-purple-500/20">
                    <div className="w-9 h-9 md:w-12 md:h-12 rounded-full bg-purple-500/20 text-purple-400 flex items-center justify-center text-lg md:text-2xl mb-2 md:mb-3 group-hover:scale-110 transition-transform shadow-lg shadow-purple-500/10">
                        <FontAwesomeIcon icon={faBolt} />
                    </div>
                    <div className="text-xl md:text-2xl font-bold text-white mb-0.5 md:mb-1 group-hover:text-purple-400 transition-colors">{stats?.level || 1}</div>
                    <div className="text-[10px] md:text-xs font-bold text-slate-500 uppercase tracking-widest">{t('dashboard.level')}</div>
                </div>
            </div>

            {/* Dashboard Content Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-6">
                {/* Main: Activity & Groups */}
                <div className="lg:col-span-2 space-y-4 md:space-y-6">
                    {/* Activity Chart */}
                    <div className="glass-card p-4 md:p-8">
                        <div className="flex items-center justify-between mb-4 md:mb-8">
                            <h2 className="text-base md:text-xl font-bold text-white flex items-center gap-2 md:gap-3">
                                <span className="w-7 h-7 md:w-8 md:h-8 rounded-lg bg-blue-500/20 text-blue-400 flex items-center justify-center text-sm"><FontAwesomeIcon icon={faChartLine} /></span>
                                {t('dashboard.activityHistory')}
                            </h2>
                            <div className="text-[10px] md:text-xs font-bold text-slate-500 bg-slate-800/50 px-2 md:px-3 py-1 rounded-full">{t('dashboard.lastDays', { count: 14 })}</div>
                        </div>
                        <div className="h-44 md:h-64 w-full">
                            <ActivityChart data={activityData} />
                        </div>
                    </div>

                    {/* My Groups */}
                    <div className="glass-card p-4 md:p-8">
                        <div className="flex items-center justify-between mb-4 md:mb-6">
                            <h2 className="text-base md:text-xl font-bold text-white flex items-center gap-2 md:gap-3">
                                <span className="w-7 h-7 md:w-8 md:h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-sm"><FontAwesomeIcon icon={faLayerGroup} /></span>
                                {t('dashboard.myGroups')}
                            </h2>
                        </div>

                        {myGroups.length > 0 ? (
                            <div className="max-h-80 overflow-y-auto custom-scrollbar pr-2 -mr-2">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    {myGroups.map(group => (
                                        <div key={group.id} className="bg-slate-800/40 border border-white/5 rounded-2xl p-4 hover:bg-slate-800/60 transition-colors cursor-pointer group">
                                            <div className="flex justify-between items-start mb-3">
                                                <h3 className="font-bold text-white group-hover:text-primary-400 transition-colors text-sm break-words">{group.name}</h3>
                                                <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 px-2 py-1 rounded shrink-0 ml-2">{group.progress}%</span>
                                            </div>
                                            <div className="w-full bg-slate-700/50 h-2 rounded-full overflow-hidden">
                                                <div className="bg-gradient-to-r from-emerald-400 to-teal-400 h-full rounded-full" style={{ width: `${group.progress}%` }}></div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ) : (
                            <div className="text-center py-12 bg-slate-800/20 rounded-2xl border border-dashed border-slate-700">
                                <div className="text-slate-500 mb-2">{t('dashboard.noGroups')}</div>
                                <button onClick={() => navigate('library')} className="text-primary-400 text-sm font-bold hover:text-primary-300">{t('dashboard.browseLibrary')} &rarr;</button>
                            </div>
                        )}
                    </div>
                </div>

                {/* Sidebar: Leaderboard */}
                <div className="space-y-4 md:space-y-6">
                    <div className="glass-card p-4 md:p-8 h-full">
                        <div className="flex items-center justify-between mb-4 md:mb-6">
                            <h2 className="text-base md:text-xl font-bold text-white flex items-center gap-2 md:gap-3">
                                <span className="w-7 h-7 md:w-8 md:h-8 rounded-lg bg-yellow-500/20 text-yellow-400 flex items-center justify-center text-sm"><FontAwesomeIcon icon={faTrophy} /></span>
                                {t('dashboard.topLearners')}
                            </h2>
                        </div>

                        <div className="space-y-4">
                            {top5.length === 0 ? (
                                <div className="text-center py-8 text-slate-500 text-sm">
                                    <FontAwesomeIcon icon={faTrophy} className="text-3xl mb-3 opacity-20 block mx-auto" />
                                    No learners yet. Complete a quiz to appear here!
                                </div>
                            ) : top5.map((user, index) => (
                                <div key={user.username} className="flex items-center justify-between p-3 rounded-xl hover:bg-white/5 transition-colors group">
                                    <div className="flex items-center gap-4">
                                        <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm ${index === 0 ? 'bg-yellow-500 text-white shadow-lg shadow-yellow-500/20' :
                                            index === 1 ? 'bg-slate-400 text-slate-900' :
                                                index === 2 ? 'bg-amber-700 text-amber-100' :
                                                    'bg-slate-800 text-slate-500'
                                            }`}>
                                            {index + 1}
                                        </div>
                                        <div>
                                            <div className="font-bold text-white group-hover:text-primary-400 transition-colors flex items-center gap-2">
                                                {user.username}
                                                {user.username === currentUser && <span className="text-[10px] bg-primary-500/20 text-primary-400 px-1.5 py-0.5 rounded font-bold">{t('dashboard.you')}</span>}
                                            </div>
                                            <div className="text-xs text-slate-400 font-medium flex items-center gap-2">
                                                <span className="text-purple-400">Lvl {user.level}</span>
                                                <span className="text-slate-600">•</span>
                                                <span className="text-amber-500 flex items-center gap-1"><FontAwesomeIcon icon={faFire} className="text-[10px]" /> {user.streak}</span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="font-mono font-bold text-yellow-500 text-right">
                                        {formatNumber(user.xp || 0)} <span className="text-[10px] text-slate-600 uppercase">XP</span>
                                    </div>
                                </div>
                            ))}

                            {/* Show Current User (if not in top 5) */}
                            {showUserFooter && (() => {
                                const user = sortedLeaderboard[userRankIndex];
                                if (!user) return null;
                                return (
                                    <>
                                        <div className="flex justify-center text-slate-700 my-1 text-xs font-bold tracking-[0.2em] opacity-50">
                                            • • •
                                        </div>
                                        <div className="flex items-center justify-between p-3 rounded-xl bg-primary-500/10 border border-primary-500/30 group relative overflow-hidden">
                                            {/* Highlight Glow */}
                                            <div className="absolute inset-0 bg-primary-500/5 animate-pulse pointer-events-none" />

                                            <div className="flex items-center gap-4 relative z-10">
                                                <div className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm bg-primary-600 text-white shadow-lg shadow-primary-500/20">
                                                    {userRankIndex + 1}
                                                </div>
                                                <div>
                                                    <div className="font-bold text-white group-hover:text-primary-400 transition-colors flex items-center gap-2">
                                                        {user.username}
                                                        <span className="text-[10px] bg-primary-400/20 text-primary-300 px-1.5 py-0.5 rounded font-bold">{t('dashboard.you')}</span>
                                                    </div>
                                                    <div className="text-xs text-slate-400 font-medium flex items-center gap-2">
                                                        <span className="text-purple-300">Lvl {user.level}</span>
                                                        <span className="text-slate-500">•</span>
                                                        <span className="text-amber-400 flex items-center gap-1"><FontAwesomeIcon icon={faFire} className="text-[10px]" /> {user.streak}</span>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="font-mono font-bold text-yellow-500 relative z-10 text-right">
                                                {formatNumber(user.xp || 0)} <span className="text-[10px] text-slate-600 uppercase">XP</span>
                                            </div>
                                        </div>
                                    </>
                                );
                            })()}
                        </div>
                    </div>
                </div>
            </div>

            {/* Change Password Modal */}
            {isChangePasswordOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-200">
                    <div className="glass-panel border-white/10 rounded-3xl p-8 w-full max-w-sm shadow-2xl scale-100 animate-in zoom-in-95 duration-200">
                        <h3 className="text-2xl font-bold text-white mb-6 flex items-center gap-3">
                            <span className="w-10 h-10 rounded-xl bg-primary-500/20 text-primary-400 flex items-center justify-center"><FontAwesomeIcon icon={faLock} /></span>
                            {t('profile.changePassword')}
                        </h3>

                        <div className="space-y-5 mb-8">
                            <div>
                                <label className="block text-xs uppercase text-slate-400 font-bold mb-2 tracking-wider">{t('profile.newPassword')}</label>
                                <div className="relative">
                                    <input
                                        type={showNewPassword ? "text" : "password"}
                                        value={newPassword}
                                        onChange={(e) => setNewPassword(e.target.value)}
                                        className="w-full glass-input rounded-xl py-3 pl-4 pr-12 text-sm"
                                        placeholder={t('profile.enterPassword')}
                                        autoFocus
                                    />
                                    <button
                                        onClick={() => setShowNewPassword(!showNewPassword)}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/5"
                                        type="button"
                                    >
                                        <FontAwesomeIcon icon={showNewPassword ? faEyeSlash : faEye} />
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div className="flex gap-4">
                            <button
                                onClick={() => setIsChangePasswordOpen(false)}
                                className="flex-1 py-3 rounded-xl font-bold text-slate-400 hover:text-white hover:bg-white/5 transition-all"
                            >
                                {t('action.cancel')}
                            </button>
                            <button
                                onClick={handleSavePassword}
                                className="flex-1 py-3 rounded-xl font-bold text-white bg-gradient-to-r from-primary-600 to-primary-500 hover:from-primary-500 hover:to-primary-400 shadow-lg shadow-primary-500/25 active:scale-95 transition-all"
                            >
                                {t('action.update')}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Delete Account Confirmation Modal */}
            {isDeleteConfirmOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
                    <div className="glass-panel border-red-500/20 rounded-3xl p-8 w-full max-w-sm shadow-2xl scale-100 animate-in zoom-in-95 duration-200 text-center relative overflow-hidden">

                        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-red-500 via-rose-500 to-red-500"></div>

                        <div className="w-20 h-20 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-6 text-red-500 text-3xl border border-red-500/20 shadow-[0_0_30px_rgba(239,68,68,0.2)]">
                            <FontAwesomeIcon icon={faTrash} />
                        </div>
                        <h3 className="text-2xl font-bold text-white mb-3">{t('profile.deleteAccountConfirmTitle')}</h3>
                        <p className="text-slate-400 text-sm mb-8 leading-relaxed">
                            {t('profile.deleteAccountConfirmMsg')} <br />
                            <span className="text-red-400 font-bold bg-red-500/10 px-2 py-1 rounded mt-2 inline-block">{t('profile.deleteAccountWarning')}</span>
                        </p>

                        <div className="flex gap-4">
                            <button
                                onClick={() => setIsDeleteConfirmOpen(false)}
                                className="flex-1 py-3 rounded-xl font-bold text-slate-400 hover:bg-white/5 transition-colors"
                            >
                                {t('action.cancel')}
                            </button>
                            <button
                                onClick={handleDeleteAccount}
                                className="flex-1 py-3 rounded-xl font-bold text-white bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 shadow-lg shadow-red-500/25 active:scale-95 transition-all"
                            >
                                {t('action.confirmDelete')}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modern Notification Widget */}
            {notification && notification.show && (
                <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[100] animate-in slide-in-from-top-4 fade-in duration-300">
                    <div className={`pl-4 pr-6 py-3 rounded-2xl shadow-2xl flex items-center gap-4 border glass-panel ${notification.type === 'success' ? 'border-emerald-500/30 text-emerald-400 shadow-emerald-500/10' : 'border-red-500/30 text-red-400 shadow-red-500/10'}`}>
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center ${notification.type === 'success' ? 'bg-emerald-500/20' : 'bg-red-500/20'}`}>
                            <FontAwesomeIcon icon={notification.type === 'success' ? faCheckCircle : faExclamationCircle} />
                        </div>
                        <span className="font-bold text-sm text-white">{notification.message}</span>
                    </div>
                </div>
            )}
            {/* Group Unlock Modal */}
            {isGroupPasswordModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
                    <div className="glass-panel border-white/10 rounded-3xl p-8 w-full max-w-md shadow-2xl scale-100 animate-in zoom-in-95 duration-200">
                        <div className="mb-6 flex justify-center">
                            <div className="w-20 h-20 rounded-full bg-primary-500/10 flex items-center justify-center text-primary-400 text-3xl border border-primary-500/20 shadow-[0_0_30px_rgba(139,92,246,0.2)]">
                                <FontAwesomeIcon icon={faLock} />
                            </div>
                        </div>

                        <h3 className="text-2xl font-black text-white mb-2 text-center tracking-tight">{t('runner.groupLocked')}</h3>
                        <p className="text-slate-400 text-center mb-8">
                            {t('runner.enterGroupPassword', { group: groupToUnlock || '' })}
                        </p>

                        <div className="mb-8">
                            <div className="relative">
                                <input
                                    type={showGroupPassword ? "text" : "password"}
                                    value={groupPasswordInput}
                                    onChange={(e) => {
                                        setGroupPasswordInput(e.target.value);
                                        setGroupPasswordError('');
                                    }}
                                    onKeyDown={(e) => e.key === 'Enter' && handleGroupUnlock()}
                                    className="w-full text-center text-3xl font-black tracking-[0.5em] p-4 rounded-2xl glass-input focus:ring-0 focus:border-primary-500 border-2"
                                    placeholder="••••••"
                                    autoFocus
                                />
                                <button
                                    onClick={() => setShowGroupPassword(!showGroupPassword)}
                                    className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white transition-colors"
                                    tabIndex={-1}
                                >
                                    <FontAwesomeIcon icon={showGroupPassword ? faEyeSlash : faEye} />
                                </button>
                            </div>
                            {groupPasswordError && (
                                <p className="text-red-400 text-sm font-bold mt-3 text-center animate-in slide-in-from-top-1 bg-red-500/10 py-1 px-3 rounded-lg inline-block w-full border border-red-500/20">
                                    <FontAwesomeIcon icon={faTimes} className="mr-2" />
                                    {groupPasswordError}
                                </p>
                            )}
                        </div>

                        <div className="flex gap-4">
                            <button
                                onClick={() => {
                                    setIsGroupPasswordModalOpen(false);
                                    setPendingGroupUnlockQuiz(null);
                                }}
                                className="flex-1 py-3.5 rounded-xl font-bold text-slate-400 hover:text-white hover:bg-white/5 transition-all"
                            >
                                {t('action.cancel')}
                            </button>
                            <button
                                onClick={handleGroupUnlock}
                                className="flex-1 bg-gradient-to-r from-primary-600 to-primary-500 hover:from-primary-500 hover:to-primary-400 text-white py-3.5 rounded-xl font-bold shadow-lg shadow-primary-500/25 active:scale-95 transition-all"
                            >
                                {t('action.unlockGroup')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
