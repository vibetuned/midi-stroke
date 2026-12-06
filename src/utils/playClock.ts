import * as Tone from 'tone';
import { heardAt, heardNow } from '../games/clock';
import { getLatency } from '../games/latency';

/**
 * Where the music is, for the instruments (piano, saxophone, drums): the
 * transport's position on the clocks that matter to a player, which are not
 * the one the transport schedules on.
 *
 *   scheduled  transport.ticks — a look-ahead (0.1 s) in front of the sound.
 *              What the app polls; fit to wake things up, not to time them.
 *   heard      the tick sounding at the speakers now: the audio clock's
 *              present, less the output's delay where the browser tells it
 *              (games/clock.ts). What the cursor and its metronome show.
 *   played     the tick a player was at when they struck a key: the tick
 *              heard at that moment, less the device's delay as it was
 *              measured by tapping along to clicks (games/latency.ts) — the
 *              key's own travel, a Bluetooth speaker the browser knows
 *              nothing of. What the judge times keys against
 *              (utils/rhythmJudge.ts), so the games and the instruments keep
 *              one time.
 */

/** The transport's tick at a moment of the audio clock (seconds). */
function ticksAt(audioSeconds: number): number {
    const transport = Tone.getTransport();
    try {
        return transport.getTicksAtTime(Math.max(0, audioSeconds));
    } catch {
        return transport.ticks;
    }
}

/** The tick heard now. */
export function heardTicks(): number {
    return ticksAt(heardNow());
}

/** How fast the transport is moving now, in ticks a second: turns a stretch of time into ticks. */
export function heardTicksPerSecond(): number {
    const transport = Tone.getTransport();
    return (transport.bpm.value * transport.PPQ) / 60;
}

/**
 * The tick a player was at when an event stamped `perfMs` (performance.now())
 * happened — now, when none is given: what was heard then, less the measured
 * delay of a MIDI key on this device.
 */
export function playedTicks(perfMs?: number): number {
    const heard = perfMs === undefined ? heardNow() : heardAt(perfMs);
    return ticksAt(heard - getLatency('midi'));
}

/** The measured delay, in ticks at the tempo now: how far `playedTicks` runs behind `heardTicks`. */
export function latencyTicks(): number {
    return getLatency('midi') * heardTicksPerSecond();
}
