import type { Quiz, Asset, UserStats, AppSettings, ID, Group, UserProfile } from './types';
import { supabase } from './supabase';

// Keep local DB for caching or offline support if we want, but let's strictly use Supabase for now to solve the sync issue.
// Actually, to make the migration easier, let's implement the DB interface using purely Supabase calls.
// Where cached data is needed, we can use local variables or React Query later.

// Initial Data
export const INITIAL_STATS: UserStats = {
    totalXP: 0,
    level: 1,
    currentStreakDays: 0,
    lastStudyDate: 0,
    quizStats: {},
    unlockedQuizzes: [],
    unlockedGroups: [],
    xpHistory: {},
};

export const INITIAL_SETTINGS: AppSettings = {
    interfaceLanguage: 'en',
    theme: 'auto',
    ttsVoicePreference: {},
    masterPassword: '',
    adminPassword: 'HikariFrench2026',
};

// Helper to map DB snake_case to CamelCase if needed, but we used jsonb for complex objects so it should match.

// Cache for performance
let _quizCache: Quiz[] | null = null;
let _groupCache: Group[] | null = null;

export const db = {
    // Auth - Proxies to Supabase Auth
    async registerUser(profile: UserProfile): Promise<void> {
        // This is now handled by Supabase SignUp, but we might need to update the profile table
        // if we are editing a user.
        // For new users, use signUp (handled in LoginView usually).
        // This function might be interpreting 'register' as 'update profile' or 'create local user'.
        // Let's assume this updates the public.profiles table.
        const user = await this.getCurrentUserObject();
        if (user && user.id) {
            const { error } = await supabase.from('profiles').upsert({
                id: user.id as any, // Supabase types might conflict slightly with 'ID' type alias
                username: profile.username,
                email: profile.email,
                is_admin: profile.role === 'admin'
                // Add other fields map
            });
            if (error) console.error("Error updating profile:", error);
        }
    },

    async signOut(): Promise<void> {
        await supabase.auth.signOut();
        localStorage.removeItem('hikari_user');
        localStorage.removeItem('admin_session');
        localStorage.removeItem('guest_session'); // Clear guest session too
        // Force cleanup of Supabase token just in case
        localStorage.removeItem('sb-cpfhpsjrfvxwtbenylkp-auth-token');
    },

    async getUser(username: string): Promise<UserProfile | undefined> {
        // Fetch by username
        const { data, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('username', username)
            .single();

        if (error || !data) return undefined;
        return {
            id: data.id,
            username: data.username,
            name: data.username, // Map username to name if missing
            email: data.email,
            role: data.is_admin || data.role === 'admin' ? 'admin' : 'user',
            createdAt: 0, // Not tracking in profile currently
            lastActiveAt: data.last_active_at || 0,
            plainPassword: data.plain_password, // ADDED
            permissions: data.permissions || [],
            isAdmin: !!data.is_admin
        };
    },

    async getUserByEmail(email: string): Promise<UserProfile | undefined> {
        const { data, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('email', email)
            .single();

        if (error || !data) return undefined;
        return {
            id: data.id,
            username: data.username,
            name: data.username,
            email: data.email,
            role: data.is_admin || data.role === 'admin' ? 'admin' : 'user',
            createdAt: 0,
            lastActiveAt: data.last_active_at || 0,
            plainPassword: data.plain_password, // ADDED
            permissions: data.permissions || []
        };
    },

    async getAllProfiles(): Promise<UserProfile[]> {
        const { data, error } = await supabase.from('profiles').select('*');
        if (error || !data) return [];
        return data.map(d => ({
            id: d.id,
            username: d.username,
            name: d.username,
            email: d.email,
            role: d.is_admin || d.role === 'admin' ? 'admin' : 'user',
            createdAt: d.created_at || 0,
            lastActiveAt: d.last_active_at || 0,
            plainPassword: d.plain_password,
            permissions: d.permissions || [],
            isAdmin: !!d.is_admin
        }));
    },

    async updateUser(profile: UserProfile): Promise<void> {
        if (profile.id) {
            // Update profile metadata in profiles table
            await supabase.from('profiles').update({
                username: profile.username,
                is_admin: profile.role === 'admin' || profile.role === ('admin' as any) || profile.isAdmin,
                last_active_at: profile.lastActiveAt,
                plain_password: profile.passwordHash || profile.plainPassword, // Update the sync field
                permissions: profile.permissions || []
            }).eq('id', profile.id);

            // If passwordHash is set, update the Supabase Auth password too
            if (profile.passwordHash) {
                const { error } = await supabase.auth.updateUser({
                    password: profile.passwordHash
                });
                if (error) {
                    console.error("Error updating auth password:", error);
                    throw error;
                }
            }
        }
    },

    async deleteUser(username: string, userId?: string): Promise<void> {
        let user = await this.getUser(username);

        // If profile not found but ID provided, proceed with ID cleanup
        if (!user && userId) {
            console.log("User profile not found, attempting direct cleanup with ID:", userId);
            user = { id: userId, username } as any;
        }

        if (!user || !user.id) {
            console.error("Cannot delete user: User not found");
            return;
        }

        // Delete from user_stats first (foreign key constraint usually handles this if cascading, but let's be safe)
        const { error: statsError } = await supabase.from('user_stats').delete().eq('user_id', user.id);
        if (statsError) console.error("Error deleting user stats:", statsError);

        // Delete from profiles
        const { error: profileError } = await supabase.from('profiles').delete().eq('id', user.id);

        if (profileError) {
            console.error("Error deleting user profile:", profileError);
            throw new Error(`Failed to delete user: ${profileError.message}`);
        }

        // 3. Delete from Auth (The "Super Delete" to free up the email/username)
        // This uses the secure database function 'delete_user_fully' we just created.
        const { error: authError } = await supabase.rpc('delete_user_fully', { target_user_id: user.id });

        if (authError) {
            console.error("Error deleting user from Auth:", authError);
            throw new Error(`Profile deleted, but Auth removal failed: ${authError.message}`);
        } else {
            console.log(`User ${username} (${user.id}) fully deleted (Profile + Auth).`);
        }
    },

    async deleteUserByEmail(usernameOrEmail: string): Promise<void> {
        let email = usernameOrEmail.trim().toLowerCase();
        if (!email.includes('@')) {
            const clean = email.replace(/[^a-z0-9]/g, '');
            email = `${clean}@hikarico.app`;
        }

        console.log(`Attempting to force delete via email: ${email}`);
        const { error } = await supabase.rpc('delete_user_by_email', { target_email: email });

        if (error) {
            console.error("Error force deleting user:", error);
            throw new Error(error.message);
        }
    },

    async getGhostUsers(): Promise<{ id: string, email: string, created_at: string }[]> {
        const { data, error } = await supabase.rpc('get_ghost_users');
        if (error) {
            console.error("Error fetching ghost users:", error);
            // Don't throw, just return empty list as it might be permission/RPC missing
            return [];
        }
        return data || [];
    },

    async adminResetPassword(userId: string, newPassword: string): Promise<void> {
        const { error } = await supabase.rpc('admin_reset_password', {
            target_user_id: userId,
            new_password: newPassword
        });
        if (error) {
            console.error("Error resetting password:", error);
            throw new Error(error.message);
        }
    },

    // Quizzes
    async getQuiz(id: ID): Promise<Quiz | undefined> {
        const { data, error } = await supabase
            .from('quizzes')
            .select('*')
            .eq('id', id)
            .single();

        if (error || !data) return undefined;
        // Transform back
        return {
            id: data.id,
            title: data.title,
            description: data.description,
            languageTarget: data.language_target as any,
            cards: data.cards || [],
            playOrder: data.play_order || 'inOrder',
            status: data.status || 'published',
            passingGoalPercent: data.passing_goal_percent || 80,
            password: data.password,
            group: data.group || undefined,
            autoStopTimeout: data.auto_stop_timeout,
            visibleIn: data.visible_in || 'both',
            createdAt: data.created_at,
            updatedAt: data.updated_at,
            deletedAt: data.deleted_at,
            version: data.version,
            createdBy: data.created_by
        } as Quiz;
    },

    async getAllQuizzes(includeDeleted = false): Promise<Quiz[]> {


        // Simple caching strategy:
        // If we have a cache, and we are asking for standard non-deleted quizzes, filter the cache.
        if (_quizCache) {
            if (includeDeleted) return [..._quizCache];
            return _quizCache.filter(q => !q.deletedAt);
        }

        // We always fetch ALL (including deleted) to populate the cache, then filter locally
        // This makes the cache useful for both calls.

        const { data, error } = await supabase.from('quizzes').select('*'); // Initial fetch all
        if (error || !data) return [];

        const mapped = data.map(q => ({
            id: q.id,
            title: q.title,
            description: q.description,
            languageTarget: q.language_target || 'fr',
            cards: q.cards || [],
            playOrder: q.play_order || 'inOrder',
            status: q.status || 'published',
            passingGoalPercent: q.passing_goal_percent || 80,
            password: q.password,
            group: q.group,
            autoStopTimeout: q.auto_stop_timeout,
            visibleIn: q.visible_in || 'both',
            createdAt: q.created_at,
            updatedAt: q.updated_at,
            deletedAt: q.deleted_at,
            version: q.version,
        })) as Quiz[];

        _quizCache = mapped;

        if (includeDeleted) return [..._quizCache];
        return _quizCache.filter(q => !q.deletedAt);
    },

    async saveQuiz(quiz: Quiz): Promise<ID> {
        const user = await this.getCurrentUserObject();

        // 1. Auto-create Group if needed (Prevents 'quizzes_group_fkey' errors)
        if (quiz.group && quiz.group.trim()) {
            const groupName = quiz.group.trim();
            const { error: groupError } = await supabase.from('groups').upsert({
                id: groupName,
                title: groupName,
                updated_at: Date.now()
            }, { onConflict: 'id', ignoreDuplicates: true });

            if (groupError) console.warn("Auto-creating group warning:", groupError);
        }

        console.log("Saving Quiz. User:", user);

        const payload = {
            id: quiz.id,
            title: quiz.title,
            description: quiz.description,
            language_target: quiz.languageTarget || 'fr',
            cards: quiz.cards,
            play_order: quiz.playOrder || 'inOrder',
            status: quiz.status || 'published',
            passing_goal_percent: quiz.passingGoalPercent || 80,
            password: quiz.password || null,
            group: quiz.group || null,
            auto_stop_timeout: quiz.autoStopTimeout || null,
            visible_in: quiz.visibleIn || 'both',
            created_at: quiz.createdAt || Date.now(),
            updated_at: Date.now(),
            deleted_at: quiz.deletedAt || null,
            version: quiz.version || 1,
            created_by: user?.id || null,
        };
        console.log("Quiz Payload:", payload);

        const { error } = await supabase.from('quizzes').upsert(payload);

        if (error) {
            console.error("Error saving quiz:", error);

            const msg = error.message || '';

            if (msg.includes("quizzes_created_by_fkey")) {
                throw new Error("Database Error: User Profile Link Broken. Please run the 'Fix Quiz Foreign Key' SQL script.");
            }

            if (msg.includes("group") || (error.details && error.details.includes("group"))) {
                throw new Error(`Database Error: The Group '${quiz.group}' does not exist. We tried to auto-create it but failed.`);
            }

            if (msg.includes("foreign key constraint")) {
                throw new Error(`Database Error: Constraint Violation (${msg}).`);
            }

            throw error;
        }
        this.invalidateQuizCache();
        this.invalidateGroupCache();
        return quiz.id;
    },

    invalidateQuizCache() {
        _quizCache = null;
    },

    async deleteQuizSoft(id: ID): Promise<void> {
        await supabase.from('quizzes').update({ deleted_at: Date.now() }).eq('id', id);
        this.invalidateQuizCache();
    },

    async deleteQuizHard(id: ID): Promise<void> {
        await supabase.from('quizzes').delete().eq('id', id);
        this.invalidateQuizCache();
    },

    // Assets
    async getAsset(id: ID): Promise<Asset | undefined> {
        const { data, error } = await supabase.from('assets').select('*').eq('id', id).single();
        if (error || !data) return undefined;
        return {
            id: data.id,
            data: data.data,
            type: data.type as any,
            createdAt: data.created_at
        };
    },
    async saveAsset(asset: Asset): Promise<ID> {
        const { error } = await supabase.from('assets').upsert({
            id: asset.id,
            data: asset.data,
            type: asset.type,
            created_at: asset.createdAt
        });
        if (error) throw error;
        return asset.id;
    },
    async deleteAsset(id: ID): Promise<void> {
        await supabase.from('assets').delete().eq('id', id);
    },

    // Groups
    async getGroup(id: ID): Promise<Group | undefined> {
        const { data } = await supabase.from('groups').select('*').eq('id', id).single();
        if (!data) return undefined;
        return {
            id: data.id,
            title: data.title,
            description: data.description,
            icon: data.icon,
            sortOrder: data.sort_order,
            isLocked: data.is_locked,
            passwordHash: data.password_hash,
            password: data.password_hash // Map hash to password property for compatibility
        } as Group;
    },
    async saveGroup(group: Group): Promise<ID> {
        // Handle old backup format: groups may only have id, password, createdAt, updatedAt
        const pwd = group.passwordHash || group.password;
        const { error } = await supabase.from('groups').upsert({
            id: group.id,
            title: group.title || group.id,
            description: group.description || null,
            icon: group.icon || null,
            sort_order: group.sortOrder || 0,
            is_locked: group.isLocked || (!!pwd),
            password_hash: pwd || null
        });
        if (error) {
            console.error("Error saving group:", error);
            throw error;
        }
        this.invalidateGroupCache();
        return group.id;
    },

    async getAllGroups(): Promise<Group[]> {
        if (_groupCache) return [..._groupCache];

        const { data } = await supabase.from('groups').select('*');
        if (!data) return [];

        const mapped = data.map(g => ({
            id: g.id,
            title: g.title,
            description: g.description,
            icon: g.icon,
            sortOrder: g.sort_order,
            isLocked: g.is_locked,
            passwordHash: g.password_hash,
            password: g.password_hash
        })) as Group[];

        _groupCache = mapped;
        return mapped;
    },

    invalidateGroupCache() {
        _groupCache = null;
    },
    async deleteGroup(id: ID): Promise<void> {
        await supabase.from('groups').delete().eq('id', id);
        this.invalidateGroupCache();
    },
    async getUniqueGroupNames(): Promise<string[]> {
        const groups = await this.getAllGroups();
        return groups.map(g => g.id); // Or title? Logic seemed to be IDs.
    },

    // Import/Export
    async exportData(): Promise<any> {
        const quizzes = await this.getAllQuizzes(true);
        const groups = await this.getAllGroups();
        const { data: assets } = await supabase.from('assets').select('*');

        return {
            quizzes,
            groups,
            assets: (assets || []).map(a => ({
                id: a.id,
                data: a.data,
                type: a.type,
                createdAt: a.created_at
            }))
        };
    },

    async importData(data: any, onProgress?: (current: number, total: number) => void): Promise<{ count: number; errors: string[] }> {
        let count = 0;
        let errors: string[] = [];

        const totalItems = (Array.isArray(data.quizzes) ? data.quizzes.length : 0) +
            (Array.isArray(data.groups) ? data.groups.length : 0) +
            (Array.isArray(data.assets) ? data.assets.length : 0);

        let processed = 0;
        const update = () => {
            processed++;
            if (onProgress) onProgress(processed, totalItems);
        };

        // Assets First (Quizzes might depend on them for previews in some cases, though usually IDs are enough)
        if (Array.isArray(data.assets)) {
            for (const a of data.assets) {
                try {
                    await this.saveAsset(a);
                    count++;
                } catch (e: any) {
                    errors.push(`Asset "${a.id}": ${e?.message || String(e)}`);
                }
                update();
            }
        }

        // Groups
        if (Array.isArray(data.groups)) {
            for (const g of data.groups) {
                try {
                    await this.saveGroup(g);
                    count++;
                } catch (e: any) {
                    errors.push(`Group "${g.id}": ${e?.message || String(e)}`);
                }
                update();
            }
        }

        // Quizzes
        if (Array.isArray(data.quizzes)) {
            for (const q of data.quizzes) {
                try {
                    await this.saveQuiz(q);
                    count++;
                } catch (e: any) {
                    errors.push(`Quiz "${q.title}": ${e?.message || String(e)}`);
                }
                update();
            }
        }

        return { count, errors };
    },

    // Stats
    async getStats(): Promise<UserStats> {
        const user = await this.getCurrentUserObject();
        if (!user || !user.id) return { ...INITIAL_STATS };

        const { data, error } = await supabase
            .from('user_stats')
            .select('*')
            .eq('user_id', user.id)
            .single();

        if (error || !data) {
            // Row might not exist yet — create it
            await supabase.from('user_stats').upsert({
                user_id: user.id,
                total_xp: 0, level: 1, current_streak_days: 0,
                last_study_date: 0, quiz_stats: {}, xp_history: {},
                unlocked_quizzes: [], unlocked_groups: []
            });
            return JSON.parse(JSON.stringify(INITIAL_STATS));
        }

        return {
            totalXP: data.total_xp || 0,
            level: data.level || 1,
            currentStreakDays: data.current_streak_days || 0,
            lastStudyDate: data.last_study_date || 0,
            quizStats: (data.quiz_stats as any) || {},
            xpHistory: (data.xp_history as any) || {},
            unlockedQuizzes: (data.unlocked_quizzes as any) || [],
            unlockedGroups: (data.unlocked_groups as any) || [],
        };
    },

    async saveStats(stats: UserStats): Promise<void> {
        const user = await this.getCurrentUserObject();
        if (!user || !user.id) return;

        const { error } = await supabase.from('user_stats').upsert({
            user_id: user.id,
            total_xp: stats.totalXP,
            level: stats.level,
            current_streak_days: stats.currentStreakDays,
            last_study_date: stats.lastStudyDate,
            quiz_stats: stats.quizStats,
            xp_history: stats.xpHistory,
            unlocked_quizzes: stats.unlockedQuizzes || [],
            unlocked_groups: stats.unlockedGroups || [],
        });

        if (error) {
            console.error("Supabase stats save error:", error);
            throw new Error(`Failed to save stats: ${error.message}. Please ensure you have run the latest SQL update script.`);
        }
    },

    async updateUserProgress(xpEarned: number, quizId: ID, score: number): Promise<UserStats> {
        // Reuse the logic from before, but this time it calls getStats/saveStats which proxy to DB
        const stats = await this.getStats();

        // Update XP
        stats.totalXP += xpEarned;

        // Update Daily XP History
        const todayStr = new Date().toISOString().split('T')[0];
        if (!stats.xpHistory) stats.xpHistory = {};
        stats.xpHistory[todayStr] = (stats.xpHistory[todayStr] || 0) + xpEarned;

        stats.level = Math.floor(1 + Math.sqrt(stats.totalXP / 100));

        if (!stats.quizStats) stats.quizStats = {};
        if (!stats.quizStats[quizId]) {
            stats.quizStats[quizId] = {
                timesPlayed: 0,
                lastScore: 0,
                highestScore: 0,
                lastPlayedAt: 0,
                history: []
            };
        }
        const qs = stats.quizStats[quizId];
        qs.timesPlayed++;
        qs.lastScore = score;
        qs.highestScore = Math.max(qs.highestScore, score);
        qs.lastPlayedAt = Date.now();
        qs.history.push({ score, date: Date.now() });
        if (qs.history.length > 10) qs.history.shift();

        // Streak logic (Same as before)
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const lastDate = new Date(stats.lastStudyDate);
        const lastStudyDay = new Date(lastDate.getFullYear(), lastDate.getMonth(), lastDate.getDate()).getTime();
        const oneDay = 24 * 60 * 60 * 1000;

        if (today !== lastStudyDay) {
            if (today - lastStudyDay === oneDay) {
                stats.currentStreakDays++;
            } else if (today > lastStudyDay) {
                stats.currentStreakDays = 1; // Reset or start
            }
        }
        stats.lastStudyDate = Date.now();

        await this.saveStats(stats);
        return stats;
    },

    async recordCardAction(quizId: ID, cardId: ID, isCorrect: boolean, score?: number): Promise<void> {
        const stats = await this.getStats();
        if (!stats.quizStats[quizId]) {
            // init if missing
            stats.quizStats[quizId] = {
                timesPlayed: 0,
                lastScore: 0,
                highestScore: 0,
                lastPlayedAt: 0,
                history: []
            };
        }
        const qs = stats.quizStats[quizId];
        if (!qs.cardStats) qs.cardStats = {};
        if (!qs.cardStats[cardId]) qs.cardStats[cardId] = { correct: 0, incorrect: 0, lastScore: 0 };

        if (isCorrect) qs.cardStats[cardId].correct++;
        else qs.cardStats[cardId].incorrect++;

        if (score !== undefined) qs.cardStats[cardId].lastScore = score;

        await this.saveStats(stats);
    },

    async getStatsForUser(username: string): Promise<UserStats> {
        // Find user ID from username
        const user = await this.getUser(username);
        if (!user || !user.id) return { ...INITIAL_STATS };

        const { data } = await supabase
            .from('user_stats')
            .select('*')
            .eq('user_id', user.id)
            .single();

        if (!data) return { ...INITIAL_STATS };

        return {
            totalXP: data.total_xp || 0,
            level: data.level || 1,
            currentStreakDays: data.current_streak_days || 0,
            lastStudyDate: data.last_study_date || 0,
            quizStats: (data.quiz_stats as any) || {},
            xpHistory: (data.xp_history as any) || {},
            unlockedQuizzes: (data.unlocked_quizzes as any) || [],
            unlockedGroups: (data.unlocked_groups as any) || [],
        };
    },

    async getAllUserStats(): Promise<{ username: string; xp: number; level: number; streak: number }[]> {
        // Fetch all user_stats
        const { data: statsData, error } = await supabase
            .from('user_stats')
            .select('user_id, total_xp, level, current_streak_days');

        if (error || !statsData || statsData.length === 0) return [];

        // Fetch all profiles to map user_id -> username
        const { data: profilesData } = await supabase
            .from('profiles')
            .select('id, username');

        const profileMap: Record<string, string> = {};
        (profilesData || []).forEach((p: any) => {
            profileMap[p.id] = p.username;
        });

        return statsData
            .map((item: any) => ({
                username: profileMap[item.user_id] || 'Unknown',
                xp: item.total_xp || 0,
                level: item.level || 1,
                streak: item.current_streak_days || 0,
            }))
            .filter(u => u.username !== 'Unknown')
            .sort((a, b) => {
                if (b.level !== a.level) return b.level - a.level;
                return b.xp - a.xp;
            });
    },

    // Session Management Helper
    getCurrentUser(): string {
        // Check Supabase session token in localStorage (real logged-in user)
        const session = localStorage.getItem('sb-cpfhpsjrfvxwtbenylkp-auth-token');
        if (session) {
            return localStorage.getItem('hikari_user') || '';
        }
        // Check for intentional guest session
        if (localStorage.getItem('guest_session') === 'true') {
            return 'Guest';
        }
        // No session at all = not logged in
        return '';
    },

    setCurrentUser(username: string) {
        localStorage.setItem('hikari_user', username);
    },

    async getCurrentUserObject(): Promise<{ id: string; email?: string } | null> {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.user) return null;
        return { id: session.user.id, email: session.user.email };
    },

    async recordActivity(): Promise<void> {
        const user = await this.getCurrentUserObject();
        if (!user) return;
        await supabase.from('profiles').update({
            last_active_at: Date.now()
        }).eq('id', user.id);
    },

    // Settings
    async getSettings(): Promise<AppSettings> {
        // 1. App-wide settings from Supabase system_settings
        const { data: sysData } = await supabase.from('system_settings').select('admin_password, master_password').eq('id', 1).single();
        const storedAdmin = sysData?.admin_password || 'HikariFrench2026';
        const storedMaster = sysData?.master_password || '';

        // 2. Per-user settings from profiles
        const user = await this.getCurrentUserObject();
        if (user && user.id) {
            const { data } = await supabase.from('profiles').select('interface_language, theme').eq('id', user.id).single();
            if (data) {
                return {
                    ...INITIAL_SETTINGS,
                    interfaceLanguage: (data.interface_language as any) || 'en',
                    theme: (data.theme as any) || 'auto',
                    adminPassword: storedAdmin,
                    masterPassword: storedMaster,
                };
            }
        }
        return { ...INITIAL_SETTINGS, adminPassword: storedAdmin, masterPassword: storedMaster };
    },

    async saveSettings(settings: AppSettings): Promise<void> {
        // 1. Save global settings to Supabase
        const updateObj: any = {};
        if (settings.adminPassword !== undefined) updateObj.admin_password = settings.adminPassword;
        if (settings.masterPassword !== undefined) updateObj.master_password = settings.masterPassword;

        if (Object.keys(updateObj).length > 0) {
            // Use upsert instead of update to ensure row exists
            const { error } = await supabase.from('system_settings').upsert({ id: 1, ...updateObj });
            if (error) {
                console.error("Error saving system settings:", error);
                throw new Error(`Failed to save settings: ${error.message}. Please ensure the system_settings table exists.`);
            }
        }

        // 2. Local fallback for offline/instant access
        if (settings.adminPassword !== undefined) localStorage.setItem('hikari_admin_password', settings.adminPassword);
        if (settings.masterPassword !== undefined) localStorage.setItem('hikari_master_password', settings.masterPassword);

        // 3. Save per-user preferences
        const user = await this.getCurrentUserObject();
        if (user && user.id) {
            await supabase.from('profiles').update({
                interface_language: settings.interfaceLanguage,
                theme: settings.theme
            }).eq('id', user.id);
        }
    },

    // Default Data Loader
    async checkAndLoadDefaultData() {
        // Check if quizzes exist in PUBLIC table
        const quizzes = await this.getAllQuizzes(true);
        if (quizzes.length > 0) return;

        console.log("No global data found, attempting to seed from backup...");
        try {
            const response = await fetch('/default_backup.json');
            if (!response.ok) return;
            const data = await response.json();

            // Import logic customized for Supabase
            // We need to be authenticated as Admin to write to public quizzes usually,
            // but our RLS allows any authenticated user currently.

            const user = await this.getCurrentUserObject();
            if (!user) {
                console.log("Must be logged in to seed database.");
                return;
            }

            if (Array.isArray(data.quizzes)) {
                for (const q of data.quizzes) {
                    await this.saveQuiz(q);
                }
            }
            if (Array.isArray(data.groups)) {
                for (const g of data.groups) {
                    await this.saveGroup(g);
                }
            }
            console.log("Seeding complete.");
        } catch (e) {
            console.error("Seeding failed", e);
        }
    },

    // Stub
    async resetAll() {
        // Dangerous in cloud DB!
        // Maybe just clear local stats?
    }
};
