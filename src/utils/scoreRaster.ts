import * as PIXI from 'pixi.js';

/**
 * Turning a Verovio SVG page into the Pixi sprites the score viewers scroll,
 * and Learn by ear's empty-bars version of the same page. Shared by the piano
 * and saxo viewers.
 */

/** Width of each rasterised slice of the score, in SVG pixels. */
export const TEXTURE_WIDTH = 2048;

/** Where a page sits in the scroll container, and at what resolution. */
export interface ScorePage {
    top: number;
    height: number;
    width: number;
    res: number;
}

/**
 * Learn by ear's empty bars: the same page with the music taken out. Staff
 * lines, barlines, the brace, clefs, key and time signatures and bar numbers
 * stay, so the bars still to come sit exactly where the real ones are. Hidden:
 * everything in a layer (notes, rests, beams — but not a clef change), ledger
 * lines, and every measure- or system-level event (slurs, ties, fingering,
 * dynamics, hairpins...). `visibility` is inherited but can be turned back on
 * by a descendant, which is what lets a layer's clef survive.
 */
const EMPTY_BARS_CSS = `
.layer, .staff > .ledgerLines,
.measure > :not(.staff):not(.barLine):not(.mNum),
.system > g:not(.measure):not(.section):not(.ending):not(.label):not(.labelAbbr):not(.systemMilestone):not(.systemMilestoneEnd) { visibility: hidden; }
.layer .clef, .layer .keySig, .layer .meterSig { visibility: visible; }`;

export function emptyBarsSvg(svg: string): string {
    const open = svg.indexOf('<svg');
    const end = open < 0 ? -1 : svg.indexOf('>', open);
    if (end < 0) return svg;
    return `${svg.slice(0, end + 1)}<style>${EMPTY_BARS_CSS}</style>${svg.slice(end + 1)}`;
}

export async function loadSvgImage(svg: string): Promise<HTMLImageElement> {
    const img = new Image();
    await new Promise((resolve) => {
        img.onload = resolve;
        img.onerror = resolve;
        img.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
    });
    return img;
}

/** Rasterise the page into TEXTURE_WIDTH-wide sprites at device resolution
 *  (SVG images draw vector-sharp at any destination size, so slicing at dpr
 *  keeps the staff crisp on retina instead of GPU-upscaling 1× textures).
 *  `background` makes the slices opaque. */
export function sliceToSprites(img: HTMLImageElement, page: ScorePage, background?: string): PIXI.Sprite[] {
    const { top, height, width, res } = page;
    const sprites: PIXI.Sprite[] = [];
    for (let x = 0; x < width; x += TEXTURE_WIDTH) {
        const sliceW = Math.min(TEXTURE_WIDTH, width - x);
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(sliceW * res);
        canvas.height = Math.ceil(height * res);
        const ctx = canvas.getContext('2d');
        if (ctx) {
            if (background) {
                ctx.fillStyle = background;
                ctx.fillRect(0, 0, canvas.width, canvas.height);
            }
            ctx.drawImage(img, x, 0, sliceW, height, 0, 0, sliceW * res, height * res);
        }
        const sprite = new PIXI.Sprite(PIXI.Texture.from(canvas));
        sprite.scale.set(1 / res);
        sprite.x = x;
        sprite.y = top;
        sprites.push(sprite);
    }
    return sprites;
}

/** Each note's left edge on the rendered page, by Verovio id. A chord is
 *  measured as a whole, so its accidentals count as part of every note. */
export function measureNoteLefts(hiddenDiv: HTMLElement, svgLeft: number): Map<string, number> {
    const noteLeft = new Map<string, number>();
    hiddenDiv.querySelectorAll('.note').forEach(el => {
        const box = (el.closest('.chord') ?? el).getBoundingClientRect();
        if (el.id) noteLeft.set(el.id, box.left - svgLeft);
    });
    return noteLeft;
}

/** Each note's head, its left edge on the page — the head alone, where
 *  `measureNoteLefts` takes a note or chord whole, its accidentals with it.
 *  What the page is placed by when the cursor keeps to the notes
 *  (utils/placeMeasures.ts noteStarts). */
export function measureNoteheadLefts(hiddenDiv: HTMLElement, svgLeft: number): Map<string, number> {
    const headLeft = new Map<string, number>();
    hiddenDiv.querySelectorAll('.note').forEach(el => {
        const head = el.id ? el.querySelector('.notehead') : null;
        if (head) headLeft.set(el.id, head.getBoundingClientRect().left - svgLeft);
    });
    return headLeft;
}

/** Where each staff's five lines sit on the page, top line to bottom line,
 *  measured on the first measure (every measure of the one system shares
 *  them). Top to bottom. */
export function measureStaffLines(hiddenDiv: HTMLElement, svgTop: number): Array<{ top: number; bottom: number }> {
    const firstMeasure = hiddenDiv.querySelector('.system .measure');
    if (!firstMeasure) return [];
    const staves: Array<{ top: number; bottom: number }> = [];
    firstMeasure.querySelectorAll(':scope > .staff').forEach(staff => {
        let top = Infinity, bottom = -Infinity;
        // The lines are the staff's own paths; notes and clefs are in groups.
        staff.querySelectorAll(':scope > path').forEach(line => {
            const r = line.getBoundingClientRect();
            top = Math.min(top, r.top - svgTop);
            bottom = Math.max(bottom, r.bottom - svgTop);
        });
        if (isFinite(top) && bottom > top) staves.push({ top, bottom });
    });
    return staves.sort((a, b) => a.top - b.top);
}

/**
 * The head of the staff on the page — its clef, key signature and time
 * signature — for a sticky clef strip that shows those and no more: `left`,
 * where the staff lines begin, and `cut`, a place just past the last of the
 * signs where the page is nothing but staff lines from top to bottom (so that
 * one column of it, drawn wide, is more staff). Page pixels from the SVG's
 * left edge.
 *
 * Whatever reaches past the signs — a tempo marking set over them — is taken
 * with them, so nothing is cut through. Null when the first measure has no
 * clef, or no such place before whatever comes next.
 */
export function measureStaffHead(hiddenDiv: HTMLElement, svgLeft: number): { left: number; cut: number } | null {
    const first = hiddenDiv.querySelector('.system .measure');
    if (!first) return null;
    // What is drawn, shape by shape: a group with nothing in it (a key
    // signature of no sharps) has no box worth the name.
    const box = (el: Element) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 ? { left: r.left - svgLeft, right: r.right - svgLeft } : null;
    };
    const drawn = (els: Iterable<Element>) => [...els].map(box).filter(b => b !== null);
    const lines = new Set<Element>(first.querySelectorAll(':scope > .staff > path'));
    const shapes = [...first.querySelectorAll('path, use, text, rect, ellipse, circle, polygon, polyline, line')].filter(el => !lines.has(el));
    const signs = drawn(shapes.filter(el => el.closest('.clef, .keySig, .meterSig')));
    if (!first.querySelector('.clef') || signs.length === 0) return null;

    const staff = drawn(lines);
    const left = staff.length ? Math.min(...staff.map(b => b.left)) : first.getBoundingClientRect().left - svgLeft;
    const all = drawn(shapes);
    // Past the signs, and past anything that reaches over their end.
    let clear = Math.max(...signs.map(b => b.right));
    for (let moved = true; moved;) {
        moved = false;
        for (const b of all) {
            if (b.left < clear && b.right > clear) { clear = b.right; moved = true; }
        }
    }
    const next = Math.min(...all.filter(b => b.left >= clear).map(b => b.left));
    const room = (isFinite(next) ? next : clear) - clear;
    if (room < MIN_CLEAR_PX) return null;
    return { left, cut: clear + Math.min(room / 2, MIN_CLEAR_PX * 2) };
}

/** The least clear staff there must be after the signs for a strip to end there. */
const MIN_CLEAR_PX = 4;

/** Width of a rendered notehead on the page (in SVG pixels), or a fallback
 *  derived from the staff line spacing (~1.35 staff spaces). */
export function measureNoteheadWidth(
    hiddenDiv: HTMLElement,
    staves: Array<{ top: number; bottom: number }>,
): number {
    const head = hiddenDiv.querySelector('.notehead');
    if (head) {
        const w = head.getBoundingClientRect().width;
        if (w > 4) return w;
    }
    if (staves.length > 0) {
        return ((staves[0].bottom - staves[0].top) / 4) * 1.35;
    }
    return 18;
}
