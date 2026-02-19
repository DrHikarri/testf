import { useState, useRef, useEffect } from 'react';
import { useI18n } from '../contexts/I18nContext';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faLanguage, faCopy, faEraser, faVolumeUp, faVolumeMute, faExclamationTriangle, faSpinner, faMicrophone, faStop } from '@fortawesome/free-solid-svg-icons';
import clsx from 'clsx';
import { useToast } from '../contexts/ToastContext';
import { useSpeechSynthesis } from '../hooks/useSpeechSynthesis';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';

export const TranslatorView = () => {
    const { t } = useI18n();
    const { showToast } = useToast();
    const [sourceText, setSourceText] = useState('');
    const [englishText, setEnglishText] = useState('');
    const [arabicText, setArabicText] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');

    // Speech hooks for different languages
    const frSpeech = useSpeechSynthesis('fr');
    const enSpeech = useSpeechSynthesis('en');

    // Voice Input
    const { isListening, transcript, startListening, stopListening, resetTranscript, isSupported: isMicSupported } = useSpeechRecognition({ language: 'fr-FR' });

    // Handle Mic Input
    const previousTextRef = useRef('');

    useEffect(() => {
        if (transcript) {
            // Append speech results to the text that existed before listening started
            const separator = previousTextRef.current.trim() && transcript.trim() ? ' ' : '';
            setSourceText(previousTextRef.current + separator + transcript);
        }
    }, [transcript]);

    const toggleMic = () => {
        if (isListening) {
            stopListening();
        } else {
            // Capture current text so we don't lose it
            previousTextRef.current = sourceText;
            resetTranscript();
            startListening();
        }
    };

    // Real-time Translation with Debounce
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        // Debounce logic
        if (timerRef.current) clearTimeout(timerRef.current);

        if (!sourceText.trim()) {
            setEnglishText('');
            setArabicText('');
            return;
        }

        timerRef.current = setTimeout(() => {
            handleTranslate(sourceText);
        }, 1000); // 1.0 second delay after typing stops

        return () => {
            if (timerRef.current) clearTimeout(timerRef.current);
        };
    }, [sourceText]);

    const handleTranslate = async (textToTranslate: string | null = null) => {
        const text = (typeof textToTranslate === 'string' ? textToTranslate : sourceText);
        if (!text.trim()) return;

        setIsLoading(true);
        setErrorMsg('');

        if (text.length > 1000) {
            setErrorMsg(t('translator.errLength'));
            setIsLoading(false);
            return;
        }

        // Helper: Split text into safe chunks (~450 chars)
        const splitText = (str: string, size: number): string[] => {
            const chunks: string[] = [];

            // First split by sentence
            const sentences = str.match(/[^.!?]+[.!?]+|[^.!?]+$/g);
            if (!sentences) return [str.substring(0, size)]; // Fallback

            let currentChunk = '';

            for (const sentence of sentences) {
                // If a single sentence is too big, force split it
                if (sentence.length > size) {
                    if (currentChunk) {
                        chunks.push(currentChunk);
                        currentChunk = '';
                    }
                    // Push the big sentence in chunks
                    let temp = sentence;
                    while (temp.length > 0) {
                        chunks.push(temp.substring(0, size));
                        temp = temp.substring(size);
                    }
                } else {
                    if ((currentChunk + sentence).length > size) {
                        chunks.push(currentChunk);
                        currentChunk = sentence;
                    } else {
                        currentChunk += sentence;
                    }
                }
            }
            if (currentChunk) chunks.push(currentChunk);
            return chunks;
        };

        // Helper: Translate a single chunk
        const translateChunk = async (chunk: string, targetLang: string) => {
            try {
                const res = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=fr|${targetLang}`);
                const data = await res.json();
                if (data.responseStatus === 200) {
                    return data.responseData.translatedText;
                }
                console.warn(`Translation error for chunk "${chunk.substring(0, 20)}..."`, data);
                return chunk; // Return original as fallback
            } catch (e) {
                console.error(e);
                return chunk;
            }
        };

        try {
            const chunks = splitText(text, 450);

            // Execute translations
            const translateAll = async (targetLang: string) => {
                const results = [];
                for (const chunk of chunks) {
                    const translated = await translateChunk(chunk, targetLang);
                    results.push(translated);
                }
                return results.join(' ');
            };

            const [enText, arText] = await Promise.all([
                translateAll('en'),
                translateAll('ar')
            ]);

            setEnglishText(enText);
            setArabicText(arText);

        } catch (error) {
            console.error(error);
            showToast('Failed to translate. Please check your connection.', 'error');
            setErrorMsg('Network error. Please try again.');
        } finally {
            setIsLoading(false);
        }
    };

    const copyToClipboard = (text: string) => {
        if (!text) return;
        navigator.clipboard.writeText(text);
        showToast('Copied to clipboard!', 'success');
    };

    const clearAll = () => {
        setSourceText('');
        setEnglishText('');
        setArabicText('');
    };

    const renderOutput = (text: string, placeholder: string) => {
        if (isLoading && !text) {
            return (
                <div className="flex items-center gap-2 text-slate-500 italic animate-pulse">
                    <FontAwesomeIcon icon={faSpinner} className="animate-spin" />
                    <span>Translating...</span>
                </div>
            );
        }
        return text || placeholder;
    };

    return (
        <div className="animate-in fade-in zoom-in duration-500">
            <div className="mb-4 md:mb-8 flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="text-2xl md:text-3xl font-bold text-white flex items-center gap-2 md:gap-3">
                        <FontAwesomeIcon icon={faLanguage} className="text-primary-400 shrink-0" />
                        {t('nav.translator')}
                    </h2>
                    <p className="text-slate-400 mt-1 text-sm md:text-base leading-snug">{t('translator.desc')}</p>
                </div>
                <button
                    onClick={clearAll}
                    className="shrink-0 px-3 md:px-4 py-2 bg-dark-800 hover:bg-red-500/20 text-slate-400 hover:text-red-400 rounded-xl transition-all border border-dark-700 hover:border-red-500/30 flex items-center gap-2"
                >
                    <FontAwesomeIcon icon={faEraser} />
                    <span className="hidden md:inline">{t('action.clear')}</span>
                </button>
            </div>

            {/* Source Input */}
            <div className="mb-4 md:mb-8">
                <div className="bg-dark-900 border border-dark-700 rounded-2xl md:rounded-3xl p-4 md:p-6 shadow-xl relative group focus-within:border-primary-500/50 transition-colors">
                    <div className="absolute top-3 left-4 md:top-4 md:left-6 text-xs font-bold text-primary-400 uppercase tracking-wider bg-dark-950/50 px-2 py-1 rounded">
                        French (Français)
                    </div>
                    <textarea
                        value={sourceText}
                        onChange={(e) => setSourceText(e.target.value)}
                        placeholder="Entrez le texte en français ici..."
                        className="w-full bg-transparent text-white text-base md:text-xl placeholder-slate-600 focus:outline-none min-h-[110px] md:min-h-[150px] resize-none mt-7 custom-scrollbar"
                    />
                    <div className="absolute top-3 right-4 md:top-4 md:right-6 text-xs font-bold transition-colors">
                        <span className={clsx(sourceText.length > 1000 ? "text-red-500" : "text-slate-500")}>
                            {sourceText.length} / 1000
                        </span>
                    </div>
                    <div className="absolute bottom-3 right-3 md:bottom-4 md:right-4 flex gap-2">
                        {/* Microphone Button */}
                        {isMicSupported && (
                            <button
                                onClick={toggleMic}
                                className={clsx(
                                    "w-9 h-9 md:w-10 md:h-10 rounded-xl flex items-center justify-center transition-all border",
                                    isListening
                                        ? "bg-red-500 hover:bg-red-600 text-white border-red-400 animate-pulse shadow-[0_0_15px_rgba(239,68,68,0.5)]"
                                        : "bg-dark-800 hover:bg-white/10 text-slate-400 hover:text-white border-dark-700"
                                )}
                                title={isListening ? "Stop Recording" : "Speak (French)"}
                            >
                                <FontAwesomeIcon icon={isListening ? faStop : faMicrophone} />
                            </button>
                        )}

                        {/* Audio Button for Source */}
                        <button
                            onClick={() => frSpeech.speaking ? frSpeech.cancel() : frSpeech.speak(sourceText)}
                            disabled={!sourceText.trim()}
                            className="w-9 h-9 md:w-10 md:h-10 rounded-xl bg-dark-800 hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center transition-all border border-dark-700 disabled:opacity-40"
                            title={frSpeech.speaking ? "Stop" : "Listen (French)"}
                        >
                            <FontAwesomeIcon icon={frSpeech.speaking ? faVolumeMute : faVolumeUp} className={clsx(frSpeech.speaking && "animate-pulse text-indigo-400")} />
                        </button>
                    </div>
                </div>
            </div>

            {/* Error Message */}
            {errorMsg && (
                <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 rounded-2xl flex items-center gap-3 text-red-400 animate-in fade-in slide-in-from-top-2">
                    <FontAwesomeIcon icon={faExclamationTriangle} />
                    <span className="font-bold text-sm">{errorMsg}</span>
                </div>
            )}

            {/* Output Boxes */}
            <div className="grid md:grid-cols-2 gap-3 md:gap-6">
                {/* English Output */}
                <div className="bg-dark-900 border border-dark-700/50 rounded-2xl md:rounded-3xl p-4 md:p-6 shadow-lg relative group">
                    <div className="flex justify-between items-center mb-3 md:mb-4">
                        <span className="text-xs font-bold text-indigo-400 uppercase tracking-wider bg-indigo-500/10 px-2 py-1 rounded">
                            English
                        </span>
                        <div className="flex gap-1">
                            <button
                                onClick={() => enSpeech.speaking ? enSpeech.cancel() : enSpeech.speak(englishText)}
                                disabled={!englishText}
                                className="text-slate-500 hover:text-white transition-colors p-2 hover:bg-white/5 rounded-lg disabled:opacity-40"
                                title={enSpeech.speaking ? "Stop" : "Listen"}
                            >
                                <FontAwesomeIcon icon={enSpeech.speaking ? faVolumeMute : faVolumeUp} className={clsx(enSpeech.speaking && "animate-pulse text-indigo-400")} />
                            </button>
                            <button
                                onClick={() => copyToClipboard(englishText)}
                                disabled={!englishText}
                                className="text-slate-500 hover:text-white transition-colors p-2 hover:bg-white/5 rounded-lg disabled:opacity-40"
                                title="Copy"
                            >
                                <FontAwesomeIcon icon={faCopy} />
                            </button>
                        </div>
                    </div>
                    <div className={clsx("min-h-[80px] md:min-h-[100px] text-base md:text-lg", englishText ? "text-white" : "text-slate-600 italic")}>
                        {renderOutput(englishText, "English translation will appear here...")}
                    </div>
                </div>

                {/* Arabic Output */}
                <div className="bg-dark-900 border border-dark-700/50 rounded-2xl md:rounded-3xl p-4 md:p-6 shadow-lg relative group" dir="rtl">
                    <div className="flex justify-between items-center mb-3 md:mb-4" dir="ltr">
                        <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider bg-emerald-500/10 px-2 py-1 rounded">
                            Arabic (العربية)
                        </span>
                        <div className="flex gap-1">
                            <button
                                onClick={() => copyToClipboard(arabicText)}
                                disabled={!arabicText}
                                className="text-slate-500 hover:text-white transition-colors p-2 hover:bg-white/5 rounded-lg disabled:opacity-40"
                                title="Copy"
                            >
                                <FontAwesomeIcon icon={faCopy} />
                            </button>
                        </div>
                    </div>
                    <div className={clsx("min-h-[80px] md:min-h-[100px] text-base md:text-lg font-arabic", arabicText ? "text-white" : "text-slate-600 italic")}>
                        {renderOutput(arabicText, "ستظهر الترجمة العربية هنا...")}
                    </div>
                </div>
            </div>
        </div>
    );
};
