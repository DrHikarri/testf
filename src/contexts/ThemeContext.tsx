import React, { createContext, useContext, useEffect, useState } from 'react';
import type { ThemeMode } from '../lib/types';
import { db } from '../lib/db';

interface ThemeContextType {
    theme: ThemeMode;
    setTheme: (theme: ThemeMode) => void;
    resolvedTheme: 'light' | 'dark';
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
    const [theme, setThemeState] = useState<ThemeMode>('auto');
    const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light');
    const [isLoaded, setIsLoaded] = useState(false);

    // Load saved theme
    useEffect(() => {
        db.getSettings().then(settings => {
            setThemeState(settings.theme);
            setIsLoaded(true);
        });
    }, []);

    // Apply theme
    useEffect(() => {
        if (!isLoaded) return;

        const root = window.document.documentElement;
        const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

        const applyTheme = () => {
            let targetTheme: 'light' | 'dark' = 'light';

            if (theme === 'dark') {
                targetTheme = 'dark';
            } else if (theme === 'light') {
                targetTheme = 'light';
            } else {
                targetTheme = mediaQuery.matches ? 'dark' : 'light';
            }

            setResolvedTheme(targetTheme);

            if (targetTheme === 'dark') {
                root.classList.add('dark');
            } else {
                root.classList.remove('dark');
            }
        };

        applyTheme();

        // Listen for system changes if auto
        if (theme === 'auto') {
            mediaQuery.addEventListener('change', applyTheme);
            return () => mediaQuery.removeEventListener('change', applyTheme);
        }
    }, [theme, isLoaded]);

    const setTheme = (newTheme: ThemeMode) => {
        setThemeState(newTheme);
        db.getSettings().then(settings => {
            db.saveSettings({ ...settings, theme: newTheme });
        });
    };

    if (!isLoaded) return null;

    return (
        <ThemeContext.Provider value={{ theme, setTheme, resolvedTheme }}>
            {children}
        </ThemeContext.Provider>
    );
}

export const useTheme = () => {
    const context = useContext(ThemeContext);
    if (!context) throw new Error('useTheme must be used within ThemeProvider');
    return context;
};
