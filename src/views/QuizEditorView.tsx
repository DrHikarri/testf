import { useState, useEffect } from 'react';
import { useToast } from '../contexts/ToastContext';
import { useRouter } from '../contexts/RouterContext';
import { useI18n } from '../contexts/I18nContext';
import { db } from '../lib/db';
import type { Quiz, Card, PlayOrder, Group } from '../lib/types';
import { CardForm } from '../components/CardForm';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faSave, faPlus, faGripVertical, faTrash, faEdit, faRandom, faSortNumericDown, faSpinner, faChevronDown, faLock, faDumbbell, faBookOpen, faLayerGroup } from '@fortawesome/free-solid-svg-icons';
import {
    DndContext,
    closestCenter,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
    type DragEndEvent
} from '@dnd-kit/core';
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    verticalListSortingStrategy,
    useSortable
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import clsx from 'clsx';
import { v4 as uuidv4 } from 'uuid';

const generateId = () => uuidv4();

const SortableCardItem = ({ card, index: _, onEdit, onDelete }: { card: Card, index: number, onEdit: () => void, onDelete: () => void }) => {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
    } = useSortable({ id: card.id });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
    };

    return (
        <div ref={setNodeRef} style={style} className="bg-dark-900 p-4 mb-3 rounded-xl border border-dark-800 flex items-center gap-4 touch-none group hover:border-dark-700 transition-colors">
            <button {...attributes} {...listeners} className="text-dark-600 cursor-grab active:cursor-grabbing p-2 hover:text-dark-400">
                <FontAwesomeIcon icon={faGripVertical} />
            </button>

            <div className="flex-1 min-w-0">
                <p className="font-bold text-white truncate text-lg">{card.targetSentence}</p>
                <p className="text-xs text-dark-400 truncate font-mono">{card.promptHintText || "No hint text"}</p>
            </div>

            <div className="flex gap-2 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                <button onClick={onEdit} className="p-2 text-dark-400 hover:text-primary-400 bg-dark-800 rounded-lg transition-colors">
                    <FontAwesomeIcon icon={faEdit} />
                </button>
                <button onClick={onDelete} className="p-2 text-dark-400 hover:text-red-400 bg-dark-800 rounded-lg transition-colors">
                    <FontAwesomeIcon icon={faTrash} />
                </button>
            </div>
        </div>
    );
};

export const QuizEditorView = () => {
    const { navigate, viewProps } = useRouter();
    const { t } = useI18n();
    const { showToast } = useToast();
    const quizId = viewProps.quizId;

    const [loading, setLoading] = useState(!!quizId);
    const [title, setTitle] = useState('');
    const [langTarget, setLangTarget] = useState<'fr' | 'en' | 'ar'>('fr');
    const [playOrder, setPlayOrder] = useState<PlayOrder>('inOrder');
    const [password, setPassword] = useState('');
    const [group, setGroup] = useState('');
    const [showGroupDropdown, setShowGroupDropdown] = useState(false);
    const [status, setStatus] = useState<'draft' | 'published'>('draft');
    const [visibleIn, setVisibleIn] = useState<'practice' | 'study' | 'both'>('both');
    const [cards, setCards] = useState<Card[]>([]);
    const [availableGroups, setAvailableGroups] = useState<Group[]>([]);

    const [editingCard, setEditingCard] = useState<Card | null>(null);
    const [isCardModalOpen, setIsCardModalOpen] = useState(false);
    const [autoStopTimeout, setAutoStopTimeout] = useState(2.5);

    // Delete card confirmation modal
    const [deleteCardId, setDeleteCardId] = useState<string | null>(null);

    const sensors = useSensors(
        useSensor(PointerSensor),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
        })
    );

    useEffect(() => {
        loadGroups();
        if (quizId) {
            loadQuiz(quizId);
        }
    }, [quizId]);

    const loadGroups = async () => {
        const groups = await db.getAllGroups();
        setAvailableGroups(groups);
    };

    const loadQuiz = async (id: string) => {
        const q = await db.getQuiz(id);
        if (q) {
            setTitle(q.title);
            setLangTarget(q.languageTarget);
            setPlayOrder(q.playOrder);
            setPassword(q.password || '');
            setGroup(q.group || '');
            setStatus(q.status);
            setVisibleIn(q.visibleIn || 'both');
            setAutoStopTimeout((q.autoStopTimeout || 2500) / 1000);
            setCards(q.cards || []);
        }
        setLoading(false);
    };

    const handleDragEnd = (event: DragEndEvent) => {
        const { active, over } = event;
        if (active.id !== over?.id) {
            setCards((items) => {
                const oldIndex = items.findIndex((i) => i.id === active.id);
                const newIndex = items.findIndex((i) => i.id === over?.id);
                return arrayMove(items, oldIndex, newIndex);
            });
        }
    };

    const handleSaveQuiz = async () => {
        if (!title.trim()) return showToast(t('editor.titleRequired'), "error");
        try {
            const now = Date.now();

            const quiz: Quiz = {
                id: quizId || generateId(),
                title: title.trim(),
                languageTarget: langTarget,
                cards,
                playOrder,
                status,
                passingGoalPercent: 80,
                password: password.trim() || undefined,
                group: group.trim() || undefined,
                autoStopTimeout: Math.max(500, autoStopTimeout * 1000),
                visibleIn,
                createdAt: quizId ? (await db.getQuiz(quizId))?.createdAt || now : now,
                updatedAt: now,
                deletedAt: undefined
            };

            await db.saveQuiz(quiz);
            showToast(t('action.save'), "success");
            navigate('adminDashboard');
        } catch (err: any) {
            console.error("Save quiz error:", err);
            showToast(`Failed to save quiz: ${err.message}`, "error");
        }
    };

    const openNewCard = () => {
        setEditingCard(null);
        setIsCardModalOpen(true);
    };

    const openEditCard = (card: Card) => {
        setEditingCard(card);
        setIsCardModalOpen(true);
    };

    const handleSaveCard = (card: Card) => {
        if (editingCard) {
            setCards(cards.map(c => c.id === card.id ? card : c));
        } else {
            setCards([...cards, card]);
        }
        setIsCardModalOpen(false);
    };

    const handleDeleteCard = (id: string) => {
        setDeleteCardId(id);
    };

    const confirmDeleteCard = () => {
        if (deleteCardId) {
            setCards(cards.filter(c => c.id !== deleteCardId));
            setDeleteCardId(null);
        }
    };

    if (loading) return <div className="p-8 text-center text-dark-400"><FontAwesomeIcon icon={faSpinner} spin className="text-2xl" /></div>;

    return (
        <div className="pb-24 animate-in fade-in duration-300">
            {/* Header */}
            <div className="bg-dark-900/80 backdrop-blur-xl p-4 sticky top-0 z-10 border-b border-dark-800 flex justify-between items-center -mx-4 -mt-4 mb-6">
                <button onClick={() => navigate('adminDashboard')} className="text-dark-400 hover:text-white transition-colors font-medium flex items-center gap-2">
                    <FontAwesomeIcon icon={faArrowLeft} /> <span className="hidden sm:inline">{t('editor.back')}</span>
                </button>
                <span className="font-bold text-white text-sm md:text-base">{quizId ? t('editor.editQuiz') : t('editor.newQuiz')}</span>
                <button onClick={handleSaveQuiz} className="bg-primary-600 hover:bg-primary-500 text-white font-bold px-3 md:px-4 py-2 rounded-lg shadow-lg active:scale-95 transition-all flex items-center gap-2">
                    <FontAwesomeIcon icon={faSave} /> <span className="hidden sm:inline">{t('action.save')}</span>
                </button>
            </div>

            {/* Settings Form */}
            <div className="space-y-6 mb-8 bg-dark-900 p-6 rounded-2xl border border-dark-800 shadow-lg">
                <div>
                    <label className="block text-xs uppercase text-dark-400 font-bold mb-2 tracking-wider">{t('editor.quizTitle')}</label>
                    <input
                        value={title}
                        onChange={e => setTitle(e.target.value)}
                        className="w-full text-xl font-bold p-3 rounded-xl bg-dark-950 border border-dark-800 text-white focus:border-primary-500 focus:ring-1 focus:ring-primary-500 outline-none transition-all"
                        placeholder="e.g. French Basics 1"
                    />
                </div>

                {/* Target Language + Play Order — stack on mobile */}
                <div className="flex flex-col md:flex-row gap-4">
                    <div className="flex-1">
                        <label className="block text-xs uppercase text-dark-400 font-bold mb-2 tracking-wider">{t('editor.targetLang')}</label>
                        <select
                            value={langTarget}
                            onChange={(e: any) => setLangTarget(e.target.value)}
                            className="w-full p-3 rounded-xl bg-dark-950 border border-dark-800 text-white outline-none focus:border-primary-500 transition-all font-bold"
                        >
                            <option value="fr">{t('lang.fr')} (fr)</option>
                            <option value="en">{t('lang.en')} (en)</option>
                            <option value="ar">{t('lang.ar')} (ar)</option>
                        </select>
                    </div>

                    <div className="flex-1">
                        <label className="block text-xs uppercase text-dark-400 font-bold mb-2 tracking-wider">{t('editor.playOrder')}</label>
                        <div className="flex bg-dark-950 rounded-xl p-1 border border-dark-800">
                            <button
                                onClick={() => setPlayOrder('inOrder')}
                                className={clsx("flex-1 text-xs py-2.5 rounded-lg transition-all font-bold flex items-center justify-center gap-2",
                                    playOrder === 'inOrder' ? "bg-dark-800 text-white shadow-sm" : "text-dark-500 hover:text-dark-300"
                                )}
                            >
                                <FontAwesomeIcon icon={faSortNumericDown} /> {t('editor.inOrder')}
                            </button>
                            <button
                                onClick={() => setPlayOrder('random')}
                                className={clsx("flex-1 text-xs py-2.5 rounded-lg transition-all font-bold flex items-center justify-center gap-2",
                                    playOrder === 'random' ? "bg-dark-800 text-white shadow-sm" : "text-dark-500 hover:text-dark-300"
                                )}
                            >
                                <FontAwesomeIcon icon={faRandom} /> {t('editor.random')}
                            </button>
                        </div>
                    </div>
                </div>

                <div className="flex gap-4">
                    <div className="flex-1 relative">
                        <label className="block text-xs uppercase text-dark-400 font-bold mb-2 tracking-wider">{t('editor.group')}</label>
                        <div className="relative">
                            <input
                                type="text"
                                value={group}
                                onChange={e => {
                                    setGroup(e.target.value);
                                    setShowGroupDropdown(true);
                                }}
                                onFocus={() => setShowGroupDropdown(true)}
                                onBlur={() => setTimeout(() => setShowGroupDropdown(false), 200)} // Delay to allow click
                                className="w-full text-lg font-bold p-3 rounded-xl bg-dark-950 border border-dark-800 text-white focus:border-primary-500 outline-none transition-all pr-12"
                                placeholder={t('editor.groupPlaceholder')}
                            />
                            <button
                                type="button"
                                onClick={() => setShowGroupDropdown(!showGroupDropdown)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-dark-400 hover:text-white transition-colors"
                            >
                                <FontAwesomeIcon icon={faChevronDown} className={`transition-transform duration-200 ${showGroupDropdown ? 'rotate-180' : ''}`} />
                            </button>
                        </div>

                        {showGroupDropdown && (
                            <div className="absolute z-50 w-full mt-2 bg-dark-900 border border-dark-700/50 rounded-xl shadow-xl max-h-60 overflow-y-auto custom-scrollbar animate-in fade-in zoom-in-95 duration-100">
                                {availableGroups.filter(g => (g.title || g.id).toLowerCase().includes(group.toLowerCase())).length > 0 ? (
                                    availableGroups
                                        .filter(g => (g.title || g.id).toLowerCase().includes(group.toLowerCase()))
                                        .map((g) => (
                                            <button
                                                key={g.id}
                                                onClick={() => {
                                                    setGroup(g.id);
                                                    setShowGroupDropdown(false);
                                                }}
                                                className="w-full text-left px-4 py-3 text-sm font-bold text-dark-200 hover:bg-dark-800 hover:text-white transition-colors border-b border-dark-800/50 last:border-0 flex items-center justify-between group"
                                            >
                                                <span>{g.title || g.id}</span>
                                                {(g.isLocked || g.passwordHash) && (
                                                    <FontAwesomeIcon icon={faLock} className="text-dark-500 group-hover:text-primary-400 transition-colors text-xs" />
                                                )}
                                            </button>
                                        ))
                                ) : (
                                    <div className="p-3 text-xs text-dark-500 italic text-center">
                                        {group ? "Create new group: " + group : "Type to create a new group"}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* Silence Timeout + Password — stack on mobile */}
                <div className="flex flex-col md:flex-row gap-4">
                    <div className="flex-1">
                        <label className="block text-xs uppercase text-dark-400 font-bold mb-2 tracking-wider">{t('editor.silenceTimeout')}</label>
                        <input
                            type="number"
                            min="1"
                            step="0.5"
                            value={autoStopTimeout}
                            onChange={e => setAutoStopTimeout(parseFloat(e.target.value))}
                            className="w-full text-lg font-bold p-3 rounded-xl bg-dark-950 border border-dark-800 text-white focus:border-primary-500 outline-none transition-all"
                        />
                    </div>

                    <div className="flex-1">
                        <label className="block text-xs uppercase text-dark-400 font-bold mb-2 tracking-wider">{t('editor.passwordOptional')}</label>
                        <input
                            type="text"
                            value={password}
                            onChange={e => setPassword(e.target.value)}
                            className="w-full text-lg font-mono p-3 rounded-xl bg-dark-950 border border-dark-800 text-white focus:border-primary-500 outline-none transition-all placeholder-dark-600"
                            placeholder={t('editor.noPassword')}
                        />
                    </div>
                </div>

                {/* Status + Visible In — stack on mobile */}
                <div className="flex flex-col md:flex-row gap-4">
                    <div className="flex-1">
                        <label className="block text-xs uppercase text-dark-400 font-bold mb-2 tracking-wider">{t('editor.status')}</label>
                        <div className="bg-dark-950 p-1 rounded-xl border border-dark-800 flex">
                            <button
                                onClick={() => setStatus('draft')}
                                className={clsx("flex-1 py-3 rounded-lg font-bold text-sm transition-all", status === 'draft' ? "bg-dark-800 text-white shadow-sm" : "text-dark-500 hover:text-dark-300")}
                            >
                                {t('editor.draft')}
                            </button>
                            <button
                                onClick={() => setStatus('published')}
                                className={clsx("flex-1 py-3 rounded-lg font-bold text-sm transition-all", status === 'published' ? "bg-green-500/10 text-green-400 shadow-sm border border-green-500/20" : "text-dark-500 hover:text-dark-300")}
                            >
                                {t('editor.published')}
                            </button>
                        </div>
                    </div>

                    <div className="flex-1">
                        <label className="block text-xs uppercase text-dark-400 font-bold mb-2 tracking-wider">Visible In</label>
                        <div className="bg-dark-950 p-1 rounded-xl border border-dark-800 flex">
                            <button
                                onClick={() => setVisibleIn('practice')}
                                className={clsx("flex-1 py-3 rounded-lg font-bold text-sm transition-all flex items-center justify-center gap-1.5",
                                    visibleIn === 'practice' ? "bg-blue-500/10 text-blue-400 shadow-sm border border-blue-500/20" : "text-dark-500 hover:text-dark-300"
                                )}
                            >
                                <FontAwesomeIcon icon={faDumbbell} className="text-xs" /> Practice
                            </button>
                            <button
                                onClick={() => setVisibleIn('both')}
                                className={clsx("flex-1 py-3 rounded-lg font-bold text-sm transition-all flex items-center justify-center gap-1.5",
                                    visibleIn === 'both' ? "bg-purple-500/10 text-purple-400 shadow-sm border border-purple-500/20" : "text-dark-500 hover:text-dark-300"
                                )}
                            >
                                <FontAwesomeIcon icon={faLayerGroup} className="text-xs" /> Both
                            </button>
                            <button
                                onClick={() => setVisibleIn('study')}
                                className={clsx("flex-1 py-3 rounded-lg font-bold text-sm transition-all flex items-center justify-center gap-1.5",
                                    visibleIn === 'study' ? "bg-pink-500/10 text-pink-400 shadow-sm border border-pink-500/20" : "text-dark-500 hover:text-dark-300"
                                )}
                            >
                                <FontAwesomeIcon icon={faBookOpen} className="text-xs" /> Study
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Cards List */}
            <div className="mb-4 flex justify-between items-center px-2">
                <h3 className="font-bold text-dark-400 uppercase text-xs tracking-wider">{t('editor.cards')} ({cards.length})</h3>
                <button onClick={openNewCard} className="text-primary-400 text-sm font-bold flex items-center bg-primary-500/10 px-4 py-2 rounded-full hover:bg-primary-500/20 transition-colors">
                    <FontAwesomeIcon icon={faPlus} className="mr-2" /> {t('editor.addCard')}
                </button>
            </div>

            <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
            >
                <SortableContext
                    items={cards.map(c => c.id)}
                    strategy={verticalListSortingStrategy}
                >
                    {cards.length === 0 && (
                        <div className="text-center py-12 text-dark-500 border-2 border-dashed border-dark-800 rounded-2xl bg-dark-900/50">
                            <p className="mb-2">{t('editor.noCards')}</p>
                            <p className="text-sm">{t('editor.noCardsDesc')}</p>
                        </div>
                    )}
                    {cards.map((card, index) => (
                        <SortableCardItem
                            key={card.id}
                            card={card}
                            index={index}
                            onEdit={() => openEditCard(card)}
                            onDelete={() => handleDeleteCard(card.id)}
                        />
                    ))}
                </SortableContext>
            </DndContext>

            {isCardModalOpen && (
                <CardForm
                    initialCard={editingCard || undefined}
                    quizId={quizId || 'temp'}
                    onSave={handleSaveCard}
                    onCancel={() => setIsCardModalOpen(false)}
                />
            )}

            {/* Delete Card Confirmation Modal */}
            {deleteCardId && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-in fade-in duration-200">
                    <div className="bg-dark-900 border border-dark-700 rounded-2xl p-6 w-full max-w-sm shadow-2xl animate-in zoom-in-95 duration-200">
                        <div className="flex justify-center mb-4">
                            <div className="w-14 h-14 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400 text-2xl">
                                <FontAwesomeIcon icon={faTrash} />
                            </div>
                        </div>
                        <h3 className="text-lg font-black text-white text-center mb-1">Delete Card?</h3>
                        <p className="text-dark-400 text-sm text-center mb-6">
                            {t('editor.deleteCardConfirm') || 'This card will be permanently removed from the quiz.'}
                        </p>
                        <div className="flex gap-3">
                            <button
                                onClick={() => setDeleteCardId(null)}
                                className="flex-1 py-3 rounded-xl font-bold text-dark-400 hover:text-white bg-dark-800/50 hover:bg-dark-700 transition-all"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={confirmDeleteCard}
                                className="flex-1 py-3 rounded-xl font-bold text-white bg-red-500/80 hover:bg-red-500 transition-all shadow-lg shadow-red-500/20 active:scale-95"
                            >
                                Delete
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};
