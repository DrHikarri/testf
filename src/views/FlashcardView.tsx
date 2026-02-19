import { useState, useEffect } from 'react';
import { useRouter } from '../contexts/RouterContext';
import { db } from '../lib/db';
import type { Quiz, Card } from '../lib/types';
import { useSpeechSynthesis } from '../hooks/useSpeechSynthesis';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faImage, faVolumeUp, faTimes } from '@fortawesome/free-solid-svg-icons';
import { useI18n } from '../contexts/I18nContext';

interface FlashcardViewProps {
    quizId: string;
}

export const FlashcardView = () => {
    const { navigate, viewProps } = useRouter();
    const { t } = useI18n();
    const { quizId } = viewProps as FlashcardViewProps;

    const [quiz, setQuiz] = useState<Quiz | null>(null);
    const [cards, setCards] = useState<Card[]>([]);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [isFlipped, setIsFlipped] = useState(false);
    const [assets, setAssets] = useState<Record<string, string>>({});
    const [zoomedImage, setZoomedImage] = useState<string | null>(null);

    const { speak } = useSpeechSynthesis(quiz?.languageTarget || 'fr');

    useEffect(() => {
        const load = async () => {
            const q = await db.getQuiz(quizId);
            if (q) {
                setQuiz(q);
                setCards(q.cards);
                loadAssets(q.cards);
            }
        };
        load();
    }, [quizId]);

    const loadAssets = async (cards: Card[]) => {
        const ids = new Set<string>();
        cards.forEach(c => {
            if (c.promptImageId) ids.add(c.promptImageId);
            if (c.promptHintImageId) ids.add(c.promptHintImageId);
            if (c.audioOverrideId) ids.add(c.audioOverrideId);
        });

        const loaded: Record<string, string> = {};
        for (const id of Array.from(ids)) {
            const a = await db.getAsset(id);
            if (a) loaded[id] = a.data;
        }
        setAssets(loaded);
    };

    const handleNext = () => {
        setIsFlipped(false);
        setTimeout(() => {
            setCurrentIndex(prev => (prev + 1) % cards.length);
        }, 300);
    };

    const handlePrev = () => {
        setIsFlipped(false);
        setTimeout(() => {
            setCurrentIndex(prev => (prev - 1 + cards.length) % cards.length);
        }, 300);
    };

    const handleFlip = () => setIsFlipped(!isFlipped);

    // Keyboard navigation
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === ' ' || e.key === 'Enter') {
                handleFlip();
            } else if (e.key === 'ArrowRight') {
                handleNext();
            } else if (e.key === 'ArrowLeft') {
                handlePrev();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [cards.length]); // Re-bind if cards change (rare)

    if (!quiz || cards.length === 0) return <div>{t('runner.loading')}</div>;

    const currentCard = cards[currentIndex];

    return (
        <div className="flex flex-col h-full max-w-4xl mx-auto py-4">
            {/* Header */}
            <div className="flex items-center justify-between mb-8">
                <button
                    onClick={() => navigate('study')}
                    className="flex items-center gap-2 text-slate-400 hover:text-white transition-colors font-bold"
                >
                    <FontAwesomeIcon icon={faArrowLeft} />
                    {t('editor.back')}
                </button>
                <div className="text-white font-bold text-lg">
                    {quiz.title} <span className="text-slate-500 mx-2">•</span> {currentIndex + 1} / {cards.length}
                </div>
                <div />
            </div>

            {/* Card Area */}
            <div className="flex-1 flex items-center justify-center perspective-1000 mb-8 w-full px-4">
                <div
                    className={`relative w-full max-w-2xl h-[500px] md:h-[600px] cursor-pointer transition-transform duration-500 transform-style-3d ${isFlipped ? 'rotate-y-180' : ''}`}
                    onClick={handleFlip}
                >
                    {/* Front */}
                    <div className="absolute inset-0 backface-hidden bg-dark-900/80 backdrop-blur-xl border border-white/10 rounded-[2rem] shadow-2xl flex flex-col items-center justify-center p-8 text-center group hover:border-primary-500/50 transition-all">

                        {currentCard.promptImageId && assets[currentCard.promptImageId] ? (
                            <img
                                src={assets[currentCard.promptImageId]}
                                alt="Prompt"
                                className="w-full h-64 object-contain rounded-xl mb-6 bg-black/20 hover:scale-105 transition-transform cursor-zoom-in"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setZoomedImage(assets[currentCard.promptImageId!]);
                                }}
                            />
                        ) : (
                            <div className="flex-1 flex items-center justify-center text-primary-500/20 text-6xl mb-4">
                                <FontAwesomeIcon icon={faImage} />
                            </div>
                        )}

                        <div className="text-sm font-bold text-primary-400 uppercase tracking-widest mb-4 animate-pulse">Tap to Flip</div>
                    </div>

                    {/* Back */}
                    <div className="absolute inset-0 backface-hidden rotate-y-180 bg-dark-800/90 backdrop-blur-xl border border-primary-500/30 rounded-[2rem] shadow-2xl flex flex-col items-center justify-center p-8 text-center overflow-hidden">
                        <div className="flex-1 flex flex-col items-center justify-center w-full gap-4">

                            {/* 1. Prompt Image (Small Context) */}
                            {currentCard.promptImageId && assets[currentCard.promptImageId] && (
                                <img
                                    src={assets[currentCard.promptImageId]}
                                    alt="Prompt"
                                    className="h-32 md:h-40 object-contain rounded-lg bg-black/20 shadow-inner hover:scale-105 transition-transform cursor-zoom-in"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setZoomedImage(assets[currentCard.promptImageId!]);
                                    }}
                                />
                            )}

                            {/* 2. Hint Content */}
                            {(currentCard.promptHintImageId || currentCard.promptHintText) && (
                                <div className="flex flex-col items-center gap-2">
                                    {currentCard.promptHintImageId && assets[currentCard.promptHintImageId] && (
                                        <img
                                            src={assets[currentCard.promptHintImageId]}
                                            alt="Hint"
                                            className="h-20 object-contain rounded-lg opacity-80 hover:scale-105 transition-transform cursor-zoom-in"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setZoomedImage(assets[currentCard.promptHintImageId!]);
                                            }}
                                        />
                                    )}
                                    {currentCard.promptHintText && (
                                        <p className="text-sm md:text-base text-primary-300 font-medium opacity-80">
                                            {currentCard.promptHintText}
                                        </p>
                                    )}
                                </div>
                            )}

                            {/* 3. Target Answer */}
                            <h2 className="text-2xl md:text-4xl font-black text-white leading-tight">
                                {currentCard.targetSentence}
                            </h2>

                            {/* 4. Audio Option */}
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (currentCard.audioOverrideId && assets[currentCard.audioOverrideId]) {
                                        const audio = new Audio(assets[currentCard.audioOverrideId]);
                                        audio.play();
                                    } else {
                                        speak(currentCard.targetSentence);
                                    }
                                }}
                                className="w-14 h-14 rounded-full bg-primary-600 hover:bg-primary-500 text-white flex items-center justify-center transition-all shadow-lg hover:scale-105 active:scale-95 border-4 border-dark-800 ring-4 ring-primary-500/20 mt-2"
                                title="Listen"
                            >
                                <FontAwesomeIcon icon={faVolumeUp} className="text-xl" />
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Controls */}
            <div className="flex justify-center gap-6 mt-6">
                <button
                    onClick={(e) => { e.stopPropagation(); handlePrev(); }}
                    className="w-16 h-16 rounded-full bg-dark-800 hover:bg-dark-700 text-white flex items-center justify-center text-xl transition-all active:scale-95 border border-white/5 shadow-lg"
                    title="Previous"
                >
                    <FontAwesomeIcon icon={faArrowLeft} />
                </button>

                <button
                    onClick={(e) => { e.stopPropagation(); handleNext(); }}
                    className="w-16 h-16 rounded-full bg-dark-800 hover:bg-dark-700 text-white flex items-center justify-center text-xl transition-all active:scale-95 border border-white/5 shadow-lg"
                    title="Next"
                >
                    <FontAwesomeIcon icon={faArrowLeft} className="rotate-180" />
                </button>
            </div>

            {/* Image Zoom Modal */}
            {zoomedImage && (
                <div
                    className="fixed inset-0 z-50 bg-black/95 backdrop-blur-xl flex items-center justify-center p-4 animate-in fade-in duration-300"
                    onClick={() => setZoomedImage(null)}
                >
                    <button
                        onClick={() => setZoomedImage(null)}
                        className="absolute top-6 right-6 text-white/50 hover:text-white text-4xl p-4 transition-colors z-50 bg-black/20 rounded-full w-12 h-12 flex items-center justify-center border border-white/10"
                    >
                        <FontAwesomeIcon icon={faTimes} className="text-2xl" />
                    </button>
                    <img
                        src={zoomedImage}
                        alt="Zoomed"
                        className="max-w-full max-h-[90vh] object-contain rounded-2xl shadow-2xl ring-1 ring-white/10"
                        onClick={(e) => e.stopPropagation()}
                    />
                </div>
            )}
        </div>
    );
};
