import React, { useMemo, useState } from 'react';
import { useGame } from '../context/game';
import { barBoundaries, barSpanLabel, dragRangeEnd } from '../utils/loopRange';
import { RAMP_STEP_BPM, stepIndexOf } from '../utils/steps';
import { useMobileLayout } from '../hooks/useMobileLayout';

/**
 * Two handles on the minimap that choose a stretch of the piece, snapping to
 * bar lines: looped in rhythm and practice, the melody to learn by ear. At
 * rest they sit at the ends of the piece, small and quiet; drag either one in
 * and the rest of the minimap darkens. Double-click a handle, or drag both
 * back out, for the whole piece again.
 *
 * Rendered inside a viewer's minimap strip, which it measures to turn a
 * pointer position into a tick. It stops its pointer events from reaching the
 * strip, so grabbing a handle never seeks.
 */
export const LoopRangeSelector: React.FC = () => {
    const { timemap, loopRange, setLoopRange, gameMode } = useGame();
    const boundaries = useMemo(() => (timemap ? barBoundaries(timemap) : []), [timemap]);
    const [dragging, setDragging] = useState<'start' | 'end' | null>(null);
    const total = timemap?.totalTicks ?? 0;
    if (!timemap || boundaries.length < 2 || total <= 0) return null;

    const start = loopRange?.start ?? boundaries[0];
    const end = loopRange?.end ?? boundaries[boundaries.length - 1];
    const pct = (t: number) => Math.max(0, Math.min(100, (t / total) * 100));
    const byEar = gameMode === 'ear';
    const what = byEar ? 'learn by ear' : 'loop';

    const tickAt = (el: HTMLElement, clientX: number) => {
        const strip = el.parentElement!.getBoundingClientRect();
        return Math.max(0, Math.min(1, (clientX - strip.left) / strip.width)) * total;
    };

    const handle = (which: 'start' | 'end') => {
        const at = which === 'start' ? start : end;
        const active = !!loopRange || dragging === which;
        return (
            <div
                key={which}
                role="slider"
                aria-label={which === 'start' ? `First bar to ${what}` : `Last bar to ${what}`}
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={at}
                title={loopRange
                    ? `${barSpanLabel(boundaries, loopRange)} — drag to change, double-click for the whole piece`
                    : `Drag to choose the bars to ${what}`}
                onPointerDown={e => {
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setDragging(which);
                }}
                onPointerMove={e => {
                    if (dragging !== which) return;
                    e.stopPropagation();
                    setLoopRange(dragRangeEnd(boundaries, loopRange, which, tickAt(e.currentTarget, e.clientX)));
                }}
                onPointerUp={e => {
                    e.stopPropagation();
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
                    setDragging(null);
                }}
                onPointerCancel={() => setDragging(null)}
                onDoubleClick={e => { e.stopPropagation(); setLoopRange(null); }}
                style={{
                    position: 'absolute',
                    top: 0,
                    left: `${pct(at)}%`,
                    // Hangs below the strip once in use, so it is easy to grab.
                    height: active ? '22px' : '14px',
                    width: active ? '10px' : '7px',
                    // Each sits inside the range, its edge on the bar line, so
                    // the one at the very end of the piece stays on screen.
                    marginLeft: which === 'start' ? 0 : active ? '-10px' : '-7px',
                    borderRadius: which === 'start' ? '0 0 4px 0' : '0 0 0 4px',
                    background: active ? 'var(--color-accent)' : 'rgba(255, 255, 255, 0.45)',
                    boxShadow: active ? '0 1px 4px rgba(0,0,0,0.5)' : 'none',
                    cursor: 'ew-resize',
                    touchAction: 'none',
                    zIndex: 2,
                }}
            />
        );
    };

    return (
        <>
            {loopRange && (
                <>
                    <div style={{ ...shade, left: 0, width: `${pct(start)}%` }} />
                    <div style={{ ...shade, left: `${pct(end)}%`, right: 0 }} />
                    <div style={{
                        position: 'absolute', top: 0, bottom: 0,
                        left: `${pct(start)}%`, width: `${pct(end) - pct(start)}%`,
                        background: 'color-mix(in srgb, var(--color-accent) 22%, transparent)',
                        borderBottom: '2px solid var(--color-accent)',
                        boxSizing: 'border-box', pointerEvents: 'none',
                    }} />
                </>
            )}
            {handle('start')}
            {handle('end')}
        </>
    );
};

const shade: React.CSSProperties = {
    position: 'absolute', top: 0, bottom: 0, background: 'rgba(0, 0, 0, 0.5)', pointerEvents: 'none',
};

/**
 * What is looping, and how the practice reacts to it — for the transport:
 *
 *   ⟲ bars 5–8 ✕            the bars chosen on the minimap (by ear, being learned), and a way out
 *   ▤ Steps                  learn the piece step by step (utils/steps.ts): starts at the first
 *   ▤ Step 2/6 · bars 5–8    …the step looping, ◀ ▶ to move by hand, ✕ for the whole piece
 *   ↗                        the tempo ramp: faster after a clean time through, slower after a rough one
 */
export const LoopChip: React.FC = () => {
    const { timemap, loopRange, setLoopRange, gameMode, steps, stepping, setStepping, stepsRestart, playLoop, tempoRamp, setTempoRamp, rampGoal, tempo, tempoLock } = useGame();
    const boundaries = useMemo(() => (timemap ? barBoundaries(timemap) : []), [timemap]);
    // A phone's bar has no room to spare: the bars as numbers, the words in the title.
    const phone = useMobileLayout();
    const bars = (range: { start: number; end: number }) => {
        const label = barSpanLabel(boundaries, range);
        return phone ? label.replace(/^bars? /, '') : label;
    };
    const byEar = gameMode === 'ear';
    const step = stepping ? stepIndexOf(steps, loopRange) : -1;
    const canStep = steps.length > 1 && !byEar;
    const goTo = (i: number) => { setStepping(true); setLoopRange(steps[i]); };
    const leave = () => { setStepping(false); setLoopRange(null); };

    const ramp = playLoop && gameMode === 'standard' && step < 0 && tempoLock === null && (
        <button
            onClick={() => setTempoRamp(!tempoRamp)}
            role="switch"
            aria-checked={tempoRamp}
            aria-label="Tempo ramp"
            title={`Tempo ramp: slow the passage down, and each time through played cleanly — every note, no wrong key — brings the tempo up ${RAMP_STEP_BPM}, back to ♩ = ${rampGoal}, the fastest this piece has been set to; a rough time through brings it down ${RAMP_STEP_BPM}. ${tempo >= rampGoal ? 'It is there now: lower the tempo (↓) to climb back. ' : ''}${tempoRamp ? 'On.' : 'Off.'}`}
            style={{ ...chipStyle(tempoRamp), padding: '0.3rem 0.6rem', cursor: 'pointer', fontWeight: 700 }}
        >
            ↗
        </button>
    );

    if (step >= 0) {
        return (
            <span
                title={`Step ${step + 1} of ${steps.length}, ${barSpanLabel(boundaries, steps[step])}. The piece is learned in steps, each cut where no phrase is broken. This one loops: play it cleanly — every note, no wrong key — and the next begins.${stepsRestart ? ' A mistake starts it again from its first bar (⚙ settings).' : ''}`}
                style={chipStyle(true)}
            >
                <button onClick={() => goTo(step - 1)} disabled={step === 0} title="The step before" aria-label="The step before" style={arrowStyle(step > 0)}>◀</button>
                {phone ? `▤ ${step + 1}/${steps.length}` : `▤ Step ${step + 1}/${steps.length} · ${bars(steps[step])}`}
                <button onClick={() => (step + 1 < steps.length ? goTo(step + 1) : leave())} title={step + 1 < steps.length ? 'The next step' : 'The whole piece'} aria-label="The next step" style={arrowStyle(true)}>▶</button>
                <button onClick={leave} title="Stop learning in steps: the whole piece" aria-label="Stop learning in steps" style={arrowStyle(true)}>✕</button>
            </span>
        );
    }
    if (!loopRange || boundaries.length < 2) {
        return (
            <>
                {canStep && (
                    <button
                        onClick={() => goTo(0)}
                        title={`Learn this piece step by step: ${steps.length} steps of a few bars each, cut where no slur and no held note is broken. Each loops until you play it cleanly, then the next begins.`}
                        style={{ ...chipStyle(false), cursor: 'pointer' }}
                    >
                        ▤ Steps
                    </button>
                )}
                {ramp}
            </>
        );
    }
    return (
        <>
            <span
                title={byEar
                    ? `Learning ${barSpanLabel(boundaries, loopRange)} by ear — drag the handles on the minimap to change them`
                    : `Looping ${barSpanLabel(boundaries, loopRange)} — drag the handles on the minimap to change them`}
                style={chipStyle(true)}
            >
                ⟲ {bars(loopRange)}
                <button
                    onClick={() => setLoopRange(null)}
                    title={byEar ? 'Learn the whole piece' : 'Stop looping: the whole piece'}
                    aria-label={byEar ? 'Learn the whole piece' : 'Stop looping'}
                    style={arrowStyle(true)}
                >
                    ✕
                </button>
            </span>
            {ramp}
        </>
    );
};

const chipStyle = (on: boolean): React.CSSProperties => ({
    display: 'inline-flex', alignItems: 'center', gap: '0.35rem',
    padding: on ? '0.3rem 0.4rem 0.3rem 0.75rem' : '0.3rem 0.75rem', borderRadius: '14px', fontSize: '0.8rem',
    border: '1px solid var(--color-accent)', color: 'var(--color-text-primary, white)',
    background: on ? 'color-mix(in srgb, var(--color-accent) 18%, transparent)' : 'transparent', whiteSpace: 'nowrap',
});

const arrowStyle = (enabled: boolean): React.CSSProperties => ({
    background: 'none', border: 'none', color: 'inherit', cursor: enabled ? 'pointer' : 'default',
    fontSize: '0.85rem', padding: '0 0.25rem', opacity: enabled ? 0.8 : 0.3,
});
