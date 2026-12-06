import { useEffect } from 'react';
import { useGame } from '../context/game';
import { getMidiState, subscribeMidiBreath } from '../utils/midiInput';
import { heardTicksPerSecond, playedTicks } from '../utils/playClock';
import { placeBreath } from '../utils/breath';
import { logSessionBreath, onSessionEnding, sessionBreath } from '../utils/sessionLog';

/**
 * The saxophone's breath, into the session's log (utils/sessionLog.ts) while
 * a piece plays in Rhythm or Practice: every message the controller sends,
 * at the tick the player was at when it arrived (utils/playClock.ts
 * playedTicks) — the tick the judge puts their keys at, so the results draw
 * the breath under the notes it was blown for.
 *
 * The saxophone only: a keyboard's aftertouch and its volume pedal arrive as
 * the same messages, and are not breath. Learn by ear keeps no session.
 *
 * Mounted with the results (components/SessionResults.tsx), once in the app.
 */
export function useBreathLog(): void {
    const { instrument, isPlaying, gameMode } = useGame();
    const on = instrument === 'saxo' && isPlaying && gameMode !== 'ear';
    useEffect(() => {
        if (!on) return;
        let last: { tick: number; at: number } | null = null;
        const log = (level: number, at: number) => {
            const placed = placeBreath(last, playedTicks(at), at, heardTicksPerSecond());
            last = { tick: placed.tick, at };
            logSessionBreath({ tick: placed.tick, level, ...(placed.fresh ? { fresh: true } : {}) });
        };
        // The level now, where the music is now: a level held sends no message.
        const now = () => log(getMidiState().breath, performance.now());
        // Play starts: the player may be blowing already.
        now();
        const unsubscribe = subscribeMidiBreath(log);
        // The piece ends: the level held to its last tick, before the session is set aside.
        const settled = onSessionEnding(now);
        return () => {
            unsubscribe();
            settled();
            // Play stops: the level held to here — unless it stopped because the piece
            // ended, and what would be logged now is the next session's.
            if (sessionBreath().length > 0) now();
        };
    }, [on]);
}
