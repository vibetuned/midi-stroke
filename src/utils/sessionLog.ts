/**
 * The session as it is played, for the results at its end
 * (components/SessionResults.tsx): every key the player strikes and every
 * note they let go by, at the tick it happened — and how long the piece was
 * played for. Kept outside React because keys come faster than renders, and
 * because the end of a session must be taken at an exact place in the order
 * things happen: the record of a session is made from this log alone
 * (utils/sessionResults.ts), the counts in the header are only what is shown
 * while playing (context/StatsContext.tsx).
 *
 *   hit    a key that played a note of the score, at the tick the player was
 *          at (utils/playClock.ts playedTicks; rhythm: `offset` is how far
 *          from the note's own tick, + late); in practice, the note answered
 *   wrong  a key that played nothing the score asks for, at that same tick
 *   miss   a note of the score nobody played (rhythm), at the note's tick
 *
 * and, apart from those, each note let go (rhythm, where notes are held:
 * piano and saxophone): how far from its written end.
 *
 * Emptied by a new song, the ↺ button, another hand — and by the end of a
 * piece or of a pass of a looping pattern, which first sets it aside as the
 * session that has just finished (finishSession).
 */

export type SessionEventKind = 'hit' | 'wrong' | 'miss';

export interface SessionEvent {
    tick: number;
    kind: SessionEventKind;
    /** A rhythm hit: the tick played minus the note's tick — negative early, positive late. */
    offset?: number;
    /**
     * A hit that makes its note one of the notes right the first time: in
     * rhythm, the key that completes its chord with every note of it struck
     * in time; in practice, an answer no wrong key came before.
     */
    scored?: boolean;
    /** How hard the key was struck (MIDI velocity, 1–127), when the instrument says. */
    vel?: number;
    /** A rhythm hit: the level the score asks for at this note (as a velocity), where it engraves one. */
    want?: number;
}

/** A note let go: where it ends in the score, and how far from there the key came up. */
export interface SessionRelease {
    /** The tick the note ends. */
    tick: number;
    /** Ticks from the note's end to the key coming up — negative early, positive late. */
    offset: number;
    /** The note's written length, in ticks. */
    length: number;
}

export interface FinishedSession {
    events: SessionEvent[];
    releases: SessionRelease[];
    /** Time spent playing, in ms. */
    playedMs: number;
}

let events: SessionEvent[] = [];
let releases: SessionRelease[] = [];
let playedMs = 0;
let playingSince: number | null = null;
let finished: FinishedSession | null = null;

export function logSessionEvent(e: SessionEvent): void {
    events.push(e);
}

export function logSessionRelease(r: SessionRelease): void {
    releases.push(r);
}

/** The session's events, in the order they happened. */
export function sessionEvents(): readonly SessionEvent[] {
    return events;
}

/** The notes let go this session, in the order they were. */
export function sessionReleases(): readonly SessionRelease[] {
    return releases;
}

/** Playing or not (the transport's play state, not its practice pauses): time is counted while playing. */
export function sessionPlaying(on: boolean, now = performance.now()): void {
    if (on && playingSince === null) playingSince = now;
    if (!on && playingSince !== null) {
        playedMs += now - playingSince;
        playingSince = null;
    }
}

/** How long this session has been played, in milliseconds. */
export function sessionPlayedMs(now = performance.now()): number {
    return playedMs + (playingSince === null ? 0 : now - playingSince);
}

/** A new session: no events, no time — still counting if it is playing now. */
export function clearSessionLog(now = performance.now()): void {
    events = [];
    releases = [];
    playedMs = 0;
    if (playingSince !== null) playingSince = now;
}

const settlers = new Set<() => void>();

/**
 * Whoever still has something to say about a session when its piece ends —
 * the judge, with the notes nobody played (hooks/useGameLogic.ts) — is asked
 * before the session is set aside. Returns how to stop being asked.
 */
export function onSessionEnding(fn: () => void): () => void {
    settlers.add(fn);
    return () => { settlers.delete(fn); };
}

/** The piece has reached its end: everything still open is settled, into the log. */
export function settleSession(): void {
    settlers.forEach(fn => fn());
}

/**
 * The session is over — the piece has ended, a looping pattern has come
 * round: what was played is set aside for the results to take, and a new
 * session starts from nothing. Whatever is logged after this call belongs to
 * the next one.
 */
export function finishSession(now = performance.now()): FinishedSession {
    finished = { events, releases, playedMs: sessionPlayedMs(now) };
    clearSessionLog(now);
    return finished;
}

/** The session that has just finished, once: null when there is none, or it has been taken. */
export function takeFinishedSession(): FinishedSession | null {
    const f = finished;
    finished = null;
    return f;
}
