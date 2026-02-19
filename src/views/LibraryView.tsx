import { useEffect, useState } from 'react';
import { useRouter } from '../contexts/RouterContext';
import { useI18n } from '../contexts/I18nContext';
import { db } from '../lib/db';
import { sessionManager } from '../lib/storage';
import type { Quiz, Group } from '../lib/types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPlay, faRedo, faBookOpen, faLayerGroup, faGlobe, faLock, faUnlock, faTimes, faEye, faEyeSlash, faLink } from '@fortawesome/free-solid-svg-icons';
import { ConfirmModal } from '../components/ConfirmModal';

import { useToast } from '../contexts/ToastContext';
import { playSuccess, playError } from '../lib/audio';

// --- SessionStorage helpers for cross-tab group unlock sharing ---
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

export const LibraryView = () => {
    const { navigate } = useRouter();
    const { t, formatNumber } = useI18n();
    const { showToast } = useToast();
    const [quizzes, setQuizzes] = useState<Quiz[]>([]);
    const [sessions, setSessions] = useState<Record<string, boolean>>({});
    const [loading, setLoading] = useState(true);
    const [lastPlayedMap, setLastPlayedMap] = useState<Record<string, number>>({});

    // Group State
    const [groups, setGroups] = useState<Record<string, Group>>({});
    const [unlockedGroups, setUnlockedGroups] = useState<string[]>([]);

    // Modal State
    const [isConfirmOpen, setIsConfirmOpen] = useState(false);
    const [pendingQuizStart, setPendingQuizStart] = useState<string | null>(null);
    const [isMasterUnlockOpen, setIsMasterUnlockOpen] = useState(false);
    const [masterPassInput, setMasterPassInput] = useState('');
    const [showMasterPass, setShowMasterPass] = useState(false);

    // Group Lock State
    const [isGroupPasswordModalOpen, setIsGroupPasswordModalOpen] = useState(false);
    const [groupToUnlock, setGroupToUnlock] = useState<string | null>(null);
    const [groupPasswordInput, setGroupPasswordInput] = useState('');
    const [groupPasswordError, setGroupPasswordError] = useState('');
    const [showGroupPassword, setShowGroupPassword] = useState(false);
    const [pendingGroupUnlockQuiz, setPendingGroupUnlockQuiz] = useState<{ id: string, type: 'new' | 'resume' } | null>(null);

    const [searchTerm, setSearchTerm] = useState('');

    const [isMasterUnlocked, setIsMasterUnlocked] = useState(false);

    useEffect(() => {
        loadContent();
        checkMasterStatus();
    }, []);

    const checkMasterStatus = () => {
        setIsMasterUnlocked(sessionStorage.getItem('hikari_master_unlocked') === 'true');
    };

    const handleMasterUnlock = async () => {
        const settings = await db.getSettings();
        if (settings.masterPassword && settings.masterPassword === masterPassInput) {
            sessionStorage.setItem('hikari_master_unlocked', 'true');
            setIsMasterUnlockOpen(false);
            setMasterPassInput('');
            checkMasterStatus();
            playSuccess();
            showToast(t('runner.masterUnlockMsg'), "success");
        } else {
            playError();
            showToast(t('runner.incorrectPassword'), "error");
        }
    };

    const handleMasterLock = () => {
        sessionStorage.removeItem('hikari_master_unlocked');
        setIsMasterUnlocked(false);
        setIsMasterUnlockOpen(false);
        showToast(t('action.lockAll'), "success");
    };

    const loadContent = async () => {
        setLoading(true);
        const [allQuizzes, stats, allGroups, currentUser] = await Promise.all([
            db.getAllQuizzes(false),
            db.getStats(),
            db.getAllGroups(),
            db.getCurrentUserObject()
        ]);

        // Filter out drafts unless owned by current user, and filter by visibleIn
        const published = allQuizzes.filter(q =>
            (q.status === 'published' ||
                (currentUser && q.createdBy === currentUser.id)) &&
            (q.visibleIn !== 'study') // Only show quizzes meant for Practice or Both
        );
        published.sort((a, b) => a.title.localeCompare(b.title));
        setQuizzes(published);

        // Map stats
        const lpMap: Record<string, number> = {};
        if (stats.quizStats) {
            Object.entries(stats.quizStats).forEach(([qid, stat]) => {
                lpMap[qid] = stat.lastPlayedAt;
            });
        }
        setLastPlayedMap(lpMap);

        // Map groups
        const gMap: Record<string, Group> = {};
        allGroups.forEach(g => gMap[g.id] = g);
        setGroups(gMap);

        // Merge Supabase unlocked groups + sessionStorage (for cross-tab sharing)
        const sessionUnlocked = getSessionUnlockedGroups();
        const merged = Array.from(new Set([...(stats.unlockedGroups || []), ...sessionUnlocked]));
        setUnlockedGroups(merged);

        const sessionMap: Record<string, boolean> = {};
        published.forEach(q => {
            sessionMap[q.id] = sessionManager.hasSession(q.id);
        });
        setSessions(sessionMap);
        setLoading(false);
    };

    const checkGroupLock = async (quizId: string): Promise<boolean> => {
        if (isMasterUnlocked) return true;

        const quiz = quizzes.find(q => q.id === quizId);
        if (!quiz) return true;

        const groupName = quiz.group || 'General';
        const group = await db.getGroup(groupName);
        if (!group || !group.password) return true;

        // Check local state first (fastest)
        if (unlockedGroups.includes(groupName)) return true;

        // Check sessionStorage (shared across tabs in same session)
        if (getSessionUnlockedGroups().includes(groupName)) {
            setUnlockedGroups(prev => prev.includes(groupName) ? prev : [...prev, groupName]);
            return true;
        }

        setGroupToUnlock(groupName);
        setPendingGroupUnlockQuiz({ id: quizId, type: 'new' });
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

        // 1. Save to sessionStorage immediately (shared across all tabs this session)
        addSessionUnlockedGroup(groupToUnlock);

        // 2. Update local state
        setUnlockedGroups(prev => [...prev, groupToUnlock]);

        // 3. Persist to Supabase (for next session)
        const stats = await db.getStats();
        if (!stats.unlockedGroups) stats.unlockedGroups = [];
        if (!stats.unlockedGroups.includes(groupToUnlock)) {
            stats.unlockedGroups.push(groupToUnlock);
            await db.saveStats(stats);
        }

        playSuccess();
        setIsGroupPasswordModalOpen(false);

        if (pendingGroupUnlockQuiz) {
            handleStartClick(pendingGroupUnlockQuiz.id, pendingGroupUnlockQuiz.type);
        }
    };

    const handleStartClick = async (quizId: string, mode: 'new' | 'resume') => {
        // Check Group Lock First
        // Determine if we are being called from the unlock success (avoid infinite loop)
        if (pendingGroupUnlockQuiz?.id !== quizId) {
            const isGroupUnlocked = await checkGroupLock(quizId);
            if (!isGroupUnlocked) {
                setPendingGroupUnlockQuiz({ id: quizId, type: mode });
                return;
            }
        } else {
            setPendingGroupUnlockQuiz(null); // Clear pending if we are successfully proceeding
        }

        if (mode === 'new' && sessions[quizId]) {
            setPendingQuizStart(quizId);
            setIsConfirmOpen(true);
        } else {
            navigate('practice', { quizId, mode });
        }
    };

    const confirmStartNew = () => {
        if (pendingQuizStart) {
            sessionManager.clearSession(pendingQuizStart);
            navigate('practice', { quizId: pendingQuizStart, mode: 'new' });
        }
        setIsConfirmOpen(false);
        setPendingQuizStart(null);
    };


    const filteredQuizzes = quizzes.filter(q =>
        q.title.toLowerCase().includes(searchTerm.toLowerCase())
    );

    const groupedQuizzes = filteredQuizzes.reduce((acc, q) => {
        const group = q.group || 'General';
        if (!acc[group]) acc[group] = [];
        acc[group].push(q);
        return acc;
    }, {} as Record<string, Quiz[]>);

    const groupNames = Object.keys(groupedQuizzes).sort((a, b) => {
        if (a === 'General') return 1;
        if (b === 'General') return -1;
        return a.localeCompare(b); // Sort groups alphabetically
    });

    return (
        <div className="space-y-8 animate-in fade-in duration-500 h-full flex flex-col">
            <div className="sticky top-0 z-40 bg-dark-900/95 backdrop-blur-md py-3 -mx-3 px-3 md:-mx-8 md:px-8 border-b border-white/5 flex flex-col md:flex-row justify-between items-start md:items-center gap-3 md:gap-6 transition-all">
                <div className="flex items-center gap-3">
                    <h2 className="text-2xl md:text-4xl font-bold text-white tracking-tight">{t('library.title')}</h2>
                    <span className="glass px-2 py-0.5 rounded-full text-xs font-bold text-slate-300 border border-white/10">
                        {formatNumber(filteredQuizzes.length)} {t('library.quizzes')}
                    </span>
                </div>

                {/* Search Bar */}
                <div className="relative w-full md:w-72 flex gap-3">
                    <div className="relative flex-1">
                        <input
                            type="text"
                            placeholder={t('library.search')}
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full glass-input rounded-xl py-3 px-4 pl-10 text-sm focus:ring-2 focus:ring-primary-500/50"
                        />
                        <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
                        </div>
                        {searchTerm && (
                            <button
                                onClick={() => setSearchTerm('')}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors"
                            >
                                <FontAwesomeIcon icon={faTimes} />
                            </button>
                        )}
                    </div>

                    <button
                        onClick={() => setIsMasterUnlockOpen(true)}
                        className={`w-12 h-12 rounded-xl flex items-center justify-center transition-all ${isMasterUnlocked ? 'bg-primary-500/20 text-primary-400 border border-primary-500/50 shadow-[0_0_15px_rgba(139,92,246,0.5)]' : 'glass-button text-slate-300 hover:text-white'}`}
                        title={isMasterUnlocked ? (t('settings.masterUnlocked') || "Master Unlocked") : (t('action.unlockAll') || "Unlock All")}
                    >
                        <FontAwesomeIcon icon={isMasterUnlocked ? faUnlock : faLock} />
                    </button>
                </div>
            </div>

            {loading ? (
                <div className="p-12 text-center text-slate-500 animate-pulse">{t('runner.loading')}</div>
            ) : filteredQuizzes.length === 0 ? (
                <div className="p-12 text-center border-2 border-dashed border-slate-700/50 rounded-3xl text-slate-400 bg-slate-900/20 flex-1 flex flex-col items-center justify-center backdrop-blur-sm">
                    <p className="text-lg font-medium">{searchTerm ? t('library.noMatches') : t('library.noQuizzes')}</p>
                    {searchTerm && (
                        <button onClick={() => setSearchTerm('')} className="mt-4 text-primary-400 hover:text-primary-300 font-bold text-sm underline decoration-2 decoration-primary-500/30 underline-offset-4">
                            {t('library.clearSearch') || "Clear Search"}
                        </button>
                    )}
                </div>
            ) : (
                <div className="pb-32 overflow-y-auto pr-2 custom-scrollbar space-y-10">
                    {groupNames.map(groupName => {
                        const isSingleAndGeneral = groupNames.length === 1 && groupName === 'General';
                        const group = groups[groupName];
                        const isLocked = group?.password && !unlockedGroups.includes(groupName) && !isMasterUnlocked;

                        return (
                            <div key={groupName} className="animate-in fade-in slide-in-from-bottom-4 duration-500 p-3 md:p-6 rounded-2xl border-2 border-slate-700/30 bg-slate-900/20 backdrop-blur-sm">
                                {!isSingleAndGeneral && (
                                    <h3 className="text-base md:text-2xl font-bold text-slate-200 mb-4 md:mb-6 pl-1 flex items-center gap-2 flex-wrap">
                                        <span className="w-8 h-8 rounded-lg bg-primary-500/20 text-primary-400 flex items-center justify-center text-sm"><FontAwesomeIcon icon={faLayerGroup} /></span>
                                        {groupName === 'General' ? t('admin.generalGroup') : groupName}
                                        {group?.password && (
                                            isLocked ? (
                                                <button
                                                    onClick={() => {
                                                        setGroupToUnlock(groupName);
                                                        setPendingGroupUnlockQuiz(null);
                                                        setIsGroupPasswordModalOpen(true);
                                                        setGroupPasswordInput('');
                                                        setGroupPasswordError('');
                                                        setShowGroupPassword(false);
                                                    }}
                                                    className="flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold border bg-red-500/10 text-red-400 border-red-500/20 ml-2 animate-pulse hover:bg-red-500/20 transition-colors cursor-pointer"
                                                    title={t('action.clickToUnlock')}
                                                >
                                                    <FontAwesomeIcon icon={faLink} />
                                                    <FontAwesomeIcon icon={faLock} />
                                                    <span className="uppercase tracking-wider text-[10px]">{t('status.locked')}</span>
                                                </button>
                                            ) : (
                                                <div className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border bg-emerald-500/10 text-emerald-400 border-emerald-500/20 ml-2">
                                                    <FontAwesomeIcon icon={faUnlock} className="text-[10px]" />
                                                    <span className="uppercase tracking-wider text-[10px]">Unlocked</span>
                                                </div>
                                            )
                                        )}
                                        <span className="text-xs font-bold text-slate-500 bg-slate-800/50 px-2.5 py-1 rounded-full border border-white/5">{groupedQuizzes[groupName].length}</span>
                                    </h3>
                                )}
                                <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2 md:gap-6">
                                    {groupedQuizzes[groupName].map(q => {
                                        const hasActiveSession = sessions[q.id];

                                        return (
                                            <div key={q.id} className="glass-card p-3 md:p-5 flex flex-col justify-between group h-full relative overflow-hidden ring-1 ring-white/5 hover:ring-primary-500/50">
                                                {/* Decor */}
                                                <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-primary-500/10 to-transparent rounded-bl-full pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-500" />

                                                <div className="mb-3 relative z-10">
                                                    <div className="flex justify-between items-start mb-2">
                                                        <div className="w-9 h-9 md:w-12 md:h-12 rounded-xl md:rounded-2xl bg-slate-800/50 flex items-center justify-center text-slate-400 group-hover:bg-gradient-to-br group-hover:from-primary-500 group-hover:to-secondary-500 group-hover:text-white transition-all shadow-inner">
                                                            <FontAwesomeIcon icon={faBookOpen} className="text-sm md:text-lg" />
                                                        </div>

                                                        {/* Last Practiced Badge */}
                                                        <div>
                                                            {(() => {
                                                                const lastPlayed = lastPlayedMap[q.id] || 0;

                                                                if (!lastPlayed) {
                                                                    return (
                                                                        <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-lg text-slate-500 bg-slate-800/50 border border-slate-700/50">
                                                                            {t('status.never')}
                                                                        </span>
                                                                    );
                                                                }

                                                                const now = Date.now();
                                                                const diff = now - lastPlayed;
                                                                const days = Math.floor(diff / (1000 * 60 * 60 * 24));

                                                                let colorClass = "text-slate-500 bg-slate-800/50";
                                                                let text = "";

                                                                if (days === 0) {
                                                                    const hours = Math.floor(diff / (1000 * 60 * 60));
                                                                    if (hours < 1) {
                                                                        colorClass = "text-emerald-400 bg-emerald-500/10 border border-emerald-500/20";
                                                                        text = t('status.justNow');
                                                                    } else {
                                                                        colorClass = "text-green-400 bg-green-500/10 border border-green-500/20";
                                                                        text = t('status.today');
                                                                    }
                                                                } else if (days === 1) {
                                                                    colorClass = "text-yellow-400 bg-yellow-500/10 border border-yellow-500/20";
                                                                    text = t('status.yesterday');
                                                                } else if (days < 7) {
                                                                    colorClass = "text-orange-400 bg-orange-500/10 border border-orange-500/20";
                                                                    text = t('status.daysAgo', { count: days });
                                                                } else {
                                                                    colorClass = "text-red-400 bg-red-500/10 border border-red-500/20";
                                                                    text = t('status.daysAgo', { count: days });
                                                                }

                                                                return (
                                                                    <span className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-lg ${colorClass}`}>
                                                                        {text}
                                                                    </span>
                                                                );
                                                            })()}
                                                        </div>
                                                    </div>

                                                    {/* Lock Decoration Overlay */}
                                                    {q.password && (
                                                        <>
                                                            <div className="absolute top-2 right-2 z-20">
                                                                <div className="bg-black/60 backdrop-blur-md border border-primary-500/30 w-8 h-8 rounded-full flex items-center justify-center text-primary-400 shadow-lg">
                                                                    <FontAwesomeIcon icon={faLock} className="text-xs" />
                                                                </div>
                                                            </div>
                                                        </>
                                                    )}

                                                    <h3 className="font-bold text-sm md:text-lg text-white mb-1 md:mb-2 line-clamp-2 leading-tight group-hover:text-primary-300 transition-colors" title={q.title}>{q.title}</h3>

                                                    <div className="flex flex-wrap gap-1 md:gap-2 text-xs text-slate-400 mb-2 md:mb-4">
                                                        <span className="bg-slate-800/50 px-1.5 py-0.5 rounded-md border border-white/5 flex items-center gap-1">
                                                            <FontAwesomeIcon icon={faLayerGroup} className="text-slate-500 text-[10px]" />
                                                            <span className="text-[10px]">{formatNumber(q.cards.length)}</span>
                                                        </span>
                                                        <span className="bg-slate-800/50 px-1.5 py-0.5 rounded-md border border-white/5 uppercase flex items-center gap-1">
                                                            <FontAwesomeIcon icon={faGlobe} className="text-slate-500 text-[10px]" />
                                                            <span className="text-[10px]">{q.languageTarget}</span>
                                                        </span>
                                                    </div>
                                                </div>

                                                <div className="mt-auto relative z-10">
                                                    {hasActiveSession ? (
                                                        <div className="flex gap-1.5">
                                                            <button
                                                                onClick={() => handleStartClick(q.id, 'resume')}
                                                                className="flex-1 bg-slate-800 hover:bg-gradient-to-r hover:from-primary-600 hover:to-secondary-600 text-white py-2 rounded-xl font-bold text-xs transition-all border border-white/10 hover:border-transparent flex items-center justify-center gap-1.5 active:scale-95"
                                                            >
                                                                <FontAwesomeIcon icon={faPlay} />
                                                                {t('action.resume')}
                                                            </button>
                                                            <button
                                                                onClick={() => handleStartClick(q.id, 'new')}
                                                                className="px-2.5 py-2 bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white rounded-xl transition-colors border border-white/10 active:scale-95"
                                                                title={t('action.restart')}
                                                            >
                                                                <FontAwesomeIcon icon={faRedo} className="text-xs" />
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <button
                                                            onClick={() => handleStartClick(q.id, 'new')}
                                                            className="w-full bg-slate-800 hover:bg-gradient-to-r hover:from-primary-600 hover:to-secondary-600 text-white py-2 rounded-xl font-bold text-xs transition-all border border-white/10 hover:border-transparent flex items-center justify-center gap-1.5 active:scale-95"
                                                        >
                                                            <FontAwesomeIcon icon={faPlay} />
                                                            {t('action.start')}
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            <ConfirmModal
                isOpen={isConfirmOpen}
                title={t('action.restart')}
                message={t('library.startOverConfirm')}
                onConfirm={confirmStartNew}
                onCancel={() => { setIsConfirmOpen(false); setPendingQuizStart(null); }}
                confirmText={t('action.restart')}
                cancelText={t('action.cancel')}
            />

            {/* Master Unlock Modal */}
            {isMasterUnlockOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
                    <div className="glass-panel border-primary-500/20 rounded-3xl p-8 max-w-sm w-full shadow-2xl space-y-6">
                        <div className="flex items-center gap-3 text-2xl font-bold text-white mb-2">
                            <span className="w-10 h-10 rounded-xl bg-primary-500/20 text-primary-400 flex items-center justify-center text-lg"><FontAwesomeIcon icon={faLock} /></span>
                            {isMasterUnlocked ? (t('settings.masterUnlocked') || "Master Unlocked") : t('action.unlockAll')}
                        </div>

                        {isMasterUnlocked ? (
                            <div className="space-y-4">
                                <p className="text-slate-300 text-sm leading-relaxed">{t('settings.masterUnlockedDesc') || "All quizzes are currently unlocked for this session."}</p>
                                <button
                                    onClick={handleMasterLock}
                                    className="w-full py-3 rounded-xl font-bold bg-white/5 text-white hover:bg-red-500/10 hover:text-red-400 hover:border-red-500/50 transition-all border border-white/10"
                                >
                                    {t('action.lockAll')}
                                </button>
                                <button
                                    onClick={() => setIsMasterUnlockOpen(false)}
                                    className="w-full py-2 text-slate-400 hover:text-white text-sm font-bold"
                                >
                                    {t('action.cancel')}
                                </button>
                            </div>
                        ) : (
                            <>
                                <p className="text-slate-400 text-sm font-medium">{t('settings.masterPasswordDesc')}</p>

                                <div className="relative">
                                    <input
                                        type={showMasterPass ? "text" : "password"}
                                        className="w-full glass-input rounded-xl px-4 py-3 text-white text-center font-bold tracking-[0.3em]"
                                        placeholder="••••••"
                                        value={masterPassInput}
                                        onChange={(e) => setMasterPassInput(e.target.value)}
                                        autoFocus
                                    />
                                    <button
                                        onClick={() => setShowMasterPass(!showMasterPass)}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white transition-colors"
                                    >
                                        <FontAwesomeIcon icon={showMasterPass ? faEyeSlash : faEye} />
                                    </button>
                                </div>

                                <div className="flex gap-2 pt-2">
                                    <button
                                        onClick={() => setIsMasterUnlockOpen(false)}
                                        className="flex-1 py-3 rounded-xl font-bold text-slate-400 hover:bg-white/5 transition-colors"
                                    >
                                        {t('action.cancel')}
                                    </button>
                                    <button
                                        onClick={handleMasterUnlock}
                                        className="flex-1 py-3 rounded-xl font-bold bg-gradient-to-r from-primary-600 to-primary-500 text-white hover:to-primary-400 transition-all shadow-lg shadow-primary-500/25 active:scale-95"
                                    >
                                        {t('action.unlock')}
                                    </button>
                                </div>
                            </>
                        )}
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
