import { createContext, useContext } from 'react';
import type { TimemapData } from '../utils/timemap';
import type { TempoMap } from '../utils/tempo';
import type { PlaybackTarget } from '../utils/playback';
import type { LoopRange } from '../utils/loopRange';
import type { ScrollAnchor } from '../utils/placeMeasures';
import type { SaxoNotationSize } from '../utils/remembered';

/**
 * The game state every app shares — transport, tempo, mode, the loaded
 * score — as the rest of the app sees it: its types, the context, and
 * useGame(). Provided by GameProvider (context/GameContext.tsx); kept apart
 * from it so that file exports only a component and hot reload keeps working.
 */

export type GameMode = 'standard' | 'practice' | 'ear';

/** Slider limits, wide enough for real scores (Bartók's Mikrokosmos marks 160). */
export const TEMPO_MIN = 20;
export const TEMPO_MAX = 240;

export type HandSelection = 'right' | 'left' | 'both';

/** Piano-only: which hand(s) should be played. Track 0 = right (treble), track 1 = left (bass). */
export function isTrackActiveForHand(trackIndex: number, hand: HandSelection): boolean {
    if (hand === 'both') return true;
    if (hand === 'right') return trackIndex === 0;
    return trackIndex === 1; // left
}

export interface GameState {
    isPlaying: boolean;
    setIsPlaying: (playing: boolean) => void;
    /** The piece's opening tempo in quarter notes per minute, as the
     *  transport plays it: the slider's, or the accompaniment's (tempoLock). */
    tempo: number;
    /** The slider. Set by the user; loading a score that states a tempo moves
     *  it there. Ignored while tempoLock holds. */
    setTempo: (tempo: number) => void;
    /** In rhythm mode, a song with an accompaniment plays at the tempo its
     *  recording was synced to (hooks/useAccompaniment.ts); null otherwise. */
    tempoLock: number | null;
    /** What the loaded score says about its own tempo (null when nothing). */
    scoreTempo: TempoMap | null;
    currentMeasure: number;
    setCurrentMeasure: (measure: number) => void;
    isAudioStarted: boolean;
    setAudioStarted: (started: boolean) => void;
    isMetronomeMuted: boolean;
    setMetronomeMuted: (muted: boolean) => void;
    /** The visual metronome on the score's cursor (utils/visualMetronome.ts): shown, or not.
     *  Remembered on the device; on until switched off. */
    visualMetronome: boolean;
    setVisualMetronome: (on: boolean) => void;
    /** The count-in before play (utils/countdown.ts): the label showing now, or null. */
    countdown: string | null;
    setCountdown: (label: string | null) => void;
    /** Settings (the ⚙ dialog, components/SettingsDialog.tsx), remembered on the device:
     *  count a bar in before play; let a key start a song paused mid-way, not only at its start;
     *  pause while the score is dragged (off: it plays on from where it is let go). */
    countIn: boolean;
    setCountIn: (on: boolean) => void;
    midiStartAnywhere: boolean;
    setMidiStartAnywhere: (on: boolean) => void;
    pauseOnScroll: boolean;
    setPauseOnScroll: (on: boolean) => void;
    /** Where a played score goes: 'off', 'audio', or a MIDI output port name.
     *  Shared by the transport and the exercise builders' audition button. */
    playbackTarget: PlaybackTarget;
    setPlaybackTarget: (target: PlaybackTarget) => void;
    /** The keys the keyboard has (components/PianoSetup.tsx). The piano's is remembered on the
     *  device, so it is asked once; null asks again (the ⚙ settings' Recalibrate). */
    pianoRange: { min: number; max: number } | null;
    setPianoRange: (range: { min: number; max: number } | null) => void;
    playSizeTicks: number;
    setPlaySizeTicks: (ticks: number) => void;
    playPosition: number;
    setPlayPosition: (pos: number) => void;
    /** Verovio timemap for the loaded song — the single source of truth for
     *  note onsets, durations, measure ticks and song length. */
    timemap: TimemapData | null;
    loadTimemap: (data: TimemapData) => void;
    /** Rhythm (`standard`), Practice, or Learn by ear (`ear`, piano and saxo). Rhythm or
     *  Practice, whichever was last chosen on this instrument, is where it opens next time. */
    gameMode: GameMode;
    setGameMode: (mode: GameMode) => void;
    waitingForNotes: number[];
    setWaitingForNotes: (notes: number[]) => void;
    removeWaitingNote: (note: number) => void;
    resumePractice: () => void;
    seek: (ticks: number) => void;
    waitingForNotesRef: React.MutableRefObject<number[]>;
    selectedSong: string | null;
    setSelectedSong: (song: string | null) => void;
    instrument: 'piano' | 'drums' | 'saxo' | 'theory';
    /** Base URL of the connected score server (see server/README.md), or null when using bundled files. */
    serverBase: string | null;
    setServerBase: (base: string | null) => void;
    songCompleted: boolean;
    setSongCompleted: (v: boolean) => void;
    handSelection: HandSelection;
    /** The piano's hands. Remembered on the device unless `remember` is false — By ear picks
     *  a staff of its own, which is not the hands the player chose to play with. */
    setHandSelection: (h: HandSelection, remember?: boolean) => void;
    /** Saxophone: semitones added to what the controller sends to reach the written staff
     *  (utils/remembered.ts SAXO_INPUT_TRANSPOSE_SEMITONES), chosen in the ⚙ settings. */
    saxoInputTranspose: number;
    setSaxoInputTranspose: (semitones: number) => void;
    /** Saxophone: how large the notation is drawn, as a percentage of the size that fills its
     *  band (utils/remembered.ts SaxoNotationSize). A ⚙ setting, remembered; three quarters until changed. */
    saxoNotationSize: SaxoNotationSize;
    setSaxoNotationSize: (size: SaxoNotationSize) => void;
    /** Bars chosen on the minimap (null = the whole piece): looped in rhythm
     *  and practice, the melody to learn by ear. Cleared by a new score. */
    loopRange: LoopRange | null;
    setLoopRange: (range: LoopRange | null) => void;
    /** What the transport plays round, if anything: the bars chosen, or a drum pattern's own
     *  bars (utils/drumGrid.ts drumLoopRange). */
    playLoop: LoopRange | null;
    /** A drum pattern coming round with no bars chosen: each time through is a session of its own. */
    loopsAsPasses: boolean;
    /** The piece cut into steps to learn one at a time, none through a phrase (utils/steps.ts):
     *  piano and saxophone. Empty for a piece too short to cut. */
    steps: LoopRange[];
    /** Learning by steps: the loop is one of `steps`, and playing it cleanly moves on to the next. */
    stepping: boolean;
    setStepping: (on: boolean) => void;
    /** Learning by steps, a mistake — a wrong key, a note let go by — takes the step back to its
     *  start, counted in again, rather than letting it play on to its end. A ⚙ setting, remembered. */
    stepsRestart: boolean;
    setStepsRestart: (on: boolean) => void;
    /** What the scrolling page is placed by under the cursor (utils/placeMeasures.ts): the bar
     *  lines, or the notes — each bar started halfway to its first note, which halves how far the
     *  cursor is from it. A ⚙ setting, remembered; the bar lines until it is changed. */
    scrollAnchor: ScrollAnchor;
    setScrollAnchor: (anchor: ScrollAnchor) => void;
    /** Rhythm, while something loops: a clean time through raises the tempo a little, towards
     *  `rampGoal`; a rough one lowers it. Remembered on the device. */
    tempoRamp: boolean;
    setTempoRamp: (on: boolean) => void;
    /** Where the tempo ramp climbs to: the fastest this piece has been set to — the tempo it opened
     *  at (its own, or the player's usual), until the player sets a faster one. */
    rampGoal: number;
    /** What the judge said of the last time through a loop (hooks/useGameLogic.ts): `clean` when every
     *  note was played and no key was wrong. `id` counts them, so the same verdict twice is two. */
    loopPass: LoopPass | null;
    reportLoopPass: (pass: Omit<LoopPass, 'id'>) => void;
}

export interface LoopPass {
    id: number;
    clean: boolean;
    /** The notes of the loop that were played or missed, and the mistakes among everything played. */
    notes: number;
    mistakes: number;
}

export const GameContext = createContext<GameState | undefined>(undefined);

export const useGame = () => {
    const context = useContext(GameContext);
    if (context === undefined) {
        throw new Error('useGame must be used within a GameProvider');
    }
    return context;
};
