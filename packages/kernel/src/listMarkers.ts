import type { GreyRaster } from './pageSkew.js';

/**
 * A list's bullet, read from the picture of it.
 *
 * ## Why the recogniser cannot read one
 *
 * The shipped language models know no bullet. Their character set is the list of characters training text held, and `•`,
 * `▪`, `◦` and the rest are not on it (read from `eng.traineddata`, 2026-12-19, `scripts/research/bulletReading.mjs`), so
 * the engine answers the nearest character it does know: the same disc came back as `e`, `¢`, `@`, `*` or `+` by its size
 * alone, a square as `=`, a diamond as `©`, and a hollow ring as nothing. No picture handed to it and no setting changes
 * a character it cannot write.
 *
 * ## The evidence is the shape, never the letter
 *
 * A line that begins with `e` may begin with an e. So the engine's answer is not looked at: the first mark of the line is
 * measured in the same raster the engine read, and it is a bullet where it is one piece of ink, set apart from the words,
 * of a bullet's size and height on the line, and SOLID AND CONVEX — a disc, a square, a diamond, a triangle — which no
 * letter, digit or sign of the model is. A hollow ring or square is one where it stands clear of the baseline, where the
 * letter `o` and the digit `0` stand on it.
 *
 * One thing the answer does decide: a letter of a script that has letters drawn as a box or a ring (口, ロ, ㅁ, ם, ه) is
 * never taken for a HOLLOW bullet, since there the shape cannot tell the two apart and a lost letter is the worse mistake.
 *
 * ## A row of Hebrew or Arabic begins at its right
 *
 * So does its bullet, with the clear space on its left. Such a row is read in the raster's mirror image, where it is a row
 * like any other ({@link listMarkersOf}). Read from its left like the rest, a Hebrew heading's first word gave the boxy
 * letter it ENDS in as a bullet, and every word after it was dropped with what stood before the bullet (measured
 * 2026-12-20, `סיכום ביקור` in bold).
 *
 * Pure: a raster and a row in, a mark out.
 */

/**
 * One row of words, in the raster's pixels (y down): where its first word starts, its baseline there, and its x-height.
 * In a row that reads right to left, every left below is a right and every right a left.
 */
export interface MarkerRow {
  /** Where the rectangle that was read begins: nothing left of it was asked about. */
  readonly from: number;
  /** The left edge of the first thing the engine read on the row. */
  readonly start: number;
  /** Its right edge: a mark inside it is the one the engine misread, and one left of it is one the engine left out. */
  readonly end: number;
  /** Its top and its foot. */
  readonly top: number;
  readonly foot: number;
  readonly baseline: number;
  readonly xHeight: number;
  /** The row reads right to left, so it begins at its right. */
  readonly rightToLeft?: boolean;
  /** The first thing the engine read on the row, where it answered one: see the header for the one use of it. */
  readonly read?: string;
}

/** The bullets this reads, by the character each is written as: each begins a list entry (`LIST_ENTRY`). */
export type MarkerCharacter = '•' | '▪' | '■' | '◆' | '‣' | '◦' | '▫' | '□' | '◇';

/** A bullet found on a row, its box in the raster's pixels, and whether the engine answered something for it. */
export interface ListMarker {
  readonly character: MarkerCharacter;
  readonly box: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };
  /** The engine answered nothing here: the bullet is added rather than put in a character's place. */
  readonly leftOut: boolean;
}

/** A letter of a script with letters drawn as a box or a ring. */
const BOXY_SCRIPT = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Devanagari}]/u;
const HOLLOW: ReadonlySet<MarkerCharacter> = new Set(['◦', '▫', '□', '◇']);

/** A bullet's side, in x-heights: a small disc is half of one, the largest a word processor sets a little over one. */
const SMALLEST = 0.35;
const LARGEST = 1.45;
/** How far its middle stands above the baseline, in x-heights: a full stop's is under it, an apostrophe's and a star's over it. */
const LOWEST_MIDDLE = 0.28;
const HIGHEST_MIDDLE = 0.92;
/** The clear space after it, in x-heights: more than the space between two letters of one word. */
const CLEAR_AFTER = 0.35;
/** How far left of the words a bullet the engine left out is looked for, in x-heights. */
const REACH = 6;
/** How square a bullet's box is: its shorter side over its longer. */
const SQUARENESS = 0.7;
/** How much of its convex hull a solid bullet fills. A letter's arms and bays leave far more of it empty. */
const CONVEX = 0.86;
const CONVEX_TINY = 0.76;

interface Blob {
  readonly x0: number;
  readonly y0: number;
  /** Past the last column and row. */
  readonly x1: number;
  readonly y1: number;
  readonly area: number;
  /** Whether a pixel of the box is the blob's, by `(y - y0) * width + (x - x0)`. */
  readonly ink: Uint8Array;
}

/** The greys inside a box, darkest first. */
function greysIn(raster: GreyRaster, box: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }): Uint8Array {
  const values = new Uint8Array((box.x1 - box.x0) * (box.y1 - box.y0));
  let at = 0;
  for (let y = box.y0; y < box.y1; y += 1) {
    for (let x = box.x0; x < box.x1; x += 1) {
      values[at] = raster.grey[y * raster.width + x] ?? 255;
      at += 1;
    }
  }
  return values.sort();
}

/** The connected pieces of ink (eight ways) in `window`, left to right; one touching the window's top or bottom edge is cut, so it is left out. */
function blobsIn(
  raster: GreyRaster,
  window: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number },
  darkerThan: number,
): Blob[] {
  const width = window.x1 - window.x0;
  const height = window.y1 - window.y0;
  if (width <= 0 || height <= 0) return [];
  const seen = new Uint8Array(width * height);
  const dark = (x: number, y: number): boolean => (raster.grey[(window.y0 + y) * raster.width + window.x0 + x] ?? 255) < darkerThan;
  const blobs: Blob[] = [];
  for (let sx = 0; sx < width; sx += 1) {
    for (let sy = 0; sy < height; sy += 1) {
      if (seen[sy * width + sx] === 1 || !dark(sx, sy)) continue;
      const pixels: number[] = [sy * width + sx];
      seen[sy * width + sx] = 1;
      let [x0, y0, x1, y1] = [sx, sy, sx, sy];
      // THE LIST GROWS AS IT IS WALKED, which a `for…of` over an array follows to its new end.
      for (const pixel of pixels) {
        const x = pixel % width;
        const y = (pixel - x) / width;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const [nx, ny] = [x + dx, y + dy];
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const next = ny * width + nx;
            if (seen[next] === 1 || !dark(nx, ny)) continue;
            seen[next] = 1;
            pixels.push(next);
          }
        }
      }
      if (y0 === 0 || y1 === height - 1) continue;
      const w = x1 - x0 + 1;
      const ink = new Uint8Array(w * (y1 - y0 + 1));
      for (const pixel of pixels) {
        const x = pixel % width;
        ink[((pixel - x) / width - y0) * w + x - x0] = 1;
      }
      blobs.push({ x0: window.x0 + x0, y0: window.y0 + y0, x1: window.x0 + x1 + 1, y1: window.y0 + y1 + 1, area: pixels.length, ink });
    }
  }
  return blobs.sort((a, b) => a.x0 - b.x0);
}

/** The blob with every pixel it encloses counted as its own, and how many those were. */
function filled(blob: Blob): { readonly area: number; readonly enclosed: number; readonly ink: Uint8Array } {
  const width = blob.x1 - blob.x0;
  const height = blob.y1 - blob.y0;
  const outside = new Uint8Array(width * height);
  const queue: number[] = [];
  const enter = (x: number, y: number): void => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const at = y * width + x;
    if (outside[at] === 1 || blob.ink[at] === 1) return;
    outside[at] = 1;
    queue.push(at);
  };
  for (let x = 0; x < width; x += 1) {
    enter(x, 0);
    enter(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    enter(0, y);
    enter(width - 1, y);
  }
  for (const pixel of queue) {
    const x = pixel % width;
    const y = (pixel - x) / width;
    enter(x - 1, y);
    enter(x + 1, y);
    enter(x, y - 1);
    enter(x, y + 1);
  }
  const ink = new Uint8Array(width * height);
  let area = 0;
  for (let at = 0; at < ink.length; at += 1) {
    if (outside[at] === 1) continue;
    ink[at] = 1;
    area += 1;
  }
  return { area, enclosed: area - blob.area, ink };
}

/** The area of the convex hull of `ink`'s pixels, each a unit square. */
function hullArea(ink: Uint8Array, width: number, height: number): number {
  const points: [number, number][] = [];
  for (let y = 0; y < height; y += 1) {
    let first = -1;
    let last = -1;
    for (let x = 0; x < width; x += 1) {
      if (ink[y * width + x] !== 1) continue;
      if (first === -1) first = x;
      last = x;
    }
    if (first !== -1) points.push([first, y], [last + 1, y], [first, y + 1], [last + 1, y + 1]);
  }
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (from: readonly [number, number][]): [number, number][] => {
    const chain: [number, number][] = [];
    for (const point of from) {
      for (;;) {
        const b = chain[chain.length - 1];
        const a = chain[chain.length - 2];
        if (a === undefined || b === undefined) break;
        if ((b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]) > 0) break;
        chain.pop();
      }
      chain.push(point);
    }
    return chain.slice(0, -1);
  };
  const hull = [...half(points), ...half([...points].reverse())];
  let twice = 0;
  for (const [at, [x, y]] of hull.entries()) {
    const [nx, ny] = hull[(at + 1) % hull.length] ?? [x, y];
    twice += x * ny - nx * y;
  }
  return Math.abs(twice) / 2;
}

/**
 * How dark a solid mark's four CORNERS are, from 0 for paper to 1 for its ink: a square reaches into them, a disc leaves
 * them nearly clear, and a diamond clear. Measured in greys rather than counted in whole pixels, because at nine points a
 * bullet is seven pixels across and its edge is a third of it: counted, a disc filled its box as a square does, and came
 * back as one.
 */
function cornersOf(raster: GreyRaster, blob: Blob, paper: number, own: number): number {
  const [cx, cy] = [(blob.x0 + blob.x1) / 2, (blob.y0 + blob.y1) / 2];
  const [rx, ry] = [(blob.x1 - blob.x0) / 2, (blob.y1 - blob.y0) / 2];
  let dark = 0;
  let count = 0;
  // SAMPLED ON A GRID OF THE CORNERS' OWN, so a seven-pixel mark's corner is read at the same places as a thirty-pixel one's.
  for (let i = 0; i < 6; i += 1) {
    for (let j = 0; j < 6; j += 1) {
      const [u, v] = [0.74 + (i / 5) * 0.24, 0.74 + (j / 5) * 0.24];
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        const x = Math.min(raster.width - 1, Math.max(0, Math.floor(cx + sx * u * rx)));
        const y = Math.min(raster.height - 1, Math.max(0, Math.floor(cy + sy * v * ry)));
        dark += (paper - (raster.grey[y * raster.width + x] ?? paper)) / (paper - own);
        count += 1;
      }
    }
  }
  return dark / count;
}

/** Which bullet a blob is, or `null` for any other mark. `clear` is how far its foot stands above the baseline, in x-heights; `corners` is {@link cornersOf}'s. */
function characterOf(blob: Blob, xHeight: number, clear: number, corners: number): MarkerCharacter | null {
  const width = blob.x1 - blob.x0;
  const height = blob.y1 - blob.y0;
  if (Math.min(width, height) < SQUARENESS * Math.max(width, height)) return null;
  const whole = filled(blob);
  // SIX TO EIGHT PIXELS ACROSS, a bullet at nine points: one pixel is a sixth of it, so a missing corner of noise takes as
  // much off its hull as a letter's bay takes off a large one, and its measures are held to what such a mark can show. No
  // letter is that small beside its own words.
  const tiny = Math.max(width, height) <= 8;
  if (whole.area < (tiny ? CONVEX_TINY : CONVEX) * hullArea(whole.ink, width, height)) return null;
  const side = Math.max(width, height) / xHeight;
  /** How much of the mark's height is ink, its inside counted, an eighth of the way in from its left edge or its right. */
  const reach = (end: 'left' | 'right'): number => {
    const inset = Math.round(width * 0.12);
    const column = end === 'left' ? Math.min(width - 1, inset) : Math.max(0, width - 1 - inset);
    let ink = 0;
    for (let y = 0; y < height; y += 1) ink += whole.ink[y * width + column] ?? 0;
    return ink / height;
  };
  const pointed = reach('left') < 0.5 && reach('right') < 0.5;
  if (whole.enclosed > 0.12 * whole.area) {
    const outer = whole.area / (width * height);
    if (outer > 0.9) return side > 0.85 ? '□' : '▫';
    if (outer < 0.68 && pointed) return '◇';
    // A RING. The letter `o`, the digit `0` and a capital `O` stand ON the baseline, and a bullet's ring hangs above it.
    return clear > 0.1 ? '◦' : null;
  }
  // A TRIANGLE POINTING AT THE WORDS has its whole height at its left edge and its point at the right; a diamond a point at each.
  if (reach('left') > 0.65 && reach('right') < 0.45) return '‣';
  if (corners > (tiny ? 0.68 : 0.4)) return side > 0.85 ? '■' : '▪';
  if (whole.area > (tiny ? 0.55 : 0.66) * width * height) return '•';
  return pointed ? '◆' : null;
}

/**
 * The bullet each of a page's rows begins with, or `null`: each row's own shape ({@link listMarkerOf}), then what the
 * LIST says, because a list is set with one bullet and its rows say it together. At nine points a scan's noise is a third
 * of a bullet's edge, and one row in four read its disc as a square or as nothing.
 *
 * - **Rows at one place share the character most of them have.**
 * - **A bullet the engine left out is added only where another row has the same one at the same place**: one round speck
 *   beside one line is dirt. One the engine put a character for stands on its own, since something is written there either
 *   way.
 * - **A row whose own shape was not clear is the list's** where two others at its place have a bullet and its first mark
 *   is their size, at their height: a letter is taller than a bullet and stands on the baseline, so it is never one.
 */
export function listMarkersOf(raster: GreyRaster, rows: readonly (MarkerRow | null)[]): (ListMarker | null)[] {
  if (!rows.some((row) => row?.rightToLeft === true)) return markersFromTheLeft(raster, rows);
  // EACH DIRECTION'S ROWS ARE A LIST OF THEIR OWN, read together where they stand together.
  const left = markersFromTheLeft(raster, rows.map((row) => (row?.rightToLeft === true ? null : row)));
  const { width } = raster;
  const right = markersFromTheLeft(
    mirrored(raster),
    rows.map((row) => (row?.rightToLeft === true ? { ...row, from: width - row.from, start: width - row.start, end: width - row.end } : null)),
  );
  return rows.map((row, at) => {
    if (row?.rightToLeft !== true) return left[at] ?? null;
    const marker = right[at] ?? null;
    return marker === null ? null : { ...marker, box: { ...marker.box, x0: width - marker.box.x1, x1: width - marker.box.x0 } };
  });
}

/** The raster as a mirror standing beside it shows it. */
function mirrored(raster: GreyRaster): GreyRaster {
  const { width, height } = raster;
  const grey = new Uint8Array(raster.grey.length);
  for (let y = 0; y < height; y += 1) grey.set(raster.grey.slice(y * width, (y + 1) * width).reverse(), y * width);
  return { ...raster, grey };
}

/** {@link listMarkersOf} for rows that all begin at their left. */
function markersFromTheLeft(raster: GreyRaster, rows: readonly (MarkerRow | null)[]): (ListMarker | null)[] {
  const own = rows.map((row) => (row === null ? null : listMarkerOf(raster, row)));
  const found = own.flatMap((marker, at) => {
    const row = rows[at];
    return marker === null || row === null || row === undefined ? [] : [{ marker, row, at }];
  });
  return rows.map((row, at): ListMarker | null => {
    if (row === null) return null;
    const marker = own[at] ?? null;
    const start = marker?.box.x0 ?? row.start;
    const list = found.filter((each) => each.at !== at && Math.abs(each.marker.box.x0 - start) < 0.5 * row.xHeight);
    const votes = (character: MarkerCharacter): number =>
      list.filter((each) => each.marker.character === character).length + (marker?.character === character ? 1 : 0);
    const most = (first: MarkerCharacter): MarkerCharacter =>
      list.reduce((best, each) => (votes(each.marker.character) > votes(best) ? each.marker.character : best), first);
    if (marker !== null) return marker.leftOut && list.length === 0 ? null : { ...marker, character: most(marker.character) };
    const alike = list.filter(({ marker: { box }, row: other }) => {
      const near = (mine: number, theirs: number, within: number): boolean => Math.abs(mine - theirs) <= within * row.xHeight;
      return near(row.end - row.start, box.x1 - box.x0, 0.3) && near(row.foot - row.top, box.y1 - box.y0, 0.3) && near(row.baseline - row.foot, other.baseline - box.y1, 0.2);
    });
    const [first] = alike;
    if (first === undefined || alike.length < 2) return null;
    return { character: most(first.marker.character), box: { x0: row.start, y0: row.top, x1: row.end, y1: row.foot }, leftOut: false };
  });
}

/**
 * The bullet that begins `row`, or `null` where the row begins with words. A mark the engine answered something for is
 * looked for inside its first word's box; one it left out, in the clear space before it.
 */
export function listMarkerOf(raster: GreyRaster, row: MarkerRow): ListMarker | null {
  const { xHeight } = row;
  if (!(xHeight >= 4)) return null;
  const window = {
    x0: Math.max(0, row.from, Math.floor(row.start - REACH * xHeight)),
    x1: Math.min(raster.width, Math.ceil(Math.max(row.end, row.start + LARGEST * xHeight) + CLEAR_AFTER * xHeight + 2)),
    y0: Math.max(0, Math.floor(row.baseline - 2.1 * xHeight)),
    y1: Math.min(raster.height, Math.ceil(row.baseline + 0.7 * xHeight)),
  };
  if (window.x1 <= window.x0 || window.y1 <= window.y0) return null;
  // THE PAPER IS THE MIDDLE OF THE ROW'S LIGHT PIXELS and a mark's ink the darkest tenth of it, never the one lightest or
  // darkest pixel: a scan's noise puts both well outside what the paper and the ink are, and every measure below is
  // between the two.
  const values = greysIn(raster, window);
  const [darkest = 255] = values;
  const lightest = values[values.length - 1] ?? 255;
  // TOO FAINT TO TELL INK FROM PAPER: nothing is said of such a row.
  if (lightest - darkest < 48) return null;
  const light = values.subarray(values.findIndex((value) => value > (darkest + lightest) / 2));
  const paper = light[Math.floor(light.length / 2)] ?? lightest;
  // FOUND LOOSELY, so a coloured bullet beside black words is seen; MEASURED at the middle between its own ink and the
  // paper, where a smooth edge's grey no longer makes it larger than it is. A speck of noise is neither.
  const found = blobsIn(raster, window, paper - 40).filter((blob) => Math.max(blob.x1 - blob.x0, blob.y1 - blob.y0) >= 0.2 * xHeight);
  const inside = found.findIndex((blob) => blob.x1 > row.start + 0.5 && blob.x0 < row.end);
  const before = found.filter((blob) => blob.x1 <= row.start + 0.5);
  for (const [loose, leftOut] of [
    [inside === -1 ? undefined : found[inside], false],
    [before[before.length - 1], true],
  ] as const) {
    if (loose === undefined) continue;
    const inks = greysIn(raster, loose);
    const own = inks[Math.floor(inks.length / 10)] ?? 0;
    if (paper - own < 40) continue;
    const around = {
      x0: Math.max(0, loose.x0 - 1),
      x1: Math.min(raster.width, loose.x1 + 1),
      y0: Math.max(0, loose.y0 - 2),
      y1: Math.min(raster.height, loose.y1 + 2),
    };
    const pieces = blobsIn(raster, around, (paper + own) / 2).sort((a, b) => b.area - a.area);
    const [blob, second] = pieces;
    if (blob === undefined || (second !== undefined && second.area > 0.1 * blob.area)) continue;
    const side = Math.max(blob.x1 - blob.x0, blob.y1 - blob.y0) / xHeight;
    if (side < SMALLEST || side > LARGEST) continue;
    const middle = (row.baseline - (blob.y0 + blob.y1) / 2) / xHeight;
    if (middle < LOWEST_MIDDLE || middle > HIGHEST_MIDDLE) continue;
    // SET APART: nothing inked for a space's width after it.
    const next = found.find((each) => each.x0 > loose.x0 && each !== loose);
    if (next !== undefined && next.x0 - loose.x1 < CLEAR_AFTER * xHeight) continue;
    const character = characterOf(blob, xHeight, (row.baseline - blob.y1) / xHeight, cornersOf(raster, blob, paper, own));
    if (!leftOut && character !== null && HOLLOW.has(character) && BOXY_SCRIPT.test(row.read ?? '')) return null;
    if (character !== null) return { character, box: { x0: blob.x0, y0: blob.y0, x1: blob.x1, y1: blob.y1 }, leftOut };
  }
  return null;
}
