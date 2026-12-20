import {
  PDFArray,
  PDFDict,
  type PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  type PDFObject,
  PDFOperator,
  PDFOperatorNames,
  type PDFPage,
  PDFRawStream,
  type PDFRef,
  PDFStream,
  PDFString,
  TextRenderingMode,
  decodePDFRawStream,
  beginText,
  endText,
  popGraphicsState,
  pushGraphicsState,
  setCharacterSqueeze,
  setFontAndSize,
  setTextMatrix,
  setTextRenderingMode,
  showText,
} from '@cantoo/pdf-lib';

import type { CommandOfKind } from '@monstera/contract';
import { LIST_ENTRY, snapRotation } from '@monstera/shared';

import { hasRightToLeftLetter } from './bidiOrder.js';
import type { CaptureResult } from './commandLog.js';
import { GLYPHLESS_FONT_NAME, GLYPHLESS_TYPED_FONT_NAME, isOwnLayerFont } from './glyphlessFontName.js';
import type { Apply, Invert } from './engineSeam.js';
import type { RecognisedLine } from './ocrRecognise.js';
import { type PlacedLine, TypedLineFont, placedCharacters, typedLineOperators } from './ocrTypedLine.js';
import { appendRevision, openForWriting } from './pdfLibSession.js';
import { LATIN_ASCENT_EM, LATIN_DESCENT_EM, fallsBelow, typeSizeOfWords } from './recognisedSize.js';
import { statementsHeldTo, statementsOf } from './statedText.js';
import { showOperators } from './textOperators.js';

/**
 * The invisible text layer a recognition writes — and the font that carries it.
 *
 * `@cantoo/pdf-lib` is the writer of record for content composition (§3), so
 * this is the module that turns `ocrRecognise.ts`' answer into content. Nothing
 * here reads a document: the boxes arrive already in PDF user space, converted
 * once by the module that rasterised the page and holds both frames.
 *
 * ## THE FONT IS GRAFTED, AND THE ALTERNATIVE WAS MEASURED FIRST
 *
 * A text layer is drawn in **render mode 3**, so no glyph is ever painted and
 * every glyph outline in an embedded font file would be dead weight. What the
 * layer needs is the *other* half of a font — the map from the codes in the
 * content stream to Unicode — and that is a `/ToUnicode` CMap, not a typeface.
 *
 * Measured 2026-09-11, `scripts/research/textLayerFont.mjs`: drawn through
 * `StandardFonts.Helvetica` and read back through MuPDF, Cyrillic, Arabic,
 * Hebrew, Han, Devanagari **and the Latin ligature `U+FB01`** each come back as
 * `U+003F`. Nothing throws — 0 of 8 samples refused, 6 of 8 mangled — so the
 * naive layer claims to carry the page's words and carries question marks.
 *
 * `TessPDFRenderer` solves the same problem inside the package this build
 * already ships, with a **glyphless CID font**: a `CIDFontType2` with no
 * `/FontFile2`, `Identity-H` encoding, and an identity `/ToUnicode`. So the
 * decision was *graft that shape* or *adopt a Unicode font file*, and only the
 * second costs megabytes, a provisioning entry with a pinned digest and a
 * NOTICE entry (`BUILD-PROMPT.md`:803-806) — and, when this was chosen, an
 * installer-budget line against a < 150 MB target that ADR-0136 has since
 * withdrawn. Graft was measured before it was chosen
 * (`scripts/research/glyphlessFont.mjs`) and **nothing new ships**.
 *
 * ## What the graft is worth, read back through the reader this build ships
 *
 * Eight samples, written by this module and read through MuPDF 1.28.0:
 * five **verbatim**, including the three scripts a standard font turns into
 * question marks; and `U+FB01` comes back decomposed to `f` `i`, which is MuPDF
 * normalising a ligature rather than substituting it.
 *
 * **THE OTHER TWO, HEBREW AND ARABIC, CAME BACK REVERSED, and this header called it *not a loss* until 2026-12-20.** It
 * was the loss of every such word: each was written in the order typed, left to right across its box, where a page's
 * content is read in the order it is DRAWN and every reader turns a right-to-left run round. The word a person searched
 * for was not found, and its mirror image was. A line with one of their letters in it is now written by
 * `ocrTypedLine.ts`, in a font of its own, and every other line is the bytes it was.
 *
 * **The geometry round-trips exactly.** A word placed in the box
 * `[100, 500, 220, 522]` reads back at `{x: 100, y: 270, w: 120, h: 22}` — the
 * same box in MuPDF's y-down frame, to the point. That is what makes search and
 * selection over a recognised page land on the words rather than near them.
 *
 * ## A COMBINING MARK ADVANCES NOTHING, and the document has to say so
 *
 * Found by the Devanagari case, 2026-09-11. `मोन्स` came back whole and **as two
 * lines**, split between its fourth and fifth codepoints — which reads as lost
 * text in a line comparison and is not.
 *
 * The mechanism: a glyphless font has no glyph program, so a reader substitutes
 * one to measure with, and a substitute gives a combining mark **zero advance**.
 * With every code advancing the same amount in the content stream, MuPDF's idea
 * of where the fourth code ends was 51 points short of where the fifth actually
 * started, and its structured text splits a line on a gap that size. Every
 * script whose clusters carry marks is affected — Devanagari, Thai, vocalised
 * Arabic, Hebrew with niqqud, decomposed Latin — which is most of the set this
 * row exists for.
 *
 * The fix is for the font to **declare its own widths** rather than leave them
 * to whatever font the reader substituted: a `/W` array giving every Unicode
 * mark a width of zero, and a layout that advances only the codes that are not
 * marks. Measured in the same run: one line, `x: 72, w: 128` against a placed
 * box of `[72, …, 200, …]` — the box, exactly.
 *
 * **The ranges are derived from the platform, never typed out** (B3a). *Is this
 * character a combining mark* is Unicode's question and `\p{M}` is the answer
 * the runtime already holds; a hand-kept table would be a second opinion that
 * agreed for the scripts somebody tested.
 *
 * ## Per WORD, not per line, and MuPDF puts the line back together
 *
 * Each word is placed at its own box, which is where its geometry is. Measured
 * in the same run: two words at separate boxes come back as one line reading
 * `"Monstera deliciosa"` — MuPDF synthesises the space from the gap — with the
 * line's bbox spanning both words. So writing words costs nothing in line
 * fidelity and buys per-word geometry, which is what
 * [ADR-0042](../../../docs/DECISIONS/0042-a-gesture-may-span-several-presses-and-the-tool-says-when-it-is-complete.md)'s
 * region work and `searchHighlight.ts` need.
 */

/**
 * The font's name, in the document and in its resource key.
 *
 * **Ours rather than Tesseract's `GlyphLessFont`.** The shape is grafted; the
 * object is written here, and a name claiming to be another tool's font would
 * make provenance unreadable the day one of them changes.
 */
export { GLYPHLESS_FONT_NAME };

/**
 * Every code's advance, in thousandths of the font size.
 *
 * `/DW 1000` means one code advances exactly the font size, so a run's natural
 * width is `codes × size` and the horizontal squeeze that fits it to a measured
 * box is arithmetic rather than a font metric. A real font's widths would make
 * that fit depend on which glyphs the word contains — which is a text layer
 * whose boxes drift from the image underneath it, word by word.
 */
const GLYPH_ADVANCE = 1000;

/** How far the glyphless font's box reaches below the baseline, in ems: a Latin face's descent (`recognisedSize.ts`). */
const GLYPHLESS_DESCENT = LATIN_DESCENT_EM;

/**
 * An identity `/ToUnicode` CMap over the whole BMP.
 *
 * `<0000> <FFFF> <0000>` as a single `bfrange` says *code n means `U+n`*, which
 * is what lets the codes in the content stream be the characters themselves and
 * removes the per-document mapping table a non-identity encoding would need.
 *
 * **This stream is what makes the layer readable, measured rather than
 * assumed.** With it removed and everything else held fixed (2026-09-11, same
 * run): Latin comes back as `6a e7 e5 eb ed c9 ea 7e` — a substituted font's
 * glyph indices read as characters — and Cyrillic, Arabic and Han each come back
 * as `U+FFFD`. So the failure without it is *wrong characters*, not *no
 * characters*, which is the quieter direction and the reason the control asserts
 * a difference rather than an absence.
 */
const TO_UNICODE_CMAP = [
  '/CIDInit /ProcSet findresource begin',
  '12 dict begin',
  'begincmap',
  '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
  '/CMapName /Adobe-Identity-UCS def',
  '/CMapType 2 def',
  '1 begincodespacerange',
  '<0000> <FFFF>',
  'endcodespacerange',
  '1 beginbfrange',
  '<0000> <FFFF> <0000>',
  'endbfrange',
  'endcmap',
  'CMapName currentdict /CMap defineresource pop',
  'end',
  'end',
].join('\n');

/** Whether a character advances the text position at all. */
const MARK = /\p{M}/u;

/**
 * The `/W` entries that give every Unicode mark a width of zero.
 *
 * `c_first c_last w` triples over the BMP, collapsed from `\p{M}` — **190 ranges,
 * 570 numbers, about 2.4 KB of content before the save compresses it** (measured
 * 2026-09-11). Computed once, on the first recognised document in the process:
 * 65,536 property tests is immaterial beside the 3.8–4.4 s the recognition that
 * produced the text took.
 *
 * Above the BMP is deliberately absent rather than silently included: a code
 * there is written as a surrogate pair, and neither half is a mark, so an astral
 * mark advances twice — the stated limit {@link codesOf} carries, on a class
 * Tesseract's fourteen provisioned models do not answer.
 */
let markWidths: readonly number[] | null = null;

function zeroWidthMarks(): readonly number[] {
  if (markWidths !== null) return markWidths;
  const entries: number[] = [];
  let start = -1;
  for (let code = 0; code <= 0xffff; code += 1) {
    const mark = MARK.test(String.fromCharCode(code));
    if (mark && start === -1) start = code;
    if (!mark && start !== -1) {
      entries.push(start, code - 1, 0);
      start = -1;
    }
  }
  if (start !== -1) entries.push(start, 0xffff, 0);
  markWidths = entries;
  return entries;
}

/**
 * Registers the glyphless font in a document and answers the reference.
 *
 * **Once per document, by the caller.** Calling this twice registers two
 * identical fonts, which is a document that grew for nothing — so the command
 * holds the reference and hands it to every page it writes.
 *
 * The `/FontDescriptor` carries the members the format requires of a
 * `CIDFontType2` and no more. `/Flags 5` is symbolic plus fixed-pitch, which is
 * the truthful description of a font whose every code advances the same amount
 * and whose characters are not Latin text in any particular encoding.
 */
export function glyphlessFont(document: PDFDocument): PDFRef {
  const context = document.context;
  const descriptor = context.register(
    context.obj({
      Type: 'FontDescriptor',
      FontName: GLYPHLESS_FONT_NAME,
      Flags: 5,
      // ONE EM TALL, A DESCENT BELOW THE BASELINE: each word stands on its baseline (`writeRecognisedText`), so a reader's
      // box of it reaches from a descender's depth to above its capitals, as the recogniser's box of the word did.
      FontBBox: [0, -GLYPHLESS_DESCENT * GLYPH_ADVANCE, GLYPH_ADVANCE, (1 - GLYPHLESS_DESCENT) * GLYPH_ADVANCE],
      ItalicAngle: 0,
      Ascent: (1 - GLYPHLESS_DESCENT) * GLYPH_ADVANCE,
      Descent: -GLYPHLESS_DESCENT * GLYPH_ADVANCE,
      CapHeight: LATIN_ASCENT_EM * GLYPH_ADVANCE,
      StemV: 80,
    }),
  );
  const descendant = context.register(
    context.obj({
      Type: 'Font',
      Subtype: 'CIDFontType2',
      BaseFont: GLYPHLESS_FONT_NAME,
      // LITERAL STRINGS, not hex. Written as hex strings, MuPDF 1.28.0 reports
      // `unknown cid collection` on every page — it reads the registry and
      // ordering to decide what the CIDs mean, and a hex-encoded `Adobe` is not
      // the name it matches. Measured by making exactly that substitution.
      CIDSystemInfo: {
        Registry: PDFString.of('Adobe'),
        Ordering: PDFString.of('Identity'),
        Supplement: 0,
      },
      FontDescriptor: descriptor,
      DW: GLYPH_ADVANCE,
      // THE WIDTHS THE DOCUMENT DECLARES, so where a character ends is this
      // font's answer and not a substituted font's. See `zeroWidthMarks`.
      W: zeroWidthMarks(),
      CIDToGIDMap: 'Identity',
    }),
  );
  return context.register(
    context.obj({
      Type: 'Font',
      Subtype: 'Type0',
      BaseFont: GLYPHLESS_FONT_NAME,
      Encoding: 'Identity-H',
      DescendantFonts: [descendant],
      ToUnicode: context.register(context.flateStream(TO_UNICODE_CMAP)),
    }),
  );
}

/**
 * The codes for one run: the string's own UTF-16 units, big-endian.
 *
 * `Identity-H` makes a code two bytes and {@link TO_UNICODE_CMAP} maps each to
 * itself, so the content stream carries the text verbatim and there is no
 * encoding table to get wrong.
 *
 * **A character outside the BMP is written as its surrogate pair**, which is
 * what UTF-16 units are. The codes are then two, each mapping to a surrogate,
 * and whether a reader recombines them is the reader's. Tesseract's models for
 * the fourteen provisioned languages answer BMP characters, so this is a stated
 * limit rather than a measured loss.
 */
function codesOf(text: string): string {
  let hex = '';
  for (let index = 0; index < text.length; index += 1) {
    hex += text.charCodeAt(index).toString(16).padStart(4, '0');
  }
  return hex;
}

/**
 * How many of a run's codes move the text position.
 *
 * The squeeze that fits a run to its box is computed from this rather than from
 * the string's length, because {@link zeroWidthMarks} declares a mark's width as
 * zero — so a run counted by codes would be laid out wider than the font says it
 * is, which is the gap MuPDF splits a line on.
 */
function advancingCodes(text: string): number {
  let advancing = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (!MARK.test(text.charAt(index))) advancing += 1;
  }
  return advancing;
}

/** The code of the space a word break is written as, in the glyphless font's two-byte encoding. */
const SPACE_CODE = '0020';

/** One run of text and the box it must occupy, in PDF user space. */
interface PlacedRun {
  readonly text: string;
  readonly box: readonly [number, number, number, number];
  /**
   * Another word of the same line follows this one, so a SPACE is written after it.
   *
   * Words are separate runs, and a reader puts a space between two only where the gap between them is wide enough. Two words
   * a ruled line apart in handwriting (a table's *Names* and *Hours*, the owner's page of 2026-10-08) sit a few points
   * apart, so the reader extracted one word, *NamesHours*, and the Word table's header cell held it. The space makes the
   * boundary the recogniser's, not the reader's guess.
   */
  readonly spaceAfter?: boolean;
  /** A line with right-to-left letters in it, written whole by `ocrTypedLine.ts` in this run's place. */
  readonly typed?: RecognisedLine;
  /** The line the word came from, so the space is written only between two words that are WRITTEN on one line. */
  readonly line?: RecognisedLine;
}

/**
 * The runs a recognition answers, one per word — or per line where a line
 * carries no words.
 *
 * A line without words is rare and real: Tesseract answers a line box and an
 * empty word list for a run it segmented but could not split. Dropping those
 * would lose text from the layer silently, which is the defect this whole module
 * exists to avoid, so the line's own box carries its text instead.
 */
function runsOf(lines: readonly RecognisedLine[]): readonly PlacedRun[] {
  const runs: PlacedRun[] = [];
  for (const line of lines) {
    if (hasRightToLeftLetter(line.text) || line.words.some((word) => hasRightToLeftLetter(word.text))) {
      const words = line.words.filter((word) => drawable(word.text, word.box));
      if (words.length > 0 || line.words.length === 0) runs.push({ text: line.text, box: line.box, typed: { ...line, words } });
      continue;
    }
    if (line.words.length === 0) {
      runs.push({ text: line.text, box: line.box });
      continue;
    }
    for (const word of line.words) runs.push({ text: word.text, box: word.box, line });
  }
  return runs;
}

/**
 * How a run sits on a page with a `/Rotate`, as one entry per legal value.
 *
 * ## Why a table and not a general matrix
 *
 * A recognition's boxes are in **PDF user space** and the words it read are
 * upright in **display** space, which are the same thing only on an unrotated
 * page. Writing a horizontal run on a page rotated 90° puts invisible text
 * across the visible text: the reader's selection, and the search highlight
 * `searchHighlight.ts` computes from the text layer, would both be a rectangle at
 * right angles to the words.
 *
 * So the run is rotated by the page's own `/Rotate`, which PDF 32000-1 §7.7.3.3
 * constrains to a multiple of 90 — four values, four entries, each derived once:
 *
 * | `/Rotate` | the run starts at | advances along | `a b c d` |
 * |---|---|---|---|
 * | 0 | `(x0, y0)` | user +x | `1 0 0 1` |
 * | 90 | `(x1, y0)` | user +y | `0 1 -1 0` |
 * | 180 | `(x1, y1)` | user −x | `-1 0 0 -1` |
 * | 270 | `(x0, y1)` | user −y | `0 -1 1 0` |
 *
 * Each origin is the box corner that MuPDF's page transform takes to the
 * **display** box's bottom-left, and each matrix is that rotation. A general
 * matrix was the alternative and is worse here: the page transform lives in
 * `ocrRecognise.ts` beside the engine that owns it, this module runs in main with
 * pdf-lib and no MuPDF, and four rows that a round trip asserts one by one are
 * checkable in a way a reconstructed matrix is not.
 *
 * **`/Rotate` is also why the size and the squeeze swap.** They are the run's
 * display height and width, and on a quarter-turned page those are the user
 * box's width and height.
 */
const ROTATED_RUN = {
  0: { corner: [0, 1] as const, matrix: [1, 0, 0, 1] as const, turned: false },
  90: { corner: [2, 1] as const, matrix: [0, 1, -1, 0] as const, turned: true },
  180: { corner: [2, 3] as const, matrix: [-1, 0, 0, -1] as const, turned: false },
  270: { corner: [0, 3] as const, matrix: [0, -1, 1, 0] as const, turned: true },
};

/** A page's `/Rotate` as one of the four the table above has an entry for. */
function quarterTurn(page: PDFPage): keyof typeof ROTATED_RUN {
  // THE RESOLVER'S ANSWER, not a second rounding (B3a, CR-COR-04): `/Rotate` may be negative or beyond 360, and a value
  // that is not a multiple of 90 is a page the engine snaps one way and `Math.round` snaps another (`/Rotate 45` is 90 to
  // the engine). The layer must sit on the page as the engine draws it, so it takes the engine's snap.
  const turn = snapRotation(page.getRotation().angle);
  return turn === 90 || turn === 180 || turn === 270 ? turn : 0;
}

/** Whether a run has a box with area and a character that advances. */
const drawable = (text: string, box: PlacedRun['box']): boolean => advancingCodes(text) > 0 && box[2] > box[0] && box[3] > box[1];

/** The runs of a recognition that have a box with area and a character that advances: the ones that are drawn. */
function writableRuns(lines: readonly RecognisedLine[]): ReturnType<typeof runsOf> {
  const written = runsOf(lines).filter((run) => drawable(run.text, run.box));
  // A SPACE AFTER A WORD ONLY WHERE THE NEXT WRITTEN RUN IS OF THE SAME LINE: a word whose neighbour was skipped for having
  // no area is the line's last, and a trailing space would be a character the recogniser never read.
  return written.map((run, at) => (run.line !== undefined && written[at + 1]?.line === run.line ? { ...run, spaceAfter: true } : run));
}

/** The bytes of one content stream, or `undefined` for anything this module cannot decode (which is then left alone). */
function streamText(stream: PDFObject | undefined): string | undefined {
  try {
    if (stream instanceof PDFRawStream) return Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1');
    if (stream instanceof PDFStream) return Buffer.from(stream.getContents()).toString('latin1');
  } catch {
    // An undecodable stream is the document's own, and the document's own is kept.
  }
  return undefined;
}

/** A layer this module wrote: it opens `q BT 3 Tr` — text painted with neither fill nor stroke. */
const OCR_LAYER_HEAD = /^\s*q\s+BT\s+3\s+Tr\s/u;

/** The fonts a content stream selects, by resource key. */
function fontKeysOf(text: string): string[] {
  return [...text.matchAll(/\/(\S+)\s+[-+.\d]+\s+Tf\b/gu)].map((match) => match[1] ?? '');
}

/**
 * Takes off a page the invisible text THIS MODULE wrote on an earlier reading, and answers how many layers went.
 *
 * ## What counts as Monstera's own
 *
 * A content stream that opens `q BT 3 Tr` AND whose every font is a resource whose `/BaseFont` is
 * Monstera's recognition font ({@link isOwnLayerFont}). Both, because either alone is another tool's: `3 Tr` is how any OCR engine hides text,
 * and a stream selecting no font of ours is the document's. Text a scanner, an earlier OCR product or the author put
 * on the page therefore stays, which is "preserve, never drop" read against a re-reading.
 *
 * The streams are unlinked from `/Contents`, and a font key only those streams used is dropped from `/Resources` so a
 * page read ten times does not carry ten fonts. The stream objects themselves stay in the file's earlier revisions, as
 * every incremental save leaves them.
 *
 * ## And inside a stream that holds more (ADR-0301 Decision 5)
 *
 * A redaction rewrites a page's content as ONE stream, the scan's picture and the layer's words together, so no stream of
 * it is the layer alone and a second reading left the first one's words beside its own. There the words are taken by what
 * they are: an operator showing text in a font of ours with neither fill nor stroke. The operator alone is cut, what a
 * line stated goes with its words, and every other byte of the stream stays.
 */
export function removeOcrLayers(page: PDFPage): number {
  const own = page.node.Contents();
  // A PAGE OF ONE STREAM, as a redaction leaves it, is an array of one for what follows.
  if (own instanceof PDFStream) {
    const reference = page.node.get(PDFName.of('Contents'));
    if (reference === undefined) return 0;
    const only = PDFArray.withContext(page.doc.context);
    only.push(reference);
    page.node.set(PDFName.of('Contents'), only);
  }
  const contents = page.node.Contents();
  if (!(contents instanceof PDFArray)) return 0;
  const fonts = page.node.Resources()?.lookupMaybe(PDFName.of('Font'), PDFDict);
  const isOurs = (key: string): boolean =>
    isOwnLayerFont(fonts?.lookupMaybe(PDFName.of(key), PDFDict)?.lookupMaybe(PDFName.of('BaseFont'), PDFName)?.decodeText() ?? '');

  const kept: string[] = [];
  const usedByRemoved = new Set<string>();
  let removed = 0;
  for (let index = contents.size() - 1; index >= 0; index -= 1) {
    const text = streamText(contents.lookup(index));
    const keys = text === undefined ? [] : fontKeysOf(text);
    if (text !== undefined && OCR_LAYER_HEAD.test(text) && keys.length > 0 && keys.every(isOurs)) {
      contents.remove(index);
      for (const key of keys) usedByRemoved.add(key);
      removed += 1;
    } else if (text !== undefined) {
      const cut = keys.some(isOurs) ? withoutOwnWords(text, isOurs) : undefined;
      if (cut !== undefined) {
        contents.set(index, page.doc.context.register(page.doc.context.flateStream(cut)));
        for (const key of keys.filter(isOurs)) usedByRemoved.add(key);
        removed += 1;
      }
      // THE KEYS STILL SHOWN IN, so a font only the cut words were set in goes with them.
      kept.push(cut === undefined ? text : shownFonts(cut).map((key) => `/${key} 1 Tf`).join(' '));
    }
  }
  if (removed === 0) return 0;
  for (const key of usedByRemoved) {
    if (!kept.some((text) => fontKeysOf(text).includes(key))) fonts?.delete(PDFName.of(key));
  }
  return removed;
}

/** A content stream's bytes as {@link streamText} holds them, and back. */
const latin1 = (text: string): Uint8Array => Uint8Array.from(Buffer.from(text, 'latin1'));

/** The font key and the rendering mode a text-showing operator is shown with, by the settings in effect at it. */
function shownWith(content: string, settings: readonly { readonly start: number; readonly end: number }[]): { readonly font: string | undefined; readonly mode: string } {
  let font: string | undefined;
  let mode = '0';
  for (const { start, end } of settings) {
    const said = content.slice(start, end);
    font = /\/(\S+)\s+[-+.\d]+\s+Tf$/u.exec(said)?.[1] ?? font;
    mode = /(\d)\s+Tr$/u.exec(said)?.[1] ?? mode;
  }
  return { font, mode };
}

/** The font keys `content` still shows text in. */
const shownFonts = (content: string): string[] =>
  showOperators(latin1(content)).flatMap(({ codes, settings }) => (codes.length === 0 ? [] : [shownWith(content, settings).font ?? '']));

/**
 * `content` without the words shown invisibly in a font of ours, and without what they were stated to be; `undefined`
 * where it holds none, or where it cannot be read, which is left as it is.
 */
function withoutOwnWords(content: string, isOurs: (key: string) => boolean): string | undefined {
  const bytes = latin1(content);
  let operators;
  try {
    operators = showOperators(bytes);
  } catch {
    return undefined;
  }
  let out = '';
  let at = 0;
  for (const { start, end, settings } of operators) {
    const { font, mode } = shownWith(content, settings);
    if (font === undefined || mode !== '3' || !isOurs(font)) continue;
    out += content.slice(at, start);
    at = end;
  }
  if (at === 0) return undefined;
  const cut = out + content.slice(at);
  return Buffer.from(statementsHeldTo(latin1(cut), statementsOf([bytes])) ?? latin1(cut)).toString('latin1');
}

/**
 * Draws a recognition onto one page as invisible, selectable text.
 *
 * ## Nothing is painted, by the text rendering mode rather than by a colour
 *
 * `3 Tr` is *neither fill nor stroke*. A white fill would be invisible on a
 * white page and a grey smear on a scan, and it would print.
 *
 * ## Each run is fitted to its own box across, and set at its LINE'S size
 *
 * The horizontal squeeze is the box's width over the run's natural width, so the
 * run starts at the box's left edge and ends at its right one. `/DW 1000` is what
 * makes that arithmetic true for every script (see {@link GLYPH_ADVANCE}).
 *
 * The font size is the line's TYPE size, one for every word of a line the
 * recogniser read, by the one reading of it (`typeSizeOfWords`), and each word
 * stands on its baseline: its box's foot, raised by a descent where it has a
 * descender. Until 2026-11-19 the size was each word's own box height, which is
 * the word's letters and not its type: one line of 10.5-point text was written at
 * 4.7 to 10.1 points, and the editor, the block grouping and the writer all read
 * a dozen sizes on one line (`recognisedSize.ts`). A line no word of which that
 * reading can measure (another script) keeps each word's box height, as before,
 * standing on its foot by the font's own descent so the box is still the word's.
 *
 * A run whose box has no area, or which advances nothing — empty text, or text
 * that is only combining marks — is **skipped rather than clamped**: the squeeze
 * is a division by the advancing code count, and a run placed at a degenerate box
 * is text the reader can never select. Both are counted out of the return value,
 * so a caller that wrote nothing can tell.
 *
 * @returns how many runs were drawn.
 */
export function writeRecognisedText(
  page: PDFPage,
  font: PDFRef,
  lines: readonly RecognisedLine[],
): number {
  const runs = writableRuns(lines);
  if (runs.length === 0) return 0;

  // THE RESOURCE KEY IS THE PAGE'S TO CHOOSE. `newFontDictionary` asks the
  // page's own resource dictionary for an unused key, so a document whose pages
  // already carry fonts cannot have one shadowed by this one — and it
  // normalises the page's existing content streams into an array wrapped in
  // `q`/`Q` on the way, which is what keeps an unbalanced prior stream from
  // transforming what this appends.
  const name = runs.some((run) => run.typed === undefined) ? page.node.newFontDictionary(GLYPHLESS_FONT_NAME, font) : undefined;
  // THE FONT OF ITS RIGHT-TO-LEFT LINES, only where there is one: a page with none is the bytes it always was.
  const typedLines = new Map(runs.flatMap((run) => (run.typed === undefined ? [] : [[run, typedLine(page, run.typed)] as const])));
  const typedFont = typedLines.size === 0 ? undefined : new TypedLineFont(page.doc, [...typedLines.values()].map(({ line }) => line));
  const typedName = typedFont === undefined ? undefined : page.node.newFontDictionary(GLYPHLESS_TYPED_FONT_NAME, typedFont.ref);

  const operators = [
    pushGraphicsState(),
    beginText(),
    setTextRenderingMode(TextRenderingMode.Invisible),
  ];
  const turn = ROTATED_RUN[quarterTurn(page)];
  const [a, b, c, d] = turn.matrix;
  const [originX, originY] = turn.corner;
  // A WORD'S DISPLAY HEIGHT, which is its box's width on a quarter-turned page (see {@link ROTATED_RUN}).
  const heightOf = (box: PlacedRun['box']): number => (turn.turned ? box[2] - box[0] : box[3] - box[1]);
  const lineSizes = new Map(
    lines.map((line) => [line, typeSizeOfWords(line.words.map((word) => ({ text: word.text, height: heightOf(word.box) })))] as const),
  );
  for (const [at, run] of runs.entries()) {
    // THE RUN'S DISPLAY WIDTH, the box's other side on a quarter-turned page.
    const across = turn.turned ? run.box[3] - run.box[1] : run.box[2] - run.box[0];
    const lineSize = run.line === undefined ? null : (lineSizes.get(run.line) ?? null);
    const size = lineSize ?? heightOf(run.box);
    const typed = typedLines.get(run);
    if (typed !== undefined && typedFont !== undefined && typedName !== undefined) {
      operators.push(...typedLineOperators(page.doc.context, typedName, typedFont, typed.line, typed.matrixAt));
      continue;
    }
    if (name === undefined) continue;
    // HOW FAR ITS BASELINE STANDS ABOVE ITS BOX'S FOOT, up the page's display upright (the matrix's second column): a
    // descent where the word has a descender at its line's size, and the font's own descent for a box kept as the size,
    // so that box spans exactly the font's descent to its ascent.
    const rise = lineSize === null ? GLYPHLESS_DESCENT * size : fallsBelow(run.text) ? LATIN_DESCENT_EM * size : 0;
    const x = run.box[originX] + c * rise;
    const y = run.box[originY] + d * rise;
    const next = run.spaceAfter === true ? runs[at + 1] : undefined;
    // HOW FAR ALONG THE LINE THE NEXT WORD STARTS, from this one's start: the text direction is the matrix's first column.
    const toNext =
      next === undefined ? undefined : a * (next.box[originX] - run.box[originX]) + b * (next.box[originY] - run.box[originY]);
    // A LIST'S MARKER REACHES THE WORDS IT BEGINS: written with its space as one piece that ends where they start. A bullet
    // is set a tab stop from its words, and a reader takes so wide a gap for the end of a line, so the Word export put the
    // bullet in a paragraph of its own and Edit text offered it as a block apart from its item.
    const marker = toNext !== undefined && toNext > across && runs[at - 1]?.line !== run.line && LIST_ENTRY.test(`${run.text} x`);
    const squeeze = (marker ? toNext / ((advancingCodes(run.text) + 1) * size) : across / (advancingCodes(run.text) * size)) * 100;
    operators.push(
      setFontAndSize(name, size),
      setCharacterSqueeze(squeeze),
      // AN ABSOLUTE TEXT MATRIX per run, never a relative move. `Td` is relative
      // to the line matrix, so one wrong offset would shift every run after it —
      // and the boxes this is given are absolute, so translating them into
      // offsets is arithmetic with nothing to check it against.
      setTextMatrix(a, b, c, d, x, y),
    );
    if (marker) {
      operators.push(showText(PDFHexString.of(`${codesOf(run.text)}${SPACE_CODE}`)));
      continue;
    }
    if (run.text.length === 1) {
      // ONE CHARACTER IS SHOWN WITH ITS SPACE IN THE SAME PIECE, or PDFium leaves it out of the page's text. It measures a
      // piece by its glyphs' boxes, which this font has none of, and by how far apart its characters stand, which one
      // character cannot say: measured 2026-12-19, a lone `•`, `—`, `€` or `“` answered nothing, where two of any of them
      // did (a lone `e` is kept only because the font PDFium stands in for this one has a glyph at that number). The space
      // is drawn back so that it ends where the next word starts, and inside the character where there is no next word.
      const space = toNext === undefined ? across / 2 : Math.min(across, Math.max(across / 4, toNext - across));
      const pieces = PDFArray.withContext(page.doc.context);
      pieces.push(PDFHexString.of(codesOf(run.text)));
      pieces.push(PDFNumber.of(GLYPH_ADVANCE * (1 - space / across)));
      pieces.push(PDFHexString.of(SPACE_CODE));
      operators.push(PDFOperator.of(PDFOperatorNames.ShowTextAdjusted, [pieces]));
      continue;
    }
    operators.push(showText(PDFHexString.of(codesOf(run.text))));
    if (run.spaceAfter === true) {
      // THE SPACE sits at the word's end along the text direction (the matrix's first column) and is squeezed to a hundredth
      // of its width, so it takes no room from the next word and moves nothing else; only the character is there.
      operators.push(
        setCharacterSqueeze(1),
        setTextMatrix(a, b, c, d, x + a * across, y + b * across),
        showText(PDFHexString.of(SPACE_CODE)),
      );
    }
  }
  operators.push(endText(), popGraphicsState());
  page.pushOperators(...operators);
  return runs.length;
}

/**
 * One right-to-left line on this page's turn: its characters where they are drawn, its size, and the matrix of a glyph
 * some way along it. Its size is its type size by the one reading of it, or its tallest word's height where no word can be
 * measured, which is every line of Hebrew or Arabic alone: ONE size, because the line is one piece.
 */
function typedLine(
  page: PDFPage,
  line: RecognisedLine,
): { readonly line: PlacedLine; readonly matrixAt: (distance: number) => readonly [number, number, number, number, number, number] } {
  const turn = ROTATED_RUN[quarterTurn(page)];
  const heightOf = (box: PlacedRun['box']): number => (turn.turned ? box[2] - box[0] : box[3] - box[1]);
  const across = (box: PlacedRun['box']): number => (turn.turned ? box[3] - box[1] : box[2] - box[0]);
  const boxes = line.words.length === 0 ? [line.box] : line.words.map((word) => word.box);
  const size = typeSizeOfWords(line.words.map((word) => ({ text: word.text, height: heightOf(word.box) }))) ?? Math.max(...boxes.map(heightOf));
  const [a, b, c, d] = turn.matrix;
  const [originX, originY] = turn.corner;
  // ALONG AND UP, from the page's corner the line runs from: a box's start and end along the line, and its foot.
  const start = (box: PlacedRun['box']): number => a * box[originX] + b * box[originY];
  const foot = Math.min(...boxes.map((box) => c * box[originX] + d * box[originY]));
  const baseline = foot + GLYPHLESS_DESCENT * size;
  return {
    line: { placed: placedCharacters(line, (box) => [start(box), start(box) + across(box)], size), size },
    // BACK FROM ALONG AND UP: the matrix is a quarter turn, so its inverse is its transpose.
    matrixAt: (distance) => [a, b, c, d, a * distance + c * baseline, b * distance + d * baseline],
  };
}

/**
 * Capture — **refuses, with the reason §4 reserved a checkpoint for**.
 *
 * `captureWatermarkPages`' shape and very nearly its words: restoring a page that
 * has been drawn on means restoring its whole content stream, and a byte-image
 * writer consumes an image and answers one, so there is no handle to the objects
 * the apply added. §4's reserved list is redaction, flatten, encryption and
 * **OCR**.
 */
export const captureOcrPage: (
  command: CommandOfKind<'ocrPage'>,
) => Promise<CaptureResult<never>> = (_command) =>
  Promise.resolve({
    captured: false,
    reason:
      'a page that has gained a text layer has no recordable prior state: restoring it means ' +
      'restoring its content streams and its font resources, which is document-scaled — and §4 ' +
      'reserves a checkpoint for OCR by name',
  });

/**
 * Invert — **unreachable by the type**, and present because the table's shape
 * requires it.
 *
 * `CommandPrior['ocrPage']` is `never`, so nothing can construct an argument for
 * the `inverse` parameter. `invertWatermarkPages` is the same shape for the same
 * reason; the throw is what a function with an uninhabited parameter has instead
 * of a body.
 */
export const invertOcrPage: Invert<'pdf-lib', 'ocrPage'> = (_image, _inverse) => {
  throw new Error(
    'ocrPage has no inverse and this is unreachable: its prior state is `never`, so no caller ' +
      'can build an argument for it. Undo restores the checkpoint the bus took.',
  );
};

/**
 * Writes one page's recognised text into that page, and answers the new document.
 *
 * ## The recognition arrives as a PRE-READ, which is the whole of ADR-0051
 *
 * A byte-image apply holds no engine session, and the recognition is MuPDF's
 * raster read through Tesseract **inside the engine host**. So the bus resolves it
 * from the declaration's own expression and hands it in — and the third parameter
 * is not optional in this signature, which is what `Apply`'s generalised `reads`
 * branch buys.
 *
 * ## It writes what it is given, and does not second-guess the page
 *
 * No check that the page is image-only. *What is this page made of* is
 * `pageKindOf`'s answer and the **surface** is what reads it — the scope offered
 * is the detector's set — so a check here would be a second opinion about a
 * question row 1 already owns (B3a). It would also foreclose the region row,
 * which recognises a rectangle on a page that may be full of text.
 *
 * A recognition with no lines writes nothing and the document comes back
 * unchanged, which is the truthful outcome rather than a refusal: a page
 * Tesseract read as empty **is** a page with no text to add, and the bus has
 * already taken a checkpoint either way.
 */
export const applyOcrPage: Apply<'pdf-lib', 'ocrPage', 'none', 'ocr'> = async (
  image,
  command,
  read,
) => {
  const document = await openForWriting(image);
  const pages = document.getPages();
  const page = pages[command.page];
  if (page === undefined) {
    throw new RangeError(
      `Page ${String(command.page)} is outside this document, which has ` +
        `${String(pages.length)} page(s). Page indices are zero-based.`,
    );
  }

  // THE RECOGNITION'S OWN LANGUAGE IS ASSERTED AGAINST THE COMMAND'S, because the
  // two arrive by different routes: the command carries what was asked for and the
  // answer echoes what the model was. A mismatch means the pre-read resolved a
  // request this command did not make, which is a wiring defect and not a
  // document's fault — so it throws rather than writing text from the wrong model.
  //
  // **TESSERACT ONLY, and that is not an exemption — it is the check's own
  // premise.** It rests on the answer ECHOING the request, which is true of the
  // engine whose request names one of fourteen models. The network engines are
  // sent no model name, so there is nothing for their answer to echo. What the
  // check is for — a resolver answering a different request — is covered for
  // them by the region: `commandDeclarations` builds their request from this
  // command's own rectangle, and the answer is placed at that rectangle's box.
  if (command.engine === 'tesseract' && read.languages.join('+') !== command.languages.join('+')) {
    throw new Error(
      `the recognition handed to ocrPage was read with ${read.languages.join('+')} and the command asked ` +
        `for ${command.languages.join('+')}. A pre-read that answers a different request than the command ` +
        'made is a resolver defect; nothing about the document can cause it.',
    );
  }

  // A WHOLE-PAGE READING REPLACES THE LAST ONE (and a region does not). Reading a page again used to append a second
  // invisible layer under the first, so a search found every word twice and the page grew with each reading. Only
  // what Monstera's own reading wrote is taken off (see {@link removeOcrLayers}), and only when the new reading has
  // something to put in its place: a page read as empty the second time keeps what it had. A region adds to the page.
  if (command.region === undefined && writableRuns(read.lines).length > 0) removeOcrLayers(page);
  writeRecognisedText(page, glyphlessFont(document), read.lines);
  return appendRevision(document);
};
