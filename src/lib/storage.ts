import type { SessionSnapshot, ID } from './types';

const SESSION_KEY_PREFIX = 'hikari_session_';

export const sessionManager = {
    saveSession: (snapshot: SessionSnapshot) => {
        localStorage.setItem(SESSION_KEY_PREFIX + snapshot.quizId, JSON.stringify(snapshot));
        // Also store "last active" pointer?
        localStorage.setItem('hikari_last_active_quiz', snapshot.quizId);
    },

    getSession: (quizId: ID): SessionSnapshot | null => {
        const data = localStorage.getItem(SESSION_KEY_PREFIX + quizId);
        if (!data) return null;
        try {
            return JSON.parse(data);
        } catch (e) {
            console.error("Failed to parse session", e);
            return null;
        }
    },

    clearSession: (quizId: ID) => {
        localStorage.removeItem(SESSION_KEY_PREFIX + quizId);
        if (localStorage.getItem('hikari_last_active_quiz') === quizId) {
            localStorage.removeItem('hikari_last_active_quiz');
        }
    },

    hasSession: (quizId: ID): boolean => {
        return !!localStorage.getItem(SESSION_KEY_PREFIX + quizId);
    },

    getAllSessions: (): SessionSnapshot[] => {
        const sessions: SessionSnapshot[] = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && key.startsWith(SESSION_KEY_PREFIX)) {
                try {
                    const val = localStorage.getItem(key);
                    if (val) sessions.push(JSON.parse(val));
                } catch (e) {
                    // ignore corrupted
                }
            }
        }
        return sessions;
    }
};
