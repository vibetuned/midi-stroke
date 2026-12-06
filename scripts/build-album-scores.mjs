/**
 * Offline pipeline: two albums typed in battuta, made into scores of the
 * library.
 *
 *   Schumann, Album für die Jugend, Op. 68 (43 pieces, two staves)
 *       → public/piano/schumann_op68/
 *   Concone, 50 Leçons de chant, Op. 9 (50 lessons: a voice staff over a
 *   piano part, three staves) — every lesson split in two:
 *       → public/saxo/concone_op9/    the voice, as an alto saxophone part
 *       → public/piano/concone_op9/   the piano part, on its two staves
 *
 * For each source file it:
 *   1. Takes the ossias out, keeping the main line (an ossia's notes would
 *      be more notes at the same moment: a chord nobody can play).
 *   2. Takes the page's footnotes out (the viewers draw no header or footer).
 *   3. Voice staff only: a choice of two notes on one stem becomes its lower
 *      note. Where the print shows which is which (Leçons 21 and 33), the
 *      upper head is the small one — the easier choice for the singer — and
 *      the top of Leçon 44's is far above anything else in the album.
 *   4. Writes a tremolo out: a half note with one slash through its stem is
 *      four eighths (Leçon 30's piano part carries its repeated chords on in
 *      that shorthand). The judge takes one key for one written note, and
 *      would call the three eighths after the first wrong.
 *   5. Gives the piece a tempo to open at when it prints only a word
 *      (WORD_BPM below): the app follows a number, and has none for "Andante".
 *   6. Writes the repeats out, as the library's scores have them
 *      (scripts/expand-repeats.mjs, which checks the result plays as the
 *      original) — on the whole score, before it is split, so both halves
 *      of a lesson have the same bars. A repeat with no start sign, after a
 *      final bar line inside the piece (Leçon 31: a theme, then variations
 *      with repeats), goes back to that bar line, not to the top of the
 *      piece: the start sign the print leaves out is written in first.
 *   7. Settles the ties, where the app and the engraver would read one
 *      differently (settleTies below): the page must not tie a note the app
 *      asks for, nor the app hold one the page shows struck. Four spellings
 *      do that, a few times in the two albums — a tie into a repeat, which
 *      names a beat and no note; a tied note that another voice strikes
 *      again; a tie from one voice to another; a tie between two notes that
 *      do not meet. npm run check:ties holds every score to the result.
 *   8. Concone: splits. The piano part's staves 2 and 3 become 1 and 2
 *      wherever a staff is named; a tempo word printed over the voice is
 *      put over the piano too. The voice is transposed up a major sixth by
 *      Verovio, key signatures and all, as the library's other saxophone
 *      scores are (scripts/build-saxo-scores.mjs): the written alto part,
 *      which sounds with the piano part as printed.
 *   9. Checks every file it writes, note by note, against its source: the
 *      same notes at the same times (a major sixth up, for the saxophone),
 *      the two halves of a lesson the same length, the saxophone's notes on
 *      the horn (B♭3–F6), nothing left that names a staff that is gone.
 *
 * Usage:  node scripts/build-album-scores.mjs <folder>
 *         <folder> holds schumann-op68/mei/*.mei and concone-op9/mei/*.mei.
 *         Then: npm run build:piano-manifest && npm run build:saxo-manifest
 */
import createVerovioModule from 'verovio/wasm';
import { VerovioToolkit } from 'verovio/esm';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = join(ROOT, 'public');
const SOURCE = process.argv[2] ? resolve(process.argv[2]) : null;
if (!SOURCE || !existsSync(join(SOURCE, 'schumann-op68/mei')) || !existsSync(join(SOURCE, 'concone-op9/mei'))) {
    console.error('Usage: node scripts/build-album-scores.mjs <folder with schumann-op68/mei and concone-op9/mei>');
    process.exit(2);
}

// ---- Configuration -------------------------------------------------------
/** Alto saxophone: the written part is a major sixth above what sounds. */
const SAX = { interval: 'M6', semitones: 9, lo: 58, hi: 89 };

/**
 * A tempo to open at, for a piece that prints a word and no metronome mark
 * (every Concone lesson; the Schumann edition prints a number on each piece):
 * beats a minute, the beat being the meter's — a dotted quarter in 6/8, 9/8
 * and 12/8; in 3/8 the eighth, half as fast again; in 2/2 the half note, at
 * two thirds of the figure. The middle of what each word usually means, and
 * the player's to change. The first that matches is taken.
 */
const WORD_BPM = [
    [/lento/i, 50],
    [/adagio/i, 56],
    [/larghetto/i, 60],
    [/andante sostenuto/i, 63],
    [/andante cantabile/i, 69],
    [/andante con moto|andantino/i, 80],
    [/quasi andante/i, 80],
    [/andante/i, 72],
    [/maestoso/i, 80],
    [/moderato cantabile|moderato assai/i, 88],
    [/allegro moderato/i, 108],
    [/moderato/i, 96],
    [/allegretto/i, 104],
    [/allegro vivace|vivace/i, 132],
    [/allegro/i, 120],
    [/cantabile/i, 76],
];

const SCHUMANN = { source: 'schumann-op68/mei', out: 'piano/schumann_op68' };
const CONCONE = { source: 'concone-op9/mei', piano: 'piano/concone_op9', saxo: 'saxo/concone_op9' };

// ---- DOM helpers ---------------------------------------------------------
const parse = text => new DOMParser().parseFromString(text, 'text/xml');
const serialize = doc => new XMLSerializer().serializeToString(doc);
const els = (parent, tag) => Array.from(parent.getElementsByTagName(tag));
const remove = el => el.parentNode?.removeChild(el);
const idOf = el => el.getAttribute?.('xml:id') || null;
const ancestor = (el, tag) => { let p = el.parentNode; while (p && p.nodeName !== tag) p = p.parentNode; return p ?? null; };
const REFS = ['startid', 'endid'];

/** Take out what points at something that is gone. Returns how many, by tag. */
function dropDangling(doc) {
    const gone = {};
    for (let pass = 0; pass < 4; pass++) {
        const ids = new Set(els(doc, '*').map(idOf).filter(Boolean).map(id => `#${id}`));
        let n = 0;
        for (const el of els(doc, '*')) {
            if (!el.parentNode) continue;
            const refs = REFS.map(a => el.getAttribute(a)).filter(Boolean);
            const plist = (el.getAttribute('plist') || '').split(/\s+/).filter(Boolean);
            if ([...refs, ...plist].some(r => !ids.has(r))) { remove(el); gone[el.nodeName] = (gone[el.nodeName] ?? 0) + 1; n++; }
        }
        if (n === 0) break;
    }
    return gone;
}

/** An ossia is its main staff: the alternative goes. */
function unwrapOssias(doc) {
    let n = 0;
    for (const ossia of els(doc, 'ossia')) {
        for (const child of Array.from(ossia.childNodes)) {
            if (child.nodeName === 'staff') ossia.parentNode.insertBefore(child, ossia);
        }
        remove(ossia);
        n++;
    }
    return n;
}

/**
 * A final bar line inside a piece ends a movement: a repeat after it that
 * has no start sign goes back to it, not to the top of the piece (which is
 * where the viewers, and Verovio, send a repeat with no start — and Verovio
 * cannot play Leçon 31 as it stands). The start signs such a piece leaves
 * out are written in: after the final bar line, and where the repeat before
 * ended.
 */
function startRepeatsAfterFinalBars(doc) {
    const measures = els(doc, 'measure');
    const sign = (k, side) => measures[k]?.getAttribute(side) ?? '';
    const ends = k => /^rpt(end|both)$/.test(sign(k, 'right')) || /^rpt(end|both)$/.test(sign(k + 1, 'left'));
    const starts = k => /^rpt(start|both)$/.test(sign(k, 'left')) || /^rpt(start|both)$/.test(sign(k - 1, 'right'));
    let added = 0, from = 0, open = false, movement = false;
    for (let k = 0; k < measures.length; k++) {
        if (starts(k)) open = true;
        if (ends(k)) {
            if (!open && movement && from > 0) { measures[from].setAttribute('left', 'rptstart'); added++; }
            open = false;
            from = k + 1;
        }
        if (sign(k, 'right') === 'end' && k < measures.length - 1) { from = k + 1; open = false; movement = true; }
    }
    return added;
}

const STEP = { c: 0, d: 1, e: 2, f: 3, g: 4, a: 5, b: 6 };
const height = note => Number(note.getAttribute('oct')) * 7 + (STEP[note.getAttribute('pname')] ?? 0);

/** On the voice staff, two heads on one stem are a choice: the lower note stays. */
function flattenVoiceChords(doc) {
    const renamed = new Map();
    for (const chord of els(doc, 'chord')) {
        if (ancestor(chord, 'staff')?.getAttribute('n') !== '1') continue;
        const notes = els(chord, 'note');
        if (notes.length === 0) { remove(chord); continue; }
        const keep = notes.reduce((a, b) => (height(b) < height(a) ? b : a));
        // The chord carries the rhythm and the stem; its marks go with the note.
        for (const attr of Array.from(chord.attributes)) {
            if (attr.name !== 'xml:id' && !keep.hasAttribute(attr.name)) keep.setAttribute(attr.name, attr.value);
        }
        for (const child of Array.from(chord.childNodes)) {
            if (child.nodeType === 1 && child.nodeName !== 'note') keep.appendChild(child);
        }
        if (idOf(chord) && idOf(keep)) renamed.set(`#${idOf(chord)}`, `#${idOf(keep)}`);
        chord.parentNode.replaceChild(keep, chord);
    }
    // A slur or a hairpin that held the chord holds the note.
    if (renamed.size) {
        for (const el of els(doc, '*')) {
            for (const a of REFS) if (renamed.has(el.getAttribute(a))) el.setAttribute(a, renamed.get(el.getAttribute(a)));
            const plist = el.getAttribute('plist');
            if (plist) el.setAttribute('plist', plist.split(/\s+/).map(r => renamed.get(r) ?? r).join(' '));
        }
    }
    return renamed.size;
}

/**
 * A note or chord with tremolo slashes through its stem, written out as the
 * notes it stands for, under one beam: the first is the note itself, and
 * keeps what was attached to it. Returns the ids of the notes it made.
 */
function writeOutTremolos(doc) {
    const made = new Set();
    for (const trem of els(doc, 'bTrem')) {
        const held = Array.from(trem.childNodes).find(n => n.nodeType === 1 && ['note', 'chord'].includes(n.nodeName));
        const unit = Number(trem.getAttribute('unitdur')), dur = Number(held?.getAttribute('dur')), dots = Number(held?.getAttribute('dots') || 0);
        const times = (unit / dur) * (2 - 1 / 2 ** dots);
        const tied = held && [held, ...els(held, 'note')].some(n => n.hasAttribute('tie'));
        if (!held || !Number.isInteger(times) || times < 2 || tied) continue;   // left as it is, and said so
        held.setAttribute('dur', String(unit));
        held.removeAttribute('dots');
        const copies = [];
        for (let k = 2; k <= times; k++) {
            const copy = held.cloneNode(true);
            for (const el of [copy, ...els(copy, '*')]) {
                if (idOf(el)) { el.setAttribute('xml:id', `${idOf(el)}-t${k}`); made.add(idOf(el)); }
                // An accidental is printed once in its bar: the copies only sound it.
                if (el.nodeName === 'note' && el.hasAttribute('accid')) { el.setAttribute('accid.ges', el.getAttribute('accid')); el.removeAttribute('accid'); }
            }
            // A mark on the note — an accent, a fingering — is said once.
            for (const child of Array.from(copy.childNodes)) if (child.nodeType === 1 && child.nodeName !== 'note') copy.removeChild(child);
            copies.push(copy);
        }
        const beam = trem.parentNode.nodeName === 'beam' ? null : doc.createElementNS(trem.namespaceURI, 'beam');
        if (beam) {
            if (idOf(trem)) beam.setAttribute('xml:id', idOf(trem));
            for (const el of [held, ...copies]) beam.appendChild(el);
            trem.parentNode.replaceChild(beam, trem);
        } else {
            for (const el of [held, ...copies]) trem.parentNode.insertBefore(el, trem);
            remove(trem);
        }
    }
    return made;
}

/** The tempo a score opens at, in quarter notes a minute — from its numbers, or null. */
function statedBpm(doc) {
    const scoreDef = els(doc, 'scoreDef')[0];
    const firstMeasure = els(doc, 'measure')[0];
    for (const el of [scoreDef, ...(firstMeasure ? els(firstMeasure, 'tempo') : [])]) {
        if (!el) continue;
        if (el.getAttribute('midi.bpm')) return Number(el.getAttribute('midi.bpm'));
        if (el.getAttribute('mm')) return Number(el.getAttribute('mm'));   // read in its own unit by the app
    }
    return null;
}

/** Give a piece with a tempo word and no number one to open at (WORD_BPM). */
function setOpeningTempo(doc) {
    const stated = statedBpm(doc);
    const firstMeasure = els(doc, 'measure')[0];
    const word = (firstMeasure ? els(firstMeasure, 'tempo') : []).map(t => t.textContent.trim()).find(Boolean) ?? '';
    if (stated !== null) return { bpm: stated, word, from: 'print' };
    const hit = WORD_BPM.find(([re]) => re.test(word));
    if (!hit) return { bpm: null, word, from: 'none' };
    const scoreDef = els(doc, 'scoreDef')[0];
    const count = Number(scoreDef.getAttribute('meter.count')), unit = Number(scoreDef.getAttribute('meter.unit'));
    const cut = scoreDef.getAttribute('meter.sym') === 'cut';
    // The beat, in quarter notes.
    let beat = 4 / (unit || 4);
    let perMinute = hit[1];
    if (unit === 8 && count % 3 === 0 && count > 3) beat = 1.5;
    else if (unit === 8 && count === 3) perMinute *= 1.5;       // three quick beats, not one slow one
    else if (cut || unit === 2) { beat = 2; perMinute *= 2 / 3; }
    const bpm = Math.round(perMinute * beat);
    scoreDef.setAttribute('midi.bpm', String(bpm));
    return { bpm, word, from: 'word' };
}

// ---- Verovio -------------------------------------------------------------
const VerovioModule = await createVerovioModule();
const newToolkit = () => { const t = new VerovioToolkit(VerovioModule); t.setOptions({ header: 'none', footer: 'none' }); return t; };
let tk = newToolkit();
// A toolkit of its own: Verovio's setOptions merges, and a transposition left on would be applied again.
const transposer = new VerovioToolkit(VerovioModule);
transposer.setOptions({ header: 'none', footer: 'none', transpose: SAX.interval });

/** Every note and rest of a score as Verovio plays it: where it starts, and its pitch. */
function played(text) {
    const at = new Map();
    let length = 0, measures = 0;
    try {
        if (!tk.loadData(text)) throw new Error('Verovio could not load it');
        for (const e of tk.renderToTimemap({ includeMeasures: true, includeRests: true })) {
            length = Math.max(length, e.qstamp);
            if (e.measureOn) measures++;
            // A bar played again is "<id>-rend2": the first time through is the note's own.
            for (const id of e.on ?? []) if (!at.has(id)) at.set(id, { q: Math.round(e.qstamp * 1000), pitch: tk.getMIDIValuesForElement(id).pitch });
            for (const id of e.restsOn ?? []) if (!at.has(id)) at.set(id, { q: Math.round(e.qstamp * 1000), rest: true });
        }
        return { at, length: Math.round(length * 1000), measures, svg: tk.renderToSVG(1, {}).length };
    } catch (e) {
        // A throw inside the engraver leaves it in no state to go on with.
        tk = newToolkit();
        return { at, length: -1, measures: -1, svg: 0, threw: String(e?.message ?? e) };
    }
}

/** The staff each note, chord and rest of a score is written on. */
function staffOfEach(doc) {
    const of = new Map();
    for (const staff of els(doc, 'staff')) {
        for (const tag of ['note', 'chord', 'rest', 'mRest', 'space']) {
            for (const el of els(staff, tag)) if (idOf(el)) of.set(idOf(el), staff.getAttribute('n'));
        }
    }
    return of;
}

// ---- Ties ----------------------------------------------------------------
/**
 * A score's ties, written so that the app holds exactly the notes the page
 * ties. The app (src/utils/timemap.ts, src/utils/mei.ts completeTies) joins
 * a tied note to the note of its pitch that begins as it ends; Verovio draws,
 * and plays, what the tie names. They part in four places:
 *
 *   - A tie that leaves its note for a beat (@tstamp2) and names no note: the
 *     tie into a repeat, or out of a first ending. With the repeats written
 *     out the note it reaches is the next one; the app finds it there, and
 *     Verovio draws half a tie and strikes the note. The note is named.
 *   - A tie marked on its notes (@tie) while another voice of the staff
 *     strikes the same pitch as the tied note goes on (a pedal note under a
 *     bass that repeats it): the app takes the first note it finds there for
 *     the tie's end, and asks for neither. The tie is written between its two
 *     notes, and the other voice's note is struck.
 *   - A tie from one voice to another, whose voice comes back later on the
 *     same pitch: completeTies takes that later note for its end. Written in
 *     the bar of its other note, it is left as it is.
 *   - A tie between two notes that do not meet (a note held under an upbeat
 *     its own voice goes on to play): it joins nothing in the app, which asks
 *     for the second note. It is left out, and the page shows the note struck.
 *
 * Only ties are touched: no note is changed. Returns what was done, and what
 * it could not settle.
 */
function settleTies(doc) {
    const done = { named: 0, byNote: 0, moved: 0, dropped: 0 };
    const unsettled = [];
    const byId = new Map();
    for (const el of els(doc, '*')) if (idOf(el)) byId.set(idOf(el), el);
    const ties = els(doc, 'tie');
    const notes = els(doc, 'note').filter(n => idOf(n) && !n.getAttribute('grace') && !(n.parentNode.nodeName === 'chord' && n.parentNode.getAttribute('grace')));
    const marks = n => n.getAttribute('tie') || '';
    if (!ties.length && !notes.some(n => marks(n))) return { done, unsettled };

    // Each note's own start and end, tied or not (milliseconds, of one tempo map), its pitch and its staff.
    const info = new Map();
    try {
        if (!tk.loadData(serialize(doc))) throw new Error('Verovio could not load it');
        tk.renderToTimemap({});
        for (const n of notes) {
            const v = tk.getMIDIValuesForElement(idOf(n));
            if (v?.pitch) info.set(n, { on: v.time, off: v.time + v.duration, pitch: v.pitch, staff: ancestor(n, 'staff')?.getAttribute('n') });
        }
    } catch (e) {
        tk = newToolkit();
        return { done, unsettled: [`its ties could not be read: ${String(e?.message ?? e)}`] };
    }
    const meets = (a, b) => Math.abs(info.get(a).off - info.get(b).on) <= 2;
    /** The notes of `start`'s pitch, on its staff, that begin as it ends. */
    const arriving = start => {
        const s = info.get(start);
        return notes.filter(n => n !== start && info.has(n) && info.get(n).pitch === s.pitch && info.get(n).staff === s.staff && meets(start, n));
    };

    // Each voice's events in order, across the bar lines, as completeTies walks them.
    const EVENTS = new Set(['note', 'chord', 'rest', 'mRest', 'space', 'mSpace', 'multiRest']);
    const children = el => Array.from(el.childNodes).filter(n => n.nodeType === 1);
    const nextOf = new Map(), prevOf = new Map(), eventOf = new Map(), lastIn = new Map();
    for (const measure of els(doc, 'measure')) {
        children(measure).filter(el => el.nodeName === 'staff').forEach((staff, si) => children(staff).filter(el => el.nodeName === 'layer').forEach((layer, li) => {
            const voice = `${staff.getAttribute('n') || si + 1}/${layer.getAttribute('n') || li + 1}`;
            const walk = parent => {
                for (const el of children(parent)) {
                    if (!EVENTS.has(el.nodeName)) { walk(el); continue; }   // beams, tuplets
                    if (el.getAttribute('grace')) continue;
                    const prev = lastIn.get(voice) ?? null;
                    if (prev) nextOf.set(prev, el);
                    prevOf.set(el, prev); nextOf.set(el, null); lastIn.set(voice, el); eventOf.set(el, el);
                    if (el.nodeName === 'chord') for (const n of children(el)) if (n.nodeName === 'note') eventOf.set(n, el);
                }
            };
            walk(layer);
        }));
    }
    const written = n => `${n.getAttribute('pname')}${n.getAttribute('oct')}`;
    const inEvent = (ev, note) => (!ev ? [] : ev.nodeName === 'note' ? [ev] : ev.nodeName === 'chord' ? children(ev).filter(n => n.nodeName === 'note') : []).find(n => written(n) === written(note)) ?? null;
    /** The note of `note`'s pitch in the next event of its voice, or in the one before. */
    const following = note => inEvent(nextOf.get(eventOf.get(note) ?? note), note);
    const preceding = note => inEvent(prevOf.get(eventOf.get(note) ?? note), note);
    const chordMarks = n => (n.parentNode.nodeName === 'chord' ? n.parentNode.getAttribute('tie') || '' : '');
    /** Take out of a note's @tie the end of a tie (the "t", or the "t" in "m"), or its start. */
    const unmark = (n, what) => {
        const m = marks(n);
        const left = what === 'end' ? (m.includes('m') ? 'i' : m.replace('t', '')) : (m.includes('m') ? 't' : m.replace('i', ''));
        if (left) n.setAttribute('tie', left); else n.removeAttribute('tie');
    };
    const bare = ref => (ref || '').replace(/^#/, '');

    // A tie to a beat, with its note there: the note is named.
    for (const tie of ties) {
        if (!tie.getAttribute('startid') || tie.getAttribute('endid') || !tie.getAttribute('tstamp2')) continue;
        const start = byId.get(bare(tie.getAttribute('startid')));
        if (start?.nodeName !== 'note' || !info.has(start)) continue;
        const there = arriving(start);
        const end = there.find(n => /[mt]/.test(marks(n))) ?? there.find(n => eventOf.get(n) === nextOf.get(eventOf.get(start))) ?? there[0];
        if (!end) continue;
        tie.setAttribute('endid', `#${idOf(end)}`);
        tie.removeAttribute('tstamp2');
        tie.removeAttribute('tstamp');
        // Its own mark of a tie's end goes, unless a marked note of its voice leads into it too.
        const before = preceding(end);
        if (/[mt]/.test(marks(end)) && !(before && /[im]/.test(marks(before) || chordMarks(before)))) unmark(end, 'end');
        done.named++;
    }

    // A tie marked on its notes, with another voice on the pitch where it goes on: between its two notes.
    for (const start of notes) {
        if (!info.has(start)) continue;
        const own = /[im]/.test(marks(start));
        if (!own && !/[im]/.test(chordMarks(start))) continue;
        const end = following(start);
        if (!end || !info.has(end) || !meets(start, end) || !arriving(start).some(n => n !== end)) continue;
        if (!own) { unsettled.push(`a chord's tie with another voice on one of its pitches (${idOf(start)})`); continue; }
        const tie = doc.createElementNS(start.namespaceURI, 'tie');
        tie.setAttribute('startid', `#${idOf(start)}`);
        tie.setAttribute('endid', `#${idOf(end)}`);
        ancestor(start, 'measure').appendChild(tie);
        unmark(start, 'start');
        if (/[mt]/.test(marks(end))) unmark(end, 'end');
        done.byNote++;
    }

    // A tie between two notes by name: one that joins nothing, and one between voices.
    for (const tie of els(doc, 'tie')) {
        const start = byId.get(bare(tie.getAttribute('startid'))), end = byId.get(bare(tie.getAttribute('endid')));
        if (start?.nodeName !== 'note' || end?.nodeName !== 'note' || !info.has(start) || !info.has(end)) continue;
        const next = following(start);
        if (next === end) continue;
        if (!meets(start, end)) {
            if (next && info.has(next) && meets(start, next)) continue;   // copied with its bars: completeTies finds the note
            if (arriving(start).length) { unsettled.push(`a tie between two notes that do not meet, with a note of the pitch where the first ends (${idOf(start)})`); continue; }
            remove(tie);
            done.dropped++;
            continue;
        }
        // Where completeTies would point it elsewhere, written in `bar`: it trusts the end in the tie's own bar.
        const startBar = ancestor(start, 'measure'), endBar = ancestor(end, 'measure');
        const repointed = bar => (startBar === bar || (endBar !== bar && next) ? !!next : !!preceding(end) && preceding(end) !== start);
        const home = ancestor(tie, 'measure');
        if (!repointed(home)) continue;
        const other = home === startBar ? endBar : startBar;
        if (repointed(other)) { unsettled.push(`a tie between voices the app would move wherever it is written (${idOf(start)})`); continue; }
        other.appendChild(tie);
        done.moved++;
    }
    return { done, unsettled };
}

// ---- The split -----------------------------------------------------------
/**
 * A tempo word belongs to the whole score: where it is printed over a staff
 * that is going, it is put on whatever starts at the same moment on the top
 * staff that stays — else at the start of its bar.
 */
function reanchorTempos(doc, at, keep, warnings) {
    const staffOf = staffOfEach(doc);
    const top = keep[0];
    const chordOf = id => { const el = els(doc, 'note').find(n => idOf(n) === id); return el?.parentNode?.nodeName === 'chord' ? idOf(el.parentNode) ?? id : id; };
    for (const tempo of els(doc, 'tempo')) {
        const start = tempo.getAttribute('startid')?.slice(1) ?? null;
        const named = (tempo.getAttribute('staff') || '').split(/\s+/).filter(Boolean);
        const on = start ? staffOf.get(start) ?? named[0] : named[0];
        if (on && keep.includes(on)) continue;
        tempo.setAttribute('staff', top);
        if (!start) continue;   // by its beat: only the staff changes
        // The moment it stands at: its note's, or the first note's of the chord it holds.
        const first = idOf(els(doc, 'chord').find(c => idOf(c) === start)?.getElementsByTagName('note').item(0) ?? { getAttribute: () => null });
        const q = (at.get(start) ?? at.get(first ?? ''))?.q;
        const measure = ancestor(tempo, 'measure');
        const here = [];
        for (const staff of els(measure, 'staff')) {
            if (!keep.includes(staff.getAttribute('n'))) continue;
            for (const tag of ['note', 'rest', 'mRest']) {
                for (const el of els(staff, tag)) {
                    const e = at.get(idOf(el));
                    if (e) here.push({ id: idOf(el), q: e.q, staff: staff.getAttribute('n'), rest: tag !== 'note' });
                }
            }
        }
        here.sort((a, b) => keep.indexOf(a.staff) - keep.indexOf(b.staff) || a.q - b.q);
        const same = q === undefined ? null : here.find(e => e.q === q);
        if (same) { tempo.setAttribute('startid', `#${same.rest ? same.id : chordOf(same.id)}`); continue; }
        const starts = here.length ? Math.min(...here.map(e => e.q)) : undefined;
        tempo.removeAttribute('startid');
        tempo.setAttribute('tstamp', '1');
        if (q !== starts) warnings.push(`"${tempo.textContent.trim()}" (bar ${measure.getAttribute('n')}) put at the start of its bar: nothing starts with it on the staves kept`);
    }
    // One word, once: the same words at the same place twice are one.
    const seen = new Set();
    for (const tempo of els(doc, 'tempo')) {
        const key = [idOf(ancestor(tempo, 'measure')), tempo.getAttribute('startid'), tempo.getAttribute('tstamp'), tempo.textContent.trim()].join('|');
        if (seen.has(key)) remove(tempo); else seen.add(key);
    }
}

/** Keep the staves named, numbered from 1 in that order, and nothing of the others. */
function keepStaves(doc, keep, warnings) {
    const renumber = new Map(keep.map((n, i) => [n, String(i + 1)]));
    for (const el of [...els(doc, 'staffDef'), ...els(doc, 'staff')]) {
        const n = el.getAttribute('n');
        if (renumber.has(n)) el.setAttribute('n', renumber.get(n)); else remove(el);
    }
    for (const grp of els(doc, 'staffGrp')) if (grp.parentNode && els(grp, 'staffDef').length === 0) remove(grp);
    for (const el of els(doc, '*')) {
        if (!el.parentNode || el.nodeName === 'staff' || !el.hasAttribute('staff')) continue;
        const named = el.getAttribute('staff').split(/\s+/).filter(Boolean);
        const kept = named.filter(n => renumber.has(n)).map(n => renumber.get(n));
        if (kept.length) { el.setAttribute('staff', kept.join(' ')); continue; }
        if (ancestor(el, 'layer')) {
            // A note drawn on a staff that is gone: it comes home.
            el.removeAttribute('staff');
            warnings.push(`a ${el.nodeName} drawn on staff ${named.join(' ')} stays on its own`);
        } else remove(el);
    }
    return dropDangling(doc);
}

// ---- Names ---------------------------------------------------------------
/** "13-mai-lieber-mai.mei", titled "Mai, lieber Mai, – bald bist du wieder da!" → "13_Mai,_lieber_Mai.mei". */
function schumannName(file, doc) {
    const number = basename(file).slice(0, 2);
    const title = els(doc, 'title').map(t => t.textContent.trim()).find(Boolean) ?? '';
    const untitled = /^Nr\.\s*\d+/.test(title);
    const short = untitled ? 'Ohne Titel' : title.split(/\s[–-]\s|\(/)[0].replace(/[!?.,;:\s]+$/, '').trim();
    return `${number}_${short.replace(/\s+/g, '_')}.mei`.normalize('NFC');
}
const conconeName = file => `Leçon_${basename(file).slice(0, 2)}.mei`.normalize('NFC');

// ---- Main ----------------------------------------------------------------
const work = mkdtempSync(join(tmpdir(), 'albums-'));
const problems = [];
const fail = (file, why) => { problems.push(`${file}: ${why}`); };

/** Steps 1–4, on the whole score; the result waits in the work folder for its repeats. */
function prepare(album, file) {
    const doc = parse(readFileSync(file, 'utf8'));
    const startSigns = startRepeatsAfterFinalBars(doc);
    const sourceText = serialize(doc);
    const ossiaNotes = new Set(els(doc, 'oStaff').flatMap(o => els(o, 'note').map(idOf)));
    const ossias = unwrapOssias(doc);
    for (const tag of ['pgFoot', 'pgHead']) els(doc, tag).forEach(remove);
    const choices = album === 'concone' ? flattenVoiceChords(doc) : 0;
    const tremolos = els(doc, 'bTrem').length;
    const writtenOut = writeOutTremolos(doc);
    if (els(doc, 'bTrem').length) fail(file, `${els(doc, 'bTrem').length} tremolos could not be written out`);
    const gone = dropDangling(doc);
    // The same notes at the same times as the source, the ossias' and the choices' apart.
    // (Before the tempo is set: how long a grace note takes from its note goes by the tempo.)
    const before = played(sourceText), after = played(serialize(doc));
    const tempo = setOpeningTempo(doc);
    const text = serialize(doc);
    if (before.threw || after.threw) fail(file, `Verovio threw on ${before.threw ? 'the source' : 'the prepared score'}`);
    for (const [id, e] of after.at) {
        const b = before.at.get(id);
        if (writtenOut.has(id)) continue;
        if (!b) fail(file, `${id} is not in the source`);
        else if (b.q !== e.q || b.pitch !== e.pitch) fail(file, `${id} moved: ${b.q}/${b.pitch} → ${e.q}/${e.pitch}`);
    }
    const lost = [...before.at.keys()].filter(id => !after.at.has(id) && !ossiaNotes.has(id));
    if (lost.length !== choices) fail(file, `${lost.length} notes lost for ${choices} choices of two`);
    if (before.length !== after.length) fail(file, `length ${before.length} → ${after.length}`);
    const out = join(work, album, basename(file));
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, text);
    return { file, out, ossias, choices, tremolos, gone, tempo, startSigns, sourceBars: els(doc, 'measure').length };
}

const sources = album => readdirSync(join(SOURCE, album)).filter(f => f.endsWith('.mei')).sort().map(f => join(SOURCE, album, f));
const schumann = sources(SCHUMANN.source).map(f => prepare('schumann', f));
const concone = sources(CONCONE.source).map(f => prepare('concone', f));

// 5. The repeats, written out and checked by the library's own tool.
const HAS_FORM = /\b(left|right)="rpt(start|end|both)"|<ending\b|<expansion\b|<repeatMark\b/;
const withForm = [...schumann, ...concone].filter(p => HAS_FORM.test(readFileSync(p.out, 'utf8')));
// (A process a file: one the engraver cannot play must not take the others with it.)
for (const p of withForm) {
    const expander = spawnSync(process.execPath, [join(ROOT, 'scripts/expand-repeats.mjs'), p.out], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const said = (expander.stdout + expander.stderr).split('\n').find(line => /^[✓✗]/.test(line)) ?? '';
    if (HAS_FORM.test(readFileSync(p.out, 'utf8'))) fail(p.file, `its repeats are not written out — ${said.replace(/^✗ \S+: /, '') || `the expander stopped (${expander.status})`}`);
    else p.expanded = true;
}

// 7. The ties, as the app and the page both read them. A second pass must find nothing left to do.
for (const p of [...schumann, ...concone]) {
    const doc = parse(readFileSync(p.out, 'utf8'));
    const { done, unsettled } = settleTies(doc);
    for (const why of unsettled) fail(p.file, why);
    p.ties = done;
    if (!Object.values(done).some(Boolean)) continue;
    const again = settleTies(doc);
    if (Object.values(again.done).some(Boolean) || again.unsettled.length) fail(p.file, `its ties are not settled in one pass (${JSON.stringify(again.done)})`);
    writeFileSync(p.out, serialize(doc));
}

const clean = folder => {
    const dir = join(PUBLIC, folder);
    mkdirSync(dir, { recursive: true });
    for (const f of readdirSync(dir)) if (f.endsWith('.mei')) rmSync(join(dir, f));
    return dir;
};
const NOTE = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const noteName = m => `${NOTE[m % 12]}${Math.floor(m / 12) - 1}`;
const rangeOf = at => { const ps = [...at.values()].filter(e => !e.rest).map(e => e.pitch); return [Math.min(...ps), Math.max(...ps)]; };
const report = [];

// Schumann: the whole score is the piano piece.
{
    const dir = clean(SCHUMANN.out);
    for (const p of schumann) {
        const text = readFileSync(p.out, 'utf8');
        const doc = parse(text);
        const name = schumannName(p.file, doc);
        const now = played(text);
        if (els(doc, 'staffDef').length !== 2) fail(p.file, 'not two staves');
        if (!now.svg) fail(p.file, 'does not draw');
        writeFileSync(join(dir, name), text);
        report.push({ to: `${SCHUMANN.out}/${name}`, bars: `${p.sourceBars}${p.expanded ? `→${now.measures}` : ''}`, notes: [...now.at.values()].filter(e => !e.rest).length, range: rangeOf(now.at), ...p });
    }
}

// Concone: two scores a lesson.
{
    const pianoDir = clean(CONCONE.piano), saxoDir = clean(CONCONE.saxo);
    for (const p of concone) {
        const text = readFileSync(p.out, 'utf8');
        const whole = played(text);
        const staffOf = staffOfEach(parse(text));
        const name = conconeName(p.file);
        const warnings = [];

        // The piano part.
        const pianoDoc = parse(text);
        reanchorTempos(pianoDoc, whole.at, ['2', '3'], warnings);
        keepStaves(pianoDoc, ['2', '3'], warnings);
        const pianoText = serialize(pianoDoc);
        const piano = played(pianoText);
        const pianoIds = [...whole.at.keys()].filter(id => staffOf.get(id) !== '1');
        for (const id of pianoIds) {
            const a = whole.at.get(id), b = piano.at.get(id);
            if (!b) fail(p.file, `piano: ${id} is gone`);
            else if (a.q !== b.q || a.pitch !== b.pitch) fail(p.file, `piano: ${id} moved: ${a.q}/${a.pitch} → ${b.q}/${b.pitch}`);
        }
        if (piano.at.size !== pianoIds.length) fail(p.file, `piano: ${piano.at.size} notes and rests for ${pianoIds.length}`);
        if (els(pianoDoc, 'staffDef').length !== 2) fail(p.file, 'piano: not two staves');
        if (els(pianoDoc, '*').some(el => (el.getAttribute('staff') || el.getAttribute('n') || '').split(/\s+/).includes('3') && ['staff', 'staffDef'].includes(el.nodeName))) fail(p.file, 'piano: a third staff is left');
        if (els(pianoDoc, '*').some(el => el.nodeName !== 'staff' && el.hasAttribute('staff') && el.getAttribute('staff').split(/\s+/).some(n => !['1', '2'].includes(n)))) fail(p.file, 'piano: something names a staff that is gone');

        // The saxophone part.
        const voiceDoc = parse(text);
        reanchorTempos(voiceDoc, whole.at, ['1'], warnings);
        keepStaves(voiceDoc, ['1'], warnings);
        if (!transposer.loadData(serialize(voiceDoc))) { fail(p.file, 'saxophone: Verovio could not load the voice'); continue; }
        const saxoText = transposer.getMEI({});
        const saxo = played(saxoText);
        const saxoDoc = parse(saxoText);
        const voiceIds = [...whole.at.keys()].filter(id => staffOf.get(id) === '1');
        for (const id of voiceIds) {
            const a = whole.at.get(id), b = saxo.at.get(id);
            if (!b) fail(p.file, `saxophone: ${id} is gone`);
            else if (a.q !== b.q || (!a.rest && a.pitch + SAX.semitones !== b.pitch)) fail(p.file, `saxophone: ${id}: ${a.q}/${a.pitch} → ${b.q}/${b.pitch}`);
        }
        if (saxo.at.size !== voiceIds.length) fail(p.file, `saxophone: ${saxo.at.size} notes and rests for ${voiceIds.length}`);
        const [lo, hi] = rangeOf(saxo.at);
        if (lo < SAX.lo || hi > SAX.hi) fail(p.file, `saxophone: ${noteName(lo)}–${noteName(hi)} is off the horn`);
        if (els(saxoDoc, 'staffDef').length !== 1 || els(saxoDoc, 'chord').length) fail(p.file, 'saxophone: not one staff of single notes');
        if (els(saxoDoc, 'staff').some(s => els(s, 'layer').length !== 1)) fail(p.file, 'saxophone: more than one voice on the staff');

        // The two halves of a lesson are the same bars.
        if (piano.measures !== saxo.measures || piano.measures !== whole.measures) fail(p.file, `bars: ${whole.measures} whole, ${piano.measures} piano, ${saxo.measures} saxophone`);
        if (piano.length !== whole.length || saxo.length !== whole.length) fail(p.file, `length: ${whole.length} whole, ${piano.length} piano, ${saxo.length} saxophone`);
        if (!piano.svg || !saxo.svg) fail(p.file, 'does not draw');

        writeFileSync(join(pianoDir, name), pianoText);
        writeFileSync(join(saxoDir, name), saxoText);
        const keys = [...new Set(els(saxoDoc, '*').map(el => el.getAttribute('keysig') || (el.nodeName === 'keySig' ? el.getAttribute('sig') : null)).filter(Boolean))];
        const bars = `${p.sourceBars}${p.expanded ? `→${whole.measures}` : ''}`;
        report.push({ to: `${CONCONE.piano}/${name}`, bars, notes: [...piano.at.values()].filter(e => !e.rest).length, range: rangeOf(piano.at), ...p, warnings });
        report.push({ to: `${CONCONE.saxo}/${name}`, bars, notes: [...saxo.at.values()].filter(e => !e.rest).length, range: [lo, hi], keys, ...p, warnings: [] });
    }
}
rmSync(work, { recursive: true, force: true });

// ---- Report --------------------------------------------------------------
const tiesSaid = t => !t ? '' : [t.named ? `${t.named} ties into a repeat given their note` : '', t.byNote ? `${t.byNote} ties written between their notes` : '', t.moved ? `${t.moved} ties between voices moved to their other bar` : '', t.dropped ? `${t.dropped} ties that join nothing left out` : ''].filter(Boolean).join(', ');
console.log('bars      notes  range      opens at                           file');
for (const r of report) {
    const tempo = r.tempo.bpm === null ? `— ("${r.tempo.word}")` : `♩ = ${r.tempo.bpm}${r.tempo.from === 'word' ? ` (${r.tempo.word})` : ''}`;
    const extra = [r.ossias ? `${r.ossias} ossia` : '', r.choices ? `${r.choices} choices of two` : '', r.tremolos ? `${r.tremolos} tremolos written out` : '', r.startSigns ? `${r.startSigns} start signs written in` : '', tiesSaid(r.ties), r.keys ? `keys ${r.keys.join(' ')}` : ''].filter(Boolean).join(', ');
    console.log(`${r.bars.padEnd(9)} ${String(r.notes).padStart(5)}  ${`${noteName(r.range[0])}–${noteName(r.range[1])}`.padEnd(10)} ${tempo.padEnd(34)} ${r.to}${extra ? `  [${extra}]` : ''}`);
    for (const w of r.warnings ?? []) console.log(`            · ${w}`);
}
const untimed = report.filter(r => r.tempo.bpm === null);
console.log(`\n${report.length} scores written. ${untimed.length} open at no tempo of their own.`);
if (problems.length) {
    console.log(`\n${problems.length} problems:`);
    for (const p of problems.slice(0, 80)) console.log(`  ✗ ${p.replace(SOURCE + '/', '')}`);
    process.exit(1);
}
console.log('Every note checked against its source.');
