// Grading Types
export type TokenStatus = 'correct' | 'missing' | 'extra' | 'accent-error' | 'substitution';

export interface GradedToken {
    text: string;
    status: TokenStatus;
    userText?: string; // What the user actually said (useful for substitution/accent error)
}

export interface GradingResult {
    score: number; // 0-100 Core Score (Words correct)
    accentScore: number; // 0-100 Accent Score (Words correct AND accents correct)
    tokens: GradedToken[];
    isPass: boolean;
}

import { normalizeNumber, areHomophones } from './textNormalization';

// Normalize helpers
const normalizeCore = (text: string) =>
    normalizeNumber(text.toLowerCase())
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "") // Strip accents
        .replace(/[''‘`’]/g, "") // Remove quotes entirely for core match (l'ami -> lami)
        .replace(/[^\p{L}\p{N}\s]/gu, "") // Keep only letters, numbers, spaces
        .replace(/\s{2,}/g, " ")
        .trim().split(' ').filter(Boolean);

const normalizeAccent = (text: string) =>
    normalizeNumber(text.toLowerCase())
        .replace(/[''‘`’]/g, "'") // Normalize quotes to standard single quote
        .replace(/[^\p{L}\p{N}\s']/gu, "") // Keep letters, numbers, spaces, and single quote
        .replace(/\s{2,}/g, " ")
        .trim().split(' ').filter(Boolean);

// Levenshtein Matrix Calculation
const calculateMatrix = (t: string[], u: string[]) => {
    const m = Array(t.length + 1).fill(null).map(() => Array(u.length + 1).fill(0));
    for (let i = 0; i <= t.length; i++) m[i][0] = i;
    for (let j = 0; j <= u.length; j++) m[0][j] = j;

    for (let i = 1; i <= t.length; i++) {
        for (let j = 1; j <= u.length; j++) {
            const cost = t[i - 1] === u[j - 1] ? 0 : 1;
            m[i][j] = Math.min(
                m[i - 1][j] + 1,      // Deletion (Missing)
                m[i][j - 1] + 1,      // Insertion (Extra)
                m[i - 1][j - 1] + cost  // Substitution
            );
        }
    }
    return m;
};

export const gradeResponse = (targetSentence: string, userTranscript: string): GradingResult => {
    const targetCore = normalizeCore(targetSentence);
    const userCore = normalizeCore(userTranscript);

    const targetAccent = normalizeAccent(targetSentence);
    const userAccent = normalizeAccent(userTranscript);

    // If empty input
    if (userCore.length === 0) {
        return {
            score: 0,
            accentScore: 0,
            tokens: targetAccent.map(t => ({ text: t, status: 'missing' })),
            isPass: false
        };
    }

    // matrix[i][j] corresponds to target[i-1] and user[j-1]
    const matrix = calculateMatrix(targetCore, userCore);

    // Backtrack
    let i = targetCore.length;
    let j = userCore.length;

    const diff: GradedToken[] = [];
    let coreMatches = 0;
    let accentMatches = 0;

    while (i > 0 || j > 0) {
        if (i > 0 && j > 0 && (targetCore[i - 1] === userCore[j - 1] || areHomophones(targetCore[i - 1], userCore[j - 1]))) {
            // MATCH (Core)
            const tWord = targetAccent[i - 1];
            const uWord = userAccent[j - 1];

            if (tWord === uWord || areHomophones(tWord, uWord)) {
                diff.unshift({ text: tWord, status: 'correct' });
                accentMatches++;
            } else {
                diff.unshift({ text: uWord, status: 'accent-error', userText: uWord });
                diff[0].text = tWord; // Force display target word
            }
            coreMatches++;
            i--; j--;
        } else if (j > 0 && (i === 0 || matrix[i][j - 1] <= matrix[i - 1][j] && matrix[i][j - 1] <= matrix[i - 1][j - 1])) {
            // INSERTION (Extra word from user)
            diff.unshift({ text: userAccent[j - 1], status: 'extra' });
            j--;
        } else if (i > 0 && (j === 0 || matrix[i - 1][j] <= matrix[i][j - 1] && matrix[i - 1][j] <= matrix[i - 1][j - 1])) {
            // DELETION (Missing word in target)
            diff.unshift({ text: targetAccent[i - 1], status: 'missing' });
            i--;
        } else {
            // SUBSTITUTION
            diff.unshift({ text: userAccent[j - 1], status: 'extra' });
            diff.unshift({ text: targetAccent[i - 1], status: 'missing' });
            i--; j--;
        }
    }

    // STRICTER SCORING: 
    // Penalize extra words. Score = Matches / Max(TargetWords, UserWords)
    const totalWords = Math.max(targetCore.length, userCore.length);
    const coreScore = totalWords > 0 ? Math.round((coreMatches / totalWords) * 100) : 0;
    const accentScore = totalWords > 0 ? Math.round((accentMatches / totalWords) * 100) : 0;

    return {
        score: coreScore,
        accentScore,
        tokens: diff,
        isPass: coreScore >= 70
    };
};
