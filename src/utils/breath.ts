/**
 * The saxophone's breath through a session: what a wind controller says of
 * how hard it is being blown (utils/midiInput.ts subscribeMidiBreath), kept at
 * the tick the player was at (hooks/useBreathLog.ts, utils/sessionLog.ts) and
 * made into lines for the results to draw (components/SessionResults.tsx). A
 * wind player's dynamics are in the air through a note — its attack, how
 * evenly it is held, how it is let go — not in how hard a key went down,
 * which is what the piano's strip of velocities shows. Pure, for the checks
 * (scripts/check-session.mjs).
 *
 * The messages are steps, not points on a curve: a controller says the level
 * when it changes, and a level held says nothing. Each one stands until the
 * next.
 */

/** How hard the player was blowing (0–127), from a tick on. */
export interface BreathSample {
    tick: number;
    level: number;
    /** Nothing joins it to the one before: play started here, or the music jumped — a seek, a loop coming round. */
    fresh?: boolean;
}

/**
 * How far back the music may be put and still be the same playing, in
 * seconds of it. Practice does it at every note: the transport runs a moment
 * past the note it is to wait at — as long as its clock takes to come round,
 * 50 ms — and is put back on it (hooks/useMidiFile.ts). Two clocks are read
 * to place a message, too, and they do not agree to the millisecond. A loop
 * coming round, or a seek, goes back by a beat at the least.
 */
const BACK_SLACK_SEC = 0.1;

/**
 * Is a breath message joined to the one before it (`last`: its tick, and
 * performance.now() when it arrived), or `fresh` — the music not where the
 * time since could have taken it, as the judge reckons a jump
 * (hooks/useGameLogic.ts syncJudge)? A little way back is still joined: the
 * music was put back, and plays that moment again (addBreath).
 */
export function placeBreath(
    last: { tick: number; at: number } | null, tick: number, at: number, ticksPerSecond: number,
): { tick: number; fresh: boolean } {
    if (!last) return { tick, fresh: true };
    const back = last.tick - tick;
    if (back > 0) return { tick, fresh: back > BACK_SLACK_SEC * ticksPerSecond };
    // As far as the music can have moved since, and a little more.
    const reach = (Math.max(0, at - last.at) / 1000) * ticksPerSecond * 1.5 + 48;
    return { tick, fresh: tick - last.tick > reach };
}

/** Samples closer than this, in ticks, are one moment: the later one is the level from there. */
const SAME_TICK = 0.5;

/**
 * One more sample on a session's breath. Every message that arrives while
 * the music stands still — Practice waits for each note — is at one tick,
 * and only the last of them stays: the level the music moved on at. So a
 * wait takes no room, however long it was and whatever was blown in it.
 *
 * A sample that is not fresh and yet behind the last: the music was put back
 * (placeBreath), and what was kept past there is played again — it goes, and
 * the line stays one line.
 * (The array is the session's own: its last sample is changed in place.)
 */
export function addBreath(samples: BreathSample[], s: BreathSample): void {
    if (!s.fresh) {
        while (samples.length > 0) {
            const over = samples[samples.length - 1];
            if (over.tick - s.tick < SAME_TICK) break;
            // The line's own start, put back: it starts here.
            if (over.fresh) { over.tick = s.tick; break; }
            samples.pop();
        }
    }
    const last = samples[samples.length - 1];
    if (last && !s.fresh && Math.abs(s.tick - last.tick) < SAME_TICK) { last.level = s.level; return; }
    samples.push(s);
    // A loop left running for an hour has no end to show: the oldest go.
    if (samples.length > BREATH_MAX) {
        samples.splice(0, samples.length - BREATH_KEPT);
        samples[0] = { ...samples[0], fresh: true };
    }
}

/** How many samples a session keeps — some minutes of the fastest controller — and how many are left when it is over that. */
export const BREATH_MAX = 60000;
const BREATH_KEPT = 40000;

/**
 * The breath as lines to draw: a point every `step` ticks (a pixel of the
 * strip), each the mean level over its step — a step is drawn as the step it
 * is, and a level held as a flat line, however few messages said it. A new
 * line starts at a `fresh` sample and wherever the tick goes back. Ticks
 * before `from` (the count-in) are brought up to it, so the piece starts at
 * the level in force as it does; and what is past `to` (the piece's end: a
 * session is set aside a moment after it) is left out, the level in force
 * drawn up to it. A line ends at the level last said; one with no length is
 * left out.
 */
export function breathLines(
    samples: readonly BreathSample[], step: number, from = -Infinity, to = Infinity,
): Array<Array<{ tick: number; level: number }>> {
    const runs: BreathSample[][] = [];
    // Does the next sample join the last run? Not one past `to` that nothing led up to.
    let open = false;
    for (const s of samples) {
        const run: BreathSample[] | undefined = open ? runs[runs.length - 1] : undefined;
        const at = { ...s, tick: Math.max(s.tick, from) };
        const joined: boolean = run !== undefined && !s.fresh && at.tick >= run[run.length - 1].tick;
        if (at.tick > to) {
            if (run && joined && run[run.length - 1].tick < to) run.push({ tick: to, level: run[run.length - 1].level });
            open = joined;
            continue;
        }
        if (run && joined) run.push(at); else runs.push([at]);
        open = true;
    }
    const lines: Array<Array<{ tick: number; level: number }>> = [];
    for (const run of runs) {
        const t0 = run[0].tick, tn = run[run.length - 1].tick;
        if (!(tn > t0) || !(step > 0)) continue;
        const line: Array<{ tick: number; level: number }> = [];
        const put = (tick: number, level: number) => {
            // A flat stretch is its two ends.
            const n = line.length;
            if (n >= 2 && line[n - 1].level === level && line[n - 2].level === level) line[n - 1].tick = tick;
            else line.push({ tick, level });
        };
        // i: the sample in force at the start of the step being summed.
        let i = 0;
        const buckets = Math.ceil((tn - t0) / step);
        for (let k = 0; k < buckets; k++) {
            const a = t0 + k * step, b = Math.min(tn, a + step);
            while (i + 1 < run.length && run[i + 1].tick <= a) i++;
            let sum = 0, j = i, at = a;
            while (at < b) {
                const until = j + 1 < run.length ? Math.min(b, run[j + 1].tick) : b;
                sum += run[j].level * (until - at);
                at = until;
                if (at < b) j++;
            }
            const level = b > a ? sum / (b - a) : run[j].level;
            if (k === 0) put(t0, level);
            put((a + b) / 2, level);
            if (k === buckets - 1) put(tn, level);
        }
        // The last message is the level from there on: the line ends at it.
        if (run[run.length - 1].level !== line[line.length - 1].level) line.push({ tick: tn, level: run[run.length - 1].level });
        lines.push(line);
    }
    return lines;
}

/** A change of level this small is the sensor at rest, not the player. */
const BREATH_MIN_RANGE = 4;
/** …and fewer changes than this are a stray message or a few, not a breath: a sensor says hundreds. */
const BREATH_MIN_CHANGES = 8;

/**
 * Is there a breath to draw? Only when the controller said a level that
 * moved, and kept saying: a stray message or a few — the saxophone played
 * from a keyboard, its volume nudged — is not one, and the results keep the
 * velocities they would have drawn. (A knob swept through its range says
 * as much as a breath does, and is drawn as one.)
 */
export function hasBreath(samples: readonly BreathSample[]): boolean {
    let min = Infinity, max = -Infinity, changes = 0;
    for (let i = 0; i < samples.length; i++) {
        const level = samples[i].level;
        if (level < min) min = level;
        if (level > max) max = level;
        if (i > 0 && level !== samples[i - 1].level) changes++;
    }
    return max - min >= BREATH_MIN_RANGE && changes >= BREATH_MIN_CHANGES;
}
