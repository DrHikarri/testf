import { useState, useEffect, useRef } from 'react';
import { useRouter } from '../contexts/RouterContext';
import { useI18n } from '../contexts/I18nContext';
import { db } from '../lib/db';
import type { Quiz, Card, SessionSnapshot } from '../lib/types';
import { sessionManager } from '../lib/storage';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { useSpeechSynthesis } from '../hooks/useSpeechSynthesis';
import { gradeResponse } from '../utils/grading';
import type { GradingResult } from '../utils/grading';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faMicrophone, faStop, faArrowRight, faHome, faVolumeUp, faCheckCircle, faCheck, faTimesCircle, faExpand, faTimes, faRedo, faLock, faEye, faEyeSlash, faMagic, faInfoCircle } from '@fortawesome/free-solid-svg-icons';
import confetti from 'canvas-confetti';
import clsx from 'clsx';
import { useToast } from '../contexts/ToastContext';
import { playSuccess, playError } from '../lib/audio';
import { ConfirmModal } from '../components/ConfirmModal';

// Visual Assets & Components
const AmbientBackground = () => (
    <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] bg-primary-500/10 rounded-full blur-[120px] animate-pulse-slow" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-secondary-500/10 rounded-full blur-[120px] animate-pulse-slow delay-1000" />
        <div className="absolute top-[20%] right-[10%] w-[30%] h-[30%] bg-blue-500/5 rounded-full blur-[100px] animate-pulse-slow delay-500" />
    </div>
);

// Sub-components
const FeedbackDisplay = ({ result, t, formatNumber }: { result: GradingResult, targetSentence: string, t: any, formatNumber: any }) => {
    return (
        <div className="my-2 p-4 rounded-2xl bg-dark-800/60 backdrop-blur-xl border border-white/5 shadow-2xl animate-in fade-in slide-in-from-bottom-4 duration-500 ring-1 ring-white/10">
            <div className="flex items-center justify-center mb-2">
                {result.score >= 80 ? (
                    <div className="flex items-center gap-2 text-green-400 font-bold text-lg drop-shadow-sm">
                        <div className="w-8 h-8 rounded-full bg-green-500/20 flex items-center justify-center border border-green-500/30">
                            <FontAwesomeIcon icon={faCheckCircle} />
                        </div>
                        <span>{t('runner.excellent')}</span>
                    </div>
                ) : (
                    <div className="flex items-center gap-2 text-yellow-400 font-bold text-lg drop-shadow-sm">
                        <div className="w-8 h-8 rounded-full bg-yellow-500/20 flex items-center justify-center border border-yellow-500/30">
                            <FontAwesomeIcon icon={faTimesCircle} />
                        </div>
                        <span>{t('runner.keepTrying')}</span>
                    </div>
                )}
            </div>

            <div className="flex flex-wrap gap-2 text-xl font-medium justify-center leading-relaxed py-2">
                {result.tokens.map((token, i) => {
                    let colorClass = 'text-white';
                    const isCorrect = token.status === 'correct';
                    if (isCorrect) colorClass = 'text-transparent bg-clip-text bg-gradient-to-r from-green-300 to-emerald-400 font-bold drop-shadow-[0_2px_10px_rgba(74,222,128,0.3)]';
                    if (token.status === 'missing') colorClass = 'text-red-400/50 line-through decoration-2 decoration-red-500/30';
                    if (token.status === 'extra') colorClass = 'text-orange-400';
                    if (token.status === 'accent-error') colorClass = 'text-yellow-300 underline decoration-wavy decoration-yellow-500/50';

                    return (
                        <span key={i} className={clsx("transition-all duration-300", colorClass)} title={token.status}>
                            {token.text}
                        </span>
                    );
                })}
            </div>

            <div className="mt-2 flex justify-center gap-3 text-xs font-medium tracking-wide">
                <span className={clsx("px-3 py-1 rounded-full border shadow-sm backdrop-blur-md", result.score >= 80 ? "bg-green-500/10 border-green-500/20 text-green-300" : "bg-yellow-500/10 border-yellow-500/20 text-yellow-300")}>
                    {t('runner.match')}: <span className="font-bold">{formatNumber(result.score)}%</span>
                </span>
                {result.accentScore < 100 && (
                    <span className="px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 shadow-sm backdrop-blur-md">
                        {t('runner.accent')}: <span className="font-bold">{formatNumber(result.accentScore)}%</span>
                    </span>
                )}
            </div>
        </div>
    );
};

export const StudyRunnerView = () => {
    const { navigate, viewProps } = useRouter();
    const { t, formatNumber } = useI18n();
    const { quizId, mode, timestamp } = viewProps as { quizId: string, mode: 'new' | 'resume', timestamp?: number };
    const { showToast } = useToast();

    const [quiz, setQuiz] = useState<Quiz | null>(null);
    const [session, setSession] = useState<SessionSnapshot | null>(null);
    const [currentCard, setCurrentCard] = useState<Card | null>(null);
    const [loading, setLoading] = useState(true);
    const [isExitConfirmOpen, setIsExitConfirmOpen] = useState(false);

    // Password State
    const [isLocked, setIsLocked] = useState(false);
    const [passwordInput, setPasswordInput] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [showPasswordError, setShowPasswordError] = useState(false);
    const [rememberMe, setRememberMe] = useState(false);

    // Playback State
    const [gameState, setGameState] = useState<'prompt' | 'listening' | 'grading' | 'feedback' | 'summary'>('prompt');
    const [gradingResult, setGradingResult] = useState<GradingResult | null>(null);
    const [attempts, setAttempts] = useState(0);

    // Hooks
    const phrases = currentCard ? [currentCard.targetSentence, ...(currentCard.acceptedVariants || [])] : [];
    const { isListening, transcript, startListening, stopListening, resetTranscript } = useSpeechRecognition({
        language: 'fr-FR',
        phrases
    });
    const { speak } = useSpeechSynthesis('fr');

    // Assets
    const [promptImg, setPromptImg] = useState<string | null>(null);
    const [hintImg, setHintImg] = useState<string | null>(null);
    const [zoomedImage, setZoomedImage] = useState<string | null>(null);

    // Auto-stop timer ref
    const silenceTimerRef = useRef<number | null>(null);

    // Initialize
    useEffect(() => {
        const init = async () => {
            setLoading(true);
            const q = await db.getQuiz(quizId);
            if (!q) {
                showToast(t('runner.quizNotFound'), "error");
                navigate('library');
                return;
            }
            setQuiz(q);

            // Check security
            const needsUnlock = await checkLockStatus(q);
            if (needsUnlock) {
                setIsLocked(true);
                setLoading(false);
                return;
            }

            // Proceed if unlocked
            startSession(q);
        };
        init();
    }, [quizId, mode, timestamp]);

    const checkLockStatus = async (q: Quiz): Promise<boolean> => {
        if (sessionStorage.getItem('hikari_master_unlocked') === 'true') return false;

        // 1. Group Lock Check
        const groupName = q.group || 'General';
        const group = await db.getGroup(groupName);
        if (group?.password) {
            const stats = await db.getStats();
            const sessionUnlocked = JSON.parse(sessionStorage.getItem('hikari_unlocked_groups') || '[]');
            const isGroupUnlocked = sessionUnlocked.includes(groupName) || stats.unlockedGroups?.includes(groupName);
            if (!isGroupUnlocked) return true;
        }

        // 2. Quiz Lock Check
        if (!q.password || q.password.trim() === '') return false;
        const stats = await db.getStats();
        if (stats.unlockedQuizzes && stats.unlockedQuizzes.includes(q.id)) return false;
        return true;
    };

    const startSession = (q: Quiz) => {
        let snap: SessionSnapshot;
        if (mode === 'resume') {
            const existing = sessionManager.getSession(quizId);
            if (existing && existing.quizUpdatedAt === q.updatedAt) {
                snap = existing;
            } else {
                snap = createNewSession(q);
            }
        } else {
            snap = createNewSession(q);
            sessionManager.saveSession(snap);
        }

        setSession(snap);
        loadCard(q, snap.cardsQueue[snap.currentIndex]);
        setLoading(false);
    };

    const handleUnlock = async () => {
        if (!quiz) return;
        const settings = await db.getSettings();

        // Check if input matches quiz password
        const isQuizPass = quiz.password && passwordInput === quiz.password;

        // Check if input matches group password
        const groupName = quiz.group || 'General';
        const group = await db.getGroup(groupName);
        const isGroupPass = group?.password && passwordInput === group.password;

        // Check if input matches master password
        const isMasterPass = settings.masterPassword && passwordInput === settings.masterPassword;

        if (isQuizPass || isGroupPass || isMasterPass) {
            if (rememberMe) {
                if (isQuizPass) {
                    const stats = await db.getStats();
                    if (!stats.unlockedQuizzes) stats.unlockedQuizzes = [];
                    if (!stats.unlockedQuizzes.includes(quiz.id)) {
                        stats.unlockedQuizzes.push(quiz.id);
                        await db.saveStats(stats);
                    }
                }
                if (isGroupPass) {
                    const stats = await db.getStats();
                    if (!stats.unlockedGroups) stats.unlockedGroups = [];
                    if (!stats.unlockedGroups.includes(groupName)) {
                        stats.unlockedGroups.push(groupName);
                        await db.saveStats(stats);
                    }
                    // Also save to sessionStorage for this session
                    const sessionUnlocked = JSON.parse(sessionStorage.getItem('hikari_unlocked_groups') || '[]');
                    if (!sessionUnlocked.includes(groupName)) {
                        sessionStorage.setItem('hikari_unlocked_groups', JSON.stringify([...sessionUnlocked, groupName]));
                    }
                }
            }
            if (isMasterPass) {
                sessionStorage.setItem('hikari_master_unlocked', 'true');
                showToast(t('runner.masterUnlockMsg'), 'success');
            }

            setIsLocked(false);
            startSession(quiz);
        } else {
            setShowPasswordError(true);
            playError();
            setTimeout(() => setShowPasswordError(false), 2000);
        }
    };

    // Silence Detection Logic
    useEffect(() => {
        if (!isListening) {
            if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
            return;
        }

        if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);

        if (transcript.trim().length > 0) {
            const timeout = quiz?.autoStopTimeout && quiz.autoStopTimeout > 0
                ? quiz.autoStopTimeout
                : 2500; // Default 2.5s

            silenceTimerRef.current = window.setTimeout(() => {
                handleStopListening();
            }, timeout);
        }
    }, [transcript, isListening]);


    const createNewSession = (q: Quiz): SessionSnapshot => {
        let queue = q.cards.map(c => c.id);
        if (q.playOrder === 'random') {
            for (let i = queue.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [queue[i], queue[j]] = [queue[j], queue[i]];
            }
        }

        return {
            quizId: q.id,
            quizUpdatedAt: q.updatedAt,
            startedAt: Date.now(),
            lastActiveAt: Date.now(),
            cardsQueue: queue,
            currentIndex: 0,
            answers: []
        };
    };

    const loadCard = async (q: Quiz, cardId: string) => {
        const card = q.cards.find(c => c.id === cardId);
        if (!card) return;

        setCurrentCard(card);
        setGameState('prompt');
        setGradingResult(null);
        resetTranscript();
        setAttempts(0);

        setPromptImg(null);
        setHintImg(null);
        if (card.promptImageId) {
            const a = await db.getAsset(card.promptImageId);
            if (a) setPromptImg(a.data);
        }
        if (card.promptHintImageId) {
            const a = await db.getAsset(card.promptHintImageId);
            if (a) setHintImg(a.data);
        }
    };

    const handleStartListening = () => {
        setGameState('listening');
        startListening();
    };

    const handleStopListening = () => {
        stopListening();
        evaluate(transcript);
    };

    const evaluate = async (finalTranscript: string) => {
        if (!currentCard || !session) return;
        if (gameState === 'feedback' || gameState === 'grading') return;

        setGameState('grading');

        const potentialTargets = [currentCard.targetSentence, ...(currentCard.acceptedVariants || [])];
        let bestResult: GradingResult | null = null;

        for (const target of potentialTargets) {
            const res = gradeResponse(target, finalTranscript);
            if (!bestResult) {
                bestResult = res;
                continue;
            }

            if (res.isPass && !bestResult.isPass) {
                bestResult = res;
            } else if (res.isPass === bestResult.isPass) {
                if (res.score > bestResult.score) {
                    bestResult = res;
                } else if (res.score === bestResult.score && res.accentScore > bestResult.accentScore) {
                    bestResult = res;
                }
            }
        }

        const result = bestResult!;
        setGradingResult(result);
        setGameState('feedback');
        setAttempts(prev => prev + 1);

        if (result.isPass) {
            playSuccess();
            confetti({
                particleCount: 150,
                spread: 100,
                origin: { y: 0.65 },
                colors: ['#8b5cf6', '#34d399', '#ffffff', '#fbbf24']
            });
            showToast(t('runner.toast.excellent'), "success");

            // Progress is saved at the end

        } else {
            playError();
            if (!finalTranscript.trim()) {
                showToast(t('runner.noSpeechDetected'), "error");
            }
        }

        // Record Card Interaction for Analytics
        try {
            if (quiz) {
                await db.recordCardAction(quiz.id, currentCard.id, result.isPass, result.score);
            }
        } catch (e) {
            console.error(e);
        }

        const updatedSession = { ...session };
        updatedSession.lastActiveAt = Date.now();
        updatedSession.answers.push({
            cardId: currentCard.id,
            userTranscript: finalTranscript,
            isCorrect: result.isPass,
            score: result.score,
            timestamp: Date.now()
        });
        sessionManager.saveSession(updatedSession);
        setSession(updatedSession);

        // Auto-advance if correct after a short delay
        if (result.isPass) {
            setTimeout(() => {
                handleNext(updatedSession);
            }, 1500);
        }
    };

    const handleNext = async (currentSession?: SessionSnapshot) => {
        const activeSession = currentSession || session;
        if (!activeSession || !quiz) return;

        const nextIndex = activeSession.currentIndex + 1;
        if (nextIndex >= activeSession.cardsQueue.length) {
            // FINISH SESSION: Save Progress
            const uniquePassedCards = new Set(
                activeSession.answers.filter(a => a.isCorrect).map(a => a.cardId)
            );
            const correctCount = uniquePassedCards.size;
            const total = quiz.cards.length;
            const accuracy = total > 0 ? Math.round((correctCount / total) * 100) : 0;
            const xpEarned = correctCount * 15;

            console.log(`Quiz Finished. Unique Passed: ${correctCount}/${total}. Accuracy: ${accuracy}. XP: ${xpEarned}`);

            try {
                await db.updateUserProgress(xpEarned, quiz.id, accuracy);
                showToast(`+${xpEarned} XP!`, "success");
            } catch (e) {
                console.error("Failed to save progress:", e);
            }

            setGameState('summary');
            sessionManager.clearSession(quiz.id);
        } else {
            const updatedSession = { ...activeSession, currentIndex: nextIndex };
            setSession(updatedSession);
            sessionManager.saveSession(updatedSession);
            loadCard(quiz, updatedSession.cardsQueue[nextIndex]);
        }
    };

    const playReferenceAudio = async () => {
        if (!currentCard) return;
        if (currentCard.audioOverrideId) {
            const a = await db.getAsset(currentCard.audioOverrideId);
            if (a) {
                const audio = new Audio(a.data);
                audio.play();
            }
        } else {
            speak(currentCard.targetSentence);
        }
    };

    const handlePracticeAgain = () => {
        if (!quiz) return;
        navigate('practice', { quizId: quiz.id, mode: 'new', timestamp: Date.now() });
    };

    if (loading || !quiz) return <div className="p-8 text-center text-dark-400 font-medium animate-pulse">{t('runner.loading')}</div>;

    if (isLocked) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[60vh] text-center space-y-8 animate-in zoom-in duration-500 p-4 relative z-10 w-full max-w-md mx-auto">
                <AmbientBackground />
                <div className="relative mb-4">
                    <div className="w-20 h-20 bg-dark-800/80 backdrop-blur-xl rounded-[1.5rem] flex items-center justify-center mx-auto mb-4 border border-white/10 shadow-2xl relative z-10 ring-4 ring-dark-900/50">
                        <FontAwesomeIcon icon={faLock} className="text-3xl text-primary-400 drop-shadow-md" />
                    </div>
                    <h2 className="text-2xl font-bold text-white relative z-10 mb-2">{t('runner.locked')}</h2>
                    <p className="text-dark-300 font-medium text-sm">{t('runner.enterPassword')}</p>
                </div>

                <div className="w-full max-w-xs relative z-10">
                    <div className="relative group">
                        <input
                            type={showPassword ? "text" : "password"}
                            value={passwordInput}
                            onChange={e => {
                                setPasswordInput(e.target.value);
                                setShowPasswordError(false);
                            }}
                            onKeyDown={e => e.key === 'Enter' && handleUnlock()}
                            className={clsx(
                                "w-full text-center text-xl font-bold p-4 rounded-xl bg-dark-800/80 border text-white outline-none transition-all placeholder-dark-600 pr-10 shadow-inner",
                                showPasswordError
                                    ? "border-red-500/50 ring-4 ring-red-500/10"
                                    : "border-white/5 focus:border-primary-500/50 focus:ring-4 focus:ring-primary-500/20 group-hover:border-white/10"
                            )}
                            placeholder="••••••"
                            autoFocus
                        />
                        <button
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-dark-400 hover:text-white p-2 transition-colors"
                        >
                            <FontAwesomeIcon icon={showPassword ? faEyeSlash : faEye} />
                        </button>
                    </div>
                </div>

                <div className="flex items-center justify-center mt-4 gap-2 text-dark-300 text-sm z-10 cursor-pointer hover:text-white transition-colors" onClick={() => setRememberMe(!rememberMe)}>
                    <div className={clsx("w-4 h-4 rounded border flex items-center justify-center transition-all", rememberMe ? 'bg-primary-500 border-primary-500' : 'border-dark-500 bg-dark-800')}>
                        {rememberMe && <FontAwesomeIcon icon={faCheck} className="text-white text-[10px]" />}
                    </div>
                    <span>{t('runner.keepUnlocked')}</span>
                </div>

                <div className="flex gap-4 pt-4 z-10">
                    <button onClick={() => navigate('library')} className="text-dark-400 hover:text-white px-6 py-2 rounded-lg font-bold transition-all hover:bg-white/5 text-sm">
                        {t('action.cancel')}
                    </button>
                    <button onClick={handleUnlock} className="bg-gradient-to-r from-primary-600 to-indigo-600 hover:from-primary-500 hover:to-indigo-500 text-white px-8 py-2 rounded-lg font-bold shadow-lg shadow-primary-900/40 transition-all transform hover:scale-105 active:scale-95 text-sm">
                        {t('action.unlock')}
                    </button>
                </div>
            </div>
        );
    }

    if (!currentCard) return <div className="p-8 text-center text-dark-400 animate-pulse">{t('runner.loading')}</div>;

    if (gameState === 'summary') {
        const totalCards = quiz.cards.length;
        const correctFirstTry = quiz.cards.filter(c => {
            const cardAnswers = session?.answers.filter(a => a.cardId === c.id);
            return cardAnswers && cardAnswers.length === 1 && cardAnswers[0].isCorrect;
        }).length;
        const accuracy = Math.round((correctFirstTry / totalCards) * 100);
        const hardWordsIds = Array.from(new Set(session?.answers.filter(a => !a.isCorrect).map(a => a.cardId)));
        const hardWords = quiz.cards.filter(c => hardWordsIds.includes(c.id));

        return (
            <div className="flex flex-col items-center justify-center min-h-[60vh] text-center space-y-6 animate-in zoom-in duration-500 pb-10 relative z-10">
                <AmbientBackground />
                <div className="relative mb-2 z-10">
                    <h2 className="text-3xl font-black text-transparent bg-clip-text bg-gradient-to-r from-white to-gray-400 tracking-tight">{t('runner.report.title')}</h2>
                    <p className="text-dark-300 mt-2 text-sm">{t('runner.completedMsg')} <span className="text-primary-300 font-bold">{quiz.title}</span></p>
                </div>

                <div className="grid grid-cols-2 gap-4 w-full max-w-md mx-auto z-10">
                    <div className="bg-dark-800/40 backdrop-blur-md border border-white/5 p-6 rounded-[1.5rem] flex flex-col items-center shadow-xl hover:bg-dark-800/60 transition-colors">
                        <div className="text-4xl font-black text-transparent bg-clip-text bg-gradient-to-br from-green-300 to-emerald-500 mb-1 drop-shadow-sm">
                            {accuracy}%
                        </div>
                        <div className="text-[10px] text-dark-400 uppercase tracking-widest font-bold">{t('runner.report.accuracy')}</div>
                    </div>
                    <div className="bg-dark-800/40 backdrop-blur-md border border-white/5 p-6 rounded-[1.5rem] flex flex-col items-center shadow-xl hover:bg-dark-800/60 transition-colors">
                        <div className="text-4xl font-black text-transparent bg-clip-text bg-gradient-to-br from-orange-300 to-red-500 mb-1 drop-shadow-sm">
                            {hardWords.length}
                        </div>
                        <div className="text-[10px] text-dark-400 uppercase tracking-widest font-bold">{t('runner.report.mistakes')}</div>
                    </div>
                </div>

                {hardWords.length > 0 ? (
                    <div className="w-full max-w-md bg-dark-800/40 backdrop-blur-md border border-white/5 rounded-[1.5rem] p-6 text-left z-10 shadow-xl">
                        <h3 className="text-white font-bold mb-4 flex items-center gap-2 text-sm">
                            <div className="w-6 h-6 rounded-full bg-red-500/20 flex items-center justify-center">
                                <FontAwesomeIcon icon={faMagic} className="text-red-400 text-xs" />
                            </div>
                            {t('runner.report.review')}
                        </h3>
                        <div className="space-y-2 max-h-48 overflow-y-auto pr-2 custom-scrollbar">
                            {hardWords.map(card => (
                                <div key={card.id} className="flex justify-between items-center bg-dark-900/50 p-3 rounded-xl border border-white/5 hover:border-white/10 transition-colors group">
                                    <div>
                                        <div className="text-white font-medium text-sm">{card.targetSentence}</div>
                                        <div className="text-xs text-dark-400 truncate max-w-[150px]">{card.promptHintText || "..."}</div>
                                    </div>
                                    <button
                                        onClick={() => speak(card.targetSentence)}
                                        className="w-8 h-8 rounded-full bg-dark-800 group-hover:bg-primary-600 text-dark-400 group-hover:text-white transition-all flex items-center justify-center transform group-hover:scale-110"
                                    >
                                        <FontAwesomeIcon icon={faVolumeUp} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    </div>
                ) : (
                    <div className="p-8 bg-gradient-to-br from-green-500/10 to-emerald-500/10 border border-green-500/20 rounded-[1.5rem] max-w-md w-full flex flex-col items-center z-10 backdrop-blur-sm">
                        <div className="w-12 h-12 bg-green-500/20 rounded-full flex items-center justify-center mb-4 shadow-[0_0_20px_rgba(74,222,128,0.3)]">
                            <FontAwesomeIcon icon={faCheckCircle} className="text-2xl text-green-400" />
                        </div>
                        <h3 className="text-xl font-bold text-white mb-1">{t('runner.report.perfect')}</h3>
                        <p className="text-green-200/70 text-sm">{t('runner.report.perfectSub')}</p>
                    </div>
                )}

                <div className="flex gap-4 pt-4 z-10">
                    <button onClick={() => navigate('library')} className="bg-dark-800 hover:bg-dark-700 text-white px-6 py-3 rounded-xl font-bold transition-all flex items-center gap-2 border border-white/5 hover:border-white/10 text-sm">
                        <FontAwesomeIcon icon={faHome} /> {t('runner.backToStudy')}
                    </button>
                    <button onClick={handlePracticeAgain} className="bg-gradient-to-r from-primary-600 to-indigo-600 hover:from-primary-500 hover:to-indigo-500 text-white px-6 py-3 rounded-xl font-bold shadow-lg shadow-primary-900/40 transition-all flex items-center gap-2 transform hover:-translate-y-1 text-sm">
                        <FontAwesomeIcon icon={faRedo} /> {t('runner.practiceAgain')}
                    </button>
                </div>
            </div>
        );
    }

    // MAIN GAME VIEW
    return (
        <div className="flex flex-col h-full overflow-hidden pb-4 max-w-2xl mx-auto relative px-3 md:px-4">
            <AmbientBackground />

            {/* Header / Progress */}
            <div className="flex justify-between items-center mb-4 z-10 mt-2 shrink-0">
                <button
                    onClick={() => setIsExitConfirmOpen(true)}
                    className="w-8 h-8 rounded-full bg-dark-800/50 hover:bg-dark-700 text-dark-300 hover:text-white transition-all flex items-center justify-center border border-white/5 backdrop-blur-sm"
                >
                    <FontAwesomeIcon icon={faHome} className="text-xs" />
                </button>

                <div className="flex-1 mx-4 relative h-2 bg-dark-800/50 rounded-full overflow-hidden border border-white/5 backdrop-blur-sm">
                    <div
                        className="h-full bg-gradient-to-r from-primary-400 via-secondary-400 to-primary-500 rounded-full transition-all duration-700 ease-out shadow-[0_0_10px_rgba(167,139,250,0.5)] relative"
                        style={{ width: `${((session!.currentIndex) / session!.cardsQueue.length) * 100}%` }}
                    >
                        <div className="absolute inset-0 bg-white/20 animate-pulse-slow"></div>
                    </div>
                </div>

                <span className="text-xs font-bold text-dark-300 font-mono bg-dark-800/50 px-2 py-1 rounded-lg border border-white/5 backdrop-blur-sm">
                    {formatNumber(session!.currentIndex + 1)} <span className="text-dark-500">/</span> {formatNumber(session!.cardsQueue.length)}
                </span>
            </div>

            {/* Main Content Area */}
            <div className="flex-1 flex flex-col items-center justify-start relative z-10 w-full overflow-y-auto custom-scrollbar gap-2">

                {/* Visual Card Container */}
                <div className={clsx(
                    "w-full bg-dark-800/40 backdrop-blur-xl rounded-[2rem] p-2 border border-white/10 shadow-2xl relative transition-all duration-500 overflow-hidden flex flex-col",
                    gameState === 'listening' ? "ring-2 ring-primary-500/30 shadow-[0_0_50px_rgba(139,92,246,0.15)]" : ""
                )}>
                    {promptImg && (
                        <div
                            className="w-full h-[220px] sm:h-[280px] bg-dark-900/50 rounded-[1.5rem] overflow-hidden mb-2 relative group cursor-pointer shadow-inner shrink-0"
                            onClick={() => setZoomedImage(promptImg)}
                        >
                            <img src={promptImg} alt="Prompt" className="w-full h-full object-contain p-2" />
                            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center backdrop-blur-sm">
                                <div className="bg-white/10 text-white p-3 rounded-full border border-white/20 backdrop-blur-md transform scale-90 group-hover:scale-100 transition-transform duration-300">
                                    <FontAwesomeIcon icon={faExpand} className="text-xl" />
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="flex flex-col items-center justify-center p-4 text-center space-y-4 flex-1 min-h-[80px]">
                        {/* HINT IMAGE */}
                        {hintImg && (
                            <div className="relative transform hover:scale-105 transition-transform duration-300 shrink-0">
                                <div className="absolute -inset-2 bg-gradient-to-r from-primary-500 to-secondary-500 rounded-2xl blur-lg opacity-30"></div>
                                <img src={hintImg} alt="Hint" className="h-20 sm:h-24 mx-auto rounded-xl border-2 border-dark-700 shadow-xl relative z-10 bg-dark-900" />
                            </div>
                        )}

                        {/* HINT TEXT */}
                        {currentCard.promptHintText && (
                            <p className="text-2xl sm:text-3xl font-bold text-transparent bg-clip-text bg-gradient-to-br from-white to-gray-200 tracking-wide leading-tight drop-shadow-lg">
                                &ldquo;{currentCard.promptHintText}&rdquo;
                            </p>
                        )}

                        {/* Fallback View */}
                        {!promptImg && !hintImg && !currentCard.promptHintText && (
                            <div className="text-dark-500 flex flex-col items-center gap-2 py-4">
                                <div className="w-16 h-16 rounded-full bg-dark-800/50 flex items-center justify-center border border-white/5">
                                    <FontAwesomeIcon icon={faMicrophone} className="text-3xl opacity-20" />
                                </div>
                                <p className="text-xs uppercase tracking-widest font-medium opacity-60">{t('runner.listenTranslate')}</p>
                            </div>
                        )}
                    </div>
                </div>

                {/* Feedback Area - Floating below */}
                {(gameState === 'feedback' && gradingResult) && (
                    <div className="w-full mt-2 absolute bottom-0 left-0 right-0 z-20">
                        {/* We position it absolute so it floats over the image if needed, or just let it flow if space permits. 
                             Actually, let's keep it flow but compact. */}
                    </div>
                )}
                {(gameState === 'feedback' && gradingResult) && (
                    <div className="w-full mt-2 z-20 animate-in slide-in-from-bottom-5">
                        <FeedbackDisplay result={gradingResult} targetSentence={currentCard.targetSentence} t={t} formatNumber={formatNumber} />
                    </div>
                )}

                {/* Live Transcript Animation */}
                {gameState === 'listening' && (
                    <div className="mt-6 text-center bg-dark-950/90 backdrop-blur-xl px-6 py-4 rounded-2xl border border-primary-500/30 animate-in slide-in-from-bottom-2 fade-in shadow-[0_0_30px_rgba(0,0,0,0.5)] w-full max-w-md mx-auto z-20 ring-1 ring-white/10">
                        <div className="flex items-center justify-center gap-2 mb-2">
                            <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                            <p className="text-primary-400 text-[10px] uppercase tracking-widest font-bold">{t('runner.listening')}</p>
                        </div>
                        <p className="text-xl font-medium text-white min-h-[1.5rem] leading-relaxed break-words">
                            "{transcript || <span className="opacity-30 italic">...</span>}"
                        </p>
                    </div>
                )}
            </div>

            {/* Controls Footbar */}
            <div className="mt-auto z-30 pt-2 shrink-0">
                <div className="flex items-center justify-center gap-8 relative min-h-[80px]">

                    {/* Hear Answer Button */}
                    {attempts > 0 && gameState !== 'listening' && (
                        <button
                            onClick={playReferenceAudio}
                            className="absolute left-0 sm:left-4 top-1/2 -translate-y-1/2 w-10 h-10 text-dark-400 hover:text-primary-300 transition-colors rounded-full hover:bg-white/5 border border-transparent hover:border-white/5 flex items-center justify-center"
                            title="Hear Answer"
                        >
                            <FontAwesomeIcon icon={faVolumeUp} className="text-lg" />
                        </button>
                    )}

                    {/* Microphone / Action Button */}
                    <div className="relative group">
                        {/* Ripple Effect Background */}
                        {gameState === 'listening' && (
                            <>
                                <div className="absolute inset-0 bg-red-500 rounded-full animate-ping opacity-20 duration-1000"></div>
                                <div className="absolute -inset-3 bg-red-500/20 rounded-full animate-pulse blur-xl"></div>
                            </>
                        )}
                        {gameState === 'prompt' && (
                            <div className="absolute -inset-3 bg-primary-500/20 rounded-full opacity-0 group-hover:opacity-100 blur-xl transition-opacity duration-500"></div>
                        )}

                        {gameState === 'prompt' || gameState === 'feedback' ? (
                            <button
                                onClick={handleStartListening}
                                className="w-20 h-20 rounded-full bg-gradient-to-b from-primary-500 to-indigo-600 text-white text-2xl shadow-[0_8px_30px_rgba(139,92,246,0.4)] hover:shadow-[0_10px_40px_rgba(139,92,246,0.6)] hover:scale-110 transition-all duration-300 active:scale-95 flex items-center justify-center border-[4px] border-dark-950 ring-2 ring-white/10 relative z-10"
                            >
                                <FontAwesomeIcon icon={faMicrophone} className="drop-shadow-md" />
                            </button>
                        ) : (
                            <button
                                onClick={handleStopListening}
                                className="w-20 h-20 rounded-full bg-gradient-to-b from-red-500 to-rose-600 text-white text-2xl shadow-[0_8px_30px_rgba(244,63,94,0.4)] hover:shadow-[0_10px_40px_rgba(244,63,94,0.6)] hover:scale-110 transition-all duration-300 active:scale-95 flex items-center justify-center border-[4px] border-dark-950 ring-2 ring-white/10 relative z-10"
                            >
                                <FontAwesomeIcon icon={faStop} className="drop-shadow-md" />
                            </button>
                        )}
                    </div>

                    {/* Next Button */}
                    {gameState === 'feedback' && (
                        <button
                            onClick={() => handleNext()}
                            className="absolute right-0 sm:right-4 top-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-dark-800/80 backdrop-blur-md border border-white/10 text-white text-xl flex items-center justify-center hover:bg-dark-700 hover:border-primary-500/50 transition-all shadow-xl hover:shadow-2xl hover:-translate-x-1 animate-in slide-in-from-left-4 fade-in duration-300"
                        >
                            <FontAwesomeIcon icon={faArrowRight} />
                        </button>
                    )}
                </div>

                <p className="text-center text-dark-400/70 text-xs mt-3 font-medium tracking-wide">
                    {gameState === 'prompt' ? t('runner.tapToSpeak') : gameState === 'listening' ? t('runner.listening') : t('action.start')}
                </p>

                {/* Mic note — compact pill style, doesn't crowd the mic button */}
                <div className="mt-3 mx-auto max-w-lg flex items-start gap-2 px-3 py-2.5 bg-yellow-500/8 border border-yellow-500/20 rounded-2xl backdrop-blur-md shadow-sm">
                    <FontAwesomeIcon icon={faInfoCircle} className="text-yellow-400/80 mt-0.5 shrink-0 text-xs" />
                    <p className="text-[11px] leading-snug text-yellow-200/70 text-left">{t('runner.micNote')}</p>
                </div>
            </div>

            {/* Image Zoom Modal */}
            {zoomedImage && (
                <div className="fixed inset-0 z-50 bg-black/95 backdrop-blur-xl flex items-center justify-center p-4 animate-in fade-in duration-300">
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
                    />
                </div>
            )}

            <ConfirmModal
                isOpen={isExitConfirmOpen}
                title={t('runner.exitConfirmTitle') || "Quit Practice?"}
                message={t('runner.exitConfirmMsg') || "You are currently in a practice session. Leaving now will end the current session. Are you sure?"}
                onConfirm={() => {
                    setIsExitConfirmOpen(false);
                    navigate('library');
                }}
                onCancel={() => setIsExitConfirmOpen(false)}
                confirmText={t('action.quit') || "Quit Session"}
                cancelText={t('action.stay') || "Stay"}
            />
        </div>
    );
};
