export const BAD_WORDS = [
    // English
    'fuck', 'shit', 'bitch', 'asshole', 'dick', 'pussy', 'cunt', 'nigger', 'faggot', 'whore', 'slut',
    'bastard', 'cock', 'wanker', 'twat', 'dyke', 'retard', 'rape', 'molester', 'sex', 'penis', 'vagina', 'porn', 'xxx',

    // Arabic (Proper Arabic Script)
    'كس', 'شرموطة', 'شرموط', 'قحبة', 'خرا', 'زبي', 'زب', 'منيك', 'عير', 'طيز',
    'نيك', 'عرص', 'فاجرة', 'داعر', 'لوطي', 'سكس', 'بظر', 'محارم', 'عاهرة', 'قواد',

    // Arabic (Common Transliterations - kept for safety)
    'kos', 'kus', 'sharmouta', 'sharmoota', 'gahba', 'khara', 'ayre', 'zob', 'manyak', 'teez',

    // French
    'merde', 'putain', 'salope', 'connard', 'enculé', 'encule', 'batard', 'bâtard', 'fils de pute',
    'couille', 'bite', 'chatte', 'nique', 'pd', 'pédé', 'pétasse', 'conne', 'suce', 'foutre'
];

/**
 * Checks if the text contains any profanity from the predefined list.
 * Note: This uses a simple inclusion check which is strict but safer for usernames.
 */
export const containsProfanity = (text: string): boolean => {
    const lowerText = text.toLowerCase();
    // We check if the text explicitly includes any of the bad words
    // For usernames like "superfucker123", this is desirable.
    // However, we must be careful with short words.
    // We removed ambiguous ones like "ass" (in Class, Bass) to avoid false positives.
    return BAD_WORDS.some(word => lowerText.includes(word));
};

export const MAX_USERNAME_LENGTH = 20;
export const MAX_EMAIL_LENGTH = 100;
export const MAX_PASSWORD_LENGTH = 100;
