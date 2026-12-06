/**
 * MusicXML helpers for the theory course exercises.
 *
 * An exercise is a worksheet/answer MusicXML pair produced by the same
 * generator: same measures, same rhythm. The worksheet leaves gaps — either
 * whole-measure rests or chords with only some voices given — and the answer
 * fills them. A "slot" is one chord-event the student must complete.
 *
 * Rendering works from the answer's rhythm skeleton: given pitches stay
 * fixed, student pitches are spliced in (colored), unfilled slots become
 * rests. Direction words ("IV", "?", …) always come from the worksheet so
 * answer-side annotations don't leak the solution before reveal.
 */

export interface NoteSpec {
    step: string;   // C D E F G A B
    alter: number;  // -2..2
    octave: number;
    midi: number;
}

export interface ExerciseSlot {
    index: number;        // position in ParsedExercise.slots
    measureIndex: number; // 0-based measure position in the part
    eventIndex: number;   // 0-based chord-event position within the measure
    staff: string | null; // grand-staff number of the answer event ('1' treble, '2' bass)
    given: NoteSpec[];    // pitches the worksheet already provides
    answer: NoteSpec[];   // the full solution chord (given ⊆ answer)
}

export interface ParsedExercise {
    worksheetDoc: Document;
    answerDoc: Document;
    slots: ExerciseSlot[];
    fifths: number;
    minMidi: number;
    maxMidi: number;
    measureCount: number;
}

export type SlotStatus = 'correct' | 'wrong';

export interface RenderColors {
    entered: string;
    correct: string;
    wrong: string;
    reveal: string;
    placeholder: string;
    selected: string;
}

const STEP_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARP_SPELLINGS: Array<[string, number]> = [
    ['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0],
    ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0],
];
const FLAT_SPELLINGS: Array<[string, number]> = [
    ['C', 0], ['D', -1], ['D', 0], ['E', -1], ['E', 0], ['F', 0],
    ['G', -1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0],
];
const SHARP_ORDER = 'FCGDAEB';
const FLAT_ORDER = 'BEADGCF';
const ACCIDENTAL_NAMES: Record<number, string> = {
    [-2]: 'flat-flat', [-1]: 'flat', 0: 'natural', 1: 'sharp', 2: 'double-sharp',
};

export function midiFromParts(step: string, alter: number, octave: number): number {
    return (octave + 1) * 12 + STEP_PC[step] + alter;
}

/** Spell a MIDI number using sharps in sharp keys, flats in flat keys. */
export function spellMidi(midi: number, fifths: number): NoteSpec {
    const table = fifths < 0 ? FLAT_SPELLINGS : SHARP_SPELLINGS;
    const [step, alter] = table[((midi % 12) + 12) % 12];
    const octave = Math.floor(midi / 12) - 1;
    return { step, alter, octave, midi };
}

/** The alteration the key signature applies to a step (e.g. F -> +1 in G major). */
export function keyAlter(step: string, fifths: number): number {
    if (fifths > 0 && SHARP_ORDER.slice(0, fifths).includes(step)) return 1;
    if (fifths < 0 && FLAT_ORDER.slice(0, -fifths).includes(step)) return -1;
    return 0;
}

function childElements(parent: Element, tag: string): Element[] {
    return Array.from(parent.children).filter(el => el.tagName === tag);
}

function noteSpec(noteEl: Element): NoteSpec | null {
    const pitch = noteEl.getElementsByTagName('pitch')[0];
    if (!pitch) return null; // rest
    const step = pitch.getElementsByTagName('step')[0]?.textContent ?? 'C';
    const alter = parseInt(pitch.getElementsByTagName('alter')[0]?.textContent ?? '0', 10) || 0;
    const octave = parseInt(pitch.getElementsByTagName('octave')[0]?.textContent ?? '4', 10);
    return { step, alter, octave, midi: midiFromParts(step, alter, octave) };
}

/** Group a measure's direct-child <note> elements into chord events. */
function measureEvents(measure: Element): Element[][] {
    const events: Element[][] = [];
    for (const note of childElements(measure, 'note')) {
        if (note.getElementsByTagName('chord').length > 0 && events.length > 0) {
            events[events.length - 1].push(note);
        } else {
            events.push([note]);
        }
    }
    return events;
}

function partMeasures(doc: Document): Element[] {
    const part = doc.getElementsByTagName('part')[0];
    return part ? childElements(part, 'measure') : [];
}

export function parseExercise(worksheetXml: string, answerXml: string): ParsedExercise {
    const parser = new DOMParser();
    const worksheetDoc = parser.parseFromString(worksheetXml, 'text/xml');
    const answerDoc = parser.parseFromString(answerXml, 'text/xml');

    const wMeasures = partMeasures(worksheetDoc);
    const aMeasures = partMeasures(answerDoc);
    if (wMeasures.length === 0 || wMeasures.length !== aMeasures.length) {
        throw new Error(`Worksheet/answer measure mismatch (${wMeasures.length} vs ${aMeasures.length})`);
    }

    const fifthsEl = answerDoc.getElementsByTagName('fifths')[0];
    const fifths = parseInt(fifthsEl?.textContent ?? '0', 10) || 0;

    const slots: ExerciseSlot[] = [];
    let minMidi = 127, maxMidi = 0;

    const dedupeByMidi = (specs: NoteSpec[]) => {
        const seen = new Set<number>();
        return specs.filter(s => !seen.has(s.midi) && !!seen.add(s.midi));
    };

    aMeasures.forEach((aMeasure, measureIndex) => {
        const aEventEls = measureEvents(aMeasure);
        const aSpecs = aEventEls.map(ev =>
            dedupeByMidi(ev.map(noteSpec).filter((s): s is NoteSpec => s !== null)));
        const wSpecs = measureEvents(wMeasures[measureIndex]).map(ev =>
            dedupeByMidi(ev.map(noteSpec).filter((s): s is NoteSpec => s !== null)));

        // Preferred alignment: same event count and every worksheet event a
        // pitch-subset of its answer counterpart (a rest is the empty set).
        // Otherwise — inserted passing/auxiliary tones or pitches
        // redistributed across staves — fall back to the union rule: the
        // fillable pitches are those absent from the whole worksheet
        // measure, and events made only of worksheet pitches are given.
        const pairwiseOk = wSpecs.length === aSpecs.length &&
            wSpecs.every((ws, j) => ws.every(s => aSpecs[j].some(a => a.midi === s.midi)));
        const unionMidis = new Set(wSpecs.flat().map(s => s.midi));

        aSpecs.forEach((answer, eventIndex) => {
            answer.forEach(s => { minMidi = Math.min(minMidi, s.midi); maxMidi = Math.max(maxMidi, s.midi); });
            const given = pairwiseOk
                ? wSpecs[eventIndex]
                : answer.filter(s => unionMidis.has(s.midi));
            if (answer.length > 0 && given.length < answer.length) {
                const staff = aEventEls[eventIndex][0].getElementsByTagName('staff')[0]?.textContent ?? null;
                slots.push({ index: slots.length, measureIndex, eventIndex, staff, given, answer });
            }
        });
    });

    return { worksheetDoc, answerDoc, slots, fifths, minMidi, maxMidi, measureCount: aMeasures.length };
}

/** Spell an entered MIDI number, borrowing the answer's spelling when it matches. */
function spellEntered(midi: number, slot: ExerciseSlot, fifths: number): NoteSpec {
    const givenMidis = new Set(slot.given.map(g => g.midi));
    const match = slot.answer.find(a => a.midi === midi && !givenMidis.has(a.midi));
    return match ?? spellMidi(midi, fifths);
}

interface EventProto {
    duration: string;
    type: string | null;
    voice: string | null;
    staff: string | null;
    wholeMeasure: boolean;
}

function makeNoteEl(
    doc: Document,
    spec: NoteSpec | null,
    proto: EventProto,
    opts: { chord?: boolean; color?: string; fifths: number },
): Element {
    const note = doc.createElement('note');
    if (opts.color) note.setAttribute('color', opts.color);
    if (spec) {
        if (opts.chord) note.appendChild(doc.createElement('chord'));
        const pitch = doc.createElement('pitch');
        const step = doc.createElement('step');
        step.textContent = spec.step;
        pitch.appendChild(step);
        if (spec.alter !== 0) {
            const alter = doc.createElement('alter');
            alter.textContent = String(spec.alter);
            pitch.appendChild(alter);
        }
        const octave = doc.createElement('octave');
        octave.textContent = String(spec.octave);
        pitch.appendChild(octave);
        note.appendChild(pitch);
    } else {
        const rest = doc.createElement('rest');
        if (proto.wholeMeasure) rest.setAttribute('measure', 'yes');
        note.appendChild(rest);
    }
    const duration = doc.createElement('duration');
    duration.textContent = proto.duration;
    note.appendChild(duration);
    // <voice>/<staff> keep the note in its grand-staff voice — without them
    // the answer's <backup> arithmetic breaks and notes jump staves.
    if (proto.voice) {
        const voice = doc.createElement('voice');
        voice.textContent = proto.voice;
        note.appendChild(voice);
    }
    if (spec && proto.type) {
        const type = doc.createElement('type');
        type.textContent = proto.type;
        note.appendChild(type);
    }
    if (spec && spec.alter !== keyAlter(spec.step, opts.fifths)) {
        const accidental = doc.createElement('accidental');
        accidental.textContent = ACCIDENTAL_NAMES[spec.alter] ?? 'natural';
        note.appendChild(accidental);
    }
    if (proto.staff) {
        const staff = doc.createElement('staff');
        staff.textContent = proto.staff;
        note.appendChild(staff);
    }
    return note;
}

export interface RenderOptions {
    entries: Map<number, number[]>;          // slot index -> entered MIDI numbers
    statuses?: Map<number, SlotStatus> | null;
    revealed?: boolean;
    selectedSlot?: number | null;
    colors: RenderColors;
}

/**
 * Build the MusicXML to render: the answer's skeleton with slot events
 * replaced by given + entered pitches (or placeholder rests), and the
 * worksheet's direction words restored.
 */
export function buildRenderXml(parsed: ParsedExercise, options: RenderOptions): string {
    const { entries, statuses, revealed, selectedSlot, colors } = options;
    const doc = parsed.answerDoc.cloneNode(true) as Document;
    const measures = partMeasures(doc);
    const wMeasures = partMeasures(parsed.worksheetDoc);

    const slotAt = new Map<string, ExerciseSlot>();
    parsed.slots.forEach(s => slotAt.set(`${s.measureIndex}:${s.eventIndex}`, s));

    measures.forEach((measure, measureIndex) => {
        // Unless revealing the model solution, direction words come from the
        // worksheet ("?" placeholders instead of the answer's roman numerals).
        if (!revealed) {
            const cloneWords = measure.getElementsByTagName('words');
            const worksheetWords = wMeasures[measureIndex].getElementsByTagName('words');
            const n = Math.min(cloneWords.length, worksheetWords.length);
            for (let i = 0; i < n; i++) cloneWords[i].textContent = worksheetWords[i].textContent;
        }

        const events = measureEvents(measure);
        // A placeholder rest may replace a voice's only event — render it as
        // a whole-measure rest then (voices share the measure on a grand staff).
        const voiceOf = (event: Element[]) => event[0].getElementsByTagName('voice')[0]?.textContent ?? '';
        const eventsInVoice = new Map<string, number>();
        events.forEach(ev => {
            const v = voiceOf(ev);
            eventsInVoice.set(v, (eventsInVoice.get(v) ?? 0) + 1);
        });

        events.forEach((event, eventIndex) => {
            const slot = slotAt.get(`${measureIndex}:${eventIndex}`);
            if (!slot) return;

            const proto: EventProto = {
                duration: event[0].getElementsByTagName('duration')[0]?.textContent ?? '1',
                type: event[0].getElementsByTagName('type')[0]?.textContent ?? null,
                voice: event[0].getElementsByTagName('voice')[0]?.textContent ?? null,
                staff: event[0].getElementsByTagName('staff')[0]?.textContent ?? null,
                wholeMeasure: (eventsInVoice.get(voiceOf(event)) ?? 1) === 1,
            };

            const status = statuses?.get(slot.index);
            const enteredColor = status === 'correct' ? colors.correct
                : status === 'wrong' ? colors.wrong
                : colors.entered;

            const rendered: Array<{ spec: NoteSpec; color?: string }> =
                slot.given.map(spec => ({ spec }));
            if (revealed) {
                const givenMidis = new Set(slot.given.map(g => g.midi));
                slot.answer
                    .filter(a => !givenMidis.has(a.midi))
                    .forEach(spec => rendered.push({ spec, color: colors.reveal }));
            } else {
                (entries.get(slot.index) ?? []).forEach(midi =>
                    rendered.push({ spec: spellEntered(midi, slot, parsed.fifths), color: enteredColor }));
            }
            rendered.sort((a, b) => a.spec.midi - b.spec.midi);

            const anchor = event[event.length - 1].nextSibling;
            event.forEach(n => measure.removeChild(n));

            const newNotes: Element[] = rendered.length > 0
                ? rendered.map((r, i) => makeNoteEl(doc, r.spec, proto,
                    { chord: i > 0, color: r.color, fifths: parsed.fifths }))
                : [makeNoteEl(doc, null, proto, {
                    // an empty slot flagged wrong by a check shows a red rest
                    color: status === 'wrong' ? colors.wrong
                        : slot.index === selectedSlot ? colors.selected : colors.placeholder,
                    fifths: parsed.fifths,
                })];
            newNotes.forEach(n => measure.insertBefore(n, anchor));
        });
    });

    return new XMLSerializer().serializeToString(doc);
}

function sameMidiSets(a: Set<number>, b: Set<number>): boolean {
    if (a.size !== b.size) return false;
    for (const v of a) if (!b.has(v)) return false;
    return true;
}

/**
 * Every legal answer of a four-part exercise (theoria's `accepted.json`,
 * written next to the answer key when the answer is not unique). A group is
 * one chord position: the slots that sound together and the voicings the
 * course's own rules accept there, as MIDI per grand-staff number ('1'
 * treble, '2' bass). Option `model` is the answer key. A link lists which
 * options of two consecutive groups may follow each other (no link = any).
 */
export interface AcceptedGroup {
    slots: number[];
    options: Array<Record<string, number[]>>;
    model: number;
}

export interface AcceptedAnswers {
    version: number;
    groups: AcceptedGroup[];
    links: Array<{ from: number; to: number; pairs: Array<[number, number]> }>;
}

/** Validate a fetched accepted.json against the parsed slots (null if it doesn't fit). */
export function acceptedFor(parsed: ParsedExercise, data: unknown): AcceptedAnswers | null {
    const doc = data as AcceptedAnswers | null;
    if (!doc || doc.version !== 1 || !Array.isArray(doc.groups) || !Array.isArray(doc.links)) return null;
    const seen = new Set<number>();
    for (const group of doc.groups) {
        for (const index of group.slots) {
            if (index < 0 || index >= parsed.slots.length || seen.has(index)) return null;
            seen.add(index);
        }
    }
    return doc;
}

function groupOf(accepted: AcceptedAnswers | null | undefined, slotIndex: number): AcceptedGroup | undefined {
    return accepted?.groups.find(g => g.slots.includes(slotIndex));
}

/** The pitches a slot may hold across every accepted option of its group. */
function slotOptionPitches(group: AcceptedGroup, slot: ExerciseSlot): number[][] {
    const staff = slot.staff ?? '1';
    return group.options.map(option => option[staff] ?? []);
}

/** How many pitches the student may enter in a slot (the largest accepted option). */
export function slotCapacity(slot: ExerciseSlot, accepted?: AcceptedAnswers | null): number {
    const base = slot.answer.length - slot.given.length;
    const group = groupOf(accepted, slot.index);
    if (!group) return base;
    const sizes = slotOptionPitches(group, slot).map(p => p.length - slot.given.length);
    return Math.max(base, ...sizes);
}

/** Whether some accepted option puts this pitch in this slot. */
export function slotAcceptsPitch(slot: ExerciseSlot, midi: number, accepted?: AcceptedAnswers | null): boolean {
    if (slot.answer.some(a => a.midi === midi)) return true;
    const group = groupOf(accepted, slot.index);
    return !!group && slotOptionPitches(group, slot).some(p => p.includes(midi));
}

/**
 * Check the entries (enharmonic-tolerant). With an accepted-answers
 * document, a chord position is right when given + entered pitches equal
 * ANY accepted option and its connection to the previous chord position is
 * allowed; slots outside the document are compared with the answer key.
 */
export function checkEntries(
    parsed: ParsedExercise,
    entries: Map<number, number[]>,
    accepted?: AcceptedAnswers | null,
): Map<number, SlotStatus> {
    const statuses = new Map<number, SlotStatus>();
    const grouped = new Set<number>();
    const matched: number[] = [];
    accepted?.groups.forEach((group, g) => {
        // compare staff by staff, only where the group has slots: a part
        // the worksheet gives complete (e.g. the bass) is not a slot, and
        // every option carries it unchanged
        const played = new Map<string, Set<number>>();
        for (const index of group.slots) {
            grouped.add(index);
            const slot = parsed.slots[index];
            const staff = slot.staff ?? '1';
            const set = played.get(staff) ?? new Set<number>();
            slot.given.forEach(n => set.add(n.midi));
            (entries.get(index) ?? []).forEach(m => set.add(m));
            played.set(staff, set);
        }
        matched[g] = group.options.findIndex(o =>
            [...played].every(([staff, set]) => sameMidiSets(set, new Set(o[staff] ?? []))));
    });
    const brokenLink = new Set<number>();
    for (const link of accepted?.links ?? []) {
        const a = matched[link.from], b = matched[link.to];
        if (a >= 0 && b >= 0 && !link.pairs.some(([x, y]) => x === a && y === b)) brokenLink.add(link.to);
    }
    accepted?.groups.forEach((group, g) => {
        const ok = matched[g] >= 0 && !brokenLink.has(g);
        for (const index of group.slots) statuses.set(index, ok ? 'correct' : 'wrong');
    });
    for (const slot of parsed.slots) {
        if (grouped.has(slot.index)) continue;
        const played = new Set([...slot.given.map(g => g.midi), ...(entries.get(slot.index) ?? [])]);
        const expected = new Set(slot.answer.map(a => a.midi));
        statuses.set(slot.index, sameMidiSets(played, expected) ? 'correct' : 'wrong');
    }
    return statuses;
}

/** How many more pitches the slot still needs (toward its largest accepted option). */
export function slotRemaining(
    slot: ExerciseSlot,
    entries: Map<number, number[]>,
    accepted?: AcceptedAnswers | null,
): number {
    const entered = entries.get(slot.index) ?? [];
    const group = groupOf(accepted, slot.index);
    if (group) {
        // a slot already holding some accepted option's pitches is complete
        // (options with a unison need one pitch fewer than the largest)
        const played = new Set([...slot.given.map(g => g.midi), ...entered]);
        if (slotOptionPitches(group, slot).some(p => sameMidiSets(played, new Set(p)))) return 0;
    }
    return slotCapacity(slot, accepted) - entered.length;
}

export interface PlaybackChord {
    time: number;     // onset in quarter notes from the start
    duration: number; // in quarter notes
    midis: number[];
}

/**
 * The exercise as timed chords for playback. Onsets are computed per voice
 * (grand-staff voices run in parallel), and events that share an onset are
 * merged so both staves sound together. `source` picks what fills the slots:
 * the student's entries or the model answer (the ear-training clue).
 */
export function playbackEvents(
    parsed: ParsedExercise,
    entries: Map<number, number[]>,
    source: 'current' | 'answer' = 'current',
): PlaybackChord[] {
    const slotAt = new Map<string, ExerciseSlot>();
    parsed.slots.forEach(s => slotAt.set(`${s.measureIndex}:${s.eventIndex}`, s));
    const divisions = parseInt(
        parsed.answerDoc.getElementsByTagName('divisions')[0]?.textContent ?? '1', 10) || 1;

    const chords: PlaybackChord[] = [];
    let measureBase = 0; // running onset of the current measure, in division units
    partMeasures(parsed.answerDoc).forEach((measure, measureIndex) => {
        const voiceCursor = new Map<string, number>();
        let measureLength = 0;
        measureEvents(measure).forEach((event, eventIndex) => {
            const first = event[0];
            const voice = first.getElementsByTagName('voice')[0]?.textContent ?? '';
            const duration = parseInt(first.getElementsByTagName('duration')[0]?.textContent ?? '0', 10) || 0;
            const onset = voiceCursor.get(voice) ?? 0;
            voiceCursor.set(voice, onset + duration);
            measureLength = Math.max(measureLength, onset + duration);

            const slot = slotAt.get(`${measureIndex}:${eventIndex}`);
            const midis = slot
                ? source === 'answer'
                    ? slot.answer.map(a => a.midi)
                    : [...slot.given.map(g => g.midi), ...(entries.get(slot.index) ?? [])]
                : event.map(noteSpec).filter((s): s is NoteSpec => s !== null).map(s => s.midi);
            if (midis.length > 0) {
                chords.push({ time: (measureBase + onset) / divisions, duration: duration / divisions, midis });
            }
        });
        measureBase += measureLength;
    });

    // Merge same-onset chords (treble + bass events of the same beat)
    const merged = new Map<number, PlaybackChord>();
    for (const c of chords) {
        const key = Math.round(c.time * 1000);
        const existing = merged.get(key);
        if (existing) {
            existing.midis.push(...c.midis);
            existing.duration = Math.max(existing.duration, c.duration);
        } else {
            merged.set(key, { ...c, midis: [...c.midis] });
        }
    }
    return [...merged.values()].sort((a, b) => a.time - b.time);
}
