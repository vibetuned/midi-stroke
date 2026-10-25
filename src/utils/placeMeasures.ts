import type { TimemapData } from './timemap';

/** A measure on the page, and when it sounds. */
export interface PlacedMeasure {
    id: string;
    x: number;
    width: number;
    startTick: number;
    endTick: number;
}

/** A repeat's second time through: Verovio's copies of a measure are its id plus "-rend2" (or 3…). */
const COPY = /-rend\d+$/;

/**
 * The measures on the page, placed in time, for the scrolling score views.
 *
 * `played` is the music's order: the timemap's measures, sorted by tick, a
 * repeat's second time (Verovio's "-rend2" copies) placed on the page's
 * measures it repeats. It is for following the playhead, so at a repeat the
 * page jumps back, as a player's eye does. `written` is the page's order,
 * each measure at its first time through, for finding the time at a place
 * on the page (dragging the score).
 *
 * Each drawn measure used to run to the next drawn one's start tick. So the
 * bar before a repeat sign lasted the whole repeated section, and the page
 * crawled across that one bar while the repeat played.
 */
export function placeMeasures(
    drawn: Array<{ id: string; x: number; width: number }>,
    timemap: Pick<TimemapData, 'measureTicks' | 'totalTicks'>,
): { played: PlacedMeasure[]; written: PlacedMeasure[] } {
    const onPage = new Map(drawn.map(d => [d.id, d]));
    const entries = [...timemap.measureTicks.entries()].sort((a, b) => a[1] - b[1]);
    const played: PlacedMeasure[] = [];
    entries.forEach(([id, tick], i) => {
        const d = onPage.get(id.replace(COPY, ''));
        if (!d) return;
        const endTick = i + 1 < entries.length ? entries[i + 1][1] : timemap.totalTicks;
        played.push({ id: d.id, x: d.x, width: d.width, startTick: tick, endTick });
    });
    // Each drawn measure at its first time through. One the timemap lacks
    // takes the time before it and no length, as it did before.
    const first = new Map<string, PlacedMeasure>();
    for (const m of played) if (!first.has(m.id)) first.set(m.id, m);
    let running = 0;
    const written = drawn.map(d => {
        const m = first.get(d.id);
        if (m) {
            running = m.endTick;
            return m;
        }
        return { id: d.id, x: d.x, width: d.width, startTick: running, endTick: running };
    });
    return { played: played.length > 0 ? played : written, written };
}

function findMeasureAtTick(mData: PlacedMeasure[], tick: number): number {
    let lo = 0, hi = mData.length - 1;
    while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (mData[mid].startTick <= tick) lo = mid;
        else hi = mid - 1;
    }
    return lo;
}

function findMeasureAtX(mData: PlacedMeasure[], x: number): number {
    let lo = 0, hi = mData.length - 1;
    while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (mData[mid].x <= x) lo = mid;
        else hi = mid - 1;
    }
    return lo;
}

/** Map a transport tick to its SVG global X position on the score page,
 *  parking at the first real measure's start during the count-in measure. */
export function tickToGlobalX(mData: PlacedMeasure[], scoreTick: number): number {
    if (mData.length === 0) return 0;
    const musicStartTick = mData.length > 1 ? mData[1].startTick : 0;
    if (scoreTick <= musicStartTick) {
        return mData.length > 1 ? mData[1].x : mData[0].x;
    }
    const lastM = mData[mData.length - 1];
    if (scoreTick >= lastM.endTick) {
        return lastM.x + lastM.width;
    }
    const m = mData[findMeasureAtTick(mData, scoreTick)];
    const span = m.endTick - m.startTick;
    if (span <= 0) return m.x;
    return m.x + ((scoreTick - m.startTick) / span) * m.width;
}

/** Inverse of `tickToGlobalX`: map an SVG global X position on the page back
 *  to its transport tick (for dragging/seeking the score). */
export function globalXToTick(writtenData: PlacedMeasure[], targetGlobalX: number): number {
    if (writtenData.length === 0) return 0;
    const firstM = writtenData[0];
    if (targetGlobalX <= firstM.x) return firstM.startTick;
    const lastM = writtenData[writtenData.length - 1];
    if (targetGlobalX >= lastM.x + lastM.width) return lastM.endTick;

    const m = writtenData[findMeasureAtX(writtenData, targetGlobalX)];
    if (m.width <= 0) return m.startTick;
    const progress = (targetGlobalX - m.x) / m.width;
    return m.startTick + progress * (m.endTick - m.startTick);
}
