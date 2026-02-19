import React, { createContext, useContext, useEffect, useState } from 'react';
import type { LangCode } from '../lib/types';
import { db } from '../lib/db';
import en from '../locales/en.json';
import fr from '../locales/fr.json';
import ar from '../locales/ar.json';

type LocaleData = Record<string, string>;

const locales: Record<LangCode, LocaleData> = { en, fr, ar };

interface I18nContextType {
    language: LangCode;
    setLanguage: (lang: LangCode) => void;
    t: (key: string, params?: Record<string, string | number>) => string;
    formatNumber: (n: number | string) => string;
    dir: 'ltr' | 'rtl';
}

const I18nContext = createContext<I18nContextType | undefined>(undefined);

// Force reload triggers


export function I18nProvider({ children }: { children: React.ReactNode }) {
    const [language, setLanguageState] = useState<LangCode>('en');
    const [translations, setTranslations] = useState<LocaleData>(en);
    const [isLoaded, setIsLoaded] = useState(false);

    useEffect(() => {
        // Load initial language from DB
        db.getSettings().then(settings => {
            setLanguageState(settings.interfaceLanguage);
            setTranslations(locales[settings.interfaceLanguage]);
            setIsLoaded(true);
        });
    }, []);

    useEffect(() => {
        if (!isLoaded) return;
        document.documentElement.lang = language;
        document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
        setTranslations(locales[language]);
    }, [language, isLoaded]);

    const setLanguage = (lang: LangCode) => {
        setLanguageState(lang);
        db.getSettings().then(settings => {
            db.saveSettings({ ...settings, interfaceLanguage: lang });
        });
    };

    const t = (key: string, params?: Record<string, string | number>) => {
        let text = translations[key];
        if (!text) {
            // Fallback to English if translation missing
            text = en[key as keyof typeof en] || key;
        }

        if (params) {
            Object.entries(params).forEach(([k, v]) => {
                text = text.replace(new RegExp(`{{${k}}}`, 'g'), String(v));
            });
        }
        return text;
    };

    const formatNumber = (n: number | string) => {
        if (language !== 'ar') return n.toString();
        const map = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
        return n.toString().replace(/\d/g, d => map[parseInt(d)]);
    };

    const dir = language === 'ar' ? 'rtl' : 'ltr';

    if (!isLoaded) return null; // Or a splash screen

    return (
        <I18nContext.Provider value={{ language, setLanguage, t, dir, formatNumber }}>
            {children}
        </I18nContext.Provider>
    );
}

export const useI18n = () => {
    const context = useContext(I18nContext);
    if (!context) throw new Error('useI18n must be used within I18nProvider');
    return context;
};
