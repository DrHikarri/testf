export type ID = string;
export type Timestamp = number;
export type PlayOrder = 'inOrder' | 'random';
export type QuizStatus = 'draft' | 'published';
export type LangCode = 'en' | 'fr' | 'ar';
export type ThemeMode = 'light' | 'dark' | 'auto';
export type ViewState = 'dashboard' | 'library' | 'study' | 'flashcards' | 'practice' | 'adminLogin' | 'adminDashboard' | 'adminUsers' | 'quizEditor' | 'settings' | 'trash' | 'login' | 'translator';

export interface Asset {
    id: ID;
    data: string; // Base64 data URI
    type: 'image' | 'audio';
    createdAt: Timestamp;
}

export interface Card {
    id: ID;
    quizId: ID;
    // Prompt
    promptImageId?: ID;      // Link to Asset
    promptHintImageId?: ID;  // Link to Asset (New Requirement)
    promptHintText?: string; // (New Requirement)
    // Target
    targetSentence: string;
    acceptedVariants: string[]; // Alternate correct answers
    // Audio
    audioOverrideId?: ID;    // Link to Asset
}

export interface Quiz {
    id: ID;
    title: string;
    description?: string; // Added description
    languageTarget: 'fr' | 'en' | 'ar';
    cards: Card[];
    playOrder: PlayOrder;
    status: QuizStatus;
    passingGoalPercent: number;
    password?: string;
    group?: string;
    autoStopTimeout?: number;
    visibleIn?: 'practice' | 'study' | 'both';
    createdAt: Timestamp;
    updatedAt: Timestamp;
    deletedAt?: Timestamp;
    version?: number; // Added version
    createdBy?: string; // Added createdBy
}

export interface HistoryItem {
    score: number;
    date: number;
}

export interface QuizStat {
    timesPlayed: number;
    lastScore: number;
    highestScore: number;
    lastPlayedAt: Timestamp;
    history: (number | HistoryItem)[]; // Store last 10 scores (backward compatible)
    cardStats?: Record<ID, { correct: number; incorrect: number; lastScore?: number }>; // CardID -> Stats
}

export interface Group {
    id: ID;
    title: string;
    description?: string;
    icon?: string;
    sortOrder?: number;
    isLocked?: boolean;
    passwordHash?: string;
    password?: string; // Compatibility alias
    createdAt?: Timestamp;
    updatedAt?: Timestamp;
}

export interface UserProfile {
    id?: string; // UUID from Supabase
    username: string;
    name?: string;
    email?: string;
    role?: 'user' | 'admin';
    passwordHash?: string; // Deprecated/Unused in frontend for Supabase
    createdAt: Timestamp;
    lastActiveAt: Timestamp;
    isAdmin?: boolean; // Legacy
    permissions?: string[];
    plainPassword?: string; // Admin-visible plain text password
}

export interface UserStats {
    totalXP: number;
    level: number;
    currentStreakDays: number;
    lastStudyDate: Timestamp; // For streak calculation
    quizStats: Record<ID, QuizStat>; // Keyed by QuizID
    unlockedQuizzes: ID[]; // Quizzes permanently unlocked by user
    unlockedGroups: ID[]; // Groups permanently unlocked by user
    xpHistory: Record<string, number>; // Key: 'YYYY-MM-DD', Value: XP earned
    totalCardsLearned?: number;
}

// Session Snapshot (LocalStorage - Ephemeral)
export interface SessionSnapshot {
    quizId: ID;
    quizUpdatedAt: Timestamp; // Version check
    startedAt: Timestamp;
    lastActiveAt: Timestamp;
    cardsQueue: ID[]; // Array of Card IDs
    currentIndex: number;
    answers: Array<{
        cardId: ID;
        userTranscript: string;
        isCorrect: boolean;
        score: number; // 0-100
        timestamp: Timestamp;
    }>;
}

export interface AppSettings {
    interfaceLanguage: LangCode;
    theme: ThemeMode;
    ttsVoicePreference: Record<string, string>; // language -> voiceURI
    masterPassword?: string; // Global unlock code
    adminPassword?: string; // Admin specific password
}

export const ADMIN_SALT = "hikari-french-salt"; // Simple salt for future logic
