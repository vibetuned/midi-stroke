/**
 * Checks for the piano curriculum (extras/curriculum.json), built by
 * scripts/build-curriculum.mjs.
 *
 *   1. It is the library's: every piece of the graded collection is placed,
 *      once, and nothing is placed that the catalog does not have.
 *   2. A piece's level is what its measures say, by the rule — and the
 *      measures are the score's: a sample is measured again.
 *   3. Everything a level proposes is in the app: every exercise opens (a
 *      score that is there, a scale the generator makes), every theory module
 *      is in the courses, every lesson is one of the games'.
 *   4. The levels climb: 1 to 6, none empty, each a little faster.
 *   5. Beyond the library: every piece says it is not in the library, who
 *      wrote it and when they died, the gradings found for it and where — and
 *      is on the level those gradings give, by the bands the file states.
 *
 *   node scripts/check-curriculum.mjs        (npm run check:curriculum)
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LEVELS, ROOT, levelOf, loadApp, measure } from './curriculum-lib.mjs';

const fails = [];
let checks = 0;
const ok = (label, cond, detail = '') => { checks++; if (!cond) fails.push(`${label}${detail ? ': ' + detail : ''}`); };
const eq = (label, got, want) => ok(label, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);

const file = join(ROOT, 'extras/curriculum.json');
if (!existsSync(file)) {
    console.error('✗ extras/curriculum.json is missing: npm run build:curriculum');
    process.exit(1);
}
const c = JSON.parse(readFileSync(file, 'utf8'));
const { app, toolkit } = await loadApp();
const catalog = JSON.parse(readFileSync(join(ROOT, 'public/piano_files.json'), 'utf8'));
const courses = JSON.parse(readFileSync(join(ROOT, 'public/courses_files.json'), 'utf8')).courses;
const levels = c.library.levels;
const placed = levels.flatMap(l => l.pieces.map(p => ({ ...p, level: l.level })));

// ------------------------------------------------------------ 1. it is the library's
{
    const inCatalog = catalog.filter(f => f.path === c.library.collection).map(f => `${f.path}/${f.name}`).sort();
    const songs = placed.map(p => p.song).sort();
    ok('1. it says it is a draft, and that no teacher has reviewed it', /draft/i.test(c.status) && /review/i.test(c.status), c.status);
    eq('1. every piece of the collection is placed, and nothing else (npm run build:curriculum after adding scores)', songs, inCatalog);
    eq('1. …each once', new Set(songs).size, songs.length);
    ok('1. …and each is a score that is there', placed.every(p => existsSync(join(ROOT, 'public', p.song))), placed.find(p => !existsSync(join(ROOT, 'public', p.song)))?.song);
    eq('1. it counts its own pieces', c.library.pieces, placed.length);
    ok('1. every piece has a title a person can read', placed.every(p => p.title && !/_|\.mei/.test(p.title)), placed.find(p => !p.title || /_|\.mei/.test(p.title))?.title);
}

// ------------------------------------------------------------ 2. levels from measures, measures from scores
{
    const wrong = placed.filter(p => levelOf(p) !== p.level);
    ok('2. every piece is on the level its measures put it on', wrong.length === 0, wrong.slice(0, 3).map(p => `${p.song}: ${p.level}, should be ${levelOf(p)}`).join('; '));
    const keys = Object.keys(c.measures);
    ok('2. every measure a piece carries is explained', placed.every(p => keys.every(k => k in p)), '');
    // A sample, measured again from the scores: one piece in twelve.
    const sample = placed.filter((_, i) => i % 12 === 0);
    const stale = sample.filter(p => { const m = measure({ app, toolkit }, p.song); return keys.some(k => m[k] !== p[k]); });
    ok(`2. the measures are the scores' (${sample.length} measured again)`, stale.length === 0, stale.slice(0, 2).map(p => p.song).join('; '));
    // What the rules say, on pieces made to ask for one thing each.
    const plain = { bars: 8, together: 0.2, spanRight: 7, spanLeft: 7, atOnce: 1, eighths: 0, sixteenths: 0 };
    eq('2. the rules: hand to hand, together, eighths, double notes, a wider reach, all at once',
        [plain, { ...plain, together: 0.5 }, { ...plain, eighths: 0.3 }, { ...plain, atOnce: 2 }, { ...plain, spanLeft: 12 },
            { ...plain, spanLeft: 12, eighths: 0.5, bars: 16 }, { ...plain, spanLeft: 12, eighths: 0.5, bars: 8 }, { ...plain, sixteenths: 0.1, eighths: 0.4 }].map(levelOf),
        [1, 2, 3, 4, 5, 6, 5, 6]);
    eq('2. a later skill outranks an earlier one: eighths with double notes is double notes', levelOf({ ...plain, eighths: 0.5, atOnce: 3 }), 4);
}

// ------------------------------------------------------------ 3. everything proposed is in the app
{
    const lessons = new Set(app.LESSONS.map(l => l.id));
    for (const l of levels) {
        const p = l.proposed;
        for (const t of p.technique) {
            const there = t.song.startsWith('scale:') ? app.parseScaleUrl(t.song) !== null : existsSync(join(ROOT, 'public', t.song));
            ok(`3. level ${l.level}: ${t.song} opens`, there, '');
        }
        ok(`3. level ${l.level}: every exercise says what it is for`, p.technique.every(t => t.what), '');
        for (const t of p.theory) {
            const m = courses.find(x => x.id === t.course)?.modules.find(x => x.id === t.module);
            ok(`3. level ${l.level}: theory ${t.course}/${t.module} is in the courses`, !!m, '');
        }
        for (const g of p.games.filter(x => x.lesson)) ok(`3. level ${l.level}: lesson ${g.lesson} is one of the rhythm lessons`, lessons.has(g.lesson), '');
        ok(`3. level ${l.level}: a tempo to reach and a mark to pass`, p.tempo >= 40 && p.tempo <= 200 && /90%/.test(p.passWhen), JSON.stringify([p.tempo, p.passWhen]));
    }
    const used = levels.flatMap(l => l.proposed.theory.map(t => `${t.course}/${t.module}`));
    eq('3. no theory module is proposed twice', new Set(used).size, used.length);
    const lessonsUsed = levels.flatMap(l => l.proposed.games.filter(g => g.lesson).map(g => g.lesson));
    eq('3. every rhythm lesson has its level', [...lessonsUsed].sort(), [...lessons].sort());
}

// ------------------------------------------------------------ 4. the levels climb
{
    eq('4. levels 1 to 6, as the rules name them', levels.map(l => [l.level, l.title]), LEVELS.map(l => [l.level, l.title]));
    ok('4. none is empty', levels.every(l => l.pieces.length > 0), JSON.stringify(levels.map(l => l.pieces.length)));
    ok('4. each says what is new, and why it comes there', levels.every(l => l.newHere && l.why), '');
    ok('4. each is a little faster than the last', levels.every((l, i) => i === 0 || l.proposed.tempo > levels[i - 1].proposed.tempo), JSON.stringify(levels.map(l => l.proposed.tempo)));
    ok('4. within a level, the least to play comes first', levels.every(l => l.pieces.every((p, i) => i === 0 || p.notes >= l.pieces[i - 1].notes)), '');
    const mean = (l, k) => l.pieces.reduce((a, p) => a + p[k], 0) / l.pieces.length;
    ok('4. the pieces do get busier: more to play a beat on the last level than on the first', mean(levels.at(-1), 'density') > mean(levels[0], 'density'), `${mean(levels[0], 'density').toFixed(2)} → ${mean(levels.at(-1), 'density').toFixed(2)}`);
}

// ------------------------------------------------------------ 5. beyond the library
if (c.beyond) {
    const b = c.beyond;
    ok('5. beyond: it says none of it is in the library', /not in the (app's )?library/i.test(b.note ?? '') || /None of this is in the app's library/.test(b.note ?? ''), b.note);
    ok('5. beyond: it says how a piece is placed, and that the gradings disagree', /RCM/.test(b.placing ?? '') && /ABRSM/.test(b.placing ?? '') && /Henle/.test(b.placing ?? ''), b.placing);
    ok('5. beyond: its levels follow the library\'s, in order', b.levels.every((l, i) => l.level === levels.length + 1 + i), JSON.stringify(b.levels.map(l => l.level)));
    ok('5. beyond: every level names the band of each grading it stands for', b.levels.every(l => l.band?.rcm && l.band?.abrsm && l.band?.henle && l.title), '');
    const all = b.levels.flatMap(l => l.repertoire.map(r => ({ ...r, level: l.level })));
    ok('5. beyond: there is repertoire on every level', b.levels.every(l => l.repertoire.length > 0), JSON.stringify(b.levels.map(l => l.repertoire.length)));
    // The bands: what turns a grading into a level. A proposal — the same one the file states.
    const first = levels.length + 1;
    const byRcm = r => first + (r === 'ARCT' ? 5 : r === 'Preparatory' || r <= 2 ? 0 : r <= 4 ? 1 : r <= 6 ? 2 : r <= 8 ? 3 : 4);
    const byAbrsm = a => first + (typeof a !== 'number' ? 5 : a <= 1 ? 0 : a <= 3 ? 1 : a <= 5 ? 2 : a <= 7 ? 3 : 4);
    const byHenle = h => first + (h <= 1 ? 0 : h === 2 ? 1 : h === 3 ? 2 : h === 4 ? 3 : h <= 6 ? 4 : 5);
    for (const r of all) {
        const name = `${r.composer.slice(0, 40)}: ${r.title.slice(0, 50)}`;
        const g = r.grading ?? {};
        ok(`5. ${name}: not in the library, and says so`, r.inLibrary === false, '');
        ok(`5. ${name}: a composer, a title, the year the composer died`, !!r.composer && !!r.title && (Number.isInteger(r.composerDied) || /^Anonymous/.test(r.composer)), JSON.stringify(r.composerDied));
        ok(`5. ${name}: where its facts come from`, Array.isArray(r.sources) && r.sources.length > 0 && r.sources.every(u => /^https:\/\//.test(u)), JSON.stringify(r.sources));
        const has = { rcm: g.rcm?.level !== undefined, abrsm: g.abrsm?.grade !== undefined, henle: typeof g.henle === 'number' };
        const by = has.rcm ? 'rcm' : has.abrsm ? 'abrsm' : has.henle ? 'henle' : null;
        ok(`5. ${name}: a published grading`, by !== null, JSON.stringify(g));
        ok(`5. ${name}: placed by the first grading it has — RCM, else ABRSM, else Henle`, r.placedBy === by, `${r.placedBy}, should be ${by}`);
        const want = by === 'rcm' ? byRcm(g.rcm.level) : by === 'abrsm' ? byAbrsm(g.abrsm.grade) : by === 'henle' ? byHenle(g.henle) : null;
        ok(`5. ${name}: on the level that grading's band gives`, r.level === want, `level ${r.level}, should be ${want}`);
        ok(`5. ${name}: the grading as it was printed is kept with the number`, (!g.rcm || !!g.rcm.asPrinted) && (!g.abrsm || !!g.abrsm.asFound), '');
        ok(`5. ${name}: a living copyright is said`, (r.composerDied ?? 0) > 1955 ? r.inCopyright === true : r.inCopyright === undefined, String(r.composerDied));
        ok(`5. ${name}: where it stood in the draft`, Number.isInteger(r.inTheDraft?.level) && !!r.inTheDraft?.as, '');
    }
    eq('5. beyond: no piece twice', new Set(all.map(r => `${r.composer}|${r.title}`)).size, all.length);
    ok('5. beyond: what was left out of the draft says why', Array.isArray(b.leftOut) && b.leftOut.every(x => x.asInTheDraft && x.why), '');
    // Placed by one grading, the levels must climb by it.
    const rcm = b.levels.map(l => l.repertoire.map(r => r.grading.rcm?.level).filter(x => typeof x === 'number'));
    ok('5. beyond: no level\'s RCM gradings reach into the next level\'s', rcm.every((xs, i) => i === 0 || !xs.length || !rcm[i - 1].length || Math.min(...xs) > Math.max(...rcm[i - 1])), JSON.stringify(rcm));
}

if (fails.length) {
    console.error(`✗ ${fails.length} of ${checks} checks failed:\n` + fails.map(f => '  ' + f).join('\n'));
    process.exit(1);
}
console.log(`✓ ${checks} checks passed`);
