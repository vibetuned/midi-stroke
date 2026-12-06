import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isTrackActiveForHand, useGame } from '../context/game';
import { useStats } from '../context/stats';
import type { TimemapData } from '../utils/timemap';
import { keyVelocities, sessionPlaying, takeFinishedSession, type SessionEvent } from '../utils/sessionLog';
import {
    compareSessions, countNotes, formatPlayed, hitMs, musicSpan, summarizeSession, type SessionRecord,
} from '../utils/sessionResults';
import { PRESS, grade } from '../games/judge';
import { askedContour, velocityTrend, type AskedSegment } from '../utils/dynamics';
import { breathLines, hasBreath, type BreathSample } from '../utils/breath';
import { beatsAt, pulseTicksOf, swingAt } from '../utils/metronomeBeat';
import { effectiveBpm } from '../utils/tempo';
import { drumScoreLoops } from '../utils/drumGrid';
import { barBoundaries, barSpanLabel, type LoopRange } from '../utils/loopRange';
import { mistakesRange } from '../utils/steps';
import { songFileName } from '../utils/localScores';
import { usePlayStart } from '../hooks/usePlayToggle';
import { useSongNeighbours } from '../hooks/useSongNeighbours';
import { useMobileLayout } from '../hooks/useMobileLayout';
import { useBreathLog } from '../hooks/useBreathLog';
import { cardStyle, closeStyle } from './dialogStyles';
import { HandSelector } from './HandSelector';

/**
 * The end of a piece: its session recorded, and the results shown — the
 * stats, this session against the ones before it, where the mistakes were on
 * a strip of the whole piece, and the visual metronome's wave for the whole
 * piece with a dot for every key played, coloured by how close it was — and
 * under it, on the same bars, how hard each key was struck, against the
 * dynamics the score engraves where it has some (after Practice, which has
 * no wave, on bars of its own) — then ↺ Replay or Play
 * next, and after Practice, Rhythm: the same piece again, timed. On the
 * piano the hands are beside ↺ Replay (HandSelector.tsx): the right hand
 * done, the left is one press away, or both.
 *
 * On the saxophone, with a controller that says how hard it is blown, the
 * strip is the breath through the whole piece instead (utils/breath.ts).
 *
 * Mounted once in each app (piano, saxophone, drums). A drum pattern loops
 * on: each pass is recorded, but there is no end to show. Learn by ear has
 * results of its own.
 */

interface Result {
    song: string;
    mode: 'rhythm' | 'practice';
    record: SessionRecord;
    /** This song's sessions before this one, in this mode. */
    previous: SessionRecord[];
    events: SessionEvent[];
    /** The saxophone's breath through the session (utils/breath.ts); empty otherwise. */
    breath: BreathSample[];
    timemap: TimemapData;
    /** The beat the wave swings in (utils/metronomeBeat.ts pulseTicksOf). */
    beatTicks: number;
    /** The tempo at a tick, as the session was played: turns a hit's distance from its note into time. */
    bpmAt: (tick: number) => number;
}

const RED = '#f87171';
const ORANGE = '#fb923c';
const GREEN = '#4ade80';
/** A key played in time, by how close: perfect, good, ok (games/judge.ts PRESS). */
const GRADE_FILL = { perfect: '#ffffff', good: '#fde047', ok: '#f59e0b' } as const;

export const SessionResults: React.FC = () => {
    const {
        songCompleted, setSongCompleted, selectedSong, setSelectedSong, gameMode, setGameMode, timemap,
        instrument, handSelection, isPlaying, tempo, scoreTempo, loopRange, setLoopRange, setStepping,
    } = useGame();
    const { recordPlay, recordSessionEnd, getSongStats } = useStats();
    const { nextTarget } = useSongNeighbours();
    const [result, setResult] = useState<Result | null>(null);
    // Everything the results start, they only start: a key on the instrument may start it too.
    const togglePlay = usePlayStart();
    const latestToggle = useRef(togglePlay);
    useLayoutEffect(() => { latestToggle.current = togglePlay; });

    // Time is counted while playing (utils/sessionLog.ts).
    useEffect(() => { sessionPlaying(isPlaying); }, [isPlaying]);
    // The saxophone's breath is kept while playing.
    useBreathLog();

    // The piece has ended, or a drum pattern has come round: the session was
    // set aside at that moment (hooks/useFinishSession.ts) — its record is
    // made from it, kept, and shown.
    useEffect(() => {
        if (!songCompleted) return;
        const done = takeFinishedSession();
        setSongCompleted(false);
        if (!done || !selectedSong) return;
        const mode = gameMode === 'standard' ? 'rhythm' : 'practice';
        const songName = songFileName(selectedSong);
        const hands = instrument === 'piano' ? handSelection : 'both';
        const record = summarizeSession({
            at: Date.now(),
            notes: timemap ? countNotes(timemap, staff => isTrackActiveForHand(staff - 1, hands)) : 0,
            bpm: tempo,
            bpmAt: tick => effectiveBpm(scoreTempo, tick, tempo),
            playedMs: done.playedMs,
            hands: instrument === 'piano' ? handSelection : undefined,
        }, done.events, done.releases);
        const previous = getSongStats(selectedSong)?.[mode].sessions ?? [];
        recordPlay(selectedSong, songName, mode);
        recordSessionEnd(selectedSong, songName, mode, record);
        const loops = instrument === 'drums' && !!timemap && drumScoreLoops(timemap);
        if (timemap && !loops && gameMode !== 'ear') {
            // The transport's end reaches React as the songCompleted flag; this effect is its handler.
            const map = scoreTempo, slider = tempo;
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setResult({
                song: selectedSong, mode, record, previous, events: done.events, breath: done.breath, timemap,
                beatTicks: pulseTicksOf(timemap.meter, tempo), bpmAt: tick => effectiveBpm(map, tick, slider),
            });
        }
    }, [songCompleted]); // eslint-disable-line react-hooks/exhaustive-deps

    // Play next: the next piece starts — count-in and all — once it has loaded.
    const pending = useRef<{ song: string; after: TimemapData | null } | null>(null);
    useEffect(() => {
        const p = pending.current;
        if (!p) return;
        if (selectedSong !== p.song) { pending.current = null; return; }
        if (!timemap || timemap === p.after) return;
        pending.current = null;
        void latestToggle.current();
    }, [selectedSong, timemap]);

    // Rhythm, after Practice: the piece starts again — count-in and all — once
    // the mode has turned, so the practice pauses are off when it does.
    const rhythmPending = useRef(false);
    useEffect(() => {
        if (!rhythmPending.current || gameMode !== 'standard') return;
        rhythmPending.current = false;
        void latestToggle.current();
    }, [gameMode]);

    // Loop the bars I missed: the bars are put on a loop, and it starts —
    // count-in and all — once they are.
    const loopPending = useRef<LoopRange | null>(null);
    useEffect(() => {
        const p = loopPending.current;
        if (!p || loopRange?.start !== p.start || loopRange?.end !== p.end) return;
        loopPending.current = null;
        void latestToggle.current();
    }, [loopRange]);

    if (!result) return null;
    const replay = () => { setResult(null); void togglePlay(); };
    const loopBars = result.song === selectedSong
        ? (range: LoopRange) => {
            loopPending.current = range;
            setResult(null);
            setStepping(false);
            setLoopRange(range);
        }
        : null;
    const rhythm = result.mode === 'practice'
        ? () => {
            rhythmPending.current = true;
            setResult(null);
            setGameMode('standard');
        }
        : null;
    const playNext = nextTarget && result.song === selectedSong
        ? () => {
            pending.current = { song: nextTarget, after: timemap };
            setResult(null);
            setSelectedSong(nextTarget);
        }
        : null;
    return createPortal(
        <ResultsDialog result={result} nextTarget={nextTarget} onClose={() => setResult(null)} onRhythm={rhythm} onReplay={replay} onNext={playNext} onLoop={loopBars} />,
        document.body,
    );
};

const ResultsDialog: React.FC<{
    result: Result;
    nextTarget: string | null;
    onClose: () => void;
    /** After Practice: switch to Rhythm and play the piece again. */
    onRhythm: (() => void) | null;
    onReplay: () => void;
    onNext: (() => void) | null;
    /** Put a stretch of bars on a loop and play it. */
    onLoop: ((range: LoopRange) => void) | null;
}> = ({ result, nextTarget, onClose, onRhythm, onReplay, onNext, onLoop }) => {
    const { songName } = useSongNeighbours();
    const { instrument } = useGame();
    const phone = useMobileLayout();
    const { record, previous, mode } = result;
    const rhythm = mode === 'rhythm';
    const versus = compareSessions(previous, record);
    const span = useMemo(() => musicSpan(result.timemap), [result.timemap]);
    // Where the mistakes were thickest, as bars to go back to (utils/steps.ts).
    const missed = useMemo(() => mistakesRange(result.timemap, result.events), [result.timemap, result.events]);
    const missedBars = useMemo(() => (missed ? barSpanLabel(barBoundaries(result.timemap), missed.range) : ''), [missed, result.timemap]);
    const waveRef = useRef<HTMLDivElement>(null);
    // The part of the piece the wave shows, as fractions of it — the window on the strip.
    const [view, setView] = useState<[number, number]>([0, 1]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    const syncView = useCallback(() => {
        const el = waveRef.current;
        if (!el || el.scrollWidth <= 0) return;
        setView([el.scrollLeft / el.scrollWidth, (el.scrollLeft + el.clientWidth) / el.scrollWidth]);
    }, []);
    useLayoutEffect(syncView, [syncView]);
    const seekWave = (fraction: number) => {
        const el = waveRef.current;
        if (el) el.scrollLeft = fraction * el.scrollWidth - el.clientWidth / 2;
    };

    const pct = (x: number) => Math.round(x * 100);
    const timing = record.timing;
    const { grades, release, dynamics } = record;
    const timed = grades ? grades.perfect + grades.good + grades.ok : 0;
    // The saxophone's breath is worth drawing when the controller says, and keeps saying (utils/breath.ts hasBreath)…
    const breath = useMemo(
        () => (hasBreath(result.breath) ? breathLines(result.breath, result.beatTicks / PX_PER_BEAT, span.start - result.beatTicks / 2, span.end) : []),
        [result.breath, result.beatTicks, span],
    );
    const showBreath = breath.length > 0;
    // …and so is how hard the keys were struck, where there is no breath to draw.
    const velocities = useMemo(() => result.events.filter(e => e.kind !== 'miss').flatMap(keyVelocities), [result.events]);
    const showVelocity = !showBreath && velocities.length >= 3 && Math.max(...velocities) - Math.min(...velocities) >= 4;
    // The strip that scrolls — the wave, or after Practice the breath or the dynamics — is what the mistakes' strip shows a window of.
    const scrolls = rhythm ? 'wave' : showBreath ? 'breath' : showVelocity ? 'dynamics' : null;
    const asksDynamics = (result.timemap.dynamics?.length ?? 0) > 0 || (result.timemap.hairpins?.length ?? 0) > 0;
    const dynamicsLegend = (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem', flexWrap: 'wrap' }}>
            <h3
                style={headingStyle}
                title={(rhythm
                    ? 'Under the wave, on the same bars: how hard each key was struck — higher is louder — and a line through them, smoothed: it rises through a crescendo and falls through a diminuendo.'
                    : 'How hard each key was struck, over the bars of the piece — higher is louder — and a line through them, smoothed: it rises through a crescendo and falls through a diminuendo. Practice waits for each note, so each key is at its note, however long it took.')
                    + ' Where the score engraves dynamics, what it asks for is drawn behind, dashed — flat from marking to marking, sloping under a hairpin: compare the shape, not the height — every keyboard is loud in its own way.'}
            >
                Dynamics
            </h3>
            <Legend color="white" ring="var(--color-accent)" label="how hard you played" />
            <LineLegend color="var(--color-accent)" label="its rise and fall" />
            {(asksDynamics || result.events.some(e => e.want !== undefined)) && <LineLegend color="#a78bfa" dashed label="what the score asks" />}
        </div>
    );
    const breathLegend = (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem', flexWrap: 'wrap' }}>
            <h3
                style={headingStyle}
                title={(rhythm
                    ? 'Under the wave, on the same bars: how hard you were blowing, as your controller reported it — higher is louder. The attack of each note, how evenly it was held, how it was let go.'
                    : 'How hard you were blowing, as your controller reported it, over the bars of the piece — higher is louder. Practice waits for each note, and the waiting is left out: this is your breath while the music moved, and at each note the level it moved on at.')
                    + (asksDynamics ? ' What the score asks for is drawn behind, dashed — flat from marking to marking, sloping under a hairpin: compare the shape, not the height — every controller is loud in its own way.' : '')}
            >
                Breath
            </h3>
            <LineLegend color="var(--color-accent)" label="how hard you blew" />
            {asksDynamics && <LineLegend color="#a78bfa" dashed label="what the score asks" />}
        </div>
    );
    const tiles: Tile[] = [
        {
            value: `${pct(record.precision)}%`, name: 'Precision', highlight: true,
            title: `Notes right the first time: ${Math.round(record.precision * record.notes)} of ${record.notes}.`
                + (versus.last ? ` Last time ${pct(versus.last.precision)}%; best before ${pct(versus.best!)}%.` : ''),
        },
        { value: `${pct(record.accuracy)}%`, name: 'Accuracy', title: 'Right, out of everything played and missed — the header\'s percentage while you play.' },
        { value: String(record.correct), name: rhythm ? 'Hits' : 'Right', color: GREEN, title: rhythm ? 'Keys that played a note of the score.' : 'Notes answered.' },
        { value: String(record.wrongs), name: 'Wrong', color: RED, title: 'Keys that played nothing the score asks for.' },
        ...(rhythm ? [{ value: String(record.misses), name: 'Missed', color: ORANGE, title: 'Notes let go by.' }] : []),
        { value: `×${record.maxCombo}`, name: 'Combo', color: ORANGE, title: 'The longest run without a mistake.' },
        ...(rhythm && timing ? [{
            value: Math.abs(timing.meanMs) < 10 ? 'On time' : `${Math.abs(timing.meanMs)} ms`,
            name: Math.abs(timing.meanMs) < 10 ? 'Timing' : timing.meanMs > 0 ? 'Late' : 'Early',
            title: `Your keys against their notes, on average ${Math.abs(timing.meanMs) < 10 ? 'on time' : `${Math.abs(timing.meanMs)} ms ${timing.meanMs > 0 ? 'late' : 'early'}`}, give or take ${timing.spreadMs} ms.`,
        }] : []),
        ...(rhythm && grades && timed > 0 ? [{
            value: `${pct(grades.perfect / timed)}%`, name: 'Perfect',
            title: `How close each key was to its note: ${grades.perfect} perfect (within ${PRESS.perfect * 1000} ms), ${grades.good} good (within ${PRESS.good * 1000} ms), ${grades.ok} ok (within ${PRESS.ok * 1000} ms).`,
        }] : []),
        ...(rhythm && release && release.of > 0 ? [{
            value: `${pct(release.held / release.of)}%`, name: 'Held',
            title: `Notes held for their length: ${release.held} of ${release.of}. On average you let go ${Math.abs(release.meanMs) < 15 ? 'on time' : `${Math.abs(release.meanMs)} ms ${release.meanMs < 0 ? 'early' : 'late'}`}. Notes written staccato are left out. This does not change the score.`,
        }] : []),
        ...(rhythm && dynamics ? [{
            value: `${dynamics.followed}/${dynamics.of}`, name: 'Dynamics',
            title: `Where the score goes from one level to another — p to f, an accent after a soft note — your playing went the same way ${dynamics.followed} time${dynamics.followed === 1 ? '' : 's'} out of ${dynamics.of}. Judged against your own playing, not against a number. This does not change the score.`,
        }] : []),
        { value: formatPlayed(record.playedMs), name: 'Played', title: 'Time spent playing, pauses left out.' },
    ];
    // This session against the last one, by the chart: a new best, or the change in points.
    const change = versus.personalBest ? { text: '★ new best', color: '#facc15' }
        : versus.delta === null ? null
            : versus.delta > 0 ? { text: `▲ ${versus.delta} since last time`, color: GREEN }
                : versus.delta < 0 ? { text: `▼ ${-versus.delta} since last time`, color: RED }
                    : { text: '= same as last time', color: '#9a9aa8' };
    const nextName = nextTarget ? decodeName(nextTarget) : null;
    const title = songName.replace(/\.mei$/i, '').replace(/_/g, ' ');
    const handsLabel = record.hands === 'left' ? 'L' : record.hands === 'right' ? 'R' : record.hands === 'both' ? 'L+R' : null;

    return (
        <div
            style={{
                position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', zIndex: 200, boxSizing: 'border-box',
                display: 'flex', alignItems: 'center', justifyContent: 'center', padding: phone ? '0.6rem' : '1rem',
            }}
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-label="Session results"
                style={{
                    background: '#1a1a1a', border: '1px solid #333', borderRadius: '12px', boxSizing: 'border-box',
                    padding: phone ? '0.9rem 1.1rem' : '1.5rem', width: '100%', maxWidth: phone ? '900px' : '820px',
                    maxHeight: '100%', overflowY: 'auto', color: 'white',
                    display: 'flex', flexDirection: 'column', gap: phone ? '0.7rem' : '1.1rem',
                }}
                onClick={e => e.stopPropagation()}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.7rem', minWidth: 0 }}>
                        <h2 style={{ margin: 0, fontSize: '1.2rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={title}>
                            {title}
                        </h2>
                        <span style={{ fontSize: '0.78rem', color: '#9a9aa8', whiteSpace: 'nowrap' }}>
                            {rhythm ? 'Rhythm' : 'Practice'}{handsLabel ? ` · ${handsLabel}` : ''} · ♩ = {Math.round(record.bpm)}
                        </span>
                    </div>
                    <button onClick={onClose} title="Close (Esc)" style={closeStyle}>✕</button>
                </div>

                <div style={phone ? { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem', alignItems: 'start' } : { display: 'contents' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(${phone ? 88 : 84}px, 1fr))`, gap: '0.5rem' }}>
                        {tiles.map(t => <StatTile key={t.name} tile={t} />)}
                    </div>
                    <section style={sectionStyle}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
                            <h3 style={headingStyle} title="This session's precision against your earlier sessions of this piece, in this mode.">Progress</h3>
                            {change && <span style={{ fontSize: '0.72rem', fontWeight: 700, color: change.color, whiteSpace: 'nowrap' }}>{change.text}</span>}
                        </div>
                        <ProgressChart previous={previous} record={record} wide={phone} />
                    </section>
                </div>

                <section style={sectionStyle}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
                        <h3 style={headingStyle} title={`Where the mistakes were, over the whole piece.${scrolls ? ` Click it to see that part of the ${scrolls} below.` : ''}`}>Mistakes</h3>
                        <Legend color={RED} label="wrong" />
                        {rhythm && <Legend color={ORANGE} label="missed" />}
                    </div>
                    <MistakeStrip events={result.events} span={span} view={scrolls ? view : null} onSeek={scrolls ? seekWave : undefined} />
                </section>

                {rhythm && (
                    <section style={sectionStyle}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem', flexWrap: 'wrap' }}>
                            <h3
                                style={headingStyle}
                                title="The visual metronome's wave for the whole piece: at the bottom on every beat, at the top between. Each key you played is a dot where the wave was — in a trough on the beat, on the slope before it early, after it late — coloured by how close it was to its note."
                            >
                                Timing
                            </h3>
                            <Legend color={GRADE_FILL.perfect} ring="var(--color-accent)" label="perfect" />
                            <Legend color={GRADE_FILL.good} ring="var(--color-accent)" label="good" />
                            <Legend color={GRADE_FILL.ok} ring="var(--color-accent)" label="ok" />
                            <Legend color={RED} label="wrong" />
                            <Legend color="transparent" ring={ORANGE} label="missed" />
                        </div>
                        <div ref={waveRef} onScroll={syncView} style={{ overflowX: 'auto', overflowY: 'hidden', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.03)' }}>
                            <WaveStrip result={result} span={span} height={phone ? 84 : 104} />
                            {showBreath && <BreathStrip result={result} span={span} lines={breath} height={phone ? 58 : 72} />}
                            {showVelocity && <VelocityStrip result={result} span={span} height={phone ? 58 : 72} />}
                        </div>
                        {showBreath && breathLegend}
                        {showVelocity && dynamicsLegend}
                    </section>
                )}

                {/* Practice has no wave: the breath, or the dynamics, on bars of its own. */}
                {!rhythm && (showBreath || showVelocity) && (
                    <section style={sectionStyle}>
                        {showBreath ? breathLegend : dynamicsLegend}
                        <div ref={waveRef} onScroll={syncView} style={{ overflowX: 'auto', overflowY: 'hidden', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.03)' }}>
                            {showBreath
                                ? <BreathStrip result={result} span={span} lines={breath} height={phone ? 76 : 90} numbered />
                                : <VelocityStrip result={result} span={span} height={phone ? 76 : 90} numbered />}
                        </div>
                    </section>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                    {onRhythm && (
                        <button onClick={onRhythm} title="Switch to Rhythm and play this piece again from the start: it plays on in time, and scores your timing" style={buttonStyle(false, true)}>Rhythm</button>
                    )}
                    {onLoop && missed && (
                        <button
                            onClick={() => onLoop(missed.range)}
                            title={`Go back to where the mistakes were thickest — ${missed.mistakes} of them in ${missedBars} — on a loop, widened to where no phrase is broken. It starts after the count-in; ✕ on the loop brings the whole piece back.`}
                            style={buttonStyle(false, true)}
                        >
                            ⟲ Loop {missedBars}
                        </button>
                    )}
                    {/* The hands, and the button they are for, kept together where the row wraps. The header
                        above says which hands this session was played with; these are the next one's. */}
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        {instrument === 'piano' && (
                            <HandSelector compact hint="for what is played next: ↺ Replay, and the buttons beside it. The same choice as in the play bar" />
                        )}
                        <button onClick={onReplay} title="Play this piece again from the start" style={buttonStyle(false, true)}>↺ Replay</button>
                    </span>
                    <button
                        onClick={() => onNext?.()}
                        disabled={!onNext}
                        title={nextName ? `Next: ${nextName}` : 'The last piece of this collection'}
                        style={buttonStyle(true, !!onNext)}
                    >
                        Play next ▶
                    </button>
                </div>
            </div>
        </div>
    );
};

interface Tile {
    value: string;
    name: string;
    title: string;
    color?: string;
    highlight?: boolean;
}

/** One number, its name under it, what it means on hover. */
const StatTile: React.FC<{ tile: Tile }> = ({ tile }) => (
    <div title={tile.title} style={{ ...cardStyle(!!tile.highlight), flexDirection: 'column', alignItems: 'flex-start', gap: '0.15rem', padding: '0.6rem 0.75rem', minWidth: 0 }}>
        <span style={{ fontSize: '1.3rem', fontWeight: 700, color: tile.color ?? 'white', whiteSpace: 'nowrap', lineHeight: 1.15 }}>{tile.value}</span>
        <span style={{ fontSize: '0.72rem', color: '#9a9aa8', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>{tile.name}</span>
    </div>
);

const Legend: React.FC<{ color: string; ring?: string; label: string }> = ({ color, ring, label }) => (
    <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.7rem', color: '#9a9aa8' }}>
        <span style={{ width: 8, height: 8, borderRadius: '50%', background: color, border: ring ? `1.5px solid ${ring}` : 'none', boxSizing: 'border-box' }} />
        {label}
    </span>
);

/** A line in a legend: solid for the playing's, dashed for the score's. */
const LineLegend: React.FC<{ color: string; dashed?: boolean; label: string }> = ({ color, dashed, label }) => (
    <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.7rem', color: '#9a9aa8' }}>
        <svg width="18" height="8" aria-hidden="true"><line x1="1" x2="17" y1="4" y2="4" stroke={color} strokeWidth="2" strokeLinecap="round" strokeDasharray={dashed ? '4 3' : undefined} /></svg>
        {label}
    </span>
);

/** Precision, session by session: the last few before this one, and this one. */
const ProgressChart: React.FC<{ previous: SessionRecord[]; record: SessionRecord; wide: boolean }> = ({ previous, record, wide }) => {
    const points = [...previous.slice(-(CHART_SESSIONS - 1)), record];
    const W = wide ? 420 : 760, H = wide ? 150 : 120;
    const L = 34, R = 16, T = 26, B = 18;
    const x = (i: number) => points.length === 1 ? (L + W - R) / 2 : L + (i / (points.length - 1)) * (W - L - R);
    const y = (p: number) => T + (1 - p) * (H - T - B);
    const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.precision).toFixed(1)}`).join(' ');
    const last = points.length - 1;
    return (
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Precision by session">
            {[0, 0.5, 1].map(p => (
                <g key={p}>
                    <line x1={L} x2={W - R} y1={y(p)} y2={y(p)} stroke="rgba(255,255,255,0.08)" />
                    <text x={L - 6} y={y(p) + 4} fill="#6b6b78" fontSize="11" textAnchor="end">{p * 100}%</text>
                </g>
            ))}
            {points.length > 1 && <path d={line} fill="none" stroke="var(--color-accent)" strokeOpacity={0.55} strokeWidth={2} />}
            {points.map((p, i) => (
                <circle key={i} cx={x(i)} cy={y(p.precision)} r={i === last ? 6 : 4}
                    fill={i === last ? 'var(--color-accent)' : '#1a1a1a'} stroke="var(--color-accent)" strokeWidth={2}>
                    <title>{describeSession(p, i === last)}</title>
                </circle>
            ))}
            <text x={x(last)} y={y(record.precision) - 11} fill="white" fontSize="12" fontWeight="700" textAnchor={points.length === 1 ? 'middle' : 'end'}>
                {Math.round(record.precision * 100)}%
            </text>
            {points.length === 1 && (
                <text x={(L + W - R) / 2} y={H - 4} fill="#6b6b78" fontSize="11" textAnchor="middle">your first session of this piece</text>
            )}
        </svg>
    );
};

/** How many sessions the chart shows, this one included. */
const CHART_SESSIONS = 20;

function describeSession(r: SessionRecord, now: boolean): string {
    const when = now ? 'This session' : new Date(r.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const hands = r.hands === 'left' ? ' · left hand' : r.hands === 'right' ? ' · right hand' : '';
    return `${when}: ${Math.round(r.precision * 100)}% · ♩ = ${Math.round(r.bpm)}${hands}`;
}

/** The whole piece as a strip, its bars and its mistakes; with the wave, the part it shows. */
const MistakeStrip: React.FC<{
    events: SessionEvent[];
    span: { bars: number[]; start: number; end: number };
    view: [number, number] | null;
    onSeek?: (fraction: number) => void;
}> = ({ events, span, view, onSeek }) => {
    const at = (tick: number) => Math.max(0, Math.min(1, (tick - span.start) / (span.end - span.start))) * 100;
    const dragging = useRef(false);
    const seek = (e: React.PointerEvent<HTMLDivElement>) => {
        const r = e.currentTarget.getBoundingClientRect();
        onSeek?.((e.clientX - r.left) / r.width);
    };
    return (
        <div
            onPointerDown={e => { if (!onSeek) return; dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); seek(e); }}
            onPointerMove={e => { if (dragging.current) seek(e); }}
            onPointerUp={() => { dragging.current = false; }}
            onPointerCancel={() => { dragging.current = false; }}
            style={{
                position: 'relative', height: '26px', borderRadius: '6px', background: 'rgba(0,0,0,0.35)',
                border: '1px solid rgba(255,255,255,0.1)', cursor: onSeek ? 'pointer' : 'default', touchAction: 'none', overflow: 'hidden',
            }}
        >
            {span.bars.filter(b => b > span.start && b < span.end).map(b => (
                <div key={b} style={{ position: 'absolute', top: 5, bottom: 5, left: `${at(b)}%`, width: 1, background: 'rgba(255,255,255,0.22)' }} />
            ))}
            {view && (
                <div style={{
                    position: 'absolute', top: 0, bottom: 0, left: `${view[0] * 100}%`, width: `${Math.max(0.5, (view[1] - view[0]) * 100)}%`,
                    background: 'color-mix(in srgb, var(--color-accent) 14%, transparent)', border: '1px solid var(--color-accent)', borderRadius: '4px', boxSizing: 'border-box',
                }} />
            )}
            {events.filter(e => e.kind !== 'hit' && e.tick >= span.start - 1).map((e, i) => (
                <div key={i} style={{
                    position: 'absolute', top: 0, bottom: 0, left: `${at(e.tick)}%`, width: 2, marginLeft: -1,
                    background: e.kind === 'wrong' ? RED : ORANGE, boxShadow: `0 0 3px ${e.kind === 'wrong' ? RED : ORANGE}`,
                }} />
            ))}
        </div>
    );
};

/** Pixels a beat on the wave: wide enough to read each dot against its beat. */
const PX_PER_BEAT = 44;
/** Room either side of the strips. */
const STRIP_PAD = 14;

/** Where a tick falls across the strips — the wave and the dynamics under it share it. */
function stripGeometry(span: { start: number; end: number }, beatTicks: number) {
    const pxPerTick = PX_PER_BEAT / beatTicks;
    return {
        width: Math.ceil((span.end - span.start) * pxPerTick) + STRIP_PAD * 2,
        xAt: (tick: number) => STRIP_PAD + (tick - span.start) * pxPerTick,
        inPiece: (t: number) => t >= span.start - beatTicks / 2 && t <= span.end + beatTicks / 2,
    };
}

/** The visual metronome's wave, for the whole piece, with every key played on it. Drawn once: scrolling it changes nothing here. */
const WaveStrip = memo(function WaveStrip({ result, span, height }: { result: Result; span: { bars: number[]; start: number; end: number }; height: number }) {
    const { beatTicks, events, bpmAt } = result;
    const { width, xAt, inPiece } = stripGeometry(span, beatTicks);
    const top = 22, bottom = height - 10;
    const mid = (top + bottom) / 2, amp = (bottom - top) / 2;
    // At the bottom on the beat, at the top between — as on the cursor.
    const yAt = (tick: number) => mid + amp * swingAt(beatsAt(span.bars, beatTicks, tick));
    const path = useMemo(() => {
        const step = beatTicks / 12;
        let d = '';
        for (let t = span.start; t <= span.end + 1e-6; t += step) d += `${d ? 'L' : 'M'}${xAt(t).toFixed(1)},${yAt(t).toFixed(1)}`;
        return d;
    }, [span, beatTicks, height]); // eslint-disable-line react-hooks/exhaustive-deps
    const bars = span.bars.filter(b => b >= span.start && b < span.end);
    // A key in time is coloured by how close it was (the games' windows).
    const fillOf = (e: SessionEvent) => {
        if (e.kind === 'wrong') return RED;
        const ms = hitMs(e, bpmAt);
        const g = ms === null ? 'perfect' : grade(ms / 1000, PRESS);
        return GRADE_FILL[g === 'miss' ? 'ok' : g];
    };
    return (
        <svg width={width} height={height} style={{ display: 'block' }} role="img" aria-label="Timing over the whole piece">
            <line x1={STRIP_PAD} x2={width - STRIP_PAD} y1={bottom} y2={bottom} stroke="var(--color-accent)" strokeOpacity={0.2} />
            {bars.map((b, i) => (
                <g key={b}>
                    <line x1={xAt(b)} x2={xAt(b)} y1={14} y2={bottom} stroke="rgba(255,255,255,0.12)" />
                    <text x={xAt(b) + 4} y={13} fill="#6b6b78" fontSize="10">{i + 1}</text>
                </g>
            ))}
            <path d={path} fill="none" stroke="var(--color-accent)" strokeOpacity={0.75} strokeWidth={2} />
            {events.filter(e => inPiece(e.tick)).map((e, i) => (
                e.kind === 'miss'
                    ? <circle key={i} cx={xAt(e.tick)} cy={yAt(e.tick)} r={4} fill="none" stroke={ORANGE} strokeWidth={1.8} />
                    : <circle key={i} cx={xAt(e.tick)} cy={yAt(e.tick)} r={3.6}
                        fill={fillOf(e)} stroke={e.kind === 'wrong' ? RED : 'var(--color-accent)'} strokeWidth={1.5} />
            ))}
        </svg>
    );
});

/**
 * How hard each key was struck, over the whole piece, on the bars of the wave
 * above it: a dot per key, higher for louder, and a line through them —
 * smoothed over a beat either side — that rises through a crescendo and falls
 * through a diminuendo. Where the score asks for a level — a marking under
 * the staff, a hairpin, a velocity on each note of a groove — that is drawn
 * behind: a dashed line flat from marking to marking and sloping under a
 * hairpin, a ring for a note's own level. After Practice, which has no wave,
 * it is on bars of its own, `numbered`: each answer at the note it was
 * waited for at, a chord's keys one over another.
 */
const VelocityStrip = memo(function VelocityStrip({ result, span, height, numbered }: {
    result: Result;
    span: { bars: number[]; start: number; end: number };
    height: number;
    numbered?: boolean;
}) {
    const { beatTicks, events, timemap } = result;
    const { width, xAt, inPiece } = stripGeometry(span, beatTicks);
    const top = numbered ? 24 : 8, bottom = height - 8;
    const yAt = (vel: number) => bottom - (Math.max(0, Math.min(127, vel)) / 127) * (bottom - top);
    const bars = span.bars.filter(b => b >= span.start && b < span.end);
    const marks = timemap.dynamics ?? [];
    // What the score asks (one line: where staves differ, the first's).
    const asked = askedContour(marks, timemap.hairpins ?? [], span);
    // A level on the note itself, and no markings: the groove's own dynamics.
    const perNote = marks.length === 0
        ? events.filter(e => e.kind === 'hit' && e.want !== undefined && e.offset !== undefined && inPiece(e.tick))
        : [];
    // A dot a key: a practice answer that was a chord is each of its keys.
    const played = events.filter(e => e.kind !== 'miss' && inPiece(e.tick))
        .flatMap(e => keyVelocities(e).map(vel => ({ tick: e.tick, vel, wrong: e.kind === 'wrong' })));
    // The playing's own line: a beat either side, broken where two bars pass with nothing played.
    const barTicks = span.bars.length > 2 ? span.bars[2] - span.bars[1] : 4 * beatTicks;
    // (Drawn once: the strip is memoised, and scrolling it changes nothing here.)
    const trend = velocityTrend(events.filter(e => inPiece(e.tick)), beatTicks, 2 * barTicks);
    return (
        <svg width={width} height={height} style={{ display: 'block', borderTop: numbered ? undefined : '1px solid rgba(255,255,255,0.08)' }} role="img" aria-label="How hard each key was struck, over the whole piece">
            {bars.map((b, i) => (
                <g key={b}>
                    <line x1={xAt(b)} x2={xAt(b)} y1={numbered ? 14 : 0} y2={height} stroke={numbered ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.08)'} />
                    {numbered && <text x={xAt(b) + 4} y={13} fill="#6b6b78" fontSize="10">{i + 1}</text>}
                </g>
            ))}
            <AskedLines asked={asked} xAt={xAt} yAt={yAt} labelTop={numbered ? 26 : 11} />
            {perNote.map((e, i) => (
                <circle key={`w${i}`} cx={xAt(e.tick - e.offset!)} cy={yAt(e.want!)} r={4} fill="none" stroke="#a78bfa" strokeOpacity={0.8} strokeWidth={1.4} />
            ))}
            {trend.map((line, i) => (
                <polyline key={`t${i}`} points={line.map(p => `${xAt(p.tick).toFixed(1)},${yAt(p.vel).toFixed(1)}`).join(' ')}
                    fill="none" stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" strokeOpacity={0.9} />
            ))}
            {played.map((e, i) => (
                <circle key={i} cx={xAt(e.tick)} cy={yAt(e.vel)} r={2.4}
                    fill={e.wrong ? RED : 'white'} stroke={e.wrong ? RED : 'var(--color-accent)'} strokeWidth={1} fillOpacity={0.85} />
            ))}
        </svg>
    );
});

/** What the score asks for, behind a strip: dashed, flat from marking to marking and sloping under a hairpin, each marking by its line. */
const AskedLines: React.FC<{ asked: AskedSegment[]; xAt: (tick: number) => number; yAt: (level: number) => number; labelTop?: number }> = ({ asked, xAt, yAt, labelTop = 11 }) => (
    <>
        {asked.map((sg, i) => (
            <g key={i}>
                <line x1={xAt(sg.start)} x2={xAt(sg.end)} y1={yAt(sg.from)} y2={yAt(sg.to)} stroke="#a78bfa" strokeOpacity={0.7} strokeWidth={2} strokeDasharray="5 4" />
                {sg.label && <text x={xAt(sg.start) + 3} y={Math.max(labelTop, yAt(sg.from) - 4)} fill="#a78bfa" fontSize="11" fontStyle="italic" fontWeight="700">{sg.label}</text>}
            </g>
        ))}
    </>
);

/**
 * How hard the saxophone was blown, over the whole piece: the breath its
 * controller reported, as lines (utils/breath.ts breathLines) with the air
 * under them filled — on the bars of the wave above it, or after Practice,
 * which has no wave, on bars of its own, `numbered`. What the score asks for
 * is drawn behind, as under the velocities. Drawn once: scrolling it changes
 * nothing here.
 */
const BreathStrip = memo(function BreathStrip({ result, span, lines, height, numbered }: {
    result: Result;
    span: { bars: number[]; start: number; end: number };
    lines: Array<Array<{ tick: number; level: number }>>;
    height: number;
    numbered?: boolean;
}) {
    const { beatTicks, timemap } = result;
    const { width, xAt } = stripGeometry(span, beatTicks);
    const top = numbered ? 24 : 8, bottom = height - 8;
    const yAt = (level: number) => bottom - (Math.max(0, Math.min(127, level)) / 127) * (bottom - top);
    const bars = span.bars.filter(b => b >= span.start && b < span.end);
    const asked = askedContour(timemap.dynamics ?? [], timemap.hairpins ?? [], span);
    const points = (line: Array<{ tick: number; level: number }>) => line.map(p => `${xAt(p.tick).toFixed(1)},${yAt(p.level).toFixed(1)}`).join(' ');
    return (
        <svg width={width} height={height} style={{ display: 'block', borderTop: numbered ? undefined : '1px solid rgba(255,255,255,0.08)' }} role="img" aria-label="How hard you were blowing, over the whole piece">
            <line x1={STRIP_PAD} x2={width - STRIP_PAD} y1={bottom} y2={bottom} stroke="var(--color-accent)" strokeOpacity={0.2} />
            {bars.map((b, i) => (
                <g key={b}>
                    <line x1={xAt(b)} x2={xAt(b)} y1={numbered ? 14 : 0} y2={numbered ? bottom : height} stroke={numbered ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.08)'} />
                    {numbered && <text x={xAt(b) + 4} y={13} fill="#6b6b78" fontSize="10">{i + 1}</text>}
                </g>
            ))}
            <AskedLines asked={asked} xAt={xAt} yAt={yAt} labelTop={numbered ? 26 : 11} />
            {lines.map((line, i) => (
                <g key={i}>
                    <polygon points={`${xAt(line[0].tick).toFixed(1)},${bottom} ${points(line)} ${xAt(line[line.length - 1].tick).toFixed(1)},${bottom}`} fill="var(--color-accent)" fillOpacity={0.16} />
                    <polyline points={points(line)} fill="none" stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" strokeOpacity={0.9} />
                </g>
            ))}
        </svg>
    );
});

function decodeName(url: string): string {
    const raw = url.split('/').pop() ?? url;
    let name = raw;
    try { name = decodeURIComponent(raw); } catch { /* keep raw */ }
    return name.replace(/\.mei$/i, '').replace(/_/g, ' ');
}

const sectionStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: '0.45rem', minWidth: 0 };

const headingStyle: React.CSSProperties = {
    margin: 0, fontSize: '0.72rem', letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--color-accent)', cursor: 'help',
};

const buttonStyle = (primary: boolean, enabled: boolean): React.CSSProperties => ({
    padding: '0.55rem 1.1rem', borderRadius: '10px', fontSize: '0.9rem', fontWeight: 600,
    background: primary ? 'var(--color-accent)' : 'transparent', color: 'white',
    border: `1px solid ${primary ? 'var(--color-accent)' : 'rgba(255,255,255,0.25)'}`,
    cursor: enabled ? 'pointer' : 'default', opacity: enabled ? 1 : 0.45,
});
