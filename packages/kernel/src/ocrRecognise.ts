import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import type { NetworkOcrEngine, OcrLanguage } from '@monstera/contract';
import type { Matrix as MupdfMatrix } from './mupdfRaw.js';
import { ColorSpace, Matrix, Rect } from './mupdfRaw.js';

import type { MupdfSession } from './engineSeam.js';
import { withDocument } from './mupdfWriter.js';
import { lineDirection, withoutDirectionMarks } from './bidiOrder.js';
import { displayedBox } from './pageBoxes.js';
import { ENGINE_SCAN_TABLE_CELLS_MAX } from './host/engineChannels.js';
import { type ListMarker, type MarkerRow, listMarkersOf } from './listMarkers.js';
import { pageInDocument } from './pageScope.js';
import { type GreyRaster, greyRasterOfPage } from './pageSkew.js';
import { scaleWithinPixelBound } from './pageSnapshot.js';
import { MAX_RULING_INCHES, gridsOf, rulingsOf } from './rasterRulings.js';

/**
 * The Tesseract native boundary — a raster becomes characters and their boxes.
 *
 * ## Which package, and why not the wrapper
 *
 * [ADR-0050](../../../docs/DECISIONS/0050-the-ocr-binding-is-tesseracts-core-driven-directly.md).
 * `tesseract.js` cannot be a production dependency of this build: its tree
 * reaches `tr46@0.0.3`, which ships no licence text while declaring MIT, and
 * `generateNotice.mjs` refuses to render a NOTICE that drops a package.
 * `tesseract.js-core` is where the WASM is, declares no dependencies, and is the
 * version the wrapper itself pins. What the wrapper adds is worker
 * orchestration this build does not want — recognition runs inside the engine
 * host, and invariant 25 is the isolation — plus a model CDN ADR-0014 constraint
 * 1 rules against.
 *
 * ## It is TOLD where the models are; it never decides
 *
 * `pdfiumFfi.ts`' rule, for the same reason: `scripts/provision/tessdata.mjs`
 * owns *where a provisioned model lives*, the kernel cannot import a script, and
 * a second answer here would be the B3a defect this project has paid for three
 * times. The directory is a parameter with **no fallback and no search**, so a
 * wrong path is a loud failure at one call site rather than a quiet
 * disagreement between two resolvers.
 *
 * The language is an {@link OcrLanguage}, which is a closed enum — ADR-0014
 * constraint 1 forbids a language or datadir *influenced by a document or
 * user-supplied*, because both of Tesseract's live advisories are reached
 * through a crafted model file. A name from fourteen supplies no file and no
 * path.
 *
 * ## THE BOXES COME BACK IN PDF USER SPACE, CONVERTED HERE
 *
 * Tesseract answers in **raster pixels, y-down from the top-left**. A PDF
 * content stream is **points, y-up from the box's origin**. Those are two frames
 * and the conversion is exactly the wired pair's blind spot — *where the two
 * halves speak different coordinate systems, it proves nothing until something
 * names both numbers in one place*. So the conversion lives in this module,
 * which is the one place that holds both the matrix it rasterised with and the
 * box it rasterised from, and nothing downstream sees a pixel.
 *
 * The control is in `ocrRecognise.proof.mjs`: text drawn at a known point must
 * come back with a box containing that point, **and not** containing the
 * y-mirrored one. A flipped sign puts it the same distance from the other edge,
 * which on a centred fixture is the same box — so the fixture is deliberately
 * off-centre and the second assertion is what makes the first mean anything.
 *
 * ## Not reachable from the barrel
 *
 * [ADR-0026](../../../docs/DECISIONS/0026-a-declaration-is-not-an-implementation.md)
 * clause 2, and `proof:kernelload` enforces it. Nothing here is exported from
 * `index.ts`: the host entry imports it directly, the way `mupdfWriter.js` is
 * reached, so importing the kernel from `main` loads no WASM.
 */

const require = createRequire(import.meta.url);

/**
 * What the page is rasterised at, in pixels per inch.
 *
 * **200, and it is a measured figure rather than a round number.** It is what
 * `7beee3a` probed the wrapper at and what ADR-0050 compared the two bindings
 * at, reading a real corpus scan at **mean confidence 94**. Raising it raises
 * the raster's area quadratically, and the raster is the input to a four-second
 * operation — so the number is stated with what it was measured against rather
 * than tuned.
 */
export const OCR_DPI = 200;

/** Tesseract's `OEM_LSTM_ONLY`, the only engine the `4.0.0_fast` models carry. */
const LSTM_ONLY = 1;

/** Where a model is written inside the core's own in-memory filesystem. */
export const CORE_DATA_DIRECTORY = '/tessdata';

/** Where the page's PNG is written inside that filesystem. */
const CORE_IMAGE_PATH = '/input';

/**
 * The slice of Emscripten's module surface this build uses.
 *
 * Declared rather than `any`, which is what keeps B7's one-adapter-per-boundary
 * rule honest: the package ships no types, so the boundary is a cast, and a cast
 * to a named shape is checkable where a cast to `any` removes the question.
 */
interface TesseractFilesystem {
  writeFile(path: string, data: Uint8Array): void;
  readFile(path: string): Uint8Array;
  mkdir(path: string): void;
  unlink(path: string): void;
}

/** Tesseract's C++ API, as Emscripten exposes it. */
export interface TessBaseApi {
  /**
   * The engine's own version string — `5.1.0-288-g2a9c1` in `tesseract.js-core@7.0.0`.
   *
   * Declared because a caller needs it and that caller is not this module:
   * `proof:ocrrecognise` pins the answer, because the npm version says nothing
   * about which Tesseract is inside and the advisory register's `.traineddata`
   * verdicts are about a specific one.
   */
  Version(): string;
  Init(dataPath: string | null, language: string, oem: number): number;
  SetImageFile(exif: number, angle: number): number;
  /** Narrows the recognition to a rectangle of the image, in raster pixels. */
  SetRectangle(left: number, top: number, width: number, height: number): void;
  Recognize(monitor: null): number;
  GetUTF8Text(): string;
  GetJSONText(): string;
  MeanTextConf(): number;
  End(): void;
}

/** Tesseract's own text-only PDF writer, for `(base, dataDir, textOnly)`. */
export interface TessPdfRenderer {
  BeginDocument(title: string): boolean;
  AddImage(api: TessBaseApi): boolean;
  EndDocument(): boolean;
}

export interface TesseractCore {
  readonly FS: TesseractFilesystem;
  readonly TessBaseAPI: new () => TessBaseApi;
  /**
   * Declared because a caller needs it, and that caller is not this module.
   *
   * `scripts/research/textLayerFont.mjs` measures whether the glyphless CID font
   * this renderer embeds carries a right-to-left reading back out through MuPDF
   * — which is D6 row 3's open question. Nothing here calls it yet; D6 row 5's
   * searchable-PDF export is what will.
   */
  readonly TessPDFRenderer: new (base: string, dataDirectory: string, textOnly: boolean) => TessPdfRenderer;
}

type CoreFactory = () => Promise<TesseractCore>;

/**
 * The core builds, most capable first, each named by a **literal**.
 *
 * Tried in order rather than feature-detected, which is what lets this take no
 * second dependency: `tesseract.js` reaches for `wasm-feature-detect` here, and
 * *can this runtime instantiate this module* is answered exactly by
 * instantiating it.
 *
 * The specifiers are literals because a computed one is a site
 * `proof:electronimports` cannot read — it reported the research instrument for
 * exactly this on its first run — and because a literal is what a bundler can
 * follow.
 */
const CORE_BUILDS: readonly (() => CoreFactory)[] = [
  () => require('tesseract.js-core/tesseract-core-relaxedsimd-lstm') as CoreFactory,
  () => require('tesseract.js-core/tesseract-core-simd-lstm') as CoreFactory,
  () => require('tesseract.js-core/tesseract-core-lstm') as CoreFactory,
];

/**
 * The instantiated core, kept for the life of the process.
 *
 * **Not a session table.** It holds no document and no recognition state: a
 * `TessBaseAPI` is created, initialised, used and ended inside one call, so
 * nothing here is stale against anything. What is cached is the WASM module
 * itself, measured at 51–83 ms to instantiate against 3.8–4.4 s to recognise a
 * page — paying it per page would be 2% of the operation, and paying it once is
 * simply free.
 */
let core: TesseractCore | null = null;

/**
 * Models already written into the core's filesystem.
 *
 * **Keyed on the directory AND the language**, which it was not at first: keyed
 * on the language alone, a second call naming a different directory silently got
 * the first directory's model, and `ocrRecognise.proof.mjs`' grant case found
 * that on its first run — it asked for a directory holding no models and was
 * answered out of the cache. The directory is a constant in this application,
 * which is exactly NNN-1's tell: *an input held constant across a whole file* is
 * an input nothing is asking about.
 */
const written = new Set<string>();

/**
 * A model this process cannot read.
 *
 * **Its own type, because it is a different state from a page that would not
 * recognise** — and the two are answered by different people: a grant or a
 * provisioning problem is main's, a page Tesseract cannot read is this feature's.
 * `engine/ocr-page` maps it to `ocr-model-unreadable` rather than `ocr-failed`,
 * which is `unreadable`'s own argument in `engine/probe-containment` one noun
 * along.
 *
 * A CLASS and not a message match. The handler used to key on the wording of the
 * message, which is a guard keyed on a name its own author controls — it survives
 * a rewrite of the sentence only by luck, and the failure is silent
 * misclassification rather than a red check.
 */
export class OcrModelUnreadableError extends Error {
  constructor(message: string, cause: unknown) {
    super(message, { cause });
    this.name = 'OcrModelUnreadableError';
  }
}

/**
 * The instantiated core.
 *
 * Exported so `scripts/research/textLayerFont.mjs` measures through the same
 * loader the application uses (B3a): *which build of Tesseract does this project
 * instantiate, and how* is one question, and a research instrument answering it
 * separately would be a second opinion whose figures argue about a different
 * engine.
 */
export async function loadedCore(): Promise<TesseractCore> {
  if (core !== null) return core;
  const refusals: string[] = [];
  for (const build of CORE_BUILDS) {
    try {
      const instantiated = await build()();
      instantiated.FS.mkdir(CORE_DATA_DIRECTORY);
      core = instantiated;
      return instantiated;
    } catch (error) {
      refusals.push(error instanceof Error ? error.message : String(error));
    }
  }
  throw new Error(
    `no Tesseract core build would instantiate on this runtime. Refusals: ${refusals.join(' | ')}`,
  );
}

/**
 * Makes one language's model available to the core.
 *
 * Read from the granted directory and **decompressed here**: the provisioned
 * files are `.traineddata.gz` because that is what the CDN serves and what
 * `downloadVerified` pinned the digest of, and Tesseract reads the expanded
 * form. `gunzipSync` is Node's, so no second compression library arrives for
 * three lines (`tesseract.js` carries `zlibjs` for the browser's sake).
 */
export function ensureModel(
  loaded: TesseractCore,
  directory: string,
  language: OcrLanguage,
): void {
  const key = `${directory} :: ${language}`;
  if (written.has(key)) return;
  const path = join(directory, `${language}.traineddata.gz`);
  let expanded: Uint8Array;
  try {
    expanded = gunzipSync(readFileSync(path));
  } catch (error) {
    throw new OcrModelUnreadableError(
      `the ${language} model could not be read from the granted model directory. This process ` +
        `reaches that directory because it was handed it, so a failure here is a provisioning or ` +
        `a grant problem rather than a recognition one.`,
      error,
    );
  }
  loaded.FS.writeFile(`${CORE_DATA_DIRECTORY}/${language}.traineddata`, expanded);
  written.add(key);
}

/** One recognised word, its box in **PDF user space**. */
export interface RecognisedWord {
  readonly text: string;
  /** `[x0, y0, x1, y1]` in PDF user space, y-up, ordered. */
  readonly box: readonly [number, number, number, number];
  /** The engine's own confidence for this word, 0 to 100. */
  readonly confidence: number;
}

/** One recognised line, in reading order, with its words. */
export interface RecognisedLine {
  readonly text: string;
  readonly box: readonly [number, number, number, number];
  readonly words: readonly RecognisedWord[];
}

/**
 * What one recognition answers — **the shape EVERY engine returns** (ADR-0052
 * Decision 1), so nothing downstream chooses between answer types.
 *
 * What each engine can fill differs, and the difference is stated where it is
 * produced rather than implied here: Tesseract fills words and their boxes, and a
 * network engine fills what its service reports.
 */
export interface RecognisedPage {
  readonly lines: readonly RecognisedLine[];
  /** The engine's mean confidence across what it read, 0 to 100. */
  readonly confidence: number;
  /**
   * The languages that actually read it.
   *
   * Tesseract echoes the request, because the request names models from its
   * fourteen; a network engine answers what its service detected, mapped into the set.
   */
  readonly languages: readonly OcrLanguage[];
}

/** Tesseract's box, as its JSON renderer writes it: raster pixels, y-down. */
interface RasterBox {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/**
 * The one conversion from Tesseract's frame to the page's — **MuPDF's own page
 * transform, not arithmetic written here** (B3a).
 *
 * ## This was hand-written until 2026-09-11, and a ROTATED PAGE broke it
 *
 * It subtracted from the displayed box's top edge and added its x origin, which
 * is correct for every page whose `/Rotate` is 0 and wrong for every page whose
 * is not — finding FFFFFF-1, measured on four pages differing only in that key:
 *
 * | `/Rotate` | raster at 150 dpi ÷ 2 | the displayed box |
 * |---|---|---|
 * | 0 | 400×600 | 400×600 |
 * | 90 | **600×400** | 400×600 |
 * | 180 | 400×600 | 400×600 |
 * | 270 | **600×400** | 400×600 |
 *
 * `toPixmap` rasterises the page **as displayed**, so at 90 and 270 the raster's
 * axes are transposed against the box and a word near the left edge converted to
 * an x beyond the page's width; at 180 the shape matched and every box was
 * mirrored, which is worse, because nothing was out of range and every assertion
 * about a box having area still passed.
 *
 * The fix is not a rotation case here. `PDFPage.getTransform()` is the matrix
 * MuPDF itself applies when rasterising, and it carries the flip, the crop
 * origin and the rotation in one object — so `scale ∘ ctm` predicts where ink
 * lands to the pixel and its inverse returns the rectangle it was drawn at,
 * measured exactly on all four rotations with and without a `/CropBox`. A
 * per-rotation branch here would be a second opinion about a transform the
 * engine owns, agreeing with it on three quarters of the cases.
 *
 * It also removes the flip: there is no y subtraction left to get wrong, which
 * is why `monstera/no-bare-y-flip` has nothing to say about this module any more.
 */
function toPdfSpace(
  box: RasterBox,
  toPdf: MupdfMatrix,
): readonly [number, number, number, number] {
  // `Rect.transform` takes the min and max over the transformed corners, so the
  // result is ordered however the matrix turned the rectangle — which is what a
  // rotation does to one.
  const [x0, y0, x1, y1] = Rect.transform([box.x0, box.y0, box.x1, box.y1], toPdf);
  return [x0, y0, x1, y1];
}

/**
 * The same conversion the other way, for a region a caller names in the page's
 * space.
 *
 * **The inverse of {@link toPdfSpace} through the same matrix** (B3a): *where on
 * the raster is this part of the page* has one answer, and a second
 * implementation of it — in the command, in the tool, in the host — would agree
 * about a region in the middle of the page and disagree about one at the top,
 * which is the half a fixture at the centre cannot see. Since 2026-09-11 the two
 * directions are one matrix and its inverse rather than two expressions, so a
 * page whose rotation one of them handled and the other did not is
 * unrepresentable rather than caught.
 *
 * Tesseract's rectangle is `(left, top, width, height)` in raster pixels, y-down.
 * The result is clamped to the raster, because a region dragged over the edge of
 * the page is an ordinary gesture and Tesseract refuses a rectangle outside the
 * image.
 */
function toRasterRect(
  region: readonly [number, number, number, number],
  toRaster: MupdfMatrix,
  raster: { readonly width: number; readonly height: number },
): { left: number; top: number; width: number; height: number } {
  const ordered: [number, number, number, number] = [
    Math.min(region[0], region[2]),
    Math.min(region[1], region[3]),
    Math.max(region[0], region[2]),
    Math.max(region[1], region[3]),
  ];
  const [left, top, right, bottom] = Rect.transform(ordered, toRaster);
  const clampedLeft = Math.max(0, Math.min(raster.width, Math.round(left)));
  const clampedTop = Math.max(0, Math.min(raster.height, Math.round(top)));
  return {
    left: clampedLeft,
    top: clampedTop,
    width: Math.max(0, Math.min(raster.width, Math.round(right)) - clampedLeft),
    height: Math.max(0, Math.min(raster.height, Math.round(bottom)) - clampedTop),
  };
}

/** A node of Tesseract's JSON tree. Only the members this build reads. */
interface JsonSymbol {
  readonly text?: string;
  readonly bbox?: RasterBox;
}
interface JsonWord {
  readonly text?: string;
  readonly bbox?: RasterBox;
  readonly confidence?: number;
  readonly symbols?: readonly JsonSymbol[];
}
interface JsonLine {
  readonly text?: string;
  readonly bbox?: RasterBox;
  readonly words?: readonly JsonWord[];
  /** The line its letters stand on, from one end to the other: level on a straight page, sloped on a tilted one. */
  readonly baseline?: RasterBox;
  /** The row's height, and how much of it is above the x-height and below the baseline. */
  readonly rowAttributes?: { readonly rowHeight?: number; readonly ascenders?: number; readonly descenders?: number };
}
interface JsonParagraph {
  readonly lines?: readonly JsonLine[];
}
interface JsonBlock {
  readonly paragraphs?: readonly JsonParagraph[];
}
interface JsonTree {
  readonly blocks?: readonly JsonBlock[];
}

/**
 * THE CORE'S OWN JSON RENDERER's lines, each in PDF user space — which is why no tree walker of ours exists: one call
 * answers blocks, paragraphs, lines and words with a box on each. What the engine cannot answer is a list's bullet, whose
 * character no model holds, so each line's first mark is read from the raster itself (`listMarkers.ts`).
 */
function linesOf(answer: JsonTree, toPdf: MupdfMatrix, grey: GreyRaster, across: Across): RecognisedLine[] {
  const tree = asTyped(answer);
  const read = (tree.blocks ?? [])
    .flatMap((block) => block.paragraphs ?? [])
    .flatMap((paragraph) => paragraph.lines ?? [])
    .map((line) => ({ line, row: rowOf(line, across) }));
  const bullets = listMarkersOf(grey, read.map(({ row }) => row));
  return read.flatMap(({ line, row }, at): RecognisedLine[] => {
    if (line.bbox === undefined) return [];
    const bullet = bullets[at] ?? null;
    const words: RecognisedWord[] = [];
    if (bullet !== null) {
      // ITS BOX REACHES DOWN TO THE BASELINE, where a written word's box stands (`ocrTextLayer.ts`): a disc hangs above it,
      // and a layer that stood the bullet on its own foot set it on a line of its own.
      const box = { ...bullet.box, y1: Math.max(bullet.box.y1, Math.round(row?.baseline ?? 0)) };
      words.push({ text: bullet.character, box: toPdfSpace(box, toPdf), confidence: BULLET_CONFIDENCE });
    }
    for (const each of line.words ?? []) {
      const word = bullet === null || bullet.leftOut ? each : withoutBullet(each, bullet.box, row?.rightToLeft === true);
      if (word?.bbox === undefined || word.text === undefined) continue;
      words.push({ text: word.text, box: toPdfSpace(word.bbox, toPdf), confidence: word.confidence ?? 0 });
    }
    const bbox = bullet === null ? line.bbox : { ...line.bbox, x0: Math.min(line.bbox.x0, bullet.box.x0), x1: Math.max(line.bbox.x1, bullet.box.x1) };
    return [{ text: bullet === null ? (line.text ?? '') : words.map((word) => word.text).join(' '), box: toPdfSpace(bbox, toPdf), words }];
  });
}

/** What a bullet read from its shape reports as its confidence: the shape was measured and matched, not guessed at. */
const BULLET_CONFIDENCE = 90;

/** The left and the right edge of the rectangle that was read, in the raster's pixels. */
interface Across {
  readonly left: number;
  readonly right: number;
}

/**
 * The engine's answer with every line, word and letter as typed: without the direction marks it puts round a part that
 * runs the other way ({@link withoutDirectionMarks}), and without a word that was nothing else.
 */
function asTyped(tree: JsonTree): JsonTree {
  const typed = <T extends { readonly text?: string }>(each: T): T => (each.text === undefined ? each : { ...each, text: withoutDirectionMarks(each.text) });
  const said = (each: { readonly text?: string }): boolean => each.text !== '';
  const words = (line: JsonLine): JsonWord[] =>
    (line.words ?? []).map((word) => ({ ...typed(word), ...(word.symbols === undefined ? {} : { symbols: word.symbols.map(typed).filter(said) }) })).filter(said);
  return {
    blocks: (tree.blocks ?? []).map((block) => ({
      paragraphs: (block.paragraphs ?? []).map((paragraph) => ({ lines: (paragraph.lines ?? []).map((line) => ({ ...typed(line), words: words(line) })) })),
    })),
  };
}

/** A line as the bullet reader measures it, or `null` where the engine stated no row for it. */
function rowOf(line: JsonLine, across: Across): MarkerRow | null {
  const boxed = (line.words ?? []).filter((word) => word.bbox !== undefined);
  const rightToLeft = lineDirection(line.text ?? '') === 'rtl';
  // WHERE THE LINE BEGINS is its right end in Hebrew and Arabic, whatever order its words were answered in.
  const word = rightToLeft ? boxed.reduce<JsonWord | undefined>((best, each) => ((each.bbox?.x1 ?? 0) > (best?.bbox?.x1 ?? -1) ? each : best), undefined) : boxed[0];
  const first = word?.bbox;
  if (first === undefined || line.baseline === undefined) return null;
  const { rowHeight, ascenders = 0, descenders = 0 } = line.rowAttributes ?? {};
  if (rowHeight === undefined) return null;
  const { x0, y0, x1, y1 } = line.baseline;
  // THE BASELINE AT THE LINE'S START, which on a tilted page is not where it is at the line's end.
  const [start, end] = rightToLeft ? [first.x1, first.x0] : [first.x0, first.x1];
  const baseline = x1 > x0 ? y0 + ((y1 - y0) * (start - x0)) / (x1 - x0) : y0;
  const from = rightToLeft ? across.right : across.left;
  return { from, start, end, top: first.y0, foot: first.y1, baseline, xHeight: rowHeight - ascenders - descenders, rightToLeft, read: word?.text ?? '' };
}

/**
 * A word without the characters the engine answered for a bullet: the ones standing in the bullet's box. `undefined` where
 * that is all of it, and the rest of the word where the bullet was read as its first letters.
 */
function withoutBullet(word: JsonWord, bullet: ListMarker['box'], rightToLeft: boolean): JsonWord | undefined {
  const { bbox } = word;
  if (bbox === undefined || (rightToLeft ? bbox.x1 <= bullet.x0 : bbox.x0 >= bullet.x1)) return word;
  const kept = (word.symbols ?? []).filter((symbol) => {
    if (symbol.bbox === undefined) return false;
    const middle = (symbol.bbox.x0 + symbol.bbox.x1) / 2;
    return rightToLeft ? middle < bullet.x0 : middle > bullet.x1;
  });
  if (kept.length === 0) return undefined;
  if (rightToLeft) {
    const x1 = Math.min(bullet.x0 - 1, Math.max(...kept.map((symbol) => symbol.bbox?.x1 ?? bbox.x1)));
    return { ...word, text: kept.map((symbol) => symbol.text ?? '').join(''), bbox: { ...bbox, x1: Math.max(x1, bbox.x0 + 1) } };
  }
  const x0 = Math.max(bullet.x1 + 1, Math.min(...kept.map((symbol) => symbol.bbox?.x0 ?? bbox.x0)));
  return { ...word, text: kept.map((symbol) => symbol.text ?? '').join(''), bbox: { ...bbox, x0: Math.min(x0, bbox.x1 - 1) } };
}

/** The most cells one page's grids are read in, cell by cell: the scanned-table read's own bound. */
const MAX_RULED_CELLS = ENGINE_SCAN_TABLE_CELLS_MAX;

/**
 * Every cell of every ruled grid on the page, in the raster's pixels and inside its rulings — inset by the widest a
 * ruling is read as (`rasterRulings.ts`), so a cell's rectangle holds its words and no line of its border.
 */
function ruledCellsOf(grey: GreyRaster, dpi: number): RasterBox[] {
  const inset = Math.ceil(MAX_RULING_INCHES * dpi);
  const cells: RasterBox[] = [];
  for (const grid of gridsOf(rulingsOf(grey, dpi), dpi)) {
    for (let row = 0; row + 1 < grid.rows.length; row += 1) {
      for (let column = 0; column + 1 < grid.columns.length; column += 1) {
        const cell = {
          x0: (grid.columns[column] ?? 0) + inset,
          y0: (grid.rows[row] ?? 0) + inset,
          x1: (grid.columns[column + 1] ?? 0) - inset,
          y1: (grid.rows[row + 1] ?? 0) - inset,
        };
        if (cell.x1 > cell.x0 && cell.y1 > cell.y0 && cells.length < MAX_RULED_CELLS) cells.push(cell);
      }
    }
  }
  return cells;
}

/** Whether a word's box, in PDF space, has its centre in a cell given in the raster's pixels. */
function centreIn(box: readonly [number, number, number, number], cell: RasterBox, toPdf: MupdfMatrix): boolean {
  const [x0, y0, x1, y1] = toPdfSpace(cell, toPdf);
  const cx = (box[0] + box[2]) / 2;
  const cy = (box[1] + box[3]) / 2;
  return cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1;
}

/**
 * Which page to recognise, and in which language.
 *
 * **The model directory is deliberately not here.** This is what a *caller in
 * `main`* asks for — it is `PreReadKinds['ocr']`'s `needs`, crossing as a command's
 * pre-read request — and where the models live is main's answer, not the asker's.
 * A request carrying a directory would be a path chosen by whoever composed it,
 * which is ADR-0014's constraint 1 in the one direction it cares about.
 */
export interface OcrRequest {
  /** Zero-based, like every page index that crosses a boundary here. */
  readonly page: number;
  /** The models to read with, together — one, or a few for a page that mixes them. */
  readonly languages: readonly OcrLanguage[];
  /**
   * A rectangle to read instead of the whole page, in **PDF user space**.
   *
   * D6 row 6's *OCR region*. The whole page is still rasterised — Tesseract's
   * `SetRectangle` narrows the recognition rather than the image, and a pixmap of
   * the region alone would lose the surrounding context its layout analysis uses.
   *
   * Absent means the page. It is stated as optional rather than as a rectangle
   * covering the page, because *the whole page* and *a rectangle that happens to
   * be the page's box* are different requests and only one of them needs the
   * conversion below.
   */
  readonly region?: readonly [number, number, number, number];
}

/**
 * What a caller in main asks for, **for any engine** (ADR-0052 Decision 1).
 *
 * A union discriminated by the engine rather than one object with optional
 * extras, because the engines do not take the same request: Tesseract takes a
 * language and an optional region, and a network engine a required region and no
 * language. So *a network recognition of a whole page* is not a value this type
 * can hold, which is B5 rather than a check.
 */
export type RecognitionRequest =
  | ({ readonly engine: 'tesseract' } & OcrRequest)
  | {
      /**
       * The NETWORK engines, by the one declared set (ADR-0057). Their arm carries
       * no language — each service detects it — and a REGION: what it is given is
       * uploaded, so *the whole page* is a request only by naming it (the arm below,
       * ADR-0202). They read handwriting too, since the local engine was removed
       * (ADR-0085).
       */
      readonly engine: NetworkOcrEngine;
      readonly page: number;
      readonly region: readonly [number, number, number, number];
    }
  | {
      /**
       * A network engine reading the page itself, which the person chose to send for an export (ADR-0202). `wholePage` is
       * REQUIRED and `region` absent, so the page is never what a missing region defaults to: the two arms cannot be mixed.
       */
      readonly engine: NetworkOcrEngine;
      readonly page: number;
      readonly wholePage: true;
    };

/**
 * Recognises one page of a session this process holds.
 *
 * **The raster never leaves this function.** §9.17's gate is that no bitmap
 * crosses a process boundary, and this one is produced and consumed inside the
 * host that holds the parse. What crosses is text and boxes, bounded by the
 * channel that carries them.
 *
 * @param session the MuPDF session holding the document
 * @param request which page, in which language, with the models where
 * @throws `RangeError` for a page this document does not have, and `Error` for a
 *   model that cannot be read or a core that will not instantiate
 */
export async function recognisePage(
  session: MupdfSession,
  request: OcrRequest & { readonly modelDirectory: string },
): Promise<RecognisedPage> {
  const loaded = await loadedCore();
  // EVERY MODEL NAMED, each made available before the core is initialised with them all.
  for (const language of request.languages) ensureModel(loaded, request.modelDirectory, language);

  const raster = await withDocument(session, (document) => {
    const total = document.countPages();
    pageInDocument(request.page, total);
    const page = document.loadPage(request.page);
    // STILL THE REFUSAL, THOUGH NO LONGER THE CONVERSION. `displayedBox` answers
    // `null` for a page that displays nothing, where MuPDF's own fallback is US
    // Letter — a rasteriser's right answer and a writer's wrong one, because the
    // transform would then describe a frame the document does not have and the
    // recognised text would be placed in it. The matrix below comes from MuPDF;
    // whether there is a page to transform at all is this build's question
    // (`pageBoxes.ts`).
    if (displayedBox(page.getObject()) === null) {
      throw new RangeError(
        `page ${String(request.page)} displays no region, so there is nothing to recognise — it ` +
          'has no /MediaBox of four numbers, or its /CropBox and /MediaBox do not overlap',
      );
    }
    // AT `OCR_DPI`, OR LESS FOR A PAGE SO LARGE THAT IT WOULD PASS THE HOST'S PIXEL BOUND (CR-NAT-06): such a page is
    // recognised at a lower resolution rather than refused, and the matrices below carry whichever scale it was.
    const [x0, y0, x1, y1] = page.getBounds();
    const scale = scaleWithinPixelBound(x1 - x0, y1 - y0, OCR_DPI / 72);
    // USER SPACE TO THE RASTER, IN ONE MATRIX. `getTransform()` is what MuPDF
    // applies to the content itself — the flip, the crop origin and the page's
    // `/Rotate` — so composing the scale onto it is the same transform the
    // rasteriser uses rather than a reconstruction of it (FFFFFF-1).
    const toRaster = Matrix.concat(page.getTransform(), Matrix.scale(scale, scale));
    const pixmap = page.toPixmap(
      Matrix.scale(scale, scale),
      // COLOUR, not grey. Tesseract binarises with its own Otsu, and a grey
      // pixmap would be this build pre-empting that — one more answer to a
      // question the engine already owns.
      ColorSpace.DeviceRGB,
      false,
      true,
    );
    try {
      // THE PAGE'S RULED CELLS, in this raster's own pixels: the grey raster is made at the same scale, so a grid read from
      // it is a rectangle Tesseract can be handed as it stands. Only for a whole-page read; a region is the caller's.
      const grey = greyRasterOfPage(page, scale);
      const cells = request.region === undefined ? ruledCellsOf(grey, scale * 72) : [];
      return {
        grey,
        png: new Uint8Array(pixmap.asPNG()),
        cells,
        toRaster,
        toPdf: Matrix.invert(toRaster),
        // THE RASTER'S OWN SIZE, carried out of here rather than computed from the
        // frame and the scale: a region is clamped to the image Tesseract was given,
        // and a second arithmetic for that size is one that can round differently.
        width: pixmap.getWidth(),
        height: pixmap.getHeight(),
      };
    } finally {
      pixmap.destroy();
    }
  });

  const api = new loaded.TessBaseAPI();
  try {
    // TESSERACT'S OWN SPELLING for several models at once: their names joined by `+`, read together.
    const models = request.languages.join('+');
    const status = api.Init(CORE_DATA_DIRECTORY, models, LSTM_ONLY);
    if (status !== 0) {
      throw new Error(`Tesseract refused to initialise for ${models} with status ${String(status)}`);
    }
    loaded.FS.writeFile(CORE_IMAGE_PATH, raster.png);
    const set = api.SetImageFile(1, 0);
    if (set !== 0) {
      throw new Error(`Tesseract would not read the rasterised page (status ${String(set)})`);
    }
    // THE REGION NARROWS THE RECOGNITION, not the image (see `OcrRequest.region`).
    // Set after the image and before `Recognize`, which is the only order
    // Tesseract accepts: the rectangle is measured against the image it is holding.
    let across: Across = { left: 0, right: raster.width };
    if (request.region !== undefined) {
      const rect = toRasterRect(request.region, raster.toRaster, raster);
      if (rect.width === 0 || rect.height === 0) {
        throw new RangeError(
          `the region [${request.region.join(', ')}] has no area on page ` +
            `${String(request.page)} once converted to the raster, so there is nothing to read. ` +
            'A region is in PDF user space and is clamped to the page this build rasterised.',
        );
      }
      api.SetRectangle(rect.left, rect.top, rect.width, rect.height);
      across = { left: rect.left, right: rect.left + rect.width };
    }
    api.Recognize(null);
    const lines = linesOf(JSON.parse(api.GetJSONText()) as JsonTree, raster.toPdf, raster.grey, across);
    let confidence = api.MeanTextConf();

    // EACH RULED CELL THE PAGE READ LEFT EMPTY, READ AS ITS OWN RECTANGLE. Tesseract's layout analysis takes a fully
    // ruled grid for something other than text and answers nothing inside it — measured 2026-10-13 on
    // `scanTableFixture.ts`' page, vector and scanned alike: the whole page and the whole table as a region read no line,
    // and the first cell alone reads "Region" at confidence 96. So the grid is found the way the table export finds it
    // (`rasterRulings.ts`) and each cell the page read put no word in is recognised on the same image, once.
    const empty = raster.cells.filter((cell) => !lines.some((line) => line.words.some((word) => centreIn(word.box, cell, raster.toPdf))));
    if (empty.length > 0) {
      for (const cell of empty) {
        api.SetRectangle(cell.x0, cell.y0, cell.x1 - cell.x0, cell.y1 - cell.y0);
        api.Recognize(null);
        lines.push(...linesOf(JSON.parse(api.GetJSONText()) as JsonTree, raster.toPdf, raster.grey, { left: cell.x0, right: cell.x1 }));
      }
      // THE MEAN OVER EVERY WORD READ, since the engine's own mean is the last rectangle's alone.
      const words = lines.flatMap((line) => line.words);
      confidence = words.length === 0 ? 0 : Math.round(words.reduce((sum, word) => sum + word.confidence, 0) / words.length);
    }
    return { lines, confidence, languages: request.languages };
  } finally {
    // ENDED IN A FINALLY, because `End` releases the native image and the
    // adapted page. A throw between `SetImageFile` and here would otherwise
    // leave both held for the life of the process, and the host is long-lived.
    api.End();
    try {
      loaded.FS.unlink(CORE_IMAGE_PATH);
    } catch {
      // The image was never written, which is the only way this throws. The
      // recognition failure above is the finding; a cleanup that had nothing to
      // clean is not.
    }
  }
}
