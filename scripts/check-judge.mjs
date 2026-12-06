/**
 * Checks for Rhythm mode's judge (src/utils/rhythmJudge.ts): is a key a note
 * of the score, struck in time?
 *
 *   1. The window: the same stretch of time at every tempo, the same early as
 *      late, the games' own (src/games/judge.ts) — and a short note at a fast
 *      tempo, struck on time, is a hit.
 *   2. A chord counts once all its notes are in; one key of it does not.
 *   3. A key struck again for the same note is wrong; a key for a note still
 *      sounding after its window is wrong once, and the note is not missed too.
 *   4. A note nobody struck is missed when it ends — a short one, when its
 *      window closes.
 *   5. Fast repeated notes: each key goes to the nearest; a pad that bounces
 *      is one extra key and does not push the rest out of step.
 *   6. A jump (a seek, ↺, the piece starting again) makes no missed note, and
 *      what lies ahead can be played again.
 *   7. A loop: a key just ahead of the loop coming round plays its first
 *      note for the next time through; notes outside the loop are left alone.
 *   8. Real scores: a study played as written is all hits, chords and all;
 *      one key per chord no longer plays it; one hand plays its own staff;
 *      every note of a bundled drum chart has a key.
 *
 *   node scripts/check-judge.mjs        (npm run check:judge)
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
const outDir = mkdtempSync(join(tmpdir(), 'judge-'));
writeFileSync(join(outDir, 'entry.ts'), `
export * from ${JSON.stringify(join(ROOT, 'src/utils/rhythmJudge.ts'))};
export { PRESS } from ${JSON.stringify(join(ROOT, 'src/games/judge.ts'))};
export { countNotes } from ${JSON.stringify(join(ROOT, 'src/utils/sessionResults.ts'))};
export { drumScorePosition, inputScorePitch, GM_DRUM_MAP } from ${JSON.stringify(join(ROOT, 'src/utils/drumMap.ts'))};
export { drumLoopRange, drumScoreLoops } from ${JSON.stringify(join(ROOT, 'src/utils/drumGrid.ts'))};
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

/** Milliseconds as ticks at a tempo. */
const ms = (t, bpm = 120) => (t / 1000) * bpm * Q / 60;
/** A window, both sides, at a tempo. */
const win = (bpm = 120) => ({ early: E.hitWindowTicks(bpm), late: E.hitWindowTicks(bpm) });
const W = E.hitWindowTicks(120);
/** One key per onset, each note `length` ticks long. */
const line = (ticks, length, key = 60) => ticks.map(tick => ({ tick, keys: [{ key: typeof key === 'function' ? key(tick) : key, end: tick + length }] }));
const kinds = results => results.map(r => r.kind);

// ------------------------------------------------------------ 1. the window
{
    eq('1. the window is the games\' own for a strike that counts', E.HIT_WINDOW_SEC, E.PRESS.ok);
    ok('1. …170 ms, in ticks at ♩ = 120', Math.abs(W - ms(170)) < 1e-9, String(W));
    ok('1. the same stretch of time at every tempo', [40, 60, 120, 200].every(bpm => Math.abs(E.hitWindowTicks(bpm) / (bpm * Q / 60) - E.HIT_WINDOW_SEC) < 1e-12));

    const strikeAt = (offsetMs, bpm = 120, length = Q) => new E.RhythmJudge(line([Q], length)).strike(60, Q + ms(offsetMs, bpm), win(bpm));
    eq('1. on the note: a hit, nothing off, it completes — and where its note ends', strikeAt(0), { kind: 'hit', tick: Q, offset: 0, completes: true, end: 2 * Q });
    eq('1. 160 ms early: a hit', strikeAt(-160).kind, 'hit');
    eq('1. 160 ms late: a hit', strikeAt(160).kind, 'hit');
    eq('1. 180 ms early: wrong', strikeAt(-180).kind, 'wrong');
    eq('1. 180 ms late, the note still sounding: late, not a hit', strikeAt(180).kind, 'late');
    eq('1. 180 ms late, the note over: wrong', strikeAt(180, 120, ms(100)).kind, 'wrong');
    ok('1. a hit says how far off it was, in ticks: + late', Math.abs(strikeAt(50).offset - ms(50)) < 1e-9 && Math.abs(strikeAt(-50).offset + ms(50)) < 1e-9);
    for (const bpm of [40, 90, 160, 240]) {
        eq(`1. ♩ = ${bpm}: 160 ms either side is a hit, 180 ms is not`,
            [strikeAt(-160, bpm).kind, strikeAt(160, bpm).kind, strikeAt(-180, bpm).kind, strikeAt(180, bpm, ms(100, bpm)).kind],
            ['hit', 'hit', 'wrong', 'wrong']);
    }
    // What the old judge got wrong: a sixteenth at ♩ = 160, struck on time.
    const sixteenth = Q / 4;
    const fast = new E.RhythmJudge(line([Q, Q + sixteenth, Q + 2 * sixteenth], sixteenth, t => 60 + (t - Q) / sixteenth));
    eq('1. sixteenths at ♩ = 160, each struck on time: three hits',
        kinds([fast.strike(60, Q, win(160)), fast.strike(61, Q + sixteenth, win(160)), fast.strike(62, Q + 2 * sixteenth, win(160))]), ['hit', 'hit', 'hit']);
    eq('1. a key the score never asks for: wrong', new E.RhythmJudge(line([Q], Q)).strike(61, Q, win()).kind, 'wrong');
}

// ------------------------------------------------------------ 2. chords
{
    const chord = () => new E.RhythmJudge([{ tick: Q, keys: [60, 64, 67].map(key => ({ key, end: 2 * Q })) }]);
    let j = chord();
    eq('2. a chord: each key a hit, the last one completes it',
        [60, 64, 67].map(k => { const r = j.strike(k, Q, win()); return [r.kind, r.completes]; }), [['hit', false], ['hit', false], ['hit', true]]);
    eq('2. …and it is not missed', j.advance(3 * Q, W), []);

    j = chord();
    eq('2. one key of a chord: a hit, the chord not complete', [j.strike(60, Q, win()).kind, j.strike(60, Q, win()).completes], ['hit', undefined]);
    j = chord();
    j.strike(60, Q, win());
    eq('2. …and the chord is missed when it ends', [j.advance(2 * Q - 1, W), j.advance(2 * Q, W)], [[], [Q]]);

    j = chord();
    j.strike(60, Q, win()); j.strike(64, Q, win());
    eq('2. the third key late, the chord still sounding: late', j.strike(67, Q + ms(250), win()).kind, 'late');
    eq('2. …so every note was struck: not missed, though not complete', j.advance(3 * Q, W), []);

    // Two voices on one pitch are one key to strike.
    const tm = { onsets: [{ tick: Q, notes: [{ midi: 60, staff: 1, endTick: 2 * Q }, { midi: 60, staff: 2, endTick: 3 * Q }, { midi: 64, staff: 2, endTick: 2 * Q }] }] };
    eq('2. two notes of one pitch are one key, held as long as the longer', E.judgeOnsets(tm), [{ tick: Q, keys: [{ key: 60, end: 3 * Q }, { key: 64, end: 2 * Q }] }]);
    eq('2. one hand: only its staff\'s notes', E.judgeOnsets(tm, { staffInPlay: s => s === 1 }), [{ tick: Q, keys: [{ key: 60, end: 2 * Q }] }]);
    eq('2. a note with no key is left out, and a moment with none is not played', E.judgeOnsets(tm, { keyOf: () => undefined }), []);
}

// ------------------------------------------------------------ 3. extra and late keys
{
    let j = new E.RhythmJudge(line([Q], 4 * Q));
    eq('3. a held note struck again: the second key is wrong', kinds([j.strike(60, Q, win()), j.strike(60, Q + 10, win()), j.strike(60, 3 * Q, win())]), ['hit', 'wrong', 'wrong']);

    j = new E.RhythmJudge(line([Q], 4 * Q));
    eq('3. a note struck late while it sounds: late', j.strike(60, 2 * Q, win()), { kind: 'late', tick: Q });
    eq('3. …once: again is wrong', j.strike(60, 2 * Q + 20, win()).kind, 'wrong');
    eq('3. …and it is not counted as missed too', j.advance(6 * Q, W), []);

    j = new E.RhythmJudge(line([Q], Q));
    eq('3. a key before the window is wrong, and the note can still be played', kinds([j.strike(60, Q - ms(300), win()), j.strike(60, Q, win())]), ['wrong', 'hit']);
}

// ------------------------------------------------------------ 4. missed notes
{
    let j = new E.RhythmJudge(line([Q, 2 * Q], Q));
    eq('4. nothing is missed while a note sounds', j.advance(2 * Q - 1, W), []);
    eq('4. a note nobody struck is missed when it ends', j.advance(2 * Q, W), [Q]);
    eq('4. …once', j.advance(2 * Q + 10, W), []);
    eq('4. the next one in its turn', j.advance(3 * Q, W), [2 * Q]);

    // A note shorter than the window: its window is what closes.
    const short = Q / 8;
    j = new E.RhythmJudge(line([Q], short));
    eq('4. a note shorter than the window is not missed while it can still be struck', j.advance(Q + short + 1, W), []);
    eq('4. …and a key then is still a hit', j.strike(60, Q + short + 2, win()).kind, 'hit');
    j = new E.RhythmJudge(line([Q], short));
    eq('4. …missed once its window has closed', [j.advance(Q + W - 0.01, W), j.advance(Q + W, W)], [[], [Q]]);
}

// ------------------------------------------------------------ 5. fast repeated notes
{
    const step = Q / 4;                                          // sixteenths at ♩ = 120: 125 ms, less than the window
    const ticks = [0, 1, 2, 3, 4, 5, 6, 7].map(i => Q + i * step);
    let j = new E.RhythmJudge(line(ticks, step));
    const played = ticks.map(t => j.strike(60, t, win()));
    eq('5. eight sixteenths on one pad, each on time: eight hits', kinds(played), Array(8).fill('hit'));
    eq('5. …each for its own note', played.map(r => r.tick), ticks);

    j = new E.RhythmJudge(line(ticks, step));
    const bounced = [j.strike(60, ticks[0], win()), j.strike(60, ticks[0] + 10, win()), ...ticks.slice(1).map(t => j.strike(60, t, win()))];
    eq('5. a pad that bounces: one extra key', kinds(bounced), ['hit', 'wrong', ...Array(7).fill('hit')]);
    eq('5. …and the rest still land on their own notes', bounced.slice(2).map(r => [r.tick, r.offset]), ticks.slice(1).map(t => [t, 0]));

    j = new E.RhythmJudge(line(ticks, step));
    const dragging = ticks.map(t => j.strike(60, t + 15, win()));
    eq('5. a little late throughout: each key to its nearest note', dragging.map(r => [r.kind, r.tick, r.offset]), ticks.map(t => ['hit', t, 15]));

    // A run of different notes: each key finds its own.
    j = new E.RhythmJudge(line(ticks, step, t => 60 + (t - Q) / step));
    eq('5. a fast run, each note on time: all hits', kinds(ticks.map((t, i) => j.strike(60 + i, t, win()))), Array(8).fill('hit'));
}

// ------------------------------------------------------------ 6. jumps
{
    const ticks = [1, 2, 3, 4, 5, 6, 7, 8].map(i => i * Q);
    let j = new E.RhythmJudge(line(ticks, Q));
    j.jump(0, W);
    j.strike(60, Q, win());
    eq('6. played on from the start: the note let go by is missed', j.advance(3 * Q, W), [2 * Q]);
    j.jump(6 * Q, W);
    eq('6. a seek ahead: nothing it passed over is missed', j.advance(6 * Q + 10, W), []);
    eq('6. …and the notes from there are', j.advance(8 * Q, W), [6 * Q, 7 * Q]);
    j.jump(0, W);
    eq('6. back to the start: the first note can be played again', j.strike(60, Q, win()).kind, 'hit');
    eq('6. …and nothing behind the playhead is waited for', j.advance(Q + 10, W), []);

    j = new E.RhythmJudge(line(ticks, Q));
    j.jump(2 * Q + 10, W);
    eq('6. a jump to just after a note leaves it playable', j.strike(60, 2 * Q + 12, win()).kind, 'hit');
    j = new E.RhythmJudge(line(ticks, 4 * Q));
    j.jump(2 * Q + W + 5, W);
    eq('6. a jump into the middle of a long note: it is not waited for', [j.strike(60, 2 * Q + W + 6, win()).kind, j.advance(7 * Q, W).includes(2 * Q)], ['wrong', false]);
}

// ------------------------------------------------------------ 7. loops
{
    const ticks = [1, 2, 3, 4, 5, 6, 7, 8].map(i => i * Q);
    const loop = { start: 3 * Q, end: 7 * Q };
    let j = new E.RhythmJudge(line(ticks, Q));
    j.jump(loop.start, W);
    for (const t of [3, 4, 5, 6]) j.strike(60, t * Q, win(), loop);
    // The loop comes round; the player is 20 ticks ahead of its first beat.
    const early = j.strike(60, loop.end - 20, win(), loop);
    eq('7. a key just ahead of the loop coming round plays its first note', [early.kind, early.tick, early.offset], ['hit', loop.start, -20]);
    eq('7. …once', j.strike(60, loop.end - 10, win(), loop).kind, 'wrong');
    eq('7. the loop\'s last notes are settled before it starts again', j.advance(loop.end, W, loop), []);
    j.jump(loop.start + 3, W);
    eq('7. round again: its first note has had its key', [j.strike(60, loop.start + 4, win(), loop).kind, j.advance(4 * Q, W, loop)], ['wrong', []]);
    eq('7. …and the next is to be played', j.strike(60, 4 * Q, win(), loop).kind, 'hit');

    j = new E.RhythmJudge(line(ticks, Q));
    j.jump(loop.start, W);
    j.strike(60, 6 * Q, win(), loop);
    eq('7. a key further ahead of the loop\'s end than the window is not the first note\'s', j.strike(60, loop.end - W - 30, win(), loop).kind, 'wrong');
    eq('7. notes before the loop are not waited for', j.advance(loop.start + 10, W, loop), []);
    eq('7. …nor matched: a key just before the loop\'s start', new E.RhythmJudge(line([loop.start - 10, loop.start + Q], Q)).strike(60, loop.start, win(), loop).kind, 'wrong');
    eq('7. a note past the loop\'s end is not matched from inside it', new E.RhythmJudge(line([loop.end + 10], Q)).strike(60, loop.end - 5, win(), loop).kind, 'wrong');

    j = new E.RhythmJudge(line(ticks, Q));
    j.jump(loop.start, W);
    eq('7. a pass with nothing played: every note of the loop missed, none outside it',
        [...j.advance(loop.end - 1, W, loop), ...j.advance(loop.end, W, loop)], [3 * Q, 4 * Q, 5 * Q, 6 * Q]);

    // A drum pattern comes round to its first bar, after the one-beat count-in.
    const total = Q + 4 * Q;
    const pattern = { start: Q, end: total };
    j = new E.RhythmJudge(line([Q, 2 * Q, 3 * Q, 4 * Q], Q, 36));
    j.jump(0, W);
    const ahead = j.strike(36, total - 10, win(), pattern);
    eq('7. a drum pattern: a kick just ahead of its coming round is the first beat\'s, marked as struck ahead', [ahead.kind, ahead.tick, ahead.ahead], ['hit', Q, true]);
    j.jump(Q, W);
    eq('7. …and it is kept: the first beat is not missed in the pass that follows', j.advance(2 * Q - 1, W, pattern), []);
    eq('7. …a kick just ahead of the first beat, from the count-in, plays it too (another pattern)', new E.RhythmJudge(line([Q], Q, 36)).strike(36, Q - 20, win(), pattern).kind, 'hit');
}

// ------------------------------------------------------------ 8. real scores
const tk = new VerovioToolkit(await createVerovioModule());
tk.setOptions({ header: 'none', footer: 'none', breaks: 'none' });
function load(file) {
    const dom = new DOMParser().parseFromString(readFileSync(join(ROOT, file), 'utf8'), 'text/xml');
    E.expandRepeats(dom); E.ensureCountInMeasure(dom); E.ensureNoteIds(dom); E.completeTies(dom); E.removeInstrumentNames(dom);
    tk.loadData(dom.toString());
    return E.extractTimemap(tk, dom);
}
/** Play `keys` (tick, key) through a judge as the app does: the time told, then the key. */
function perform(onsets, keys, { bpm = 120, total, loop = null } = {}) {
    const judge = new E.RhythmJudge(onsets);
    const late = E.hitWindowTicks(bpm);
    const out = { hits: 0, completes: 0, lates: 0, wrongs: 0, misses: 0, offsets: [] };
    judge.jump(0, late);
    for (const k of [...keys].sort((a, b) => a.tick - b.tick)) {
        out.misses += judge.advance(k.tick, late, loop).length;
        const r = judge.strike(k.key, k.tick, { early: late, late }, loop);
        if (r.kind === 'hit') { out.hits++; out.offsets.push(r.offset); if (r.completes) out.completes++; }
        else if (r.kind === 'late') out.lates++;
        else out.wrongs++;
    }
    out.misses += judge.advance(total, late, loop).length;
    return out;
}
{
    const tm = load('public/piano/first_two_hand_exercises/001_Czerny_Carl_-_Op_824_-_Nr_1.mei');
    const onsets = E.judgeOnsets(tm);
    const allKeys = onsets.flatMap(o => o.keys.map(k => ({ tick: o.tick, key: k.key })));
    const chords = onsets.filter(o => o.keys.length > 1).length;
    eq('8. as many moments to play as the results count', onsets.length, E.countNotes(tm));
    ok('8. the study has chords', chords > 0, String(chords));

    const clean = perform(onsets, allKeys, { total: tm.totalTicks });
    eq('8. played as written: every key a hit, every moment complete, nothing wrong or missed',
        [clean.hits, clean.completes, clean.lates, clean.wrongs, clean.misses], [allKeys.length, onsets.length, 0, 0, 0]);

    const oneEach = perform(onsets, onsets.map(o => ({ tick: o.tick, key: o.keys[0].key })), { total: tm.totalTicks });
    eq('8. one key of each chord: only the single notes are complete, the chords are missed',
        [oneEach.completes, oneEach.misses, oneEach.wrongs], [onsets.length - chords, chords, 0]);

    for (const bpm of [60, 120, 200]) {
        const lateBy = (t) => perform(onsets, allKeys.map(k => ({ ...k, tick: k.tick + ms(t, bpm) })), { bpm, total: tm.totalTicks });
        const near = lateBy(100), far = lateBy(250);
        eq(`8. ♩ = ${bpm}: 100 ms late throughout is still all hits`, [near.hits, near.misses], [allKeys.length, 0]);
        ok(`8. …and they are told so: +${Math.round(ms(100, bpm))} ticks each`, near.offsets.every(o => Math.abs(o - ms(100, bpm)) < 1e-6));
        eq(`8. ♩ = ${bpm}: 250 ms late throughout is no hit at all`, far.hits, 0);
        eq(`8. …each note wrong once, not also missed (${far.lates} late while sounding)`, far.lates + far.wrongs + far.hits, allKeys.length);
    }

    const right = E.judgeOnsets(tm, { staffInPlay: s => s === 1 });
    const left = E.judgeOnsets(tm, { staffInPlay: s => s === 2 });
    eq('8. one hand: its own staff\'s moments, as the results count them', [right.length, left.length], [E.countNotes(tm, s => s === 1), E.countNotes(tm, s => s === 2)]);
    const leftKeys = left.flatMap(o => o.keys.map(k => ({ tick: o.tick, key: k.key })));
    const rightOnly = perform(right, leftKeys, { total: tm.totalTicks });
    ok('8. the right hand alone: the left hand\'s keys play nothing of it', rightOnly.completes < right.length && rightOnly.misses > 0, JSON.stringify(rightOnly));
}
{
    // A bundled drum chart: every note has a key (where its voice is notated), and the General MIDI pads play it.
    const list = JSON.parse(readFileSync(join(ROOT, 'public/drums_files.json'), 'utf8'));
    const first = list[0];
    const tm = load(`public/${first.path}/${first.name}`);
    const keyOf = n => E.drumScorePosition(n.midi, n.head);
    const onsets = E.judgeOnsets(tm, { keyOf });
    eq(`8. drums (${first.name}): every moment of the chart can be played`, onsets.length, tm.onsets.length);
    const round = E.drumLoopRange(tm);
    ok('8. …and it loops, from its first bar to its end', E.drumScoreLoops(tm) && !!round && onsets[0].tick >= round.start && round.end === tm.totalTicks, JSON.stringify(round));
    // The pad for each key: the General MIDI note the pad map notates there.
    const padFor = key => Number(Object.keys(E.GM_DRUM_MAP).find(note => E.inputScorePitch(E.GM_DRUM_MAP, Number(note)) === key));
    const keys = onsets.flatMap(o => o.keys.map(k => ({ tick: o.tick, key: E.inputScorePitch(E.GM_DRUM_MAP, padFor(k.key)) })));
    ok('8. …every key has a General MIDI pad', keys.every(k => Number.isFinite(k.key)));
    const played = perform(onsets, keys, { total: tm.totalTicks, loop: round });
    eq('8. …played on the pads as written: all complete', [played.completes, played.wrongs, played.misses], [onsets.length, 0, 0]);
}

if (fails.length) {
    console.error(`✗ ${fails.length} of ${checks} checks failed:\n` + fails.map(f => '  ' + f).join('\n'));
    process.exit(1);
}
console.log(`✓ ${checks} checks passed`);
