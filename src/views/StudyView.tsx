import { useEffect, useState } from 'react';
import { useRouter } from '../contexts/RouterContext';
import { useI18n } from '../contexts/I18nContext';
import { db } from '../lib/db';
import type { Quiz, Group } from '../lib/types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBookOpen, faLayerGroup, faGlobe, faLock, faTimes, faUnlock, faEye, faEyeSlash, faLink } from '@fortawesome/free-solid-svg-icons';

import { useToast } from '../contexts/ToastContext';
import { playError } from '../lib/audio';

// --- SessionStorage helpers (shared with LibraryView/Practice tab) ---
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

export const StudyView = () => {
    const { navigate } = useRouter();
    const { t, formatNumber } = useI18n();
    const { showToast } = useToast();
    const [quizzes, setQuizzes] = useState<Quiz[]>([]);
    const [loading, setLoading] = useState(true);

    // Group State
    const [groups, setGroups] = useState<Record<string, Group>>({});
    const [unlockedGroups, setUnlockedGroups] = useState<string[]>([]);
    const [lastPlayedMap, setLastPlayedMap] = useState<Record<string, number>>({});
    const [isMasterUnlocked, setIsMasterUnlocked] = useState(false);

    // Group Unlock Modal State
    const [isGroupPasswordModalOpen, setIsGroupPasswordModalOpen] = useState(false);
    const [groupToUnlock, setGroupToUnlock] = useState<string | null>(null);
    const [groupPasswordInput, setGroupPasswordInput] = useState('');
    const [groupPasswordError, setGroupPasswordError] = useState('');
    const [showGroupPassword, setShowGroupPassword] = useState(false);
    const [pendingGroupUnlockQuiz, setPendingGroupUnlockQuiz] = useState<string | null>(null);

    // Search
    const [searchTerm, setSearchTerm] = useState('');

    useEffect(() => {
        setIsMasterUnlocked(sessionStorage.getItem('hikari_master_unlocked') === 'true');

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
                (q.visibleIn !== 'practice') // Only show quizzes meant for Study or Both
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

            // Merge Supabase unlocked groups + sessionStorage (shared with Practice tab)
            const sessionUnlocked = getSessionUnlockedGroups();
            const merged = Array.from(new Set([...(stats.unlockedGroups || []), ...sessionUnlocked]));
            setUnlockedGroups(merged);

            setLoading(false);
        };
        loadContent();
    }, []);

    const handleGroupUnlock = async () => {
        if (!groupToUnlock) return;
        const group = groups[groupToUnlock];
        if (!group || (group.password && group.password !== groupPasswordInput)) {
            setGroupPasswordError(t('runner.incorrectPassword'));
            playError();
            return;
        }

        // 1. Save to sessionStorage
        addSessionUnlockedGroup(groupToUnlock);

        // 2. Persist to Supabase
        const stats = await db.getStats();
        if (!stats.unlockedGroups) stats.unlockedGroups = [];
        if (!stats.unlockedGroups.includes(groupToUnlock)) {
            stats.unlockedGroups.push(groupToUnlock);
            await db.saveStats(stats);
        }

        // 3. Update Local State
        setUnlockedGroups(prev => [...prev, groupToUnlock]);
        setIsGroupPasswordModalOpen(false);
        setGroupPasswordInput('');
        showToast(t('runner.groupUnlocked') || "Group Unlocked", "success");

        // 4. Navigate if pending
        if (pendingGroupUnlockQuiz) {
            navigate('flashcards', { quizId: pendingGroupUnlockQuiz });
            setPendingGroupUnlockQuiz(null);
        }
    };

    const handleStartClick = async (quizId: string) => {
        if (isMasterUnlocked) {
            navigate('flashcards', { quizId });
            return;
        }

        const quiz = quizzes.find(q => q.id === quizId);
        if (quiz) {
            const groupName = quiz.group || 'General';
            const group = groups[groupName];
            if (group?.password) {
                // Check local state first, then sessionStorage (shared with Practice tab)
                const isUnlocked = unlockedGroups.includes(groupName) ||
                    getSessionUnlockedGroups().includes(groupName);
                if (!isUnlocked) {
                    setGroupToUnlock(groupName);
                    setPendingGroupUnlockQuiz(quizId);
                    setIsGroupPasswordModalOpen(true);
                    setGroupPasswordInput('');
                    setGroupPasswordError('');
                    setShowGroupPassword(false);
                    return;
                }
            }
        }

        navigate('flashcards', { quizId });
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
        return a.localeCompare(b);
    });

    return (
        <div className="space-y-8 animate-in fade-in duration-500 h-full flex flex-col">
            <div className="sticky top-0 z-40 bg-dark-900/95 backdrop-blur-md py-3 -mx-3 px-3 md:-mx-8 md:px-8 border-b border-white/5 flex flex-col md:flex-row justify-between items-start md:items-center gap-3 md:gap-6 transition-all">
                <div className="flex items-center gap-3">
                    <h2 className="text-2xl md:text-4xl font-bold text-white tracking-tight">{t('nav.study')}</h2>
                    <span className="glass px-2 py-0.5 rounded-full text-xs font-bold text-slate-300 border border-white/10">
                        {formatNumber(filteredQuizzes.length)} {t('library.sets')}
                    </span>
                </div>

                {/* Search Bar */}
                <div className="relative w-full md:w-72">
                    <input
                        type="text"
                        placeholder={t('library.search')}
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full glass-input rounded-xl py-3 px-4 pl-10 text-sm focus:ring-2 focus:ring-primary-500/50"
                    />
                    <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                        <FontAwesomeIcon icon={faBookOpen} />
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
            </div>

            {isMasterUnlocked && (
                <div className="bg-primary-500/10 border border-primary-500/20 rounded-2xl p-4 mb-2 flex items-center justify-between animate-in slide-in-from-top-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-primary-500/20 flex items-center justify-center text-primary-400">
                            <FontAwesomeIcon icon={faUnlock} />
                        </div>
                        <div>
                            <p className="text-white font-bold">{t('settings.masterUnlocked')}</p>
                            <p className="text-slate-400 text-xs">{t('settings.masterUnlockedDesc')}</p>
                        </div>
                    </div>
                </div>
            )}

            {loading ? (
                <div className="p-12 text-center text-slate-500 animate-pulse">{t('runner.loading')}</div>
            ) : filteredQuizzes.length === 0 ? (
                <div className="p-12 text-center border-2 border-dashed border-slate-700/50 rounded-3xl text-slate-400 bg-slate-900/20 flex-1 flex flex-col items-center justify-center backdrop-blur-sm">
                    <p className="text-lg font-medium">{t('library.noMatches')}</p>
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
                                        <span className="w-8 h-8 rounded-lg bg-pink-500/20 text-pink-400 flex items-center justify-center text-sm"><FontAwesomeIcon icon={faLayerGroup} /></span>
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
                                    </h3>
                                )}
                                <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2 md:gap-6">
                                    {groupedQuizzes[groupName].map(q => (
                                        <button
                                            key={q.id}
                                            onClick={() => handleStartClick(q.id)}
                                            className="glass-card p-3 md:p-6 flex flex-col h-full text-left hover:border-pink-500/50 transition-all group relative overflow-hidden"
                                        >
                                            <div className="absolute top-0 right-0 w-24 h-24 bg-gradient-to-br from-pink-500/10 to-transparent rounded-bl-full pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity" />

                                            <div className="flex justify-between items-start mb-2 md:mb-4">
                                                <div className="w-9 h-9 md:w-12 md:h-12 rounded-xl md:rounded-2xl bg-slate-800/50 flex items-center justify-center text-slate-400 group-hover:bg-pink-500 group-hover:text-white transition-colors shadow-inner">
                                                    <FontAwesomeIcon icon={faBookOpen} className="text-sm md:text-base" />
                                                </div>

                                                {/* Status Badge */}
                                                <div>
                                                    {(() => {
                                                        const lastPlayed = lastPlayedMap[q.id] || 0;

                                                        if (!lastPlayed) {
                                                            return (
                                                                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-lg text-slate-500 bg-slate-800/50 border border-slate-700/50">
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
                                                            <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-lg ${colorClass}`}>
                                                                {text}
                                                            </span>
                                                        );
                                                    })()}
                                                </div>
                                            </div>

                                            <h3 className="font-bold text-sm md:text-lg text-white mb-1 md:mb-2 line-clamp-2">{q.title}</h3>

                                            <div className="mt-auto flex flex-wrap items-center gap-1 md:gap-3 text-xs text-slate-500">
                                                <span className="bg-slate-800/50 px-1.5 py-0.5 rounded-md border border-white/5 flex items-center gap-1">
                                                    <FontAwesomeIcon icon={faLayerGroup} className="text-slate-500 text-[10px]" />
                                                    <span className="text-[10px]">{formatNumber(q.cards.length)}</span>
                                                </span>
                                                <span className="bg-slate-800/50 px-1.5 py-0.5 rounded-md border border-white/5 uppercase flex items-center gap-1">
                                                    <FontAwesomeIcon icon={faGlobe} className="text-slate-500 text-[10px]" />
                                                    <span className="text-[10px]">{t('lang.' + q.languageTarget.toLowerCase()) || q.languageTarget}</span>
                                                </span>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        );
                    })}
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
