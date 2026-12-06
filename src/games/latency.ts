/**
 * The device's delay, measured once: between the moment a click is played
 * and the moment the player's tap for it registers there is the audio
 * output's latency, the input's (keyboard, touch, MIDI), and a little of the
 * player. Tapping along to a few clicks measures all of it at once; the games
 * and the instruments subtract it before judging, so timing is fair on any
 * setup.
 *
 * Two numbers are kept. A MIDI key reaches the app sooner than a touch or the
 * space bar does, so a measure taken by tapping a MIDI key is kept apart, for
 * what is played on MIDI — the instruments (utils/playClock.ts); until there
 * is one, the other stands in for it.
 */

const KEY = 'midi-stroke-games-latency';
const MIDI_KEY = 'midi-stroke-latency-midi';

export type LatencyInput = 'midi' | 'any';

/** What was read last, so a key press does not go to localStorage: null until read. */
const cache: Record<LatencyInput, number | null | undefined> = { midi: undefined, any: undefined };

function stored(input: LatencyInput): number | null {
    const hit = cache[input];
    if (hit !== undefined) return hit;
    let value: number | null = null;
    try {
        const raw = globalThis.localStorage?.getItem(input === 'midi' ? MIDI_KEY : KEY) ?? null;
        const v = raw === null || raw.trim() === '' ? NaN : Number(raw);
        // A delay is a fraction of a second; anything else was not written here.
        if (Number.isFinite(v) && Math.abs(v) <= 1) value = v;
    } catch { /* private mode */ }
    cache[input] = value;
    return value;
}

/** Seconds; 0 until measured. For `midi`: the delay of a MIDI key, or the general one until that is measured. */
export function getLatency(input: LatencyInput = 'any'): number {
    return (input === 'midi' ? stored('midi') : null) ?? stored('any') ?? 0;
}

export function isCalibrated(input: LatencyInput = 'any'): boolean {
    return (input === 'midi' && stored('midi') !== null) || stored('any') !== null;
}

/**
 * Keep a measure. One taken on MIDI keys is the MIDI delay — and the general
 * one too while nothing else has been measured; one taken any other way is
 * the general one.
 */
export function setLatency(seconds: number, input: LatencyInput = 'any'): void {
    const write = (which: LatencyInput) => {
        cache[which] = seconds;
        try { globalThis.localStorage?.setItem(which === 'midi' ? MIDI_KEY : KEY, String(seconds)); } catch { /* private mode */ }
    };
    if (input === 'midi') {
        write('midi');
        if (stored('any') === null) write('any');
    } else {
        write('any');
    }
}

/** Forget what was read (the checks, and after the store is changed from outside). */
export function forgetLatencyCache(): void {
    cache.midi = undefined;
    cache.any = undefined;
}

/**
 * From taps along to clicks (both seconds on the same clock): the typical
 * delay. Each tap goes with its nearest click; the median of the
 * differences ignores a stray tap or two. Null with too few taps, or when
 * they are all over the place.
 */
export function measureLatency(clicks: number[], taps: number[]): { latency: number; spread: number } | null {
    if (clicks.length === 0 || taps.length < 4) return null;
    const diffs = taps.map(t => {
        let best = clicks[0];
        for (const c of clicks) if (Math.abs(t - c) < Math.abs(t - best)) best = c;
        return t - best;
    }).sort((a, b) => a - b);
    const median = diffs[Math.floor(diffs.length / 2)];
    // Middle half's width: how steady the taps were.
    const q1 = diffs[Math.floor(diffs.length / 4)];
    const q3 = diffs[Math.floor((diffs.length * 3) / 4)];
    const spread = q3 - q1;
    if (spread > 0.12) return null;
    return { latency: Math.round(median * 1000) / 1000, spread };
}
