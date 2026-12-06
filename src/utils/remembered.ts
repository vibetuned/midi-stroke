import type { GameMode, HandSelection } from '../context/game';

/**
 * What the app remembers of a player from one visit to the next, on the
 * device (localStorage), beside the ⚙ settings (context/GameContext.tsx):
 * the keyboard's range, so the piano is calibrated once; the mode and the
 * hands last chosen; the piece last played on each instrument, for the song
 * picker to offer again; and which octave a wind controller sends.
 *
 * Reading never throws and never trusts what it finds: a value that is not
 * what was written gives the default. Pure apart from localStorage, for the
 * checks (scripts/check-session.mjs).
 */

function read(key: string): string | null {
    try { return globalThis.localStorage?.getItem(key) ?? null; } catch { return null; }
}

function write(key: string, value: string | null): void {
    try {
        if (value === null) globalThis.localStorage?.removeItem(key);
        else globalThis.localStorage?.setItem(key, value);
    } catch { /* private mode */ }
}

// ------------------------------------------------------- the keyboard's range

const PIANO_RANGE_KEY = 'midi-stroke-piano-range';

export interface KeyRange { min: number; max: number }

/** A stored range, if it is one: two MIDI notes, the lower first. */
export function parseKeyRange(raw: string | null): KeyRange | null {
    if (!raw) return null;
    try {
        const r = JSON.parse(raw) as { min?: unknown; max?: unknown } | null;
        if (r && Number.isInteger(r.min) && Number.isInteger(r.max)) {
            const min = r.min as number, max = r.max as number;
            if (min >= 0 && max <= 127 && min < max) return { min, max };
        }
    } catch { /* not a range */ }
    return null;
}

export function rememberedPianoRange(): KeyRange | null {
    return parseKeyRange(read(PIANO_RANGE_KEY));
}

/** Null forgets it: the piano asks for its range again. */
export function rememberPianoRange(range: KeyRange | null): void {
    write(PIANO_RANGE_KEY, range ? JSON.stringify({ min: range.min, max: range.max }) : null);
}

// ------------------------------------------------------------------ the mode

/** Rhythm or Practice. By ear is a session one sits down to, not where an instrument opens. */
export type RememberedMode = Exclude<GameMode, 'ear'>;

export function rememberedMode(instrument: string): RememberedMode {
    return read(`midi-stroke-mode-${instrument}`) === 'practice' ? 'practice' : 'standard';
}

export function rememberMode(instrument: string, mode: GameMode): void {
    if (mode !== 'ear') write(`midi-stroke-mode-${instrument}`, mode);
}

// ----------------------------------------------------------------- the hands

const HAND_KEY = 'midi-stroke-hand';

export function rememberedHand(): HandSelection {
    const hand = read(HAND_KEY);
    return hand === 'left' || hand === 'right' ? hand : 'both';
}

export function rememberHand(hand: HandSelection): void {
    write(HAND_KEY, hand);
}

// ------------------------------------------------------------ the last piece

/**
 * Can this piece be opened again another day by its key? A library piece, an
 * imported one (opfs:), a generated exercise, a lick, a groove: yes. A file
 * opened for the session (local:, blob:) dies with the page, and a score
 * server's (http:) may not be there, so those are not remembered.
 */
export function canRememberSong(song: string): boolean {
    return song.length > 0 && !/^(blob:|local:|data:|https?:)/i.test(song);
}

export function rememberedSong(instrument: string): string | null {
    const song = read(`midi-stroke-last-song-${instrument}`);
    return song && canRememberSong(song) ? song : null;
}

export function rememberSong(instrument: string, song: string): void {
    if (canRememberSong(song)) write(`midi-stroke-last-song-${instrument}`, song);
}

// ------------------------------------------------- the wind controller's octave

const SAXO_TRANSPOSE_KEY = 'midi-stroke-saxo-input-transpose';

/**
 * Saxo input domain: the saxophone scores are in WRITTEN (transposed) pitch,
 * so the notes a controller sends are shifted into that domain before they are
 * matched — a written note W is played by the controller's note
 * (W − transpose). Measured against a TravelSax: it sends the written pitch
 * CLASS but one octave below the staff, so +12 is the default. Another
 * controller, or a keyboard, may send the staff's own octave (0) or the one
 * above (−12): the ⚙ settings choose (docs/saxo-app.md §3).
 */
export const SAXO_INPUT_TRANSPOSE_SEMITONES = 12;

/** The octaves a controller may be in, as semitones to add to what it sends. */
export const SAXO_INPUT_TRANSPOSES = [12, 0, -12] as const;

export function rememberedSaxoTranspose(): number {
    const raw = read(SAXO_TRANSPOSE_KEY);
    // A whole number as it was written: Number('') is 0, which would read as "as written".
    const n = raw !== null && /^-?\d+$/.test(raw) ? Number(raw) : NaN;
    return (SAXO_INPUT_TRANSPOSES as readonly number[]).includes(n) ? n : SAXO_INPUT_TRANSPOSE_SEMITONES;
}

export function rememberSaxoTranspose(semitones: number): void {
    // The default is not written down, so a later change of it reaches everyone who never chose.
    write(SAXO_TRANSPOSE_KEY, semitones === SAXO_INPUT_TRANSPOSE_SEMITONES ? null : String(semitones));
}

// ------------------------------------------------- the saxophone's notation size

/**
 * How large the saxophone's notation is drawn, as a percentage of the size
 * that fills its band of the screen (components/saxo/SaxoScoreView.tsx).
 * Smaller, more bars fit ahead of the cursor: a single staff at full size
 * leaves a tablet a bar or two to read, so three quarters of it is how it
 * comes. A ⚙ setting, kept by the context (context/GameContext.tsx,
 * `midi-stroke-saxo-notation-size`): a device that chose full size keeps it.
 */
export type SaxoNotationSize = '100' | '75';
export const SAXO_NOTATION_SIZES: readonly SaxoNotationSize[] = ['100', '75'];
export const SAXO_NOTATION_SIZE_DEFAULT: SaxoNotationSize = '75';
export const SAXO_NOTATION_SIZE_KEY = 'midi-stroke-saxo-notation-size';
