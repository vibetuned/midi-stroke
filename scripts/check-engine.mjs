/**
 * Checks for the timing engine the instruments share with the games: the
 * device's delay (src/games/latency.ts), the dynamics a score engraves and
 * whether the playing followed them (src/utils/dynamics.ts), and what the
 * timemap and the judge carry for them (src/utils/timemap.ts,
 * src/utils/rhythmJudge.ts).
 *
 *   1. The delay: one for MIDI keys, one for everything else; the MIDI one
 *      falls back on the other until it is measured; nothing that is not a
 *      fraction of a second is believed.
 *   2. The levels: pp to ff in order; an accent of one note sets none.
 *   3. A real score with markings (Bolck, Op. 23 No. 4: p, f, p, f, p, f):
 *      read in order, at the bars they stand in; every note knows the level
 *      in force; a marking under one staff speaks for both hands.
 *   4. Did the playing follow? Going the same way at each change is
 *      following, however loud the keyboard; playing flat, or the other way,
 *      is not; a score with no change is not judged.
 *   5. Staccato on a real score: the notes written short are marked, and a
 *      key that plays one says so (it is not timed when let go).
 *   6. Slurs on a real score: each from its first note to its last.
 *   7. The rise and fall: the playing's smoothed line rises through a
 *      crescendo and falls through a diminuendo; what the score asks is flat
 *      between markings and slopes under a hairpin, read from the score.
 *
 *   node scripts/check-engine.mjs        (npm run check:engine)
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
const outDir = mkdtempSync(join(tmpdir(), 'engine-'));
writeFileSync(join(outDir, 'entry.ts'), `
export * as L from ${JSON.stringify(join(ROOT, 'src/games/latency.ts'))};
export * as D from ${JSON.stringify(join(ROOT, 'src/utils/dynamics.ts'))};
export { RhythmJudge, judgeOnsets, hitWindowTicks } from ${JSON.stringify(join(ROOT, 'src/utils/rhythmJudge.ts'))};
export { extractTimemap, TONE_PPQ } from ${JSON.stringify(join(ROOT, 'src/utils/timemap.ts'))};
export { completeTies, ensureCountInMeasure, ensureNoteIds, removeInstrumentNames } from ${JSON.stringify(join(ROOT, 'src/utils/mei.ts'))};
export { expandRepeats } from ${JSON.stringify(join(ROOT, 'src/utils/expandRepeats.ts'))};
`);
await build({ entryPoints: [join(outDir, 'entry.ts')], bundle: true, format: 'esm', outfile: join(outDir, 'b.mjs'), logLevel: 'warning' });
const E = await import(pathToFileURL(join(outDir, 'b.mjs')).href);
rmSync(outDir, { recursive: true, force: true });

const fails = [];
let checks = 0;
const ok = (label, cond, detail = '') => { checks++; if (!cond) fails.push(`${label}${detail ? ': ' + detail : ''}`); };
const eq = (label, got, want) => ok(label, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
const Q = E.TONE_PPQ;

// ------------------------------------------------------------ 1. the delay
{
    const L = E.L;
    const kept = new Map();
    const storage = { getItem: k => (kept.has(k) ? kept.get(k) : null), setItem: (k, v) => { kept.set(k, String(v)); }, removeItem: k => { kept.delete(k); } };
    Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true });
    const fresh = () => { kept.clear(); L.forgetLatencyCache(); };

    fresh();
    eq('1. nothing measured: no delay, either way', [L.getLatency(), L.getLatency('midi'), L.isCalibrated(), L.isCalibrated('midi')], [0, 0, false, false]);
    L.setLatency(0.08);
    eq('1. measured by tapping: the general delay, and the MIDI one until it has its own', [L.getLatency(), L.getLatency('midi'), L.isCalibrated('midi'), kept.size], [0.08, 0.08, true, 1]);
    L.setLatency(0.03, 'midi');
    eq('1. measured on MIDI keys: the MIDI delay, the general one left as it was', [L.getLatency(), L.getLatency('midi')], [0.08, 0.03]);
    L.setLatency(0.11);
    eq('1. …and tapping again does not change the MIDI one', [L.getLatency(), L.getLatency('midi')], [0.11, 0.03]);

    fresh();
    L.setLatency(0.04, 'midi');
    eq('1. measured on MIDI keys first: it is the general one too, having none', [L.getLatency(), L.getLatency('midi')], [0.04, 0.04]);

    fresh();
    L.setLatency(0.05);
    kept.set('midi-stroke-games-latency', '0.2');
    eq('1. read once: a key press does not go to storage', L.getLatency(), 0.05);
    L.forgetLatencyCache();
    eq('1. …until it is asked to look again', L.getLatency(), 0.2);

    for (const [bad, label] of [['', 'empty'], ['abc', 'not a number'], ['12', 'twelve seconds'], ['NaN', 'NaN'], ['Infinity', 'no end']]) {
        fresh();
        kept.set('midi-stroke-games-latency', bad);
        eq(`1. what is not a fraction of a second is not believed (${label})`, [L.getLatency(), L.isCalibrated()], [0, false]);
    }
    fresh();
    kept.set('midi-stroke-games-latency', '-0.03');
    eq('1. a player ahead of the click has a delay below zero', L.getLatency(), -0.03);

    const clicks = [0, 0.6, 1.2, 1.8, 2.4, 3.0, 3.6, 4.2];
    eq('1. taps 90 ms behind the clicks: 90 ms', L.measureLatency(clicks, clicks.map(c => c + 0.09)).latency, 0.09);
    eq('1. too few taps: nothing', L.measureLatency(clicks, [0.09, 0.69, 1.29]), null);
    eq('1. taps all over the place: nothing', L.measureLatency(clicks, clicks.map((c, i) => c + (i % 2 ? 0.25 : -0.05))), null);
    fresh();
}

// ------------------------------------------------------------ 2. the levels
{
    const D = E.D;
    const order = ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff'].map(D.dynamicLevel);
    ok('2. ppp to fff, each louder than the last', order.every((v, i) => i === 0 || v > order[i - 1]), JSON.stringify(order));
    ok('2. …all velocities', order.every(v => v >= 1 && v <= 127), JSON.stringify(order));
    eq('2. as engraved, whatever the case', [D.dynamicLevel(' MF '), D.dynamicLevel('f.')], [D.dynamicLevel('mf'), D.dynamicLevel('f')]);
    eq('2. fp is soft from there on', D.dynamicLevel('fp'), D.dynamicLevel('p'));
    eq('2. an accent of one note, or a word, sets no level', ['sf', 'sfz', 'fz', 'rfz', 'cresc.', 'dolce', ''].map(D.dynamicLevel), [null, null, null, null, null, null, null]);

    const marks = [{ tick: 0, level: 49, label: 'p', staves: [1] }, { tick: 4 * Q, level: 96, label: 'f', staves: [1] }];
    const one = D.dynamicsLookup(marks);
    eq('2. the level in force: the last marking at or before a note', [one(0, 1), one(Q, 1), one(4 * Q - 1, 1), one(4 * Q, 1), one(9 * Q, 1)], [49, 49, 96, 96, 96]);
    eq('2. …markings under one staff only speak for both hands', [one(Q, 2), one(5 * Q, 2)], [49, 96]);
    const two = D.dynamicsLookup([...marks, { tick: 0, level: 80, label: 'mf', staves: [2] }]);
    eq('2. …each staff keeps its own where both have markings', [two(Q, 1), two(Q, 2), two(5 * Q, 1), two(5 * Q, 2)], [49, 80, 96, 80]);
    eq('2. before the first marking, and with none: no level', [D.dynamicsLookup([{ tick: Q, level: 49, label: 'p' }])(0, 1), D.dynamicsLookup([])(0, 1)], [undefined, undefined]);
}

// ------------------------------------------------------------ real scores
const tk = new VerovioToolkit(await createVerovioModule());
tk.setOptions({ header: 'none', footer: 'none', breaks: 'none' });
function load(file) {
    const dom = new DOMParser().parseFromString(readFileSync(join(ROOT, file), 'utf8'), 'text/xml');
    E.expandRepeats(dom); E.ensureCountInMeasure(dom); E.ensureNoteIds(dom); E.completeTies(dom); E.removeInstrumentNames(dom);
    tk.loadData(dom.toString());
    return E.extractTimemap(tk, dom);
}
const hit = (tick, vel, want) => ({ tick, kind: 'hit', offset: 0, vel, ...(want !== undefined ? { want } : {}) });

// ------------------------------------------------------------ 3. a score with markings
const bolck = load('public/piano/first_two_hand_exercises/169_Bolck_Oscar_-_Op_23_-_Nr_4.mei');
{
    const marks = bolck.dynamics ?? [];
    eq('3. Bolck Op. 23 No. 4: its six markings, in order', marks.map(m => m.label), ['p', 'f', 'p', 'f', 'p', 'f']);
    ok('3. …each later than the last, inside the piece', marks.every((m, i) => m.tick < bolck.totalTicks && (i === 0 || m.tick > marks[i - 1].tick)), JSON.stringify(marks.map(m => m.tick)));
    const bars = new Set(bolck.measureTicks.values());
    ok('3. …each on a bar line (they are written on the first beat)', marks.every(m => bars.has(m.tick)), JSON.stringify(marks.map(m => m.tick)));
    const onsets = E.judgeOnsets(bolck);
    const wants = onsets.map(o => o.keys.map(k => k.want));
    ok('3. every note from the first marking on knows the level asked of it', onsets.every(o => o.tick < marks[0].tick || o.keys.every(k => k.want !== undefined)), '');
    const levels = [...new Set(wants.flat().filter(w => w !== undefined))].sort((a, b) => a - b);
    eq('3. …one of two levels, p and f', levels, [E.D.DYNAMIC_LEVELS.p, E.D.DYNAMIC_LEVELS.f]);
    const left = E.judgeOnsets(bolck, { staffInPlay: s => s === 2 });
    ok('3. the left hand, under whose staff nothing is written, is asked the same', left.length > 0 && left.every(o => o.tick < marks[0].tick || o.keys.every(k => k.want !== undefined)), '');
    const czerny = load('public/piano/first_two_hand_exercises/001_Czerny_Carl_-_Op_824_-_Nr_1.mei');
    eq('3. a score with no markings asks for no level', [czerny.dynamics, E.judgeOnsets(czerny).some(o => o.keys.some(k => k.want !== undefined))], [undefined, false]);

    // ------------------------------------------------------------ 4. did the playing follow?
    const D = E.D;
    const first = onsets.flatMap(o => o.keys.map(k => ({ tick: o.tick, want: k.want }))).filter(k => k.want !== undefined);
    const play = velOf => first.map(k => hit(k.tick, velOf(k.want), k.want));
    eq('4. played as marked — soft where p, loud where f: every change followed', D.judgeDynamics(play(w => (w > 60 ? 100 : 45))), { followed: 5, of: 5 });
    eq('4. …on a keyboard that is quiet throughout, the same', D.judgeDynamics(play(w => (w > 60 ? 38 : 26))), { followed: 5, of: 5 });
    eq('4. played flat: none followed', D.judgeDynamics(play(() => 70)), { followed: 0, of: 5 });
    eq('4. played the other way round: none followed', D.judgeDynamics(play(w => (w > 60 ? 45 : 100))), { followed: 0, of: 5 });
    eq('4. a change too small to hear is not one', D.judgeDynamics(play(w => (w > 60 ? 72 : 70))), { followed: 0, of: 5 });
    let n = 0;
    const once = D.judgeDynamics(play(w => (w > 60 ? (n++ < 40 ? 100 : 45) : 45)));
    ok('4. followed at first, then forgotten: some, not all', once.followed > 0 && once.followed < once.of, JSON.stringify(once));
    eq('4. no level asked: not judged', D.judgeDynamics([hit(0, 60), hit(1, 90), hit(2, 60), hit(3, 90)]), null);
    eq('4. one level throughout: no change to follow, not judged', D.judgeDynamics([0, 1, 2, 3, 4].map(i => hit(i, 50 + i * 10, 80))), null);
    eq('4. too little played to say', D.judgeDynamics([hit(0, 40, 49), hit(1, 100, 96)]), null);
    // A groove: a level on every note — ghost notes and accents.
    const groove = [40, 110, 40, 40, 110, 40, 40, 110].map((w, i) => hit(i, w > 60 ? 95 : 50, w));
    eq('4. a groove, ghost notes soft and accents hard: every change followed', D.judgeDynamics(groove), { followed: 5, of: 5 });
    eq('4. …all at one strength: none', D.judgeDynamics(groove.map(e => ({ ...e, vel: 80 }))).followed, 0);
    eq('4. wrong keys and missed notes are not part of it', D.judgeDynamics([{ tick: 0, kind: 'wrong', vel: 127 }, { tick: 1, kind: 'miss' }, ...groove]), { followed: 5, of: 5 });
}

// ------------------------------------------------------------ 5. staccato
{
    const tm = load('public/saxo/english_folk/1875_Camptown Races WES.046.mei');
    const notes = tm.onsets.flatMap(o => o.notes.map(n => ({ tick: o.tick, ...n })));
    const short = notes.filter(n => n.stacc);
    ok('5. Camptown Races: some notes are written staccato, most are not', short.length > 0 && short.length < notes.length / 2, `${short.length} of ${notes.length}`);
    const onsets = E.judgeOnsets(tm);
    const W = E.hitWindowTicks(120);
    const judge = new E.RhythmJudge(onsets);
    const s = short[0];
    const r = judge.strike(s.midi, s.tick, { early: W, late: W });
    eq('5. a key that plays one says it is short, and where it ends', [r.kind, r.stacc, r.end], ['hit', true, s.endTick]);
    const long = notes.find(n => !n.stacc && n.tick > s.tick + 4 * Q);
    const r2 = judge.strike(long.midi, long.tick, { early: W, late: W });
    eq('5. …one that plays a note of full length does not', [r2.kind, r2.stacc, r2.end], ['hit', undefined, long.endTick]);
}

// ------------------------------------------------------------ 6. slurs
{
    const slurs = bolck.slurs ?? [];
    ok('6. Bolck Op. 23 No. 4 has its slurs', slurs.length >= 60, String(slurs.length));
    ok('6. …each from its first note to a later last one, inside the piece', slurs.every(s => s.end > s.start && s.start >= Q && s.end < bolck.totalTicks), '');
    const ticks = new Set(bolck.onsets.map(o => o.tick));
    ok('6. …both on notes of the score', slurs.every(s => ticks.has(s.start) && ticks.has(s.end)), '');
    ok('6. …in order', slurs.every((s, i) => i === 0 || s.start >= slurs[i - 1].start), '');
}

// ------------------------------------------------------------ 7. the rise and fall
{
    const D = E.D;
    const at = (tick, vel, kind = 'hit') => ({ tick, kind, vel });
    // A crescendo over two bars of quarter notes, each note jumping about its level by a few.
    const jitter = [3, -4, 2, -3, 4, -2, 3, -4];
    const rising = jitter.map((j, i) => at(i * Q, 40 + i * 8 + j));
    const [line] = D.velocityTrend(rising, Q, 8 * Q);
    eq('7. a line through the playing: a point for each moment played', line.length, rising.length);
    ok('7. …a crescendo, played unevenly, is a line that only rises', line.every((p, i) => i === 0 || p.vel > line[i - 1].vel), JSON.stringify(line.map(p => Math.round(p.vel))));
    const falling = D.velocityTrend(jitter.map((j, i) => at(i * Q, 100 - i * 8 + j)), Q, 8 * Q)[0];
    ok('7. …a diminuendo, one that only falls', falling.every((p, i) => i === 0 || p.vel < falling[i - 1].vel), JSON.stringify(falling.map(p => Math.round(p.vel))));
    eq('7. a chord is one moment, at the mean of its keys', D.velocityTrend([at(0, 40), at(2, 60), at(4, 80), at(Q, 60), at(Q + 1, 60)], 1, 8 * Q)[0], [{ tick: 0, vel: 60 }, { tick: Q, vel: 60 }]);
    eq('7. two bars with nothing played part the line', D.velocityTrend([at(0, 50), at(Q, 60), at(20 * Q, 70), at(21 * Q, 80)], Q, 8 * Q).map(l => l.length), [2, 2]);
    eq('7. …and so does a loop coming round', D.velocityTrend([at(0, 50), at(Q, 60), at(0, 70), at(Q, 80)], Q, 8 * Q).map(l => l.length), [2, 2]);
    eq('7. wrong keys and missed notes are not on the line; one note alone is no line', [D.velocityTrend([at(0, 50), at(Q, 120, 'wrong'), { tick: 2 * Q, kind: 'miss' }, at(3 * Q, 60)], Q, 8 * Q)[0].length, D.velocityTrend([at(0, 50)], Q, 8 * Q)], [2, []]);

    // What the score asks, as a line: flat between markings, sloping under a hairpin.
    const span = { start: 0, end: 16 * Q };
    const p = { tick: 0, level: D.DYNAMIC_LEVELS.p, label: 'p' }, f = { tick: 8 * Q, level: D.DYNAMIC_LEVELS.f, label: 'f' };
    const flat = D.askedContour([p, f], [], span);
    eq('7. markings alone: flat from each to the next', flat.map(sg => [sg.start, sg.end, sg.from, sg.to, sg.label]), [[0, 8 * Q, 49, 49, 'p'], [8 * Q, 16 * Q, 96, 96, 'f']]);
    const cresc = D.askedContour([p, f], [{ start: 4 * Q, end: 8 * Q, form: 'cres' }], span);
    eq('7. a crescendo into a louder marking: flat, then a slope up to it, then flat at it',
        cresc.map(sg => [sg.start, sg.end, sg.from, sg.to]), [[0, 4 * Q, 49, 49], [4 * Q, 8 * Q, 49, 96], [8 * Q, 16 * Q, 96, 96]]);
    eq('7. …the markings still printed where they stand', cresc.map(sg => sg.label ?? null), ['p', null, 'f']);
    const alone = D.askedContour([p], [{ start: 4 * Q, end: 8 * Q, form: 'dim' }], span);
    eq('7. a diminuendo with no marking after it: one step down, and it stays there', alone.map(sg => [sg.start, sg.end, sg.from, sg.to]), [[0, 4 * Q, 49, 49], [4 * Q, 8 * Q, 49, 33], [8 * Q, 16 * Q, 33, 33]]);
    const against = D.askedContour([p, { ...f, level: D.DYNAMIC_LEVELS.pp, label: 'pp' }], [{ start: 4 * Q, end: 8 * Q, form: 'cres' }], span);
    eq('7. a crescendo into a softer marking (a subito): one step up, then the marking', against.map(sg => [sg.from, sg.to]), [[49, 49], [49, 65], [33, 33]]);
    eq('7. a hairpin with no marking before it starts from the middle', D.askedContour([], [{ start: 0, end: 4 * Q, form: 'cres' }], span).map(sg => [sg.start, sg.end, sg.from, sg.to]), [[0, 4 * Q, 64, 80]]);
    ok('7. the line never leaves the range of a key', D.askedContour([{ tick: 0, level: 120, label: 'fff' }], [{ start: 0, end: 4 * Q, form: 'cres' }], span).every(sg => sg.to <= 127 && sg.from >= 1), '');

    // Read from a score: Bolck's study, with a crescendo written into its fourth bar (it has none of its own).
    const file = join(ROOT, 'public/piano/first_two_hand_exercises/169_Bolck_Oscar_-_Op_23_-_Nr_4.mei');
    const text = readFileSync(file, 'utf8');
    const bars = [...text.matchAll(/<measure\b[^>]*>/g)];
    // (The file's first measure is its count-in, so its fourth bar of music is the fifth measure.)
    const fourth = text.indexOf('</measure>', bars[4].index);
    const withHairpin = text.slice(0, fourth) + '<hairpin xml:id="test-hairpin" form="cres" staff="1" tstamp="1" tstamp2="1m+1"/>' + text.slice(fourth);
    const dom = new DOMParser().parseFromString(withHairpin, 'text/xml');
    E.expandRepeats(dom); E.ensureCountInMeasure(dom); E.ensureNoteIds(dom); E.completeTies(dom); E.removeInstrumentNames(dom);
    tk.loadData(dom.toString());
    const tm = E.extractTimemap(tk, dom);
    const starts = [...new Set(tm.measureTicks.values())].sort((a, b) => a - b);
    eq('7. a hairpin in the score: read, from the bar it opens in to the bar it closes in', tm.hairpins, [{ start: starts[4], end: starts[5], form: 'cres' }]);
    eq('7. …a score with none says nothing of them', bolck.hairpins, undefined);
    const drawn = D.askedContour(tm.dynamics, tm.hairpins, { start: starts[1], end: tm.totalTicks });
    const slope = drawn.find(sg => sg.from !== sg.to);
    eq('7. …and drawn as a slope from p up to the f that follows it', [slope.start, slope.end, slope.from, slope.to], [starts[4], starts[5], D.DYNAMIC_LEVELS.p, D.DYNAMIC_LEVELS.f]);
}

if (fails.length) {
    console.error(`✗ ${fails.length} of ${checks} checks failed:\n` + fails.map(f => '  ' + f).join('\n'));
    process.exit(1);
}
console.log(`✓ ${checks} checks passed`);
