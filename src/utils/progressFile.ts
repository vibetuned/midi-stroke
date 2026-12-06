import type { ModeStats, SongRecord } from '../context/stats';
import type { Best } from '../games/progress';
import type { TheoryProgress } from './course';
import { HISTORY_MAX, type SessionRecord } from './sessionResults';

/**
 * A player's progress, as the device keeps it and as a file carries it from
 * one device to another (the statistics panel's Export and Import):
 *
 *   stats    every song's statistics and its sessions (context/StatsContext.tsx)
 *   games    the best result on each level of the games (games/progress.ts)
 *   theory   the exercises done and the videos watched (utils/course.ts)
 *
 * Nothing read from storage or from a file is trusted to be what was written:
 * each part is put through its `sanitize…`, which keeps what is well formed
 * and drops the rest — a record that is not one never reaches the app, where
 * it used to take the song picker down. Importing merges: what the file
 * knows is added to what the device knows, nothing is lost on either side,
 * and importing the same file twice changes nothing the second time.
 *
 * Settings are not progress, and stay on the device they were made for: the
 * keyboard's range, the pad map, the measured delay.
 *
 * Pure, for the checks (scripts/check-progress.mjs).
 */

export type StatsStore = Record<string, SongRecord>;
export type GamesProgress = Record<string, Best>;

export const PROGRESS_FILE_APP = 'midi-stroke';
export const PROGRESS_FILE_VERSION = 1;

export interface ProgressFile {
    app: typeof PROGRESS_FILE_APP;
    kind: 'progress';
    version: number;
    /** When it was written, ISO 8601. */
    exportedAt: string;
    stats: StatsStore;
    games: GamesProgress;
    theory: TheoryProgress;
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
/** A count: a whole number, zero or more. Anything else is zero. */
const count = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.floor(x) : 0);
const amount = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0);
const unit = (x: unknown): number => Math.min(1, amount(x));

// ------------------------------------------------------------------ statistics

function sanitizeSession(x: unknown): SessionRecord | null {
    if (!isObject(x)) return null;
    if (typeof x.at !== 'number' || !Number.isFinite(x.at) || typeof x.precision !== 'number' || !Number.isFinite(x.precision)) return null;
    const r: SessionRecord = {
        at: x.at,
        precision: unit(x.precision),
        accuracy: unit(x.accuracy),
        notes: count(x.notes),
        correct: count(x.correct),
        wrongs: count(x.wrongs),
        misses: count(x.misses),
        maxCombo: count(x.maxCombo),
        bpm: amount(x.bpm),
        playedMs: amount(x.playedMs),
    };
    if (x.hands === 'left' || x.hands === 'right' || x.hands === 'both') r.hands = x.hands;
    const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
    if (isObject(x.timing) && num(x.timing.meanMs) && num(x.timing.spreadMs)) r.timing = { meanMs: x.timing.meanMs, spreadMs: x.timing.spreadMs };
    if (isObject(x.grades)) r.grades = { perfect: count(x.grades.perfect), good: count(x.grades.good), ok: count(x.grades.ok) };
    if (isObject(x.release) && num(x.release.meanMs)) r.release = { held: count(x.release.held), of: count(x.release.of), meanMs: x.release.meanMs };
    if (isObject(x.dynamics)) r.dynamics = { followed: count(x.dynamics.followed), of: count(x.dynamics.of) };
    return r;
}

function sanitizeMode(x: unknown): ModeStats {
    const m = isObject(x) ? x : {};
    const out: ModeStats = {
        plays: count(m.plays), hits: count(m.hits), wrongs: count(m.wrongs), goods: count(m.goods),
        maxCombo: count(m.maxCombo), scoreAccum: amount(m.scoreAccum),
    };
    if (Array.isArray(m.sessions)) {
        const sessions = m.sessions.map(sanitizeSession).filter((s): s is SessionRecord => s !== null).sort((a, b) => a.at - b.at);
        if (sessions.length) out.sessions = sessions.slice(-HISTORY_MAX);
    }
    return out;
}

/** The statistics, well formed: every song a record with both its modes, every number a number. */
export function sanitizeStats(raw: unknown): StatsStore {
    const out: StatsStore = {};
    if (!isObject(raw)) return out;
    for (const [path, value] of Object.entries(raw)) {
        if (!path || !isObject(value)) continue;
        out[path] = {
            songName: typeof value.songName === 'string' && value.songName ? value.songName : (path.split('/').pop() ?? path),
            rhythm: sanitizeMode(value.rhythm),
            practice: sanitizeMode(value.practice),
        };
    }
    return out;
}

function mergeMode(a: ModeStats, b: ModeStats): ModeStats {
    // Plays and the precision summed over them go together: both from whichever has played more.
    const fuller = b.plays > a.plays ? b : a;
    const out: ModeStats = {
        plays: fuller.plays,
        hits: Math.max(a.hits, b.hits),
        wrongs: Math.max(a.wrongs, b.wrongs),
        goods: Math.max(a.goods, b.goods),
        maxCombo: Math.max(a.maxCombo, b.maxCombo),
        scoreAccum: fuller.scoreAccum,
    };
    // Every session either side remembers, once each.
    const seen = new Map<number, SessionRecord>();
    for (const s of [...(a.sessions ?? []), ...(b.sessions ?? [])]) if (!seen.has(s.at)) seen.set(s.at, s);
    const sessions = [...seen.values()].sort((x, y) => x.at - y.at).slice(-HISTORY_MAX);
    if (sessions.length) out.sessions = sessions;
    return out;
}

/**
 * Two sets of statistics as one: a song only one side knows is kept as it is;
 * one both know keeps every session of either, the larger of each count and
 * the best run. The same on both sides gives the same back.
 */
export function mergeStats(local: StatsStore, incoming: StatsStore): StatsStore {
    const out: StatsStore = { ...local };
    for (const [path, theirs] of Object.entries(incoming)) {
        const ours = out[path];
        out[path] = ours
            ? { songName: ours.songName, rhythm: mergeMode(ours.rhythm, theirs.rhythm), practice: mergeMode(ours.practice, theirs.practice) }
            : theirs;
    }
    return out;
}

// ----------------------------------------------------------------------- games

export function sanitizeGames(raw: unknown): GamesProgress {
    const out: GamesProgress = {};
    if (!isObject(raw)) return out;
    for (const [level, value] of Object.entries(raw)) {
        if (!level || !isObject(value) || typeof value.accuracy !== 'number' || !Number.isFinite(value.accuracy)) continue;
        out[level] = { accuracy: unit(value.accuracy), stars: Math.min(3, count(value.stars)) };
    }
    return out;
}

/** The better result on each level. */
export function mergeGames(local: GamesProgress, incoming: GamesProgress): GamesProgress {
    const out: GamesProgress = { ...local };
    for (const [level, theirs] of Object.entries(incoming)) {
        const ours = out[level];
        if (!ours || theirs.accuracy > ours.accuracy) out[level] = theirs;
    }
    return out;
}

// ---------------------------------------------------------------------- theory

export function sanitizeTheory(raw: unknown): TheoryProgress {
    const out: TheoryProgress = { exercises: {}, videos: {} };
    if (!isObject(raw)) return out;
    const when = (x: unknown, field: string): number | null =>
        isObject(x) && typeof x[field] === 'number' && Number.isFinite(x[field] as number) ? (x[field] as number) : null;
    if (isObject(raw.exercises)) {
        for (const [id, v] of Object.entries(raw.exercises)) {
            const at = when(v, 'completedAt');
            if (id && at !== null) out.exercises[id] = { completedAt: at };
        }
    }
    if (isObject(raw.videos)) {
        for (const [id, v] of Object.entries(raw.videos)) {
            const at = when(v, 'watchedAt');
            if (id && at !== null) out.videos[id] = { watchedAt: at };
        }
    }
    return out;
}

/** Everything either side has done; the first time it was, where both have. */
export function mergeTheory(local: TheoryProgress, incoming: TheoryProgress): TheoryProgress {
    const out: TheoryProgress = { exercises: { ...local.exercises }, videos: { ...local.videos } };
    for (const [id, v] of Object.entries(incoming.exercises)) {
        const ours = out.exercises[id];
        if (!ours || v.completedAt < ours.completedAt) out.exercises[id] = v;
    }
    for (const [id, v] of Object.entries(incoming.videos)) {
        const ours = out.videos[id];
        if (!ours || v.watchedAt < ours.watchedAt) out.videos[id] = v;
    }
    return out;
}

// -------------------------------------------------------------------- the file

export function buildProgressFile(parts: { stats: unknown; games: unknown; theory: unknown }, now: Date = new Date()): ProgressFile {
    return {
        app: PROGRESS_FILE_APP,
        kind: 'progress',
        version: PROGRESS_FILE_VERSION,
        exportedAt: now.toISOString(),
        stats: sanitizeStats(parts.stats),
        games: sanitizeGames(parts.games),
        theory: sanitizeTheory(parts.theory),
    };
}

/** "midi-stroke-progress-2026-11-25.json" */
export function progressFileName(now: Date = new Date()): string {
    return `midi-stroke-progress-${now.toISOString().slice(0, 10)}.json`;
}

/**
 * A progress file's text, read: what it holds, well formed — or why it is
 * not one. A file from a later version of the app is refused rather than
 * half understood.
 */
export function parseProgressFile(text: string): { file: ProgressFile } | { error: string } {
    let raw: unknown;
    try { raw = JSON.parse(text); } catch { return { error: 'This is not a progress file: it could not be read as JSON.' }; }
    if (!isObject(raw) || raw.app !== PROGRESS_FILE_APP || raw.kind !== 'progress') {
        return { error: 'This is not a progress file exported from this app.' };
    }
    if (typeof raw.version !== 'number' || raw.version < 1) return { error: 'This progress file does not say which version it is.' };
    if (raw.version > PROGRESS_FILE_VERSION) {
        return { error: 'This progress file was exported from a newer version of the app. Update the app, then import it again.' };
    }
    return {
        file: {
            app: PROGRESS_FILE_APP,
            kind: 'progress',
            version: raw.version,
            exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
            stats: sanitizeStats(raw.stats),
            games: sanitizeGames(raw.games),
            theory: sanitizeTheory(raw.theory),
        },
    };
}

/** What a file holds, in a few words, for the player to confirm: "42 songs, 6 game levels, 12 theory items". */
export function describeProgress(p: { stats: StatsStore; games: GamesProgress; theory: TheoryProgress }): string {
    const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
    const theory = Object.keys(p.theory.exercises).length + Object.keys(p.theory.videos).length;
    return [
        n(Object.keys(p.stats).length, 'song', 'songs'),
        n(Object.keys(p.games).length, 'game level', 'game levels'),
        n(theory, 'theory item', 'theory items'),
    ].join(', ');
}
