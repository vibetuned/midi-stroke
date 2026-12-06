import type { TimemapData } from './timemap';

/** A measure on the page, and when it sounds. */
export interface PlacedMeasure {
    id: string;
    /** Its bar line on the page, and how far to the next. */
    x: number;
    width: number;
    startTick: number;
    endTick: number;
    /** Where the playhead is on the page at `startTick` and at `endTick`: the
     *  bar lines, or where the notes put them (`noteStarts`). Between the
     *  two the page moves at one speed. */
    from: number;
    to: number;
}

/** The measures as played and as written: what `placeMeasures` gives. */
export interface Placed {
    played: PlacedMeasure[];
    written: PlacedMeasure[];
}

/**
 * What the page is placed by under the cursor (a ⚙ setting):
 *
 * - `bars`: from each bar line to the next. On a bar's first beat the cursor
 *   is at the line, short of the first note by the line's clearance (most of
 *   a notehead), and it catches up through the bar.
 * - `notes`: each bar starts halfway between its bar line and its first note
 *   (`noteStarts`), so the same distance is shared out — half short of a
 *   bar's first note, half past its last.
 */
export type ScrollAnchor = 'bars' | 'notes';
export const SCROLL_ANCHORS: readonly ScrollAnchor[] = ['bars', 'notes'];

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
 *
 * `starts` says where the playhead is at a measure's first tick, by measure
 * id (`noteStarts`); a measure it does not name starts at its bar line, and
 * each ends where the next one on the page starts. Without it, the bar lines.
 */
export function placeMeasures(
    drawn: Array<{ id: string; x: number; width: number }>,
    timemap: Pick<TimemapData, 'measureTicks' | 'totalTicks'>,
    starts?: ReadonlyMap<string, number>,
): Placed {
    const onPage = new Map(drawn.map((d, i) => {
        const from = starts?.get(d.id) ?? d.x;
        const next = drawn[i + 1];
        return [d.id, { ...d, from, to: next ? starts?.get(next.id) ?? next.x : d.x + d.width }];
    }));
    const entries = [...timemap.measureTicks.entries()].sort((a, b) => a[1] - b[1]);
    const played: PlacedMeasure[] = [];
    entries.forEach(([id, tick], i) => {
        const d = onPage.get(id.replace(COPY, ''));
        if (!d) return;
        const endTick = i + 1 < entries.length ? entries[i + 1][1] : timemap.totalTicks;
        played.push({ ...d, startTick: tick, endTick });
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
        return { ...onPage.get(d.id)!, startTick: running, endTick: running };
    });
    return { played: played.length > 0 ? played : written, written };
}

const median = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/**
 * Where the playhead should be at each measure's first tick for the cursor to
 * keep to the notes (`ScrollAnchor` 'notes'), by measure id: **halfway
 * between its bar line and its first notehead**.
 *
 * Evenly spaced, the noteheads of a bar lie on a line in time, and that line
 * does not run from bar line to bar line: it starts at the first notehead, a
 * bar line's clearance in, and ends about at the next bar line. A page moved
 * from line to line is therefore that clearance short of every bar's first
 * note. Started halfway, the clearance is shared out — half short of a bar's
 * first note, half past its last — at one speed per bar still.
 *
 * - *Its first notehead* is the one on its first tick: of several struck
 *   together, the middle one, so a head set aside in a cluster does not
 *   stand for the chord.
 * - A bar that opens on a rest, or on a note held over, starts as far past
 *   its bar line as is usual in this score — never past its first note, or
 *   its middle when it has none.
 * - So a start is never before its bar line nor after its first notehead, and
 *   the starts only go forwards.
 *
 * The bar line is gone by, not where the notes of the bar before would leave
 * off if their line were carried on: with long and short notes in one bar the
 * heads are on no line, and one drawn through them ends anywhere.
 *
 * `written` is the page's measures in order (`placeMeasures`), `headLeft` the
 * left edge of each note's head on the page (utils/scoreRaster.ts
 * measureNoteheadLefts). The first measure — the count-in — is left where it
 * is. A score whose noteheads were not found comes out as its bar lines.
 */
export function noteStarts(
    written: readonly PlacedMeasure[],
    onsets: ReadonlyArray<{ tick: number; notes: ReadonlyArray<{ id?: string }> }>,
    headLeft: ReadonlyMap<string, number>,
): Map<string, number> {
    const firstAtOrAfter = (tick: number) => {
        let lo = 0, hi = onsets.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (onsets[mid].tick < tick) lo = mid + 1; else hi = mid;
        }
        return lo;
    };
    // Each measure's first moment: where its notehead is, and whether it falls on the measure's first tick.
    const first = written.map((m, k) => {
        const o = onsets[firstAtOrAfter(m.startTick)];
        if (k === 0 || !o || o.tick >= m.endTick) return null;
        // A head drawn outside its own measure is nothing to go by.
        const lefts = o.notes.flatMap(n => {
            const left = n.id === undefined ? undefined : headLeft.get(n.id);
            return left !== undefined && left >= m.x && left < m.x + m.width ? [left] : [];
        });
        return lefts.length ? { x: median(lefts), opens: o.tick === m.startTick } : null;
    });
    const half = written.map((m, k) => (first[k]?.opens ? (first[k]!.x - m.x) / 2 : null));
    const known = half.filter((h): h is number => h !== null);
    const usual = known.length ? median(known) : 0;
    const starts = new Map<string, number>();
    written.forEach((m, k) => {
        if (k === 0) return;
        starts.set(m.id, m.x + (half[k] ?? Math.min(usual, first[k] ? first[k]!.x - m.x : m.width / 2)));
    });
    return starts;
}

/** A score placed both ways, for the setting to choose between without measuring again. */
export function placeScore(
    drawn: Array<{ id: string; x: number; width: number }>,
    timemap: Pick<TimemapData, 'measureTicks' | 'totalTicks' | 'onsets'>,
    headLeft: ReadonlyMap<string, number>,
): Record<ScrollAnchor, Placed> {
    const bars = placeMeasures(drawn, timemap);
    return { bars, notes: placeMeasures(drawn, timemap, noteStarts(bars.written, timemap.onsets, headLeft)) };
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
        if (mData[mid].from <= x) lo = mid;
        else hi = mid - 1;
    }
    return lo;
}

/** Map a transport tick to its SVG global X position on the score page,
 *  parking at the first real measure's start during the count-in measure.
 *  Each measure is crossed at one speed, from its `from` to its `to`. */
export function tickToGlobalX(mData: PlacedMeasure[], scoreTick: number): number {
    if (mData.length === 0) return 0;
    const musicStartTick = mData.length > 1 ? mData[1].startTick : 0;
    if (scoreTick <= musicStartTick) {
        return mData.length > 1 ? mData[1].from : mData[0].from;
    }
    const lastM = mData[mData.length - 1];
    if (scoreTick >= lastM.endTick) {
        return lastM.to;
    }
    const m = mData[findMeasureAtTick(mData, scoreTick)];
    const span = m.endTick - m.startTick;
    if (span <= 0) return m.from;
    return m.from + ((scoreTick - m.startTick) / span) * (m.to - m.from);
}

/** Inverse of `tickToGlobalX`: map an SVG global X position on the page back
 *  to its transport tick (for dragging/seeking the score). */
export function globalXToTick(writtenData: PlacedMeasure[], targetGlobalX: number): number {
    if (writtenData.length === 0) return 0;
    const firstM = writtenData[0];
    if (targetGlobalX <= firstM.from) return firstM.startTick;
    const lastM = writtenData[writtenData.length - 1];
    if (targetGlobalX >= lastM.to) return lastM.endTick;

    const m = writtenData[findMeasureAtX(writtenData, targetGlobalX)];
    const width = m.to - m.from;
    if (width <= 0) return m.startTick;
    const progress = (targetGlobalX - m.from) / width;
    return m.startTick + progress * (m.endTick - m.startTick);
}
