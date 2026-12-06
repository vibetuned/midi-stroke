import { useCallback } from 'react';
import * as Tone from 'tone';
import { useGame } from '../context/game';
import { cancelCountdown, countdownPlan, countdownRunning, musicStartOf, runCountdown } from '../utils/countdown';

/**
 * Play and pause, for the play button, the space bar and the phone's ▶: play
 * starts with the count-in (utils/countdown.ts); pressed again while it is
 * counting, the count stops and nothing plays. By ear, the session runs the
 * transport itself, so there is no count; with "Count in before play" off
 * (the ⚙ settings), neither.
 */
export function usePlayToggle(): () => Promise<void> {
    const { isPlaying, setIsPlaying, timemap, isMetronomeMuted, gameMode, setCountdown, countIn } = useGame();
    return useCallback(async () => {
        if (cancelCountdown()) return;
        const transport = Tone.getTransport();
        if (isPlaying) {
            setIsPlaying(false);
            transport.pause();
            return;
        }
        try {
            await Tone.start();
        } catch (e) {
            console.error('Audio Context blocked:', e);
            return;
        }
        if (gameMode === 'ear' || !timemap || !countIn) {
            setIsPlaying(true);
            transport.start();
            return;
        }
        const plan = countdownPlan(timemap.meter, transport.bpm.value, transport.ticks, musicStartOf(timemap));
        runCountdown(plan, {
            click: !isMetronomeMuted,
            onLabel: setCountdown,
            onStart: time => {
                transport.start(time);
                setIsPlaying(true);
            },
        });
    }, [isPlaying, setIsPlaying, timemap, isMetronomeMuted, gameMode, setCountdown, countIn]);
}

/** A start is under way: asked for, its count not yet running (the audio context is being woken). */
let starting = false;

/**
 * Start playing — count-in and all — when nothing is: for whatever sets the
 * music going by itself rather than by the play button. A key on the
 * instrument (components/MidiStartHint.tsx), the next step of a piece
 * (hooks/usePracticeFlow.ts), the results' Replay, Play next and Loop
 * (components/SessionResults.tsx).
 *
 * It never stops anything. The toggle does — pressed while a bar is being
 * counted in, it stops the count — so two of these arriving together, as a
 * key struck in the moment one step gives way to the next, would undo each
 * other and leave the music standing. Playing, counting, or already starting:
 * this does nothing.
 */
export function usePlayStart(): () => Promise<void> {
    const toggle = usePlayToggle();
    const { isPlaying } = useGame();
    return useCallback(async () => {
        if (isPlaying || starting || countdownRunning()) return;
        starting = true;
        try {
            await toggle();
        } finally {
            starting = false;
        }
    }, [toggle, isPlaying]);
}
