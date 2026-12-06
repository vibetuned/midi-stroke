import React, { useState, useEffect, useMemo, useRef, type ReactNode, useCallback } from 'react';
import * as Tone from 'tone';

import type { TimemapData } from '../utils/timemap';
import { effectiveBpm, type TempoMap } from '../utils/tempo';
import type { PlaybackTarget } from '../utils/playback';
import type { LoopRange } from '../utils/loopRange';
import { drumLoopRange } from '../utils/drumGrid';
import { scoreSteps } from '../utils/steps';
import { SCROLL_ANCHORS, type ScrollAnchor } from '../utils/placeMeasures';
import { GameContext, TEMPO_MAX, TEMPO_MIN, type GameMode, type HandSelection, type LoopPass } from './game';
import { useAccompanimentFor } from '../hooks/useAccompaniment';
import {
    rememberHand, rememberMode, rememberPianoRange, rememberSaxoTranspose, rememberSong,
    rememberedHand, rememberedMode, rememberedPianoRange, rememberedSaxoTranspose,
    SAXO_NOTATION_SIZES, SAXO_NOTATION_SIZE_DEFAULT, SAXO_NOTATION_SIZE_KEY, type SaxoNotationSize,
} from '../utils/remembered';

/** Where playback sends notes; remembered across sessions. */
const PLAYBACK_TARGET_KEY = 'midi-stroke-playback-target';
const VISUAL_METRONOME_KEY = 'midi-stroke-visual-metronome';

/** A setting kept on the device: on or off, with its default until it is changed. */
function useStoredFlag(key: string, fallback: boolean): [boolean, (on: boolean) => void] {
    const [value, setValue] = useState<boolean>(() => {
        try {
            const kept = localStorage.getItem(key);
            return kept === null ? fallback : kept === 'on';
        } catch { return fallback; }
    });
    const set = useCallback((on: boolean) => {
        setValue(on);
        try { localStorage.setItem(key, on ? 'on' : 'off'); } catch { /* private mode */ }
    }, [key]);
    return [value, set];
}

/** A setting kept on the device: one of a few, with its default until it is changed or when what is kept is none of them. */
function useStoredChoice<T extends string>(key: string, choices: readonly T[], fallback: T): [T, (choice: T) => void] {
    const [value, setValue] = useState<T>(() => {
        try {
            const kept = localStorage.getItem(key) as T | null;
            return kept !== null && choices.includes(kept) ? kept : fallback;
        } catch { return fallback; }
    });
    const set = useCallback((choice: T) => {
        setValue(choice);
        try { localStorage.setItem(key, choice); } catch { /* private mode */ }
    }, [key]);
    return [value, set];
}

export const GameProvider: React.FC<{
    children: ReactNode;
    instrument?: 'piano' | 'drums' | 'saxo' | 'theory';
    /** A piece to open at once (a game sending the player to the instrument). */
    initialSong?: string | null;
}> = ({ children, instrument = 'piano', initialSong = null }) => {
    const [isPlaying, setIsPlaying] = useState(false);
    const [tempo, setTempoState] = useState(120);
    // The tempo the user picked for pieces that state none, so a score's own
    // tempo never leaks into the next unmarked piece: marked pieces open at
    // their marking, unmarked ones at your last choice.
    const manualTempoRef = useRef(120);
    const scoreTempoRef = useRef<TempoMap | null>(null);
    // The tempo ramp's goal: the fastest this piece has been set to — the tempo
    // it opened at, until the player sets a faster one. Slowing a piece down
    // leaves it where it was, so the ramp has somewhere to climb back to.
    const [rampGoal, setRampGoal] = useState(120);
    const setTempo = useCallback((bpm: number) => {
        const clamped = Math.max(TEMPO_MIN, Math.min(TEMPO_MAX, Math.round(bpm)));
        setTempoState(clamped);
        setRampGoal(goal => Math.max(goal, clamped));
        if (!scoreTempoRef.current?.initial) manualTempoRef.current = clamped;
    }, []);
    const [currentMeasure, setCurrentMeasure] = useState(1);
    const [isAudioStarted, setAudioStarted] = useState(false);
    // The ⚙ settings, kept on the device.
    const [isMetronomeMuted, setMetronomeMuted] = useStoredFlag('midi-stroke-muted', false);
    const [countIn, setCountIn] = useStoredFlag('midi-stroke-count-in', true);
    const [midiStartAnywhere, setMidiStartAnywhere] = useStoredFlag('midi-stroke-midi-start-anywhere', false);
    const [pauseOnScroll, setPauseOnScroll] = useStoredFlag('midi-stroke-pause-on-scroll', true);
    const [scrollAnchor, setScrollAnchor] = useStoredChoice<ScrollAnchor>('midi-stroke-scroll-anchor', SCROLL_ANCHORS, 'bars');
    // Remembered across sessions: picking your synth again every time is a chore.
    const [playbackTarget, setPlaybackTargetState] = useState<PlaybackTarget>(
        () => localStorage.getItem(PLAYBACK_TARGET_KEY) ?? 'off',
    );
    const setPlaybackTarget = useCallback((target: PlaybackTarget) => {
        setPlaybackTargetState(target);
        try { localStorage.setItem(PLAYBACK_TARGET_KEY, target); } catch { /* private mode */ }
    }, []);
    const [visualMetronome, setVisualMetronomeState] = useState<boolean>(() => {
        try { return localStorage.getItem(VISUAL_METRONOME_KEY) !== 'off'; } catch { return true; }
    });
    const setVisualMetronome = useCallback((on: boolean) => {
        setVisualMetronomeState(on);
        try { localStorage.setItem(VISUAL_METRONOME_KEY, on ? 'on' : 'off'); } catch { /* private mode */ }
    }, []);
    const [countdown, setCountdown] = useState<string | null>(null);
    // The piano's range is remembered, so the keyboard is calibrated once
    // (utils/remembered.ts). The theory app sets a range per exercise, for
    // its own keyboard: that one is never stored.
    const [pianoRange, setPianoRangeState] = useState<{ min: number; max: number } | null>(
        () => (instrument === 'piano' ? rememberedPianoRange() : null),
    );
    const setPianoRange = useCallback((range: { min: number; max: number } | null) => {
        setPianoRangeState(range);
        if (instrument === 'piano') rememberPianoRange(range);
    }, [instrument]);
    const [playSizeTicks, setPlaySizeTicks] = useState(0);
    const [playPosition, setPlayPosition] = useState(0);
    const [timemap, setTimemap] = useState<TimemapData | null>(null);
    // Rhythm or Practice, as last chosen on this instrument.
    const [gameMode, setGameModeState] = useState<GameMode>(
        () => (instrument === 'theory' ? 'standard' : rememberedMode(instrument)),
    );
    const setGameMode = useCallback((mode: GameMode) => {
        setGameModeState(mode);
        if (instrument !== 'theory') rememberMode(instrument, mode);
    }, [instrument]);
    const [waitingForNotes, setWaitingForNotesState] = useState<number[]>([]);
    const waitingForNotesRef = React.useRef<number[]>([]);
    const [selectedSong, setSelectedSong] = useState<string | null>(initialSong);
    const [serverBase, setServerBase] = useState<string | null>(null);
    const [songCompleted, setSongCompleted] = useState(false);
    const [handSelection, setHandSelectionState] = useState<HandSelection>(
        () => (instrument === 'piano' ? rememberedHand() : 'both'),
    );
    const setHandSelection = useCallback((hand: HandSelection, remember = true) => {
        setHandSelectionState(hand);
        if (remember && instrument === 'piano') rememberHand(hand);
    }, [instrument]);
    const [saxoInputTranspose, setSaxoInputTransposeState] = useState<number>(rememberedSaxoTranspose);
    const setSaxoInputTranspose = useCallback((semitones: number) => {
        setSaxoInputTransposeState(semitones);
        rememberSaxoTranspose(semitones);
    }, []);
    const [saxoNotationSize, setSaxoNotationSize] = useStoredChoice<SaxoNotationSize>(SAXO_NOTATION_SIZE_KEY, SAXO_NOTATION_SIZES, SAXO_NOTATION_SIZE_DEFAULT);
    // The piece last played here, for the song picker to offer again.
    useEffect(() => {
        if (selectedSong && instrument !== 'theory') rememberSong(instrument, selectedSong);
    }, [selectedSong, instrument]);
    const [loopRange, setLoopRangeState] = useState<LoopRange | null>(null);
    // Practice that reacts: the piece in steps, the tempo following the playing.
    const [stepping, setStepping] = useState(false);
    const [tempoRamp, setTempoRamp] = useStoredFlag('midi-stroke-tempo-ramp', false);
    const [stepsRestart, setStepsRestart] = useStoredFlag('midi-stroke-steps-restart', false);
    const [loopPass, setLoopPass] = useState<LoopPass | null>(null);
    const reportLoopPass = useCallback((pass: Omit<LoopPass, 'id'>) => {
        setLoopPass(prev => ({ ...pass, id: (prev?.id ?? 0) + 1 }));
    }, []);

    const setWaitingForNotes = useCallback((notes: number[]) => {
        waitingForNotesRef.current = notes;
        setWaitingForNotesState(notes);
    }, []);

    const resumePractice = useCallback(() => {
        setWaitingForNotes([]);
        waitingForNotesRef.current = [];
        Tone.getTransport().ticks += 1;
        Tone.getTransport().start();
    }, [setWaitingForNotes]);

    const seek = useCallback((ticks: number) => {
        setWaitingForNotes([]);
        waitingForNotesRef.current = [];
        Tone.getTransport().ticks = ticks;
        setPlayPosition(ticks);
    }, [setWaitingForNotes]);

    // Choosing a range puts the playhead inside it, rather than leaving it
    // wherever it was — possibly bars away from what is about to loop.
    const setLoopRange = useCallback((range: LoopRange | null) => {
        setLoopRangeState(range);
        const ticks = Tone.getTransport().ticks;
        if (range && (ticks < range.start || ticks >= range.end)) seek(range.start);
    }, [seek]);

    const removeWaitingNote = useCallback((note: number) => {
        setWaitingForNotesState(prev => {
            const next = prev.filter(n => n !== note);
            waitingForNotesRef.current = next; // Sync ref manually

            // If we cleared all notes we were waiting for, resume!
            if (next.length === 0 && prev.length > 0) {
                console.log("All waiting notes cleared. Resuming!");
                // Nudge past the pause point so the transport-scheduled pause
                // event at this exact tick doesn't immediately re-fire.
                Tone.getTransport().ticks += 1;
                Tone.getTransport().start();
            }
            return next;
        });
    }, []);

    const loadTimemap = useCallback((data: TimemapData) => {
        console.log(`Timemap loaded. Onsets: ${data.onsets.length}, totalTicks: ${data.totalTicks}`);
        setTimemap(data);
        setLoopRangeState(null);
        setStepping(false);
        // Song length: end of the last measure.
        setPlaySizeTicks(data.totalTicks);
        // A score that states its tempo opens at it; one that does not opens
        // at whatever the user last chose for such pieces.
        const map = data.tempo?.initial ? data.tempo : null;
        scoreTempoRef.current = map;
        const opening = map
            ? Math.max(TEMPO_MIN, Math.min(TEMPO_MAX, Math.round(map.initial!.bpm)))
            : manualTempoRef.current;
        setTempoState(opening);
        setRampGoal(opening);
    }, []);

    // The transport's BPM is owned here, because it depends on the slider, the
    // score's tempo map and where the playhead is. A score with tempo changes
    // is followed as it plays — polling, not scheduled events, so seeking back
    // across a change restores the earlier tempo too.
    const scoreTempo = timemap?.tempo?.initial ? timemap.tempo : null;
    // A recording plays at one tempo: while it accompanies the piece (rhythm
    // mode, piano and saxo), the transport follows it, not the slider.
    const accompaniment = useAccompanimentFor(instrument === 'piano' || instrument === 'saxo' ? selectedSong : null);
    const tempoLock = gameMode === 'standard' && accompaniment ? accompaniment.bpm : null;
    const transportTempo = tempoLock ?? tempo;
    useEffect(() => {
        const transport = Tone.getTransport();
        const apply = () => {
            const bpm = effectiveBpm(scoreTempo, transport.ticks, transportTempo);
            if (Math.abs(transport.bpm.value - bpm) > 1e-3) transport.bpm.value = bpm;
        };
        apply();
        if (!scoreTempo || scoreTempo.marks.length < 2) return;
        const id = setInterval(apply, 40);
        return () => clearInterval(id);
    }, [transportTempo, scoreTempo]);

    // The loop is the transport's own: Tone wraps from the end of the range
    // back to its start on the audio clock, and events at the start tick fire
    // again on each pass — so the practice pauses and score playback, both
    // scheduled on the transport, simply happen again. By ear the transport
    // is not used; the range picks the melody instead (EarTrainingProvider).
    //
    // A drum pattern of a few bars loops the same way, from its first bar to
    // its end, when no bars are chosen: on the audio clock it comes round on
    // the beat, which a restart from the app's own timer never quite did.
    const patternLoop = useMemo(
        () => (instrument === 'drums' && timemap ? drumLoopRange(timemap) : null),
        [instrument, timemap],
    );
    // The piece in steps, for the instruments whose scores have phrases to keep whole.
    const steps = useMemo(
        () => (timemap && (instrument === 'piano' || instrument === 'saxo') ? scoreSteps(timemap) : []),
        [timemap, instrument],
    );
    const playLoop = gameMode === 'ear' ? null : loopRange ?? patternLoop;
    const loopsAsPasses = !!playLoop && !loopRange;
    useEffect(() => {
        const transport = Tone.getTransport();
        if (!playLoop) {
            transport.loop = false;
            return;
        }
        transport.setLoopPoints(`${playLoop.start}i`, `${playLoop.end}i`);
        transport.loop = true;
        return () => { transport.loop = false; };
    }, [playLoop]);

    return (
        <GameContext.Provider value={{
            isPlaying,
            setIsPlaying,
            tempo: transportTempo,
            setTempo,
            tempoLock,
            scoreTempo,
            currentMeasure,
            setCurrentMeasure,
            isAudioStarted,
            setAudioStarted,
            isMetronomeMuted,
            playbackTarget,
            setPlaybackTarget,
            setMetronomeMuted,
            visualMetronome,
            setVisualMetronome,
            countdown,
            setCountdown,
            countIn,
            setCountIn,
            midiStartAnywhere,
            setMidiStartAnywhere,
            pauseOnScroll,
            setPauseOnScroll,
            pianoRange,
            setPianoRange,
            playSizeTicks,
            setPlaySizeTicks,
            playPosition,
            setPlayPosition,
            timemap,
            loadTimemap,
            gameMode,
            setGameMode,
            waitingForNotes,
            setWaitingForNotes,
            removeWaitingNote,
            resumePractice,
            seek,
            waitingForNotesRef,
            selectedSong,
            setSelectedSong,
            instrument,
            serverBase,
            setServerBase,
            songCompleted,
            setSongCompleted,
            handSelection,
            setHandSelection,
            saxoInputTranspose,
            setSaxoInputTranspose,
            saxoNotationSize,
            setSaxoNotationSize,
            loopRange,
            setLoopRange,
            playLoop,
            loopsAsPasses,
            steps,
            stepping,
            setStepping,
            stepsRestart,
            setStepsRestart,
            scrollAnchor,
            setScrollAnchor,
            tempoRamp,
            setTempoRamp,
            rampGoal,
            loopPass,
            reportLoopPass,
        }}>
            {children}
        </GameContext.Provider>
    );
};
