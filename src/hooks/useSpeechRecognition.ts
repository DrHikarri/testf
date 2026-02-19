import { useState, useEffect, useRef, useCallback } from 'react';

// Polyfill type for browser support
interface SpeechRecognition extends EventTarget {
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    start: () => void;
    stop: () => void;
    abort: () => void;
    onresult: (event: any) => void;
    onerror: (event: any) => void;
    onend: (event: any) => void;
}

declare global {
    interface Window {
        SpeechRecognition: any;
        webkitSpeechRecognition: any;
        SpeechGrammarList: any;
        webkitSpeechGrammarList: any;
    }
}

interface UseSpeechRecognitionProps {
    language?: string; // e.g. 'fr-FR'
    phrases?: string[]; // phrases to boost (optional)
}

export const useSpeechRecognition = ({ language = 'fr-FR', phrases = [] }: UseSpeechRecognitionProps) => {
    const [isListening, setIsListening] = useState(false);
    const [transcript, setTranscript] = useState('');
    const [interimTranscript, setInterimTranscript] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [isSupported, setIsSupported] = useState(true);

    const recognitionRef = useRef<SpeechRecognition | null>(null);

    useEffect(() => {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            setIsSupported(false);
            return;
        }

        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = language;
        recognition.maxAlternatives = 10; // Get more options to find the right word

        let silenceTimer: ReturnType<typeof setTimeout>;

        const resetSilenceTimer = () => {
            clearTimeout(silenceTimer);
            silenceTimer = setTimeout(() => {
                // Determine if we should stop. 
                // We cannot rely on 'isListening' state here due to closure staleness unless we use a ref.
                // However, simply attempting to stop the local 'recognition' instance is safe enough 
                // largely because if it's already stopped, onend would have cleared this timer.
                // But to be extra safe against race conditions where onend hasn't fired yet:
                try {
                    recognition.stop();
                } catch (e) {
                    // Ignore errors if already stopped
                }
            }, 3000); // Stop after 3 seconds of silence
        };

        // Grammar implementation
        const SpeechGrammarList = window.SpeechGrammarList || window.webkitSpeechGrammarList;
        if (SpeechGrammarList && phrases.length > 0) {
            // ... (Keep existing grammar logic - elided for brevity if not changing)
            const speechRecognitionList = new SpeechGrammarList();
            try {
                // Clean phrases for JSGF
                const terms = phrases
                    .flatMap(p => {
                        const clean = p.replace(/[^\p{L}\p{N} ']/gu, '').trim();
                        const parts = [clean];
                        if (clean.includes("'")) {
                            parts.push(clean.replace(/'/g, ""));
                            parts.push(clean.replace(/'/g, " "));
                            parts.push(clean.split("'").pop()!);
                        }
                        return parts;
                    })
                    .filter(Boolean)
                    .join(' | ');

                if (terms) {
                    const grammar = `#JSGF V1.0; grammar phrases; public <phrase> = ${terms};`;
                    speechRecognitionList.addFromString(grammar, 1);
                    recognition.grammars = speechRecognitionList;
                }
            } catch (e) {
                console.warn("Failed to set grammar", e);
            }
        }

        recognition.onresult = (event: any) => {
            resetSilenceTimer(); // Reset timer on speech input (interim or final)

            let final = '';
            let interim = '';

            for (let i = event.resultIndex; i < event.results.length; ++i) {
                let bestAlt = event.results[i][0];

                if (phrases && phrases.length > 0) {
                    for (let k = 0; k < event.results[i].length; k++) {
                        const alt = event.results[i][k];
                        const text = alt.transcript.trim();

                        const isExpected = phrases.some(p => {
                            const pNorm = p.toLowerCase();
                            const tNorm = text.toLowerCase();
                            return tNorm === pNorm || tNorm.includes(pNorm) || pNorm.includes(tNorm);
                        });

                        if (isExpected) {
                            if (k > 0) console.log(`Boosted alternative [${k}]: "${text}" over "${event.results[i][0].transcript}"`);
                            bestAlt = alt;
                            break;
                        }
                    }
                }

                if (event.results[i].isFinal) {
                    final += bestAlt.transcript;
                } else {
                    interim += bestAlt.transcript;
                }
            }

            if (final) {
                setTranscript(prev => prev + ' ' + final);
            }
            setInterimTranscript(interim);
        };

        // Start timer when recognition starts
        recognition.onstart = () => {
            resetSilenceTimer();
        }

        recognition.onerror = (event: any) => {
            console.error("Speech Recognition Error", event.error);
            setError(event.error);
            clearTimeout(silenceTimer);
            if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
                setIsListening(false);
            }
        };

        recognition.onend = () => {
            setIsListening(false);
            clearTimeout(silenceTimer);
        };

        recognitionRef.current = recognition;

        return () => {
            clearTimeout(silenceTimer);
            if (recognitionRef.current) {
                recognitionRef.current.abort();
            }
        };
    }, [language, JSON.stringify(phrases)]); // Deep compare phrases if array references change often

    const startListening = useCallback(() => {
        if (!recognitionRef.current) return;
        setError(null);
        setTranscript('');
        setInterimTranscript('');
        try {
            recognitionRef.current.start();
            setIsListening(true);
        } catch (e) {
            console.error("Failed to start", e);
        }
    }, []);

    const stopListening = useCallback(() => {
        if (!recognitionRef.current) return;
        recognitionRef.current.stop();
        setIsListening(false);
    }, []);

    const resetTranscript = useCallback(() => {
        setTranscript('');
        setInterimTranscript('');
    }, []);

    return {
        isListening,
        transcript: (transcript + ' ' + interimTranscript).trim(),
        startListening,
        stopListening,
        resetTranscript,
        error,
        isSupported
    };
};
