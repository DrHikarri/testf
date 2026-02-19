import React, { createContext, useContext, useState } from 'react';
import type { ViewState } from '../lib/types';

interface RouterContextType {
    currentView: ViewState;
    viewProps: Record<string, any>; // Generic way to pass props (e.g. quizId)
    navigate: (view: ViewState, props?: Record<string, any>) => void;
}

const RouterContext = createContext<RouterContextType | undefined>(undefined);

export function RouterProvider({ children }: { children: React.ReactNode }) {
    const [currentView, setCurrentView] = useState<ViewState>('dashboard');
    const [viewProps, setViewProps] = useState<Record<string, any>>({});

    const navigate = (view: ViewState, props: Record<string, any> = {}) => {
        setCurrentView(view);
        setViewProps(props);
        window.scrollTo(0, 0);
    };

    return (
        <RouterContext.Provider value={{ currentView, viewProps, navigate }}>
            {children}
        </RouterContext.Provider>
    );
}

export const useRouter = () => {
    const context = useContext(RouterContext);
    if (!context) throw new Error('useRouter must be used within RouterProvider');
    return context;
};
