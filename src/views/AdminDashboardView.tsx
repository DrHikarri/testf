import { useEffect, useState } from 'react';
import { useRouter } from '../contexts/RouterContext';
import { useI18n } from '../contexts/I18nContext';
import { db } from '../lib/db';
import type { Quiz, Group } from '../lib/types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPlus, faEdit, faTrash, faLayerGroup, faBook, faCheckCircle, faPencilAlt, faTimes, faLock, faLink, faUnlock, faSave, faEye, faEyeSlash, faFolderOpen } from '@fortawesome/free-solid-svg-icons';
import { ConfirmModal } from '../components/ConfirmModal';
import { useToast } from '../contexts/ToastContext';

export const AdminDashboardView = () => {
    const { navigate } = useRouter();
    const { t, formatNumber } = useI18n();
    const { showToast } = useToast();
    const [quizzes, setQuizzes] = useState<Quiz[]>([]);
    const [loading, setLoading] = useState(true);

    const [searchTerm, setSearchTerm] = useState('');

    useEffect(() => {
        loadQuizzes();
    }, []);

    const loadQuizzes = async () => {
        setLoading(true);
        const all = await db.getAllQuizzes(false); // No trash
        all.sort((a, b) => b.updatedAt - a.updatedAt);
        setQuizzes(all);
        setLoading(false);
    };

    const verifyAdmin = async () => {
        // 1. Check Legacy Admin Session
        const expiry = localStorage.getItem('admin_session');
        if (expiry && parseInt(expiry) > Date.now()) {
            return true;
        }

        // 2. Check User Permissions
        const username = db.getCurrentUser();
        if (username) {
            const user = await db.getUser(username);
            if (user && (user.isAdmin || user.permissions?.includes('create_quiz'))) {
                return true;
            }
        }

        // 3. Fallback: Redirect to Login if neither
        navigate('adminLogin');
        return false;
    };

    useEffect(() => {
        verifyAdmin();
    }, []);

    const handleCreate = async () => {
        if (!(await verifyAdmin())) return;
        navigate('quizEditor', { quizId: null });
    };

    const handleEdit = async (id: string) => {
        if (!(await verifyAdmin())) return;
        navigate('quizEditor', { quizId: id });
    };

    // Modal State
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [quizToDelete, setQuizToDelete] = useState<string | null>(null);

    const confirmDelete = async (id: string) => {
        if (!(await verifyAdmin())) return;
        setQuizToDelete(id);
        setIsDeleteModalOpen(true);
    };

    const handleDelete = async () => {
        if (quizToDelete) {
            await db.deleteQuizSoft(quizToDelete);
            loadQuizzes();
            setIsDeleteModalOpen(false);
            setQuizToDelete(null);
        }
    };

    // Group Management
    const [groups, setGroups] = useState<Record<string, Group>>({});
    const [editingGroup, setEditingGroup] = useState<string | null>(null);
    const [groupPassword, setGroupPassword] = useState('');
    const [showGroupPassword, setShowGroupPassword] = useState(false);

    useEffect(() => {
        loadGroups();
    }, []);

    const loadGroups = async () => {
        const allGroups = await db.getAllGroups();
        const groupMap: Record<string, Group> = {};
        allGroups.forEach(g => groupMap[g.id] = g);
        setGroups(groupMap);
    };

    const handleEditGroup = async (groupId: string) => {
        setEditingGroup(groupId);
        setGroupPassword(groups[groupId]?.password || '');
        setShowGroupPassword(false);
    };

    const [isPasswordConfirmOpen, setIsPasswordConfirmOpen] = useState(false);

    const handleSaveGroupClick = () => {
        setIsPasswordConfirmOpen(true);
    };

    const handleSaveGroupConfirm = async () => {
        if (!editingGroup) return;
        try {
            const now = Date.now();
            const group: Group = {
                id: editingGroup,
                title: editingGroup, // Use editingGroup as title for existing group
                password: groupPassword.trim() || undefined,
                createdAt: groups[editingGroup]?.createdAt || now,
                updatedAt: now
            };
            if (groupPassword.trim()) {
                // Invalidate/Re-lock the group for the current user (Database)
                const stats = await db.getStats();
                if (stats.unlockedGroups && stats.unlockedGroups.includes(editingGroup)) {
                    stats.unlockedGroups = stats.unlockedGroups.filter(id => id !== editingGroup);
                    await db.saveStats(stats);
                }

                // Invalidate/Re-lock in SessionStorage
                try {
                    const sessionUnlocked = JSON.parse(sessionStorage.getItem('hikari_unlocked_groups') || '[]');
                    if (sessionUnlocked.includes(editingGroup)) {
                        const updated = sessionUnlocked.filter((id: string) => id !== editingGroup);
                        sessionStorage.setItem('hikari_unlocked_groups', JSON.stringify(updated));
                    }
                } catch (e) {
                    console.error("Failed to clear session storage for group", e);
                }
            }
            await db.saveGroup(group);
            setEditingGroup(null);
            setIsPasswordConfirmOpen(false);
            loadGroups();
            showToast("Group settings saved successfully!", "success");
        } catch (err: any) {
            console.error("Save group error:", err);
            showToast(`Failed to save group: ${err.message}`, "error");
        }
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

    const [isMoveModalOpen, setIsMoveModalOpen] = useState(false);
    const [quizToMove, setQuizToMove] = useState<string | null>(null);
    const [targetGroup, setTargetGroup] = useState('');
    const [availableGroups, setAvailableGroups] = useState<string[]>([]);
    const [moveMode, setMoveMode] = useState<'existing' | 'new'>('existing');
    const [isMoveWarningOpen, setIsMoveWarningOpen] = useState(false);

    const handleMoveClick = async (quizId: string, currentGroup: string) => {
        setQuizToMove(quizId);
        setTargetGroup(currentGroup || '');
        const groups = await db.getUniqueGroupNames();
        setAvailableGroups(groups);
        setMoveMode(groups.length > 0 ? 'existing' : 'new');
        if (groups.length > 0 && !currentGroup) {
            setTargetGroup(groups[0]);
        }
        setIsMoveModalOpen(true);
    };

    const executeMove = async () => {
        if (!quizToMove) return;
        const quiz = await db.getQuiz(quizToMove);
        if (quiz) {
            quiz.group = targetGroup.trim() || undefined;
            quiz.updatedAt = Date.now();
            await db.saveQuiz(quiz);
            loadQuizzes();
            loadGroups(); // Refresh group list in dashboard
            setIsMoveModalOpen(false);
            setIsMoveWarningOpen(false);
            setQuizToMove(null);
        }
    };

    const handleMoveConfirm = async () => {
        if (!targetGroup.trim()) return;

        if (moveMode === 'new') {
            const exists = availableGroups.some(g => g.toLowerCase() === targetGroup.trim().toLowerCase());
            if (exists) {
                setIsMoveWarningOpen(true);
                return;
            }
        }
        executeMove();
    };

    // Group Renaming
    const [renamingGroup, setRenamingGroup] = useState<string | null>(null);
    const [newGroupName, setNewGroupName] = useState('');

    const startRenaming = (group: string) => {
        setRenamingGroup(group);
        setNewGroupName(group);
    };

    const cancelRenaming = () => {
        setRenamingGroup(null);
        setNewGroupName('');
    };

    const saveRenaming = async () => {
        if (!renamingGroup || !newGroupName.trim() || renamingGroup === newGroupName.trim()) {
            cancelRenaming();
            return;
        }

        const oldName = renamingGroup;
        const newName = newGroupName.trim();

        // 1. Update all quizzes in this group
        const quizzesInGroup = groupedQuizzes[oldName] || [];
        for (const quiz of quizzesInGroup) {
            quiz.group = newName;
            await db.saveQuiz(quiz);
        }

        // 2. Update Group Entity (if exists)
        const oldGroup = groups[oldName];
        if (oldGroup) {
            const newGroup: Group = {
                ...oldGroup,
                id: newName,
                updatedAt: Date.now()
            };
            await db.saveGroup(newGroup);
            await db.deleteGroup(oldName);
        }

        // 3. Refresh
        await loadQuizzes();
        await loadGroups();
        cancelRenaming();
    };

    return (
        <div className="space-y-6 animate-in fade-in duration-500 h-full flex flex-col">
            <div className="sticky top-0 z-40 bg-dark-900/95 backdrop-blur-md py-4 -mx-6 px-6 md:-mx-8 md:px-8 border-b border-white/5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 transition-all">
                <div className="flex items-center gap-4">
                    <h2 className="text-2xl font-bold text-white">{t('admin.dashboard')}</h2>
                    <button
                        onClick={handleCreate}
                        className="bg-primary-600 hover:bg-primary-500 text-white px-4 py-2 rounded-xl shadow-lg shadow-primary-900/40 transition-all active:scale-95 flex items-center gap-2 font-bold text-sm"
                    >
                        <FontAwesomeIcon icon={faPlus} />
                        <span>{t('admin.newQuiz')}</span>
                    </button>
                </div>

                {/* Search Bar */}
                <div className="relative w-full md:w-64">
                    <input
                        type="text"
                        placeholder={t('library.search')}
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full bg-dark-950/50 border border-dark-700 text-white rounded-xl py-2 px-4 pl-10 focus:border-primary-500 focus:ring-1 focus:ring-primary-500 outline-none transition-all"
                    />
                    <div className="absolute left-3 top-1/2 -translate-y-1/2 text-dark-500">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
                    </div>
                    {searchTerm && (
                        <button
                            onClick={() => setSearchTerm('')}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-dark-500 hover:text-white"
                        >
                            <FontAwesomeIcon icon={faTimes} />
                        </button>
                    )}
                </div>
            </div>

            {loading ? (
                <div className="p-12 text-center text-slate-500">{t('runner.loading')}</div>
            ) : (
                <div className="flex-1 flex flex-col gap-6 overflow-hidden">
                    {/* Admin Tools - Moved to Sidebar */}

                    <h3 className="text-xl font-bold text-white">{t('admin.yourQuizzes')}</h3>

                    {filteredQuizzes.length === 0 ? (
                        <div className="p-12 text-center border-2 border-dashed border-dark-700 rounded-xl text-dark-400 bg-dark-900/30">
                            <p>{searchTerm ? t('library.noMatches') : t('admin.noQuizzes')}</p>
                        </div>
                    ) : (
                        <div className="pb-20 overflow-y-auto pr-2 custom-scrollbar space-y-8">
                            {groupNames.map(groupName => {
                                const isSingleAndGeneral = groupNames.length === 1 && groupName === 'General';
                                return (
                                    <div key={groupName} className="p-6 rounded-2xl border-2 border-dark-700/30 bg-dark-900/20 backdrop-blur-sm">
                                        {!isSingleAndGeneral && (
                                            <h3 className="text-base md:text-xl font-bold text-dark-300 mb-4 pl-1 border-b border-dark-800 pb-2 flex flex-wrap items-center gap-2 min-h-[40px]">
                                                {renamingGroup === groupName ? (
                                                    <div className="flex items-center gap-2 w-full">
                                                        <input
                                                            autoFocus
                                                            type="text"
                                                            value={newGroupName}
                                                            onChange={e => setNewGroupName(e.target.value)}
                                                            className="flex-1 bg-dark-950 border border-primary-500 text-white rounded px-2 py-1 text-lg font-bold"
                                                            onKeyDown={e => {
                                                                if (e.key === 'Enter') saveRenaming();
                                                                if (e.key === 'Escape') cancelRenaming();
                                                            }}
                                                        />
                                                        <button onClick={saveRenaming} className="text-green-400 hover:text-green-300 p-2"><FontAwesomeIcon icon={faCheckCircle} /></button>
                                                        <button onClick={cancelRenaming} className="text-red-400 hover:text-red-300 p-2"><FontAwesomeIcon icon={faTimes} /></button>
                                                    </div>
                                                ) : (
                                                    <>
                                                        <FontAwesomeIcon icon={faLayerGroup} className="text-primary-500" />
                                                        {groupName === 'General' ? t('admin.generalGroup') : groupName}
                                                        <span className="text-xs font-normal text-dark-500 ml-2 bg-dark-800 px-2 py-1 rounded-full">{groupedQuizzes[groupName].length}</span>

                                                        <button
                                                            onClick={() => startRenaming(groupName)}
                                                            className="text-dark-600 hover:text-white transition-colors ml-2 p-1"
                                                            title={t('action.edit')}
                                                        >
                                                            <FontAwesomeIcon icon={faPencilAlt} className="text-sm" />
                                                        </button>

                                                        <button
                                                            onClick={() => handleEditGroup(groupName)}
                                                            className="ml-auto text-xs bg-dark-800 hover:bg-primary-600 text-dark-400 hover:text-white px-3 py-1 rounded-lg transition-colors border border-dark-700 hover:border-primary-500 flex items-center gap-2"
                                                        >
                                                            <FontAwesomeIcon icon={groups[groupName]?.password ? faLock : faUnlock} />
                                                            {groups[groupName]?.password ? t('runner.locked') : t('admin.groupPassword')}
                                                        </button>
                                                    </>
                                                )}
                                            </h3>
                                        )}
                                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                                            {groupedQuizzes[groupName].map(q => (
                                                <div key={q.id} className="bg-dark-900 p-3 md:p-5 rounded-2xl shadow-lg border border-dark-800 hover:border-primary-500/50 hover:shadow-primary-500/10 transition-all flex flex-col justify-between group h-full relative overflow-hidden">
                                                    {/* Decor */}
                                                    <div className="absolute top-0 right-0 p-12 bg-gradient-to-br from-dark-800/0 to-dark-800/50 rounded-bl-[100px] pointer-events-none transition-all" />

                                                    <div className="mb-4 relative z-10">
                                                        <div className="flex justify-between items-start mb-3">
                                                            <div className="w-10 h-10 rounded-lg bg-dark-800 flex items-center justify-center text-dark-300 group-hover:bg-primary-500 group-hover:text-white transition-all shadow-inner relative z-20">
                                                                <FontAwesomeIcon icon={faBook} />
                                                            </div>
                                                            <div className="flex gap-2">
                                                                {q.password && (
                                                                    <div className="bg-dark-950/80 backdrop-blur-sm border border-primary-500/30 px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider text-primary-400 flex items-center gap-1 shadow-lg">
                                                                        <FontAwesomeIcon icon={faLock} />
                                                                    </div>
                                                                )}
                                                                <span className={`px-2 py-1 rounded font-bold uppercase tracking-wider text-[10px] flex items-center gap-1 ${q.status === 'published' ? 'bg-green-500/10 text-green-400 border border-green-500/20' : 'bg-yellow-500/10 text-yellow-500 border border-yellow-500/20'} `}>
                                                                    <FontAwesomeIcon icon={q.status === 'published' ? faCheckCircle : faPencilAlt} />
                                                                    {q.status === 'published' ? t('editor.published') : t('editor.draft')}
                                                                </span>
                                                            </div>
                                                        </div>

                                                        {/* Lock Decoration Overlay */}
                                                        {q.password && (
                                                            <>
                                                                <div className="absolute top-2 right-2 z-10 text-primary-500/20 text-6xl rotate-12 pointer-events-none group-hover:text-primary-500/10 transition-colors">
                                                                    <FontAwesomeIcon icon={faLock} />
                                                                </div>
                                                                <div className="absolute top-8 -right-2 z-10 text-primary-500/20 text-4xl -rotate-45 pointer-events-none">
                                                                    <FontAwesomeIcon icon={faLink} />
                                                                </div>
                                                            </>
                                                        )}

                                                        <h3 className="font-bold text-sm md:text-lg text-white mb-2 line-clamp-2 leading-tight min-h-[2.5rem]" title={q.title}>{q.title}</h3>

                                                        <div className="flex gap-2 text-xs text-dark-400">
                                                            <span className="bg-dark-950 px-2 py-1 rounded border border-dark-800 flex items-center gap-1">
                                                                <FontAwesomeIcon icon={faLayerGroup} className="text-dark-500" />
                                                                {formatNumber(q.cards.length)}
                                                            </span>
                                                            <span className="bg-dark-950 px-2 py-1 rounded border border-dark-800 uppercase flex items-center gap-1">
                                                                {q.languageTarget}
                                                            </span>
                                                        </div>
                                                    </div>

                                                    <div className="flex gap-1.5 mt-auto relative z-10 pt-3 border-t border-dark-800/50">
                                                        <button
                                                            onClick={() => handleEdit(q.id)}
                                                            className="flex-1 bg-dark-800 hover:bg-primary-600 text-dark-200 hover:text-white py-2 rounded-lg font-bold text-xs transition-all border border-dark-700 hover:border-primary-500 flex items-center justify-center gap-1.5"
                                                            title={t('editor.editQuiz')}
                                                        >
                                                            <FontAwesomeIcon icon={faEdit} />
                                                            <span className="hidden sm:inline">{t('action.edit')}</span>
                                                        </button>
                                                        <button
                                                            onClick={() => handleMoveClick(q.id, q.group || '')}
                                                            className="w-8 h-8 flex items-center justify-center bg-dark-950 hover:bg-dark-800 text-dark-400 hover:text-white rounded-lg transition-colors border border-dark-800"
                                                            title={t('admin.moveQuiz')}
                                                        >
                                                            <FontAwesomeIcon icon={faFolderOpen} className="text-xs" />
                                                        </button>
                                                        <button
                                                            onClick={() => confirmDelete(q.id)}
                                                            className="w-8 h-8 flex items-center justify-center bg-dark-950 hover:bg-red-500/10 text-dark-400 hover:text-red-400 rounded-lg transition-colors border border-dark-800 hover:border-red-500/30"
                                                            title={t('action.delete')}
                                                        >
                                                            <FontAwesomeIcon icon={faTrash} className="text-xs" />
                                                        </button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            <ConfirmModal
                isOpen={isDeleteModalOpen}
                title={t('admin.deleteConfirmTitle')}
                message={t('admin.deleteConfirmMsg')}
                onConfirm={handleDelete}
                onCancel={() => setIsDeleteModalOpen(false)}
                confirmText={t('action.delete')}
                cancelText={t('action.cancel')}
            />

            {/* Group Password Modal */}
            {editingGroup && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-dark-900 border border-dark-800 rounded-2xl p-6 w-full max-w-md shadow-2xl scale-100 animate-in zoom-in-95 duration-200">
                        <h3 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
                            <FontAwesomeIcon icon={faLock} className="text-primary-500" />
                            {t('admin.groupLock')}: {editingGroup}
                        </h3>

                        <div className="mb-6">
                            <label className="block text-xs uppercase text-dark-400 font-bold mb-2 tracking-wider">{t('admin.groupPassword')}</label>
                            <div className="relative">
                                <input
                                    type={showGroupPassword ? "text" : "password"}
                                    value={groupPassword}
                                    onChange={(e) => setGroupPassword(e.target.value)}
                                    className="w-full text-lg font-mono p-3 rounded-xl bg-dark-950 border border-dark-800 text-white focus:border-primary-500 outline-none transition-all placeholder-dark-600 pr-12"
                                    placeholder={t('admin.groupPasswordPlaceholder')}
                                    autoFocus
                                />
                                <button
                                    onClick={() => setShowGroupPassword(!showGroupPassword)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-dark-500 hover:text-white transition-colors"
                                    tabIndex={-1}
                                >
                                    <FontAwesomeIcon icon={showGroupPassword ? faEyeSlash : faEye} />
                                </button>
                            </div>
                            <p className="text-xs text-dark-500 mt-2">
                                {t('admin.groupPasswordDesc')}
                            </p>
                        </div>

                        <div className="flex gap-3 justify-end">
                            <button
                                onClick={() => setEditingGroup(null)}
                                className="px-4 py-2 rounded-xl font-bold text-dark-400 hover:text-white hover:bg-dark-800 transition-all"
                            >
                                {t('admin.cancel')}
                            </button>
                            <button
                                onClick={handleSaveGroupClick}
                                className="bg-primary-600 hover:bg-primary-500 text-white px-6 py-2 rounded-xl font-bold shadow-lg active:scale-95 transition-all flex items-center gap-2"
                            >
                                <FontAwesomeIcon icon={faSave} />
                                {t('admin.save')}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <ConfirmModal
                isOpen={isPasswordConfirmOpen}
                title={t('admin.confirmPassChange')}
                message={t('admin.confirmPassAction', { action: groupPassword ? 'set' : 'remove', group: editingGroup || '' })}
                onConfirm={handleSaveGroupConfirm}
                onCancel={() => setIsPasswordConfirmOpen(false)}
                confirmText={t('admin.save')}
                cancelText={t('admin.cancel')}
            />

            {/* Move Quiz Modal */}
            {isMoveModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-dark-900 border border-dark-800 rounded-2xl p-6 w-full max-w-md shadow-2xl scale-100 animate-in zoom-in-95 duration-200">
                        <h3 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
                            <FontAwesomeIcon icon={faFolderOpen} className="text-primary-500" />
                            {t('admin.moveQuiz')}
                        </h3>

                        {/* Toggle Mode */}
                        <div className="flex bg-dark-950 p-1 rounded-xl mb-6 border border-dark-800">
                            <button
                                onClick={() => setMoveMode('existing')}
                                className={`flex-1 py-2 rounded-lg text-sm font-bold transition-all ${moveMode === 'existing' ? 'bg-dark-800 text-white shadow' : 'text-dark-400 hover:text-white'}`}
                            >
                                {t('admin.existingGroup')}
                            </button>
                            <button
                                onClick={() => setMoveMode('new')}
                                className={`flex-1 py-2 rounded-lg text-sm font-bold transition-all ${moveMode === 'new' ? 'bg-dark-800 text-white shadow' : 'text-dark-400 hover:text-white'}`}
                            >
                                {t('admin.newGroup')}
                            </button>
                        </div>

                        <div className="mb-8 min-h-[5rem]">
                            <label className="block text-xs uppercase text-dark-400 font-bold mb-2 tracking-wider">
                                {moveMode === 'existing' ? t('admin.targetGroup') : t('admin.newGroup')}
                            </label>

                            {moveMode === 'existing' ? (
                                availableGroups.length > 0 ? (
                                    <div className="relative">
                                        <select
                                            value={targetGroup}
                                            onChange={(e) => setTargetGroup(e.target.value)}
                                            className="w-full text-lg font-bold p-3 rounded-xl bg-dark-950 border border-dark-800 text-white focus:border-primary-500 outline-none transition-all appearance-none cursor-pointer"
                                        >
                                            {availableGroups.map(g => (
                                                <option key={g} value={g}>{g}</option>
                                            ))}
                                        </select>
                                        <div className="absolute right-4 top-1/2 -translate-y-1/2 text-dark-400 pointer-events-none">
                                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
                                        </div>
                                    </div>
                                ) : (
                                    <p className="text-dark-500 italic p-3 border border-dark-800 rounded-xl bg-dark-950/50">
                                        {t('admin.noGroups')}
                                    </p>
                                )
                            ) : (
                                <input
                                    type="text"
                                    value={targetGroup}
                                    onChange={(e) => setTargetGroup(e.target.value)}
                                    className="w-full text-lg font-bold p-3 rounded-xl bg-dark-950 border border-dark-800 text-white focus:border-primary-500 outline-none transition-all"
                                    placeholder={t('admin.enterGroupName')}
                                    autoFocus
                                />
                            )}
                        </div>

                        <div className="flex gap-3 justify-end">
                            <button
                                onClick={() => setIsMoveModalOpen(false)}
                                className="px-4 py-2 rounded-xl font-bold text-dark-400 hover:text-white hover:bg-dark-800 transition-all"
                            >
                                {t('admin.cancel')}
                            </button>
                            <button
                                onClick={handleMoveConfirm}
                                disabled={!targetGroup.trim()}
                                className="bg-primary-600 hover:bg-primary-500 disabled:opacity-50 disabled:cursor-not-allowed text-white px-6 py-2 rounded-xl font-bold shadow-lg active:scale-95 transition-all flex items-center gap-2"
                            >
                                <FontAwesomeIcon icon={faSave} />
                                {t('admin.save')}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <ConfirmModal
                isOpen={isMoveWarningOpen}
                title={t('admin.groupExistsTitle')}
                message={t('admin.groupExistsMsg', { group: targetGroup })}
                onConfirm={executeMove}
                onCancel={() => setIsMoveWarningOpen(false)}
                confirmText={t('admin.useExisting')}
                cancelText={t('admin.changeName')}
            />
        </div>
    );
};
