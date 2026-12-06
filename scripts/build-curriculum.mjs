/**
 * Builds the piano curriculum, extras/curriculum.json: the library's pieces
 * put on levels by what their scores ask of the hands, each level with the
 * technique, theory and games that go with it — all of it things the app has
 * — and, after the library, the standard repertoire beyond it, placed by
 * published gradings (extras/curriculum-repertoire.json).
 *
 * What is measured and what is proposed are kept apart in the file: a piece's
 * level follows from its measures by the rules in scripts/curriculum-lib.mjs;
 * the pairings and the tempo and pass marks below are a proposal, made
 * without a teacher, and the file says so.
 *
 *   node scripts/build-curriculum.mjs        (npm run build:curriculum)
 *
 * Run it again after adding piano scores; scripts/check-curriculum.mjs
 * (npm run check:curriculum) fails while the file is behind the library.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LEVELS, ROOT, levelOf, loadApp, measure, pieceTitle } from './curriculum-lib.mjs';

/** The collection the levels are made of: every piece of it is placed. */
export const GRADED_COLLECTION = 'piano/first_two_hand_exercises';

const scale = (tonic, mode, form, octaves, rhythm, what) => ({ song: `scale:${tonic}-${mode}-${form}-${octaves}o-${rhythm}-x2-f1`, what });
const hanon = (n, what) => ({ song: `piano/virtuoso_pianist_part_1/hanon_exercise_${String(n).padStart(2, '0')}.mei`, what });
const canon = (n, what) => ({ song: `piano/kunz_op14/${String(n).padStart(3, '0')}-canon.mei`, what });
const theory = (course, module) => ({ course, module });
const lesson = id => ({ game: 'rhythm', lesson: id });

/**
 * What goes with each level, besides its pieces — proposed, not measured.
 * Tempo: quarter notes a minute to reach before moving on. Everything named
 * is in the app: the check holds it to that.
 */
const WITH = {
    1: {
        tempo: 60,
        technique: [
            canon(1, 'Two voices on three notes, in half notes: the hands answer each other.'),
            canon(2, 'The same, the other way up.'),
        ],
        theory: [theory('notation-1', '01-seeing-music'), theory('notation-1', '03-time'), theory('rudiments-1', '01-time')],
        games: [lesson('halves'), lesson('quarters'), lesson('longs')],
        alsoGames: ['Slingshot: how long a note is held is the whole game.'],
    },
    2: {
        tempo: 66,
        technique: [
            canon(3, 'A canon: the left hand plays what the right has just played.'),
            canon(4, 'A canon.'), canon(5, 'A longer canon.'), canon(6, 'A longer canon.'), canon(7, 'A canon where the hands hardly ever meet.'),
            scale('C', 'major', 'parallel', 1, 'quarters', 'C major, one octave, hands together: the thumb passes under for the first time.'),
            scale('C', 'major', 'contrary', 1, 'quarters', 'C major in contrary motion: the same fingers in both hands at the same time.'),
        ],
        theory: [theory('notation-1', '02-half-steps-and-spelling'), theory('rudiments-1', '02-major-scales')],
        games: [lesson('waltz')],
        alsoGames: ['Conductor: hold each note of a tune its full length.', 'Rhythm echo: the Kunz canons as a second voice.'],
    },
    3: {
        tempo: 72,
        technique: [
            scale('C', 'major', 'parallel', 1, 'eighths', 'C major in eighth notes.'),
            scale('G', 'major', 'parallel', 1, 'eighths', 'G major: the first black key.'),
            scale('F', 'major', 'parallel', 1, 'eighths', 'F major: the right hand\'s fourth finger on B♭.'),
        ],
        theory: [theory('notation-1', '04-scales-and-keys')],
        games: [lesson('eighths')],
    },
    4: {
        tempo: 76,
        technique: [
            scale('C', 'major', 'triads', 1, 'quarters', 'Broken triads in C major.'),
            scale('C', 'major', 'cadence', 1, 'quarters', 'The cadence I–IV–V7–I in C major: three chords under the hand.'),
            scale('G', 'major', 'cadence', 1, 'quarters', 'The same cadence in G major.'),
            scale('F', 'major', 'cadence', 1, 'quarters', 'The same cadence in F major.'),
        ],
        theory: [theory('notation-1', '07-intervals'), theory('rudiments-1', '04-intervals'), theory('rudiments-1', '05-chords'), theory('notation-1', '08-chords-and-cadences')],
        games: [lesson('dotted')],
    },
    5: {
        tempo: 84,
        technique: [
            scale('C', 'major', 'parallel', 2, 'eighths', 'C major over two octaves.'),
            scale('G', 'major', 'parallel', 2, 'eighths', 'G major over two octaves.'),
            scale('D', 'major', 'parallel', 2, 'eighths', 'D major over two octaves.'),
            scale('F', 'major', 'parallel', 2, 'eighths', 'F major over two octaves.'),
            scale('A', 'harmonic', 'parallel', 1, 'quarters', 'A harmonic minor: the first minor scale.'),
            scale('C', 'major', 'arpeggio', 1, 'quarters', 'The C major arpeggio: the hand opens past five keys.'),
            hanon(1, 'Hanon No. 1, slowly: the hand moves up a step at every bar.'),
            hanon(2, 'Hanon No. 2.'), hanon(3, 'Hanon No. 3.'), hanon(4, 'Hanon No. 4.'), hanon(5, 'Hanon No. 5.'),
        ],
        theory: [theory('rudiments-1', '03-minor-scales'), theory('notation-1', '05-signs-and-expression')],
        games: [],
    },
    6: {
        tempo: 92,
        technique: [
            scale('C', 'major', 'parallel', 2, '16ths', 'C major in sixteenth notes.'),
            scale('A', 'harmonic', 'parallel', 2, 'eighths', 'A harmonic minor over two octaves.'),
            scale('E', 'harmonic', 'parallel', 2, 'eighths', 'E harmonic minor.'),
            scale('D', 'harmonic', 'parallel', 2, 'eighths', 'D harmonic minor.'),
            scale('C', 'major', 'dom7', 1, 'quarters', 'The dominant seventh arpeggio of C major.'),
            ...Array.from({ length: 15 }, (_, i) => hanon(i + 6, `Hanon No. ${i + 6}.`)),
        ],
        theory: [theory('notation-1', '06-ornaments'), theory('rudiments-1', '06-sound-and-ear'), theory('elementary-1', '01-ear-training-intervals'), theory('elementary-1', '02-primary-triads')],
        games: [],
    },
};

const { app, toolkit } = await loadApp();
const catalog = JSON.parse(readFileSync(join(ROOT, 'public/piano_files.json'), 'utf8'));
const courses = JSON.parse(readFileSync(join(ROOT, 'public/courses_files.json'), 'utf8')).courses;

const pieces = catalog.filter(f => f.path === GRADED_COLLECTION).map(f => {
    const song = `${f.path}/${f.name}`;
    const measures = measure({ app, toolkit }, song);
    return { song, title: pieceTitle(f.name), level: levelOf(measures), measures };
});
// Within a level: the least to play first — fewest notes, then the collection's own order.
pieces.sort((a, b) => a.level - b.level || a.measures.notes - b.measures.notes || a.song.localeCompare(b.song));

const moduleTitle = ({ course, module }) => {
    const c = courses.find(x => x.id === course);
    const m = c?.modules.find(x => x.id === module);
    if (!m) throw new Error(`No theory module ${course}/${module}`);
    return { course, module, title: `${c.title}: ${m.title}` };
};
const lessonTitle = ({ game, lesson: id }) => {
    const l = app.LESSONS.find(x => x.id === id);
    if (!l) throw new Error(`No rhythm lesson ${id}`);
    return { game, lesson: id, title: l.title, what: l.detail };
};
const exercise = e => {
    if (!e.song.startsWith('scale:')) return e;
    const title = app.describeScaleUrl(e.song);
    if (!title) throw new Error(`Not a scale exercise: ${e.song}`);
    return { song: e.song, title, what: e.what };
};

const levels = LEVELS.map(l => {
    const mine = pieces.filter(p => p.level === l.level);
    const w = WITH[l.level];
    return {
        level: l.level,
        title: l.title,
        newHere: l.newHere,
        why: l.why,
        pieces: mine.map(({ song, title, measures }) => ({ song, title, ...measures })),
        proposed: {
            tempo: w.tempo,
            passWhen: `In Rhythm, both hands, at ♩ = ${w.tempo}: five pieces of this level at 90% precision or better${l.level > 1 ? ', with four notes in five held for their length' : ''}.`,
            technique: w.technique.map(exercise),
            theory: w.theory.map(moduleTitle),
            games: [...w.games.map(lessonTitle), ...(w.alsoGames ?? []).map(what => ({ game: what.split(':')[0], what: what.split(':').slice(1).join(':').trim() }))],
        },
    };
});

const repertoireFile = join(ROOT, 'extras/curriculum-repertoire.json');
const beyond = existsSync(repertoireFile) ? JSON.parse(readFileSync(repertoireFile, 'utf8')) : null;

const out = {
    title: 'Piano curriculum',
    status: 'Draft. Made from the scores and from published gradings, without a teacher: nobody qualified has reviewed it.',
    version: 1,
    builtBy: 'scripts/build-curriculum.mjs — do not edit by hand; the rules are in scripts/curriculum-lib.mjs',
    how: [
        'Levels 1 to 6 are the app\'s own library. Each piece is measured from its score — how often the hands strike together, how far each hand reaches, how many notes a hand strikes at once, how fast the notes come — and its level follows from those measures by a rule. A piece is on the highest level whose rule it meets.',
        'What goes with a level under "proposed" — the technique, the theory, the games, the tempo, the mark to pass — is a suggestion. Every item is something the app has, by the name it is opened with.',
        'The whole library is in C major and almost all of it in the five-finger position. So these six levels are one stage of learning the piano, the first, cut fine — not six grades of an examination board.',
        'After the library comes "beyond": the standard repertoire for the stages the app has no scores for yet, placed by gradings their publishers and examination boards have printed, each with its source. None of it is in the library.',
    ],
    measures: {
        bars: 'Bars, repeats written out, the count-in left off.',
        meter: 'The time signature it opens in.',
        notes: 'Notes to strike, both hands.',
        together: 'The share of the piece\'s moments where both hands strike at once, 0 to 1.',
        spanRight: 'The right hand\'s reach, lowest note to highest, in semitones. 7 is a fifth: five fingers on five keys.',
        spanLeft: 'The left hand\'s.',
        atOnce: 'The most notes one hand strikes at once.',
        eighths: 'The share of steps from one moment to the next that are an eighth note or shorter, 0 to 1.',
        sixteenths: 'The same for a sixteenth note or shorter.',
        density: 'Moments to play per quarter note, over the whole piece.',
        slurs: 'Slurs and phrase marks engraved.',
        dynamics: 'Dynamic markings engraved.',
    },
    library: { collection: GRADED_COLLECTION, pieces: pieces.length, levels },
    ...(beyond ? { beyond } : {}),
};
writeFileSync(join(ROOT, 'extras/curriculum.json'), JSON.stringify(out, null, 2) + '\n');
console.log(`extras/curriculum.json: ${pieces.length} pieces on ${levels.length} levels (${levels.map(l => `${l.level}: ${l.pieces.length}`).join(', ')})${beyond ? `; beyond: ${beyond.levels.reduce((n, l) => n + l.repertoire.length, 0)} pieces on ${beyond.levels.length} levels` : ''}`);
