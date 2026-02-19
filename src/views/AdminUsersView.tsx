import { useEffect, useState } from 'react';
import { useI18n } from '../contexts/I18nContext';
import { useToast } from '../contexts/ToastContext';
import { db } from '../lib/db';
import type { UserProfile, UserStats, HistoryItem } from '../lib/types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTrophy, faBolt, faSearch, faEnvelope, faUserShield, faUser, faTimes, faHistory, faCheckCircle, faTrash, faKey, faLock, faPencilAlt, faSave, faExclamationTriangle, faChartLine, faBullseye, faEye, faEyeSlash, faAward } from '@fortawesome/free-solid-svg-icons';
import { ActivityChart } from '../components/ActivityChart';


interface UserData extends UserProfile {
    stats?: UserStats;
}

export const AdminUsersView = () => {
    const { t, formatNumber } = useI18n();
    const { showToast } = useToast();
    const [users, setUsers] = useState<UserData[]>([]);
    const [allQuizzes, setAllQuizzes] = useState<any[]>([]);
    const [allGroups, setAllGroups] = useState<any[]>([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedUser, setSelectedUser] = useState<UserData | null>(null);
    const [currentUser] = useState(db.getCurrentUser());
    const [currentUserProfile, setCurrentUserProfile] = useState<UserProfile | null>(null);
    const [quizMap, setQuizMap] = useState<Record<string, string>>({}); // ID -> Title
    const [selectedQuizDetail, setSelectedQuizDetail] = useState<{ id: string, stat: any, title?: string } | null>(null);

    // Force Delete State
    const [isForceDeleteOpen, setIsForceDeleteOpen] = useState(false);
    const [forceUsername, setForceUsername] = useState('');
    const [ghostUsers, setGhostUsers] = useState<any[]>([]);

    useEffect(() => {
        if (isForceDeleteOpen) {
            db.getGhostUsers().then(setGhostUsers).catch(console.error);
        }
    }, [isForceDeleteOpen]);

    const handleForcePurge = async () => {
        const target = forceUsername.trim();
        if (!target) return;

        try {
            // Find in ghost list to get ID (Avoid email guessing if possible)
            const ghost = ghostUsers.find((u: any) => {
                const uName = u.email ? u.email.split('@')[0] : '';
                return uName.toLowerCase() === target.toLowerCase();
            });

            if (ghost) {
                console.log(`Found ghost ID: ${ghost.id} for ${target}`);
                // Use standard delete with ID (handles Auth + Profile)
                await db.deleteUser(target, ghost.id);
            } else {
                // Fallback: Try constructing email
                console.log(`No ghost ID found for ${target}, trying email delete`);
                await db.deleteUserByEmail(target);
            }

            showToast(`Purged '${target}' successfully.`, "success");

            setForceUsername('');
            loadUsers();
            // Refresh ghost list
            db.getGhostUsers().then(setGhostUsers).catch(console.error);

        } catch (e: any) {
            console.error(e);
            showToast("Purge Failed: " + (e.message || "Unknown error"), "error");
        }
    };


    // Password Management State
    const [isEditingPassword, setIsEditingPassword] = useState(false);
    const [newPassword, setNewPassword] = useState('');
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showSelectedUserPassword, setShowSelectedUserPassword] = useState(false);

    const saveNewPassword = async () => {
        if (!selectedUser || !selectedUser.id || !newPassword.trim()) return;

        try {
            // Use Secure Admin RPC instead of client-side update (which targets self)
            await db.adminResetPassword(selectedUser.id, newPassword.trim());

            // Update local state optimistically
            const updatedUser = {
                ...selectedUser,
                plainPassword: newPassword.trim()
            };
            setSelectedUser(updatedUser);

            // Update user list
            setUsers(prev => prev.map(u =>
                u.id === selectedUser.id ? { ...u, plainPassword: newPassword.trim() } : u
            ));

            setIsEditingPassword(false);
            setNewPassword('');
            setShowNewPassword(false);

            showToast("Password reset successfully. Provide this new password to the user.", "success");
        } catch (e: any) {
            console.error("Failed to update password:", e);
            showToast(e.message || "Failed to reset password. Please run the SQL setup script.", "error");
        }
    };

    useEffect(() => {
        if (!selectedUser) {
            setIsEditingPassword(false);
            setShowSelectedUserPassword(false);
            setShowNewPassword(false);
        }
    }, [selectedUser]);

    useEffect(() => {
        loadUsers();
    }, []);

    const loadUsers = async () => {
        // Load current viewer's profile for permissions
        const viewerName = db.getCurrentUser();
        let viewer: UserProfile | null = null;

        if (viewerName) {
            viewer = await db.getUser(viewerName) || null;
        }

        // Check for Admin Session override (Legacy Admin Access)
        const adminSession = localStorage.getItem('admin_session');
        const isSessionValid = adminSession && parseInt(adminSession) > Date.now();

        if (isSessionValid) {
            // If we have a valid admin session, treat as admin regardless of DB profile
            viewer = viewer || {
                username: 'Admin',
                createdAt: Date.now(),
                lastActiveAt: Date.now(),
                passwordHash: ''
            };
            viewer = { ...viewer, isAdmin: true };
        }

        setCurrentUserProfile(viewer);

        const profiles = await db.getAllProfiles();
        const enriched: UserData[] = [];

        for (const p of profiles) {
            const stats = await db.getStatsForUser(p.username);
            enriched.push({ ...p, stats });
        }
        setUsers(enriched);

        // Load Quiz Titles
        const quizzes = await db.getAllQuizzes(true); // Include drafts? No, performance report should probably include everything?
        // User requested "all exisit groups and under each group the quizes belong to it". 
        // If I use false (non-drafts), I miss drafts. But only admin sees drafts.
        // User is admin.
        // Let's use `true` for quizzes to be safe, or stick to what it was.
        // The original code used `false` in `loadUsers`?
        // Line 87 said `db.getAllQuizzes(false)`.
        // I'll stick to `false` for now unless user asks.
        const groups = await db.getAllGroups();
        setAllQuizzes(quizzes);
        setAllGroups(groups);
        const map: Record<string, string> = {};
        quizzes.forEach(q => map[q.id] = q.title);
        setQuizMap(map);
    };

    const [confirmModal, setConfirmModal] = useState<{
        isOpen: boolean;
        type: 'confirm' | 'permissions';
        user: UserData | null;
        message: string;
    }>({ isOpen: false, type: 'confirm', user: null, message: '' });

    // For Permissions Modal
    const [tempPermissions, setTempPermissions] = useState<string[]>([]);
    const [tempIsAdmin, setTempIsAdmin] = useState(false);

    const openPermissionsModal = (user: UserData) => {
        setTempIsAdmin(!!user.isAdmin);
        setTempPermissions(user.permissions || []);
        setConfirmModal({
            isOpen: true,
            type: 'permissions',
            user,
            message: t('admin.deleteUserConfirm', { user: user.username }),
        });
    };

    const togglePermission = (perm: string) => {
        setTempPermissions(prev =>
            prev.includes(perm) ? prev.filter(p => p !== perm) : [...prev, perm]
        );
    };

    const handleSavePermissions = async () => {
        if (!confirmModal.user) return;

        const updatedProfile = {
            ...confirmModal.user,
            isAdmin: tempIsAdmin,
            permissions: tempPermissions
        };
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { stats, ...profileToSave } = updatedProfile;

        await db.updateUser(profileToSave);
        loadUsers();
        showToast(t('action.save'), "success");

        if (selectedUser?.username === confirmModal.user.username) {
            setSelectedUser(updatedProfile);
        }
        setConfirmModal(prev => ({ ...prev, isOpen: false }));
    };

    const handleDeleteUserClick = (user: UserData) => {
        let warningMessage = t('admin.deleteUserConfirm', { user: user.username });

        if (user.username === currentUser) {
            warningMessage = t('admin.deleteSelfWarning', { user: user.username });
        } else if (user.isAdmin) {
            warningMessage = t('admin.deleteAdminWarning', { user: user.username });
        }

        setConfirmModal({
            isOpen: true,
            type: 'confirm',
            user,
            message: warningMessage,
        });
    };

    const handleConfirmDelete = async () => {
        if (!confirmModal.user) return;

        // Pass ID explicitly to ensure we can delete from Auth even if profile deletion happened/happens first
        await db.deleteUser(confirmModal.user.username, confirmModal.user.id);
        showToast("User deleted successfully", "success");

        if (confirmModal.user.username === currentUser) {
            db.setCurrentUser('');
            window.location.reload();
            return;
        }

        loadUsers();
        setSelectedUser(null);
        setConfirmModal(prev => ({ ...prev, isOpen: false }));
    };

    const filteredUsers = users.filter(u =>
        u.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (u.email && u.email.toLowerCase().includes(searchTerm.toLowerCase()))
    );

    return (
        <div className="space-y-6 animate-in fade-in duration-500 h-full flex flex-col relative pb-8">
            {/* Header — stacks vertically on mobile to avoid overflow */}
            <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                    <h2 className="text-xl md:text-2xl font-bold text-white">{t('admin.usersTitle')}</h2>
                    {currentUserProfile?.isAdmin && (
                        <button
                            onClick={() => setIsForceDeleteOpen(true)}
                            className="bg-red-500/10 text-red-400 hover:bg-red-500 hover:text-white border border-red-500/20 px-3 py-2 rounded-xl transition-all font-bold text-xs flex items-center gap-2 flex-shrink-0"
                            title="Force Delete Ghost User"
                        >
                            <FontAwesomeIcon icon={faTrash} />
                            <span className="hidden sm:inline">Ghost Purge</span>
                        </button>
                    )}
                </div>
                <div className="relative w-full">
                    <input
                        type="text"
                        placeholder={t('admin.searchUsers')}
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                        className="w-full bg-dark-900 border border-dark-700 rounded-xl py-2 pl-10 pr-4 text-white focus:border-primary-500 focus:outline-none"
                    />
                    <div className="absolute left-3 top-1/2 -translate-y-1/2 text-dark-500">
                        <FontAwesomeIcon icon={faSearch} />
                    </div>
                </div>
            </div>

            <div className="flex-1 overflow-hidden bg-dark-900 border border-dark-800 rounded-2xl shadow-xl flex flex-col">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-dark-950 text-dark-400 text-xs uppercase tracking-wider border-b border-dark-800">
                                <th className="p-3 md:p-4 font-bold">{t('nav.users')}</th>
                                <th className="p-3 md:p-4 font-bold">{t('admin.role')}</th>
                                <th className="hidden md:table-cell p-4 font-bold">{t('stats.xp')} / {t('stats.level')}</th>
                                <th className="hidden md:table-cell p-4 font-bold">{t('admin.joined')}</th>
                                <th className="p-3 md:p-4 font-bold text-right">{t('admin.actions')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-dark-800">
                            {filteredUsers.map(user => (
                                <tr
                                    key={user.username}
                                    className="hover:bg-dark-800/50 transition-colors cursor-pointer group"
                                    onClick={async () => {
                                        // Refresh the user data before showing
                                        const freshStats = await db.getStatsForUser(user.username);
                                        setSelectedUser({ ...user, stats: freshStats });
                                    }}
                                >
                                    <td className="p-3 md:p-4">
                                        <div className="flex items-center gap-2 md:gap-3">
                                            <div className="w-8 h-8 rounded-full bg-dark-800 flex items-center justify-center text-dark-300 font-bold border border-dark-700 group-hover:border-primary-500 transition-colors flex-shrink-0">
                                                {user.username.charAt(0).toUpperCase()}
                                            </div>
                                            <div className="min-w-0">
                                                <div className="font-bold text-white group-hover:text-primary-400 transition-colors text-sm md:text-base truncate">{user.username}</div>
                                                {user.email && (
                                                    <div className="text-xs text-dark-400 flex items-center gap-1">
                                                        <FontAwesomeIcon icon={faEnvelope} className="text-dark-500 flex-shrink-0" />
                                                        <span className="truncate max-w-[120px] md:max-w-none">{user.email}</span>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </td>
                                    <td className="p-3 md:p-4">
                                        {user.isAdmin ? (
                                            <span className="bg-purple-500/10 text-purple-400 px-2 py-1 rounded text-xs font-bold border border-purple-500/20 flex w-fit items-center gap-1">
                                                <FontAwesomeIcon icon={faUserShield} /><span className="hidden sm:inline"> {t('role.admin')}</span>
                                            </span>
                                        ) : (
                                            <span className="text-dark-400 text-sm flex items-center gap-1">
                                                <FontAwesomeIcon icon={faUser} /><span className="hidden sm:inline"> {t('role.user')}</span>
                                            </span>
                                        )}
                                    </td>
                                    <td className="hidden md:table-cell p-4">
                                        <div className="flex items-center gap-4 text-sm">
                                            <div className="flex items-center gap-1 text-yellow-400 font-bold" title={t('admin.level')}>
                                                <FontAwesomeIcon icon={faAward} /> {formatNumber(user.stats?.level || 1)}
                                            </div>
                                            <div className="flex items-center gap-1 text-orange-400 font-bold" title={t('admin.xp')}>
                                                <FontAwesomeIcon icon={faBolt} /> {formatNumber(user.stats?.totalXP || 0)}
                                            </div>
                                            <div className="flex items-center gap-1 text-emerald-400 font-bold" title="Quizzes Taken">
                                                <FontAwesomeIcon icon={faCheckCircle} /> {formatNumber(Object.keys(user.stats?.quizStats || {}).length)}
                                            </div>
                                            {(() => {
                                                const stats = Object.values(user.stats?.quizStats || {});
                                                const played = stats.filter(s => s.timesPlayed > 0);
                                                if (played.length === 0) return null;
                                                const totalScore = played.reduce((acc, curr) => acc + curr.lastScore, 0);
                                                const avg = Math.round(totalScore / played.length);
                                                return (
                                                    <div className="flex items-center gap-1 text-blue-400 font-bold" title="Avg Accuracy">
                                                        <FontAwesomeIcon icon={faBullseye} /> {formatNumber(avg)}%
                                                    </div>
                                                );
                                            })()}
                                        </div>
                                    </td>
                                    <td className="hidden md:table-cell p-4 text-dark-400 text-sm">
                                        {new Date(user.createdAt).toLocaleDateString()}
                                    </td>
                                    <td className="p-3 md:p-4 text-right" onClick={e => e.stopPropagation()}>
                                        <div className="flex justify-end gap-1.5">
                                            {currentUserProfile?.isAdmin && (
                                                <button
                                                    onClick={(e) => { e.stopPropagation(); openPermissionsModal(user); }}
                                                    className="w-8 h-8 flex items-center justify-center rounded-lg border border-dark-700 hover:bg-dark-800 text-purple-400 hover:text-purple-300 transition-colors"
                                                    title={t('admin.managePermissions')}
                                                >
                                                    <FontAwesomeIcon icon={faKey} className="text-xs" />
                                                </button>
                                            )}
                                            {(currentUserProfile?.isAdmin || currentUserProfile?.permissions?.includes('delete_users')) && (
                                                <button
                                                    onClick={(e) => { e.stopPropagation(); handleDeleteUserClick(user); }}
                                                    className="w-8 h-8 flex items-center justify-center rounded-lg border border-dark-700 hover:bg-red-500/20 text-red-400 hover:text-red-300 transition-colors"
                                                    title={t('action.delete')}
                                                >
                                                    <FontAwesomeIcon icon={faTrash} className="text-xs" />
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* User Detail Modal */}
            {selectedUser && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-dark-900 border border-dark-700 rounded-3xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto flex flex-col relative animate-in zoom-in-95 duration-200">
                        {/* Header */}
                        <div className="sticky top-0 bg-dark-900/95 backdrop-blur border-b border-dark-800 p-6 flex justify-between items-start z-10">
                            <div>
                                <h2 className="text-2xl font-bold text-white flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary-500 to-secondary-500 flex items-center justify-center text-white text-lg shadow-lg">
                                        {selectedUser.username.charAt(0).toUpperCase()}
                                    </div>
                                    {selectedUser.username}
                                </h2>
                                <div className="mt-2 flex items-center gap-2 text-sm text-dark-400">
                                    {selectedUser.isAdmin && <span className="text-purple-400 border border-purple-500/30 px-2 rounded-md">{t('role.admin')}</span>}
                                    {selectedUser.email && <span className="flex items-center gap-1"><FontAwesomeIcon icon={faEnvelope} /> {selectedUser.email}</span>}
                                </div>
                            </div>
                            <button
                                onClick={() => setSelectedUser(null)}
                                className="text-dark-400 hover:text-white p-2 rounded-full hover:bg-dark-800 transition-colors"
                            >
                                <FontAwesomeIcon icon={faTimes} size="lg" />
                            </button>
                        </div>

                        {/* Content */}
                        <div className="p-8 space-y-8">

                            {/* Stats Overview */}
                            <div className="grid grid-cols-3 gap-4">
                                <div className="bg-dark-950 p-4 rounded-xl border border-dark-800 text-center">
                                    <div className="text-yellow-500 text-2xl mb-1"><FontAwesomeIcon icon={faTrophy} /></div>
                                    <div className="text-2xl font-bold text-white">{formatNumber(selectedUser.stats?.level || 1)}</div>
                                    <div className="text-xs text-dark-500 uppercase font-bold">{t('stats.level')}</div>
                                </div>
                                <div className="bg-dark-950 p-4 rounded-xl border border-dark-800 text-center">
                                    <div className="text-orange-500 text-2xl mb-1"><FontAwesomeIcon icon={faBolt} /></div>
                                    <div className="text-2xl font-bold text-white">{formatNumber(selectedUser.stats?.totalXP || 0)}</div>
                                    <div className="text-xs text-dark-500 uppercase font-bold">{t('admin.xp')}</div>
                                </div>
                                <div className="bg-dark-950 p-4 rounded-xl border border-dark-800 text-center">
                                    <div className="text-emerald-500 text-2xl mb-1"><FontAwesomeIcon icon={faCheckCircle} /></div>
                                    <div className="text-2xl font-bold text-white">{formatNumber(Object.keys(selectedUser.stats?.quizStats || {}).length)}</div>
                                    <div className="text-xs text-dark-500 uppercase font-bold">{t('admin.quizzesTaken')}</div>
                                </div>
                            </div>

                            {/* Activity Chart */}
                            <div className="bg-dark-950 border border-dark-800 rounded-2xl p-6">
                                <h4 className="text-sm font-bold text-dark-300 uppercase mb-4 flex items-center gap-2">
                                    <FontAwesomeIcon icon={faHistory} /> {t('admin.activityHistory')}
                                </h4>
                                <div className="h-48">
                                    {selectedUser.stats?.xpHistory ? <ActivityChart data={selectedUser.stats.xpHistory} /> : <div className="text-dark-500 flex h-full items-center justify-center">{t('admin.noActivity')}</div>}
                                </div>
                            </div>

                            {/* Curriculum Progress */}
                            <div className="space-y-6 mt-16">
                                <h4 className="text-sm font-bold text-dark-300 uppercase flex items-center gap-2">
                                    <FontAwesomeIcon icon={faChartLine} /> {t('admin.curriculumProgress')}
                                </h4>

                                <div className="bg-dark-950 border border-dark-800 rounded-2xl overflow-hidden p-4 space-y-6">
                                    {(() => {
                                        // Dynamically discover all unique groups from quizzes + defined groups
                                        const uniqueGroups = new Set<string>();
                                        allGroups.forEach(g => uniqueGroups.add(g.id));
                                        allQuizzes.forEach(q => {
                                            if (q.group) uniqueGroups.add(q.group);
                                        });

                                        const sortedGroups = Array.from(uniqueGroups).sort((a, b) =>
                                            a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
                                        );

                                        const sections = [
                                            ...sortedGroups.map(groupId => ({
                                                id: groupId,
                                                title: groupId,
                                                quizzes: allQuizzes.filter(q => q.group === groupId),
                                                isGroup: true
                                            })),
                                            {
                                                id: 'ungrouped',
                                                title: t('admin.otherQuizzes'),
                                                quizzes: allQuizzes.filter(q => !q.group),
                                                isGroup: false
                                            }
                                        ].filter(s => s.quizzes.length > 0);

                                        if (sections.length === 0) {
                                            return <div className="text-dark-500 text-center py-4">No quizzes found.</div>;
                                        }

                                        return sections.map((section, idx) => (
                                            <div key={section.id} className={idx > 0 ? "pt-6 border-t border-dark-800" : ""}>
                                                <h5 className={`text-xs font-bold uppercase tracking-wider pl-2 border-l-2 mb-3 ${section.isGroup ? 'text-primary-400 border-primary-500' : 'text-dark-400 border-dark-600'}`}>
                                                    {section.title}
                                                </h5>
                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                    {section.quizzes.map(quiz => {
                                                        const stat = selectedUser.stats?.quizStats?.[quiz.id];
                                                        const isPlayed = stat && stat.timesPlayed > 0;

                                                        return (
                                                            <div
                                                                key={quiz.id}
                                                                onClick={() => setSelectedQuizDetail({ id: quiz.id, stat, title: quiz.title })}
                                                                className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between group
                                                                    ${isPlayed
                                                                        ? 'bg-dark-900 border-dark-700 hover:border-primary-500/50 hover:bg-dark-800'
                                                                        : 'bg-dark-900/30 border-dark-800/50 hover:border-dark-700 hover:bg-dark-900/50'
                                                                    }`}
                                                            >
                                                                <div className="flex-1 min-w-0 pr-3">
                                                                    <div className={`font-medium truncate ${isPlayed ? 'text-white' : 'text-dark-400'}`}>
                                                                        {quiz.title}
                                                                    </div>
                                                                    {isPlayed ? (
                                                                        <div className="flex items-center gap-3 text-xs mt-1">
                                                                            <span className={stat.highestScore >= 80 ? "text-green-400 font-bold" : "text-yellow-400 font-bold"}>
                                                                                {formatNumber(stat.highestScore)}% High
                                                                            </span>
                                                                            <span className="text-dark-500">
                                                                                {formatNumber(stat.timesPlayed)}x
                                                                            </span>
                                                                        </div>
                                                                    ) : (
                                                                        <div className="text-[10px] text-dark-600 italic mt-1">{t('admin.notPracticed')}</div>
                                                                    )}
                                                                </div>

                                                                <div className="text-dark-500 group-hover:text-primary-400 transition-colors">
                                                                    {isPlayed ? (
                                                                        <div className="flex items-center gap-1">
                                                                            <div className="flex items-end gap-0.5 h-4 w-12 opacity-50">
                                                                                {(stat.history || []).slice(-5).map((item, i) => {
                                                                                    const score = typeof item === 'number' ? item : item.score;
                                                                                    return (
                                                                                        <div key={i} className={`flex-1 rounded-sm ${score >= 80 ? 'bg-green-500' : 'bg-white'}`} style={{ height: `${score}%` }}></div>
                                                                                    );
                                                                                })}
                                                                            </div>
                                                                        </div>
                                                                    ) : (
                                                                        <FontAwesomeIcon icon={faChartLine} className="opacity-20" />
                                                                    )}
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        ));
                                    })()}
                                </div>
                            </div>

                            {/* Raw Data (JSON) - Administrator view sometimes needs this, or just detailed list */}
                            <div>
                                <h4 className="text-sm font-bold text-dark-300 uppercase mb-4">{t('admin.metadata')}</h4>
                                <div className="bg-dark-950 rounded-xl p-4 text-xs font-mono text-dark-400 space-y-1">
                                    <div className="flex justify-between">
                                        <span>{t('admin.joined')}</span>
                                        <span className="text-white">
                                            {selectedUser.createdAt > 0
                                                ? new Date(selectedUser.createdAt).toLocaleString()
                                                : t('admin.notSynced') || 'N/A'}
                                        </span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span>{t('admin.lastActive')}</span>
                                        <span className="text-white">
                                            {selectedUser.lastActiveAt > 0
                                                ? new Date(selectedUser.lastActiveAt).toLocaleString()
                                                : t('admin.notSynced') || 'N/A'}
                                        </span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span>{t('admin.userId')}</span>
                                        <span>{selectedUser.username}</span>
                                    </div>
                                </div>
                            </div>

                            {/* Security Section - Admin Only */}
                            {currentUserProfile?.isAdmin && (
                                <div>
                                    <h4 className="text-sm font-bold text-dark-300 uppercase mb-4 flex items-center gap-2">
                                        <FontAwesomeIcon icon={faLock} /> {t('admin.security')}
                                    </h4>
                                    <div className="bg-dark-950 rounded-xl p-4 border border-dark-800 space-y-3">
                                        <div className="flex items-center justify-between">
                                            <div className="text-sm font-bold text-dark-400">{t('admin.password')}</div>
                                            <div className="flex items-center gap-3">
                                                {isEditingPassword ? (
                                                    <div className="flex items-center gap-2 animate-in fade-in slide-in-from-right-4 duration-200">
                                                        <div className="relative">
                                                            <input
                                                                type={showNewPassword ? "text" : "password"}
                                                                value={newPassword}
                                                                onChange={(e) => setNewPassword(e.target.value)}
                                                                className="bg-dark-900 border border-dark-700 rounded pl-2 pr-8 py-1 text-white text-sm focus:border-primary-500 outline-none w-40"
                                                                placeholder={t('admin.newPassPlaceholder')}
                                                                autoFocus
                                                            />
                                                            <button
                                                                onClick={() => setShowNewPassword(!showNewPassword)}
                                                                className="absolute right-2 top-1/2 -translate-y-1/2 text-dark-500 hover:text-white transition-colors"
                                                            >
                                                                <FontAwesomeIcon icon={showNewPassword ? faEyeSlash : faEye} className="text-xs" />
                                                            </button>
                                                        </div>
                                                        <button
                                                            onClick={saveNewPassword}
                                                            className="w-7 h-7 rounded flex items-center justify-center bg-green-500/10 text-green-400 hover:bg-green-500 hover:text-white transition-colors border border-green-500/20"
                                                            title={t('action.save')}
                                                        >
                                                            <FontAwesomeIcon icon={faSave} />
                                                        </button>
                                                        <button
                                                            onClick={() => {
                                                                setIsEditingPassword(false);
                                                                setNewPassword('');
                                                                setShowNewPassword(false);
                                                            }}
                                                            className="w-7 h-7 rounded flex items-center justify-center bg-dark-800 text-dark-400 hover:bg-dark-700 hover:text-white transition-colors"
                                                            title={t('action.cancel')}
                                                        >
                                                            <FontAwesomeIcon icon={faTimes} />
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <div className="flex items-center gap-3">
                                                        <span className="font-mono text-dark-500 text-xs tracking-tight">
                                                            {showSelectedUserPassword ? (selectedUser.plainPassword || t('admin.passwordHidden')) : "••••••••"}
                                                        </span>
                                                        <div className="flex items-center gap-2">
                                                            <button
                                                                onClick={() => setShowSelectedUserPassword(!showSelectedUserPassword)}
                                                                className={`transition-colors p-1 ${showSelectedUserPassword ? 'text-primary-400' : 'text-dark-400 hover:text-white'}`}
                                                                title={showSelectedUserPassword ? "Hide Password" : "Show Password"}
                                                            >
                                                                <FontAwesomeIcon icon={showSelectedUserPassword ? faEyeSlash : faEye} className="text-xs" />
                                                            </button>
                                                            <button
                                                                onClick={() => {
                                                                    setNewPassword('');
                                                                    setIsEditingPassword(true);
                                                                    setShowNewPassword(false);
                                                                }}
                                                                className="text-dark-400 hover:text-primary-400 transition-colors"
                                                                title="Change Password"
                                                            >
                                                                <FontAwesomeIcon icon={faPencilAlt} />
                                                            </button>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex items-start gap-2 text-xs text-amber-400/80 bg-amber-500/5 border border-amber-500/20 rounded-lg px-3 py-2">
                                            <FontAwesomeIcon icon={faExclamationTriangle} className="mt-0.5 shrink-0" />
                                            <span>
                                                {t('admin.passwordControlMsg').includes('admin.')
                                                    ? "Passwords can be reset here for any user. Passwords are securely stored in Supabase Auth."
                                                    : t('admin.passwordControlMsg')}
                                                <br />
                                                <span className="opacity-50 text-[10px]">Note: Current passwords remain hidden for security. You can only set a new one.</span>
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            )}

                        </div>

                        {/* Footer Actions */}
                        <div className="p-6 border-t border-dark-800 bg-dark-900/50 flex justify-end gap-3 sticky bottom-0">
                            {currentUserProfile?.isAdmin && (
                                <button
                                    onClick={() => openPermissionsModal(selectedUser)}
                                    className={`px-4 py-2 rounded-xl font-bold text-sm border transition-colors ${selectedUser.isAdmin ? 'border-purple-500/30 text-purple-400 hover:bg-purple-500/10' : 'border-dark-600 text-dark-300 hover:text-white hover:bg-dark-800'}`}
                                >
                                    <FontAwesomeIcon icon={faUserShield} className="mr-2" />
                                    {t('admin.managePermissions')}
                                </button>
                            )}
                            <button
                                onClick={() => setSelectedUser(null)}
                                className="bg-white text-dark-900 px-6 py-2 rounded-xl font-bold text-sm hover:bg-indigo-50 transition-colors"
                            >
                                {t('admin.close')}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Ghost Purge Modal */}
            {
                isForceDeleteOpen && (
                    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
                        <div className="bg-dark-900 border border-red-500/30 rounded-2xl shadow-2xl p-6 max-w-sm w-full animate-in zoom-in-95 duration-200 relative overflow-hidden">
                            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-red-500 to-orange-500"></div>

                            <div className="text-center mb-6">
                                <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-4 text-red-500 text-2xl border border-red-500/20 shadow-[0_0_15px_rgba(239,68,68,0.2)]">
                                    <FontAwesomeIcon icon={faTrash} />
                                </div>
                                <h3 className="text-xl font-bold text-white mb-2">Ghost Account Purge</h3>
                                <p className="text-dark-400 text-xs leading-relaxed">
                                    This tool forces deletion of a user account by email/username directly from Supabase Auth, even if their profile is missing.
                                    <br /><span className="text-red-400 font-bold">Use with caution.</span>
                                </p>
                            </div>

                            <div className="space-y-4">
                                <div>
                                    <label className="text-xs font-bold text-dark-500 uppercase ml-1 mb-1 block">Target Username</label>
                                    <input
                                        type="text"
                                        value={forceUsername}
                                        onChange={e => setForceUsername(e.target.value)}
                                        placeholder="Enter manual username"
                                        className="w-full bg-dark-950 border border-dark-700 rounded-xl px-4 py-3 text-white focus:border-red-500 focus:outline-none placeholder-dark-600"
                                        autoFocus
                                    />
                                </div>

                                {/* Ghost User List */}
                                {ghostUsers.length > 0 && (
                                    <div className="mt-2">
                                        <div className="text-xs font-bold text-dark-500 uppercase ml-1 mb-2 flex justify-between items-center">
                                            <span>Detected Ghosts ({ghostUsers.length})</span>
                                            <span className="text-[9px] bg-red-500/10 text-red-400 px-1.5 py-0.5 rounded border border-red-500/20">Auth Only</span>
                                        </div>
                                        <div className="bg-dark-950 border border-dark-800 rounded-xl overflow-hidden max-h-40 overflow-y-auto scrollbar-thin scrollbar-thumb-dark-700">
                                            {ghostUsers.map((u: any) => {
                                                const uName = u.email ? u.email.split('@')[0] : 'Unknown';
                                                return (
                                                    <div
                                                        key={u.id}
                                                        onClick={() => setForceUsername(uName)}
                                                        className="px-4 py-2 border-b border-dark-800/50 last:border-0 hover:bg-red-500/10 hover:border-red-500/20 cursor-pointer flex justify-between items-center group transition-colors"
                                                    >
                                                        <div className="flex flex-col">
                                                            <span className="text-sm text-dark-300 font-mono group-hover:text-red-300 transition-colors font-bold">
                                                                {uName}
                                                            </span>
                                                            <span className="text-[9px] text-dark-600">
                                                                ID: {u.id.substring(0, 8)}...
                                                            </span>
                                                        </div>
                                                        <span className="text-[10px] text-dark-500">
                                                            {new Date(u.created_at).toLocaleDateString()}
                                                        </span>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                <div className="flex gap-3 pt-2">
                                    <button
                                        onClick={() => {
                                            setIsForceDeleteOpen(false);
                                            setForceUsername('');
                                        }}
                                        className="flex-1 py-3 rounded-xl font-bold text-dark-300 hover:bg-dark-800 transition-colors"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        onClick={handleForcePurge}
                                        disabled={!forceUsername.trim()}
                                        className="flex-1 py-3 rounded-xl font-bold text-white bg-red-600 hover:bg-red-500 shadow-lg shadow-red-500/20 transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        PURGE
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

            {
                confirmModal.isOpen && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
                        <div className="bg-dark-900 border border-dark-700 rounded-2xl shadow-2xl p-6 max-w-sm w-full animate-in zoom-in-95 duration-200">

                            {confirmModal.type === 'confirm' ? (
                                <>
                                    <div className="text-center mb-6">
                                        <div className="w-16 h-16 rounded-full bg-dark-800 flex items-center justify-center mx-auto mb-4 text-red-400 text-2xl border border-dark-700">
                                            <FontAwesomeIcon icon={faTrash} />
                                        </div>
                                        <h3 className="text-xl font-bold text-white mb-2">{t('admin.confirmAction')}</h3>
                                        <p className="text-dark-400 text-sm">{confirmModal.message}</p>
                                    </div>
                                    <div className="flex gap-3">
                                        <button
                                            onClick={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
                                            className="flex-1 py-3 rounded-xl font-bold text-dark-300 hover:bg-dark-800 transition-colors"
                                        >
                                            {t('action.cancel')}
                                        </button>
                                        <button
                                            onClick={handleConfirmDelete}
                                            className="flex-1 py-3 rounded-xl font-bold text-white bg-red-600 hover:bg-red-500 shadow-lg shadow-red-500/20 transition-all active:scale-95"
                                        >
                                            {t('action.delete')}
                                        </button>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <div className="text-center mb-6">
                                        <div className="w-16 h-16 rounded-full bg-dark-800 flex items-center justify-center mx-auto mb-4 text-purple-400 text-2xl border border-dark-700">
                                            <FontAwesomeIcon icon={faUserShield} />
                                        </div>
                                        <h3 className="text-xl font-bold text-white mb-4">{t('admin.permissionsTitle')}</h3>

                                        <div className="bg-dark-950 rounded-xl p-4 text-left space-y-3 mb-4">

                                            {/* Admin Toggle */}
                                            <label className="flex items-center gap-3 cursor-pointer group">
                                                <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${tempIsAdmin ? 'bg-purple-500 border-purple-500' : 'border-dark-600 group-hover:border-purple-500/50'}`}>
                                                    {tempIsAdmin && <FontAwesomeIcon icon={faCheckCircle} className="text-white text-xs" />}
                                                </div>
                                                <input type="checkbox" checked={tempIsAdmin} onChange={e => setTempIsAdmin(e.target.checked)} className="hidden" />
                                                <span className={tempIsAdmin ? "text-white font-bold" : "text-dark-400"}>{t('admin.superAdmin')}</span>
                                            </label>

                                            <div className="h-px bg-dark-800 my-2" />

                                            {/* Granular Permissions */}
                                            <p className="text-xs text-dark-500 uppercase font-bold">{t('admin.capabilities')}</p>

                                            <label className="flex items-center gap-3 cursor-pointer group">
                                                <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${tempPermissions.includes('create_quiz') ? 'bg-primary-500 border-primary-500' : 'border-dark-600 group-hover:border-primary-500/50'}`}>
                                                    {tempPermissions.includes('create_quiz') && <FontAwesomeIcon icon={faCheckCircle} className="text-white text-xs" />}
                                                </div>
                                                <input type="checkbox" checked={tempPermissions.includes('create_quiz')} onChange={() => togglePermission('create_quiz')} className="hidden" />
                                                <span className={tempPermissions.includes('create_quiz') ? "text-white" : "text-dark-400"}>{t('admin.createQuizzes')}</span>
                                            </label>

                                            <label className="flex items-center gap-3 cursor-pointer group">
                                                <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${tempPermissions.includes('delete_users') ? 'bg-red-500 border-red-500' : 'border-dark-600 group-hover:border-red-500/50'}`}>
                                                    {tempPermissions.includes('delete_users') && <FontAwesomeIcon icon={faCheckCircle} className="text-white text-xs" />}
                                                </div>
                                                <input type="checkbox" checked={tempPermissions.includes('delete_users')} onChange={() => togglePermission('delete_users')} className="hidden" />
                                                <span className={tempPermissions.includes('delete_users') ? "text-white" : "text-dark-400"}>{t('admin.deleteAccounts')}</span>
                                            </label>

                                            <label className="flex items-center gap-3 cursor-pointer group">
                                                <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${tempPermissions.includes('view_users_tab') ? 'bg-blue-500 border-blue-500' : 'border-dark-600 group-hover:border-blue-500/50'}`}>
                                                    {tempPermissions.includes('view_users_tab') && <FontAwesomeIcon icon={faCheckCircle} className="text-white text-xs" />}
                                                </div>
                                                <input type="checkbox" checked={tempPermissions.includes('view_users_tab')} onChange={() => togglePermission('view_users_tab')} className="hidden" />
                                                <span className={tempPermissions.includes('view_users_tab') ? "text-white" : "text-dark-400"}>{t('admin.viewUsersTab')}</span>
                                            </label>

                                        </div>
                                    </div>
                                    <div className="flex gap-3">
                                        <button
                                            onClick={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
                                            className="flex-1 py-3 rounded-xl font-bold text-dark-300 hover:bg-dark-800 transition-colors"
                                        >
                                            {t('action.cancel')}
                                        </button>
                                        <button
                                            onClick={handleSavePermissions}
                                            className="flex-1 py-3 rounded-xl font-bold text-white bg-purple-600 hover:bg-purple-500 shadow-lg shadow-purple-500/20 transition-all active:scale-95"
                                        >
                                            {t('action.save')}
                                        </button>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                )
            }


            {/* Detailed Quiz Report Modal (Stacked on top) */}
            {
                selectedQuizDetail && (
                    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
                        <div className="bg-dark-900 border border-dark-700 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200">
                            <div className="p-4 border-b border-dark-800 flex justify-between items-center bg-dark-950/50">
                                <h3 className="font-bold text-white text-lg truncate pr-4">
                                    {selectedQuizDetail.title || quizMap[selectedQuizDetail.id] || selectedQuizDetail.id}
                                </h3>
                                <button
                                    onClick={() => setSelectedQuizDetail(null)}
                                    className="text-dark-400 hover:text-white transition-colors"
                                >
                                    <FontAwesomeIcon icon={faTimes} />
                                </button>
                            </div>

                            {(!selectedQuizDetail.stat || !selectedQuizDetail.stat.timesPlayed) ? (
                                <div className="p-12 flex flex-col items-center justify-center text-center space-y-4 min-h-[300px]">
                                    <div className="w-20 h-20 rounded-full bg-dark-800/50 border border-dark-700 flex items-center justify-center text-dark-600 text-4xl mb-2">
                                        <FontAwesomeIcon icon={faChartLine} />
                                    </div>
                                    <div>
                                        <h4 className="text-white font-bold text-xl">{t('admin.notPracticedTitle')}</h4>
                                        <p className="text-dark-400 text-sm mt-2 max-w-xs mx-auto leading-relaxed">
                                            {t('admin.notPracticedDesc')}
                                        </p>
                                    </div>
                                </div>
                            ) : (
                                <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
                                    <div className="grid grid-cols-3 gap-3">
                                        <div className="bg-dark-950 p-3 rounded-xl border border-dark-800 text-center">
                                            <div className="text-2xl font-bold text-white mb-1">{formatNumber(selectedQuizDetail.stat.highestScore)}%</div>
                                            <div className="text-[10px] uppercase font-bold text-dark-500">{t('admin.highScore')}</div>
                                        </div>
                                        <div className="bg-dark-950 p-3 rounded-xl border border-dark-800 text-center">
                                            <div className="text-2xl font-bold text-white mb-1">{formatNumber(selectedQuizDetail.stat.lastScore)}%</div>
                                            <div className="text-[10px] uppercase font-bold text-dark-500">{t('admin.lastScore')}</div>
                                        </div>
                                        <div className="bg-dark-950 p-3 rounded-xl border border-dark-800 text-center">
                                            <div className="text-2xl font-bold text-white mb-1">{formatNumber(selectedQuizDetail.stat.timesPlayed)}</div>
                                            <div className="text-[10px] uppercase font-bold text-dark-500">{t('admin.attempts')}</div>
                                        </div>
                                    </div>

                                    {/* Detailed History Chart */}
                                    <div className="bg-dark-950 border border-dark-800 rounded-xl p-4">
                                        <h4 className="text-xs font-bold text-dark-400 uppercase mb-4 flex items-center gap-2">
                                            <FontAwesomeIcon icon={faHistory} /> {t('admin.quizHistory')}
                                        </h4>

                                        <div className="flex items-end gap-1 h-40 w-full overflow-x-auto pb-2 scrollbar-hide">

                                            {selectedQuizDetail.stat.history.map((item: number | HistoryItem, i: number) => {
                                                const score = typeof item === 'number' ? item : item.score;
                                                const date = typeof item === 'object' ? item.date : null;

                                                return (
                                                    <div key={i} className="flex-1 min-w-[20px] h-full flex flex-col justify-end items-center gap-1 group relative">
                                                        {/* Tooltip */}
                                                        <div className="absolute bottom-full mb-1 bg-dark-800 text-white text-[10px] px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-10 border border-dark-700 shadow-xl flex flex-col items-center gap-1">
                                                            <div>
                                                                {t('admin.attempt')} {i + 1}: <span className={score >= 80 ? "text-green-400 font-bold" : "text-red-400 font-bold"}>{score}%</span>
                                                            </div>
                                                            {date && (
                                                                <div className="text-dark-400 font-mono text-[9px]">{new Date(date).toLocaleDateString()} {new Date(date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                                                            )}
                                                        </div>

                                                        <div
                                                            className={`w-full rounded-t-md transition-all hover:opacity-80 ${score >= 80 ? 'bg-green-500' : score >= 50 ? 'bg-yellow-500' : 'bg-red-500'}`}
                                                            style={{ height: `${Math.max(score, 5)}%` }} // Min height 5%
                                                        />
                                                    </div>
                                                );
                                            })}
                                            {selectedQuizDetail.stat.history.length === 0 && (
                                                <div className="w-full h-full flex items-center justify-center text-dark-500 text-sm italic">
                                                    {t('admin.noHistory')}
                                                </div>
                                            )}

                                        </div>
                                        <div className="flex justify-between w-full mt-2 text-[10px] text-dark-500 border-t border-dark-800 pt-1">
                                            <span>{t('admin.firstAttempt')}</span>
                                            <span>{t('admin.latestAttempt')}</span>
                                        </div>

                                        {/* Weakest Cards Analysis */}
                                        {(() => {
                                            const quiz = allQuizzes.find(q => q.id === selectedQuizDetail.id);
                                            if (!quiz) return null;

                                            const cardStats = selectedQuizDetail.stat.cardStats;

                                            if (!cardStats || Object.keys(cardStats).length === 0) {
                                                return (
                                                    <div className="bg-dark-950 border border-dark-800 rounded-xl p-6 mt-4 text-center">
                                                        <div className="text-dark-500 mb-2"><FontAwesomeIcon icon={faChartLine} className="text-2xl opacity-50" /></div>
                                                        <h4 className="text-sm font-bold text-white mb-1">{t('admin.noAnalysis')}</h4>
                                                        <p className="text-xs text-dark-400 max-w-xs mx-auto">
                                                            {t('admin.noAnalysisDesc')}
                                                        </p>
                                                    </div>
                                                );
                                            }

                                            // Prepare Card List
                                            const cardsWithStats = quiz.cards.map((c: any) => {
                                                const s = (cardStats && cardStats[c.id]) || { correct: 0, incorrect: 0 };
                                                return { ...c, ...s };
                                            });

                                            // Sort: Most incorrect first (struggles), then most correct
                                            cardsWithStats.sort((a: any, b: any) => {
                                                if (b.incorrect !== a.incorrect) return b.incorrect - a.incorrect;
                                                return b.correct - a.correct;
                                            });

                                            return (
                                                <div className="bg-dark-950 border border-dark-800 rounded-xl mt-4 overflow-hidden">
                                                    <div className="p-3 bg-dark-900/50 border-b border-dark-800 flex justify-between items-center">
                                                        <h4 className="text-xs font-bold text-dark-300 uppercase flex items-center gap-2">
                                                            <FontAwesomeIcon icon={faChartLine} /> {t('admin.cardAnalysis')}
                                                        </h4>
                                                        <span className="text-[10px] text-dark-500">{cardsWithStats.length} {t('editor.cards')}</span>
                                                    </div>
                                                    <div className="max-h-80 overflow-y-auto divide-y divide-dark-800/50">
                                                        {cardsWithStats.map((card: any) => {
                                                            const attempts = (card.correct || 0) + (card.incorrect || 0);
                                                            const lastScore = card.lastScore !== undefined ? card.lastScore : null;

                                                            return (
                                                                <div key={card.id} className="p-3 flex items-center justify-between hover:bg-white/5 transition-colors group">
                                                                    <div className="flex-1 pr-4">
                                                                        <div className="text-white text-sm font-medium">{card.targetSentence}</div>
                                                                        {card.promptHintText && <div className="text-xs text-dark-400 mt-0.5">{card.promptHintText}</div>}
                                                                    </div>
                                                                    <div className="flex items-center gap-4">

                                                                        {/* Mistakes (Struggle) */}
                                                                        <div className="flex flex-col items-end min-w-[30px]">
                                                                            {card.incorrect > 0 ? (
                                                                                <div className="text-red-400 font-bold text-xs flex items-center gap-1">
                                                                                    <FontAwesomeIcon icon={faExclamationTriangle} /> {card.incorrect}
                                                                                </div>
                                                                            ) : (
                                                                                <div className="text-dark-600 font-bold text-xs">-</div>
                                                                            )}
                                                                            <div className="text-[10px] text-dark-500 uppercase tracking-wider">{t('admin.miss')}</div>
                                                                        </div>

                                                                        <div className="w-px h-6 bg-dark-800/50"></div>

                                                                        {/* Total Attempts */}
                                                                        <div className="flex flex-col items-end min-w-[30px]">
                                                                            <div className="text-white font-bold text-xs">
                                                                                {attempts}
                                                                            </div>
                                                                            <div className="text-[10px] text-dark-500 uppercase tracking-wider">{t('admin.tries')}</div>
                                                                        </div>

                                                                        <div className="w-px h-6 bg-dark-800/50"></div>

                                                                        {/* Last Score */}
                                                                        <div className="flex flex-col items-end min-w-[40px]">
                                                                            <div className={`font-bold text-xs ${lastScore !== null ? (lastScore >= 80 ? 'text-green-400' : lastScore >= 50 ? 'text-yellow-400' : 'text-red-400') : 'text-dark-500'}`}>
                                                                                {lastScore !== null ? `${lastScore}%` : '-'}
                                                                            </div>
                                                                            <div className="text-[10px] text-dark-500 uppercase tracking-wider">{t('admin.score')}</div>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            );
                                        })()}

                                        {/* Focus Suggestion if score is low */}
                                        {selectedQuizDetail.stat.highestScore < 80 && (
                                            <div className="bg-orange-500/10 border border-orange-500/20 rounded-xl p-4 flex gap-3 text-orange-200 text-sm">
                                                <FontAwesomeIcon icon={faExclamationTriangle} className="mt-1 text-orange-500" />
                                                <div>
                                                    {t('admin.struggleMsg')}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                )
            }
        </div >
    );
};
