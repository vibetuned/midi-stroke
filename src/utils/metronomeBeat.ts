import { TONE_PPQ } from './timemap';

/**
 * The metronome's arithmetic — the visual one's (utils/visualMetronome.ts) and
 * the click's (hooks/useAudio.ts) — apart from the drawing and the sound, for
 * the checks (scripts/check-metronome.mjs).
 */

/** The beat of a meter, in ticks: compound meters beat in dotted quarters, other eighths in eighths. */
export function beatTicksOf(meter?: { count: number; unit: number }): number {
    if (!meter) return TONE_PPQ;
    if (meter.unit === 8) return meter.count % 3 === 0 && meter.count > 3 ? TONE_PPQ * 1.5 : TONE_PPQ / 2;
    return TONE_PPQ * 4 / meter.unit;
}

/** How many beats a tick is past its bar line (`bars`: the bar lines' ticks, rising). */
export function beatsAt(bars: number[], beatTicks: number, tick: number): number {
    let lo = 0, hi = bars.length - 1;
    while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (bars[mid] <= tick) lo = mid; else hi = mid - 1;
    }
    return (tick - (bars[lo] ?? 0)) / beatTicks;
}

/** The swing: 1 at the bottom, on the beat; -1 at the top, halfway between beats. */
export function swingAt(beats: number): number {
    return Math.cos(2 * Math.PI * beats);
}

/**
 * The beat as it is counted at a tempo (quarter notes a minute): compound
 * meters in dotted quarters while those go at 50 a minute or more, in eighths
 * — "in six" — when slower; the rest as beatTicksOf. The games count the same
 * way (games/rhythm.ts pulseOf); the count-in and the visual metronome do too.
 */
export function pulseTicksOf(meter: { count: number; unit: number } | undefined, bpm: number): number {
    if (!meter || meter.unit !== 8) return beatTicksOf(meter);
    if (meter.count % 3 === 0 && meter.count > 3 && bpm / 1.5 >= 50) return TONE_PPQ * 1.5;
    return TONE_PPQ / 2;
}

/**
 * Where the metronome clicks, in ticks: on every bar line and on each beat
 * after it within its bar — exactly where the visual metronome's wave is at
 * its lowest (swingAt(beatsAt(…)) is 1), so the click and the arrow keep one
 * beat. `bars`: the bar lines' ticks, rising; `endTick`: where the last bar
 * ends.
 */
export function clickTicks(bars: number[], beatTicks: number, endTick: number): number[] {
    const out: number[] = [];
    if (!(beatTicks > 0)) return out;
    const starts = bars.length ? bars : [0];
    starts.forEach((start, i) => {
        const end = i + 1 < starts.length ? starts[i + 1] : endTick;
        // Not a beat that would fall on (or a hair before) the next bar line, which clicks itself.
        for (let t = start; t < end - beatTicks * 0.05; t += beatTicks) out.push(t);
    });
    return out;
}
