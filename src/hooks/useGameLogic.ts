import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as Tone from 'tone';
import { useGame, isTrackActiveForHand } from '../context/game';
import { useStats } from '../context/stats';
import { useMidiNotes } from './useMidi';
import { getMidiState, type MidiNote } from '../utils/midiInput';
import { useDrumMap } from './useDrumMap';
import { drumScorePosition, inputAnswersPad, inputScorePitch } from '../utils/drumMap';
import { logSessionEvent, logSessionRelease, onSessionEnding, struck, type SessionEvent } from '../utils/sessionLog';
import { heardTicks, heardTicksPerSecond, playedTicks } from '../utils/playClock';
import { HIT_WINDOW_SEC, RhythmJudge, judgeOnsets } from '../utils/rhythmJudge';
import { useFinishSession } from './useFinishSession';
import { songFileName } from '../utils/localScores';

// The landing glow (expectedNotes) opens this many ticks before a note starts,
// on the position the app polls. It lights the keys to press; it judges
// nothing — the judging is utils/rhythmJudge.ts, on the time the player is at
// (utils/playClock.ts), and a pressed key is coloured by what the judge said
// of it (`verdicts`), not by this glow.
const TOLERANCE_TICKS = 10;

const NO_VERDICTS: ReadonlyMap<number, boolean> = new Map();

export interface ExpectedNote {
    note: number;
    trackIndex: number;
}

export interface GameLogicState {
    expectedNotes: ExpectedNote[];
    /**
     * Rhythm, while playing: what the judge said of each key held down, by
     * the note the controller sent — true, it played a note of the score in
     * time; false, it did not. A key not in here was not judged.
     */
    verdicts: ReadonlyMap<number, boolean>;
}

export function useGameLogic(): GameLogicState {
    const { timemap, playPosition, gameMode, waitingForNotes, waitingForNotesRef, resumePractice, isPlaying, selectedSong, instrument, handSelection, playLoop, loopsAsPasses, saxoInputTranspose, reportLoopPass } = useGame();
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
    const finishSession = useFinishSession();

    const lastProcessedTimeRef = useRef<number>(0);
    // Tracks the last wrong-note timestamp in practice mode.
    // Gated against lastProcessedTimeRef so notes that were part of a
    // successful "Good!" can never be re-counted as wrong on the next pause.
    const lastWrongTimeRef = useRef<number>(0);
    // True when the current practice note group received at least one wrong
    // before the correct note — prevents that group from counting toward n/total.
    const groupWrongedRef = useRef<boolean>(false);

    // Derive a stable display name from the song path
    const songName = selectedSong ? songFileName(selectedSong) : '';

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

    // What comes round: the bars chosen on the minimap, or a drum pattern's
    // own bars — the transport's loop (context/GameContext.tsx).
    const loop = playLoop;

    /**
     * One thing that happened, counted twice over, always together: in the
     * session's log, which its record is made from (utils/sessionLog.ts), and
     * in the header's counters (context/StatsContext.tsx).
     */
    const count = (song: string, mode: 'rhythm' | 'practice', e: SessionEvent) => {
        logSessionEvent(e);
        const pass = passRef.current;
        if (e.kind === 'hit') { if (e.scored) pass.notes++; } else { pass.mistakes++; if (e.kind === 'miss') pass.notes++; }
        if (e.kind !== 'hit') recordWrong(song, songName, mode);
        else if (mode === 'rhythm') recordHit(song, songName, !!e.scored);
        else recordGood(song, songName, !!e.scored);
    };

    // This time through the loop: the notes played or missed, the mistakes,
    // and whether it was played from the loop's start — a time through that
    // began part-way says nothing about the whole of it.
    const passRef = useRef({ notes: 0, mistakes: 0, whole: false });
    /** The loop has come round: say how this time through went (the steps and the tempo ramp listen), and start counting the next. */
    const endPass = () => {
        const pass = passRef.current;
        if (pass.whole && pass.notes > 0) reportLoopPass({ clean: pass.mistakes === 0, notes: pass.notes, mistakes: pass.mistakes });
        startPass(true);
    };
    /** A time through begins: `whole` when it begins where the loop does. */
    const startPass = (whole: boolean) => { passRef.current = { notes: 0, mistakes: 0, whole }; };

    // What the judge said of the keys held down, for the keyboard to colour them.
    const [verdicts, setVerdicts] = useState<ReadonlyMap<number, boolean>>(NO_VERDICTS);
    const judged = (note: number, good: boolean) => setVerdicts(v => new Map(v).set(note, good));
    // The notes being held, to time the moment each is let go: by the key the
    // controller sent, where its note starts and ends.
    // (A note struck ahead of a loop coming round is in the next time through:
    // `ahead` is how far back a tick of this one is from there.)
    const heldRef = useRef(new Map<number, { start: number; end: number; ahead?: { from: number; by: number } }>());
    // Hits struck ahead of a pattern coming round: they are its next pass's.
    const aheadRef = useRef<SessionEvent[]>([]);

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
                count(selectedSong, 'practice', { tick: heardTicks(), kind: 'wrong', vel: hit.velocity });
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
        // One hit for the answer, with how hard its keys were struck: nothing is judged from that, it is drawn.
        if (selectedSong) count(selectedSong, 'practice', { tick: heardTicks(), kind: 'hit', scored: firstAttempt, ...struck(held.map(d => d!.velocity)) });
        resumePractice();
    };

    /**
     * Tell the judge the time — the tick the player is at — and count the
     * notes that have gone by unplayed. A tick that is not where the last one
     * leads (a seek, ↺, a loop coming round) is a jump: nothing behind it is
     * counted as missed. A drum pattern coming round ends a session there:
     * its last notes settled first, the keys struck ahead for its first beat
     * counted after.
     */
    const syncJudge = (judge: RhythmJudge, tick: number, song: string) => {
        const now = performance.now();
        const ticksPerSec = heardTicksPerSecond();
        const late = HIT_WINDOW_SEC * ticksPerSec;
        const last = lastSyncRef.current;
        // As far as the music can have moved since, and a little more.
        const reach = last ? ((now - last.at) / 1000) * ticksPerSec * 1.5 + 48 : 0;
        const missed = (ticks: number[]) => {
            for (const t of ticks) count(song, 'rhythm', { tick: t, kind: 'miss' });
        };
        if (!last || tick < last.tick - 1 || tick - last.tick > reach) {
            // A loop coming round: its last notes are settled before it starts again.
            const round = !!last && !!loop && tick < last.tick && loop.end - last.tick <= reach && tick - loop.start <= reach;
            if (round) missed(judge.advance(loop.end, late, loop));
            judge.jump(tick, late);
            heldRef.current.clear();
            if (round) endPass();
            // Anywhere else: a time through counts when it starts where the loop does.
            else startPass(!!loop && tick <= loop.start + late);
            if (round && loopsAsPasses) finishSession(false);
            // Struck ahead of the round, or of a jump that never was one: counted now, either way.
            for (const e of aheadRef.current.splice(0)) count(song, 'rhythm', e);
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

        // The time the player was at as the key went down — what was heard
        // then, less the device's measured delay (utils/playClock.ts) — not
        // the position the app polls, which runs a look-ahead in front of
        // the sound.
        const at = playedTicks(hit.timestamp);
        syncJudge(judge, at, selectedSong);
        const window = HIT_WINDOW_SEC * heardTicksPerSecond();
        // Drums: where the pad map says this note is notated.
        const key = instrument === 'drums' ? inputScorePitch(drumMap, hit.note) : hit.note + inputOffset;
        const result = key === undefined ? null : judge.strike(key, at, { early: window, late: window }, loop);

        // Where the key was played — the session's results draw it there (utils/sessionLog.ts).
        if (result?.kind === 'hit') {
            // Each key of a chord is a hit; the chord counts toward n/total once all its notes are in.
            const e: SessionEvent = {
                tick: at, kind: 'hit', offset: result.offset, scored: result.completes, vel: hit.velocity,
                ...(result.want !== undefined ? { want: result.want } : {}),
            };
            // Struck before a pattern came round, for its first beat: the next pass's hit.
            if (result.ahead && loopsAsPasses) aheadRef.current.push(e);
            else count(selectedSong, 'rhythm', e);
            // A note that is held is timed again when it is let go — not a
            // drum, which is not held, nor a note written short.
            if (instrument !== 'drums' && !result.stacc) {
                heldRef.current.set(hit.note, {
                    start: result.tick, end: result.end,
                    ...(result.ahead && loop ? { ahead: { from: at, by: loop.end - loop.start } } : {}),
                });
            } else {
                heldRef.current.delete(hit.note);
            }
        } else {
            count(selectedSong, 'rhythm', { tick: at, kind: 'wrong', vel: hit.velocity });
            heldRef.current.delete(hit.note);
        }
        judged(hit.note, result?.kind === 'hit');
    };

    /** Rhythm mode: a key has come up — how far from the end of the note it was holding? */
    const judgeRelease = (note: number, at: number) => {
        setVerdicts(v => {
            if (!v.has(note)) return v;
            const next = new Map(v);
            next.delete(note);
            return next;
        });
        const held = heldRef.current.get(note);
        if (!held) return;
        heldRef.current.delete(note);
        if (!isPlaying || gameMode !== 'standard') return;
        let tick = playedTicks(at);
        // Struck ahead of the loop coming round and let go before it has: the
        // key came up that far before the note it played, not a loop after it.
        if (held.ahead && tick >= held.ahead.from) tick -= held.ahead.by;
        // Let go after a loop came round, or a seek: not this note's time any more.
        else if (tick < held.start) return;
        logSessionRelease({ tick: held.end, offset: tick - held.end, length: held.end - held.start });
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
        onNoteOff: (note, at) => judgeRelease(note, at),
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
    // time the player is at, and any note that has gone by unplayed counts as
    // a wrong. (The latest judge through a ref, as above.)
    const latest = useRef({ syncJudge, count, gameMode, isPlaying, selectedSong, loop });
    useLayoutEffect(() => { latest.current = { syncJudge, count, gameMode, isPlaying, selectedSong, loop }; });
    useEffect(() => {
        const judge = judgeRef.current;
        if (gameMode !== 'standard' || !isPlaying || !selectedSong || !judge) {
            // Stopped: what was struck ahead of a round that never came still counts.
            if (selectedSong) for (const e of aheadRef.current.splice(0)) latest.current.count(selectedSong, 'rhythm', e);
            lastSyncRef.current = null;
            heldRef.current.clear();
            // The transport's stop reaches React as these flags; this effect is its handler.
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setVerdicts(v => (v.size ? NO_VERDICTS : v));
            return;
        }
        latest.current.syncJudge(judge, playedTicks(), selectedSong);
    }, [playPosition, gameMode, isPlaying, selectedSong]);

    // Practice has no judge to say when a loop comes round, and nothing to
    // time: the transport's own wrap is the moment, and a time through is
    // clean when no wrong key came before any of its answers.
    const latestPass = useRef({ endPass, startPass });
    useLayoutEffect(() => { latestPass.current = { endPass, startPass }; });
    useEffect(() => {
        if (gameMode !== 'practice' || !isPlaying || !loop) return;
        const transport = Tone.getTransport();
        latestPass.current.startPass(transport.ticks <= loop.start + 1);
        const onLoop = () => latestPass.current.endPass();
        transport.on('loop', onLoop);
        return () => { transport.off('loop', onLoop); };
    }, [gameMode, isPlaying, loop]);

    // The piece has reached its end (hooks/useMidiFile.ts): every note still
    // open is settled before the session is set aside — the last note of a
    // piece, played by nobody, is a missed note like any other.
    useEffect(() => onSessionEnding(() => {
        const { gameMode, isPlaying, selectedSong, loop, count } = latest.current;
        const judge = judgeRef.current;
        if (gameMode !== 'standard' || !isPlaying || !selectedSong || !judge || !lastSyncRef.current) return;
        for (const t of judge.advance(Infinity, 0, loop)) count(selectedSong, 'rhythm', { tick: t, kind: 'miss' });
        for (const e of aheadRef.current.splice(0)) count(selectedSong, 'rhythm', e);
        lastSyncRef.current = null;
    }), []);

    return { expectedNotes, verdicts };
}
