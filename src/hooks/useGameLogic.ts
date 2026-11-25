import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useGame, isTrackActiveForHand } from '../context/game';
import { useStats } from '../context/stats';
import { useMidiNotes } from './useMidi';
import { getMidiState, type MidiNote } from '../utils/midiInput';
import { useDrumMap } from './useDrumMap';
import { drumScorePosition, inputAnswersPad, inputScorePitch } from '../utils/drumMap';
import { DRUM_LOOP_RESTART_TICK, drumScoreLoops } from '../utils/drumGrid';
import { logSessionEvent } from '../utils/sessionLog';
import { heardTicks, heardTicksPerSecond } from '../utils/visualMetronome';
import { HIT_WINDOW_SEC, RhythmJudge, judgeOnsets, type JudgeLoop } from '../utils/rhythmJudge';

// The landing glow (expectedNotes) opens this many ticks before a note starts,
// on the position the app polls. It lights the keys to press; it judges
// nothing — the judging is utils/rhythmJudge.ts, on the time that is heard.
const TOLERANCE_TICKS = 10;

export interface ExpectedNote {
    note: number;
    trackIndex: number;
}

export interface GameLogicState {
    expectedNotes: ExpectedNote[];
}

export function useGameLogic() {
    const { timemap, playPosition, gameMode, waitingForNotes, waitingForNotesRef, resumePractice, isPlaying, selectedSong, instrument, handSelection, loopRange, saxoInputTranspose } = useGame();
    // Drums never filter by hand; piano uses the user's L/R/Both selection.
    const activeHand = instrument === 'piano' ? handSelection : 'both';
    // Saxo: shift incoming controller notes into the written score domain before
    // matching (both rhythm and practice). 0 for piano/drums. A written note W is
    // produced by device note (W - inputOffset): +12 for a TravelSax, or what
    // the ⚙ settings say (utils/remembered.ts SAXO_INPUT_TRANSPOSE_SEMITONES).
    const inputOffset = instrument === 'saxo' ? saxoInputTranspose : 0;
    // Drums: what each controller note is (utils/drumMap.ts, editable).
    const drumMap = useDrumMap();
    const { recordHit, recordWrong, recordGood } = useStats();

    const lastProcessedTimeRef = useRef<number>(0);
    // Tracks the last wrong-note timestamp in practice mode.
    // Gated against lastProcessedTimeRef so notes that were part of a
    // successful "Good!" can never be re-counted as wrong on the next pause.
    const lastWrongTimeRef = useRef<number>(0);
    // True when the current practice note group received at least one wrong
    // before the correct note — prevents that group from counting toward n/total.
    const groupWrongedRef = useRef<boolean>(false);

    // Derive a stable display name from the song path
    const songName = selectedSong ? (selectedSong.split('/').pop() ?? selectedSong) : '';

    // Rhythm mode's judge (utils/rhythmJudge.ts), for the score and the hands
    // in play: which notes have had their keys, which have gone by. Drums are
    // matched by where each voice is notated — the ride on the top line and
    // the hi-hat foot score as the cymbal and the hi-hat; a controller note
    // the pad map does not assign matches nothing.
    const judgeRef = useRef<RhythmJudge | null>(null);
    // The last time the judge was told the time: the tick heard, and when.
    // Null while not playing, so the next time starts afresh.
    const lastSyncRef = useRef<{ tick: number; at: number } | null>(null);
    useEffect(() => {
        judgeRef.current = timemap
            ? new RhythmJudge(judgeOnsets(timemap, {
                staffInPlay: staff => isTrackActiveForHand(staff - 1, activeHand),
                keyOf: instrument === 'drums' ? n => drumScorePosition(n.midi, n.head) : undefined,
            }))
            : null;
        lastSyncRef.current = null;
    }, [timemap, activeHand, instrument]);

    // What comes round: the bars chosen on the minimap, or a drum pattern,
    // which restarts a little before its first bar (hooks/useMidiFile.ts).
    const loop = useMemo<JudgeLoop | null>(() => {
        if (loopRange) return { start: loopRange.start, end: loopRange.end };
        if (instrument === 'drums' && timemap && drumScoreLoops(timemap)) return { start: DRUM_LOOP_RESTART_TICK, end: timemap.totalTicks };
        return null;
    }, [loopRange, instrument, timemap]);

    // Calculate expected notes based on current play position
    const expectedNotes = useMemo(() => {
        // Learn by ear shows no landing targets at all — this is also what
        // keeps the keyboard glow and the ROLI key lights dark.
        if (!timemap || gameMode === 'ear') return [];

        const currentTicks = playPosition;
        const notes: ExpectedNote[] = [];

        // Helper to check if a note is valid
        const isNoteValid = (noteStart: number, noteEnd: number, noteMidi: number) => {
            // Strict match for practice mode waiting notes
            if (gameMode === 'practice' && waitingForNotes.length > 0) {
                const TICK_EPSILON = 20;
                return waitingForNotes.includes(noteMidi) && Math.abs(noteStart - currentTicks) < TICK_EPSILON;
            }

            // Standard mode: note is hittable from slightly before start until it ends
            return currentTicks >= noteStart - TOLERANCE_TICKS && currentTicks <= noteEnd;
        };

        for (const onset of timemap.onsets) {
            for (const n of onset.notes) {
                const trackIndex = n.staff - 1;
                if (!isTrackActiveForHand(trackIndex, activeHand)) continue;
                if (isNoteValid(onset.tick, n.endTick, n.midi)) {
                    notes.push({ note: n.midi, trackIndex });
                }
            }
        }

        if (gameMode === 'practice' && waitingForNotes.length > 0) {
            const result = notes.filter(n => waitingForNotes.includes(n.note));
            // Dedup by note+track
            return result.filter((n, i, self) =>
                i === self.findIndex(t => t.note === n.note && t.trackIndex === n.trackIndex)
            );
        }

        return notes.filter((n, i, self) =>
            i === self.findIndex(t => t.note === n.note && t.trackIndex === n.trackIndex)
        );

    }, [timemap, playPosition, gameMode, waitingForNotes, activeHand]);


    // ------------------------------------------------------------ judging
    // Every key is judged as it arrives (useMidiNotes: one call per note-on,
    // however fast they come), against the keys held at that moment.

    /**
     * Practice mode: does the pause get its answer? `hit` is the key just
     * struck — or, when the pause itself has just arrived, the last key
     * struck, so one played a moment early and still held counts.
     */
    const judgePractice = (waiting: number[], hit: MidiNote | null) => {
        const { activeNotes } = getMidiState();
        // Drums wait for General MIDI pads (the score's drums); the
        // controller's notes go through its pad map. Voices notated in the
        // same place count for each other — rim for snare, open hi-hat for
        // closed — exactly as in rhythm mode: a score's noteheads say which
        // one is *written*, not a reason to reject the other. Everywhere
        // else this is plain equality.
        const answers = (expected: number, input: number) =>
            instrument === 'drums' ? inputAnswersPad(drumMap, expected, input) : expected === input;
        const heldFor = (expected: number) => {
            if (instrument !== 'drums') return activeNotes.get(expected - inputOffset);
            for (const [note, data] of activeNotes) if (answers(expected, note)) return data;
            return undefined;
        };

        // Wrong note while waiting — count it but don't block resumption.
        // Must be newer than BOTH the wrong-gate AND the last successful
        // interaction so held/lingering correct notes from the previous
        // "Good!" don't get miscounted on the next pause.
        if (hit && selectedSong
            && hit.timestamp > lastWrongTimeRef.current
            && hit.timestamp > lastProcessedTimeRef.current) {
            if (!waiting.some(w => answers(w, hit.note + inputOffset))) {
                lastWrongTimeRef.current = hit.timestamp;
                groupWrongedRef.current = true;
                recordWrong(selectedSong, songName, 'practice');
                logSessionEvent({ tick: heardTicks(), kind: 'wrong' });
            }
        }

        // A single note needs a fresh strike; a chord needs every note held
        // with at least one of them fresh. Fresh = struck after the last
        // answer, so keys still down from the previous pause never count.
        const held = waiting.map(heldFor);
        if (!held.every(Boolean)) return;
        const fresh = held.filter(d => d!.timestamp > lastProcessedTimeRef.current);
        if (fresh.length === 0) return;
        lastProcessedTimeRef.current = Math.max(lastProcessedTimeRef.current, ...held.map(d => d!.timestamp));

        const firstAttempt = !groupWrongedRef.current;
        groupWrongedRef.current = false;
        if (selectedSong) {
            recordGood(selectedSong, songName, firstAttempt);
            logSessionEvent({ tick: heardTicks(), kind: 'hit' });
        }
        resumePractice();
    };

    /**
     * Tell the judge the time — the tick heard now — and count the notes that
     * have gone by unplayed. A tick that is not where the last one leads (a
     * seek, ↺, a loop coming round, the end of the piece) is a jump: nothing
     * behind it is counted as missed.
     */
    const syncJudge = (judge: RhythmJudge, tick: number, song: string) => {
        const now = performance.now();
        const ticksPerSec = heardTicksPerSecond();
        const late = HIT_WINDOW_SEC * ticksPerSec;
        const last = lastSyncRef.current;
        // As far as the music can have moved since, and a little more.
        const reach = last ? ((now - last.at) / 1000) * ticksPerSec * 1.5 + 48 : 0;
        const missed = (ticks: number[]) => {
            for (const t of ticks) {
                recordWrong(song, songName, 'rhythm');
                logSessionEvent({ tick: t, kind: 'miss' });
            }
        };
        if (!last || tick < last.tick - 1 || tick - last.tick > reach) {
            // A loop coming round: its last notes are settled before it starts again.
            if (last && loop && tick < last.tick && loop.end - last.tick <= reach && tick - loop.start <= reach) {
                missed(judge.advance(loop.end, late, loop));
            }
            judge.jump(tick, late);
        } else {
            missed(judge.advance(tick, late, loop));
        }
        lastSyncRef.current = { tick, at: now };
    };

    /** Rhythm mode: is this key a note of the score, struck in time? */
    const judgeRhythm = (hit: MidiNote) => {
        const judge = judgeRef.current;
        // Only score when the transport is actually playing
        if (!judge || !isPlaying || !selectedSong) return;

        // The time that is heard — the audio clock's present, as the visual
        // metronome keeps it — not the position the app polls, which runs a
        // look-ahead in front of the sound.
        const heard = heardTicks();
        syncJudge(judge, heard, selectedSong);
        const window = HIT_WINDOW_SEC * heardTicksPerSecond();
        // Drums: where the pad map says this note is notated.
        const key = instrument === 'drums' ? inputScorePitch(drumMap, hit.note) : hit.note + inputOffset;
        const result = key === undefined ? null : judge.strike(key, heard, { early: window, late: window }, loop);

        // Where the key was heard — the session's results draw it there (utils/sessionLog.ts).
        if (result?.kind === 'hit') {
            // Each key of a chord is a hit; the chord counts toward n/total once all its notes are in.
            recordHit(selectedSong, songName, result.completes);
            logSessionEvent({ tick: heard, kind: 'hit', offset: result.offset });
        } else {
            recordWrong(selectedSong, songName, 'rhythm');
            logSessionEvent({ tick: heard, kind: 'wrong' });
        }
    };

    useMidiNotes({
        onNoteOn: hit => {
            // Practice reads the waiting notes from the ref, which a pause
            // sets at once — a key can land before the render that follows.
            if (gameMode === 'practice') {
                const waiting = waitingForNotesRef.current;
                if (waiting.length > 0) judgePractice(waiting, hit);
            } else if (gameMode === 'standard') {
                judgeRhythm(hit);
            }
            // Learn by ear judges keys itself (EarTrainingProvider).
        },
    });

    // A pause has just arrived: the key may already be down. (The latest
    // judge through a ref, for the same reason as in useMidiNotes: this hook
    // runs inside memo() components.)
    const latestPractice = useRef({ judgePractice, gameMode });
    useLayoutEffect(() => { latestPractice.current = { judgePractice, gameMode }; });
    useEffect(() => {
        const { judgePractice, gameMode } = latestPractice.current;
        if (gameMode === 'practice' && waitingForNotes.length > 0) judgePractice(waitingForNotes, getMidiState().lastNote);
    }, [waitingForNotes]);

    // Reset the wronged-flag whenever a new note group arrives so each group
    // starts with a clean first-attempt slate.
    useEffect(() => {
        groupWrongedRef.current = false;
    }, [waitingForNotes]);

    // Rhythm-mode miss detection: as the music moves on — the polled position
    // is only what wakes this up, 20 times a second — the judge is told the
    // time heard, and any note that has gone by unplayed counts as a wrong.
    // (The latest judge through a ref, as above.)
    const latestSync = useRef(syncJudge);
    useLayoutEffect(() => { latestSync.current = syncJudge; });
    useEffect(() => {
        const judge = judgeRef.current;
        if (gameMode !== 'standard' || !isPlaying || !selectedSong || !judge) {
            lastSyncRef.current = null;
            return;
        }
        latestSync.current(judge, heardTicks(), selectedSong);
    }, [playPosition, gameMode, isPlaying, selectedSong]);

    return { expectedNotes };
}
