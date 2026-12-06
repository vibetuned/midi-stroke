import { PRESS } from '../games/judge';
import { TONE_PPQ, type TimemapData } from './timemap';
import { dynamicsLookup } from './dynamics';

/**
 * Rhythm mode's judge: is a key the player strikes a note of the score, played
 * in time? Pure — no transport, no React — so the checks can play a score
 * through it (scripts/check-judge.mjs); hooks/useGameLogic.ts feeds it the
 * keys as they arrive, at the tick each was heard.
 *
 * The rules:
 *
 *   in time     A key plays a note when it is struck within the window either
 *               side of the note's start: the same stretch of time at every
 *               tempo, and the same early as late (HIT_WINDOW_SEC).
 *   which note  A key goes to the note of its pitch nearest in time. Struck a
 *               second time for the same note — a note held and hit again, a
 *               pad that bounced — it is an extra key, and counts as wrong.
 *   a chord     counts once every one of its notes has been struck in time;
 *               each key is a hit, the last one completes it.
 *   late        A key for a note still sounding, after its window has closed,
 *               is wrong — once: the note is not also counted as missed.
 *   missed      A note nobody struck is missed when it ends (or when its
 *               window closes, for a note shorter than the window).
 *   a loop      A key struck just before the loop comes round plays the
 *               loop's first note, for the next time through.
 *
 * Ticks are transport ticks throughout — the ticks the player was at
 * (utils/playClock.ts playedTicks), so the device's measured delay is already
 * off; the window comes in as ticks, at the tempo of the moment
 * (hitWindowTicks).
 */

/**
 * How far from a note's start a key may be struck and still play it, in
 * seconds: the games' window for a strike that counts (games/judge.ts
 * PRESS.ok), so the whole app has one.
 */
export const HIT_WINDOW_SEC = PRESS.ok;

/** The window in transport ticks, at a tempo in quarter notes a minute. */
export function hitWindowTicks(bpm: number): number {
    return HIT_WINDOW_SEC * bpm * TONE_PPQ / 60;
}

export interface JudgeKey {
    /** What a key must be to play this note: its pitch — for drums, where its voice is notated. */
    key: number;
    /** The tick its note ends. */
    end: number;
    /** The level the score asks for here, as a velocity, where it engraves dynamics (utils/dynamics.ts). */
    want?: number;
    /** Written staccato: let go early by design. */
    stacc?: boolean;
}

/** A moment of the score: the keys to strike together. */
export interface JudgeOnset {
    tick: number;
    keys: JudgeKey[];
}

/** A passage that comes round: from `start`, back to it at `end`. */
export interface JudgeLoop {
    start: number;
    end: number;
}

export type StrikeResult =
    /**
     * A note of the score, in time: its tick, how far from it the key was
     * (+ late), and whether it completes its chord. `end`: where the note
     * ends; `want` and `stacc` as its key carries them. `ahead`: struck
     * before a loop came round, for the note it starts again with — the
     * note's tick is in the next pass.
     */
    | { kind: 'hit'; tick: number; offset: number; completes: boolean; end: number; want?: number; stacc?: boolean; ahead?: boolean }
    /** A note still sounding, its window closed: wrong, and not to be counted as missed too. */
    | { kind: 'late'; tick: number }
    /** Nothing the score asks for now. */
    | { kind: 'wrong' };

const WRONG: StrikeResult = { kind: 'wrong' };

/**
 * The notes to play, from a score's timemap: one onset per moment with a note
 * on a staff in play, two notes of one pitch as one key. `keyOf` says what
 * key plays a note (the default: its pitch); a note it gives no key cannot be
 * played and is left out.
 */
export function judgeOnsets(tm: TimemapData, opts: {
    staffInPlay?: (staff: number) => boolean;
    keyOf?: (note: TimemapData['onsets'][number]['notes'][number]) => number | undefined;
} = {}): JudgeOnset[] {
    const staffInPlay = opts.staffInPlay ?? (() => true);
    const keyOf = opts.keyOf ?? (n => n.midi);
    const levelAt = dynamicsLookup(tm.dynamics ?? []);
    const out: JudgeOnset[] = [];
    for (const onset of tm.onsets) {
        const keys = new Map<number, JudgeKey>();
        for (const n of onset.notes) {
            if (!staffInPlay(n.staff)) continue;
            const key = keyOf(n);
            if (key === undefined) continue;
            // A level on the note itself (the grooves) before one engraved under the staff.
            const want = n.vel ?? levelAt(onset.tick, n.staff);
            const had = keys.get(key);
            if (!had) {
                keys.set(key, { key, end: n.endTick, ...(want !== undefined ? { want } : {}), ...(n.stacc ? { stacc: true } : {}) });
            } else {
                // Two notes of one pitch are one key: the longer, the louder; short only if both are.
                had.end = Math.max(had.end, n.endTick);
                if (want !== undefined) had.want = Math.max(had.want ?? 0, want);
                if (!n.stacc) delete had.stacc;
            }
        }
        if (keys.size > 0) out.push({ tick: onset.tick, keys: [...keys.values()] });
    }
    return out.sort((a, b) => a.tick - b.tick);
}

/** A key of an onset: which onset, and which of its keys. */
interface Ref { onset: number; slot: number }

const NONE = 0, HIT = 1, LATE = 2;

export class RhythmJudge {
    private readonly onsets: JudgeOnset[];
    /** The tick each onset's last note ends. */
    private readonly ends: number[];
    /** Each key's notes, in the order they come. */
    private readonly byKey = new Map<number, Ref[]>();
    /** Per onset, per key: not struck, struck in time, struck late. */
    private readonly marks: Uint8Array[];
    /** Settled: complete, missed, or left behind by a jump. */
    private readonly closed: Uint8Array;
    /** Keys struck ahead of a loop coming round, for its next time through. */
    private readonly ahead = new Map<number, Set<number>>();
    /** The first onset not settled. */
    private cursor = 0;

    constructor(onsets: JudgeOnset[]) {
        this.onsets = onsets;
        this.ends = onsets.map(o => Math.max(...o.keys.map(k => k.end)));
        this.marks = onsets.map(o => new Uint8Array(o.keys.length));
        this.closed = new Uint8Array(onsets.length);
        onsets.forEach((o, onset) => o.keys.forEach((k, slot) => {
            const refs = this.byKey.get(k.key);
            if (refs) refs.push({ onset, slot }); else this.byKey.set(k.key, [{ onset, slot }]);
        }));
    }

    /**
     * A key struck at `tick`. `window`: how early and how late a key may be,
     * in ticks. `loop`: the passage looping, if one is.
     */
    strike(key: number, tick: number, window: { early: number; late: number }, loop: JudgeLoop | null = null): StrikeResult {
        const refs = this.byKey.get(key);
        if (!refs) return WRONG;
        const inLoop = (t: number) => !loop || (t >= loop.start && t < loop.end);

        // This key's notes either side of the strike.
        let lo = 0, hi = refs.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (this.onsets[refs[mid].onset].tick <= tick) lo = mid + 1; else hi = mid;
        }
        const prev = lo > 0 ? refs[lo - 1] : null;
        const next = lo < refs.length ? refs[lo] : null;

        let best: { ref: Ref; offset: number; ahead: boolean } | null = null;
        const consider = (ref: Ref | null | undefined, at: number, ahead: boolean) => {
            if (!ref) return;
            const noteTick = this.onsets[ref.onset].tick;
            if (!inLoop(noteTick)) return;
            const offset = at - noteTick;
            if (offset < -window.early || offset > window.late) return;
            if (!best || Math.abs(offset) < Math.abs(best.offset)) best = { ref, offset, ahead };
        };
        consider(prev, tick, false);
        consider(next, tick, false);
        // The loop comes round within the window: its first note of this key,
        // as far ahead as the loop's end is, plus what lies before the note.
        if (loop && tick < loop.end && tick + window.early >= loop.end) {
            consider(refs.find(r => this.onsets[r.onset].tick >= loop.start), tick - (loop.end - loop.start), true);
        }

        if (best) {
            const { ref, offset, ahead } = best as { ref: Ref; offset: number; ahead: boolean };
            const onset = this.onsets[ref.onset];
            const k = onset.keys[ref.slot];
            const note = { end: k.end, ...(k.want !== undefined ? { want: k.want } : {}), ...(k.stacc ? { stacc: true } : {}) };
            if (ahead) {
                const struck = this.ahead.get(ref.onset) ?? new Set<number>();
                if (struck.has(ref.slot)) return WRONG;
                struck.add(ref.slot);
                this.ahead.set(ref.onset, struck);
                return { kind: 'hit', tick: onset.tick, offset, completes: struck.size === onset.keys.length, ahead: true, ...note };
            }
            const marks = this.marks[ref.onset];
            // The nearest note of this key has had its key already: an extra one.
            if (marks[ref.slot] !== NONE || this.closed[ref.onset]) return WRONG;
            marks[ref.slot] = HIT;
            if (marks.every(m => m !== NONE)) this.closed[ref.onset] = 1;
            return { kind: 'hit', tick: onset.tick, offset, completes: marks.every(m => m === HIT), ...note };
        }

        // Past its window, but its note is still sounding.
        if (prev && !this.closed[prev.onset]) {
            const onset = this.onsets[prev.onset];
            const marks = this.marks[prev.onset];
            if (marks[prev.slot] === NONE && inLoop(onset.tick) && tick > onset.tick + window.late && tick <= onset.keys[prev.slot].end) {
                marks[prev.slot] = LATE;
                if (marks.every(m => m !== NONE)) this.closed[prev.onset] = 1;
                return { kind: 'late', tick: onset.tick };
            }
        }
        return WRONG;
    }

    /**
     * Time has come to `tick`: the notes missed since — those that have ended
     * (and whose window has closed) with a key never struck — by their ticks.
     */
    advance(tick: number, lateTicks: number, loop: JudgeLoop | null = null): number[] {
        const missed: number[] = [];
        for (let i = this.cursor; i < this.onsets.length; i++) {
            const onset = this.onsets[i];
            if (onset.tick > tick) break;
            if (this.closed[i]) continue;
            // Behind a loop's start: not part of what is being played.
            if (loop && onset.tick < loop.start) { this.closed[i] = 1; continue; }
            if (Math.max(this.ends[i], onset.tick + lateTicks) <= tick) {
                this.closed[i] = 1;
                if (this.marks[i].some(m => m === NONE)) missed.push(onset.tick);
            }
        }
        while (this.cursor < this.onsets.length && this.closed[this.cursor]) this.cursor++;
        return missed;
    }

    /**
     * The playhead has moved to `tick` — a seek, a restart, a loop coming
     * round: everything from there is to be played (again), and nothing behind
     * it is waited for, so a jump never makes a missed note. Keys struck ahead
     * of a loop coming round are kept.
     */
    jump(tick: number, lateTicks: number): void {
        this.onsets.forEach((onset, i) => {
            this.marks[i].fill(NONE);
            this.closed[i] = onset.tick + lateTicks < tick ? 1 : 0;
        });
        for (const [i, struck] of this.ahead) {
            if (this.closed[i]) continue;
            for (const slot of struck) this.marks[i][slot] = HIT;
            if (this.marks[i].every(m => m !== NONE)) this.closed[i] = 1;
        }
        this.ahead.clear();
        this.cursor = 0;
        while (this.cursor < this.onsets.length && this.closed[this.cursor]) this.cursor++;
    }
}
