import { useEffect, useState } from 'react';
import { useRouter } from '../contexts/RouterContext';
import { db } from '../lib/db';
import { useI18n } from '../contexts/I18nContext';
import type { Quiz } from '../lib/types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTrashRestore, faBan, faArrowLeft } from '@fortawesome/free-solid-svg-icons';
import { ConfirmModal } from '../components/ConfirmModal';

export const TrashView = () => {
    const { navigate } = useRouter();
    const { t } = useI18n();
    const [quizzes, setQuizzes] = useState<Quiz[]>([]);
    const [loading, setLoading] = useState(true);

    // Modal State
    const [modalConfig, setModalConfig] = useState<{
        isOpen: boolean;
        type: 'restore' | 'delete' | null;
        id: string | null;
    }>({ isOpen: false, type: null, id: null });

    useEffect(() => {
        loadTrash();
    }, []);

    const loadTrash = async () => {
        setLoading(true);
        const all = await db.getAllQuizzes(true);
        setQuizzes(all.filter(q => !!q.deletedAt));
        setLoading(false);
    };

    const confirmAction = (type: 'restore' | 'delete', id: string) => {
        setModalConfig({ isOpen: true, type, id });
    };

    const handleConfirm = async () => {
        const { type, id } = modalConfig;
        if (!id) return;

        if (type === 'restore') {
            const q = await db.getQuiz(id);
            if (q) {
                q.deletedAt = undefined;
                await db.saveQuiz(q);
            }
        } else if (type === 'delete') {
            await db.deleteQuizHard(id);
        }

        loadTrash();
        setModalConfig({ isOpen: false, type: null, id: null });
    };

    return (
        <div className="space-y-6 pb-20 animate-in fade-in duration-500">
            <div className="flex items-center gap-4">
                <button onClick={() => navigate('adminDashboard')} className="text-slate-500 hover:text-slate-800 dark:text-slate-400">
                    <FontAwesomeIcon icon={faArrowLeft} />
                </button>
                <h2 className="text-2xl font-bold dark:text-white">{t('trash.title')}</h2>
            </div>

            {loading ? (
                <div className="p-12 text-center text-slate-500">{t('runner.loading')}</div>
            ) : quizzes.length === 0 ? (
                <div className="p-12 text-center text-slate-400 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-900/50">
                    {t('trash.empty')}
                </div>
            ) : (
                <div className="grid gap-4">
                    {quizzes.map(q => (
                        <div key={q.id} className="bg-slate-50 dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex justify-between items-center opacity-75 hover:opacity-100 transition-all hover:border-primary-500/30 hover:shadow-lg">
                            <div className="min-w-0 pr-4">
                                <h3 className="font-bold text-slate-700 dark:text-slate-300 line-through decoration-slate-400 truncate">{q.title}</h3>
                                <p className="text-xs text-slate-400">{t('trash.deletedDate', { date: q.deletedAt ? new Date(q.deletedAt).toLocaleDateString() : '???' })}</p>
                            </div>
                            <div className="flex gap-2">
                                <button
                                    onClick={() => confirmAction('restore', q.id)}
                                    className="p-2 text-green-600 hover:bg-green-50 dark:hover:bg-green-900/30 rounded-lg transition-colors"
                                    title={t('trash.actionRestore')}
                                >
                                    <FontAwesomeIcon icon={faTrashRestore} />
                                </button>
                                <button
                                    onClick={() => confirmAction('delete', q.id)}
                                    className="p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg transition-colors"
                                    title={t('trash.actionDelete')}
                                >
                                    <FontAwesomeIcon icon={faBan} />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            <ConfirmModal
                isOpen={modalConfig.isOpen}
                title={modalConfig.type === 'restore' ? t('trash.restoreConfirm') : t('trash.deleteConfirm')}
                message={modalConfig.type === 'restore'
                    ? t('trash.restoreMsg')
                    : t('trash.deleteMsg')}
                onConfirm={handleConfirm}
                onCancel={() => setModalConfig({ isOpen: false, type: null, id: null })}
                confirmText={modalConfig.type === 'restore' ? t('trash.actionRestore') : t('trash.actionDelete')}
                cancelText={t('action.cancel')}
            />
        </div>
    );
};
