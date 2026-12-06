/**
 * Checks for scores brought in from outside (src/utils/scoreImport.ts): MEI
 * as it is, MusicXML converted to MEI by Verovio on the way in — so that only
 * the MEI is kept — and what a ZIP of them gives (src/utils/opfs.ts).
 *
 *   1. What a file is, by its name; what it is called once it is MEI.
 *   2. A real two-staff MusicXML score (a theory course answer sheet): it
 *      becomes MEI the app plays — every note of it, at its pitch, each hand
 *      on its staff.
 *   3. The same score compressed (.mxl): the same notes.
 *   4. A score of several parts: the piano gets the piano part, the
 *      saxophone the saxophone's — read as written, not where it sounds.
 *   5. MEI is passed through untouched; what is not a score is refused with
 *      a reason; the drums take MEI only.
 *   6. A ZIP: every score in it, whatever its kind, the rest left out.
 *
 *   node scripts/check-import.mjs        (npm run check:import)
 */
import createVerovioModule from 'verovio/wasm';
import { VerovioToolkit } from 'verovio/esm';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { build } from 'esbuild';
import { strToU8, zipSync } from 'fflate';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = mkdtempSync(join(tmpdir(), 'import-'));
writeFileSync(join(outDir, 'entry.ts'), `
export * as I from ${JSON.stringify(join(ROOT, 'src/utils/scoreImport.ts'))};
export { scoreEntriesFromZip, collectionNameFromZip } from ${JSON.stringify(join(ROOT, 'src/utils/opfs.ts'))};
export { extractTimemap, TONE_PPQ } from ${JSON.stringify(join(ROOT, 'src/utils/timemap.ts'))};
export { completeTies, ensureCountInMeasure, ensureNoteIds, removeInstrumentNames } from ${JSON.stringify(join(ROOT, 'src/utils/mei.ts'))};
export { expandRepeats } from ${JSON.stringify(join(ROOT, 'src/utils/expandRepeats.ts'))};
`);
// The app starts its own engraver for a conversion; the checks hand theirs in.
await build({ entryPoints: [join(outDir, 'entry.ts')], bundle: true, format: 'esm', outfile: join(outDir, 'b.mjs'), logLevel: 'warning', external: ['verovio/wasm', 'verovio/esm'] });
const E = await import(pathToFileURL(join(outDir, 'b.mjs')).href);
rmSync(outDir, { recursive: true, force: true });
const I = E.I;

const fails = [];
let checks = 0;
const ok = (label, cond, detail = '') => { checks++; if (!cond) fails.push(`${label}${detail ? ': ' + detail : ''}`); };
const eq = (label, got, want) => ok(label, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
const throws = (label, fn, pattern) => { let said = ''; try { fn(); } catch (e) { said = e.message; } ok(label, pattern.test(said), said || 'did not refuse'); };

const dom = {
    parse: text => {
        let bad = false;
        const doc = new DOMParser({ errorHandler: { warning: () => {}, error: () => { bad = true; }, fatalError: () => { bad = true; } } }).parseFromString(text, 'text/xml');
        if (bad || !doc?.documentElement) throw new Error('not well-formed');
        return doc;
    },
    serialize: doc => new XMLSerializer().serializeToString(doc),
};
const converter = new VerovioToolkit(await createVerovioModule());
const player = new VerovioToolkit(await createVerovioModule());
player.setOptions({ header: 'none', footer: 'none', breaks: 'none' });
/** An imported score as the app plays it: through everything a score view does to MEI, into a timemap. */
function play(mei) {
    const doc = new DOMParser().parseFromString(mei, 'text/xml');
    E.expandRepeats(doc); E.ensureCountInMeasure(doc); E.ensureNoteIds(doc); E.completeTies(doc); E.removeInstrumentNames(doc);
    player.loadData(doc.toString());
    return E.extractTimemap(player, doc);
}
const notesOf = tm => tm.onsets.flatMap(o => o.notes.map(n => ({ tick: o.tick, midi: n.midi, staff: n.staff })));
const bytes = text => strToU8(text);

// ------------------------------------------------------------ 1. names
{
    eq('1. what a file is, by its name', ['a.mei', 'A.MEI', 'b.musicxml', 'c.xml', 'd.mxl', 'e.mid', 'f.pdf', 'mei'].map(I.scoreKind), ['mei', 'mei', 'musicxml', 'musicxml', 'mxl', null, null, null]);
    eq('1. what it is called as MEI', ['Song (1).musicxml', 'dir/Tune.mxl', 'x.xml', 'kept.mei', '.mxl'].map(I.meiFileName), ['Song (1).mei', 'Tune.mei', 'x.mei', 'kept.mei', 'piece.mei']);
    eq('1. the file pickers: MusicXML for the piano and the saxophone, MEI only for the drums',
        [/musicxml/.test(I.acceptedScores('piano')), /mxl/.test(I.acceptedScores('saxo')), I.acceptedScores('drums')], [true, true, '.mei']);
}

// ------------------------------------------------------------ 2. a real two-staff score
const sample = 'public/courses/elementary-1/02-primary-triads/exercises/primary-arrangement/primary-arrangement-c-s1-n4/answer.musicxml';
const sampleXml = readFileSync(join(ROOT, sample), 'utf8');
/** The notes a MusicXML file sounds: every pitched note that does not continue a tie, as MIDI, per staff. */
function written(xml) {
    const doc = dom.parse(xml);
    const out = [];
    const notes = doc.getElementsByTagName('note');
    const step = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    for (let i = 0; i < notes.length; i++) {
        const n = notes.item(i);
        const pitch = n.getElementsByTagName('pitch').item(0);
        if (!pitch) continue;
        const ties = n.getElementsByTagName('tie');
        let stop = false;
        for (let k = 0; k < ties.length; k++) if (ties.item(k).getAttribute('type') === 'stop') stop = true;
        if (stop) continue;
        const text = name => pitch.getElementsByTagName(name).item(0)?.textContent ?? '';
        out.push({ midi: (Number(text('octave')) + 1) * 12 + step[text('step')] + (Number(text('alter')) || 0), staff: Number(n.getElementsByTagName('staff').item(0)?.textContent ?? 1) });
    }
    return out;
}
const sorted = list => list.map(n => `${n.staff}:${n.midi}`).sort();
let sampleNotes;
{
    const score = I.scoreToMei(converter, { name: 'answer.musicxml', data: bytes(sampleXml) }, 'piano', dom);
    eq('2. a theory answer sheet becomes MEI, named for it', [score.name, /<mei[\s>]/.test(score.text), /score-partwise/.test(score.text), score.note], ['answer.mei', true, false, undefined]);
    const tm = play(score.text);
    sampleNotes = notesOf(tm);
    const want = written(sampleXml);
    ok('2. …with notes to play', want.length > 8, String(want.length));
    eq('2. …every note of it, at its pitch, on its staff', sorted(sampleNotes), sorted(want));
    ok('2. …both hands', sampleNotes.some(n => n.staff === 1) && sampleNotes.some(n => n.staff === 2), '');
    ok('2. …after the count-in the app puts before every score', sampleNotes[0].tick >= E.TONE_PPQ && tm.meter?.count > 0, JSON.stringify([sampleNotes[0].tick, tm.meter]));
}

// ------------------------------------------------------------ 3. compressed
{
    const container = '<?xml version="1.0"?><container><rootfiles><rootfile full-path="scores/answer.musicxml" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>';
    const mxl = zipSync({ 'META-INF/container.xml': strToU8(container), 'scores/answer.musicxml': strToU8(sampleXml), 'scores/other.xml': strToU8('<nothing/>') });
    const score = I.scoreToMei(converter, { name: 'Answer.mxl', data: mxl }, 'piano', dom);
    eq('3. the same score compressed: named for the file, the same notes', [score.name, sorted(notesOf(play(score.text)))], ['Answer.mei', sorted(sampleNotes)]);
    const bare = zipSync({ 'answer.xml': strToU8(sampleXml) });
    eq('3. …with no container: the score that is in it', sorted(notesOf(play(I.scoreToMei(converter, { name: 'a.mxl', data: bare }, 'piano', dom).text))), sorted(sampleNotes));
    throws('3. a .mxl that is not a zip is refused', () => I.scoreToMei(converter, { name: 'a.mxl', data: bytes('not a zip') }, 'piano', dom), /could not be opened/);
    throws('3. …and one with no score in it', () => I.scoreToMei(converter, { name: 'a.mxl', data: zipSync({ 'readme.txt': strToU8('hello') }) }, 'piano', dom), /no MusicXML score/);
}

// ------------------------------------------------------------ 4. several parts, and a transposing one
const note = (step, octave, staff, extra = '') => `<note>${extra}<pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>1</duration><voice>${staff === 2 ? 2 : 1}</voice><type>quarter</type>${staff ? `<staff>${staff}</staff>` : ''}</note>`;
const duo = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list>
    <part-group type="start" number="1"><group-symbol>bracket</group-symbol></part-group>
    <score-part id="P1"><part-name>Alto Saxophone</part-name></score-part>
    <score-part id="P2"><part-name>Piano</part-name></score-part>
    <part-group type="stop" number="1"/>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef><transpose><diatonic>-5</diatonic><chromatic>-9</chromatic></transpose></attributes>
      ${note('C', 5)}${note('D', 5)}${note('E', 5)}${note('G', 5)}
    </measure>
  </part>
  <part id="P2">
    <measure number="1">
      <attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves>
        <clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>
      ${note('E', 4, 1)}${note('F', 4, 1)}${note('G', 4, 1)}${note('A', 4, 1)}
      <backup><duration>4</duration></backup>
      ${note('C', 3, 2)}${note('C', 3, 2)}${note('G', 2, 2)}${note('G', 2, 2)}
    </measure>
  </part>
</score-partwise>`;
{
    const piano = I.scoreToMei(converter, { name: 'duo.musicxml', data: bytes(duo) }, 'piano', dom);
    ok('4. a score of two parts, for the piano: it says which was kept', /Piano/.test(piano.note ?? '') && /of 2/.test(piano.note ?? ''), piano.note);
    eq('4. …the piano\'s notes, right hand and left, and none of the saxophone\'s',
        notesOf(play(piano.text)).map(n => `${n.staff}:${n.midi}`).sort(), ['1:64', '1:65', '1:67', '1:69', '2:48', '2:48', '2:43', '2:43'].sort());
    const sax = I.scoreToMei(converter, { name: 'duo.musicxml', data: bytes(duo) }, 'saxo', dom);
    ok('4. for the saxophone: the saxophone part', /Alto Saxophone/.test(sax.note ?? ''), sax.note);
    eq('4. …read as it is written — C5 D5 E5 G5 — not a sixth lower, where an alto sounds', notesOf(play(sax.text)).map(n => n.midi), [72, 74, 76, 79]);
    ok('4. …nothing left in the MEI that says to transpose', !/trans\.(semi|diat)/.test(sax.text), '');
    // The part on its own, for another instrument: Verovio carries the transposition into the MEI, and
    // reads the written pitch all the same — which is what the saxophone relies on.
    const alone = dom.parse(duo);
    const root = alone.documentElement;
    root.removeChild(root.getElementsByTagName('part').item(1));
    const list = alone.getElementsByTagName('part-list').item(0);
    list.removeChild(list.getElementsByTagName('score-part').item(1));
    const concert = I.scoreToMei(converter, { name: 'alto.musicxml', data: bytes(dom.serialize(alone)) }, 'piano', dom);
    eq('4. (Verovio carries the transposition into the MEI, and still reads the pitch as written)',
        [/trans\.semi="-9"/.test(concert.text), notesOf(play(concert.text)).map(n => n.midi)], [true, [72, 74, 76, 79]]);
    eq('4. a score of one part says nothing about parts', concert.note, undefined);
    const doc = dom.parse(duo);
    eq('4. no saxophone among the parts: the first', (I.keepOnePart(dom.parse(duo.replace('Alto Saxophone', 'Flute')), 'saxo') ?? {}).kept, 'Flute');
    eq('4. one part kept leaves one part, and no brackets round nothing',
        [I.keepOnePart(doc, 'piano'), doc.getElementsByTagName('part').length, doc.getElementsByTagName('score-part').length, doc.getElementsByTagName('part-group').length],
        [{ kept: 'Piano', of: 2 }, 1, 1, 0]);
}

// ------------------------------------------------------------ 5. MEI as it is; what is refused
{
    const mei = readFileSync(join(ROOT, 'public/piano/first_two_hand_exercises/001_Czerny_Carl_-_Op_824_-_Nr_1.mei'), 'utf8');
    eq('5. an MEI file is passed through untouched, with no engraver at all', I.scoreToMei(null, { name: 'x.mei', data: bytes(mei) }, 'piano', dom), { name: 'x.mei', text: mei });
    eq('5. …for the drums too', I.scoreToMei(null, { name: 'x.mei', data: bytes(mei) }, 'drums', dom).text, mei);
    eq('5. MEI saved as .xml is MEI', I.scoreToMei(converter, { name: 'x.xml', data: bytes(mei) }, 'piano', dom), { name: 'x.mei', text: mei });
    eq('5. a byte-order mark is not part of the score', I.scoreToMei(null, { name: 'x.mei', data: bytes('﻿' + mei) }, 'piano', dom).text, mei);
    throws('5. not a score by its name', () => I.scoreToMei(converter, { name: 'song.mid', data: bytes('x') }, 'piano', dom), /not a score this app reads/);
    throws('5. not XML', () => I.scoreToMei(converter, { name: 'song.musicxml', data: bytes('this is << not xml') }, 'piano', dom), /not well-formed|not a MusicXML/);
    throws('5. XML that is not a score', () => I.scoreToMei(converter, { name: 'song.xml', data: bytes('<svg><g/></svg>') }, 'piano', dom), /not a MusicXML score/);
    throws('5. MusicXML for the drums: MEI only, and why', () => I.scoreToMei(converter, { name: 'beat.musicxml', data: bytes(duo) }, 'drums', dom), /MEI scores only/);
    throws('5. MusicXML with no music in it', () => I.scoreToMei(converter, { name: 'empty.musicxml', data: bytes('<score-partwise version="4.0"><part-list/></score-partwise>') }, 'piano', dom), /no notes in it/);
}

// ------------------------------------------------------------ 6. a ZIP
{
    const zip = zipSync({
        'set/one.mei': strToU8('<mei/>'), 'set/two.musicxml': strToU8(sampleXml), 'set/three.mxl': zipSync({ 'a.xml': strToU8(sampleXml) }),
        'set/notes.txt': strToU8('x'), '__MACOSX/set/._one.mei': strToU8('x'), 'set/.hidden.mei': strToU8('x'), 'other/one.mei': strToU8('<mei n="2"/>'),
        'set/four.xml': strToU8(sampleXml), 'set/sub/': new Uint8Array(0),
    });
    const entries = E.scoreEntriesFromZip(zip);
    eq('6. every score of a ZIP, whatever its kind, by name; the rest left out', entries.map(e => e.name), ['four.xml', 'one.mei', 'three.mxl', 'two.musicxml']);
    eq('6. two of one name in different folders: one', entries.filter(e => e.name === 'one.mei').length, 1);
    const converted = entries.map(e => I.scoreToMei(converter, e, 'piano', dom).name);
    eq('6. …each as MEI', converted, ['four.mei', 'one.mei', 'three.mei', 'two.mei']);
    eq('6. the collection is named for the ZIP', E.collectionNameFromZip('My Songs (2).zip'), 'My_Songs_2');
}

if (fails.length) {
    console.error(`✗ ${fails.length} of ${checks} checks failed:\n` + fails.map(f => '  ' + f).join('\n'));
    process.exit(1);
}
console.log(`✓ ${checks} checks passed`);
