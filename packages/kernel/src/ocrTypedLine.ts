import {
  PDFArray,
  type PDFContext,
  PDFDict,
  type PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFOperator,
  PDFOperatorNames,
  type PDFRef,
  PDFString,
  setCharacterSqueeze,
  setFontAndSize,
  setTextMatrix,
} from '@cantoo/pdf-lib';

import { lineDirection, readerDirection, reorderedFrom } from './bidiOrder.js';
import { LIST_ENTRY } from '@monstera/shared';

import { GLYPHLESS_TYPED_FONT_NAME } from './glyphlessFontName.js';
import type { RecognisedLine } from './ocrRecognise.js';
import { type PathGlyph, cffProgram } from './pathFont.js';
import { LATIN_ASCENT_EM, LATIN_DESCENT_EM } from './recognisedSize.js';

/**
 * A recognised line with Hebrew or Arabic in it, written so that every reader gives it back AS IT WAS TYPED.
 *
 * ## No order of glyphs does that on its own
 *
 * Measured 2026-12-20 on one page of ten lines (a word, a phrase, vowel marks, a date, a code, a number, brackets, English
 * inside Hebrew, Hebrew inside English, Arabic), each written several ways and read by MuPDF 1.28.0 and PDFium
 * 155.0.8044.0, which is Chrome's and Edge's viewer:
 *
 * - **In drawing order**, left to right, which is how most producers write such a line: MuPDF gives a run of Hebrew
 *   words as typed and a line with a number in it in the order drawn; PDFium gives every word as typed and the WORDS in the
 *   order drawn, `דוגמה נועה` for `נועה דוגמה`, so a name of two words is not found. PDFium sorts a line's pieces by where
 *   they stand, so writing the words in another order changes nothing.
 * - **With the document marked right to left** (`/ViewerPreferences /Direction`), PDFium gives the Hebrew lines as typed
 *   and the English ones backwards.
 *
 * ## So the line STATES its words, and its glyphs agree with the statement
 *
 * The line is one piece of text inside a marked span whose `/ActualText` is the line as typed. PDFium takes the statement
 * and gives all ten lines back as typed, save that it turns a bracket between two Hebrew words round, as it does in any
 * document. MuPDF takes it too, matched against the glyphs under it, and reverses what does not match; so the glyphs are
 * in typed order as well, each standing WHERE IT IS DRAWN, and it then gives all ten back exactly.
 *
 * ## The font says how wide each character is
 *
 * MuPDF keeps glyphs on one line only where each stands a glyph's width from the one before it. The layer's other font
 * has one width and is squeezed to each word, which cannot be right for two words in one piece. This one has a code for
 * each character written and that character's own width, its share of the word's box, so a word's characters fill its box
 * exactly, which is what a highlight and a redaction take as its place.
 *
 * AND IT CARRIES A PLAIN BOX for each, which nothing paints (the layer's text is neither filled nor stroked). PDFium
 * measures a piece of text by its glyphs' shapes and leaves out one that has no extent; with no font in the file it took
 * a stand-in's, which had no Hebrew, so on a quarter-turned page it left out every line of Hebrew alone.
 *
 * ## What this costs a reader that takes neither
 *
 * Firefox's viewer (PDF.js) reads no `/ActualText` and gives each word as typed with no space between the words, so a word
 * is found there and a phrase is not. In PDFium every character of a stated span has the span's box, so a word found in
 * Chrome is shown by its whole line.
 */

/** One character of the line as typed: where its glyph stands along the line, and how wide, in points. */
interface Placed {
  readonly text: string;
  readonly at: number;
  readonly width: number;
}

/** The width a space is given where the place it stands in says none, in ems. */
const SPACE_EM = 0.1;

/**
 * The widest gap between two words that is written as a space filling it, in ems: MuPDF's own, past which it takes a
 * jump for the next column (`SPACE_MAX_DIST`, `stext-device.c` 1.28.0). A wider one is left open, so a table's columns
 * are two pieces of text in either direction. A list's marker is the exception, as it is in a left-to-right line.
 */
const WIDEST_SPACE_EM = 0.8;

/**
 * The characters of `line` as typed, each where it is drawn.
 *
 * A word's characters share its box equally, in the order they are drawn. A character with no direction of its own (a
 * space, a full stop) takes its place from the character BEFORE it, as the readers give it that character's direction:
 * a step on from it the way it runs. So a full stop that ends a Hebrew line after an English code stands at the code's
 * right and not at the line's left end; nothing shows, and the reader keeps the line whole.
 */
export function placedCharacters(
  line: RecognisedLine,
  /** Where a box starts and ends along the line. */
  along: (box: RecognisedLine['box']) => readonly [number, number],
  size: number,
): readonly Placed[] {
  const words = line.words.length === 0 ? [{ text: line.text, box: line.box }] : line.words;
  const typed = words.map((word) => word.text).join(' ');
  const starts: number[] = [];
  const ofWord: (number | undefined)[] = Array.from({ length: typed.length }, () => undefined);
  let length = 0;
  words.forEach((word, at) => {
    starts.push(length);
    for (let unit = 0; unit < word.text.length; unit += 1) ofWord[length + unit] = at;
    length += word.text.length + 1;
  });

  // EACH WORD'S CHARACTERS IN DRAWING ORDER, ordered within the whole line, then given the word's box in equal shares.
  const { from } = reorderedFrom(typed, lineDirection(typed));
  const drawn: number[][] = words.map(() => []);
  for (const source of from) {
    const word = ofWord[source];
    if (word !== undefined) drawn[word]?.push(source);
  }
  const at: (number | undefined)[] = Array.from({ length: typed.length }, () => undefined);
  const width: number[] = Array.from({ length: typed.length }, () => 0);
  drawn.forEach((sources, word) => {
    const [start, end] = along(words[word]?.box ?? line.box);
    const advancing = sources.filter((source) => !isMark(typed.charAt(source)));
    const share = advancing.length === 0 ? 0 : (end - start) / advancing.length;
    advancing.forEach((source, place) => {
      at[source] = start + place * share;
      width[source] = share;
    });
  });

  const placed: Placed[] = [];
  const afterMarker = LIST_ENTRY.test(`${words[0]?.text ?? ''} x`) ? (words[0]?.text.length ?? -1) : -1;
  let rightToLeft = false;
  for (let index = 0; index < typed.length; index += 1) {
    const text = typed.charAt(index);
    const before = placed.at(-1);
    if (isMark(text)) {
      // A MARK stands where its letter does and takes no room.
      placed.push({ text, at: before?.at ?? at[index] ?? 0, width: 0 });
      continue;
    }
    const direction = readerDirection(text);
    if (direction !== undefined) rightToLeft = direction === 'rtl';
    if (direction !== undefined || before === undefined) {
      placed.push({ text, at: at[index] ?? 0, width: width[index] ?? 0 });
      continue;
    }
    let wide = at[index] === undefined ? size * SPACE_EM : (width[index] ?? 0);
    const next = at[index + 1];
    if (at[index] === undefined && rightToLeft && next !== undefined && readerDirection(typed.charAt(index + 1)) === 'rtl') {
      // BETWEEN TWO RIGHT-TO-LEFT WORDS the space fills the gap they leave, so the step across it is the gap.
      const gap = before.at - next - (width[index + 1] ?? 0);
      if (gap > wide && (gap <= size * WIDEST_SPACE_EM || index === afterMarker)) wide = gap;
    }
    placed.push({ text, at: rightToLeft ? before.at - wide : before.at + before.width, width: wide });
  }
  return placed;
}

const MARK = /\p{M}/u;
const isMark = (character: string): boolean => MARK.test(character);

/** One line, its characters placed, and its size. */
export interface PlacedLine {
  readonly placed: readonly Placed[];
  readonly size: number;
}

/** A character's width in thousandths of its line's size, whole as a font program states one. */
const widthIn = (character: Placed, size: number): number => Math.round((character.width / size) * 1000);

/**
 * The font a page's right-to-left lines are written in: the layer's glyphless shape with a code for each character at
 * each width it is written, and the character that code stands for.
 *
 * THE CODES ARE IN THE ORDER OF THE CHARACTERS and not of the page. A font's table stays in the file when words are taken
 * off the page, so one that listed the characters as they were written would spell a redacted name.
 *
 * ITS NAME tells a layer written this way from one an earlier version wrote (`glyphlessFontName.ts`).
 */
export class TypedLineFont {
  readonly ref: PDFRef;
  readonly #codes = new Map<string, string>();

  constructor(document: PDFDocument, lines: readonly PlacedLine[]) {
    const used = new Map<string, { readonly text: string; readonly width: number }>();
    for (const { placed, size } of lines) {
      for (const each of placed) {
        const width = widthIn(each, size);
        used.set(`${each.text} ${String(width)}`, { text: each.text, width });
      }
    }
    const characters = [...used].sort(([, a], [, b]) => a.text.charCodeAt(0) - b.text.charCodeAt(0) || a.width - b.width);
    // FROM ONE: code zero is a font's missing character, which a reader may leave out.
    characters.forEach(([key], at) => this.#codes.set(key, codeOf(at + 1)));
    this.ref = writtenFont(document.context, characters.map(([, character]) => character));
  }

  /** The code for a character at `size`, as the content stream names it. */
  code(character: Placed, size: number): string {
    const code = this.#codes.get(`${character.text} ${String(widthIn(character, size))}`);
    if (code === undefined) throw new Error('a character of a line this font was not made for');
    return code;
  }
}

/** A code as four hex digits, `Identity-H`'s two bytes. */
const codeOf = (code: number): string => code.toString(16).padStart(4, '0');

function writtenFont(context: PDFContext, characters: readonly { readonly text: string; readonly width: number }[]): PDFRef {
  const [foot, top] = [-LATIN_DESCENT_EM * 1000, (1 - LATIN_DESCENT_EM) * 1000];
  // A CODE'S GLYPH IS THE GLYPH AT THAT CODE, a CFF program having no other way to name one (`cidFont.ts`).
  const boxes = characters.map(
    ({ width }): PathGlyph => ({
      advance: width,
      steps:
        width === 0
          ? []
          : [
              { kind: 'move', x: 0, y: foot },
              { kind: 'line', x: width, y: foot },
              { kind: 'line', x: width, y: top },
              { kind: 'line', x: 0, y: top },
            ],
    }),
  );
  const program = cffProgram([{ advance: 0, steps: [] }, ...boxes], { ascender: top, descender: foot }, GLYPHLESS_TYPED_FONT_NAME);
  const widths = characters.map(({ width }) => width);
  const descriptor = context.register(
    context.obj({
      Type: 'FontDescriptor',
      FontName: GLYPHLESS_TYPED_FONT_NAME,
      Flags: 5,
      FontBBox: [0, foot, Math.max(1000, ...widths), top],
      ItalicAngle: 0,
      Ascent: top,
      Descent: foot,
      CapHeight: LATIN_ASCENT_EM * 1000,
      StemV: 80,
      FontFile3: context.register(context.flateStream(program, { Subtype: 'OpenType' })),
    }),
  );
  const descendant = context.register(
    context.obj({
      Type: 'Font',
      Subtype: 'CIDFontType0',
      BaseFont: GLYPHLESS_TYPED_FONT_NAME,
      CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 },
      FontDescriptor: descriptor,
      DW: 500,
      W: [1, widths],
    }),
  );
  return context.register(
    context.obj({
      Type: 'Font',
      Subtype: 'Type0',
      BaseFont: GLYPHLESS_TYPED_FONT_NAME,
      Encoding: 'Identity-H',
      DescendantFonts: [descendant],
      ToUnicode: context.register(context.flateStream(toUnicode(characters.map(({ text }) => text)))),
    }),
  );
}

/** The CMap that says which character each code stands for, the first at code one. */
function toUnicode(characters: readonly string[]): string {
  const rows = characters.map((text, at) => `<${codeOf(at + 1)}> <${codeOf(text.charCodeAt(0))}>`);
  const blocks: string[] = [];
  // A HUNDRED TO A BLOCK, the most a CMap may hold in one.
  for (let from = 0; from < rows.length; from += 100) {
    const block = rows.slice(from, from + 100);
    blocks.push(`${String(block.length)} beginbfchar`, ...block, 'endbfchar');
  }
  return [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange',
    '<0000> <FFFF>',
    'endcodespacerange',
    ...blocks,
    'endcmap',
    'CMapName currentdict /CMap defineresource pop',
    'end',
    'end',
  ].join('\n');
}

/** Three decimals: a width is a thousandth of an em already, and a text page compares no finer. */
const round = (value: number): number => Math.round(value * 1000) / 1000;

/** One line's operators: its statement, its one piece of text, and the statement's end. */
export function typedLineOperators(
  context: PDFContext,
  key: PDFName,
  font: TypedLineFont,
  { placed, size }: PlacedLine,
  /** The text matrix of a glyph `distance` along the line. */
  matrixAt: (distance: number) => readonly [number, number, number, number, number, number],
): readonly PDFOperator[] {
  const first = placed[0];
  if (first === undefined) return [];
  const statement = PDFDict.withContext(context);
  statement.set(PDFName.of('ActualText'), PDFHexString.fromText(placed.map((each) => each.text).join('')));

  const pieces = PDFArray.withContext(context);
  let codes = '';
  let pen = first.at;
  for (const each of placed) {
    const move = each.at - pen;
    if (Math.abs(move) > 0.001) {
      if (codes !== '') pieces.push(PDFHexString.of(codes));
      codes = '';
      pieces.push(PDFNumber.of(round((-move / size) * 1000)));
    }
    codes += font.code(each, size);
    pen = each.at + (widthIn(each, size) / 1000) * size;
  }
  if (codes !== '') pieces.push(PDFHexString.of(codes));
  return [
    PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [PDFName.of('Span'), statement.toString()]),
    setFontAndSize(key, size),
    setCharacterSqueeze(100),
    setTextMatrix(...matrixAt(first.at)),
    PDFOperator.of(PDFOperatorNames.ShowTextAdjusted, [pieces]),
    PDFOperator.of(PDFOperatorNames.EndMarkedContent),
  ];
}
