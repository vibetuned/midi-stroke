/**
 * Checks for the results at the end of a piece (src/components/SessionResults.tsx):
 * the session as it is played (src/utils/sessionLog.ts) and what is made of
 * it (src/utils/sessionResults.ts).
 *
 *   1. The log: events kept in order, time counted only while playing, both
 *      cleared together — and still counting after a clear mid-play.
 *   2. The record, made from the log alone: missed notes told apart from
 *      wrong keys, precision out of the notes to play, accuracy as the header
 *      shows it, the hits' timing in ms — at one tempo and across a tempo
 *      change — how close each was, the notes let go; and the end of a
 *      session: the judge asked first, the session set aside, the next one
 *      starting from nothing.
 *   3. The notes to play on a real score: a chord is one, and one hand plays
 *      only its own staff's.
 *   4. The history: the newest kept past fifty; this session against the
 *      last and the best.
 *   5. The wave on a real score: a session played exactly on its notes puts
 *      every note on a beat in a trough, starting after the count-in.
 *   6. What is remembered between visits (src/utils/remembered.ts): the
 *      keyboard's range, the mode, the hands, the piece last played, the
 *      saxophone controller's octave — written and read back, and anything
 *      that is not what was written read as the default.
 *   7. The saxophone's breath (src/utils/breath.ts): kept and set aside with
 *      the session; a wait is one sample; a level held is a flat line and a
 *      change a step; a jump starts a new line; the count-in is left out.
 *
 *   node scripts/check-session.mjs        (npm run check:session)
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
const outDir = mkdtempSync(join(tmpdir(), 'session-'));
writeFileSync(join(outDir, 'entry.ts'), `
export * from ${JSON.stringify(join(ROOT, 'src/utils/sessionLog.ts'))};
export * from ${JSON.stringify(join(ROOT, 'src/utils/sessionResults.ts'))};
export { beatsAt, swingAt, pulseTicksOf } from ${JSON.stringify(join(ROOT, 'src/utils/metronomeBeat.ts'))};
export { musicStartOf } from ${JSON.stringify(join(ROOT, 'src/utils/countdown.ts'))};
export { extractTimemap, TONE_PPQ } from ${JSON.stringify(join(ROOT, 'src/utils/timemap.ts'))};
export { completeTies, ensureCountInMeasure, ensureNoteIds, removeInstrumentNames } from ${JSON.stringify(join(ROOT, 'src/utils/mei.ts'))};
export { expandRepeats } from ${JSON.stringify(join(ROOT, 'src/utils/expandRepeats.ts'))};
export * as R from ${JSON.stringify(join(ROOT, 'src/utils/remembered.ts'))};
export * as LS from ${JSON.stringify(join(ROOT, 'src/utils/localScores.ts'))};
export * as B from ${JSON.stringify(join(ROOT, 'src/utils/breath.ts'))};
`);
// countdown.ts (musicStartOf) imports Tone, which the checks never run: a stand-in.
writeFileSync(join(outDir, 'tone.mjs'), 'export const now = () => 0; export const immediate = () => 0; export class MembraneSynth {}');
await build({ entryPoints: [join(outDir, 'entry.ts')], bundle: true, format: 'esm', outfile: join(outDir, 'b.mjs'), logLevel: 'warning', alias: { tone: join(outDir, 'tone.mjs') } });
const E = await import(pathToFileURL(join(outDir, 'b.mjs')).href);
rmSync(outDir, { recursive: true, force: true });

const fails = [];
let checks = 0;
const ok = (label, cond, detail = '') => { checks++; if (!cond) fails.push(`${label}${detail ? ': ' + detail : ''}`); };
const eq = (label, got, want) => ok(label, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
const Q = E.TONE_PPQ;

// ------------------------------------------------------------ 1. the log
{
    E.clearSessionLog(0);
    E.sessionPlaying(false, 0);
    E.clearSessionLog(0);
    E.logSessionEvent({ tick: 10, kind: 'hit', offset: 2 });
    E.logSessionEvent({ tick: 20, kind: 'wrong' });
    E.logSessionEvent({ tick: 30, kind: 'miss' });
    eq('1. events kept in the order they happened', E.sessionEvents().map(e => e.kind), ['hit', 'wrong', 'miss']);
    E.sessionPlaying(true, 1000);
    E.sessionPlaying(true, 1500);              // again: still the same stretch
    E.sessionPlaying(false, 3000);
    E.sessionPlaying(false, 3500);             // again: nothing more
    E.sessionPlaying(true, 10000);             // a pause of 6.5 s, not counted
    eq('1. time is counted while playing, pauses left out', E.sessionPlayedMs(10500), 2500);
    E.clearSessionLog(11000);
    eq('1. a clear empties the events', E.sessionEvents().length, 0);
    eq('1. …and the time, still counting if it is playing', E.sessionPlayedMs(12000), 1000);
    E.sessionPlaying(false, 12000);
    E.clearSessionLog(13000);
    eq('1. a clear while paused starts from nothing', E.sessionPlayedMs(20000), 0);
}

// ------------------------------------------------------------ 2. the record
{
    const msPerTick120 = 60000 / (120 * Q);
    const events = [
        { tick: 192, kind: 'hit', offset: 0, scored: true },
        { tick: 384, kind: 'hit', offset: Math.round(20 / msPerTick120), scored: true },     // ~20 ms late
        { tick: 576, kind: 'hit', offset: -Math.round(20 / msPerTick120), scored: true },    // ~20 ms early
        { tick: 600, kind: 'wrong' },
        { tick: 768, kind: 'miss' },
        { tick: 960, kind: 'miss' },
    ];
    const t = { at: 1, notes: 6, bpm: 120, playedMs: 4321.4 };
    const r = E.summarizeSession(t, events);
    eq('2. the record is counted from the events alone', [r.correct, r.wrongs, r.misses, r.maxCombo], [3, 1, 2, 3]);
    eq('2. precision: right first time out of the notes to play', r.precision, 0.5);
    eq('2. accuracy: right out of right, wrong and missed, as the header shows', r.accuracy, 0.5);
    eq('2. the time played, in whole ms', r.playedMs, 4321);
    ok('2. timing: early and late cancel in the mean', Math.abs(r.timing.meanMs) <= 1, JSON.stringify(r.timing));
    ok('2. …and show in the spread (~16 ms)', Math.abs(r.timing.spreadMs - 16) <= 1, JSON.stringify(r.timing));
    const late = E.timingOf([0, 1, 2].map(i => ({ tick: i * Q, kind: 'hit', offset: 19.2 })), 120);   // a tenth of a beat
    eq('2. a tenth of a beat late at ♩ = 120 is 50 ms late', late, { meanMs: 50, spreadMs: 0 });
    const changing = E.timingOf([0, 1, 2].map(i => ({ tick: i * 4 * Q, kind: 'hit', offset: 19.2 })), tick => tick < 4 * Q ? 120 : 60);
    eq('2. at the tempo of each note: 50 ms at ♩ = 120, 100 ms at ♩ = 60', changing.meanMs, Math.round((50 + 100 + 100) / 3));
    eq('2. no timing with fewer than three timed hits', E.timingOf(events.slice(0, 2), 120), null);
    eq('2. practice hits carry no offset, so no timing', E.summarizeSession(t, [{ tick: 1, kind: 'hit' }, { tick: 2, kind: 'hit' }, { tick: 3, kind: 'hit' }]).timing, undefined);
    // A practice answer says how hard it was struck, for the results to draw: nothing is judged from it.
    eq('2. how hard an answer was struck: one key, its velocity', E.struck([80]), { vel: 80 });
    eq('2. …a chord, the mean, and each key', E.struck([60, 100, 80]), { vel: 80, vels: [60, 100, 80] });
    eq('2. …nothing held, nothing said', E.struck([]), {});
    eq('2. a dot a key: a chord\'s keys, one key\'s, none', [E.keyVelocities({ tick: 0, kind: 'hit', ...E.struck([60, 100]) }), E.keyVelocities({ tick: 0, kind: 'wrong', vel: 70 }), E.keyVelocities({ tick: 0, kind: 'miss' })], [[60, 100], [70], []]);
    const answers = [[40], [60, 100], [90], [110, 120], [30], [75]].map((keys, i) => ({ tick: i * Q, kind: 'hit', scored: i !== 2, keys }));
    const practised = withVel => [...answers.map(({ keys, ...e }) => ({ ...e, ...(withVel ? E.struck(keys) : {}) })), { tick: 6 * Q, kind: 'wrong', vel: 64 }];
    eq('2. a practice session\'s record is the same whether or not its answers say how hard', E.summarizeSession(t, practised(true)), E.summarizeSession(t, practised(false)));
    eq('2. …and has no dynamics judged: nothing is asked of a practice answer', E.summarizeSession(t, practised(true)).dynamics, undefined);
    const many = Array.from({ length: 9 }, (_, i) => ({ tick: i, kind: 'hit', scored: true }));
    eq('2. precision never above 100%', E.summarizeSession(t, many).precision, 1);
    eq('2. nothing to play: 0, not NaN', [E.summarizeSession({ ...t, notes: 0 }, []).precision, E.summarizeSession({ ...t, notes: 0 }, []).accuracy], [0, 0]);

    // A chord: each key is a hit, the one that completes it scores; a wrong key or a missed note ends a run.
    const c = E.countSession([
        { tick: 1, kind: 'hit' }, { tick: 1, kind: 'hit' }, { tick: 1, kind: 'hit', scored: true },
        { tick: 2, kind: 'hit', scored: true }, { tick: 3, kind: 'wrong' },
        { tick: 4, kind: 'hit', scored: true }, { tick: 5, kind: 'miss' }, { tick: 6, kind: 'hit' },
    ]);
    eq('2. a chord of three is three hits and one note right; a run ends at a wrong key or a missed note',
        [c.correct, c.score, c.wrongs, c.misses, c.maxCombo], [6, 3, 1, 1, 4]);

    // How close: the games' windows (50, 100, 170 ms).
    const at = ms => ({ tick: 0, kind: 'hit', offset: ms / msPerTick120 });
    eq('2. grades by the games\' windows: perfect to 50 ms, good to 100, ok beyond',
        E.gradesOf([at(0), at(-49), at(51), at(99), at(-101), at(169)], 120), { perfect: 2, good: 2, ok: 2 });
    eq('2. no grades with nothing timed (practice)', E.gradesOf([{ tick: 1, kind: 'hit' }], 120), null);

    // Letting go: a quarter at ♩ = 120 lasts 500 ms.
    const let_ = (ms, length = Q) => ({ tick: 2 * Q, offset: ms / msPerTick120, length });
    eq('2. how early a note may be let go: the games\' window, never more than half the note', [E.releaseToleranceMs(500), E.releaseToleranceMs(125), E.releaseToleranceMs(2000)], [210, 62.5, 210]);
    eq('2. notes let go: held when to within the window of their end — late is held',
        E.releaseOf([let_(0), let_(-200), let_(-260), let_(300)], 120), { held: 3, of: 4, meanMs: -40 });
    eq('2. a sixteenth let go 80 ms early was not held', E.releaseOf([let_(-80, Q / 4), let_(-50, Q / 4), let_(0, Q / 4)], 120).held, 2);
    eq('2. too few notes let go to say', E.releaseOf([let_(0), let_(0)], 120), null);
    eq('2. the record carries grades and releases when there are some',
        [!!E.summarizeSession(t, events, [let_(0), let_(0), let_(0)]).release, !!r.grades, r.release], [true, true, undefined]);

    // The session set aside at its end, and the next one starting from nothing.
    E.clearSessionLog(0);
    E.sessionPlaying(true, 0);
    E.logSessionEvent({ tick: 1, kind: 'hit', scored: true });
    E.logSessionRelease({ tick: 2, offset: 0, length: 1 });
    let asked = 0;
    const stop = E.onSessionEnding(() => { asked++; E.logSessionEvent({ tick: 9, kind: 'miss' }); });
    E.settleSession();
    const done = E.finishSession(4000);
    E.logSessionEvent({ tick: 5, kind: 'wrong' });
    eq('2. the end of a piece: the judge is asked first, and what it says is in the session',
        [asked, done.events.map(e => e.kind), done.releases.length, done.playedMs], [1, ['hit', 'miss'], 1, 4000]);
    eq('2. …what comes after belongs to the next session, its time counted from there', [E.sessionEvents().map(e => e.kind), E.sessionPlayedMs(5000)], [['wrong'], 1000]);
    eq('2. …and the finished one is taken once', [E.takeFinishedSession() === done, E.takeFinishedSession()], [true, null]);
    stop();
    E.settleSession();
    eq('2. no longer asked once it has stopped listening', asked, 1);
    E.sessionPlaying(false, 6000);
    E.clearSessionLog(6000);
}

// ------------------------------------------------------------ 3. the notes to play
const tk = new VerovioToolkit(await createVerovioModule());
tk.setOptions({ header: 'none', footer: 'none', breaks: 'none' });
function load(file) {
    const dom = new DOMParser().parseFromString(readFileSync(join(ROOT, file), 'utf8'), 'text/xml');
    E.expandRepeats(dom); E.ensureCountInMeasure(dom); E.ensureNoteIds(dom); E.completeTies(dom); E.removeInstrumentNames(dom);
    tk.loadData(dom.toString());
    return E.extractTimemap(tk, dom);
}
const czerny = load('public/piano/first_two_hand_exercises/001_Czerny_Carl_-_Op_824_-_Nr_1.mei');
{
    const both = E.countNotes(czerny);
    const right = E.countNotes(czerny, s => s === 1);
    const left = E.countNotes(czerny, s => s === 2);
    eq('3. both hands: every moment with a note, a chord as one', both, czerny.onsets.length);
    ok('3. one hand: only its own staff\'s moments', right > 0 && left > 0 && right <= both && left <= both && right + left >= both, `right ${right}, left ${left}, both ${both}`);
    const chordMoments = czerny.onsets.filter(o => o.notes.length > 1).length;
    ok('3. the study has chords (so the count means something)', chordMoments > 0, String(chordMoments));
}

// ------------------------------------------------------------ 4. the history
{
    const rec = (i, p = i / 100) => ({ at: i, precision: p, accuracy: p, notes: 10, correct: 0, wrongs: 0, misses: 0, maxCombo: 0, bpm: 120, playedMs: 0 });
    let h;
    for (let i = 1; i <= 60; i++) h = E.appendHistory(h, rec(i));
    eq(`4. the newest ${E.HISTORY_MAX} are kept, oldest first`, [h.length, h[0].at, h[h.length - 1].at], [E.HISTORY_MAX, 11, 60]);
    const first = E.compareSessions([], rec(1, 0.7));
    eq('4. the first time: nothing to compare with', [first.last, first.best, first.delta, first.personalBest], [null, null, null, false]);
    const prev = [rec(1, 0.6), rec(2, 0.9), rec(3, 0.8)];
    const better = E.compareSessions(prev, rec(4, 0.86));
    eq('4. against the last session, in points', better.delta, 6);
    eq('4. …and the best before', [better.best, better.personalBest], [0.9, false]);
    eq('4. a new best', E.compareSessions(prev, rec(4, 0.95)).personalBest, true);
    eq('4. equalling the best is not a new one', E.compareSessions(prev, rec(4, 0.9)).personalBest, false);
    eq('4. worse than last time', E.compareSessions(prev, rec(4, 0.75)).delta, -5);
}

// ------------------------------------------------------------ 5. the wave, on a real score
{
    const span = E.musicSpan(czerny);
    eq('5. the wave starts after the count-in, where the music does', span.start, E.musicStartOf(czerny));
    eq('5. …and ends with the piece', span.end, czerny.totalTicks);
    const beatTicks = E.pulseTicksOf(czerny.meter, 120);
    // A session played exactly on the notes, as useGameLogic logs it.
    const events = czerny.onsets.map(o => ({ tick: o.tick, kind: 'hit', offset: 0, scored: true }));
    const onBeat = events.filter(e => Math.abs(E.beatsAt(span.bars, beatTicks, e.tick) % 1) < 1e-9);
    const inTrough = onBeat.filter(e => Math.abs(E.swingAt(E.beatsAt(span.bars, beatTicks, e.tick)) - 1) < 1e-9);
    ok('5. most of the study\'s notes are on a beat (so the check means something)', onBeat.length > events.length / 2, `${onBeat.length} of ${events.length}`);
    eq('5. every note on a beat, played on it, is in a trough', inTrough.length, onBeat.length);
    ok('5. none of them before the music starts', events.every(e => e.tick >= span.start), '');
    const r = E.summarizeSession({ at: 0, notes: E.countNotes(czerny), bpm: 120, playedMs: 0 }, events);
    eq('5. played exactly: 100%, on time', [r.precision, r.accuracy, r.timing.meanMs, r.timing.spreadMs], [1, 1, 0, 0]);
}

// ------------------------------------------------------------ a file opened for the session
{
    const LS = E.LS;
    const key = LS.keepLocalScore('My Tune.mei', '<mei/>');
    eq('a file opened for the session is kept under its own name', [key, LS.localScoreText(key), LS.localScoreText('local:Other.mei')], ['local:My Tune.mei', '<mei/>', null]);
    eq('…opened again under the same name, it is the new one', [LS.keepLocalScore('My Tune.mei', '<mei n="2"/>'), LS.localScoreText(key)], [key, '<mei n="2"/>']);
    eq('a song\'s name: the file\'s, whatever it is opened by', ['local:My Tune.mei', 'piano/set/001_Czerny.mei', 'opfs:piano/mine/Tune.mei', 'scale:C-major'].map(LS.songFileName), ['My Tune.mei', '001_Czerny.mei', 'Tune.mei', 'scale:C-major']);
    eq('for the session only: a local file, and the old blob address — not a library piece', ['local:a.mei', 'blob:http://x/1', 'piano/set/a.mei', 'opfs:piano/mine/a.mei'].map(LS.isSessionSong), [true, true, false, false]);
}

// ------------------------------------------------------------ the words
eq('formatPlayed', [E.formatPlayed(0), E.formatPlayed(61_400), E.formatPlayed(151_000)], ['0:00', '1:01', '2:31']);
eq('describeTiming', [E.describeTiming(4), E.describeTiming(-9), E.describeTiming(18), E.describeTiming(-12)], ['on time', 'on time', '18 ms late', '12 ms early']);

// ------------------------------------------------------------ 6. what is remembered
{
    const R = E.R;
    // A device's storage, for the checks: Node has none worth the name.
    const kept = new Map();
    const storage = { getItem: k => (kept.has(k) ? kept.get(k) : null), setItem: (k, v) => { kept.set(k, String(v)); }, removeItem: k => { kept.delete(k); } };
    Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true });

    eq('6. nothing kept: no range, Rhythm, both hands, no piece, the TravelSax\'s octave',
        [R.rememberedPianoRange(), R.rememberedMode('piano'), R.rememberedHand(), R.rememberedSong('piano'), R.rememberedSaxoTranspose()],
        [null, 'standard', 'both', null, R.SAXO_INPUT_TRANSPOSE_SEMITONES]);
    eq('6. the TravelSax sends the octave below the staff', R.SAXO_INPUT_TRANSPOSE_SEMITONES, 12);

    R.rememberPianoRange({ min: 21, max: 108 });
    eq('6. the keyboard\'s range is read back', R.rememberedPianoRange(), { min: 21, max: 108 });
    R.rememberPianoRange(null);
    eq('6. …and forgotten when asked (Recalibrate)', [R.rememberedPianoRange(), kept.size], [null, 0]);
    eq('6. a range is two MIDI notes, the lower first — anything else is no range',
        ['{"min":21,"max":108}', '{"min":108,"max":21}', '{"min":60,"max":60}', '{"min":-1,"max":60}', '{"min":0,"max":128}', '{"min":"21","max":108}', '{"min":21.5,"max":108}', '[21,108]', 'null', 'not json', '', null].map(R.parseKeyRange),
        [{ min: 21, max: 108 }, null, null, null, null, null, null, null, null, null, null, null]);

    R.rememberMode('piano', 'practice');
    eq('6. the mode is kept per instrument', [R.rememberedMode('piano'), R.rememberedMode('saxo')], ['practice', 'standard']);
    R.rememberMode('piano', 'ear');
    eq('6. By ear is not where an instrument opens: the mode before it stays', R.rememberedMode('piano'), 'practice');
    kept.set('midi-stroke-mode-piano', 'ear');
    eq('6. …even if it were written', R.rememberedMode('piano'), 'standard');

    R.rememberHand('left');
    eq('6. the hands are read back', R.rememberedHand(), 'left');
    kept.set('midi-stroke-hand', 'feet');
    eq('6. …and anything else is both', R.rememberedHand(), 'both');

    const songs = {
        'piano/first_two_hand_exercises/001_Czerny_Carl_-_Op_824_-_Nr_1.mei': true,
        'opfs:piano/My_pieces/tune.mei': true,
        'scale:C:major:parallel': true, 'sax:Bb:bebop': true, 'drums:e=euclid': true, 'lick:10:c': true, 'groove:drummer1/session1/1': true,
        'blob:http://localhost/1b2c': false, 'local:Tune.mei': false, 'data:application/xml;base64,AAAA': false, 'https://192.168.1.2:3001/api/piano/files/a/b.mei': false, 'http://localhost:3001/api/piano/files/a/b.mei': false, '': false,
    };
    eq('6. a piece is remembered when its key opens it again another day: not a local file, nor a score server\'s',
        Object.keys(songs).map(R.canRememberSong), Object.values(songs));
    R.rememberSong('piano', 'piano/a/b.mei');
    R.rememberSong('piano', 'blob:http://localhost/1b2c');
    eq('6. a local file does not replace the piece remembered', R.rememberedSong('piano'), 'piano/a/b.mei');
    eq('6. …which is the instrument\'s own', R.rememberedSong('drums'), null);
    kept.set('midi-stroke-last-song-piano', 'https://example.org/x.mei');
    eq('6. a server\'s piece found in storage is not offered', R.rememberedSong('piano'), null);

    R.rememberSaxoTranspose(0);
    eq('6. the controller\'s octave is read back', R.rememberedSaxoTranspose(), 0);
    R.rememberSaxoTranspose(-12);
    eq('6. …an octave above too', R.rememberedSaxoTranspose(), -12);
    R.rememberSaxoTranspose(R.SAXO_INPUT_TRANSPOSE_SEMITONES);
    eq('6. the default is not written down', kept.has('midi-stroke-saxo-input-transpose'), false);
    for (const junk of ['7', 'abc', '', '24']) {
        kept.set('midi-stroke-saxo-input-transpose', junk);
        eq(`6. "${junk}" is not an octave: the default`, R.rememberedSaxoTranspose(), R.SAXO_INPUT_TRANSPOSE_SEMITONES);
    }
    eq('6. the octaves offered: below, as written, above', [...R.SAXO_INPUT_TRANSPOSES], [12, 0, -12]);
    eq('6. the saxophone\'s notation sizes offered: full, and three quarters of it', [[...R.SAXO_NOTATION_SIZES], R.SAXO_NOTATION_SIZE_KEY], [['100', '75'], 'midi-stroke-saxo-notation-size']);
    eq('6. …three quarters until one is chosen, and that is one of those offered', [R.SAXO_NOTATION_SIZE_DEFAULT, R.SAXO_NOTATION_SIZES.includes(R.SAXO_NOTATION_SIZE_DEFAULT)], ['75', true]);

    // Storage that refuses (private mode): nothing thrown, the defaults.
    Object.defineProperty(globalThis, 'localStorage', { value: { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } }, configurable: true, writable: true });
    let threw = false;
    try { R.rememberPianoRange({ min: 1, max: 2 }); R.rememberMode('piano', 'practice'); R.rememberHand('left'); R.rememberSong('piano', 'a/b.mei'); R.rememberSaxoTranspose(0); } catch { threw = true; }
    eq('6. storage that refuses: nothing is thrown, and the defaults are read',
        [threw, R.rememberedPianoRange(), R.rememberedMode('piano'), R.rememberedHand(), R.rememberedSong('piano'), R.rememberedSaxoTranspose()],
        [false, null, 'standard', 'both', null, 12]);
}

// ------------------------------------------------------------ 7. the saxophone's breath
{
    const { B } = E;
    const near = (label, got, want, by = 1e-6) => ok(label, got.length === want.length && got.every((g, i) => Math.abs(g - want[i]) <= by), `got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);

    // In the log: kept with the session, emptied with it, set aside with it.
    E.sessionPlaying(false, 0);
    E.clearSessionLog(0);
    E.takeFinishedSession();
    E.logSessionBreath({ tick: 0, level: 0, fresh: true });
    E.logSessionBreath({ tick: 100, level: 60 });
    eq('7. the breath is kept in the order it came', E.sessionBreath().map(s => s.level), [0, 60]);
    E.clearSessionLog(0);
    eq('7. a clear empties it', E.sessionBreath().length, 0);
    E.logSessionBreath({ tick: 5, level: 40, fresh: true });
    E.logSessionBreath({ tick: 50, level: 80 });
    const done = E.finishSession(0);
    eq('7. the end of a session sets it aside with the events', done.breath, [{ tick: 5, level: 40, fresh: true }, { tick: 50, level: 80 }]);
    eq('7. …and the next session starts with none', E.sessionBreath().length, 0);
    E.logSessionBreath({ tick: 1, level: 9, fresh: true });
    eq('7. …and what comes after is not the finished session\'s', [done.breath.length, E.takeFinishedSession().breath.length], [2, 2]);
    E.clearSessionLog(0);

    // A wait: the music stands still, and everything blown in it is one sample.
    const wait = [];
    for (const s of [{ tick: 0, level: 0, fresh: true }, { tick: 192, level: 90 }, { tick: 384, level: 0 }, { tick: 384, level: 0 }, { tick: 384.2, level: 30 }, { tick: 384, level: 70 }, { tick: 480, level: 110 }]) B.addBreath(wait, s);
    eq('7. everything blown while the music waits is one sample: the level it moved on at', wait, [{ tick: 0, level: 0, fresh: true }, { tick: 192, level: 90 }, { tick: 384, level: 70 }, { tick: 480, level: 110 }]);
    // Practice runs a moment past the note it waits at and is put back on it: what was kept past it goes.
    const back = [];
    for (const s of [{ tick: 0, level: 0, fresh: true }, { tick: 380, level: 88 }, { tick: 386, level: 90 }, { tick: 391, level: 89 }, { tick: 393.4, level: 91 }, { tick: 384, level: 90 }, { tick: 384, level: 0 }, { tick: 384, level: 70 }, { tick: 388, level: 71 }, { tick: 400, level: 69 }]) B.addBreath(back, s);
    eq('7. the music put back a little: what was kept past there goes, and the note has its one sample', back, [{ tick: 0, level: 0, fresh: true }, { tick: 380, level: 88 }, { tick: 384, level: 70 }, { tick: 388, level: 71 }, { tick: 400, level: 69 }]);
    eq('7. …one line still', B.breathLines(back, 4).length, 1);
    const early = [];
    for (const s of [{ tick: 393, level: 50, fresh: true }, { tick: 384, level: 60 }, { tick: 390, level: 62 }]) B.addBreath(early, s);
    eq('7. …and a line that started past there starts there', early, [{ tick: 384, level: 60, fresh: true }, { tick: 390, level: 62 }]);
    const two = [];
    B.addBreath(two, { tick: 384, level: 50 });
    B.addBreath(two, { tick: 384, level: 20, fresh: true });
    eq('7. a fresh start at the same tick is kept apart', two.length, 2);
    const many = [];
    for (let i = 0; i <= B.BREATH_MAX; i++) B.addBreath(many, { tick: i, level: i % 100 });
    ok('7. a session keeps so many samples and no more, the newest', many.length < B.BREATH_MAX && many.length >= 30000 && many[many.length - 1].tick === B.BREATH_MAX && many[0].fresh === true, `${many.length} kept, from tick ${many[0].tick}`);

    // Where a message falls after the last: on, a little back, or somewhere else.
    const tps = 384; // 120 quarter notes a minute
    eq('7. the first message starts a line', B.placeBreath(null, 500, 1000, tps), { tick: 500, fresh: true });
    eq('7. a message as far on as the time since: joined', B.placeBreath({ tick: 500, at: 1000 }, 500 + tps, 2000, tps), { tick: 500 + tps, fresh: false });
    eq('7. a level held ten seconds, then a message: still joined', B.placeBreath({ tick: 500, at: 1000 }, 500 + 10 * tps, 11000, tps), { tick: 500 + 10 * tps, fresh: false });
    eq('7. a tick a little behind the last — the music put back on the note it waits at — is joined', B.placeBreath({ tick: 393.4, at: 1000 }, 384, 1010, tps), { tick: 384, fresh: false });
    eq('7. back a bar — a loop coming round — starts a new line', B.placeBreath({ tick: 1536, at: 1000 }, 768, 1010, tps), { tick: 768, fresh: true });
    eq('7. on by four bars in a moment — a seek — starts a new line', B.placeBreath({ tick: 500, at: 1000 }, 500 + 3072, 1050, tps), { tick: 3572, fresh: true });
    eq('7. waiting on a note (no tick gone by, however long) is joined', B.placeBreath({ tick: 384, at: 1000 }, 384, 31000, tps), { tick: 384, fresh: false });

    // Lines to draw: steps, a point a pixel.
    const held = B.breathLines([{ tick: 0, level: 100, fresh: true }, { tick: 400, level: 20 }, { tick: 800, level: 20 }], 4);
    eq('7. a level held with nothing said is one flat line, and the change a step', held.length === 1 && held[0].filter(p => p.tick < 398).every(p => p.level === 100) && held[0].filter(p => p.tick > 402).every(p => p.level === 20), true);
    ok('7. …of few points: a flat stretch is its two ends', held[0].length <= 6, `${held[0].length} points`);
    eq('7. …from its first tick to its last', [held[0][0].tick, held[0][held[0].length - 1].tick], [0, 800]);
    const fine = B.breathLines([{ tick: 0, level: 0, fresh: true }, { tick: 1, level: 40 }, { tick: 2, level: 80 }, { tick: 3, level: 120 }, { tick: 4, level: 120 }, { tick: 8, level: 120 }], 4);
    near('7. messages closer than a pixel are its mean', fine[0].map(p => p.level), [60, 60, 120, 120]);
    const ends = B.breathLines([{ tick: 0, level: 50, fresh: true }, { tick: 100, level: 0 }], 4);
    eq('7. a line ends at the level last said', ends[0][ends[0].length - 1], { tick: 100, level: 0 });
    const parts = B.breathLines([
        { tick: 0, level: 10, fresh: true }, { tick: 100, level: 30 },
        { tick: 2000, level: 60, fresh: true }, { tick: 2100, level: 60 },
        { tick: 500, level: 90 }, { tick: 640, level: 90 },
        { tick: 3000, level: 5, fresh: true },
    ], 4);
    eq('7. a new line at a fresh start and where the tick goes back; one sample alone draws nothing', parts.map(l => [l[0].tick, l[l.length - 1].tick]), [[0, 100], [2000, 2100], [500, 640]]);
    const counted = B.breathLines([{ tick: 0, level: 77, fresh: true }, { tick: 50, level: 33 }, { tick: 300, level: 33 }], 4, 96);
    eq('7. the count-in is left out: the piece starts at the level in force', [counted[0][0], counted[0][counted[0].length - 1]], [{ tick: 96, level: 33 }, { tick: 300, level: 33 }]);
    eq('7. no samples, no lines', B.breathLines([], 4), []);
    // The session is set aside a moment after the piece's end: what was said past it is not the piece's.
    const over = B.breathLines([{ tick: 0, level: 80, fresh: true }, { tick: 380, level: 80 }, { tick: 418, level: 0 }], 4, 0, 400);
    eq('7. past the piece\'s end: the level in force is drawn up to it, and what came after is left out', [over.length, over[0][0], over[0].at(-1)], [1, { tick: 0, level: 80 }, { tick: 400, level: 80 }]);
    const after = B.breathLines([{ tick: 0, level: 80, fresh: true }, { tick: 300, level: 60 }, { tick: 410, level: 50, fresh: true }, { tick: 430, level: 90 }, { tick: 100, level: 40, fresh: true }, { tick: 200, level: 40 }], 4, 0, 400);
    eq('7. …a line that starts past the end is not drawn, and joins nothing', after.map(l => [l[0].tick, l.at(-1).tick]), [[0, 300], [100, 200]]);

    // Is there a breath to draw at all?
    const stream = (levels) => levels.map((level, i) => ({ tick: i * 10, level, ...(i ? {} : { fresh: true }) }));
    eq('7. a breath: a level that moves, and keeps being said', B.hasBreath(stream([0, 10, 30, 60, 80, 85, 80, 60, 30, 0])), true);
    eq('7. nothing said: none', B.hasBreath([]), false);
    eq('7. a controller that sends none — the level as play starts and stops, 0 — none', B.hasBreath(stream([0, 0, 0, 0])), false);
    eq('7. one stray message: none', B.hasBreath(stream([0, 100, 100])), false);
    eq('7. a pedal moved a few times: none', B.hasBreath(stream([0, 40, 80, 127, 64, 64])), false);
    eq('7. a sensor at rest, a level or two of noise: none', B.hasBreath(stream([0, 1, 0, 2, 1, 0, 1, 2, 0, 1, 0, 2])), false);
}

if (fails.length) {
    console.log(`✗ ${fails.length} of ${checks} checks failed:`);
    for (const f of fails) console.log('  ' + f);
    process.exit(1);
}
console.log(`✓ ${checks} checks passed`);
