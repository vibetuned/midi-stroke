import { useEffect, useLayoutEffect, useRef } from 'react';
import * as Tone from 'tone';
import { TEMPO_MIN, useGame } from '../context/game';
import { useStats } from '../context/stats';
import { rampedTempo, stepIndexOf } from '../utils/steps';
import { usePlayStart } from './usePlayToggle';

/**
 * Practice that reacts to how a loop was just played (the judge says, each
 * time one comes round: hooks/useGameLogic.ts, context loopPass).
 *
 *   steps   Learning a piece step by step, a step played cleanly — every
 *           note, no wrong key — is done: the music stops, the next step is
 *           put in its place and counted in. After the last one, the whole
 *           piece.
 *           With "Start a step again at a mistake" on (the ⚙ settings), a
 *           wrong key or a note let go by does not wait for the end of the
 *           step: the music stops there, goes back to the step's first bar
 *           and is counted in again.
 *   ramp    With the tempo ramp on, in rhythm, a clean time through a loop
 *           raises the tempo a little, back towards the fastest the piece has
 *           been set to; a rough one lowers it (utils/steps.ts rampedTempo). Not while a recording
 *           accompanies the piece, which plays at its own tempo, and not
 *           while stepping, where a clean pass moves on instead.
 *
 * Mounted once, with the controls (components/PlayControls.tsx).
 */
export function usePracticeFlow(): void {
    const {
        loopPass, stepping, setStepping, steps, loopRange, setLoopRange, tempoRamp, rampGoal, tempo, setTempo, tempoLock,
        gameMode, isPlaying, setIsPlaying, seek, stepsRestart,
    } = useGame();
    const { sessionStats } = useStats();
    // Starts, and only starts: a key struck as one step gives way to the next
    // starts the music too (MidiStartHint), and the two must not undo each other.
    const startPlay = usePlayStart();
    const latestStart = useRef(startPlay);
    useLayoutEffect(() => { latestStart.current = startPlay; });

    const handled = useRef(0);
    // A step is done: the music has been stopped, and starts again once it has.
    const restart = useRef(false);
    useEffect(() => {
        if (!loopPass || handled.current === loopPass.id) return;
        handled.current = loopPass.id;
        const step = stepping ? stepIndexOf(steps, loopRange) : -1;
        if (step >= 0) {
            if (!loopPass.clean || !isPlaying) return;
            restart.current = true;
            // The music stops: the count-in is the breath between steps.
            setIsPlaying(false);
            Tone.getTransport().pause();
            if (step + 1 < steps.length) {
                setLoopRange(steps[step + 1]);
            } else {
                // Every step done: the piece, whole, from the top.
                setStepping(false);
                setLoopRange(null);
                seek(0);
            }
            return;
        }
        if (tempoRamp && gameMode === 'standard' && tempoLock === null) {
            const next = rampedTempo(tempo, loopPass, { min: TEMPO_MIN, goal: rampGoal });
            if (next !== tempo) setTempo(next);
        }
    }, [loopPass]); // eslint-disable-line react-hooks/exhaustive-deps

    // A mistake while learning a step, with the setting on: back to the step's
    // start. The header's count of wrongs is what says a mistake was made — a
    // wrong key, a late one, a note let go by; it goes back to nothing with
    // each new session, which is not one.
    const wrongsSeen = useRef(sessionStats.wrongs);
    useEffect(() => {
        const before = wrongsSeen.current;
        wrongsSeen.current = sessionStats.wrongs;
        if (sessionStats.wrongs <= before) return;
        if (!stepsRestart || !isPlaying || !loopRange || !stepping || stepIndexOf(steps, loopRange) < 0) return;
        restart.current = true;
        setIsPlaying(false);
        Tone.getTransport().pause();
        seek(loopRange.start);
    }, [sessionStats.wrongs]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (!restart.current || isPlaying) return;
        restart.current = false;
        void latestStart.current();
    }, [isPlaying, loopRange]);
}
