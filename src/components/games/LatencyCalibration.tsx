import React, { useEffect, useRef, useState } from 'react';
import * as Tone from 'tone';
import { useMidiNotes } from '../../hooks/useMidi';
import { heardAt, heardNow, scheduleNow } from '../../games/clock';
import { getLatency, measureLatency, setLatency } from '../../games/latency';

/**
 * Measuring the device's delay: tap along to eight clicks (space, a touch, or
 * any MIDI key) after a bar to settle in. The median gap between click and
 * tap is the delay the games and the instruments take off before judging
 * (games/latency.ts).
 *
 * Opened from an instrument's ⚙ settings, with `instrument` — what is tapped
 * there, "key", "pad" or "note" — only the instrument's own keys are counted:
 * what is measured is the delay of what is played. A measure taken on MIDI
 * keys alone is kept as the MIDI delay; any other, as the general one.
 */

const BPM = 100;
const LEAD = 4;
const COUNTED = 8;

export const LatencyCalibration: React.FC<{ onClose: () => void; instrument?: string }> = ({ onClose, instrument }) => {
    const [phase, setPhase] = useState<'idle' | 'running' | 'done' | 'failed'>('idle');
    const [result, setResult] = useState<number | null>(null);
    const [beatShown, setBeatShown] = useState(-1);
    // Why a measure failed: too few taps, or taps too uneven.
    const [tooFew, setTooFew] = useState(false);
    const run = useRef<{ clicks: number[]; taps: number[]; midi: boolean; synth: Tone.Synth; timer: number } | null>(null);
    const input = instrument ? 'midi' : 'any';

    const finish = () => {
        const r = run.current;
        if (!r) return;
        window.clearInterval(r.timer);
        const m = measureLatency(r.clicks, r.taps);
        if (m) { setResult(m.latency); setPhase('done'); } else { setTooFew(r.taps.length < 4); setPhase('failed'); }
    };

    const begin = async () => {
        await Tone.start();
        run.current?.synth.dispose();
        const synth = new Tone.Synth({ oscillator: { type: 'square' }, envelope: { attack: 0.001, decay: 0.04, sustain: 0, release: 0.01 }, volume: -12 }).toDestination();
        const beat = 60 / BPM;
        const t0 = scheduleNow() + 0.4;
        const clicks: number[] = [];
        for (let k = 0; k < LEAD + COUNTED; k++) {
            synth.triggerAttackRelease(k % 4 === 0 ? 'C7' : 'G6', 0.02, t0 + k * beat);
            if (k >= LEAD) clicks.push(t0 + k * beat);
        }
        const timer = window.setInterval(() => {
            const k = Math.floor((heardNow() - t0) / beat);
            setBeatShown(k);
            if (heardNow() > clicks[clicks.length - 1] + beat) finish();
        }, 30);
        run.current = { clicks, taps: [], midi: true, synth, timer };
        setResult(null);
        setPhase('running');
    };

    const tap = (heard: number, midi: boolean) => {
        if (phase !== 'running' || !run.current) return;
        // For an instrument, only its own keys: the space bar and the screen have another delay.
        if (instrument && !midi) return;
        const first = run.current.clicks[0];
        if (heard > first - 0.3) {
            run.current.taps.push(heard);
            if (!midi) run.current.midi = false;
        }
    };

    /**
     * Keep a measure. From an instrument: its MIDI delay. From the games:
     * theirs, whatever was tapped — and the MIDI delay too when every tap was
     * a MIDI key, since that is what it measured.
     */
    const keep = (seconds: number) => {
        if (instrument) { setLatency(seconds, 'midi'); return; }
        setLatency(seconds);
        if (run.current?.midi) setLatency(seconds, 'midi');
    };

    useEffect(() => {
        const down = (e: KeyboardEvent) => {
            if (e.key === 'Escape') { onClose(); return; }
            if (e.key !== ' ' || e.repeat) return;
            e.preventDefault();
            if (phase === 'running') tap(heardAt(e.timeStamp), false);
            else void begin();
        };
        window.addEventListener('keydown', down);
        return () => window.removeEventListener('keydown', down);
    });
    useMidiNotes({ onNoteOn: hit => tap(heardAt(hit.timestamp), true) });
    useEffect(() => () => {
        if (run.current) { window.clearInterval(run.current.timer); run.current.synth.dispose(); }
    }, []);

    const current = getLatency(input);
    return (
        <div style={backdropStyle} onClick={onClose}>
            <div role="dialog" aria-label="Timing calibration" style={panelStyle} onClick={e => e.stopPropagation()}>
                <h2 style={{ margin: 0, fontSize: '1.2rem' }}>⏱ Timing calibration</h2>
                <p style={leadStyle}>
                    Every device takes a moment to play a sound and to notice a key.{' '}
                    {instrument
                        ? `Play a ${instrument} on each click, and that moment is taken off before your timing is judged: a note on the beat counts as on the beat. Wireless speakers and headphones add the most — measure again when you change them.`
                        : 'Tap along to the clicks and the games will take that moment off, so a hit on the beat counts as on the beat.'}
                </p>
                <div
                    onPointerDown={e => { if (phase === 'running') tap(heardAt(e.timeStamp), false); }}
                    style={padStyle(phase === 'running')}
                >
                    {phase === 'running' ? (
                        <>
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                                {Array.from({ length: LEAD + COUNTED }, (_, k) => (
                                    <span key={k} style={{
                                        width: 14, height: 14, borderRadius: '50%',
                                        background: k <= beatShown ? (k < LEAD ? '#666' : 'var(--color-accent)') : 'transparent',
                                        border: `1.5px solid ${k < LEAD ? '#666' : 'var(--color-accent)'}`,
                                    }} />
                                ))}
                            </div>
                            <span>{beatShown < LEAD ? 'Listen…' : instrument ? `Play a ${instrument} on every click` : 'Tap on every click'}</span>
                        </>
                    ) : phase === 'done' && result !== null ? (
                        <span>Your device's delay: <b>{Math.round(result * 1000)} ms</b></span>
                    ) : phase === 'failed' ? (
                        <span style={{ color: '#f5a3ae' }}>
                            {instrument && tooFew
                                ? `Too few ${instrument}s were played to measure. Play one on every click.`
                                : 'The taps were too uneven to measure. Try once more.'}
                        </span>
                    ) : (
                        instrument
                            ? <span>Press <b>Start</b> (or space), then play any {instrument} of your instrument on each click.</span>
                            : <span>Press <b>space</b> to start, then tap space, the screen, or any MIDI key on each click.</span>
                    )}
                </div>
                <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end', alignItems: 'center' }}>
                    <span style={{ flex: 1, fontSize: '0.75rem', color: '#77778a' }}>
                        Now: {Math.round(current * 1000)} ms
                    </span>
                    {phase !== 'running' && <button onClick={() => void begin()} style={ghostStyle}>{phase === 'idle' ? 'Start' : 'Again'}</button>}
                    {phase === 'done' && result !== null && (
                        <button onClick={() => { keep(result); onClose(); }} style={primaryStyle}>Use {Math.round(result * 1000)} ms</button>
                    )}
                    {phase !== 'done' && <button onClick={onClose} style={ghostStyle}>Close</button>}
                </div>
            </div>
        </div>
    );
};

const backdropStyle: React.CSSProperties = {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', zIndex: 220,
    display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem',
};
const panelStyle: React.CSSProperties = {
    background: '#1a1a1a', border: '1px solid #333', borderRadius: '12px', padding: '1.5rem',
    width: '100%', maxWidth: '520px', color: 'white', display: 'flex', flexDirection: 'column', gap: '1rem',
};
const leadStyle: React.CSSProperties = { margin: 0, fontSize: '0.85rem', color: '#9a9aa8', lineHeight: 1.45 };
const padStyle = (active: boolean): React.CSSProperties => ({
    minHeight: 120, borderRadius: '12px', display: 'flex', flexDirection: 'column', gap: '0.8rem',
    alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '1rem',
    background: active ? 'color-mix(in srgb, var(--color-accent) 12%, transparent)' : 'rgba(255,255,255,0.04)',
    border: `1px solid ${active ? 'var(--color-accent)' : 'rgba(255,255,255,0.1)'}`, touchAction: 'none', userSelect: 'none',
});
const primaryStyle: React.CSSProperties = {
    padding: '0.5rem 1.1rem', borderRadius: '9px', border: 'none', fontWeight: 600,
    background: 'var(--color-accent)', color: '#06222a', cursor: 'pointer',
};
const ghostStyle: React.CSSProperties = {
    padding: '0.45rem 0.9rem', borderRadius: '9px', cursor: 'pointer',
    background: 'transparent', color: 'white', border: '1px solid rgba(255,255,255,0.2)',
};
