
/**
 * Normalizes French text for speech recognition grading.
 * Handles:
 * - Numbers (0-1000+)
 * - Ordinals (1er, 2e, 5ème...)
 * - Common abbreviations
 */

const NUMBER_MAP: Record<string, string> = {
    '0': 'zéro', '1': 'un', '2': 'deux', '3': 'trois', '4': 'quatre', '5': 'cinq',
    '6': 'six', '7': 'sept', '8': 'huit', '9': 'neuf', '10': 'dix',
    '11': 'onze', '12': 'douze', '13': 'treize', '14': 'quatorze', '15': 'quinze',
    '16': 'seize', '17': 'dix-sept', '18': 'dix-huit', '19': 'dix-neuf',
    '20': 'vingt', '30': 'trente', '40': 'quarante', '50': 'cinquante',
    '60': 'soixante', '70': 'soixante-dix', '80': 'quatre-vingts', '90': 'quatre-vingt-dix',
    '100': 'cent', '1000': 'mille'
};

const ORDINAL_MAP: Record<string, string> = {
    '1er': 'premier', '1re': 'première',
    '2e': 'deuxième', '2ème': 'deuxième',
    '3e': 'troisième', '3ème': 'troisième',
    '4e': 'quatrième', '4ème': 'quatrième',
    '5e': 'cinquième', '5ème': 'cinquième',
    '6e': 'sixième', '6ème': 'sixième',
    '7e': 'septième', '7ème': 'septième',
    '8e': 'huitième', '8ème': 'huitième',
    '9e': 'neuvième', '9ème': 'neuvième',
    '10e': 'dixième', '10ème': 'dixième'
    // Map can be extended or handled algorithmically for larger numbers
};

export const normalizeNumber = (text: string): string => {
    // 1. Handle specific ordinals first (e.g., "5e")
    let normalized = text;

    // Replace known ordinals
    Object.keys(ORDINAL_MAP).forEach(key => {
        // Create a regex to match the ordinal as a whole word or followed by punctuation
        const regex = new RegExp(`\\b${key}\\b`, 'gi');
        normalized = normalized.replace(regex, ORDINAL_MAP[key]);
    });

    // 2. Handle digits to words (Basic implementation for 0-100)
    // We look for standalone digits
    normalized = normalized.replace(/\b\d+\b/g, (match) => {
        const num = parseInt(match, 10);
        if (NUMBER_MAP[match]) return NUMBER_MAP[match];

        // Simple composition for 21-99 (rough approximation for speech matching)
        if (num > 20 && num < 100) {
            const tens = Math.floor(num / 10) * 10;
            const units = num % 10;

            // Special case for 70-79, 90-99 in French (simplified for now to match common speech output)
            // Ideally we'd use a full number-to-text library, but this covers 90% of quiz cases

            if (tens === 70 && units > 0) return `soixante-${NUMBER_MAP[units + 10] || (units + 10)}`;
            if (tens === 90 && units > 0) return `quatre-vingt-${NUMBER_MAP[units + 10] || (units + 10)}`;

            const tenStr = NUMBER_MAP[tens.toString()];
            const unitStr = NUMBER_MAP[units.toString()];

            if (tenStr && unitStr) {
                if (units === 1 && tens < 80) return `${tenStr}-et-${unitStr}`;
                return `${tenStr}-${unitStr}`;
            }
        }

        return match; // Keep as digit if unknown
    });

    // 3. (Optional) Could handle generic "Xème" pattern here in future
    // normalized = normalized.replace(/(\d+)e\b/g, (match) => match); 

    return normalized;
};

// Homophone Map for grading
// Maps a word to a "canonical" representation (or group ID). 
// Words mapping to the same value are considered homophones.
const HOMOPHONE_MAP: Record<string, string> = {
    // mai / mais / mes
    'mai': 'mai_group', 'mais': 'mai_group', 'mes': 'mai_group',
    // a / à
    'a': 'a_group', 'à': 'a_group',
    // ou / où
    'ou': 'ou_group', 'où': 'ou_group',
    // et / est (loosely related in rapid speech, often confused by engines)
    // Extended to include es/ai/ait
    'et': 'et_est', 'est': 'et_est', 'es': 'et_est', 'ait': 'et_est', 'ai': 'et_est',
    // ce / se / ceux
    'ce': 'cse_group', 'se': 'cse_group', 'ceux': 'cse_group',
    // ces / ses / c'est / s'est
    'ces': 'ces_group', 'ses': 'ces_group', 'c\'est': 'ces_group', 's\'est': 'ces_group', 'cest': 'ces_group', 'sest': 'ces_group',
    // son / sont
    'son': 'son_group', 'sont': 'son_group',
    // on / ont / hong
    'on': 'on_group', 'ont': 'on_group', 'hong': 'on_group',
    // la / là / l'a
    'la': 'la_group', 'là': 'la_group', 'l\'a': 'la_group',
    // peu / peux / peut
    'peu': 'peu_group', 'peux': 'peu_group', 'peut': 'peu_group',
    // mer / mère / maire
    'mer': 'mer_group', 'mère': 'mer_group', 'maire': 'mer_group',
    // vert / vers / verre
    'vert': 'vert_group', 'vers': 'vert_group', 'verre': 'vert_group',
    // pair / père
    'pair': 'pere_group', 'père': 'pere_group',
    // sang / sans / cent / sens (sometimes)
    'sang': 'sans_group', 'sans': 'sans_group', 'cent': 'sans_group',
    // fois / foi / foie
    'fois': 'foi_group', 'foi': 'foi_group', 'foie': 'foi_group',
    // au / aux / eau
    'au': 'au_group', 'aux': 'au_group', 'eau': 'au_group',
    // faim / fin
    'faim': 'fin_group', 'fin': 'fin_group',
    // tout / tous (sometimes)
    'tout': 'tout_group', 'tous': 'tout_group',
    // amande / amende
    'amande': 'amande_group', 'amende': 'amande_group',
    // ancre / encre
    'ancre': 'encre_group', 'encre': 'encre_group',
    // auteur / hauteur
    'auteur': 'auteur_group', 'hauteur': 'auteur_group',
    // balade / ballade
    'balade': 'balade_group', 'ballade': 'balade_group',
    // cour / cours / court
    'cour': 'cour_group', 'cours': 'cour_group', 'court': 'cour_group',
    // date / datte
    'date': 'date_group', 'datte': 'date_group',
    // mur / mûr
    'mur': 'mur_group', 'mûr': 'mur_group',
    // tache / tâche
    'tache': 'tache_group', 'tâche': 'tache_group',
    // sur / sûr
    'sur': 'sur_group', 'sûr': 'sur_group',

    // OR / HORS / AUR / AURE 
    'or': 'or_group', 'hors': 'or_group', 'aure': 'or_group', 'aur': 'or_group', 'ort': 'or_group',

    // LE / LES / LAIS / LAIT (sometimes messy)
    // Actually le vs les is distinct (schwa vs eh), but in bad TTS/STT:
    'les': 'les_group', 'lait': 'les_group', 'laids': 'les_group', 'laies': 'les_group',

    // UN / UM / HUN
    'un': 'un_group', 'hun': 'un_group', 'ums': 'un_group'
};

export const areHomophones = (w1: string, w2: string): boolean => {
    const k1 = w1.toLowerCase();
    const k2 = w2.toLowerCase();
    if (k1 === k2) return true;

    // Check map
    const g1 = HOMOPHONE_MAP[k1];
    const g2 = HOMOPHONE_MAP[k2];

    return !!g1 && !!g2 && g1 === g2;
};
