import React, { createContext, useContext, useState, useCallback } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheckCircle, faExclamationCircle, faInfoCircle, faTimes } from '@fortawesome/free-solid-svg-icons';
import clsx from 'clsx';
import { v4 as uuidv4 } from 'uuid';

type ToastType = 'success' | 'error' | 'info';

interface Toast {
    id: string;
    message: string;
    type: ToastType;
}

interface ToastContextType {
    showToast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export function ToastProvider({ children }: { children: React.ReactNode }) {
    const [toasts, setToasts] = useState<Toast[]>([]);

    const showToast = useCallback((message: string, type: ToastType = 'info') => {
        const id = uuidv4();
        setToasts(prev => [...prev, { id, message, type }]);

        // Auto remove
        setTimeout(() => {
            setToasts(prev => prev.filter(t => t.id !== id));
        }, 4000);
    }, []);

    const removeToast = (id: string) => {
        setToasts(prev => prev.filter(t => t.id !== id));
    };

    return (
        <ToastContext.Provider value={{ showToast }}>
            {children}
            {/* Toast Container */}
            <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
                {toasts.map(toast => (
                    <div
                        key={toast.id}
                        className={clsx(
                            "pointer-events-auto min-w-[300px] max-w-sm p-4 rounded-xl shadow-2xl border flex items-center gap-3 animate-in slide-in-from-right-full duration-300",
                            toast.type === 'success' && "bg-dark-900 border-green-500/50 text-white",
                            toast.type === 'error' && "bg-dark-900 border-red-500/50 text-white",
                            toast.type === 'info' && "bg-dark-900 border-primary-500/50 text-white"
                        )}
                    >
                        <div className={clsx(
                            "text-xl",
                            toast.type === 'success' && "text-green-500",
                            toast.type === 'error' && "text-red-500",
                            toast.type === 'info' && "text-primary-500"
                        )}>
                            <FontAwesomeIcon icon={
                                toast.type === 'success' ? faCheckCircle :
                                    toast.type === 'error' ? faExclamationCircle : faInfoCircle
                            } />
                        </div>
                        <p className="flex-1 text-sm font-medium">{toast.message}</p>
                        <button onClick={() => removeToast(toast.id)} className="text-dark-400 hover:text-white transition-colors">
                            <FontAwesomeIcon icon={faTimes} />
                        </button>
                    </div>
                ))}
            </div>
        </ToastContext.Provider>
    );
}

export const useToast = () => {
    const context = useContext(ToastContext);
    if (!context) throw new Error('useToast must be used within ToastProvider');
    return context;
};
