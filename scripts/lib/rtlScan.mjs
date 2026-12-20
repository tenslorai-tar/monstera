// @ts-check
/**
 * A scan of a Hebrew page, made here: what the right-to-left recognition is proven on and walked with (ADR-0301).
 *
 * Every word in it is made up, and is one the engine reads: what is proven is the ORDER, and a letter it mistakes for
 * another is its own. It is drawn in a bundled face, character by character where each stands, rasterised at the
 * recogniser's own 200 dots an inch, given a paper tint and noise, and put in a PDF as ONE PICTURE, so nothing in the
 * file says a word. The same rows come back as a recogniser answers them, each word as typed with its box, for a layer to
 * be written without one.
 *
 * Its first heading is bold and its first word ends in ם, drawn as a box: on 2026-12-20 that letter was taken for the list
 * bullet `□` and the words after it were dropped. Its list has a bullet at the RIGHT of each item.
 *
 * The caller has bound the native engine and has a current kernel build.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PDFDocument, PDFHexString, PDFName, beginText, degrees, endText, popGraphicsState, pushGraphicsState, setCharacterSqueeze, setFontAndSize, setTextMatrix, setTextRenderingMode, showText } from '@cantoo/pdf-lib';

import { fontsDirectory } from '../provision/fonts.mjs';

/** The name that stands twice on the page. */
export const SCAN_NAME = 'דנה לדוגמה';

/** The page's lines from the top, as typed. `table` ones are cells, one a column from the left. */
export const SCAN_LINES = /** @type {const} */ ([
  { typed: 'סיכום ביקור לדוגמה', size: 20, bold: true },
  { typed: `שם: ${SCAN_NAME}`, size: 14 },
  { typed: 'תאריך הביקור: 15/06/2026', size: 14 },
  { typed: 'מספר תיק: DEMO-2026-001', size: 14 },
  { typed: 'לשתות הרבה מים', size: 14, bullet: true },
  { typed: 'לנוח בבית היום', size: 14, bullet: true },
  { typed: 'לחזור לביקור בקיץ', size: 14, bullet: true },
  { typed: `הסכום עבור ${SCAN_NAME} שולם.`, size: 14 },
  { typed: 'Plain English words stand here', size: 14 },
]);

/** A ruled table's rows, each cell as typed, from the left. */
export const SCAN_TABLE_CELLS = /** @type {const} */ ([
  ['סכום', 'שם הפריט'],
  ['עשרים', 'תה ירוק'],
  ['שלושים', 'קפה שחור'],
]);

const WIDTH = 612;
const HEIGHT = 792;
const RIGHT = 552;
const LEFT = 60;
const DPI = 200;
const COLUMNS = [300, 400, 552];
const TABLE_TOP = 330;
const ROW = 34;

/** @typedef {readonly [number, number, number, number]} Box */
/** @typedef {{ text: string, box: Box, words: { text: string, box: Box, confidence: number }[] }} Line */

/**
 * The scan, and its lines as a recogniser answers them, in the space of a page turned by `turn`.
 *
 * @param {string} root the repository
 * @param {0 | 90 | 180 | 270} [turn] the page's /Rotate; the picture is laid so that it is upright on screen
 * @returns {Promise<{ bytes: Uint8Array, lines: Line[] }>}
 */
export async function rtlScan(root, turn = 0) {
  const { drawnOrder, hasRightToLeftLetter } = await import('../../packages/kernel/dist/bidiOrder.js');
  const mupdf = await import('../../packages/kernel/dist/mupdfRaw.js');
  const faces = { plain: 'Tinos-Regular.ttf', bold: 'Tinos-Bold.ttf' };
  const fonts = Object.fromEntries(
    Object.entries(faces).map(([key, file]) => [key, new mupdf.Font(file, readFileSync(join(fontsDirectory(root), file)))]),
  );
  /** @type {Line[]} */
  const lines = [];
  let ink = '0 g 0 G 1 w\n';

  /** Draws one line and answers it. @param {string} typed @param {number} size @param {number} foot @param {'plain' | 'bold'} face @param {number} right */
  const draw = (typed, size, foot, face, right) => {
    const font = fonts[face];
    if (font === undefined) throw new Error(`no ${face} face`);
    /** @param {string} character */
    const glyph = (character) => {
      const id = font.encodeCharacter(character.codePointAt(0) ?? 0);
      if (id === 0 && character !== ' ') throw new Error(`${faces[face]} has no glyph for ${character}`);
      return id;
    };
    const drawn = Array.from(drawnOrder(typed));
    const widths = drawn.map((character) => font.advanceGlyph(glyph(character)) * size);
    const whole = widths.reduce((sum, width) => sum + width, 0);
    const rightToLeft = hasRightToLeftLetter(typed);
    let x = rightToLeft ? right - whole : LEFT;
    const from = x;
    ink += `BT /${face} ${String(size)} Tf\n`;
    /** Each run of characters between spaces, where it stands. @type {{ drawn: string, x0: number, x1: number }[]} */
    const pieces = [];
    let open = false;
    drawn.forEach((character, at) => {
      const width = widths[at] ?? 0;
      ink += `1 0 0 1 ${x.toFixed(3)} ${foot.toFixed(3)} Tm <${glyph(character).toString(16).padStart(4, '0')}> Tj\n`;
      if (character === ' ') open = false;
      else {
        const piece = open ? pieces.at(-1) : undefined;
        if (piece === undefined) pieces.push({ drawn: character, x0: x, x1: x + width });
        else {
          piece.drawn += character;
          piece.x1 = x + width;
        }
        open = true;
      }
      x += width;
    });
    ink += 'ET\n';
    // A RIGHT-TO-LEFT LINE'S WORDS ARE ITS PIECES FROM THE RIGHT: none of these lines holds two Latin words side by side.
    const placed = rightToLeft ? pieces.reverse() : pieces;
    const [bottom, top] = [foot - size * 0.02, foot + size * 0.68];
    lines.push({
      text: typed,
      box: [from, bottom, x, top],
      words: typed.split(' ').map((text, at) => {
        const piece = placed[at];
        if (piece === undefined) throw new Error(`no place for ${text}`);
        return { text, box: [piece.x0, bottom, piece.x1, top], confidence: 90 };
      }),
    });
    return { from, to: x };
  };

  let foot = 720;
  for (const line of SCAN_LINES) {
    const indent = 'bullet' in line ? 22 : 0;
    draw(line.typed, line.size, foot, 'bold' in line ? 'bold' : 'plain', RIGHT - indent);
    if (indent > 0) ink += disc(RIGHT - 5, foot + line.size * 0.3, 2.6);
    foot -= 36;
  }
  SCAN_TABLE_CELLS.forEach((cells, row) => {
    cells.forEach((typed, column) => {
      const right = (COLUMNS[column + 1] ?? RIGHT) - 10;
      const baseline = TABLE_TOP - row * ROW - 22;
      draw(typed, 14, baseline, 'plain', right);
    });
  });
  const bottom = TABLE_TOP - SCAN_TABLE_CELLS.length * ROW;
  for (let row = 0; row <= SCAN_TABLE_CELLS.length; row += 1) ink += `${String(COLUMNS[0])} ${String(TABLE_TOP - row * ROW)} m ${String(COLUMNS.at(-1))} ${String(TABLE_TOP - row * ROW)} l S\n`;
  for (const x of COLUMNS) ink += `${String(x)} ${String(TABLE_TOP)} m ${String(x)} ${String(bottom)} l S\n`;

  const drawing = new mupdf.PDFDocument();
  const resources = { Font: Object.fromEntries(Object.entries(fonts).map(([key, font]) => [key, drawing.addFont(font)])) };
  drawing.insertPage(-1, drawing.addPage([0, 0, WIDTH, HEIGHT], 0, resources, ink));
  const pixmap = drawing.loadPage(0).toPixmap(mupdf.Matrix.scale(DPI / 72, DPI / 72), mupdf.ColorSpace.DeviceGray, false, true);
  const [width, height] = [pixmap.getWidth(), pixmap.getHeight()];
  const printed = new Uint8Array(pixmap.getPixels());
  const scanned = new Uint8Array(printed.length);
  // A FIXED SEQUENCE, so the noise is the same on every run and a failure can be looked at.
  let seed = 20261220;
  for (let at = 0; at < printed.length; at += 1) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    scanned[at] = Math.max(0, Math.min(255, 22 + (printed[at] ?? 255) * 0.88 + (seed / 2147483648 - 0.5) * 16));
  }
  pixmap.destroy();
  drawing.destroy();

  const document = await PDFDocument.create({ updateMetadata: false });
  const sideways = turn === 90 || turn === 270;
  const page = document.addPage(sideways ? [HEIGHT, WIDTH] : [WIDTH, HEIGHT]);
  page.setRotation(degrees(turn));
  const picture = document.context.register(
    document.context.flateStream(scanned, { Type: 'XObject', Subtype: 'Image', Width: width, Height: height, ColorSpace: 'DeviceGray', BitsPerComponent: 8 }),
  );
  const laid = {
    0: [WIDTH, 0, 0, HEIGHT, 0, 0],
    90: [0, WIDTH, -HEIGHT, 0, HEIGHT, 0],
    180: [-WIDTH, 0, 0, -HEIGHT, WIDTH, HEIGHT],
    270: [0, -WIDTH, HEIGHT, 0, 0, WIDTH],
  }[turn];
  page.node.set(PDFName.of('Resources'), document.context.obj({ XObject: { Scan: picture } }));
  page.node.set(PDFName.of('Contents'), document.context.register(document.context.stream(`q ${laid.join(' ')} cm /Scan Do Q`)));
  /** An upright box in the turned page's own space, by the matrix the picture is laid with. @param {Box} box @returns {Box} */
  const turned = ([x0, y0, x1, y1]) => {
    const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = laid;
    const at = (/** @type {number} */ x, /** @type {number} */ y) => [(a * x) / WIDTH + (c * y) / HEIGHT + e, (b * x) / WIDTH + (d * y) / HEIGHT + f];
    const [[ax = 0, ay = 0], [bx = 0, by = 0]] = [at(x0, y0), at(x1, y1)];
    return [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)];
  };
  return {
    bytes: await document.save({ useObjectStreams: false }),
    lines: lines.map((line) => ({ ...line, box: turned(line.box), words: line.words.map((word) => ({ ...word, box: turned(word.box) })) })),
  };
}

/** A filled disc, as four curves. @param {number} x @param {number} y @param {number} r */
function disc(x, y, r) {
  const k = r * 0.5523;
  const at = (/** @type {number[]} */ ...numbers) => numbers.map((number) => number.toFixed(3)).join(' ');
  return (
    `${at(x - r, y)} m ${at(x - r, y + k, x - k, y + r, x, y + r)} c ${at(x + k, y + r, x + r, y + k, x + r, y)} c ` +
    `${at(x + r, y - k, x + k, y - r, x, y - r)} c ${at(x - k, y - r, x - r, y - k, x - r, y)} c f\n`
  );
}

/**
 * Writes `lines` on an upright `page` as EVERY VERSION BEFORE 2026-12-20 wrote a recognition: one word a piece in
 * `MonsteraGlyphless`, its characters as typed and left to right across its box. The control, and the file a person has.
 *
 * @param {import('@cantoo/pdf-lib').PDFPage} page
 * @param {import('@cantoo/pdf-lib').PDFRef} font `glyphlessFont`'s
 * @param {readonly Line[]} lines
 */
export function writeLayerAsBefore(page, font, lines) {
  const name = page.node.newFontDictionary('MonsteraGlyphless', font);
  page.pushOperators(
    pushGraphicsState(),
    beginText(),
    setTextRenderingMode(3),
    ...lines.flatMap((line) =>
      line.words.flatMap(({ text, box }) => {
        const size = box[3] - box[1];
        const advancing = Array.from(text).filter((c) => !/\p{M}/u.test(c)).length;
        const hex = Array.from({ length: text.length }, (_, at) => text.charCodeAt(at).toString(16).padStart(4, '0')).join('');
        return [setFontAndSize(name, size), setCharacterSqueeze(((box[2] - box[0]) / (advancing * size)) * 100), setTextMatrix(1, 0, 0, 1, box[0], box[1]), showText(PDFHexString.of(hex))];
      }),
    ),
    endText(),
    popGraphicsState(),
  );
}
