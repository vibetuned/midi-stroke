import { strFromU8, unzipSync } from 'fflate';
import type { VerovioToolkit } from 'verovio/esm';

/**
 * Scores brought in from outside: MEI as it is, and MusicXML — plain
 * (.musicxml, .xml) or compressed (.mxl) — turned into MEI on the way in.
 *
 * The app plays MEI: its notation, its timemap and everything it does to a
 * score before playing it (utils/mei.ts, utils/expandRepeats.ts) work on the
 * MEI document. So a MusicXML file is converted once, by Verovio — the same
 * engraver that draws it — and only the MEI is kept: in memory for a file
 * opened for the session, on the device for an imported collection
 * (utils/opfs.ts). The MusicXML is not stored.
 *
 * What is done to it besides:
 *   one part   A score of several parts gives its piano part to the piano (the
 *              part with two staves, else the first) and its first saxophone
 *              part to the saxophone (else the first): the apps play one
 *              instrument.
 *   written    A saxophone part is read as it is written, as the app's own
 *              saxophone scores are. MusicXML says how far a transposing part
 *              sounds from what is written, and Verovio carries that into the
 *              MEI (staffDef @trans.semi). Verovio 6.2 gives the timemap the
 *              written pitch all the same (scripts/check-import.mjs holds it
 *              to that); the mark is taken out so that it stays so.
 *
 * Drum parts are not converted: the drums app reads its own conventions for
 * which drum is which notehead on which line (utils/drumKit.ts), and a
 * MusicXML drum part does not follow them.
 *
 * `dom` is the platform's XML: the browser's DOMParser and XMLSerializer, or
 * xmldom's in the checks (scripts/check-import.mjs).
 */

export type ScoreKind = 'mei' | 'musicxml' | 'mxl';

export interface XmlDom {
    parse(text: string): Document;
    serialize(doc: Document): string;
}

/** What a file is, by its name: null for one that is not a score. */
export function scoreKind(name: string): ScoreKind | null {
    if (/\.mei$/i.test(name)) return 'mei';
    if (/\.(musicxml|xml)$/i.test(name)) return 'musicxml';
    if (/\.mxl$/i.test(name)) return 'mxl';
    return null;
}

/** The file inputs' `accept`, per instrument: the drums take MEI only. */
export function acceptedScores(instrument: string): string {
    return instrument === 'drums' ? '.mei' : '.mei,.musicxml,.xml,.mxl';
}

/** "Song (1).musicxml" → "Song (1).mei" */
export function meiFileName(name: string): string {
    const base = (name.split(/[\\/]/).pop() || 'piece').replace(/\.(mei|musicxml|xml|mxl)$/i, '');
    return `${base || 'piece'}.mei`;
}

/** The MusicXML inside a compressed .mxl: the file its container names, else the first one that is not the container's own. */
export function musicXmlFromMxl(data: Uint8Array, dom: XmlDom): string {
    let entries: Record<string, Uint8Array>;
    try { entries = unzipSync(data); } catch { throw new Error('This .mxl file could not be opened: it is not a compressed MusicXML file.'); }
    const container = entries['META-INF/container.xml'];
    if (container) {
        try {
            const root = dom.parse(strFromU8(container)).getElementsByTagName('rootfile').item(0)?.getAttribute('full-path');
            if (root && entries[root]) return strFromU8(entries[root]);
        } catch { /* fall through to the first score in it */ }
    }
    const name = Object.keys(entries).find(n => !n.startsWith('META-INF/') && !n.endsWith('/') && /\.(musicxml|xml)$/i.test(n));
    if (!name) throw new Error('This .mxl file holds no MusicXML score.');
    return strFromU8(entries[name]);
}

const children = (el: Element, name: string): Element[] => {
    const out: Element[] = [];
    for (let c = el.firstChild; c; c = c.nextSibling) if (c.nodeName === name) out.push(c as Element);
    return out;
};
const textOf = (el: Element | null | undefined, name: string): string =>
    (el?.getElementsByTagName(name).item(0)?.textContent ?? '').trim();

/**
 * Keep one part of a MusicXML score — the instrument's — and say which, when
 * there was a choice: { kept: "Piano", of: 3 }. Null when the score has one
 * part, or is not one whose parts can be told apart (score-timewise).
 */
export function keepOnePart(doc: Document, instrument: string): { kept: string; of: number } | null {
    const root = doc.documentElement;
    if (!root || root.nodeName !== 'score-partwise') return null;
    const parts = children(root, 'part');
    if (parts.length < 2) return null;
    const list = root.getElementsByTagName('part-list').item(0);
    const defs = list ? children(list, 'score-part') : [];
    const nameOf = (id: string | null) => textOf(defs.find(d => d.getAttribute('id') === id), 'part-name') || id || 'part';
    const staves = (p: Element) => Number(textOf(p, 'staves')) || 1;
    const chosen = instrument === 'saxo'
        ? parts.find(p => /sax/i.test(nameOf(p.getAttribute('id')))) ?? parts[0]
        : parts.find(p => staves(p) === 2) ?? parts[0];
    const id = chosen.getAttribute('id');
    for (const p of parts) if (p !== chosen) root.removeChild(p);
    for (const d of defs) if (d.getAttribute('id') !== id) list!.removeChild(d);
    // Brackets and braces that grouped the parts now group nothing.
    if (list) for (const g of children(list, 'part-group')) list.removeChild(g);
    return { kept: nameOf(id), of: parts.length };
}

/** Read a transposing part as it is written: the distance to its sounding pitch taken out of the MEI. */
export function readAsWritten(mei: Document): boolean {
    let changed = false;
    for (const name of ['staffDef', 'scoreDef', 'layerDef']) {
        const els = mei.getElementsByTagName(name);
        for (let i = 0; i < els.length; i++) {
            const el = els.item(i)!;
            for (const attr of ['trans.semi', 'trans.diat']) {
                if (el.hasAttribute(attr)) { el.removeAttribute(attr); changed = true; }
            }
        }
    }
    return changed;
}

export interface ImportedScore {
    /** "<name>.mei" */
    name: string;
    /** The MEI. */
    text: string;
    /** Something to tell the player: which part was kept of a score of several. */
    note?: string;
}

/**
 * A score file as MEI. An MEI file is passed through untouched; MusicXML is
 * converted with `toolkit` — one of its own, not a score view's: Verovio
 * merges options into the instance it is given (hooks/useVerovio.ts). Throws,
 * with something a player can read, for a file that cannot be made into a
 * score.
 */
export function scoreToMei(toolkit: VerovioToolkit, file: { name: string; data: Uint8Array }, instrument: string, dom: XmlDom): ImportedScore {
    const kind = scoreKind(file.name);
    if (!kind) throw new Error(`${file.name}: not a score this app reads (MEI, or MusicXML: .musicxml, .xml, .mxl).`);
    const name = meiFileName(file.name);
    let xml = kind === 'mxl' ? musicXmlFromMxl(file.data, dom) : strFromU8(file.data);
    // A byte-order mark is not part of the document.
    if (xml.charCodeAt(0) === 0xfeff) xml = xml.slice(1);
    if (kind === 'mei') return { name, text: xml };

    let doc: Document;
    try { doc = dom.parse(xml); } catch { throw new Error(`${file.name}: this is not well-formed XML.`); }
    const root = doc.documentElement?.nodeName;
    // MEI saved as .xml: it is what the app plays already.
    if (root === 'mei') return { name, text: xml };
    if (root !== 'score-partwise' && root !== 'score-timewise') throw new Error(`${file.name}: this XML file is not a MusicXML score.`);
    if (instrument === 'drums') throw new Error(`${file.name}: the drums read MEI scores only — a MusicXML drum part does not say which drum is which the way this app writes them.`);

    const part = keepOnePart(doc, instrument);
    if (part) xml = dom.serialize(doc);
    let loaded: boolean;
    try { loaded = toolkit.loadData(xml) !== false; } catch { loaded = false; }
    if (!loaded) throw new Error(`${file.name}: the score could not be read. It may be damaged, or use something of MusicXML that is not supported.`);
    let mei = toolkit.getMEI();
    if (!mei || !/<mei[\s>]/.test(mei)) throw new Error(`${file.name}: the score could not be converted.`);
    // Verovio makes a score of a file with nothing in it; there is nothing to play in one.
    if (!/<note[\s>]/.test(mei)) throw new Error(`${file.name}: the score could not be read — there are no notes in it.`);
    if (instrument === 'saxo') {
        const meiDoc = dom.parse(mei);
        if (readAsWritten(meiDoc)) mei = dom.serialize(meiDoc);
    }
    return { name, text: mei, ...(part ? { note: `${file.name}: kept the part “${part.kept}” of ${part.of}` } : {}) };
}

// ------------------------------------------------------------------ in the app

let converter: Promise<VerovioToolkit> | null = null;

/** The toolkit that converts, made the first time a MusicXML file is brought in. */
async function conversionToolkit(): Promise<VerovioToolkit> {
    converter ??= (async () => {
        const [{ default: createVerovioModule }, { VerovioToolkit: Toolkit }] = await Promise.all([import('verovio/wasm'), import('verovio/esm')]);
        return new Toolkit(await createVerovioModule());
    })();
    return converter;
}

const browserDom: XmlDom = {
    parse: text => {
        const doc = new DOMParser().parseFromString(text, 'text/xml');
        if (doc.getElementsByTagName('parsererror').length) throw new Error('not well-formed');
        return doc;
    },
    serialize: doc => new XMLSerializer().serializeToString(doc),
};

/** A score file chosen by the player, as MEI. An MEI file needs no engraver, so none is started for it. */
export async function importScore(file: { name: string; data: Uint8Array }, instrument: string): Promise<ImportedScore> {
    const toolkit = scoreKind(file.name) === 'mei' ? (null as unknown as VerovioToolkit) : await conversionToolkit();
    return scoreToMei(toolkit, file, instrument, browserDom);
}
