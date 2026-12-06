import type { SessionEvent } from './sessionLog';

/**
 * Dynamics: what a score engraves — p, mf, f under the staff, or a level on
 * every note, as the drum grooves carry (utils/grooveMidi.ts) — and whether
 * the playing followed it.
 *
 * A keyboard, a pad and a player are each loud in their own way, so nothing
 * here compares a velocity with a number: what is judged is the contour.
 * Where the score goes from one level to another, did the playing go the same
 * way? A score that engraves no dynamics is not judged at all. Pure, for the
 * checks (scripts/check-engine.mjs).
 */

export interface DynamicMark {
    /** Where it takes effect, in transport ticks. */
    tick: number;
    /** The level it asks for, as a MIDI velocity. */
    level: number;
    /** As engraved: "p", "mf"… */
    label: string;
    /** The staves it is written for; none when the score does not say. */
    staves?: number[];
}

/** A crescendo or diminuendo wedge, from the tick it opens to the tick it closes. */
export interface Hairpin {
    start: number;
    end: number;
    form: 'cres' | 'dim';
}

/** The levels, as velocities — the steps notation programs use, an eighth of the range apart. */
export const DYNAMIC_LEVELS: Readonly<Record<string, number>> = {
    pppp: 8, ppp: 16, pp: 33, p: 49, mp: 64, mf: 80, f: 96, ff: 112, fff: 120, ffff: 127,
};

/**
 * The level a marking sets from where it stands, or null for one that sets
 * none: an accent of one note (sf, sfz, fz, rfz), a word (cresc., dolce).
 * "fp" is loud for a note and soft from there on: soft.
 */
export function dynamicLevel(label: string): number | null {
    const text = label.trim().toLowerCase().replace(/\.$/, '');
    if (text === 'fp' || text === 'ffp' || text === 'sfp') return DYNAMIC_LEVELS.p;
    return DYNAMIC_LEVELS[text] ?? null;
}

/**
 * The markings of a score, in order. `tickOf` says where an element falls
 * (the timemap knows: utils/timemap.ts); one it cannot place is left out.
 * DOM Level 2 only, so it runs on xmldom in the checks.
 */
export function readDynamics(meiDoc: Document, tickOf: (el: Element) => number | null): DynamicMark[] {
    const out: DynamicMark[] = [];
    const els = meiDoc.getElementsByTagName('dynam');
    for (let i = 0; i < els.length; i++) {
        const el = els.item(i)!;
        const label = (el.textContent ?? '').trim();
        const level = dynamicLevel(label);
        if (level === null) continue;
        const tick = tickOf(el);
        if (tick === null) continue;
        const staves = (el.getAttribute('staff') || '').split(/\s+/).map(Number).filter(n => n > 0);
        out.push({ tick, level, label, ...(staves.length ? { staves } : {}) });
    }
    return out.sort((a, b) => a.tick - b.tick);
}

/**
 * The hairpins of a score, in order. `startOf` and `endOf` say where one opens
 * and closes (the timemap knows); one that cannot be placed, or that closes
 * before it opens, is left out. DOM Level 2 only.
 */
export function readHairpins(meiDoc: Document, startOf: (el: Element) => number | null, endOf: (el: Element) => number | null): Hairpin[] {
    const out: Hairpin[] = [];
    const els = meiDoc.getElementsByTagName('hairpin');
    for (let i = 0; i < els.length; i++) {
        const el = els.item(i)!;
        const form = el.getAttribute('form');
        if (form !== 'cres' && form !== 'dim') continue;
        const start = startOf(el), end = endOf(el);
        if (start === null || end === null || end <= start) continue;
        out.push({ start, end, form });
    }
    return out.sort((a, b) => a.start - b.start);
}

/** A stretch of what the score asks for: level `from` at tick `start`, level `to` at tick `end` — flat, or a slope under a hairpin. */
export interface AskedSegment {
    start: number;
    end: number;
    from: number;
    to: number;
    /** The marking that opens it, to print: "p", "f". */
    label?: string;
}

/** The level a hairpin starts from when no marking has said: the middle of the range. */
const UNMARKED_LEVEL = 64;
/** How far a hairpin goes when no marking follows it to say: one step. */
const HAIRPIN_STEP = 16;

/**
 * What the score asks for over a stretch of ticks, as a line to draw: flat
 * from each marking to the next, and under a hairpin a slope — up for a
 * crescendo, down for a diminuendo — towards the marking that follows it,
 * when one does and lies the way the hairpin goes, else one step. For the
 * results' picture (components/SessionResults.tsx): the judging goes by the
 * markings alone.
 */
export function askedContour(unordered: readonly DynamicMark[], hairpins: readonly Hairpin[], span: { start: number; end: number }): AskedSegment[] {
    const marks = [...unordered].sort((a, b) => a.tick - b.tick).filter(m => m.tick < span.end);
    // Flat from marking to marking.
    let segments: AskedSegment[] = marks.map((m, i) => ({
        start: Math.max(span.start, m.tick), end: Math.min(span.end, marks[i + 1]?.tick ?? span.end), from: m.level, to: m.level, label: m.label,
    })).filter(sg => sg.end > sg.start);
    for (const h of [...hairpins].sort((a, b) => a.start - b.start)) {
        const start = Math.max(span.start, h.start), end = Math.min(span.end, h.end);
        if (end <= start) continue;
        const sign = h.form === 'cres' ? 1 : -1;
        // The level it starts from: what is asked there now.
        const under = segments.find(sg => sg.start <= start && sg.end > start);
        const base = under ? under.from + (under.to - under.from) * ((start - under.start) / (under.end - under.start)) : UNMARKED_LEVEL;
        // Where it leads: the marking it closes on, or just before — if that is the way it goes.
        const next = marks.find(m => m.tick > start && m.tick <= end + 1);
        const target = next && Math.sign(next.level - base) === sign
            ? next.level
            : Math.max(1, Math.min(127, base + sign * HAIRPIN_STEP));
        const out: AskedSegment[] = [];
        for (const sg of segments) {
            // What lies outside the hairpin stays as it is.
            if (sg.end <= start || sg.start >= end) { out.push(sg); continue; }
            // What lies under it gives way to the slope: the part before is kept…
            if (sg.start < start) out.push({ ...sg, end: start, to: sg.from });
            // …and the part after carries on from where the hairpin leaves it — unless a marking
            // inside the hairpin has set the level there itself.
            if (sg.end > end) {
                const level = sg.start <= start ? target : sg.from;
                out.push({ start: end, end: sg.end, from: level, to: level, ...(sg.start > start && sg.label ? { label: sg.label } : {}) });
            }
        }
        out.push({ start, end, from: base, to: target });
        segments = out.sort((a, b) => a.start - b.start);
    }
    return segments;
}

/**
 * The playing's own line through a session: how hard the keys were struck,
 * smoothed, so that a crescendo shows as a rise and a diminuendo as a fall
 * where single notes jump about. The keys struck together count as one
 * moment, at their mean; each point is the mean of the moments within
 * `window` ticks either side of it. A gap of more than `gap` ticks, or time
 * going backwards (a loop), starts a new line. Lines of one point are left
 * out: a dot is already there.
 */
export function velocityTrend(events: readonly SessionEvent[], window: number, gap: number): Array<Array<{ tick: number; vel: number }>> {
    // Moments: keys within a few ticks of each other are one chord.
    const moments: Array<{ tick: number; vel: number; n: number }> = [];
    for (const e of events) {
        if (e.kind !== 'hit' || e.vel === undefined) continue;
        const last = moments[moments.length - 1];
        if (last && Math.abs(e.tick - last.tick) <= 6) { last.vel = (last.vel * last.n + e.vel) / (last.n + 1); last.n++; } else moments.push({ tick: e.tick, vel: e.vel, n: 1 });
    }
    // Runs with no gap and no going back.
    const runs: Array<typeof moments> = [];
    for (const m of moments) {
        const run = runs[runs.length - 1];
        const prev = run?.[run.length - 1];
        if (prev && m.tick >= prev.tick && m.tick - prev.tick <= gap) run.push(m); else runs.push([m]);
    }
    return runs.filter(run => run.length > 1).map(run => run.map(m => {
        let sum = 0, n = 0;
        for (const o of run) if (Math.abs(o.tick - m.tick) <= window) { sum += o.vel; n++; }
        return { tick: m.tick, vel: sum / n };
    }));
}

/**
 * The level in force at a tick, on a staff: the last marking at or before it.
 * A marking is written under one staff; in a score where only one staff ever
 * carries them, it speaks for all — a piano's p between the staves is for
 * both hands — and where each staff has its own, each keeps its own.
 */
export function dynamicsLookup(unordered: readonly DynamicMark[]): (tick: number, staff: number) => number | undefined {
    if (unordered.length === 0) return () => undefined;
    const marks = [...unordered].sort((a, b) => a.tick - b.tick);
    const marked = new Set<number>();
    for (const m of marks) for (const s of m.staves ?? []) marked.add(s);
    const perStaff = marked.size > 1;
    return (tick, staff) => {
        let level: number | undefined;
        for (const m of marks) {
            // A marking on a beat is for the note on that beat.
            if (m.tick > tick + 1) break;
            if (perStaff && m.staves && !m.staves.includes(staff)) continue;
            level = m.level;
        }
        return level;
    };
}

/** A change of level the score asks for: at least most of a step (p to mp is 15). */
const MIN_STEP = 12;
/** …and one that can be heard in the playing. */
const MIN_HEARD = 4;

const median = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/**
 * Did the playing follow the score's dynamics? The hits that carry both how
 * hard they were struck and the level asked for, in the order played, fall
 * into stretches of one level; at each change of level, the playing followed
 * when its typical velocity (the median of the stretch) moved the same way.
 * Null when the score asks for no change — or with too little played to say.
 */
export function judgeDynamics(events: readonly SessionEvent[]): { followed: number; of: number } | null {
    const runs: Array<{ want: number; vels: number[] }> = [];
    let hits = 0;
    for (const e of events) {
        if (e.kind !== 'hit' || e.vel === undefined || e.want === undefined) continue;
        hits++;
        const last = runs[runs.length - 1];
        if (last && last.want === e.want) last.vels.push(e.vel);
        else runs.push({ want: e.want, vels: [e.vel] });
    }
    if (hits < 4) return null;
    let of = 0, followed = 0;
    for (let i = 1; i < runs.length; i++) {
        const asked = runs[i].want - runs[i - 1].want;
        if (Math.abs(asked) < MIN_STEP) continue;
        of++;
        const played = median(runs[i].vels) - median(runs[i - 1].vels);
        if (Math.sign(played) === Math.sign(asked) && Math.abs(played) >= MIN_HEARD) followed++;
    }
    return of > 0 ? { followed, of } : null;
}
