/**
 * Checks for where the page stands under the cursor (src/utils/placeMeasures.ts):
 * placed by the bar lines, as it was, or by the notes — the ⚙ setting
 * "Cursor follows".
 *
 *   1. By the bar lines nothing has changed: every measure from its line to
 *      the next, the page parked at the first bar through the count-in.
 *   2. By the notes: each bar starts halfway between its bar line and its
 *      first notehead, so the cursor is nearer the notes of an evenly
 *      spaced bar; the bar lines themselves stay where they are.
 *   3. Bars with no note on their first tick, a first note of several heads,
 *      a key signature before it, noteheads that were not found.
 *   4. Every start at or after its bar line and at or before its first
 *      notehead, whatever the engraving: made-up scores by the hundred.
 *   5. Tick to place and back, both ways; no hop from one bar into the next;
 *      a repeat's second time on the bars it repeats.
 *   6. A real score's own notes (Czerny op. 824/1) are found by their ids.
 *
 * The geometry is made up: real engraving needs a browser to lay it out.
 *
 *   node scripts/check-scroll.mjs        (npm run check:scroll)
 */
import createVerovioModule from 'verovio/wasm';
import { VerovioToolkit } from 'verovio/esm';
import { DOMParser } from '@xmldom/xmldom';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = mkdtempSync(join(tmpdir(), 'scroll-'));
writeFileSync(join(outDir, 'entry.ts'), `
export * as P from ${JSON.stringify(join(ROOT, 'src/utils/placeMeasures.ts'))};
export { extractTimemap, TONE_PPQ } from ${JSON.stringify(join(ROOT, 'src/utils/timemap.ts'))};
export { completeTies, ensureCountInMeasure, ensureNoteIds, removeInstrumentNames } from ${JSON.stringify(join(ROOT, 'src/utils/mei.ts'))};
export { expandRepeats } from ${JSON.stringify(join(ROOT, 'src/utils/expandRepeats.ts'))};
`);
await build({ entryPoints: [join(outDir, 'entry.ts')], bundle: true, format: 'esm', outfile: join(outDir, 'b.mjs'), logLevel: 'warning' });
const E = await import(pathToFileURL(join(outDir, 'b.mjs')).href);
rmSync(outDir, { recursive: true, force: true });
const P = E.P;

const fails = [];
let checks = 0;
const ok = (label, cond, detail = '') => { checks++; if (!cond) fails.push(`${label}${detail ? ': ' + detail : ''}`); };
const eq = (label, got, want) => ok(label, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
const near = (label, got, want, within = 1e-9) => ok(label, Math.abs(got - want) <= within, `got ${got}, expected ${want}`);
const Q = E.TONE_PPQ;
const BAR = 4 * Q;

/**
 * A made-up page: a one-beat count-in with no note, then the bars given. Each
 * bar is its notes as [tick within the bar, place past its bar line], with
 * `width` (100) and `ticks` (a bar of 4/4) where they are not the usual.
 */
function page(bars) {
    const drawn = [{ id: 'count-in', x: 0, width: 50 }];
    const measureTicks = new Map([['count-in', 0]]);
    const onsets = [];
    const headLeft = new Map();
    let x = 50, tick = Q;
    bars.forEach((b, k) => {
        const id = `m${k + 1}`, width = b.width ?? 100;
        drawn.push({ id, x, width });
        measureTicks.set(id, tick);
        (b.notes ?? []).forEach(([at, left], i) => {
            const note = `${id}-n${i}`;
            onsets.push({ tick: tick + at, notes: [{ id: note }] });
            headLeft.set(note, x + left);
        });
        x += width;
        tick += b.ticks ?? BAR;
    });
    const tm = { measureTicks, totalTicks: tick, onsets };
    return { drawn, tm, headLeft, placed: P.placeScore(drawn, tm, headLeft) };
}
/** Four quarter notes on a line that starts 10 past the bar line and ends 2 short of the next: a notehead every 22. */
const quarters = { notes: [[0, 10], [Q, 32], [2 * Q, 54], [3 * Q, 76]] };
const starts = placed => placed.written.map(m => m.from);
/** How far the cursor is from each notehead when its note is due: the worst, and the mean. */
function distance(p, anchor) {
    const offs = p.tm.onsets.map(o => Math.abs(P.tickToGlobalX(p.placed[anchor].played, o.tick) - p.headLeft.get(o.notes[0].id)));
    return { worst: Math.max(...offs), mean: offs.reduce((a, b) => a + b, 0) / offs.length };
}

// ------------------------------------------------ 1. by the bar lines
{
    const p = page([quarters, quarters, quarters]);
    const { played, written } = p.placed.bars;
    eq('1. by the bar lines, a measure runs from its line', played.map(m => m.from), played.map(m => m.x));
    eq('1. …to the next', played.map(m => m.to), played.map(m => m.x + m.width));
    eq('1. …and that is what placeMeasures gives when it is told nothing else', P.placeMeasures(p.drawn, p.tm), p.placed.bars);
    eq('1. as written is as played, with no repeat', written, played);
    eq('1. through the count-in the page is parked at the first bar', [0, Q / 2, Q].map(t => P.tickToGlobalX(played, t)), [50, 50, 50]);
    eq('1. half-way through a bar, half-way across it', P.tickToGlobalX(played, Q + BAR / 2), 100);
    eq('1. at the end, the end of the page', P.tickToGlobalX(played, p.tm.totalTicks + 5), 350);
    eq('1. the first note of a bar is the line\'s clearance away, the last all but reached', [Q, Q + 3 * Q].map(t => P.tickToGlobalX(played, t) - p.headLeft.get(p.tm.onsets.find(o => o.tick === t).notes[0].id)), [-10, -1]);
}

// ------------------------------------------------ 2. by the notes
{
    const p = page([quarters, quarters, quarters]);
    const { played } = p.placed.notes;
    // The bar lines are at 50, 150 and 250, each first notehead 10 past its line.
    eq('2. each bar starts halfway from its line to its first note', played.slice(1).map(m => m.from), [55, 155, 255]);
    eq('2. each ends where the next starts; the last, at the end of the page', played.map(m => m.to), [55, 155, 255, 350]);
    eq('2. the count-in stays where it is', played[0].from, 0);
    eq('2. the bar lines are where they were', played.map(m => [m.x, m.width]), p.placed.bars.played.map(m => [m.x, m.width]));
    eq('2. through the count-in the page is parked at the first bar\'s start', [0, Q].map(t => P.tickToGlobalX(played, t)), [55, 55]);
    const at = t => P.tickToGlobalX(played, t) - p.headLeft.get(p.tm.onsets.find(o => o.tick === t).notes[0].id);
    eq('2. a bar\'s first note is half the clearance away…', at(Q + BAR), -5);
    eq('2. …and its last, the rest of it past', at(Q + BAR + 3 * Q), 4);
    const bars = distance(p, 'bars'), notes = distance(p, 'notes');
    eq('2. by the bar lines the worst is the whole clearance; by the notes, half', [bars.worst, notes.worst], [10, 5]);
    ok('2. …and nearer on the whole', notes.mean < 0.6 * bars.mean, `${notes.mean} against ${bars.mean}`);
    eq('2. one speed through a bar', new Set([1, 2, 3].map(i => Math.round(1e6 * (P.tickToGlobalX(played, Q + BAR + i * Q) - P.tickToGlobalX(played, Q + BAR + (i - 1) * Q))))).size, 1);
    eq('2. …the speed it had by the bar lines, where every bar has the same clearance', P.tickToGlobalX(played, Q + BAR + 2 * Q) - P.tickToGlobalX(played, Q + BAR + Q), 25);
}

// ------------------------------------------------ 3. bars that open on no note, and other notes
{
    const whole = { notes: [[0, 10]] };
    eq('3. bars of one note start halfway from the line to the note', starts(page([whole, whole, whole]).placed.notes), [0, 55, 155, 255]);
    // A bar of rest starts as far past its bar line as is usual here: 5.
    eq('3. a bar of rest starts as far past its bar line as is usual', starts(page([quarters, quarters, {}, quarters]).placed.notes), [0, 55, 155, 255, 355]);
    eq('3. …and never past its middle', starts(page([quarters, { width: 4 }, quarters]).placed.notes), [0, 55, 152, 159]);
    // A rest first: the note that follows is not where the bar starts from.
    const restFirst = { notes: [[Q, 32], [2 * Q, 54], [3 * Q, 76]] };
    eq('3. a bar opening on a rest, too', starts(page([quarters, restFirst]).placed.notes)[2], 155);
    eq('3. …never past its first note', starts(page([quarters, { notes: [[Q, 3], [2 * Q, 54]] }]).placed.notes)[2], 153);
    eq('3. …and with nothing usual to go by, at its bar line', starts(page([{}, restFirst]).placed.notes), [0, 50, 150]);
    // A key signature between the line and the note: 30 of clearance.
    const signed = { notes: [[0, 30], [Q, 47], [2 * Q, 64], [3 * Q, 81]] };
    const k = page([quarters, signed, quarters]);
    eq('3. a wider clearance is halved like any other', starts(k.placed.notes), [0, 55, 165, 255]);
    eq('3. …half of it short of that bar\'s first note', P.tickToGlobalX(k.placed.notes.played, Q + BAR) - k.headLeft.get('m2-n0'), -15);
    eq('3. the usual is the middle one, whatever one bar does', starts(page([quarters, signed, quarters, {}]).placed.notes)[4], 355);
    // Noteheads not found, or found outside their own bar: nothing to go by.
    const lost = page([quarters, quarters]);
    eq('3. a score whose noteheads were not found is placed by its bar lines', P.placeScore(lost.drawn, lost.tm, new Map()).notes, lost.placed.bars);
    eq('3. a notehead drawn outside its bar is not gone by', starts(page([quarters, { notes: [[0, -30], [Q, 32], [2 * Q, 54], [3 * Q, 76]] }]).placed.notes)[2], 155);
    // Several notes struck together: the middle head, so one set aside in a cluster does not stand for the chord.
    const chord = heads => {
        const c = page([quarters, quarters]);
        const moment = c.tm.onsets.find(o => o.tick === Q + BAR);
        heads.forEach((left, i) => { moment.notes.push({ id: `more${i}` }); c.headLeft.set(`more${i}`, left); });
        moment.notes.push({});
        return starts(P.placeScore(c.drawn, c.tm, c.headLeft).notes)[2];
    };
    eq('3. of three heads struck together, the one two of them share', [chord([160, 172]), chord([160, 148])], [155, 155]);
    eq('3. of two apart, between them', chord([172]), 158);
}

// ------------------------------------------------ 4. whatever the engraving
{
    // A small generator, the same scores every run.
    let seed = 20261203;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
    let scores = 0, outOfBounds = 0, backwards = 0, hops = 0, offRoundTrip = 0, noLength = 0, further = 0;
    for (let n = 0; n < 400; n++) {
        const bars = Array.from({ length: 3 + Math.floor(rnd() * 10) }, () => {
            const width = 20 + rnd() * 200, count = Math.floor(rnd() * 7);
            // Moments in order, anywhere in the bar, the noteheads in order but on no line.
            const at = [...new Set(Array.from({ length: count }, () => Math.floor(rnd() * 16) * (Q / 4)))].sort((a, b) => a - b);
            const left = at.map(() => rnd() * width * 0.98).sort((a, b) => a - b);
            return { width, notes: at.map((t, i) => [t, left[i]]) };
        });
        const p = page(bars);
        scores++;
        const { written } = p.placed.notes;
        for (let k = 1; k < written.length; k++) {
            const own = p.tm.onsets.filter(o => o.notes[0].id.startsWith(`${written[k].id}-`)).map(o => p.headLeft.get(o.notes[0].id));
            if (!(written[k].from >= written[k].x)) outOfBounds++;
            if (own.length && !(written[k].from <= Math.min(...own))) outOfBounds++;
            if (!(written[k].from > written[k - 1].from)) backwards++;
            if (written[k].from !== written[k - 1].to) hops++;
        }
        if (!(written.at(-1).to > written.at(-1).from)) noLength++;
        // A bar's first note is never further from the cursor than by the bar lines.
        for (const m of written.slice(1)) {
            const o = p.tm.onsets.find(q => q.tick === m.startTick);
            if (o && Math.abs(m.from - p.headLeft.get(o.notes[0].id)) > Math.abs(m.x - p.headLeft.get(o.notes[0].id))) further++;
        }
        for (const anchor of P.SCROLL_ANCHORS) {
            for (let t = Q; t < p.tm.totalTicks; t += 37) {
                if (Math.abs(P.globalXToTick(p.placed[anchor].written, P.tickToGlobalX(p.placed[anchor].played, t)) - t) > 1e-6) offRoundTrip++;
            }
        }
    }
    eq('4. made-up scores by the hundred', scores, 400);
    eq('4. every start at or after its bar line, at or before its first notehead', outOfBounds, 0);
    eq('4. the starts only go forwards', backwards, 0);
    eq('4. each bar ends where the next starts', hops, 0);
    eq('4. the last bar has its length', noLength, 0);
    eq('4. a bar\'s first note is never further from the cursor than by the bar lines', further, 0);
    eq('4. tick to place and back is the tick, both ways', offRoundTrip, 0);
}

// ------------------------------------------------ 5. back and forth, round a repeat
{
    const p = page([quarters, quarters, quarters]);
    for (const anchor of P.SCROLL_ANCHORS) {
        const { played, written } = p.placed[anchor];
        const there = [60, 99.5, 155, 200, 349].map(x => P.tickToGlobalX(played, P.globalXToTick(written, x)));
        ok(`5. ${anchor}: a place to its tick and back is the place — nothing moves when a drag is let go`, there.every((x, i) => Math.abs(x - [60, 99.5, 155, 200, 349][i]) < 1e-9), JSON.stringify(there));
        near(`5. ${anchor}: no hop from one bar into the next`, P.tickToGlobalX(played, Q + BAR - 0.001), P.tickToGlobalX(played, Q + BAR), 0.001);
        eq(`5. ${anchor}: before the page, its first tick; after it, its last`, [P.globalXToTick(written, -10), P.globalXToTick(written, 1000)], [0, p.tm.totalTicks]);
    }
    // ‖: bar 1 | bar 2 :‖ bar 3 — Verovio names the second time through "-rend2", its notes too, and those are not on the page.
    const r = page([quarters, quarters, quarters]);
    r.tm.measureTicks = new Map([['count-in', 0], ['m1', Q], ['m2', Q + BAR], ['m1-rend2', Q + 2 * BAR], ['m2-rend2', Q + 3 * BAR], ['m3', Q + 4 * BAR]]);
    r.tm.totalTicks = Q + 5 * BAR;
    r.tm.onsets = [
        ...r.tm.onsets.filter(o => o.tick < Q + 2 * BAR),
        ...r.tm.onsets.filter(o => o.tick < Q + 2 * BAR).map(o => ({ tick: o.tick + 2 * BAR, notes: [{ id: `${o.notes[0].id}-rend2` }] })),
        ...r.tm.onsets.filter(o => o.tick >= Q + 2 * BAR).map(o => ({ ...o, tick: o.tick + 2 * BAR })),
    ];
    const again = P.placeScore(r.drawn, r.tm, r.headLeft).notes;
    eq('5. a repeat\'s second time is on the bars it repeats, started where they start', again.played.map(m => [m.id, m.from, m.to]), [['count-in', 0, 55], ['m1', 55, 155], ['m2', 155, 255], ['m1', 55, 155], ['m2', 155, 255], ['m3', 255, 350]]);
    eq('5. …the page jumping back there', [Q + 2 * BAR - 1, Q + 2 * BAR].map(t => Math.round(P.tickToGlobalX(again.played, t))), [255, 55]);
    eq('5. as written, each bar once', again.written.map(m => m.id), ['count-in', 'm1', 'm2', 'm3']);
}

// ------------------------------------------------ 6. a real score's notes
{
    const tk = new VerovioToolkit(await createVerovioModule());
    tk.setOptions({ header: 'none', footer: 'none' });
    const dom = new DOMParser().parseFromString(readFileSync(join(ROOT, 'public/piano/first_two_hand_exercises/001_Czerny_Carl_-_Op_824_-_Nr_1.mei'), 'utf8'), 'text/xml');
    E.expandRepeats(dom); E.ensureCountInMeasure(dom); E.ensureNoteIds(dom); E.completeTies(dom); E.removeInstrumentNames(dom);
    tk.loadData(dom.toString());
    const tm = E.extractTimemap(tk, dom);
    ok('6. Czerny op. 824/1: every note of the timemap has its id', tm.onsets.every(o => o.notes.every(n => typeof n.id === 'string' && n.id)));
    // The page made up from the timemap: bars 100 wide, the heads on a line from 10 past the bar line to 2 short of the next.
    const order = [...tm.measureTicks.entries()].sort((a, b) => a[1] - b[1]);
    const drawn = order.map(([id], i) => ({ id, x: i * 100, width: 100 }));
    const headLeft = new Map();
    order.forEach(([, start], i) => {
        const end = order[i + 1]?.[1] ?? tm.totalTicks;
        for (const o of tm.onsets) if (o.tick >= start && o.tick < end) for (const n of o.notes) headLeft.set(n.id, i * 100 + 10 + 88 * (o.tick - start) / (end - start));
    });
    const placed = P.placeScore(drawn, tm, headLeft);
    const noted = placed.notes.written.slice(1).filter(m => tm.onsets.some(o => o.tick === m.startTick));
    ok('6. …and every bar that opens on a note starts past its bar line, before the note', noted.length >= 10 && noted.every(m => m.from > m.x && m.from < m.x + 10), `${noted.length} bars`);
    const worst = anchor => Math.max(...tm.onsets.map(o => Math.abs(P.tickToGlobalX(placed[anchor].played, o.tick) - headLeft.get(o.notes[0].id))));
    ok('6. …the cursor nearer its notes than by the bar lines', worst('notes') < worst('bars'), `${worst('notes')} against ${worst('bars')}`);
}

if (fails.length) {
    console.error(`✗ ${fails.length} of ${checks} checks failed:\n` + fails.map(f => '  ' + f).join('\n'));
    process.exit(1);
}
console.log(`✓ ${checks} checks passed`);
