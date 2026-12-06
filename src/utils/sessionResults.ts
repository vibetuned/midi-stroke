import { TONE_PPQ, type TimemapData } from './timemap';
import type { SessionEvent, SessionRelease } from './sessionLog';
import { PRESS, RELEASE, grade } from '../games/judge';
import { judgeDynamics } from './dynamics';

/**
 * A session's results, as the dialog at the end of a piece shows them
 * (components/SessionResults.tsx) and as each song keeps them, one record per
 * session, to compare the next one with (context/StatsContext.tsx). Made from
 * the session's log alone (utils/sessionLog.ts). Pure, for the checks
 * (scripts/check-session.mjs).
 */

export type Hands = 'left' | 'right' | 'both';

export interface SessionRecord {
    /** When it ended, in ms since the epoch. */
    at: number;
    /** The notes right the first time, out of the notes to play (0–1). */
    precision: number;
    /** Right, out of right, wrong and missed (0–1) — the header's percentage. */
    accuracy: number;
    /** Notes to play: the score's moments with a note for the hands chosen (a chord is one). */
    notes: number;
    /** Keys that played a note (rhythm), notes answered (practice). */
    correct: number;
    /** Keys that played nothing the score asks for. */
    wrongs: number;
    /** Notes let go by (rhythm). */
    misses: number;
    maxCombo: number;
    /** The tempo at the end, in quarter notes a minute. */
    bpm: number;
    /** Time spent playing (not paused), in ms. */
    playedMs: number;
    hands?: Hands;
    /** Rhythm: the hits' timing against their notes, in ms — mean (+ late) and spread (standard deviation). */
    timing?: { meanMs: number; spreadMs: number };
    /** Rhythm: how close each hit was, by the games' windows (games/judge.ts PRESS). */
    grades?: { perfect: number; good: number; ok: number };
    /** Rhythm, piano and saxophone: the notes let go — how many were held for their length, and the mean (+ late) in ms. */
    release?: { held: number; of: number; meanMs: number };
    /** Where the score engraves dynamics: the changes of level the playing followed, out of those it asks for. */
    dynamics?: { followed: number; of: number };
}

/** How many records a song keeps per mode. */
export const HISTORY_MAX = 50;

/** The notes to play: a score's onsets with at least one note on a staff in play. */
export function countNotes(tm: TimemapData, staffInPlay: (staff: number) => boolean = () => true): number {
    return tm.onsets.filter(o => o.notes.some(n => staffInPlay(n.staff))).length;
}

export interface SessionCounts {
    /** Keys that played a note (rhythm), notes answered (practice). */
    correct: number;
    /** Keys that played nothing the score asks for. */
    wrongs: number;
    /** Notes let go by. */
    misses: number;
    /** Notes right the first time. */
    score: number;
    /** The longest run of hits with no wrong key and no missed note between them. */
    maxCombo: number;
}

/** What a session's events add up to. */
export function countSession(events: readonly SessionEvent[]): SessionCounts {
    const c: SessionCounts = { correct: 0, wrongs: 0, misses: 0, score: 0, maxCombo: 0 };
    let combo = 0;
    for (const e of events) {
        if (e.kind === 'hit') {
            c.correct++;
            if (e.scored) c.score++;
            combo++;
            if (combo > c.maxCombo) c.maxCombo = combo;
        } else {
            if (e.kind === 'wrong') c.wrongs++; else c.misses++;
            combo = 0;
        }
    }
    return c;
}

export interface SessionTotals {
    at: number;
    notes: number;
    bpm: number;
    playedMs: number;
    hands?: Hands;
    /** The tempo at a tick, for a score that changes tempo (utils/tempo.ts effectiveBpm); `bpm` throughout otherwise. */
    bpmAt?: (tick: number) => number;
}

/** A session's record, from its events and the notes let go. */
export function summarizeSession(t: SessionTotals, events: readonly SessionEvent[], releases: readonly SessionRelease[] = []): SessionRecord {
    const c = countSession(events);
    const attempts = c.correct + c.wrongs + c.misses;
    const record: SessionRecord = {
        at: t.at,
        precision: t.notes > 0 ? Math.min(1, c.score / t.notes) : 0,
        accuracy: attempts > 0 ? c.correct / attempts : 0,
        notes: t.notes,
        correct: c.correct,
        wrongs: c.wrongs,
        misses: c.misses,
        maxCombo: c.maxCombo,
        bpm: t.bpm,
        playedMs: Math.round(t.playedMs),
    };
    if (t.hands) record.hands = t.hands;
    const bpm = t.bpmAt ?? t.bpm;
    const timing = timingOf(events, bpm);
    if (timing) record.timing = timing;
    const grades = gradesOf(events, bpm);
    if (grades) record.grades = grades;
    const release = releaseOf(releases, bpm);
    if (release) record.release = release;
    const dynamics = judgeDynamics(events);
    if (dynamics) record.dynamics = dynamics;
    return record;
}

type Tempo = number | ((tick: number) => number);
const msPerTickAt = (bpm: Tempo, tick: number) => 60000 / ((typeof bpm === 'number' ? bpm : bpm(tick)) * TONE_PPQ);

/** A hit's distance from its note in ms (+ late), at the tempo of its tick: null for one that carries no timing. */
export function hitMs(e: SessionEvent, bpm: Tempo): number | null {
    return e.kind === 'hit' && e.offset !== undefined ? e.offset * msPerTickAt(bpm, e.tick) : null;
}

/** The hits' timing in ms, at a tempo or at the tempo of each hit's tick: null with fewer than three timed hits. */
export function timingOf(events: readonly SessionEvent[], bpm: Tempo): { meanMs: number; spreadMs: number } | null {
    const ms = events.map(e => hitMs(e, bpm)).filter((x): x is number => x !== null);
    if (ms.length < 3) return null;
    const mean = ms.reduce((a, b) => a + b, 0) / ms.length;
    const spread = Math.sqrt(ms.reduce((a, b) => a + (b - mean) ** 2, 0) / ms.length);
    return { meanMs: Math.round(mean), spreadMs: Math.round(spread) };
}

/** How close each timed hit was — perfect, good or ok, by the games' windows: null with no timed hit. */
export function gradesOf(events: readonly SessionEvent[], bpm: Tempo): { perfect: number; good: number; ok: number } | null {
    const out = { perfect: 0, good: 0, ok: 0 };
    let timed = 0;
    for (const e of events) {
        const ms = hitMs(e, bpm);
        if (ms === null) continue;
        timed++;
        const g = grade(ms / 1000, PRESS);
        // A hit is inside the window by the judge's own count; rounding at its edge is still a hit.
        out[g === 'miss' ? 'ok' : g]++;
    }
    return timed > 0 ? out : null;
}

/**
 * How early a note may be let go and still count as held: within the games'
 * window for letting go (games/judge.ts RELEASE.ok), and never more than half
 * the note — a short note has less of itself to give away.
 */
export function releaseToleranceMs(lengthMs: number): number {
    return Math.min(RELEASE.ok * 1000, lengthMs / 2);
}

/** The notes let go: how many were held for their length, and the mean distance from their ends in ms (+ late). Null with fewer than three. */
export function releaseOf(releases: readonly SessionRelease[], bpm: Tempo): { held: number; of: number; meanMs: number } | null {
    if (releases.length < 3) return null;
    let held = 0, sum = 0;
    for (const r of releases) {
        const per = msPerTickAt(bpm, r.tick);
        const ms = r.offset * per;
        sum += ms;
        if (ms >= -releaseToleranceMs(r.length * per)) held++;
    }
    return { held, of: releases.length, meanMs: Math.round(sum / releases.length) };
}

/** A song's records with one more, the oldest dropped past HISTORY_MAX. */
export function appendHistory(history: readonly SessionRecord[] | undefined, record: SessionRecord): SessionRecord[] {
    const next = [...(history ?? []), record];
    return next.length > HISTORY_MAX ? next.slice(next.length - HISTORY_MAX) : next;
}

/** This session against the ones before it: the last one's precision, the best, and the change. */
export function compareSessions(previous: readonly SessionRecord[], record: SessionRecord): {
    last: SessionRecord | null;
    best: number | null;
    /** Precision now minus last time, in points (null the first time). */
    delta: number | null;
    /** Better than every session before. */
    personalBest: boolean;
} {
    const last = previous.length ? previous[previous.length - 1] : null;
    const best = previous.length ? Math.max(...previous.map(r => r.precision)) : null;
    return {
        last,
        best,
        delta: last ? Math.round(record.precision * 100) - Math.round(last.precision * 100) : null,
        personalBest: best !== null && record.precision > best,
    };
}

/** The span the results draw: from the first bar after the count-in to the end. */
export function musicSpan(tm: TimemapData): { bars: number[]; start: number; end: number } {
    const bars = [...new Set(tm.measureTicks.values())].sort((a, b) => a - b);
    const start = bars.length > 1 ? bars[1] : 0;
    return { bars: bars.length ? bars : [0], start, end: Math.max(start + 1, tm.totalTicks) };
}

/** "2:31" — minutes and seconds. */
export function formatPlayed(ms: number): string {
    const s = Math.round(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** "on time", "18 ms late", "12 ms early" — within 10 ms is on time. */
export function describeTiming(meanMs: number): string {
    if (Math.abs(meanMs) < 10) return 'on time';
    return `${Math.abs(meanMs)} ms ${meanMs > 0 ? 'late' : 'early'}`;
}
