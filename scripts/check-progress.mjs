/**
 * Checks for a player's progress as the device keeps it and as a file carries
 * it (src/utils/progressFile.ts) — the statistics panel's Export and Import.
 *
 *   1. Nothing read is trusted: what is well formed is kept, the rest
 *      dropped — a record that is not one never reaches the app.
 *   2. Merging statistics: a song only one side knows is kept; one both know
 *      keeps every session of either, once; the same file twice changes
 *      nothing the second time; neither side loses anything.
 *   3. Games and theory: the better result, everything done.
 *   4. The file: written and read back the same; one from elsewhere, or from
 *      a later version, is refused with a reason.
 *
 *   node scripts/check-progress.mjs        (npm run check:progress)
 */
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = mkdtempSync(join(tmpdir(), 'progress-'));
writeFileSync(join(outDir, 'entry.ts'), `export * from ${JSON.stringify(join(ROOT, 'src/utils/progressFile.ts'))};
export { HISTORY_MAX } from ${JSON.stringify(join(ROOT, 'src/utils/sessionResults.ts'))};`);
await build({ entryPoints: [join(outDir, 'entry.ts')], bundle: true, format: 'esm', outfile: join(outDir, 'b.mjs'), logLevel: 'warning' });
const P = await import(pathToFileURL(join(outDir, 'b.mjs')).href);
rmSync(outDir, { recursive: true, force: true });

const fails = [];
let checks = 0;
const ok = (label, cond, detail = '') => { checks++; if (!cond) fails.push(`${label}${detail ? ': ' + detail : ''}`); };
const eq = (label, got, want) => ok(label, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);

const session = (at, precision = 0.8) => ({ at, precision, accuracy: precision, notes: 10, correct: 8, wrongs: 1, misses: 1, maxCombo: 5, bpm: 100, playedMs: 30000 });
const mode = (plays, sessions = [], more = {}) => ({ plays, hits: plays * 8, wrongs: plays, goods: 0, maxCombo: 5, scoreAccum: plays * 0.8, ...(sessions.length ? { sessions } : {}), ...more });
const song = (name, rhythm, practice = mode(0)) => ({ songName: name, rhythm, practice });

// ------------------------------------------------------------ 1. nothing read is trusted
{
    const empty = { plays: 0, hits: 0, wrongs: 0, goods: 0, maxCombo: 0, scoreAccum: 0 };
    eq('1. not an object at all: nothing', [null, undefined, 'x', 3, [], true].map(x => P.sanitizeStats(x)), [{}, {}, {}, {}, {}, {}]);
    const s = P.sanitizeStats({
        'piano/a.mei': { songName: 'a.mei', rhythm: null },
        'piano/b.mei': 'nonsense',
        'piano/c.mei': { rhythm: { plays: '3', hits: -2, wrongs: 1.9, scoreAccum: NaN, maxCombo: Infinity }, practice: [] },
        'piano/d.mei': { songName: 7, rhythm: { plays: 2, scoreAccum: 1.5, sessions: [session(2), null, { at: 'x' }, session(1), 'no'] }, practice: {} },
        '': { songName: 'nameless' },
    });
    eq('1. a song whose mode is missing gets an empty one — the picker read plays of null', s['piano/a.mei'], { songName: 'a.mei', rhythm: empty, practice: empty });
    eq('1. what is not a record is dropped, and a song with no path', ['piano/b.mei' in s, '' in s], [false, false]);
    eq('1. numbers that are not counts read as zero; a fraction of a count is cut', s['piano/c.mei'].rhythm, { ...empty, wrongs: 1 });
    eq('1. a missing name is the file\'s', [s['piano/c.mei'].songName, s['piano/d.mei'].songName], ['c.mei', 'd.mei']);
    eq('1. sessions that are not sessions are dropped, the rest put in order', s['piano/d.mei'].rhythm.sessions.map(r => r.at), [1, 2]);
    const many = P.sanitizeStats({ x: { rhythm: { sessions: Array.from({ length: P.HISTORY_MAX + 20 }, (_, i) => session(i + 1)) } } });
    eq('1. no more sessions than a song keeps: the newest', [many.x.rhythm.sessions.length, many.x.rhythm.sessions[0].at], [P.HISTORY_MAX, 21]);
    const full = { ...session(5), hands: 'left', timing: { meanMs: 12, spreadMs: 30 }, grades: { perfect: 5, good: 2, ok: 1 }, release: { held: 6, of: 8, meanMs: -40 }, dynamics: { followed: 2, of: 3 } };
    eq('1. a whole session comes through as it is', P.sanitizeStats({ x: { rhythm: { sessions: [full] } } }).x.rhythm.sessions[0], full);
    eq('1. …and one with fields of the wrong kind loses only those',
        P.sanitizeStats({ x: { rhythm: { sessions: [{ ...session(5), hands: 'feet', timing: { meanMs: 'x' }, precision: 7 }] } } }).x.rhythm.sessions[0], { ...session(5), precision: 1 });
    const clean = P.sanitizeStats(s);
    eq('1. sanitizing what is already clean changes nothing', clean, s);

    eq('1. games: a level\'s best is an accuracy and stars; the rest is dropped',
        P.sanitizeGames({ a: { accuracy: 0.9, stars: 3 }, b: { accuracy: 'x' }, c: null, d: { accuracy: 1.4, stars: 9 }, e: { accuracy: 0.5 } }),
        { a: { accuracy: 0.9, stars: 3 }, d: { accuracy: 1, stars: 3 }, e: { accuracy: 0.5, stars: 0 } });
    eq('1. theory: exercises done and videos watched, each with its time',
        P.sanitizeTheory({ exercises: { a: { completedAt: 5 }, b: {}, c: 'x' }, videos: { v: { watchedAt: 9 }, w: { watchedAt: null } }, other: 1 }),
        { exercises: { a: { completedAt: 5 } }, videos: { v: { watchedAt: 9 } } });
    eq('1. …nothing at all is an empty course', P.sanitizeTheory(undefined), { exercises: {}, videos: {} });
}

// ------------------------------------------------------------ 2. merging statistics
{
    const here = { a: song('a', mode(3, [session(1), session(2), session(3)])), b: song('b', mode(1, [session(10)])) };
    const there = { a: song('a', mode(2, [session(2), session(4)], { maxCombo: 9 })), c: song('c', mode(4, [session(20)])) };
    const m = P.mergeStats(here, there);
    eq('2. every song of either side', Object.keys(m).sort(), ['a', 'b', 'c']);
    eq('2. a song only one side knows is kept as it is', [m.b, m.c], [here.b, there.c]);
    eq('2. one both know: every session of either, once, in order', m.a.rhythm.sessions.map(s => s.at), [1, 2, 3, 4]);
    eq('2. …the plays of whichever played more, with its precision; the best run of either', [m.a.rhythm.plays, m.a.rhythm.scoreAccum, m.a.rhythm.maxCombo], [3, 3 * 0.8, 9]);
    eq('2. the same file a second time changes nothing', P.mergeStats(m, there), m);
    eq('2. …nor does the device\'s own export', P.mergeStats(m, m), m);
    eq('2. which side is which does not change the songs or their sessions',
        Object.entries(P.mergeStats(there, here)).map(([k, v]) => [k, v.rhythm.sessions.map(s => s.at)]).sort(),
        Object.entries(m).map(([k, v]) => [k, v.rhythm.sessions.map(s => s.at)]).sort());
    ok('2. neither side loses a play, a hit or a session',
        Object.entries(here).concat(Object.entries(there)).every(([k, v]) => m[k].rhythm.plays >= v.rhythm.plays && m[k].rhythm.hits >= v.rhythm.hits && (v.rhythm.sessions ?? []).every(s => m[k].rhythm.sessions.some(x => x.at === s.at))), '');
    eq('2. into an empty device: the file as it is', P.mergeStats({}, there), there);
    const long = P.mergeStats({ a: song('a', mode(40, Array.from({ length: 40 }, (_, i) => session(i + 1)))) }, { a: song('a', mode(40, Array.from({ length: 40 }, (_, i) => session(100 + i)))) });
    eq('2. more sessions than a song keeps: the newest', [long.a.rhythm.sessions.length, long.a.rhythm.sessions.at(-1).at], [P.HISTORY_MAX, 139]);
}

// ------------------------------------------------------------ 3. games and theory
{
    eq('3. games: the better result on each level',
        P.mergeGames({ a: { accuracy: 0.7, stars: 1 }, b: { accuracy: 0.9, stars: 3 } }, { a: { accuracy: 0.8, stars: 2 }, b: { accuracy: 0.5, stars: 1 }, c: { accuracy: 0.6, stars: 1 } }),
        { a: { accuracy: 0.8, stars: 2 }, b: { accuracy: 0.9, stars: 3 }, c: { accuracy: 0.6, stars: 1 } });
    eq('3. theory: everything either side has done, at the first time it was',
        P.mergeTheory({ exercises: { a: { completedAt: 50 } }, videos: { v: { watchedAt: 5 } } }, { exercises: { a: { completedAt: 20 }, b: { completedAt: 30 } }, videos: { v: { watchedAt: 9 }, w: { watchedAt: 1 } } }),
        { exercises: { a: { completedAt: 20 }, b: { completedAt: 30 } }, videos: { v: { watchedAt: 5 }, w: { watchedAt: 1 } } });
}

// ------------------------------------------------------------ 4. the file
{
    const parts = { stats: { a: song('a', mode(1, [session(1)])) }, games: { g: { accuracy: 0.9, stars: 3 } }, theory: { exercises: { e: { completedAt: 1 } }, videos: {} } };
    const at = new Date('2026-11-25T10:00:00Z');
    const file = P.buildProgressFile(parts, at);
    eq('4. a file says what it is, which version, and when', [file.app, file.kind, file.version, file.exportedAt], ['midi-stroke', 'progress', P.PROGRESS_FILE_VERSION, '2026-11-25T10:00:00.000Z']);
    eq('4. named for the day', P.progressFileName(at), 'midi-stroke-progress-2026-11-25.json');
    const back = P.parseProgressFile(JSON.stringify(file));
    eq('4. written and read back the same', back.file, file);
    eq('4. what it holds, in a few words', P.describeProgress(file), '1 song, 1 game level, 1 theory item');
    eq('4. …in the plural', P.describeProgress({ stats: {}, games: {}, theory: { exercises: {}, videos: {} } }), '0 songs, 0 game levels, 0 theory items');
    ok('4. not JSON: refused, with why', /could not be read/.test(P.parseProgressFile('not json').error ?? ''), '');
    ok('4. JSON from elsewhere: refused', /not a progress file/.test(P.parseProgressFile('{"stats":{}}').error ?? ''), '');
    ok('4. the bare statistics, as the device stores them, are not a file either', !!P.parseProgressFile(JSON.stringify(parts.stats)).error, '');
    ok('4. a later version: refused, with what to do', /newer version/.test(P.parseProgressFile(JSON.stringify({ ...file, version: P.PROGRESS_FILE_VERSION + 1 })).error ?? ''), '');
    ok('4. no version: refused', !!P.parseProgressFile(JSON.stringify({ ...file, version: undefined })).error, '');
    const messy = P.parseProgressFile(JSON.stringify({ ...file, stats: { a: { rhythm: null }, b: 5 }, games: 'x', theory: null }));
    eq('4. a file with parts that are not what they should be: read, those parts cleaned',
        [Object.keys(messy.file.stats), messy.file.stats.a.rhythm.plays, messy.file.games, messy.file.theory], [['a'], 0, {}, { exercises: {}, videos: {} }]);
}

if (fails.length) {
    console.error(`✗ ${fails.length} of ${checks} checks failed:\n` + fails.map(f => '  ' + f).join('\n'));
    process.exit(1);
}
console.log(`✓ ${checks} checks passed`);
