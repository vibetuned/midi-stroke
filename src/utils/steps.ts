import { TONE_PPQ, type TimemapData } from './timemap';
import { barBoundaries, type LoopRange } from './loopRange';
import type { SessionEvent } from './sessionLog';

/**
 * A piece cut into steps to learn one at a time (the controls' Steps), and
 * the bars most worth going back to after a session (the results' "Loop the
 * bars I missed"). Both are stretches of whole bars — a loop range — and both
 * keep to one rule: a cut never falls inside a phrase.
 *
 * A bar line may be cut at when nothing is carried over it:
 *   - no slur or phrase mark that starts before it and ends on or after it
 *     (a legato is played in one gesture: starting in its middle teaches the
 *     wrong one);
 *   - no note held across it — a tie, or a long note written over the line.
 *
 * Steps aim at four bars, the usual length of a phrase, and take between two
 * and eight to land on a good line: one where a slur has just ended, or the
 * music has just breathed — a long note, a rest — is preferred to one that is
 * merely allowed. A score with no slurs at all (finger exercises) is cut by
 * its held notes alone, which mostly means every four bars.
 *
 * Pure, for the checks (scripts/check-steps.mjs).
 */

/** How many bars a step may have, and how many it aims at. */
export const STEP_BARS = { min: 2, target: 4, max: 8 } as const;

export interface CutPoint {
    /** The bar line's tick. */
    tick: number;
    /** Nothing is carried over it: a step may end here. */
    legal: boolean;
    /** How good a place to stop it is, when legal: 0, or more where a phrase has just ended. */
    rest: number;
}

/** Every bar line of the piece — the first bar's start and the piece's end included — and whether a step may be cut there. */
export function cutPoints(tm: TimemapData): CutPoint[] {
    const bars = barBoundaries(tm);
    const slurs = tm.slurs ?? [];
    const notes = tm.onsets.flatMap(o => o.notes.map(n => ({ tick: o.tick, end: n.endTick })));
    return bars.map((b, i) => {
        if (i === 0 || i === bars.length - 1) return { tick: b, legal: true, rest: 0 };
        const carried = slurs.some(s => s.start < b && s.end >= b) || notes.some(n => n.tick < b && n.end > b + 1);
        if (carried) return { tick: b, legal: false, rest: 0 };
        // What was played last before the line: when, until when, and under what.
        let last = -1, lastEnd = -1;
        for (const n of notes) {
            if (n.tick >= b) continue;
            if (n.tick > last) { last = n.tick; lastEnd = n.end; } else if (n.tick === last) lastEnd = Math.max(lastEnd, n.end);
        }
        let rest = 0;
        if (last >= 0) {
            const bar = b - bars[i - 1];
            const ending = slurs.filter(s => s.end === last);
            // A slur has just ended — a long one, a phrase.
            if (ending.length) rest += ending.some(s => last - s.start >= bar) ? 2 : 1;
            // The music has breathed: a rest before the line, or a long last note.
            if (b - lastEnd >= TONE_PPQ / 2) rest += 0.5;
            if (lastEnd - last >= 2 * TONE_PPQ) rest += 0.5;
        }
        return { tick: b, legal: true, rest };
    });
}

/**
 * The piece as steps, in order, end to end: each a stretch of whole bars that
 * breaks no phrase. Empty for a piece too short to be more than one.
 */
export function scoreSteps(tm: TimemapData): LoopRange[] {
    const cuts = cutPoints(tm);
    const last = cuts.length - 1;
    if (last < STEP_BARS.min * 2) return [];
    const { min, target, max } = STEP_BARS;
    const steps: LoopRange[] = [];
    let i = 0;
    while (i < last) {
        let j = last;
        // What is left is a step by itself, or a step and a scrap: take it whole.
        if (last - i > target + min - 1) {
            let best = -1, bestCost = Infinity;
            for (let k = i + min; k <= Math.min(i + max, last); k++) {
                if (!cuts[k].legal) continue;
                // Far from four bars costs; a phrase ending there pays; leaving a scrap behind costs most.
                const scrap = k !== last && last - k < min ? 3 : 0;
                const cost = Math.abs(k - i - target) - cuts[k].rest + scrap;
                if (cost < bestCost - 1e-9) { best = k; bestCost = cost; }
            }
            if (best < 0) {
                // No line within eight bars that may be cut: the first one after.
                best = last;
                for (let k = i + max + 1; k < last; k++) if (cuts[k].legal) { best = k; break; }
            }
            j = best;
        }
        steps.push({ start: cuts[i].tick, end: cuts[j].tick });
        i = j;
    }
    return steps.length > 1 ? steps : [];
}

/** "Step 2 of 6" — which of the steps a range is, or -1 when it is none of them. */
export function stepIndexOf(steps: readonly LoopRange[], range: LoopRange | null): number {
    return range ? steps.findIndex(s => s.start === range.start && s.end === range.end) : -1;
}

/**
 * Where a session's mistakes were thickest — wrong keys and missed notes —
 * as a stretch of bars to loop: the bars with mistakes that lie together (a
 * clean bar between two does not part them), the group with the most, widened
 * to lines that break no phrase, and never more than eight bars. Null when
 * there were no mistakes, or when the stretch would be the whole piece.
 */
export function mistakesRange(tm: TimemapData, events: readonly SessionEvent[]): { range: LoopRange; mistakes: number } | null {
    const cuts = cutPoints(tm);
    const bars = cuts.length - 1;
    if (bars < 2) return null;
    const perBar = new Array<number>(bars).fill(0);
    for (const e of events) {
        if (e.kind === 'hit') continue;
        let bar = 0;
        while (bar < bars - 1 && e.tick >= cuts[bar + 1].tick) bar++;
        perBar[bar]++;
    }
    // Groups of bars with mistakes, a single clean bar allowed inside one.
    const groups: Array<{ from: number; to: number; mistakes: number }> = [];
    for (let b = 0; b < bars; b++) {
        if (!perBar[b]) continue;
        const g = groups[groups.length - 1];
        if (g && b - g.to <= 1) { g.to = b + 1; g.mistakes += perBar[b]; } else groups.push({ from: b, to: b + 1, mistakes: perBar[b] });
    }
    if (groups.length === 0) return null;
    let best = groups[0];
    for (const g of groups) if (g.mistakes > best.mistakes) best = g;
    let { from, to } = best;
    // Longer than a step may be: its thickest eight bars.
    if (to - from > STEP_BARS.max) {
        let at = from, most = -1;
        for (let s = from; s + STEP_BARS.max <= to; s++) {
            const n = perBar.slice(s, s + STEP_BARS.max).reduce((a, x) => a + x, 0);
            if (n > most) { most = n; at = s; }
        }
        from = at;
        to = at + STEP_BARS.max;
    }
    // Out to lines that break no phrase — a bar or two, no further.
    for (let k = 0; k <= 2 && from - k >= 0; k++) if (cuts[from - k].legal) { from -= k; break; }
    for (let k = 0; k <= 2 && to + k <= bars; k++) if (cuts[to + k].legal) { to += k; break; }
    if (from === 0 && to === bars) return null;
    const mistakes = perBar.slice(from, to).reduce((a, x) => a + x, 0);
    return { range: { start: cuts[from].tick, end: cuts[to].tick }, mistakes };
}

/** How much the tempo moves after a time through a loop, in quarter notes a minute. */
export const RAMP_STEP_BPM = 5;

/**
 * The tempo for the next time through a loop, from how the last one went (the
 * controls' tempo ramp): clean — every note played, no wrong key — a step
 * faster, up to `goal`; rough — more than a quarter of its notes' worth of
 * mistakes — a step slower, down to `min`; anything between, as it was.
 *
 * The goal is the fastest the piece has been set to (context `rampGoal`): the
 * tempo it opened at, or one the player has set above that. So the ramp
 * brings a player who has slowed a passage down back up to where it was, and
 * stops there: at the goal or above, a clean pass changes nothing.
 */
export function rampedTempo(
    tempo: number,
    pass: { clean: boolean; notes: number; mistakes: number },
    limits: { min: number; goal: number },
): number {
    if (pass.clean) return tempo >= limits.goal ? tempo : Math.min(limits.goal, tempo + RAMP_STEP_BPM);
    if (pass.notes > 0 && pass.mistakes > pass.notes / 4) return Math.max(limits.min, tempo - RAMP_STEP_BPM);
    return tempo;
}
