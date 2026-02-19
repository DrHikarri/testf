import { useState, useCallback, useEffect } from 'react';

// Default voice mapping
const LANGUAGE_VOICES: Record<string, string> = {
    'fr': 'fr-FR',
    'en': 'en-US',
    'ar': 'ar-SA'
};

export const useSpeechSynthesis = (langTarget: string) => {
    const [speaking, setSpeaking] = useState(false);
    const [supported, setSupported] = useState(false);
    const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

    useEffect(() => {
        if (typeof window !== 'undefined' && window.speechSynthesis) {
            setSupported(true);

            const loadVoices = () => {
                const available = window.speechSynthesis.getVoices();
                setVoices(available);
            };

            loadVoices();

            // Chrome loads voices asynchronously
            window.speechSynthesis.onvoiceschanged = loadVoices;

            // Fallback retry for some browsers
            const interval = setInterval(() => {
                if (voices.length === 0) loadVoices();
                else clearInterval(interval);
            }, 100);

            return () => {
                window.speechSynthesis.onvoiceschanged = null;
                clearInterval(interval);
            };
        }
    }, [voices.length]);

    const cancel = useCallback(() => {
        if (!supported) return;
        setSpeaking(false);
        window.speechSynthesis.cancel();
    }, [supported]);

    const speak = useCallback((text: string, rate: number = 0.9, pitch: number = 1.0) => {
        if (!supported || !text) return;

        // Cancel existing
        cancel();

        const utterance = new SpeechSynthesisUtterance(text);
        const targetLang = LANGUAGE_VOICES[langTarget] || langTarget;
        utterance.lang = targetLang;
        utterance.rate = rate; // Slightly slower for better clarity
        utterance.pitch = pitch;

        // Advanced Voice Selection Strategy
        if (voices.length > 0) {
            // Priority list for "Best" voices
            // 1. "Google" voices (usually high quality on Chrome)
            // 2. "Natural" voices (Edge/Azure)
            // 3. "Microsoft" voices (Windows)
            // 4. "Siri" or "Apple" (Mac/iOS)
            // 5. Default mapping

            let preferred = voices.find(v => v.lang === targetLang && v.name.includes("Google"));

            if (!preferred) {
                preferred = voices.find(v => v.lang === targetLang && v.name.includes("Natural"));
            }

            if (!preferred) {
                preferred = voices.find(v => v.lang === targetLang && (v.name.includes("Premium") || v.name.includes("Enhanced")));
            }

            if (!preferred) {
                // Specific high-quality French voices checks
                if (targetLang.startsWith('fr')) {
                    preferred = voices.find(v => v.name.includes("Thomas") || v.name.includes("Audrey") || v.name.includes("Aurélie") || v.name.includes("Paul") || v.name.includes("Julie"));
                }
            }

            // Arabic specific fallback (loose match)
            if (!preferred && targetLang.startsWith('ar')) {
                // Try any Arabic voice if ar-SA not found (e.g. ar-EG)
                preferred = voices.find(v => v.lang.startsWith('ar'));
            }

            if (!preferred) {
                // Fallback to any local service (usually faster/better than remote basic)
                preferred = voices.find(v => v.lang === targetLang && v.localService);
            }

            if (!preferred) {
                // Final fallback
                preferred = voices.find(v => v.lang === targetLang);
            }

            if (preferred) {
                utterance.voice = preferred;
                console.log(`Using voice: ${preferred.name} (${preferred.lang})`);
            } else {
                console.warn(`No specific voice found for ${targetLang}, relying on browser default.`);
            }
        }

        utterance.onstart = () => setSpeaking(true);
        utterance.onend = () => setSpeaking(false);
        utterance.onerror = (e) => {
            console.error("TTS Error:", e);
            setSpeaking(false);
        };

        window.speechSynthesis.speak(utterance);
    }, [supported, voices, langTarget, cancel]);

    return {
        speak,
        cancel,
        speaking,
        supported
    };
};
