// ─────────────────────────────────────────────────────
//  Shared AudioContext (lazy singleton – avoids the
//  "AudioContext was not allowed to start" warning on
//  mobile, because we create it inside a user gesture).
// ─────────────────────────────────────────────────────
let _ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return null;
    if (!_ctx) _ctx = new AC();
    // Resume if suspended (iOS / some browsers suspend after inactivity)
    if (_ctx.state === 'suspended') _ctx.resume();
    return _ctx;
}

// ─────────────────────────────────────────────────────
//  Helpers
// ─────────────────────────────────────────────────────
function createTone(
    ctx: AudioContext,
    freq: number,
    type: OscillatorType,
    startAt: number,
    duration: number,
    peakGain: number
) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startAt);
    // Attack → Sustain → Release
    gain.gain.setValueAtTime(0, startAt);
    gain.gain.linearRampToValueAtTime(peakGain, startAt + 0.02);
    gain.gain.setValueAtTime(peakGain, startAt + duration * 0.5);
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);
    osc.start(startAt);
    osc.stop(startAt + duration + 0.05);
}

// ─────────────────────────────────────────────────────
//  French TTS via Web Speech API
// ─────────────────────────────────────────────────────
function speakFrench(text: string, delayMs = 0) {
    if (!window.speechSynthesis) return;
    setTimeout(() => {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'fr-FR';
        utterance.rate = 0.95;
        utterance.pitch = 1.1;
        utterance.volume = 0.85;

        // Prefer a French voice if available
        const voices = window.speechSynthesis.getVoices();
        const frVoice = voices.find(v => v.lang.startsWith('fr'));
        if (frVoice) utterance.voice = frVoice;

        window.speechSynthesis.cancel(); // avoid overlap
        window.speechSynthesis.speak(utterance);
    }, delayMs);
}

// ─────────────────────────────────────────────────────
//  SUCCESS — layered "achievement unlocked" sound
//  1) Punchy bass thud for impact
//  2) Warm mid-register chord stab (triangle = richer)
//  3) Bright ascending sparkle sweep on top
//  Phrases rotate randomly so it doesn't feel repetitive
// ─────────────────────────────────────────────────────
const successPhrases = [
    'Bravo !',
    'Parfait !',
    'Excellent !',
    'Très bien !',
    'Super !',
    'Magnifique !',
];

export const playSuccess = () => {
    const ctx = getCtx();
    if (!ctx) return;

    const t = ctx.currentTime;

    // ── Layer 1: Punchy percussive bass hit (gives weight/impact) ──
    // Pitch-drops from 120 Hz → 60 Hz quickly like a kick
    const bassOsc = ctx.createOscillator();
    const bassGain = ctx.createGain();
    bassOsc.connect(bassGain);
    bassGain.connect(ctx.destination);
    bassOsc.type = 'sine';
    bassOsc.frequency.setValueAtTime(120, t);
    bassOsc.frequency.exponentialRampToValueAtTime(55, t + 0.15);
    bassGain.gain.setValueAtTime(0, t);
    bassGain.gain.linearRampToValueAtTime(0.35, t + 0.01);
    bassGain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    bassOsc.start(t);
    bassOsc.stop(t + 0.25);

    // ── Layer 2: Warm chord stab — C5 + E5 + G5 simultaneously ──
    // Triangle waves sound warmer / more musical than sine
    [[523.25, 0.13], [659.25, 0.10], [783.99, 0.09]].forEach(([freq, gain]) => {
        createTone(ctx, freq, 'triangle', t + 0.02, 0.55, gain as number);
    });

    // ── Layer 3: Bright ascending sparkle sweep ──
    // Quick arpeggio: C5 → E5 → G5 → C6 → E6
    const sparkNotes = [523.25, 659.25, 783.99, 1046.50, 1318.51];
    const sparkDelays = [0.05, 0.13, 0.21, 0.30, 0.39];
    sparkNotes.forEach((freq, i) => {
        createTone(ctx, freq, 'sine', t + sparkDelays[i], 0.38, 0.11);
    });

    // ── Layer 4: Shimmer — high triangle for airiness ──
    createTone(ctx, 2093, 'triangle', t + 0.30, 0.50, 0.04);
    createTone(ctx, 2637, 'triangle', t + 0.38, 0.45, 0.03);

    // French praise spoken 350 ms after the first note
    const phrase = successPhrases[Math.floor(Math.random() * successPhrases.length)];
    speakFrench(phrase, 350);
};

// ─────────────────────────────────────────────────────
//  ERROR — soft descending minor 2nd bump + French encouragement
// ─────────────────────────────────────────────────────
const errorPhrases = [
    'Essayez encore !',
    'Pas tout à fait.',
    'Presque !',
    'Continue !',
    'On réessaie !',
];

export const playError = () => {
    const ctx = getCtx();
    if (!ctx) return;

    const t = ctx.currentTime;
    // Soft descending "thud": D4 → C#4
    createTone(ctx, 293.66, 'sine', t, 0.25, 0.15);
    createTone(ctx, 277.18, 'sine', t + 0.12, 0.30, 0.12);

    // Very subtle low rumble for weight
    createTone(ctx, 80, 'triangle', t, 0.20, 0.06);

    // French encouragement spoken 250 ms after the sound
    const phrase = errorPhrases[Math.floor(Math.random() * errorPhrases.length)];
    speakFrench(phrase, 250);
};
