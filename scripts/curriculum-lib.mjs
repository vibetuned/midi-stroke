/**
 * What the piano curriculum (extras/curriculum.json) is made from, shared by
 * the script that builds it (scripts/build-curriculum.mjs) and the one that
 * checks it (scripts/check-curriculum.mjs): how a piece is measured, which
 * level its measures put it on, and what each level is.
 *
 * A level is decided by what a piece asks of the hands, read from its score —
 * not by anyone's opinion of the piece. The rules are below, in LEVELS, with
 * the reason for each; they are a proposal, written without a teacher, and
 * the curriculum says so.
 */
import createVerovioModule from 'verovio/wasm';
import { VerovioToolkit } from 'verovio/esm';
import { DOMParser } from '@xmldom/xmldom';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** The app's own readers, bundled for Node: the timemap, the scale exercises' URLs, the games' lessons. */
export async function loadApp() {
    const outDir = mkdtempSync(join(tmpdir(), 'curriculum-'));
    writeFileSync(join(outDir, 'entry.ts'), `
export { extractTimemap, TONE_PPQ } from ${JSON.stringify(join(ROOT, 'src/utils/timemap.ts'))};
export { completeTies, ensureCountInMeasure, ensureNoteIds, removeInstrumentNames } from ${JSON.stringify(join(ROOT, 'src/utils/mei.ts'))};
export { expandRepeats } from ${JSON.stringify(join(ROOT, 'src/utils/expandRepeats.ts'))};
export { barBoundaries } from ${JSON.stringify(join(ROOT, 'src/utils/loopRange.ts'))};
export { parseScaleUrl, describeScaleUrl } from ${JSON.stringify(join(ROOT, 'src/utils/scaleGen.ts'))};
export { LESSONS } from ${JSON.stringify(join(ROOT, 'src/games/rhythm.ts'))};
`);
    // The games' module reaches for Tone, which nothing here plays: a stand-in.
    writeFileSync(join(outDir, 'tone.mjs'), 'export const now = () => 0; export const immediate = () => 0; export const getTransport = () => ({}); export const getContext = () => ({}); export class MembraneSynth {} export class Synth {}');
    await build({ entryPoints: [join(outDir, 'entry.ts')], bundle: true, format: 'esm', outfile: join(outDir, 'b.mjs'), logLevel: 'error', alias: { tone: join(outDir, 'tone.mjs') } });
    const app = await import(pathToFileURL(join(outDir, 'b.mjs')).href);
    rmSync(outDir, { recursive: true, force: true });
    const toolkit = new VerovioToolkit(await createVerovioModule());
    toolkit.setOptions({ header: 'none', footer: 'none', breaks: 'none' });
    return { app, toolkit };
}

/**
 * What a piece asks of a player, measured from its score as the app plays it
 * (repeats written out, ties held). Ticks: 192 to a quarter note.
 */
export function measure({ app, toolkit }, songPath) {
    const dom = new DOMParser().parseFromString(readFileSync(join(ROOT, 'public', songPath), 'utf8'), 'text/xml');
    app.expandRepeats(dom); app.ensureCountInMeasure(dom); app.ensureNoteIds(dom); app.completeTies(dom); app.removeInstrumentNames(dom);
    toolkit.loadData(dom.toString());
    const tm = app.extractTimemap(toolkit, dom);
    const Q = app.TONE_PPQ;
    const notes = tm.onsets.flatMap(o => o.notes.map(n => ({ tick: o.tick, ...n })));
    const pitches = staff => notes.filter(n => n.staff === staff).map(n => n.midi);
    const span = staff => { const p = pitches(staff); return p.length ? Math.max(...p) - Math.min(...p) : 0; };
    const atOnce = staff => Math.max(0, ...tm.onsets.map(o => o.notes.filter(n => n.staff === staff).length));
    const both = tm.onsets.filter(o => o.notes.some(n => n.staff === 1) && o.notes.some(n => n.staff === 2)).length;
    // From one moment of the piece to the next.
    const gaps = tm.onsets.slice(1).map((o, i) => o.tick - tm.onsets[i].tick).filter(g => g > 0);
    const share = limit => (gaps.length ? gaps.filter(g => g <= limit).length / gaps.length : 0);
    const round = x => Math.round(x * 100) / 100;
    return {
        bars: app.barBoundaries(tm).length - 1,
        meter: tm.meter ? `${tm.meter.count}/${tm.meter.unit}` : null,
        /** Notes to strike, both hands. */
        notes: notes.length,
        /** The share of the piece's moments where both hands strike together (0–1). */
        together: round(both / Math.max(1, tm.onsets.length)),
        /** Each hand's reach, lowest note to highest, in semitones: 7 is a fifth — five fingers, five keys. */
        spanRight: span(1),
        spanLeft: span(2),
        /** The most notes either hand strikes at once. */
        atOnce: Math.max(atOnce(1), atOnce(2)),
        /** The share of steps from one moment to the next that are an eighth note or shorter, and a sixteenth or shorter. */
        eighths: round(share(Q / 2)),
        sixteenths: round(share(Q / 4)),
        /** Moments a quarter note, over the whole piece: how busy it is. */
        density: round(tm.onsets.length / Math.max(1, (tm.totalTicks - Q) / Q)),
        slurs: tm.slurs?.length ?? 0,
        dynamics: tm.dynamics?.length ?? 0,
    };
}

const wide = m => m.spanRight > 7 || m.spanLeft > 7;
const double = m => m.atOnce > 1;
const quick = m => m.eighths > 0;

/**
 * The levels of the library, easiest first. A piece is on the highest level
 * whose `is` it meets — so each level's pieces ask everything the levels
 * before them did, and one thing more.
 */
export const LEVELS = [
    {
        level: 1, title: 'Hand to hand',
        newHere: 'One note at a time, in quarter notes and longer, the tune passing from one hand to the other: the hands seldom strike together.',
        why: 'The first coordination a keyboard asks for is taking turns. Nothing here needs two things done at once.',
        is: () => true,
    },
    {
        level: 2, title: 'Hands together',
        newHere: 'Both hands strike together for more than a third of the piece — one holding while the other moves, or both moving.',
        why: 'Two hands at once is the next step, before anything gets faster: the notes are still quarters and longer, one to a hand.',
        is: m => m.together > 0.35,
    },
    {
        level: 3, title: 'Eighth notes',
        newHere: 'Notes twice as fast as the beat.',
        why: 'Speed is added once the hands can work together, and before either hand has more than one note to play at a time.',
        is: quick,
    },
    {
        level: 4, title: 'Two notes in one hand',
        newHere: 'A hand strikes two or three notes at once: thirds, sixths, the first chords of an accompaniment.',
        why: 'Double notes ask for an even touch across the hand, which single lines never did.',
        is: double,
    },
    {
        level: 5, title: 'Beyond five fingers',
        newHere: 'A hand reaches past the five keys under it: an extension, a shift, a new position.',
        why: 'Until here every note had its own finger. Moving the hand is the first thing that cannot be read off the fingers.',
        is: wide,
    },
    {
        level: 6, title: 'All of it at once',
        newHere: 'Longer pieces that leave the five-finger position while playing eighth notes or double notes — or play sixteenths.',
        why: 'Nothing new, everything together, for sixteen bars or more: what the earlier levels taught, kept up.',
        is: m => m.sixteenths > 0 || (wide(m) && (double(m) || quick(m)) && m.bars >= 16),
    },
];

/** The level a piece's measures put it on. */
export function levelOf(m) {
    let level = 1;
    for (const l of LEVELS) if (l.is(m)) level = l.level;
    return level;
}

/** "005_Beyer_Ferdinand_-_Op_101_-_Nr_8.mei" → "Beyer, Ferdinand — Op. 101 No. 8" */
export function pieceTitle(file) {
    const parts = file.replace(/\.mei$/i, '').replace(/^\d+_/, '').split('_-_').map(p => p.replace(/_/g, ' ').trim());
    const [who, ...rest] = parts;
    const what = rest.join(' ').replace(/\bOp (\d)/g, 'Op. $1').replace(/\bNr\.? ?0*(\d+)/g, 'No. $1').replace(/\boO\b/, 'without opus').trim();
    // "Czerny Carl" is surname first; a folk song's "Deutsches Volkslied" is not a name.
    const name = /Volkslied/.test(who) ? who : who.replace(/^(\S+) (.+)$/, '$1, $2');
    return what ? `${name} — ${what}` : name;
}
