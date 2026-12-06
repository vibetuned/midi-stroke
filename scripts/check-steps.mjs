/**
 * Checks for a piece cut into steps, and for the bars to go back to after a
 * session (src/utils/steps.ts).
 *
 *   1. Where a step may be cut: not through a slur, not through a held note;
 *      and which lines are good places to stop.
 *   2. The steps: end to end over the whole piece, four bars where nothing
 *      says otherwise, moved to a line that breaks no phrase where something
 *      does, no scrap left at the end; a short piece is one step — none.
 *   3. Real scores: with slurs (Bolck, the Kunz canons, the folk tunes) and
 *      without (Hanon, Czerny) — every step whole bars, none cut through a
 *      slur or a held note, none longer than it may be without a reason.
 *   4. The bars to go back to: where the mistakes were thickest, as one
 *      stretch that breaks no phrase, never the whole piece.
 *   5. The tempo ramp: a step faster after a clean time through, back up to
 *      where the piece was set; a step slower after a rough one.
 *
 *   node scripts/check-steps.mjs        (npm run check:steps)
 */
import createVerovioModule from 'verovio/wasm';
import { VerovioToolkit } from 'verovio/esm';
import { DOMParser } from '@xmldom/xmldom';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = mkdtempSync(join(tmpdir(), 'steps-'));
writeFileSync(join(outDir, 'entry.ts'), `
export * as S from ${JSON.stringify(join(ROOT, 'src/utils/steps.ts'))};
export { barBoundaries } from ${JSON.stringify(join(ROOT, 'src/utils/loopRange.ts'))};
export { extractTimemap, TONE_PPQ } from ${JSON.stringify(join(ROOT, 'src/utils/timemap.ts'))};
export { completeTies, ensureCountInMeasure, ensureNoteIds, removeInstrumentNames } from ${JSON.stringify(join(ROOT, 'src/utils/mei.ts'))};
export { expandRepeats } from ${JSON.stringify(join(ROOT, 'src/utils/expandRepeats.ts'))};
`);
await build({ entryPoints: [join(outDir, 'entry.ts')], bundle: true, format: 'esm', outfile: join(outDir, 'b.mjs'), logLevel: 'warning' });
const E = await import(pathToFileURL(join(outDir, 'b.mjs')).href);
rmSync(outDir, { recursive: true, force: true });
const S = E.S;

const fails = [];
let checks = 0;
const ok = (label, cond, detail = '') => { checks++; if (!cond) fails.push(`${label}${detail ? ': ' + detail : ''}`); };
const eq = (label, got, want) => ok(label, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
const Q = E.TONE_PPQ;
const BAR = 4 * Q;

/** A piece of `bars` bars of 4/4 after the one-beat count-in, a quarter note on every beat — plus what is asked. */
function piece(bars, { slurs = [], held = [], rests = [] } = {}) {
    const measureTicks = new Map([['count-in', 0]]);
    for (let b = 0; b < bars; b++) measureTicks.set(`m${b + 1}`, Q + b * BAR);
    const onsets = [];
    for (let b = 0; b < bars; b++) {
        for (let beat = 0; beat < 4; beat++) {
            // A rest at the end of a bar: its last beat is silent.
            if (beat === 3 && rests.includes(b + 1)) continue;
            const tick = Q + b * BAR + beat * Q;
            // A note held from the last beat of a bar over the line into the next.
            const end = beat === 3 && held.includes(b + 1) ? tick + 2 * Q : tick + Q;
            onsets.push({ tick, notes: [{ midi: 60, staff: 1, endTick: end }] });
        }
    }
    return {
        totalTicks: Q + bars * BAR, measureTicks, onsets,
        // Slurs by bar and beat: [fromBar, fromBeat, toBar, toBeat], 1-based.
        slurs: slurs.map(([b1, n1, b2, n2]) => ({ start: Q + (b1 - 1) * BAR + (n1 - 1) * Q, end: Q + (b2 - 1) * BAR + (n2 - 1) * Q })),
    };
}
/** Steps as bar numbers: [[1, 4], [5, 8]]. */
const inBars = (tm, steps) => { const b = E.barBoundaries(tm); return steps.map(s => [b.indexOf(s.start) + 1, b.indexOf(s.end)]); };
const lines = tm => S.cutPoints(tm);

// ------------------------------------------------------------ 1. where a step may be cut
{
    const plain = lines(piece(8));
    eq('1. a line for every bar, the piece\'s start and end with them', plain.length, 9);
    ok('1. with nothing carried over them, every line may be cut', plain.every(c => c.legal), '');
    const slurred = lines(piece(8, { slurs: [[4, 3, 5, 2]] }));
    eq('1. a slur over a bar line: not there', slurred.map(c => c.legal), [true, true, true, true, false, true, true, true, true]);
    eq('1. a slur ending on the first note of a bar still crosses the line before it', lines(piece(8, { slurs: [[4, 1, 5, 1]] }))[4].legal, false);
    eq('1. a slur inside a bar crosses none', lines(piece(8, { slurs: [[4, 1, 4, 4]] })).every(c => c.legal), true);
    eq('1. a slur of three bars forbids the two lines inside it', lines(piece(8, { slurs: [[2, 1, 4, 4]] })).map(c => c.legal), [true, true, false, false, true, true, true, true, true]);
    eq('1. a note held over a bar line: not there', lines(piece(8, { held: [4] })).map(c => c.legal), [true, true, true, true, false, true, true, true, true]);
    const rest = lines(piece(8, { slurs: [[1, 1, 4, 4], [5, 1, 5, 4]], rests: [6] }));
    ok('1. a long slur that has just ended is the best place to stop', rest[4].rest > rest[5].rest && rest[5].rest > rest[3].rest, JSON.stringify(rest.map(c => c.rest)));
    ok('1. …a rest before the line is a good one too', rest[6].rest > rest[7].rest, JSON.stringify(rest.map(c => c.rest)));
    eq('1. the ends of the piece are always lines', [rest[0].legal, rest[8].legal], [true, true]);
}

// ------------------------------------------------------------ 2. the steps
{
    const steps = (bars, opts) => { const tm = piece(bars, opts); return inBars(tm, S.scoreSteps(tm)); };
    eq('2. sixteen bars, nothing in the way: four steps of four', steps(16), [[1, 4], [5, 8], [9, 12], [13, 16]]);
    eq('2. a slur over the line after bar 4: the step stops where the slur lets it', steps(16, { slurs: [[4, 3, 5, 2]] })[0][1] !== 4, true);
    const moved = steps(16, { slurs: [[4, 3, 5, 2]] });
    ok('2. …and the rest follows from there, end to end', moved.every((s, i) => i === 0 || s[0] === moved[i - 1][1] + 1) && moved[0][0] === 1 && moved.at(-1)[1] === 16, JSON.stringify(moved));
    eq('2. phrases of three bars, slurred: steps of three, on the phrases', steps(12, { slurs: [[1, 1, 3, 4], [4, 1, 6, 4], [7, 1, 9, 4], [10, 1, 12, 4]] }), [[1, 3], [4, 6], [7, 9], [10, 12]]);
    eq('2. phrases of five bars: steps of five', steps(15, { slurs: [[1, 1, 5, 4], [6, 1, 10, 4], [11, 1, 15, 4]] }), [[1, 5], [6, 10], [11, 15]]);
    eq('2. eighteen bars: no scrap of two left at the end', steps(18).at(-1)[1] - steps(18).at(-1)[0] + 1 >= 2 && steps(18).every(s => s[1] - s[0] + 1 >= 2), true);
    eq('2. nine bars: four and five, not four, four and one', steps(9), [[1, 4], [5, 9]]);
    eq('2. a piece of one slur from end to end cannot be cut: one step — none', steps(12, { slurs: [[1, 1, 12, 4]] }), []);
    eq('2. a slur of ten bars, then more: the step is as long as the slur', steps(16, { slurs: [[1, 1, 10, 4]] })[0], [1, 10]);
    eq('2. a short piece is not cut: three bars, none', steps(3), []);
    eq('2. four bars, five bars: one phrase, one step — none', [steps(4), steps(5)], [[], []]);
    eq('2. six bars: four and two', steps(6), [[1, 4], [5, 6]]);
    const tm = piece(16);
    const st = S.scoreSteps(tm);
    eq('2. which step a range is', [S.stepIndexOf(st, st[2]), S.stepIndexOf(st, { start: st[0].start, end: st[1].end }), S.stepIndexOf(st, null)], [2, -1, -1]);
}

// ------------------------------------------------------------ 3. real scores
const tk = new VerovioToolkit(await createVerovioModule());
tk.setOptions({ header: 'none', footer: 'none', breaks: 'none' });
function load(file) {
    const dom = new DOMParser().parseFromString(readFileSync(join(ROOT, file), 'utf8'), 'text/xml');
    E.expandRepeats(dom); E.ensureCountInMeasure(dom); E.ensureNoteIds(dom); E.completeTies(dom); E.removeInstrumentNames(dom);
    tk.loadData(dom.toString());
    return E.extractTimemap(tk, dom);
}
{
    const files = [
        'public/piano/first_two_hand_exercises/169_Bolck_Oscar_-_Op_23_-_Nr_4.mei',
        'public/piano/first_two_hand_exercises/001_Czerny_Carl_-_Op_824_-_Nr_1.mei',
        'public/piano/virtuoso_pianist_part_1/hanon_exercise_01.mei',
        ...readdirSync(join(ROOT, 'public/piano/kunz_op14')).filter(f => f.endsWith('.mei')).slice(0, 3).map(f => `public/piano/kunz_op14/${f}`),
        ...readdirSync(join(ROOT, 'public/saxo/english_folk')).filter(f => f.endsWith('.mei')).slice(0, 4).map(f => `public/saxo/english_folk/${f}`),
        ...readdirSync(join(ROOT, 'public/piano/first_two_hand_exercises')).filter(f => f.endsWith('.mei')).filter((_, i) => i % 12 === 5).map(f => `public/piano/first_two_hand_exercises/${f}`),
    ];
    let withSlurs = 0, cutPieces = 0, longSteps = 0, totalSteps = 0;
    for (const file of files) {
        const tm = load(file);
        const name = file.split('/').pop().replace(/\.mei$/, '').slice(0, 34);
        const bars = E.barBoundaries(tm);
        const cuts = S.cutPoints(tm);
        const steps = S.scoreSteps(tm);
        if (tm.slurs?.length) withSlurs++;
        if (!steps.length) { ok(`3. ${name}: uncut only if short, or with no line to cut at`, bars.length - 1 < 6 || cuts.slice(1, -1).filter(c => c.legal).length < 1, `${bars.length - 1} bars`); continue; }
        cutPieces++;
        totalSteps += steps.length;
        ok(`3. ${name}: its steps go end to end over the whole piece`, steps[0].start === bars[0] && steps.at(-1).end === tm.totalTicks && steps.every((s, i) => i === 0 || s.start === steps[i - 1].end), '');
        ok(`3. ${name}: every step is whole bars`, steps.every(s => bars.includes(s.start) && bars.includes(s.end) && s.end > s.start), '');
        const inner = steps.slice(0, -1).map(s => s.end);
        ok(`3. ${name}: no step ends inside a slur`, inner.every(b => !(tm.slurs ?? []).some(s => s.start < b && s.end >= b)), '');
        ok(`3. ${name}: no step ends on a held note`, inner.every(b => !tm.onsets.some(o => o.tick < b && o.notes.some(n => n.endTick > b + 1))), '');
        const lengths = steps.map(s => bars.indexOf(s.end) - bars.indexOf(s.start));
        ok(`3. ${name}: no step under two bars`, lengths.every(n => n >= S.STEP_BARS.min), JSON.stringify(lengths));
        // Longer than eight bars only where there was no line to cut at sooner.
        for (const s of steps) {
            const i = bars.indexOf(s.start), j = bars.indexOf(s.end);
            if (j - i <= S.STEP_BARS.max) continue;
            longSteps++;
            ok(`3. ${name}: a step of ${j - i} bars had no line to stop at sooner`, cuts.slice(i + S.STEP_BARS.min, j).every(c => !c.legal), '');
        }
    }
    ok('3. the scores tried include ones with slurs and ones without', withSlurs >= 4 && withSlurs < files.length, `${withSlurs} of ${files.length}`);
    ok('3. most of them are long enough to be cut', cutPieces >= files.length / 2, `${cutPieces} of ${files.length}`);
    console.log(`   ${files.length} scores, ${withSlurs} with slurs: ${cutPieces} cut, into ${totalSteps} steps (${longSteps} longer than ${S.STEP_BARS.max} bars)`);

    // Bolck's study: p and f by four bars, slurred throughout — its steps are its phrases.
    const bolck = load(files[0]);
    const steps = inBars(bolck, S.scoreSteps(bolck));
    console.log('   Bolck Op. 23 No. 4:', JSON.stringify(steps));
    ok('3. Bolck Op. 23 No. 4: steps of about four bars', steps.length >= 4 && steps.every(s => s[1] - s[0] + 1 >= 2 && s[1] - s[0] + 1 <= 8), JSON.stringify(steps));
    const hanon = load(files[2]);
    const hs = inBars(hanon, S.scoreSteps(hanon));
    ok('3. Hanon No. 1, with no slurs: steps of four bars', hs.length >= 5 && hs.slice(0, -1).every(s => s[1] - s[0] + 1 === 4), JSON.stringify(hs));
}

// ------------------------------------------------------------ 4. the bars to go back to
{
    const tm = piece(16, { slurs: [[9, 1, 10, 4]] });
    const at = (bar, beat = 1) => Q + (bar - 1) * BAR + (beat - 1) * Q;
    const wrong = (bar, beat) => ({ tick: at(bar, beat) + 10, kind: 'wrong' });
    const miss = (bar, beat) => ({ tick: at(bar, beat), kind: 'miss' });
    const hit = (bar, beat) => ({ tick: at(bar, beat), kind: 'hit', offset: 0 });
    const range = events => { const r = S.mistakesRange(tm, events); return r ? [...inBars(tm, [r.range])[0], r.mistakes] : null; };
    eq('4. no mistakes: nothing to go back to', range([hit(1, 1), hit(2, 1)]), null);
    eq('4. mistakes in one bar: that bar', range([wrong(6, 2), miss(6, 3), hit(6, 4)]), [6, 6, 2]);
    eq('4. in bars side by side: both', range([wrong(6, 2), miss(7, 1)]), [6, 7, 2]);
    eq('4. a clean bar between two does not part them', range([wrong(6, 2), miss(8, 1)]), [6, 8, 2]);
    eq('4. two clean bars do: the stretch with more mistakes', range([wrong(2, 1), miss(5, 1), miss(5, 2), wrong(6, 1)]), [5, 6, 3]);
    eq('4. …the earlier one when they are level', range([wrong(2, 1), miss(12, 1)]), [2, 2, 1]);
    eq('4. a mistake inside a slur: the whole slur, so no phrase is broken', range([miss(10, 2)]), [9, 10, 1]);
    eq('4. a wrong key during the count-in belongs to the first bar', range([{ tick: 20, kind: 'wrong' }]), [1, 1, 1]);
    eq('4. mistakes everywhere: no more than eight bars — the thickest', (() => { const r = range(Array.from({ length: 16 }, (_, b) => [wrong(b + 1, 1), ...(b >= 6 && b < 14 ? [miss(b + 1, 2)] : [])]).flat()); return [r[1] - r[0] + 1 <= 8, r[0], r[1]]; })(), [true, 7, 14]);
    const short = piece(2);
    eq('4. a piece of two bars with mistakes in both: the whole piece is no stretch of it', S.mistakesRange(short, [{ tick: Q + 5, kind: 'wrong' }, { tick: Q + BAR + 5, kind: 'wrong' }]), null);
}

// ------------------------------------------------------------ 5. the tempo ramp
{
    const limits = { min: 20, goal: 100 };
    const clean = { clean: true, notes: 16, mistakes: 0 };
    eq('5. a clean time through: a step faster', S.rampedTempo(60, clean, limits), 60 + S.RAMP_STEP_BPM);
    eq('5. …back up to where the piece was set, and no further', [S.rampedTempo(98, clean, limits), S.rampedTempo(100, clean, limits), S.rampedTempo(120, clean, limits)], [100, 100, 120]);
    eq('5. a rough one — more than a quarter of its notes in mistakes: a step slower', S.rampedTempo(60, { clean: false, notes: 16, mistakes: 5 }, limits), 60 - S.RAMP_STEP_BPM);
    eq('5. …never below the slowest', S.rampedTempo(22, { clean: false, notes: 16, mistakes: 9 }, limits), 20);
    eq('5. a slip or two: as it was', [S.rampedTempo(60, { clean: false, notes: 16, mistakes: 1 }, limits), S.rampedTempo(60, { clean: false, notes: 16, mistakes: 4 }, limits)], [60, 60]);
    eq('5. nothing played: as it was', S.rampedTempo(60, { clean: false, notes: 0, mistakes: 0 }, limits), 60);
    // Up and down, it settles between what can be played cleanly and what cannot.
    let tempo = 60;
    const seen = [];
    for (let k = 0; k < 12; k++) { tempo = S.rampedTempo(tempo, tempo <= 80 ? clean : { clean: false, notes: 16, mistakes: 8 }, limits); seen.push(tempo); }
    eq('5. a player clean up to 80 and rough above it is kept between 80 and 85', [...new Set(seen.slice(5))].sort(), [80, 85]);
}

if (fails.length) {
    console.error(`✗ ${fails.length} of ${checks} checks failed:\n` + fails.map(f => '  ' + f).join('\n'));
    process.exit(1);
}
console.log(`✓ ${checks} checks passed`);
