import type { BlockMarkSet, BlockPlace, EditedBlock, PageInsert } from '@monstera/contract/host';
import {
  type Alignment,
  type Result,
  TAB_STOP,
  agree,
  blockShape,
  characterUnit,
  err,
  listEntryOf,
  nextTabStop,
  ok,
  paragraphEdges,
  paragraphSpacing,
  sameTextFrame,
  textFrameOf,
} from '@monstera/shared';

import type { PageFont } from './pageFonts.js';
import type { PageBox, PageCoverCell, Rgb } from './paperColour.js';
import { type BlockPlan, type FlowLine, type Hole, type Measure, NO_MARK, type Row, attribute, largestFit, planBlock, saidUnits } from './paragraphFlow.js';
import { DECORATION_KEY, DECORATION_KINDS, DECORATION_TAG, type DecorationKind, decorationBand, decorationsOf } from './markDecorations.js';
import { JUSTIFY_CAP, RISE_SCALE, SUBSCRIPT_DROP, SUPERSCRIPT_RISE, spaceable, spacedBy } from './markFigures.js';
import { carried, holds, neighbourSpan } from './contentCarry.js';
import {
  type MarkedDecoration,
  type Matrix,
  type ShowOperator,
  type XObjectKind,
  clipIdentitiesAt,
  contentEnd,
  contentLayout,
  drawnObjects,
  multiply,
  operatorsAndDecorations,
  showOperators,
  textObjectCount,
  textObjectEnds,
} from './textOperators.js';
import { typeSizeOfWords } from './recognisedSize.js';
import { codesFor, lettersOf } from './toUnicode.js';

/**
 * A block edit written into a page's own content stream, changing only the instructions it edits
 * ([ADR-0176](../../../docs/DECISIONS/0176-a-page-holding-type-3-text-is-edited-in-its-own-content-stream-by-mupdf.md)
 * Decisions 4 to 6). Pure: bytes and the page's fonts in, bytes out, so every rule here is tested without an engine and
 * the MuPDF writer only reads the page and writes the answer.
 *
 * ## What changes, and what does not
 *
 * The block is planned as paragraphs by `planBlock`, the PDFium writer's own plan (ADR-0179): the words typed are
 * attributed to the runs that wrote them, and only the lines from the first changed word to where the layout meets an
 * old line again are set afresh, each word in its own run's state and aligned as the block's paragraphs were. The runs
 * of such a line before the first one the edit names keep their operators. A line the edit moved down, because a line
 * above it wrapped, is set again whole at its new baseline. A line the edit did not reach is not touched.
 *
 * An operator that is set again keeps its place and loses its glyphs: it becomes a `TJ` of spacing alone with the same
 * advance, so an operator after it that is positioned by advance rather than by a move stays where it was. The new
 * words of a block are one text object, `q BT … ET Q`, inserted immediately before the `BT` of the block's first edited
 * operator — or after its `ET`, where that object holds the block's kept words before the edit and none after it, so
 * the page reads in order (ADR-0176's correction of 2026-10-19) — so inside the same marked content and under the same
 * CTM.
 *
 * ## Geometry is the operators' own, in user space
 *
 * An operator's origin is its text matrix, moved by the advances of the operators shown since that matrix was set,
 * through the CTM it draws under. A width this needs and the font does not state refuses the edit rather than guess
 * one, which would move every glyph after it. The block's right edge is the further of PDFium's ink box and the
 * operators' own advance, so a line that measures a hair wider by advance than by ink is not wrapped for nothing.
 *
 * ## What it refuses, and why each is a refusal rather than a guess
 *
 * - `numbering`: the content shows a different number of text objects than PDFium read, or a run names an object the
 *   content does not show. Decision 2's check: the edit would otherwise write a run other than the one shown.
 * - `transformed`: the block's operators draw under different CTMs, or set text other than upright and left to right.
 *   One inserted object has one CTM, and the wrap measures along x.
 * - `unknown-width`: an advance the layout needs is one the font does not state.
 * - `needs-a-face`: a word neither the run's font nor a sibling carries, and the caller's {@link OperatorFaces} set
 *   nothing for, or the caller gave none. Nothing is written.
 */

/** One of PDFium's joined runs on the page, as the `pageRuns` pre-read answers it (ADR-0176's correction). */
export interface PageRun {
  /** Its first object, by PDFium's page object index. */
  readonly index: number;
  /** Exactly the objects the run is, `textRunJoin.ts`' `members`, by page object index. */
  readonly members: readonly number[];
  /** What the person was shown it saying. */
  readonly text: string;
  /** Its ink, in PDF user space. */
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
  readonly top: number;
  /** Present where every object of it is set in a fixed-pitch face, by the read's one rule (`isMono`, `pdfiumFfi.ts`). */
  readonly fixedPitch?: true | undefined;
  /**
   * Present where it is set italic by the read's one rule (`faceOf`, the style the editor shows): what a mark's *italic*
   * is compared with, so taking Italic off an italic word is a change and the word is set upright.
   */
  readonly italic?: true | undefined;
}

/**
 * PDFium's reading of the page: its joined runs, and the page object index of each of its text objects in order.
 *
 * ## By OBJECT index, because that is what a run names
 *
 * PDFium numbers a page's objects across every kind, text, paths, images and forms, and a run names its objects by that
 * number (`textObjectIndices`). The content's operators are numbered among TEXT objects alone (`textOperators.ts`), so
 * the k-th text object is `textObjects[k]`: on a page that draws a rule between two lines, object 1 is the rule and
 * the second line is object 2 and text object 1. The writer translates through this list and nothing else, so the
 * two numberings meet in one place.
 */
export interface PageRuns {
  readonly textObjects: readonly number[];
  readonly runs: readonly PageRun[];
}

/** Why an operator edit was not made. */
export type OperatorRefusal =
  | { readonly reason: 'numbering'; readonly detail: string }
  // `where` NAMES WHICH TRANSFORM the edit could not reproduce, so a refusal on a page says which of its four shapes it met.
  | { readonly reason: 'transformed'; readonly where: 'content-end' | 'not-upright' | 'lines-under-different-ctms' | 'singular-ctm' }
  | { readonly reason: 'unknown-width'; readonly font: string }
  | { readonly reason: 'needs-a-face'; readonly characters: readonly string[] }
  | { readonly reason: 'unchanged' }
  // AN ARRANGE whose new place clips to an area that does not hold the block (ADR-0264 Decision 4).
  | { readonly reason: 'cropped' };

/**
 * What an edit needs from the page beyond its text: what each XObject the content names is, so a drawn neighbour is found
 * as PDFium numbers it and a picture under recognised words is seen; the name the caller will add a plain graphics state
 * under (ADR-0264 Decision 5); and the paper round boxes on the page as it is drawn before the edit, which a line of a
 * scan set afresh is covered with (ADR-0271's correction of 2026-10-26, the fourth writer change).
 */
export interface ArrangeContext {
  readonly kinds: (name: string) => XObjectKind;
  readonly plainState: string;
  /** The cover for each box, in page space and in the order given (`coversInPageSpace`); asked only where a scan's line is set. */
  readonly paper: (boxes: readonly PageBox[]) => readonly (readonly PageCoverCell[])[];
  /** What the page as drawn shows in each box, its ink's colour or `null` (`inkShowingIn`, ADR-0289); asked only of words that paint nothing. */
  readonly inkIn: (boxes: readonly PageBox[]) => readonly (Rgb | null)[];
}

/**
 * Whether an operator paints nothing (ADR-0289): drawn invisibly, or in a font whose letters are empty
 * (`PageFont.paintsNothing`). The one spelling of the first half of the rule, which the writer and the read on open take.
 */
export function paintsNothingIn(op: ShowOperator | undefined, fonts: ReadonlyMap<string, PageFont>): boolean {
  return op !== undefined && (op.state.render === 3 || (op.state.font !== null && fonts.get(op.state.font)?.paintsNothing === true));
}

/** No arrange is possible: no XObject is known, a plain state is never named, a cover is the plain white one, and no page is drawn to show anything. */
const NO_ARRANGE: ArrangeContext = {
  kinds: () => undefined,
  plainState: '',
  paper: (boxes) => boxes.map((box) => [{ box, colour: { r: 255, g: 255, b: 255 } }]),
  inkIn: (boxes) => boxes.map(() => null),
};

/** A byte range. */
export interface Span {
  readonly start: number;
  readonly end: number;
}

/** An edit made: the new content, and what the read-back needs to check it. */
export interface OperatorEdit {
  readonly content: Uint8Array;
  /** The operators set again, as indices into `showOperators` of the content before. */
  readonly emptied: readonly number[];
  /** Each change: the bytes it replaced in the content before, and the bytes now there. An insertion replaces none. */
  readonly changes: readonly { readonly before: Span; readonly after: Span; readonly inserted: boolean }[];
  /** What each block says after the edit, its lines joined by line breaks. */
  readonly written: readonly string[];
  /**
   * The lines whose words this edit set, each on its own, which MuPDF's reading of the page must hold unbroken
   * ([ADR-0266](../../../docs/DECISIONS/0266-edit-text-writes-only-the-edited-blocks-own-instructions.md)). NOT a line the
   * edit left where it was or carried as its own operators: their bytes are the page's, which the structural read-back
   * holds byte for byte, and MuPDF may read them out of order as it read the page before (measured 2026-10-24: a line
   * ending in raised reference markers, which MuPDF reads as a line of their own elsewhere). Nor the words of an untouched
   * run that leads a line set afresh, which keep their operators.
   */
  readonly checked: readonly string[];
  /**
   * What each inserted object draws, one entry per object in the order the objects sit in the content: the structural
   * read-back reads each object against its own entry. NOT the blocks' order: an edit of several blocks — a replace of
   * every match, a block and the blocks it pushes — inserts each where its own lines are, and the page's content need not
   * hold them in the order they were edited (measured 2026-10-24: 157 edits of one corpus document refused as not reading
   * as what they drew, every one correct).
   */
  readonly drawn: readonly string[];
  /** Each block's first and last baseline after the edit, and its last before it, in user space. */
  readonly baselines: readonly { readonly first: number; readonly last: number; readonly lastBefore: number }[];
  /** Whether the content names the plain graphics state an arrange carried a block with, which the page must then hold. */
  readonly plain: boolean;
}

/** Below this, two numbers in user space or a matrix's off-diagonal are the same: float noise, not a different layout. */
const SAME = 1e-6;

/**
 * A word space where neither the run's font nor a sibling draws one, in em: Liberation Sans' and Helvetica's own space
 * advance (278/1000). The gap is moved, never drawn, so a font with no space glyph is still spaced as its face would be.
 */
const SPACE_EM = 0.278;

/**
 * How far a line's pen has to jump, in em, for the stretch to be a hole its words leave empty rather than a space. Past
 * the widest a justified word space goes here, {@link JUSTIFY_CAP} added to a space's own {@link SPACE_EM}, and short of a
 * black bar over a word of three letters and the spaces beside it.
 */
const HOLE_EMS = 1;

/** A font or family name to compare: lower case, its spaces and marks gone. */
const compactName = (name: string): string => name.toLowerCase().replaceAll(/[\s\-_,]/gu, '');

/** The painting operators that fill a path. */
const FILLS_A_PATH: ReadonlySet<string> = new Set(['f', 'F', 'f*', 'B', 'B*', 'b', 'b*']);

/** The character a tab's gap is drawn as, under the mark that says it is a tab (ADR-0228 Decision 2): one place, W9. */
const TAB_GAP = ' ';

/** The number as a content stream writes it: at most six decimals, no trailing zeros, never an exponent. */
function num(value: number): string {
  const fixed = value.toFixed(6).replace(/\.?0+$/u, '');
  return fixed === '-0' ? '0' : fixed;
}

/** A name as a content stream writes it: §7.3.5's `#xx` for every byte outside the regular characters. */
function pdfName(name: string): string {
  let out = '/';
  for (const byte of new TextEncoder().encode(name)) {
    const regular = byte > 0x20 && byte < 0x7f && !'()<>[]{}/%#'.includes(String.fromCharCode(byte));
    out += regular ? String.fromCharCode(byte) : `#${byte.toString(16).padStart(2, '0')}`;
  }
  return out;
}

/** The inverse of an affine matrix, `null` when it has none. */
function inverse(m: Matrix): Matrix | null {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  if (Math.abs(det) < 1e-12) return null;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

/** A point through a matrix. */
function apply(m: Matrix, x: number, y: number): readonly [number, number] {
  return [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];
}

/** A font's codes read off a string's bytes. */
function codesOf(font: PageFont, bytes: Uint8Array): number[] {
  const codes: number[] = [];
  for (let at = 0; at + font.codeBytes <= bytes.length; at += font.codeBytes) {
    codes.push(font.codeBytes === 2 ? ((bytes[at] ?? 0) << 8) | (bytes[at + 1] ?? 0) : (bytes[at] ?? 0));
  }
  return codes;
}

/**
 * The page's fonts AS PDFium READ THEM: each font's `ToUnicode` with the codes PDFium named that the font itself names
 * nothing for ([ADR-0270](../../../docs/DECISIONS/0270-edit-text-writes-what-the-person-typed-and-never-refuses-it.md)
 * Decision 3, the document's own font first). The editor's words are PDFium's reading, so a character the page draws
 * with a code its font gives no text for — measured 2026-10-24 in the owner's document 2, a Type 3 glyph PDFium reads
 * as U+073C that no font on the page maps — was a character "no face carries", though the page's own font draws it.
 * Learned only from a run whose codes and PDFium's characters line up exactly, white space aside — an unnamed code read
 * as the characters up to where the next named code's text begins, since one glyph may be read as two (measured there:
 * `=` and U+073C from one code) — so a code is never guessed; a text two codes are read as keeps the first. The writer
 * and its structural check both take these fonts, so the words an edit sets and the words the check reads are one
 * reading.
 *
 * @param fonts the page's fonts, `pageFonts`'
 * @param content the page's content, joined
 * @param page PDFium's reading of the page: its runs and its text objects' indices
 */
export function pageFontsAsRead(fonts: ReadonlyMap<string, PageFont>, content: Uint8Array, page: PageRuns): ReadonlyMap<string, PageFont> {
  const ops = showOperators(content);
  const opAt = new Map<number, number>();
  for (const [at, op] of ops.entries()) {
    const object = op.object === null ? undefined : page.textObjects[op.object];
    if (object !== undefined) opAt.set(object, at);
  }
  const learned = new Map<string, Map<number, string>>();
  const visible = (text: string): string[] => Array.from(text).filter((character) => !/\s/u.test(character));
  for (const run of page.runs) {
    const said = visible(run.text);
    // THE RUN'S CODES IN ORDER, each with the text its font names for it, or none.
    const flat: { readonly resource: string; readonly code: number; readonly named: string | undefined }[] = [];
    let whole = true;
    for (const member of run.members) {
      const op = ops[opAt.get(member) ?? -1];
      const font = op?.state.font === null || op === undefined ? undefined : fonts.get(op.state.font);
      if (op === undefined || font === undefined) {
        whole = false;
        break;
      }
      for (const code of codesOf(font, op.codes)) flat.push({ resource: font.resource, code, named: font.toUnicode?.text.get(code) });
    }
    if (!whole) continue;
    const found: { readonly resource: string; readonly code: number; readonly text: string }[] = [];
    let next = 0;
    let aligned = true;
    for (const [at, item] of flat.entries()) {
      if (item.named !== undefined) {
        for (const character of visible(item.named)) {
          if (said[next] !== character) aligned = false;
          next += 1;
        }
        if (!aligned) break;
        continue;
      }
      // AN UNNAMED CODE READS AS EVERYTHING UP TO WHERE THE NEXT NAMED CODE'S TEXT BEGINS, or to the run's end: one glyph
      // PDFium may read as more than one character (measured: `=` and a mark). Two unnamed codes side by side would split
      // their characters by a guess, so such a run teaches nothing.
      if (flat[at + 1] !== undefined && flat[at + 1]?.named === undefined) {
        aligned = false;
        break;
      }
      const following = flat.slice(at + 1).map((each) => visible(each.named ?? '')[0]).find((first) => first !== undefined);
      let end = following === undefined ? said.length : said.indexOf(following, next + 1);
      if (following !== undefined && end < 0) end = -1;
      if (end <= next) {
        aligned = false;
        break;
      }
      found.push({ resource: item.resource, code: item.code, text: said.slice(next, end).join('') });
      next = end;
    }
    if (!aligned || next !== said.length) continue;
    for (const { resource, code, text } of found) {
      const known = learned.get(resource) ?? new Map<number, string>();
      if (![...known.values()].includes(text)) known.set(code, text);
      learned.set(resource, known);
    }
  }
  if (learned.size === 0) return fonts;
  return new Map(
    [...fonts].map(([resource, font]) => {
      const extra = learned.get(resource);
      if (extra === undefined) return [resource, font];
      const text = new Map([...(font.toUnicode?.text ?? new Map<number, string>()), ...extra]);
      return [resource, { ...font, toUnicode: { text, bytes: font.toUnicode?.bytes ?? font.codeBytes }, readByPdfium: new Set(extra.keys()) }];
    }),
  );
}

/** How far `codes` advance in text space, in `font` at `state`'s size and spacing, or `null` for a width it lacks. */
function advanceOf(font: PageFont, codes: readonly number[], state: ShowOperator['state']): number | null {
  let tx = 0;
  for (const code of codes) {
    const width = font.width(code);
    if (width === null) return null;
    const word = font.codeBytes === 1 && code === 32 ? state.wordSpacing : 0;
    tx += (width * state.size + state.charSpacing + word) * state.scale;
  }
  return tx;
}

/** A string's bytes as a content stream writes it in hexadecimal, so no byte past ASCII is ever written. */
function hexOfBytes(bytes: Uint8Array): string {
  return `<${Array.from(bytes, (byte) => byte.toString(16).toUpperCase().padStart(2, '0')).join('')}>`;
}

/** The hexadecimal string that shows `codes` in `font`. */
function hexOf(font: PageFont, codes: readonly number[]): string {
  return `<${codes.map((code) => code.toString(16).toUpperCase().padStart(2 * font.codeBytes, '0')).join('')}>`;
}

/** A piece of a laid-out line: codes in one font, at a point, set in one operator's state. */
/** A stretch of a word set in one font: the font it is shown in and the codes that show it. */
export interface FacePiece {
  readonly font: PageFont;
  readonly codes: readonly number[];
  /** The character this piece draws as the box, where it is one. */
  readonly boxed?: string;
}

/**
 * What a word goes to when neither its run's font nor a sibling carries it
 * ([ADR-0177](../../../docs/DECISIONS/0177-a-word-a-type-3-page-cannot-draw-is-set-in-the-resolvers-face-or-the-box-by-the-mupdf-host.md)):
 * the resolver's face and the box, as fonts the caller adds to the page. Pure here: this module asks for the pieces and
 * lays them out, and the caller, which holds the document, decides and embeds them.
 */
export interface OperatorFaces {
  /**
   * `word`, set in `source`'s state, as the pieces that draw it in order, or `null` where nothing can. `own` sets a
   * stretch in the run's own font or a sibling as this module would, so a word partly carried keeps that part there.
   */
  set(
    word: string,
    source: ShowOperator,
    own: (stretch: string) => FacePiece | null,
    /** A weight, slant or family the person asked (ADR-0180): the word is then set in a face that is that. */
    restyle?: { readonly bold?: boolean; readonly italic?: boolean; readonly family?: string },
  ): readonly FacePiece[] | null;
  /**
   * `pieces` were drawn, once, where the edit puts them. Separate from {@link set} because the plan MEASURES a word as
   * often as it likes and draws it once, and the boxes a person is told about are the drawn ones.
   */
  drawn(pieces: readonly FacePiece[]): void;
  /**
   * Whether a word in `font` that nobody marked is set bold: what a mark's *bold* is compared with, so a mark that asks
   * what an unmarked word already is changes nothing, and one that asks otherwise is set (ADR-0176's correction of
   * 2026-10-26). For a font whose letters are drawn that is the weight they look, measured; the descriptor's number
   * answers only where nothing can be measured, and where no faces are given at all.
   */
  isBold(font: PageFont): boolean;
}

/** Whether a word in `font` is set bold with no mark, where no face set can say: its descriptor's weight. */
export function statedBold(font: PageFont): boolean {
  return font.weight !== null && font.weight >= 600;
}

/** What a mark asks of the face a word is set in (ADR-0180 Decision 4). */
interface Restyle {
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly family?: string;
}

/** How a mark restyles a segment (ADR-0180 Decision 4): what is written beside the words' own state. */
interface SegmentStyle {
  readonly colour: readonly [number, number, number] | undefined;
  /** The factor the run's size is multiplied by, size and rise together. */
  readonly factor: number;
  /** How far above the line's baseline, in user space. */
  readonly rise: number;
  readonly underline: boolean;
  /** A line through the words (ADR-0228 Decision 1). */
  readonly strike: boolean;
  /** The colour drawn behind the words, in 0 to 255, or none. */
  readonly highlight: readonly [number, number, number] | undefined;
  /** User-space units `Tc` adds after every code shown. */
  readonly spacing: number;
  /** The colour a rule the words already carried keeps, where no mark colours the words (the owner's L2). */
  readonly underInk?: readonly [number, number, number];
  readonly throughInk?: readonly [number, number, number];
}

/** The marked decorations a run's words carry on the page, each by its colour in 0 to 255: present only where they are. */
interface Carries {
  readonly under: readonly [number, number, number] | undefined;
  readonly through: readonly [number, number, number] | undefined;
  readonly behind: readonly [number, number, number] | undefined;
}

/**
 * A run's look under `set`, a mark over it or none: the mark's underline, line through and highlight where it names them,
 * else what the run's words carry (`Carries`). A highlight set to `null` is one taken off.
 */
function decoratedBy(set: BlockMarkSet | undefined, carries: Carries): Pick<SegmentStyle, 'underline' | 'strike' | 'highlight' | 'underInk' | 'throughInk'> {
  const asked = set?.highlight;
  return {
    underline: set?.underline ?? carries.under !== undefined,
    strike: set?.strike ?? carries.through !== undefined,
    highlight: asked === undefined ? carries.behind : asked === null ? undefined : [asked.r, asked.g, asked.b],
    ...(carries.under === undefined ? {} : { underInk: carries.under }),
    ...(carries.through === undefined ? {} : { throughInk: carries.through }),
  };
}

interface Segment {
  readonly source: ShowOperator;
  readonly font: PageFont;
  readonly codes: number[];
  readonly text: string;
  /** Where it starts, in user space. */
  readonly x: number;
  readonly style: SegmentStyle | undefined;
  /**
   * The operator's own bytes, where this segment is an old operator carried to its new place as it was (a block placed,
   * ADR-0188): its glyphs, its kerning and its font are the page's, not a re-setting of its words.
   */
  readonly verbatim?: string;
  /**
   * What a marked gap IS, written as its `/ActualText` and never joined to the words beside it: a tab's one space marked
   * as the tab (ADR-0228 Decision 2), or a run of two or more spaces marked as exactly those spaces, which a text page
   * would read as one (the correction of 2026-10-16).
   */
  readonly actual?: string;
}

/** The `/ActualText` string a marked gap writes: `text` in UTF-16 with its byte-order mark, as a hex string. */
function actualTextString(text: string): string {
  return `<FEFF${Array.from({ length: text.length }, (_, at) => text.charCodeAt(at).toString(16).toUpperCase().padStart(4, '0')).join('')}>`;
}


interface VisualLine {
  readonly baseline: number;
  readonly segments: Segment[];
  /** Where its ink stands, in user space, for a line carried as it was: its glyphs' own advance is not asked of a font. */
  readonly extent?: { readonly left: number; readonly right: number };
}

/**
 * A line as ANOTHER READER may read it: each glyph set with a code whose text is PDFium's reading and not its font's own
 * (`PageFont.readByPdfium`) stands as U+FFFD, one glyph that reader may name however it likes — MuPDF reads the one
 * measured (document 2, 2026-10-24) as U+F4BC where PDFium reads `=` and U+073C. What the reading check holds the edit to.
 *
 * @param text the line's words, as the writer set them
 * @param line the line as laid, whose segments say which font and code drew each part
 */
function asAnotherReaderMay(text: string, line: VisualLine): string {
  let read = text;
  for (const segment of line.segments) {
    for (const code of segment.codes) {
      if (segment.font.readByPdfium?.has(code) !== true) continue;
      const named = segment.font.toUnicode?.text.get(code);
      if (named !== undefined && named !== '') read = read.replace(named, '�');
    }
  }
  return read;
}

/**
 * The characters each piece of `word` shows, through its font's own `ToUnicode`, a joined-letter glyph as its letters
 * (`lettersOf`). A piece whose font names none, which no font the caller adds is, is given the rest of the word, so the
 * pieces still spell it.
 */
function pieceTexts(pieces: readonly FacePiece[], word: string): string[] {
  const texts = pieces.map((piece) => {
    const reads = readsAs(piece);
    return reads === null ? null : lettersOf(reads);
  });
  const known = texts.reduce<number>((total, text) => total + (text?.length ?? 0), 0);
  return texts.map((text) => text ?? word.slice(known));
}

/**
 * `piece` with each JOINED-LETTER glyph its own piece — a code whose `ToUnicode` names a presentation form rather than
 * the letters (`lettersOf`) — and the codes between them kept together: what is marked `/ActualText` with its letters
 * is that glyph alone, as a browser's print marks it. A span over the whole word reads differently: MuPDF split `fifty`
 * written so into `fi` and `fty` (measured 2026-10-29 on a Chromium 151 print of Carlito, cloud run 25 item 25b).
 */
function joinedApart(piece: FacePiece): FacePiece[] {
  const map = piece.font.toUnicode;
  if (map === null) return [piece];
  const pieces: FacePiece[] = [];
  let plain: number[] = [];
  for (const code of piece.codes) {
    const said = map.text.get(code) ?? '';
    if (lettersOf(said) === said) {
      plain.push(code);
      continue;
    }
    if (plain.length > 0) pieces.push({ ...piece, codes: plain });
    plain = [];
    pieces.push({ ...piece, codes: [code] });
  }
  if (plain.length > 0) pieces.push({ ...piece, codes: plain });
  return pieces;
}

/** What a piece's codes read as through its font's own `ToUnicode`, or `null` where the font names none. */
function readsAs(piece: FacePiece): string | null {
  const map = piece.font.toUnicode;
  return map === null ? null : piece.codes.map((code) => map.text.get(code) ?? '').join('');
}

/** Each typed line split into words and the spaces and tabs between them, one space or tab a token. */
function tokens(text: string): string[] {
  return text.match(/ |\t|[^ \t]+/gu) ?? [];
}

class Refused extends Error {
  constructor(readonly refusal: OperatorRefusal) {
    super(refusal.reason);
  }
}

/**
 * Writes `blocks` into `content`, the page's joined content streams.
 *
 * @param fonts the page's fonts by resource name (`pageFonts`)
 * @param page PDFium's reading of the same page at the same version
 * @param arrangeWith what a block's arrange needs (ADR-0264): none is possible without it
 */
export function editOperators(
  content: Uint8Array,
  fonts: ReadonlyMap<string, PageFont>,
  page: PageRuns,
  blocks: readonly EditedBlock[],
  faces: OperatorFaces | null = null,
  fit: 'reflow' | 'shrink' = 'reflow',
  inserts: readonly PageInsert[] = [],
  arrangeWith: ArrangeContext = NO_ARRANGE,
): Result<OperatorEdit, OperatorRefusal> {
  try {
    return ok(write(content, fonts, page, blocks, faces, fit, inserts, arrangeWith));
  } catch (error) {
    if (error instanceof Refused) return err(error.refusal);
    throw error;
  }
}

/** The matrix of a placement, `place`'s scale about `anchor`, then its turn about the centre that leaves, then its move. */
export function placementMatrix(
  place: Omit<BlockPlace, 'block'>,
  anchor: { readonly x: number; readonly y: number },
  centre: { readonly x: number; readonly y: number },
): Matrix {
  const scale = place.scale ?? 1;
  const radians = ((place.rotate ?? 0) * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const move = place.move ?? { x: 0, y: 0 };
  // THE CENTRE AFTER THE SCALE, which is what the turn is about (the PDFium writer's own rule, `placeObjects`).
  const turned = { x: anchor.x + (centre.x - anchor.x) * scale, y: anchor.y + (centre.y - anchor.y) * scale };
  const scaling: Matrix = [scale, 0, 0, scale, anchor.x * (1 - scale), anchor.y * (1 - scale)];
  const turning: Matrix = [cos, sin, -sin, cos, turned.x - turned.x * cos + turned.y * sin, turned.y - turned.x * sin - turned.y * cos];
  return multiply(multiply(scaling, turning), [1, 0, 0, 1, move.x, move.y]);
}

/**
 * The colour of a block's ONE mark where that mark covers all its words and sets nothing but a colour (ADR-0264 Decision
 * 5): Edit object's recolour, and Edit text's when a person colours a whole block. Otherwise none.
 */
function wholeColour(block: EditedBlock): readonly [number, number, number] | undefined {
  const marks = block.marks ?? [];
  const only = marks[0];
  const colour = only?.set.colour;
  if (marks.length !== 1 || only === undefined || colour === undefined) return undefined;
  if (only.from !== 0 || only.to < block.text.length || Object.keys(only.set).some((key) => key !== 'colour')) return undefined;
  return [colour.r, colour.g, colour.b];
}

/** Whether a placement changes anything about where a block is: a move of nothing is not one. */
function movesBlock(place: Omit<BlockPlace, 'block'> | undefined): boolean {
  return (
    place !== undefined &&
    ((place.scale ?? 1) !== 1 || (place.rotate ?? 0) !== 0 || (place.move?.x ?? 0) !== 0 || (place.move?.y ?? 0) !== 0)
  );
}

/** Whether a block's place places it at all: moved, scaled, turned, given a measure or a step in the drawing order. */
function placesAtAll(place: EditedBlock['place']): boolean {
  return place !== undefined && (movesBlock(place) || place.width !== undefined || place.arrange !== undefined);
}

/** The seed a box of added text starts from, which its words replace: the PDFium writer's own one character. */
const SEED_TEXT = '.';

/** How far past a scanned line's last word its cover reaches, in ems of the line's size: a trailing mark's room. */
const TRAILING_REACH = 0.25;
/** How far above and below its baseline a line of added text is taken to reach, in em: a face's ascent and descent, near enough for a centre. */
const ASCENT_EM = 0.8;
const DESCENT_EM = 0.2;

/**
 * THE FRAME A BLOCK IS SET IN ([ADR-0273](../../../docs/DECISIONS/0273-text-set-at-an-angle-is-edited-in-its-own-frame.md)):
 * the turn, slant or flip its text matrix and CTM give its letters, as a linear map of unit length along the line.
 * `null` for upright text, which every page had until ADR-0273 and which this writer lays out as it always did.
 *
 * ## Why the writer is NOT taught to lay out at an angle
 *
 * Every position the writer works out is in user space, from an operator's text matrix times its CTM, and every new
 * object is placed through the inverse of the CTM where it stands (`toBt`). Seen through the frame's inverse, a block set
 * at an angle is upright: an operator's text matrix times its CTM times the inverse is the identity scaled. So the frame
 * is applied ONCE, to the CTMs and the page's marked rules the writer reads, and the layout below is the upright one,
 * untouched; the matrices it writes come out multiplied by the frame, because `toBt` is the inverse of a CTM that already
 * holds the frame's inverse. One coordinate change, not a second layout.
 */
function frameOf(m: Matrix): Matrix | null {
  // THE ONE ANSWER (`textFrameOf`), which the read groups by and the editor draws by, so a block the read offers in a
  // frame is the block this writer lays out in it.
  const frame = textFrameOf(m[0], m[1], m[2], m[3]);
  return frame === null ? null : [frame[0], frame[1], frame[2], frame[3], 0, 0];
}

/** Whether two frames are one, by the same answer's tolerance. */
function sameFrame(a: Matrix, b: Matrix): boolean {
  return sameTextFrame([a[0], a[1], a[2], a[3]], [b[0], b[1], b[2], b[3]]);
}

/**
 * The frame the edit's blocks are set in, from each block's first run's first operator, or `null` where they are
 * upright. Every block of one edit must be in one frame, and every sender keeps it so by one rule, the contract's
 * `oneCommand`: a join or a split names blocks it allows (`neighbourOf`), and a replacement sends one command per group
 * of it (`commandsOf`). An edit that named two frames would be two layouts in one coordinate change, so the refusal here
 * is a guard against a sender that bypasses that rule, which no surface reaches.
 */
function editFrame(ops: readonly ShowOperator[], page: PageRuns, blocks: readonly EditedBlock[]): Matrix | null {
  const byObject = new Map<number, ShowOperator>();
  for (const op of ops) {
    const object = op.object === null ? undefined : page.textObjects[op.object];
    if (object !== undefined) byObject.set(object, op);
  }
  const runs = new Map(page.runs.map((run) => [run.index, run]));
  let found: Matrix | null | undefined;
  for (const block of blocks) {
    const first = block.lines.flat()[0];
    const member = first === undefined ? undefined : runs.get(first)?.members[0];
    const op = member === undefined ? undefined : byObject.get(member);
    if (op === undefined) continue;
    const frame = frameOf(multiply(op.state.matrix, op.state.ctm));
    if (found === undefined) found = frame;
    else if ((found === null) !== (frame === null) || (found !== null && frame !== null && !sameFrame(found, frame))) {
      throw new Refused({ reason: 'transformed', where: 'not-upright' });
    }
  }
  return found ?? null;
}

function write(
  content: Uint8Array,
  fonts: ReadonlyMap<string, PageFont>,
  page: PageRuns,
  blocks: readonly EditedBlock[],
  faces: OperatorFaces | null,
  fit: 'reflow' | 'shrink',
  inserts: readonly PageInsert[],
  arrangeWith: ArrangeContext,
): OperatorEdit {
  const parsed = operatorsAndDecorations(content);
  // THE BLOCK'S FRAME, applied once to what the layout reads (`frameOf`): every CTM and every marked rule, in the frame's
  // inverse. Nothing is read for an upright edit, which is every edit before ADR-0273 and stays byte for byte what it was.
  const frame = editFrame(parsed.operators, page, blocks);
  const unframe = frame === null ? null : inverse(frame);
  if (frame !== null && inserts.length > 0) throw new Refused({ reason: 'transformed', where: 'not-upright' });
  const real =
    unframe === null ? parsed.operators : parsed.operators.map((op) => ({ ...op, state: { ...op.state, ctm: multiply(op.state.ctm, unframe) } }));
  const pageDecorations =
    unframe === null
      ? parsed.decorations
      : parsed.decorations.map((decoration) => {
          const points = decoration.points.map(([x, y]) => apply(unframe, x, y));
          const xs = points.map(([x]) => x);
          const ys = points.map(([, y]) => y);
          return { ...decoration, points, left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys) };
        });
  /** The page's filled shapes in the edit's frame, each with where it is drawn; read when a block first asks. */
  let filled: readonly { readonly start: number; readonly left: number; readonly right: number; readonly bottom: number; readonly top: number }[] | undefined;
  /**
   * The filled shapes drawn AFTER offset `after` that stand across the letters of a line at `baseline`: what would hide a
   * word set there, since a later drawing paints over it. A black bar, whatever its colour says to a person. A bar at least
   * {@link HOLE_EMS} wide and half an em tall, so a rule under a line or a table's cell edge is no bar.
   */
  const drawnOver = (after: number, baseline: number, em: number): { readonly left: number; readonly right: number }[] => {
    filled ??= drawnObjects(content, arrangeWith.kinds)
      .filter((object) => object.kind === 'path' && object.paint !== undefined && FILLS_A_PATH.has(object.paint.op) && object.points.length > 0)
      .map((object) => {
        const points = unframe === null ? object.points : object.points.map(([x, y]) => apply(unframe, x, y));
        const xs = points.map(([x]) => x);
        const ys = points.map(([, y]) => y);
        return { start: object.start, left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys) };
      });
    return filled.filter(
      (box) =>
        box.start > after &&
        box.right - box.left >= HOLE_EMS * em &&
        box.top - box.bottom >= em / 2 &&
        box.bottom < baseline + em / 2 &&
        box.top > baseline + em / 4,
    );
  };
  /**
   * Whether the content sets a clip at all (a `W` or `W*` operator): only then can a clip hide the words a block sets, and
   * only then is the content read again for the windows in force (ADR-0266's correction of 2026-10-25). A false yes costs a
   * read; a false no is impossible, since a clip has no other operator.
   */
  const setsAClip = /(?:^|[\s\])>])W\*?(?=\s)/u.test(new TextDecoder('latin1').decode(content));
  /** The marked decorations that go with old words set again, taken away where they stood (the owner's L2). */
  const decorationsGone = new Set<MarkedDecoration>();
  const objectEnds = textObjectEnds(content);
  const counted = textObjectCount(real);
  if (counted !== page.textObjects.length) {
    throw new Refused({
      reason: 'numbering',
      detail: `the content shows ${String(counted)} text objects and PDFium read ${String(page.textObjects.length)}`,
    });
  }
  // AN ADDED BOX IS AN EDIT OF ONE RUN that is not on the page: an operator made here, after the real ones, standing where
  // the box does and in the box's own size and colour, so the layout that writes every block writes it too (ADR-0188).
  // It is set under the CTM the content ends in, after the `Q`s that close what the content left open.
  const closing = inserts.length > 0 ? contentEnd(content) : undefined;
  const endInverse = closing === undefined ? null : inverse(closing.ctm);
  if (closing !== undefined && endInverse === null) throw new Refused({ reason: 'transformed', where: 'content-end' });
  const tail: number[] = [];
  const syntheticFonts = new Map<ShowOperator, PageFont>();
  const syntheticOps: ShowOperator[] = [];
  const seeds: PageRun[] = [];
  const encoder = new TextEncoder();
  for (const [k, insert] of inserts.entries()) {
    if (closing === undefined || endInverse === null) break;
    const colour = insert.base?.colour;
    const settings: { start: number; end: number }[] = [];
    if (colour !== undefined) {
      const bytes = encoder.encode(`${[colour.r, colour.g, colour.b].map((channel) => num(channel / 255)).join(' ')} rg`);
      settings.push({ start: content.length + tail.length, end: content.length + tail.length + bytes.length });
      tail.push(...bytes);
    }
    const [bx, by] = apply(endInverse, insert.left, insert.baseline);
    const matrix: Matrix = [endInverse[0], endInverse[1], endInverse[2], endInverse[3], bx, by];
    const op: ShowOperator = {
      object: null,
      operator: 'Tj',
      start: content.length,
      end: content.length,
      codes: new Uint8Array(0),
      elements: [],
      state: {
        font: null,
        size: insert.size,
        charSpacing: 0,
        wordSpacing: 0,
        scale: 1,
        leading: 0,
        rise: 0,
        render: 0,
        matrix,
        line: matrix,
        ctm: closing.ctm,
      },
      positionedAt: real.length + k,
      textObject: -1,
      settings,
    };
    syntheticOps.push(op);
    syntheticFonts.set(op, {
      resource: '',
      subtype: '',
      toUnicode: null,
      codeBytes: 1,
      width: () => null,
      draws: () => false,
      face: insert.base?.family ?? null,
      weight: null,
    });
    seeds.push({
      index: -1 - k,
      members: [-1 - k],
      text: SEED_TEXT,
      left: insert.left,
      right: insert.left,
      bottom: insert.baseline - DESCENT_EM * insert.size,
      top: insert.baseline + ASCENT_EM * insert.size,
    });
  }
  const tailBytes = Uint8Array.from(tail);
  /** The bytes of one setting: the content's own, or an added box's, which stand after the content's end. */
  const settingBytes = (setting: { readonly start: number; readonly end: number }): Uint8Array =>
    setting.start >= content.length
      ? tailBytes.subarray(setting.start - content.length, setting.end - content.length)
      : content.subarray(setting.start, setting.end);
  const ops = [...real, ...syntheticOps];
  const indexOf = new Map(ops.map((op, at) => [op, at]));
  /** Each PDFium page object's operator, by its index in `ops`: the k-th text object is `textObjects[k]`. */
  const opAt = new Map<number, number>();
  for (const [at, op] of ops.entries()) {
    const object = op.object === null ? undefined : page.textObjects[op.object];
    if (object !== undefined) opAt.set(object, at);
  }
  const runs = new Map(page.runs.map((run) => [run.index, run]));
  const memberOps = new Set(page.runs.flatMap((run) => run.members.map((member) => opAt.get(member) ?? -1)));
  // THE ADDED BOXES' SEEDS are runs of their own: named by a negative index, which no page object has, and shown by the
  // operator made for them.
  for (const [k, seed] of seeds.entries()) {
    runs.set(seed.index, seed);
    opAt.set(seed.index, real.length + k);
  }

  /**
   * The colour of the words a person sees under a run, or `null` where the run is not over any (ADR-0289, amending ADR-0181
   * Decision 9): every operator of it paints nothing, and the page as drawn shows ink in its box, whatever drew that ink.
   * Words that paint nothing over nothing that shows are text a document keeps for a reader that is not eyes, and stay as
   * invisible as they were (ADR-0179's keep list).
   */
  // NOT IN A FRAME (ADR-0273): the raster is in page space and the runs here in the frame's.
  const inkUnder = (run: PageRun, members: readonly number[]): Rgb | null =>
    frame !== null || members.length === 0 || !members.every((at) => paintsNothingIn(ops[at], fonts))
      ? null
      : (arrangeWith.inkIn([{ left: run.left, bottom: run.bottom, right: run.right, top: run.top }])[0] ?? null);

  const fontOf = (op: ShowOperator): PageFont => {
    const added = syntheticFonts.get(op);
    if (added !== undefined) return added;
    const font = op.state.font === null ? undefined : fonts.get(op.state.font);
    if (font === undefined) throw new Refused({ reason: 'unknown-width', font: op.state.font ?? '' });
    return font;
  };
  const advanceCache = new Map<number, number | null>();
  /** How far operator `at` advances in its text space, or `null` where its font states no width it needs. */
  const advance = (at: number): number | null => {
    if (advanceCache.has(at)) return advanceCache.get(at) ?? null;
    const op = ops[at];
    const name = op?.state.font ?? null;
    const font = name === null ? undefined : fonts.get(name);
    let tx: number | null = null;
    if (op !== undefined && font !== undefined) {
      tx = 0;
      for (const element of op.elements) {
        if (typeof element === 'number') {
          tx -= (element / 1000) * op.state.size * op.state.scale;
          continue;
        }
        const part = advanceOf(font, codesOf(font, element), op.state);
        if (part === null) {
          tx = null;
          break;
        }
        tx += part;
      }
    }
    advanceCache.set(at, tx);
    return tx;
  };
  const needAdvance = (at: number): number => {
    const tx = advance(at);
    if (tx === null) throw new Refused({ reason: 'unknown-width', font: ops[at]?.state.font ?? '' });
    return tx;
  };
  /** Operator `at`'s text matrix where it begins to show, every advance since the matrix was set added. */
  const textMatrix = (at: number): Matrix => {
    const op = ops[at];
    if (op === undefined) throw new Refused({ reason: 'numbering', detail: `no operator ${String(at)}` });
    let tx = 0;
    for (let before = op.positionedAt; before < at; before += 1) tx += needAdvance(before);
    return multiply([1, 0, 0, 1, tx, 0], op.state.matrix);
  };
  /** Its origin in user space, and how one unit of its text space measures along x — upright text only. */
  const placed = (at: number): { readonly x: number; readonly y: number; readonly unit: number; readonly up: number } => {
    const op = ops[at];
    if (op === undefined) throw new Refused({ reason: 'numbering', detail: `no operator ${String(at)}` });
    const m = multiply(textMatrix(at), op.state.ctm);
    if (Math.abs(m[1]) > SAME * Math.abs(m[0]) || Math.abs(m[2]) > SAME * Math.abs(m[3]) || m[0] <= 0 || m[3] <= 0) {
      throw new Refused({ reason: 'transformed', where: 'not-upright' });
    }
    return { x: m[4], y: m[5], unit: m[0], up: m[3] };
  };

  // THE RUNS' BOXES IN THE FRAME (ADR-0273): PDFium's box of a run is in page space and, for a run set at an angle, the
  // upright box AROUND its turned letters, which is wider and taller than the run. In the frame each run is upright, so its
  // box is its own operators' extent: from its first origin to its last advance, an ascent above and a descent below its
  // baseline, the measures the writer already sets an added line by. A run some operator of which is not upright in the
  // frame is text of another frame, never this edit's, and keeps its page box.
  if (frame !== null) {
    for (const [index, run] of runs) {
      const members = run.members.map((member) => opAt.get(member));
      if (members.some((at) => at === undefined)) continue;
      try {
        const extents = (members as number[]).map((at) => {
          const origin = placed(at);
          const size = (ops[at]?.state.size ?? 0) * origin.up;
          return { left: origin.x, right: origin.x + (advance(at) ?? 0) * origin.unit, bottom: origin.y - DESCENT_EM * size, top: origin.y + ASCENT_EM * size };
        });
        runs.set(index, {
          ...run,
          left: Math.min(...extents.map((each) => each.left)),
          right: Math.max(...extents.map((each) => each.right)),
          bottom: Math.min(...extents.map((each) => each.bottom)),
          top: Math.max(...extents.map((each) => each.top)),
        });
      } catch (error) {
        if (!(error instanceof Refused)) throw error;
      }
    }
  }

  /** Whether the block being set stands over words a person sees, so its words are drawn (ADR-0289). Set for each block. */
  let wordsAreSeen = false;
  /**
   * A word in the first of the page's fonts that carries all of it: the source's own, then a sibling (Decision 5). A
   * sibling is the same face by name less its subset tag, and a weight disagrees only where BOTH fonts state one: the
   * committed Chromium print's Type0 body font states none beside its Type 3 heading's 400, of the same face.
   */
  const carrier = (own: PageFont, word: string, drawn: boolean): { readonly font: PageFont; readonly codes: number[] } | null => {
    const siblings = [...fonts.values()]
      .filter(
        (font) =>
          font !== own &&
          own.face !== null &&
          font.face === own.face &&
          (font.weight === null || own.weight === null || font.weight === own.weight),
      )
      .sort((a, b) => (a.resource < b.resource ? -1 : 1));
    // A FONT OF DRAWN LETTERS IS NO FACE FOR A NEW WORD (ADR-0176's correction of 2026-10-25, the owner's font principle):
    // `drawn` is false for a word the run did not already say, and such a word goes to an ordinary face.
    // AND A FONT WHOSE LETTERS PAINT NOTHING IS NO FACE FOR A WORD THAT IS TO BE SEEN (ADR-0289), the page's own word or not.
    for (const font of [own, ...siblings].filter((each) => (drawn || each.subtype !== 'Type3') && !(wordsAreSeen && each.paintsNothing === true))) {
      const codes = font.toUnicode === null ? null : codesFor(font.toUnicode, word);
      if (codes?.every((code) => font.draws(code) && font.width(code) !== null) === true) return { font, codes };
    }
    return null;
  };

  /**
   * `word` in the page's fonts, the longest stretch first, each stretch in the first of `own` and its siblings that
   * carries all of it; `null` where some character is carried by none of them.
   */
  const acrossPageFonts = (own: PageFont, word: string, drawn: boolean): FacePiece[] | null => {
    const characters = Array.from(word);
    const pieces: FacePiece[] = [];
    let at = 0;
    while (at < characters.length) {
      let end = characters.length;
      let hit = carrier(own, characters.slice(at, end).join(''), drawn);
      while (hit === null && end > at + 1) {
        end -= 1;
        hit = carrier(own, characters.slice(at, end).join(''), drawn);
      }
      if (hit === null) return null;
      pieces.push(hit);
      at = end;
    }
    return pieces;
  };

  const emptied = new Set<number>();
  /** The operators a block's rewrite is placed before: their `BT`, one inserted object per block, with what it draws. */
  const insertions: { readonly at: number; readonly text: string; readonly drawn: string }[] = [];
  const written: string[] = [];
  const checked: string[] = [];
  const baselinesOut: { first: number; last: number; lastBefore: number }[] = [];
  const uncarried = new Set<string>();
  /** Whether an arrange carried a block with the plain graphics state, which the page must then hold (ADR-0264). */
  let plain = false;

  /** What an added box is among the blocks: the seed's run, and the box's own base style. */
  const boxes = inserts.map((insert, k) => ({
    insert,
    block: {
      lines: [[-1 - k]],
      soft: [false],
      text: insert.text,
      ...(insert.marks === undefined ? {} : { marks: insert.marks }),
      ...(insert.paragraphs === undefined ? {} : { paragraphs: insert.paragraphs }),
      place: { width: insert.measure },
    } satisfies EditedBlock,
  }));
  /** An added box's `Q`s that close what the content left open: said once, before the first box. */
  let closed = false;
  const jobs: { readonly block: EditedBlock; readonly insert: PageInsert | undefined }[] = [
    ...blocks.map((block) => ({ block, insert: undefined })),
    ...boxes,
  ];
  /**
   * ONLY A WORD THE PAGE ALREADY SAID may be set in a font of drawn letters (ADR-0176's corrections of 2026-10-25), so a
   * line set again keeps its old words' glyphs wherever the layout puts them, and a new word — typed, replaced, corrected
   * or translated — goes to an ordinary face. Within a block that is decided by WHERE each word of the new text came
   * from, the plan's own attribution (`attribute`, below), never by its spelling: `with` typed into a paragraph that says
   * `with` is a typed word (measured on Chromium prints of two faces, 2026-10-29, cloud run 25 item 25c).
   *
   * A JOIN's words come from a block the edit empties, which the block they join has no attribution for: these are
   * those blocks' words, by the font that drew them, compared whole and never across fonts, since a word another font
   * drew is new to this one. A run the loop below cannot place is skipped here, since that loop refuses it by name.
   *
   * **Only a JOIN's, and only in the block it joined** (finding BBBBBBBBB-8, 25c's class): a block emptied is a join's
   * when another block of the edit now ends with its words, as `joinEdits` sends one, and its words count as said only in
   * that block. Every emptied block's words counted everywhere, so a word typed into one block, spelt like a word of a
   * block deleted beside it, was set in the deleted block's drawn font as though the page had said it there.
   */
  const joinedIn = new Map<EditedBlock, Map<PageFont, Set<string>>>();
  // COMPARED WITH EVERY WHITE SPACE REMOVED: where the read infers a space between two runs is not where the sent text
  // has one, so a join of `A second heading…` read as runs `A` and `second heading…` is still a join.
  const squeezed = (text: string): string => text.replace(/\s/gu, '');
  for (const emptied of blocks.filter((each) => each.text === '')) {
    const said = new Map<PageFont, Set<string>>();
    let words = '';
    for (const index of emptied.lines.flat()) {
      const run = runs.get(index);
      if (run === undefined) continue;
      words += squeezed(run.text);
      const at = run.members[0] === undefined ? undefined : opAt.get(run.members[0]);
      const op = at === undefined ? undefined : ops[at];
      const font = op === undefined ? undefined : (syntheticFonts.get(op) ?? (op.state.font === null ? undefined : fonts.get(op.state.font)));
      if (font === undefined) continue;
      const held = said.get(font) ?? new Set<string>();
      for (const word of tokens(run.text)) held.add(word);
      said.set(font, held);
    }
    // THE BLOCK IT JOINED: the one whose new words end with the emptied block's words, in order.
    const joined = words === '' ? undefined : blocks.find((each) => each.text !== '' && squeezed(each.text).endsWith(words));
    if (joined === undefined) continue;
    const into = joinedIn.get(joined) ?? new Map<PageFont, Set<string>>();
    for (const [font, held] of said) into.set(font, new Set([...(into.get(font) ?? []), ...held]));
    joinedIn.set(joined, into);
  }

  for (const { block, insert } of jobs) {
    /** This block's emptied operators: where its inserted object goes is the first of their `BT`s. */
    const own = new Set<number>();
    const lines = block.lines.map((line) =>
      line.map((index) => {
        const run = runs.get(index);
        if (run === undefined) throw new Refused({ reason: 'numbering', detail: `no run ${String(index)} on the page` });
        const members = run.members.map((member) => {
          const at = opAt.get(member);
          if (at === undefined) throw new Refused({ reason: 'numbering', detail: `no operator shows object ${String(member)}` });
          return at;
        });
        const first = members[0];
        const last = members.at(-1);
        if (first === undefined || last === undefined) throw new Refused({ reason: 'numbering', detail: `run ${String(index)} has no objects` });
        const origin = placed(first);
        const end = placed(last);
        const tx = advance(last);
        // THE FURTHER OF INK AND ADVANCE: the right edge a wrap measures against.
        const right = Math.max(run.right, tx === null ? run.right : end.x + tx * end.unit);
        return { run, members, first, last, origin, right };
      }),
    );
    const firstLine = lines[0];
    const firstRun = firstLine?.[0];
    if (firstLine === undefined || firstRun === undefined) continue;
    // A SCAN'S LINES, REDRAWN WHOLE (ADR-0271's correction of 2026-10-26, the owner's answer; ADR-0289's rule for which they
    // are): the operators of every run that paints nothing over words a person sees, which are drawn visible in those words'
    // colour wherever the edit sets them again; the lines holding one, none of whose runs is left as its own operator when
    // the line is set afresh; and the ink of each such run the edit empties, which is covered with the paper that is there.
    const inkOfRuns = lines.map((line) => line.map((run) => inkUnder(run.run, run.members)));
    const scanRuns = inkOfRuns.map((line) => line.map((ink) => ink !== null));
    wordsAreSeen = scanRuns.flat().includes(true);
    const drawnVisible = new Map<ShowOperator | undefined, Rgb>(
      lines.flatMap((line, at) => line.flatMap((run, index) => {
        const ink = inkOfRuns[at]?.[index];
        return ink === null || ink === undefined ? [] : run.members.map((member) => [ops[member], ink] as const);
      })),
    );
    // A SCAN'S WORDS ARE SET AT THEIR LINE'S RECOGNISED SIZE, UNSQUEEZED, once they are to be seen (the owner's rule of
    // 2026-11-19: an edited word uses the closest normal font at the recognised text's size). The recognition layer writes
    // each word in a font whose letters paint nothing and advance one em each, at the word's own box height and squeezed
    // to its box's width (`ocrTextLayer.ts`): a size and a squeeze that describe THAT font. Carried into a face that
    // paints, they drew every word of the line at a size of its own (8.3 pt beside 10.1 pt) and 29 to 56 per cent of its
    // width; measured with them, no line came back into step, so the edit redrew the whole paragraph. Each scan run's
    // operators are measured and drawn with ONE size for their line, and no squeeze.
    //
    // THE LINE'S SIZE: where its words are all set at one size, that one, which is how the recognition layer writes a line
    // since 2026-11-19 (`ocrTextLayer.ts`). Where each word has a size of its own, a layer written before then, which set
    // each word at its own box's height, the line's type size is read from those heights and the words' letters by the
    // one reading of it (`typeSizeOfWords`), and failing that it is their median. Not the words' WIDTHS in the face that
    // draws them: that face is the closest normal one, not the scan's, and matching widths drew a line of 10.5-point text
    // at 8.8 pt; nor the tallest box, which a tilted scan makes taller by its slope.
    const ONE_SIZE = 1.01;
    const setState = new Map<ShowOperator, ShowOperator['state']>();
    /**
     * WHERE EACH WHOLLY SCANNED LINE ENDS as the face that draws it sets it. The block wraps no shorter than the widest of
     * them: its words' boxes are the scan's own font, which no face here matches, so a line that filled the scan's measure
     * came out a fraction of a point too wide in the closest normal face, its last word wrapped, and every line after it
     * moved for an edit that did not reach them (the owner's rule: text nobody touched never moves).
     */
    const faceLineEnds: number[] = [];
    const median = (values: readonly number[]): number => {
      const sorted = values.filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
      return sorted.length === 0 ? 0 : (sorted[Math.floor((sorted.length - 1) / 2)] ?? 0);
    };
    for (const [at, line] of lines.entries()) {
      const scanned = line.filter((_run, index) => scanRuns[at]?.[index] === true);
      if (scanned.length === 0) continue;
      const said = scanned.map((run) => ({ text: run.run.text, height: ops[run.first]?.state.size ?? 0 })).filter((word) => word.height > 0);
      const heights = said.map((word) => word.height);
      const oneSize = heights.length > 0 && Math.max(...heights) <= ONE_SIZE * Math.min(...heights);
      const size = oneSize ? median(heights) : (typeSizeOfWords(said) ?? median(heights));
      for (const run of scanned) {
        for (const member of run.members) {
          const op = ops[member];
          if (op !== undefined) setState.set(op, { ...op.state, size, scale: 1 });
        }
      }
      // THE LINE AS THE FACE THAT DRAWS IT SETS IT: its words at this size, a space of that face between each two.
      const first = line[0];
      if (scanned.length !== line.length || first === undefined || faces === null) continue;
      const widthIn = (text: string, op: ShowOperator): number | null => {
        const pieces = faces.set(text, op, () => null);
        if (pieces === null) return null;
        return pieces.reduce((sum, piece) => sum + (advanceOf(piece.font, piece.codes, { ...op.state, size, scale: 1, charSpacing: 0, wordSpacing: 0 }) ?? 0), 0);
      };
      const firstOp = ops[first.first];
      const space = firstOp === undefined ? null : widthIn(' ', firstOp);
      const words = line.map((run) => {
        const op = ops[run.first];
        return op === undefined ? null : widthIn(run.run.text.trim(), op);
      });
      if (space === null || words.some((width) => width === null)) continue;
      const unit = placed(first.first).unit;
      const set = (words as number[]).reduce((sum, width) => sum + width, 0) + space * (words.length - 1);
      faceLineEnds.push(first.origin.x + set * unit);
    }
    /** The state `op`'s words are measured and set in: a scan's at its line's size, unsqueezed; any other as it stands. */
    const stateOf = (op: ShowOperator): ShowOperator['state'] => setState.get(op) ?? op.state;
    const covers: PageBox[] = [];
    const ctm = ops[firstRun.first]?.state.ctm;
    // ONE INSERTED OBJECT DRAWS EVERY LINE, under the CTM where it stands. A line drawn under another CTM is reproduced
    // exactly inside it: its origin is taken from page space back through that CTM (`toBt` below), and its text matrix
    // carries the rest of the difference (`inStandingSpace` below) — a glyph is placed by its text matrix times its CTM,
    // so the text matrix times its own CTM times the standing one's inverse, under the standing one, is the same
    // placement, and its size, spacing and every operator carried as it was mean what they meant. That covers a
    // translation, as some producers set every line in its own `q 1 0 0 1 x y cm … Q`, and a scale or turn as well.
    // Measured 2026-10-24: one corpus page draws its text under fifteen CTMs at three scales, and every block an edit
    // pushed across them was refused. What one object cannot reproduce is a CLIP the first line is not drawn through,
    // since the object stands where the first line did: that is still refused.
    const members = lines.flatMap((line) => line.flatMap((run) => run.members));
    const sameCtm = (op: ShowOperator | undefined): boolean =>
      op !== undefined && ctm !== undefined && op.state.ctm.every((value, at) => Math.abs(value - (ctm[at] ?? 0)) <= SAME);
    if (!members.every((member) => sameCtm(ops[member]))) {
      const starts = members.map((member) => ops[member]?.start ?? 0);
      // THE ONE RULE for whether two places share a clip (`clipIdentitiesAt`, ADR-0281), which the read groups by too.
      const clips = clipIdentitiesAt(content, arrangeWith.kinds, starts);
      if (clips.some((each) => each !== clips[0])) throw new Refused({ reason: 'transformed', where: 'lines-under-different-ctms' });
    }
    const inkRight = Math.max(...lines.flat().map((run) => run.right), ...faceLineEnds);
    const baselines = lines.map((line) => line[0]?.origin.y ?? 0);
    // WHAT THE PERSON DID TO THE BLOCK AS A WHOLE (ADR-0188): placed, so every line of it is set again under one `cm`, or
    // given a measure, so every paragraph of it is. Either way no line of it is left where it was.
    const blockPlace = block.place;
    const measured = blockPlace?.width !== undefined;
    // AND A BLOCK RECOLOURED WHOLE (ADR-0264 Decision 5) is set again in place, every line carried as it was with its
    // colour set: decided once the plan has said its words are the read's, below.
    // AN ARRANGE carries every line as it was too, to its new place in the drawing order (ADR-0264 Decision 5).
    let replaceAll = movesBlock(blockPlace) || measured || blockPlace?.arrange !== undefined;
    const sourceOf = (run: (typeof firstLine)[number]): ShowOperator => {
      const op = ops[run.first];
      if (op === undefined) throw new Refused({ reason: 'numbering', detail: `no operator ${String(run.first)}` });
      return op;
    };
    const lead = sourceOf(firstRun);
    // THE BLOCK'S PITCH: its first two baselines' gap, or with one line its leading, or 1.2 of its size.
    const pitch =
      (baselines[0] ?? 0) - (baselines[1] ?? Number.NaN) > SAME
        ? (baselines[0] ?? 0) - (baselines[1] ?? 0)
        : (lead.state.leading > 0 ? lead.state.leading : 1.2 * lead.state.size) * firstRun.origin.up;

    const visual: VisualLine[] = [];
    const laid: string[] = [];
    /** The lines whose words this edit sets, each on its own: what MuPDF's reading must hold ({@link OperatorEdit.checked}). */
    const setLines: string[] = [];
    /**
     * The scale the block is set at: 1 for `reflow`, and for `shrink` the largest that ends the block no lower than its
     * old last line did (ADR-0181 Decision 10). Every size, every width and every gap between lines is multiplied by it,
     * so the block is the page's block made smaller as one picture is, and the plan wraps at the width the words then
     * measure.
     */
    let shrink = 1;
    // THE BLOCK AS PARAGRAPHS (ADR-0179): the soft-ended lines are one paragraph, and `planBlock` says which lines stay,
    // which are set again and in which run's state each word is, the PDFium writer's own plan (B3a).
    const soft = lines.map((_, at) => at < lines.length - 1 && block.soft[at] === true);
    /** Each old paragraph, by place: whether every run of every line of it is fixed pitch (`PageRun.fixedPitch`). */
    const fixedParagraphs: boolean[] = [];
    let fixedSoFar = true;
    for (const [at, line] of lines.entries()) {
      // A SCAN'S WORDS ARE NOT CODE: their recognition font says it is fixed-pitch (`/Flags 5`, `ocrTextLayer.ts`), and
      // they are drawn in the face the edit gives them, never in it. Read as code, a recognised paragraph never wrapped:
      // one changed word set all of it as one line past the block's right edge (the guide's scan, 2026-11-19).
      fixedSoFar &&= line.every((run, index) => run.run.fixedPitch === true && scanRuns[at]?.[index] !== true);
      if (soft[at] !== true) {
        fixedParagraphs.push(fixedSoFar);
        fixedSoFar = true;
      }
    }
    /**
     * The stretches a line's words leave empty, wider than {@link HOLE_EMS}: the distance its pen jumps inside an operator's
     * `TJ` or between two operators, read from the same elements {@link advance} walks, and with them what {@link drawnOver}
     * would hide past its words. So the plan keeps every one (`Hole`). From the line's first origin, which is what the row
     * that stands in for the line is set from.
     */
    const ownRuns = new Set(block.lines.flat());
    // A BLOCK THIS EDIT EMPTIES leaves its row: its words have gone, or joined this one (`joinedIn`).
    const goneRuns = new Set(blocks.filter((each) => each.text === '').flatMap((each) => each.lines.flat()));
    const holesOf = (line: (typeof lines)[number]): Hole[] => {
      const start = line[0]?.origin.x ?? 0;
      const gaps: Hole[] = [];
      let pen: number | undefined;
      /** The words' own stretch ends here, or `undefined` where a code's width cannot be read: then no drawing is judged. */
      const walk = (): boolean => {
        for (const member of line.flatMap((run) => run.members)) {
          const op = ops[member];
          const font = op?.state.font === null || op === undefined ? undefined : fonts.get(op.state.font);
          if (op === undefined || font === undefined) return false;
          const origin = placed(member);
          const wide = HOLE_EMS * op.state.size * origin.unit;
          if (pen !== undefined && origin.x - pen > wide) gaps.push({ from: pen - start, to: origin.x - start });
          pen = origin.x;
          for (const element of op.elements) {
            if (typeof element === 'number') {
              const jump = -(element / 1000) * op.state.size * op.state.scale * origin.unit;
              if (jump > wide) gaps.push({ from: pen - start, to: pen + jump - start });
              pen += jump;
              continue;
            }
            const part = advanceOf(font, codesOf(font, element), op.state);
            if (part === null) return false;
            pen += part * origin.unit;
          }
        }
        return true;
      };
      if (!walk() || pen === undefined) return gaps;
      const end = pen - start;
      const lead = line[0];
      const leadOp = lead === undefined ? undefined : ops[lead.first];
      const lastMember = line.at(-1)?.last;
      const lastStart = lastMember === undefined ? undefined : ops[lastMember]?.start;
      if (lead === undefined || leadOp === undefined || lastStart === undefined) return gaps;
      const em = leadOp.state.size * lead.origin.up;
      /** Where the line's words stand: what lies between its gaps. */
      const inked: Hole[] = [];
      let from = 0;
      for (const gap of gaps) {
        inked.push({ from, to: gap.from });
        from = gap.to;
      }
      inked.push({ from, to: end });
      // WHAT A DRAWING COVERS BESIDE THE LINE'S OWN WORDS. Over those words it is no hole: they are the page's, and they are
      // not moved out from under it. A bar that starts over the line's last word and runs on past it still hides what would
      // be set past that word, so its part past the words counts.
      // AND ANOTHER BLOCK'S WORDS ON THE ROW, which is what a redaction applied in the middle of a line leaves: PDFium's read
      // makes two blocks of the words either side of the bar, and a word typed past the bar landed on the second.
      const beside = [...runs.values()].filter(
        (other) =>
          !ownRuns.has(other.index) &&
          !goneRuns.has(other.index) &&
          other.bottom < lead.origin.y + em / 2 &&
          other.top > lead.origin.y + em / 4 &&
          other.left >= start,
      );
      const drawn = [...drawnOver(lastStart, lead.origin.y, em), ...beside].flatMap((box) => {
        let parts: Hole[] = [{ from: box.left - start, to: box.right - start }];
        for (const words of inked) {
          parts = parts.flatMap((part) => [
            ...(part.from < words.from ? [{ from: part.from, to: Math.min(part.to, words.from) }] : []),
            ...(part.to > words.to ? [{ from: Math.max(part.from, words.to), to: part.to }] : []),
          ]);
        }
        return parts.filter((part) => part.to - part.from >= HOLE_EMS * em);
      });
      const holes: Hole[] = [];
      for (const hole of [...gaps, ...drawn].sort((a, b) => a.from - b.from)) {
        const last = holes.at(-1);
        if (last !== undefined && hole.from <= last.to) holes[holes.length - 1] = { from: last.from, to: Math.max(last.to, hole.to) };
        else holes.push(hole);
      }
      return holes;
    };
    // NO HOLES WHERE THE WORDS ARE NOT WHERE THEY WERE: a measure the person gave breaks every line elsewhere, and a block
    // shrunk to fit is a smaller picture of itself, so neither lands a line's words on the line's old stretches.
    const keepsHoles = !measured && fit !== 'shrink';
    const flow: FlowLine[] = lines.map((line, at) => {
      const holes = keepsHoles ? holesOf(line) : [];
      return {
        runs: line.map((run) => ({ id: run.run.index, text: run.run.text })),
        soft: soft[at] === true,
        ...(holes.length === 0 ? {} : { holes }),
      };
    });
    /**
     * WHERE EACH UNIT OF THE NEW WORDS CAME FROM, by the plan's own attribution taken to whole words (`saidUnits`; B3a:
     * the plan calls the same function on the same lines and words), and whether the `length` units from `at` are words
     * the page already said there: each is an old unit, in order and unbroken.
     */
    const from = saidUnits(attribute(flow, block.text));
    const saidAt = (at: number, length: number): boolean => {
      const first = from[at] ?? -1;
      if (first < 0) return false;
      for (let unit = 1; unit < length; unit += 1) if (from[at + unit] !== first + unit) return false;
      return true;
    };
    /**
     * WHERE A LIST ENTRY'S WORDS BEGIN on a line (`listEntryOf`, the rule the editor reads too, the owner's C5): the origin
     * of its first inked glyph after the marker's own, walked through the line's operators by their own advances. Inked
     * characters are counted on both sides, so a space the page draws and one PDFium generated between two objects count
     * alike. `undefined` where the line begins no entry, or where its codes cannot say what they show or how wide they are.
     */
    const wordsStartOf = (line: (typeof lines)[number]): number | undefined => {
      const entry = listEntryOf(line.map((run) => run.run.text).join(''));
      if (entry === undefined) return undefined;
      let marker = entry.markerInk;
      for (const piece of line) {
        for (const member of piece.members) {
          const op = ops[member];
          const font = op?.state.font === null || op === undefined ? undefined : fonts.get(op.state.font);
          if (op === undefined || font?.toUnicode == null) return undefined;
          const origin = placed(member);
          let tx = 0;
          for (const element of op.elements) {
            if (typeof element === 'number') {
              tx -= (element / 1000) * op.state.size * op.state.scale;
              continue;
            }
            for (const code of codesOf(font, element)) {
              const inked = (font.toUnicode.text.get(code) ?? '').trim();
              if (inked !== '' && marker <= 0) return origin.x + tx * origin.unit;
              // IN UTF-16 UNITS, the unit `markerInk` counts in.
              marker -= inked.length;
              const width = advanceOf(font, [code], op.state);
              if (width === null) return undefined;
              tx += width;
            }
          }
        }
      }
      return undefined;
    };
    const extents = lines.map((line) => {
      const textStart = wordsStartOf(line);
      return {
        x0: Math.min(...line.map((run) => run.run.left)),
        x1: Math.max(...line.map((run) => run.run.right)),
        characters: line.reduce((sum, run) => sum + run.run.text.length, 0),
        ...(textStart === undefined ? {} : { textStart }),
      };
    });
    const shape = blockShape(extents, soft);
    /** One character's width across the block: what two of its edges are compared in, the shape's own unit. */
    const unit = characterUnit(extents);
    const spacing = paragraphSpacing(baselines, soft);
    const byId = new Map(lines.flat().map((run) => [run.run.index, run]));
    /**
     * THE MARKED DECORATIONS EACH RUN CARRIES, by the one resolver the read takes (`decorationsOf`), from where its words
     * are before anything moves (the owner's L2). A run set again or carried draws them again where its words go, in their
     * own colour, and its old ones go with its old words; a mark changes them only where it names them, since the editor
     * sends what differs from the run's own look.
     */
    const claimedBy = new Map(
      lines.flat().map((run) => {
        const geometry = { left: run.run.left, right: run.run.right, baseline: run.origin.y, size: sourceOf(run).state.size * run.origin.unit };
        const claimed = pageDecorations.filter((decoration) => Object.keys(decorationsOf(geometry, [decoration])).length > 0);
        return [run.run.index, claimed] as const;
      }),
    );
    const carriesOf = (run: (typeof firstLine)[number]): Carries => {
      const claimed = claimedBy.get(run.run.index) ?? [];
      const colourOf = (kind: DecorationKind): readonly [number, number, number] | undefined => {
        const found = claimed.find((decoration) => decoration.kind === kind);
        return found === undefined ? undefined : [found.colour.r, found.colour.g, found.colour.b];
      };
      return { under: colourOf('under'), through: colourOf('through'), behind: colourOf('behind') };
    };
    // WHERE A LINE SET AFRESH STARTS: the origin of the line that keeps the paragraph's left edge, since the shape's edge
    // is where ink begins and an operator is placed by its origin.
    const blockLeft = Math.min(...lines.map((line) => line[0]?.origin.x ?? 0));
    // A MEASURE THE PERSON GAVE is the measure, from the block's own left edge (the PDFium writer's rule). A BLOCK OF ONE
    // LINE wraps where the editor laid it out to, its column's edge or the page's margin (`oneLineReach`, `reach`), never
    // at its own old end: a tight box wrapped on its first added letter (the owner's test of milestone 1).
    const reach = lines.length === 1 && blockPlace?.reach !== undefined ? Math.max(inkRight, blockPlace.reach) : inkRight;
    const blockRight = blockPlace?.width !== undefined ? blockLeft + blockPlace.width : reach;
    const restOrigin = Math.min(...(lines.length > 1 ? lines.slice(1) : lines).map((line) => line[0]?.origin.x ?? 0));
    // EACH OLD PARAGRAPH'S OWN EDGES (ADR-0179's correction of 2026-10-24), the editor's own reading of the same lines
    // (`paragraphEdges`), so a bulleted item and the plain paragraph after it in one block are each set from their own left.
    // In ink for comparing a line's start, and in origins for placing one, since an operator is placed by its origin: the
    // leftmost origin of the paragraph's lines after its first, or its one line's origin less the indent it takes.
    const edges = paragraphEdges(extents, soft);
    const paragraphOrigins: number[] = [];
    {
      let from = 0;
      for (let at = 0; at < lines.length; at += 1) {
        if (at < lines.length - 1 && soft[at] === true) continue;
        const origins = lines.slice(from, at + 1).map((line) => line[0]?.origin.x ?? 0);
        const [head = 0, ...rest] = origins;
        paragraphOrigins.push(rest.length > 0 ? Math.min(...rest) : head - (edges[paragraphOrigins.length]?.firstIndent ?? 0));
        from = at + 1;
      }
    }

    /** Empties a run's operators, and the inkless spaces PDFium joined into it that no run holds. */
    const empty = (members: readonly number[]): void => {
      // AN ADDED BOX'S SEED IS NO OPERATOR OF THE PAGE, so it has nothing to empty.
      for (const member of members) if (member < real.length) own.add(member);
    };
    /** The operators from `from` to `to` that are a space no run holds: the one rule for what a line's edit removes or carries. */
    const spacesBetween = (from: number, to: number): number[] => {
      const found: number[] = [];
      for (let at = from; at <= to; at += 1) {
        const op = ops[at];
        if (op === undefined || memberOps.has(at) || op.codes.length === 0) continue;
        const font = op.state.font === null ? undefined : fonts.get(op.state.font);
        const text = font?.toUnicode === null || font === undefined ? null : codesOf(font, op.codes).map((code) => font.toUnicode?.text.get(code) ?? '\u0000');
        // ONLY A SPACE: anything else no run holds is not this edit's to remove.
        if (text?.every((character) => /^\s$/u.test(character)) === true) found.push(at);
      }
      return found;
    };
    const emptyBetween = (from: number, to: number): void => {
      for (const at of spacesBetween(from, to)) own.add(at);
    };

    /**
     * The pieces that draw `token` set in `source`'s state, or `null` where nothing can. A WORD THE PAGE CANNOT CARRY goes
     * to the resolver's face or the box, where the caller gave faces (ADR-0177); without them, or where they set nothing,
     * its letters are named and the edit is refused. Asked once per word and state, since a face set is a decision the
     * caller records: the plan measures a word and the layout writes it, and both must hear the same answer.
     */
    const answers = new Map<string, readonly FacePiece[] | null>();
    /**
     * A SPACE IN AN ADDED BOX is its face's own space glyph, where the face has one (item 17): every word of a box comes
     * from a face, since the box's own font is a stand-in that draws nothing, so a space answered with no pieces made each
     * word a segment of its own at its own `Tm`, with nothing between them but distance. A second reader then read the
     * line by the gaps ("W1   at   85"), and a phrase search could miss it. Set in the face, the space is a glyph in the
     * words' own font and the line joins into one run (`layOut`).
     *
     * ONLY THERE. A space between words a page's own font draws stays a gap where that font carries none, so a page's
     * words that were separate pieces stay as they were, and are never moved by a face's space width; and no face is
     * named for it, so a space is never what refuses an edit.
     */
    const addedSpace = (source: ShowOperator, restyle: Restyle | undefined): readonly FacePiece[] => {
      if (!syntheticFonts.has(source)) return [];
      const faced = faces?.set(TAB_GAP, source, () => null, restyle) ?? null;
      return faced !== null && faced.length === 1 ? faced : [];
    };
    /**
     * The page's font of the family a mark names, at the weight and slant the word is to have: asked of `own`'s where the
     * mark does not say. `undefined` where the page holds no such font; a font of drawn letters is no answer.
     */
    const pageFontOfFamily = (restyle: Restyle, own: PageFont): PageFont | undefined => {
      const family = compactName(restyle.family ?? '');
      const boldOf = (font: PageFont): boolean => /bold|black|heavy/iu.test(font.face ?? '') || statedBold(font);
      const italicOf = (font: PageFont): boolean => /italic|oblique/iu.test(font.face ?? '');
      const bold = restyle.bold ?? boldOf(own);
      const italic = restyle.italic ?? italicOf(own);
      return [...fonts.values()]
        .filter((font) => font.subtype !== 'Type3' && compactName(font.face ?? '').startsWith(family) && boldOf(font) === bold && italicOf(font) === italic)
        .sort((a, b) => (a.resource < b.resource ? -1 : 1))[0];
    };
    /** @param said whether the page already said this word here (`saidAt`): only then may a drawn font set it. */
    const piecesOf = (source: ShowOperator, token: string, restyle: Restyle | undefined, said: boolean): readonly FacePiece[] | null => {
      const font = fontOf(source);
      const drawn = token === ' ' || said || (joinedIn.get(block)?.get(font)?.has(token) ?? false);
      const key = `${String(indexOf.get(source))}|${JSON.stringify(restyle ?? null)}|${String(drawn)}|${token}`;
      if (answers.has(key)) return answers.get(key) ?? null;
      // THE FAMILY A PERSON CHOSE, WHERE THE PAGE HOLDS IT: its own font is that family's look, and the resolver's nearest
      // face is not, so choosing the page's Helvetica over a word a face had set gave the same face back and changed nothing.
      const chosen = restyle?.family === undefined ? undefined : pageFontOfFamily(restyle, font);
      // A RESTYLED WORD is not looked for in the run's own font: only white space is, which has no style to be wrong in.
      const found = restyle !== undefined && token !== ' ' ? (chosen === undefined ? null : carrier(chosen, token, drawn)) : carrier(font, token, drawn);
      // A WORD NO ONE PAGE FONT CARRIES, set across them in the longest stretches each carries (ADR-0176's correction of
      // 2026-10-19, later): a letter typed before a full stop Chromium drew in a subset holding only `.`.
      const across = found !== null || (restyle !== undefined && chosen === undefined) || token === ' ' ? null : acrossPageFonts(chosen ?? font, token, drawn);
      /**
       * The page's font the person chose, letter by letter: a subset holds only the letters its page used, and a face sets
       * a word whole, so asked as a word, `now` where the subset has no `w` stayed in the face and the choice changed nothing.
       * Each stretch that font holds goes in it, and only the letters it lacks go to the face the choice resolves to.
       */
      const lettersOfChosen = (held: PageFont): readonly FacePiece[] | null => {
        const out: FacePiece[] = [];
        let lacking = '';
        const flush = (): boolean => {
          if (lacking === '') return true;
          const set = faces?.set(lacking, source, () => null, restyle) ?? null;
          if (set === null) return false;
          out.push(...set);
          lacking = '';
          return true;
        };
        for (const letter of Array.from(token)) {
          const hit = carrier(held, letter, drawn);
          if (hit === null) {
            lacking += letter;
            continue;
          }
          if (!flush()) return null;
          const last = out.at(-1);
          if (last?.font === hit.font) out[out.length - 1] = { ...last, codes: [...last.codes, ...hit.codes] };
          else out.push(hit);
        }
        return flush() ? out : null;
      };
      const pieces: readonly FacePiece[] | null =
        found !== null
          ? [found]
          : token === ' '
            ? addedSpace(source, restyle)
            : (across ??
              (chosen === undefined
                ? (faces?.set(token, source, restyle === undefined ? (stretch) => carrier(font, stretch, drawn) : () => null, restyle) ?? null)
                : lettersOfChosen(chosen)));
      if (pieces === null) {
        const before = uncarried.size;
        for (const character of token) if (restyle !== undefined || carrier(font, character, drawn) === null) uncarried.add(character);
        // NEVER DROPPED UNSAID: a word that yields no pieces names its characters, so the edit is refused by name or the
        // caller gives it a face, and its words cannot vanish with nothing reported.
        if (uncarried.size === before) for (const character of token) uncarried.add(character);
      }
      answers.set(key, pieces);
      return pieces;
    };
    /**
     * The glyph a tab's marked gap stands on (ADR-0228 Decision 2): the run's own space where its font draws one, else a
     * face's. `piecesOf` answers a space no page font carries with NO piece, since a space between words is a gap and
     * needs none; a tab's mark does — `/ActualText` names the text of the glyphs inside it, and with none inside, the tab
     * is gone from the saved words. Measured 2026-10-25 on the text walk's sample, whose Helvetica holds no code for a
     * space: every tab typed there was written as a gap with no mark (step 11, 0 marks). Where no face is given either,
     * the tab is named as a character the edit needs a face for, so the caller gives it one and it is never dropped
     * unsaid.
     *
     * AND A RUN OF SPACES' MARK, for the same reason: two spaces typed in a font with no space were two gaps with no mark,
     * which a text page reads as one space (measured 2026-10-27, the catalogue's TrueType subset page).
     */
    const gapGlyphOf = (source: ShowOperator, restyle: Restyle | undefined, gap: '\t' | ' '): FacePiece | undefined => {
      const own = piecesOf(source, TAB_GAP, restyle, true);
      if (own !== null && own.length === 1) return own[0];
      const key = `${String(indexOf.get(source))}|${JSON.stringify(restyle ?? null)}|gap`;
      if (answers.has(key)) {
        const known = answers.get(key)?.[0];
        if (known === undefined) uncarried.add(gap);
        return known;
      }
      const faced = faces?.set(TAB_GAP, source, () => null, restyle) ?? null;
      const piece = faced !== null && faced.length === 1 ? faced[0] : undefined;
      if (piece === undefined) uncarried.add(gap);
      answers.set(key, piece === undefined ? null : [piece]);
      return piece;
    };
    /** What a mark makes of the words of run `run`: the face it asks, the size it ends at, and where it sits. */
    const markStyle = (run: (typeof firstLine)[number], mark: number) => {
      const set: BlockMarkSet = block.marks?.[mark]?.set ?? {};
      const source = sourceOf(run);
      const font = fontOf(source);
      const unit = placed(run.first).unit;
      const sizePt = stateOf(source).size * unit;
      const restyle: Restyle | undefined =
        set.bold === undefined && set.italic === undefined && set.family === undefined
          ? undefined
          : {
              ...(set.bold === undefined ? {} : { bold: set.bold }),
              ...(set.italic === undefined ? {} : { italic: set.italic }),
              ...(set.family === undefined ? {} : { family: set.family }),
            };
      const size = set.size ?? sizePt;
      const factor = (size / Math.max(sizePt, 0.01)) * (set.rise === undefined ? 1 : RISE_SCALE);
      const rise =
        set.rise === 'superscript' ? SUPERSCRIPT_RISE * size : set.rise === 'subscript' ? -SUBSCRIPT_DROP * size : 0;
      // CHARACTER SPACING IN USER SPACE, at the size the words are drawn: the wire's fraction of that size.
      const spacing = (set.spacing ?? 0) * size * (set.rise === undefined ? 1 : RISE_SCALE);
      return { set, source, font, sizePt, restyle, size, factor, rise, spacing };
    };
    const changes = (runId: number, mark: number): boolean => {
      const run = byId.get(runId) ?? firstRun;
      const { set, font, sizePt } = markStyle(run, mark);
      // A DECORATION A MARK NAMES differs from what the words carry, put on or taken off (the owner's L2).
      const carries = carriesOf(run);
      const decorated = decoratedBy(set, carries);
      const undecorated = decoratedBy(undefined, carries);
      if (
        decorated.underline !== undecorated.underline ||
        decorated.strike !== undecorated.strike ||
        JSON.stringify(decorated.highlight) !== JSON.stringify(undecorated.highlight)
      ) {
        return true;
      }
      // WHAT A PAGE'S OPERATORS DO NOT SAY — its slant, its colour — a mark that names is a change.
      return (
        (set.bold !== undefined && set.bold !== (faces?.isBold(font) ?? statedBold(font))) ||
        // ITALIC EITHER WAY, against the slant the editor showed: off an italic word was read as no change, and ignored.
        (set.italic !== undefined && set.italic !== (run.run.italic === true)) ||
        (set.size !== undefined && Math.abs(set.size - sizePt) > 0.05) ||
        set.colour !== undefined ||
        (set.family !== undefined && !(font.face ?? '').toLowerCase().includes(set.family.toLowerCase())) ||
        (set.spacing !== undefined && set.spacing !== 0) ||
        set.rise !== undefined
      );
    };
    // AN ADDED BOX'S OWN LOOK is every word's, under the marks over it: its family, weight and slant go to the face the
    // resolver picks, as a mark's do (the PDFium writer seeds the box's object with them).
    const base = insert?.base;
    const insertBase: Restyle | undefined =
      base === undefined || (base.bold === undefined && base.italic === undefined && base.family === undefined)
        ? undefined
        : {
            ...(base.bold === undefined ? {} : { bold: base.bold }),
            ...(base.italic === undefined ? {} : { italic: base.italic }),
            ...(base.family === undefined ? {} : { family: base.family }),
          };
    const restyleOf = (marked: ReturnType<typeof markStyle> | undefined): Restyle | undefined =>
      insertBase === undefined ? marked?.restyle : marked?.restyle === undefined ? insertBase : { ...insertBase, ...marked.restyle };
    /** How far the pen moves for `pieces` in `source`'s state: a space no font carries moves it by a nominal space. */
    const pieceWidths =(source: ShowOperator, pieces: readonly FacePiece[], unit: number): number[] =>
      pieces.map((piece) => (advanceOf(piece.font, piece.codes, stateOf(source)) ?? 0) * unit);
    const widthOfPieces = (source: ShowOperator, pieces: readonly FacePiece[], unit: number): number => {
      const state = stateOf(source);
      return pieces.length === 0
        ? (SPACE_EM * state.size + state.charSpacing + state.wordSpacing) * state.scale * unit
        : pieceWidths(source, pieces, unit).reduce((total, each) => total + each, 0);
    };
    /** How wide `text` is when it is set in the state of run `id`, from `at` in the new words: the plan's one question. */
    const measure: Measure = (id, mark, text, at) => {
      const run = byId.get(id) ?? firstRun;
      const source = sourceOf(run);
      const marked = mark === NO_MARK ? undefined : markStyle(run, mark);
      const unit = placed(run.first).unit * (marked?.factor ?? 1) * shrink;
      let offset = at;
      let sum = 0;
      for (const token of tokens(text)) {
        const here = offset;
        offset += token.length;
        // A TAB IS AT MOST A WHOLE STOP, the PDFium writer's rule: where it ends depends on where it starts.
        if (token === '\t') {
          sum += TAB_STOP;
          continue;
        }
        const pieces = piecesOf(source, token, restyleOf(marked), saidAt(here, token.length));
        if (pieces !== null) sum += widthOfPieces(source, pieces, unit);
      }
      return sum + spacedBy(text.replace(/\t/gu, ''), (marked?.spacing ?? 0) * shrink);
    };

    /**
     * Lays out `words` set in `source`'s state from `x` on `line`, answering where it ended. `marked` is the mark that
     * styles them, where one does: its face, its size and rise, its colour, its drawings and its spacing. `perSpace` is
     * what a justified line adds after each space (ADR-0228 Decision 1). `startsAt` is where `words` start in the new words, as
     * the plan measured them (`saidAt`), or `'said'` for an old line's own words set again, every one of them the page's.
     */
    const layOut = (
      source: ShowOperator,
      words: string,
      x: number,
      line: VisualLine,
      marked: ReturnType<typeof markStyle> | undefined,
      perSpace: number,
      carries: Carries,
      startsAt: number | 'said',
    ): number => {
      const unit = placed(indexOf.get(source) ?? -1).unit * (marked?.factor ?? 1) * shrink;
      // NO SPACING NOR STRETCH IN A JOINED RIGHT-TO-LEFT SCRIPT, the measure's own rule (`spacedBy`).
      const spacing = spaceable(words) ? (marked?.spacing ?? 0) * shrink : 0;
      const stretch = spaceable(words) ? perSpace : 0;
      const decorated = decoratedBy(marked?.set, carries);
      const style: SegmentStyle | undefined =
        marked === undefined && shrink === 1 && !decorated.underline && !decorated.strike && decorated.highlight === undefined
          ? undefined
          : {
              colour: marked?.set.colour === undefined ? undefined : [marked.set.colour.r, marked.set.colour.g, marked.set.colour.b],
              factor: (marked?.factor ?? 1) * shrink,
              rise: (marked?.rise ?? 0) * shrink,
              ...decorated,
              spacing,
            };
      let cursor = x;
      const typed = tokens(words);
      let offset = startsAt === 'said' ? 0 : startsAt;
      for (const [index, token] of typed.entries()) {
        const said = startsAt === 'said' || saidAt(offset, token.length);
        offset += token.length;
        // A SPACE IN A RUN OF TWO OR MORE goes into a segment of the run's spaces alone, marked as exactly them (ADR-0228's
        // correction of 2026-10-16): joined to the words, a text page reads the run as one space.
        const inRun = token === ' ' && (typed[index - 1] === ' ' || typed[index + 1] === ' ');
        // A TAB IS A MARKED GAP (ADR-0228 Decision 2): a space shown as a segment of its own, which the emission wraps in
        // `/Span <</ActualText (tab)>>`, and the next words at the next stop from the block's left edge. A font with no
        // space draws nothing there, and the gap is still the stop's.
        if (token === '\t') {
          const piece = gapGlyphOf(source, restyleOf(marked), '\t');
          if (piece !== undefined) {
            faces?.drawn([piece]);
            line.segments.push({ source, font: piece.font, codes: [...piece.codes], text: '\t', x: cursor, style, actual: '\t' });
          }
          cursor = nextTabStop(cursor, blockLeft);
          continue;
        }
        const own = piecesOf(source, token, restyleOf(marked), said);
        if (own === null) continue;
        if (inRun && own.length === 0) {
          // A SPACE OF A RUN THAT NO FONT HERE DRAWS stands on a face's space (`gapGlyphOf`), so the run's mark holds
          // glyphs to name; the pen still moves by what the measure counted, so no word lands elsewhere than planned.
          const gap = gapGlyphOf(source, restyleOf(marked), ' ');
          if (gap !== undefined) {
            faces?.drawn([gap]);
            const last = line.segments.at(-1);
            if (typed[index - 1] === ' ' && last?.actual !== undefined && last.actual !== '\t' && last.source === source && last.font === gap.font) {
              last.codes.push(...gap.codes);
              line.segments[line.segments.length - 1] = { ...last, text: `${last.text} `, actual: `${last.actual} ` };
            } else {
              line.segments.push({ source, font: gap.font, codes: [...gap.codes], text: ' ', x: cursor, style, actual: ' ' });
            }
          }
          cursor += widthOfPieces(source, own, unit) + spacedBy(token, spacing) + stretch;
          continue;
        }
        faces?.drawn(own);
        const pieces = own.flatMap(joinedApart);
        const widths = pieceWidths(source, pieces, unit);
        const width = widthOfPieces(source, pieces, unit);
        // EACH PIECE'S TEXT, the word's characters its codes show, so the segments still spell the word.
        const texts = pieces.length === 1 ? [token] : pieceTexts(pieces, token);
        let at = cursor;
        for (const [k, piece] of pieces.entries()) {
          const text = texts[k] ?? '';
          const last = line.segments.at(-1);
          // A JOINED-LETTER GLYPH SAYS ITS LETTERS: where the codes read otherwise than the letters they were chosen for
          // (`lettersOf`), the piece is a segment of its own marked with them, as the print marked it, so both engines
          // read the word as it was.
          const reads = readsAs(piece);
          if (!inRun && reads !== null && reads !== text) {
            line.segments.push({ source, font: piece.font, codes: [...piece.codes], text, x: at, style, actual: text });
            at += (widths[k] ?? 0) + spacing * piece.codes.length;
            continue;
          }
          // ONE SEGMENT for words that follow on in one font and state: a glyph's advance places the next exactly there.
          // A RUN'S SPACE JOINS ONLY ITS RUN, and words join only words.
          const joins = inRun ? last?.actual !== undefined && last.actual !== '\t' : last?.actual === undefined;
          if (
            joins &&
            last?.verbatim === undefined &&
            last?.source === source &&
            last.font === piece.font &&
            last.style === style &&
            Math.abs(last.x + segmentWidth(last) - at) <= SAME
          ) {
            last.codes.push(...piece.codes);
            line.segments[line.segments.length - 1] = {
              ...last,
              text: last.text + text,
              ...(inRun ? { actual: `${last.actual ?? ''}${text}` } : {}),
            };
          } else {
            line.segments.push({ source, font: piece.font, codes: [...piece.codes], text, x: at, style, ...(inRun ? { actual: text } : {}) });
          }
          // `Tc` MOVES THE PEN AFTER EVERY CODE SHOWN, so the spacing is the codes' count's.
          at += (widths[k] ?? 0) + spacing * piece.codes.length;
        }
        // A SPACE NO FONT CARRIES is no code, and still takes its spacing, as the measure counts it; a justified line's
        // space then moves the pen on, which starts the next word in a segment of its own at its own `Tm`.
        cursor += width + (pieces.length === 0 ? spacedBy(token, spacing) : spacing * pieces.reduce((sum, piece) => sum + piece.codes.length, 0));
        if (token === ' ') cursor += stretch;
      }
      return cursor;
    };
    const segmentWidth = (segment: Segment): number =>
      (advanceOf(segment.font, segment.codes, stateOf(segment.source)) ?? 0) *
        placed(indexOf.get(segment.source) ?? -1).unit *
        (segment.style?.factor ?? 1) +
      (segment.style?.spacing ?? 0) * segment.codes.length;
    /**
     * Carries `line`'s operators to the block's new place as they are, `dy` lower than they stood, each an object of its
     * own at the origin it was drawn from: its codes, its kerning and its font are the page's. False where one cannot be
     * (a quote operator, whose move depends on the line the operator before it left, or a font the page lacks), and the
     * line's words are then set again.
     */
    /**
     * `line`'s operators as they can be carried, each with its place and font, the spaces between its runs among them, in
     * the order they stood; `null` where one cannot be (a quote operator, whose move depends on the line the operator
     * before it left, or a font the page lacks).
     */
    const carriedOf = (
      line: typeof firstLine,
    ): { readonly op: ShowOperator; readonly at: number; readonly font: PageFont; readonly run: (typeof firstLine)[number] }[] | null => {
      const carried: { readonly op: ShowOperator; readonly at: number; readonly font: PageFont; readonly run: (typeof firstLine)[number] }[] = [];
      for (const run of line) {
        for (const member of run.members) {
          const op = ops[member];
          const font = fonts.get(op?.state.font ?? '');
          if (op === undefined || font === undefined || (op.operator !== 'Tj' && op.operator !== 'TJ')) return null;
          // CARRIED, ITS EMPTY LETTERS WOULD STILL PAINT NOTHING (ADR-0289), so a line that is to be seen is set again.
          if (wordsAreSeen && font.paintsNothing === true) return null;
          carried.push({ op, at: member, font, run });
        }
      }
      // THE SPACES BETWEEN ITS RUNS GO WITH IT, drawn glyphs that no run holds: left behind they would be emptied with the
      // line, and a reader would find the words run together where the page had them apart.
      const first = Math.min(...line.map((run) => run.first));
      const last = Math.max(...line.map((run) => run.last));
      for (const at of spacesBetween(first, last)) {
        const op = ops[at];
        const font = fonts.get(op?.state.font ?? '');
        const run = line.find((candidate) => candidate.first <= at && at <= candidate.last) ?? line[0];
        if (op === undefined || font === undefined || run === undefined || (op.operator !== 'Tj' && op.operator !== 'TJ')) return null;
        carried.push({ op, at, font, run });
      }
      // IN THE ORDER THEY STOOD: a reader that takes the page in content order reads the spaces where the words were.
      return carried.sort((a, b) => a.at - b.at);
    };
    const replay = (line: (typeof firstLine), dy: number): boolean => {
      const carried = carriedOf(line);
      if (carried === null) return false;
      // A BLOCK RECOLOURED WHOLE carries its colour on every operator (ADR-0264 Decision 5), and every run the decorations
      // its words carry (the owner's L2); nothing else about it changes. One look per run, so its operators join.
      const looks = new Map<number, SegmentStyle | undefined>();
      const lookOf = (run: (typeof firstLine)[number]): SegmentStyle | undefined => {
        if (looks.has(run.run.index)) return looks.get(run.run.index);
        const decorated = decoratedBy(undefined, carriesOf(run));
        const look: SegmentStyle | undefined =
          carriedColour === undefined && !decorated.underline && !decorated.strike && decorated.highlight === undefined
            ? undefined
            : { colour: carriedColour, factor: 1, rise: 0, ...decorated, spacing: 0 };
        looks.set(run.run.index, look);
        return look;
      };
      /** The marked sequences already said: one `/ActualText` stands for all its operators, so it is said once. */
      const saidSequences = new Set<number>();
      for (const { op, at, font, run } of carried) {
        const style = lookOf(run);
        const origin = placed(at);
        const shown = op.elements.map((element) => (typeof element === 'number' ? num(element) : hexOfBytes(element)));
        const codes = codesOf(font, op.codes);
        // AN OPERATOR SHOWN UNDER AN `/ActualText` is carried under it, as the page marked it (a joined-letter glyph, its
        // letters): its first operator says the text, and any other of the same sequence says nothing, so the words read
        // as they did. Carried bare, `fi` read as U+FB01 (cloud run 25, item 25b).
        const marked = op.actualText;
        const actual = marked === undefined ? undefined : saidSequences.has(marked.start) ? '' : marked.text;
        if (marked !== undefined) saidSequences.add(marked.start);
        visual.push({
          baseline: origin.y + dy,
          // THE OPERATOR'S OWN INK IS ITS RUN'S, which is what a turn's centre is worked out from.
          extent: { left: run.run.left, right: run.run.right },
          segments: [
            {
              source: op,
              font,
              codes,
              // THE WORDS AS THE STRUCTURAL READ-BACK READS THEM: a font with no ToUnicode shows one unknown character.
              text:
                actual ?? (font.toUnicode === null ? '\u0000' : codes.map((code) => font.toUnicode?.text.get(code) ?? '\u0000').join('')),
              x: origin.x,
              style,
              verbatim: op.operator === 'TJ' ? `[${shown.join(' ')}] TJ` : `${shown.join(' ')} Tj`,
              ...(actual === undefined ? {} : { actual }),
            },
          ],
        });
      }
      return true;
    };

    // HOW EACH PARAGRAPH IS SET: the block's shape with what the person set over it (ADR-0180 Decision 2), as the PDFium
    // writer reads it. Edges are origins here, since an operator is placed by where its glyph is drawn from. A left-aligned
    // block's paragraph takes the edges of the old paragraph it is set in (`shapedBy`, the planner's), as the editor draws it.
    const settings = new Map((block.paragraphs ?? []).map((setting) => [setting.paragraph, setting]));
    const setFor = (place: number, shapedBy: number): { align: Alignment | 'justify'; leftEdge: number; first: number; centre: number } => {
      const given = settings.get(place);
      const align = given?.align ?? shape.align;
      const own = shape.align === 'left' ? { left: paragraphOrigins[shapedBy], first: edges[shapedBy]?.firstIndent } : { left: undefined, first: undefined };
      const leftEdge = given?.leftIndent === undefined ? (own.left ?? restOrigin) : blockLeft + given.leftIndent;
      const first = given?.firstIndent ?? (given?.leftIndent === undefined ? (own.first ?? shape.firstIndent) : 0);
      const centre = given?.align === undefined && shape.align === 'center' ? shape.centre : (leftEdge + blockRight) / 2;
      return { align, leftEdge, first, centre };
    };
    const limits = (place: number, shapedBy: number): { first: number; rest: number } => {
      // CODE IS NOT A WRAPPED PARAGRAPH (ADR-0096's correction of 2026-10-25): one set wholly in a fixed-pitch face widens
      // past the block, as the editor draws it, and a command that grows stays one line.
      if (fixedParagraphs[shapedBy] === true) return { first: Number.POSITIVE_INFINITY, rest: Number.POSITIVE_INFINITY };
      const set = setFor(place, shapedBy);
      if (set.align === 'center') {
        const across = Math.max(1, 2 * Math.min(blockRight - set.centre, set.centre - set.leftEdge));
        return { first: across, rest: across };
      }
      if (set.align === 'right') {
        const across = Math.max(1, blockRight - set.leftEdge);
        return { first: across, rest: across };
      }
      return { first: Math.max(1, blockRight - (set.leftEdge + set.first)), rest: Math.max(1, blockRight - set.leftEdge) };
    };
    const text = block.text.replace(/\r\n?/gu, '\n');
    const forced = new Set([
      ...(block.paragraphs ?? [])
        .filter(
          (setting) =>
            (setting.align !== undefined && setting.align !== shape.align) ||
            (setting.leftIndent !== undefined && Math.abs(blockLeft + setting.leftIndent - restOrigin) > 0.5) ||
            (setting.firstIndent !== undefined && Math.abs(setting.firstIndent - shape.firstIndent) > 0.5) ||
            (setting.lineSpacing !== undefined && Math.abs(setting.lineSpacing - 1) > 0.01) ||
            (setting.spaceBefore !== undefined && setting.spaceBefore > 0.5) ||
            (setting.spaceAfter !== undefined && setting.spaceAfter > 0.5),
        )
        .map((setting) => setting.paragraph),
      // SPACE AFTER A PARAGRAPH is the gap above the next one's first line, so the paragraph after it is set again too.
      ...(block.paragraphs ?? [])
        .filter((setting) => setting.spaceAfter !== undefined && setting.spaceAfter > 0.5)
        .map((setting) => setting.paragraph + 1),
      // A NEW MEASURE SETS EVERY PARAGRAPH AGAIN, words or not: the lines the old measure broke are not the lines the new
      // one does.
      ...(measured ? Array.from({ length: text.split('\n').length }, (_, paragraph) => paragraph) : []),
    ]);
    const marked = { marks: (block.marks ?? []).map(({ from, to }) => ({ from, to })), changes, forced };
    // A WHOLE-BLOCK COLOUR is planned as no change to the words, so the plan says whether they are the read's.
    // A PLACE THAT ONLY SAYS HOW FAR A ONE-LINE BLOCK MAY REACH moves nothing, so it is no place here.
    const colour = !placesAtAll(block.place) && fit === 'reflow' && (block.paragraphs?.length ?? 0) === 0 ? wholeColour(block) : undefined;
    let formatting = colour === undefined ? marked : { marks: [], changes: (): boolean => false, forced };
    const oldGap = (line: number): number => (baselines[line - 1] ?? 0) - (baselines[line] ?? 0);
    /**
     * Where each row's baseline falls at `scale`: the first where the block's first line was, and each after it a gap
     * lower. THE GAP ABOVE A LINE is the person's own where they set the paragraph's spacing, else the gap the line it
     * stands in had, else the block's pitch (and its paragraph spacing where it opens a paragraph); at a scale below 1 it
     * is that much smaller. The ONE place a row's baseline is worked out, asked by the fit as well as the layout (B3a).
     */
    const rowTargets = (rows: readonly Row[], scale: number): number[] => {
      const targets: number[] = [];
      let above = baselines[0] ?? 0;
      for (const [at, row] of rows.entries()) {
        const given = row.kind === 'new' ? settings.get(row.paragraph) : undefined;
        // THE SPACE AFTER THE PARAGRAPH ABOVE, added to this one's space before, the PDFium writer's rule (ADR-0228).
        const afterAbove = row.kind === 'new' && row.first && at > 0 ? settings.get(row.paragraph - 1)?.spaceAfter : undefined;
        const between = (given?.spaceBefore ?? (afterAbove === undefined ? spacing : 0)) + (afterAbove ?? 0);
        const spaced = given?.lineSpacing !== undefined || given?.spaceBefore !== undefined || afterAbove !== undefined;
        const gap =
          row.kind === 'old'
            ? oldGap(row.line)
            : row.kind === 'blank'
              ? pitch + (row.opens ? spacing : 0)
              : spaced
                ? pitch * (given?.lineSpacing ?? 1) + (row.first && at > 0 ? between : 0)
                : row.replaces > 0
                  ? oldGap(row.replaces)
                  : pitch + (row.opens ? spacing : 0);
        above = at === 0 ? (baselines[0] ?? 0) : above - gap * scale;
        targets.push(above);
      }
      return targets;
    };
    const planAt = (scale: number): BlockPlan => {
      shrink = scale;
      return planBlock(flow, text, measure, limits, formatting);
    };
    // A BLOCK FITS when its last line sits no lower than its old last line did (a baseline, not a bounding box: a
    // descender is not a line), which is the PDFium writer's own rule, and its bounds and steps are the same ones.
    if (fit === 'shrink') {
      shrink = largestFit((scale) => (rowTargets(planAt(scale).rows, scale).at(-1) ?? 0) >= (baselines.at(-1) ?? 0) - SAME);
    }
    let plan = planAt(shrink);
    /**
     * The colour every line of the block is carried in, as it was (ADR-0264 Decision 5): a block whose words are the read's,
     * every row one of its own lines, and every line one this writer can carry. Otherwise the mark is a mark, laid out as
     * any other: a line that cannot be carried would otherwise lose the colour it was asked for.
     */
    let carriedColour: readonly [number, number, number] | undefined;
    if (colour !== undefined) {
      const unchanged = plan.rows.length === lines.length && plan.rows.every((row, at) => row.kind === 'old' && row.line === at);
      if (unchanged && lines.every((line) => carriedOf(line) !== null)) {
        carriedColour = colour;
        replaceAll = true;
      } else {
        formatting = marked;
        plan = planAt(shrink);
      }
    }
    const targets = rowTargets(plan.rows, shrink);

    /** The old lines the plan keeps exactly as they are: their operators are not touched. */
    const kept = new Set<number>();
    /** How many leading runs of an old line a line set afresh leaves untouched. */
    const keptRuns = new Map<number, number>();
    let previous = baselines[0] ?? 0;
    for (const [at, row] of plan.rows.entries()) {
      const given = row.kind === 'new' ? settings.get(row.paragraph) : undefined;
      const target = targets[at] ?? previous;
      previous = target;
      if (row.kind === 'blank') {
        laid.push('');
        continue;
      }
      if (row.kind === 'old') {
        const line = lines[row.line];
        if (line === undefined) continue;
        const text = line.map((run) => run.run.text).join('');
        // A LINE THAT DID NOT MOVE is not touched.
        if (shrink === 1 && !replaceAll && Math.abs(target - (baselines[row.line] ?? 0)) <= SAME) {
          kept.add(row.line);
          laid.push(text);
          continue;
        }
        // A LINE AN EARLIER WRAP MOVED DOWN, and every line of a block placed or given a measure, is carried as it is,
        // operator by operator at its new place, so its glyphs, kerning and fonts are the page's and only its position
        // changes (ADR-0188; ADR-0266 Decision 1, the owner's *only their positions change, never their text or fonts*).
        if (shrink === 1 && replay(line, target - (baselines[row.line] ?? 0))) {
          laid.push(text);
          continue;
        }
        // ONLY A LINE THAT CANNOT BE CARRIED is set again whole at its new baseline, keeping the gap each run had to the one
        // before it.
        const placedLine: VisualLine = { baseline: target, segments: [] };
        visual.push(placedLine);
        let cursor = line[0]?.origin.x ?? 0;
        let previousEnd: number | null = null;
        for (const [index, run] of line.entries()) {
          if (previousEnd !== null) cursor += (run.origin.x - previousEnd) * shrink;
          // A TRAILING SPACE OF A RUN WITH A RUN AFTER IT is the gap that run keeps.
          const words = index === line.length - 1 ? run.run.text : run.run.text.replace(/ +$/u, '');
          cursor = layOut(sourceOf(run), words, cursor, placedLine, undefined, 0, carriesOf(run), 'said');
          previousEnd = run.right;
        }
        laid.push(text);
        setLines.push(asAnotherReaderMay(text, placedLine));
        continue;
      }
      // A LINE SET AFRESH, one run of words after another in each run's own state, aligned as the block's paragraphs are.
      const replaced = row.replaces >= 0 ? lines[row.replaces] : undefined;
      // THE RUNS BEFORE THE FIRST ONE THE EDIT NAMES KEEP THEIR OPERATORS, as they always have: where the line stands
      // where it did and is set from its left, each leading piece that is exactly an old run is that run, untouched.
      // At least one old run is set again, which is where the rest of the line begins.
      let untouched = 0;
      const set = setFor(row.paragraph, row.shapedBy);
      // A LINE SET AFRESH STARTS WHERE ITS PARAGRAPH SETS IT, which is where the editor draws it — its first line at the
      // indent, every other at the left edge — and where the plan measured its width from. The line it replaces keeps its
      // own start only where that start IS that place: its ink's left agrees with the paragraph's edge, in the shape's own
      // terms and unit (`agree`, `paragraphShape.ts`). Measured 2026-10-24 in the owner's document 12: a paragraph's second
      // line stood 19.2 pt right of the edge, was refilled to the 82.87 pt the edge allows, and was drawn from its own start,
      // ending 17.4 pt past the block's right.
      const inkStart = extents[row.replaces]?.x0;
      const edge = shape.align === 'left' ? edges[row.shapedBy] : undefined;
      const inkEdge = edge === undefined ? shape.left + (row.first ? shape.firstIndent : 0) : edge.left + (row.first ? edge.firstIndent : 0);
      const startsWhereSet = replaced !== undefined && inkStart !== undefined && agree([inkStart, inkEdge], unit);
      const keepsItsLine = given?.leftIndent === undefined && given?.firstIndent === undefined && startsWhereSet;
      const onAScan = scanRuns[row.replaces]?.includes(true) === true;
      if (shrink === 1 && !replaceAll && !onAScan && replaced !== undefined && set.align === 'left' && keepsItsLine && Math.abs(target - (baselines[row.replaces] ?? 0)) <= SAME) {
        while (untouched < replaced.length - 1) {
          const piece = row.pieces[untouched];
          const run = replaced[untouched];
          if (piece?.run !== run?.run.index || piece?.text !== run?.run.text || piece?.mark !== NO_MARK) break;
          untouched += 1;
        }
        keptRuns.set(row.replaces, untouched);
      }
      // WORDS ADDED AFTER A LINE'S LAST RUN LEAVE THAT RUN'S OPERATORS ALONE, so it keeps its own kerning: set again, a line whose
      // words nobody touched lost its `TJ` numbers for one space typed at its end (303 pixels on one row of a corpus file). Only
      // what is new is written, from where the run's pen stopped. Also the words that wrapped here from below it.
      const lastRun = replaced?.[untouched];
      const lastPiece = row.pieces[untouched];
      const addedTo =
        keptRuns.get(row.replaces) === untouched &&
        replaced !== undefined &&
        untouched === replaced.length - 1 &&
        lastRun !== undefined &&
        lastPiece?.mark === NO_MARK &&
        lastPiece.run === lastRun.run.index &&
        lastPiece.standsAt === undefined &&
        lastPiece.text.length > lastRun.run.text.length &&
        lastPiece.text.startsWith(lastRun.run.text);
      if (addedTo) keptRuns.set(row.replaces, untouched + 1);
      const penOf = (run: typeof lastRun): number | undefined => {
        if (run === undefined) return undefined;
        const end = placed(run.last);
        const tx = advance(run.last);
        return tx === null ? run.right : end.x + tx * end.unit;
      };
      const x = addedTo
        ? (penOf(lastRun) ?? restOrigin)
        : set.align === 'center'
          ? set.centre - row.width / 2
          : set.align === 'right'
            ? blockRight - row.width
            : replaced !== undefined && keepsItsLine
              ? (replaced[untouched]?.origin.x ?? restOrigin)
              : set.leftEdge + (row.first ? set.first : 0);
      const placedLine: VisualLine = { baseline: target, segments: [] };
      visual.push(placedLine);
      // A JUSTIFIED PARAGRAPH'S WRAPPED LINE widens its spaces to the measure, capped as the PDFium writer caps it; its last
      // line is not stretched (ADR-0228 Decision 1).
      const setting: readonly (typeof row.pieces)[number][] =
        addedTo
          ? [
              { ...lastPiece, text: lastPiece.text.slice(lastRun.run.text.length), at: lastPiece.at + lastRun.run.text.length },
              ...row.pieces.slice(untouched + 1),
            ]
          : row.pieces.slice(untouched);
      const spaces =
        set.align === 'justify' && !row.last
          ? setting.reduce(
              (sum, piece, at) =>
                sum +
                (spaceable(piece.text)
                  ? Array.from(at === setting.length - 1 ? piece.text.trimEnd() : piece.text).filter((each) => each === ' ').length
                  : 0),
              0,
            )
          : 0;
      const smallest = Math.min(
        ...setting.map((piece) => {
          const run = byId.get(piece.run) ?? firstRun;
          return sourceOf(run).state.size * placed(run.first).unit * shrink;
        }),
      );
      const perSpace = spaces === 0 ? 0 : Math.max(0, Math.min((blockRight - x - row.width) / spaces, JUSTIFY_CAP * smallest));
      let cursor = x;
      // WHAT A HOLE'S PLACE IS MEASURED FROM: the line it was read from, wherever this row's own first words begin.
      const lineStart = replaced !== undefined && keepsItsLine ? (replaced[0]?.origin.x ?? x) : x;
      for (const piece of setting) {
        const run = byId.get(piece.run) ?? firstRun;
        if (piece.standsAt !== undefined) cursor = Math.max(cursor, lineStart + piece.standsAt);
        cursor = layOut(
          sourceOf(run),
          piece.text,
          cursor,
          placedLine,
          piece.mark === NO_MARK ? undefined : markStyle(run, piece.mark),
          perSpace,
          carriesOf(run),
          piece.at,
        );
      }
      laid.push(row.pieces.map((piece) => piece.text).join(''));
      // ONLY WHITE SPACE ADDED draws nothing a reader could be asked to find.
      const setWords = setting.map((piece) => piece.text).join('');
      if (setWords.trim() !== '') setLines.push(asAnotherReaderMay(setWords, placedLine));
    }
    // EVERY OLD LINE THE PLAN DID NOT KEEP is emptied from its first run that was set again: a line set afresh stands in
    // for it, or the person removed it.
    // ITS OLD DECORATIONS GO WITH IT, drawn again above where its words now are; one a run left untouched also carries
    // stays, since taking it away would take it from words nobody set again.
    const staying = new Set<MarkedDecoration>();
    const going = new Set<MarkedDecoration>();
    for (const [at, line] of lines.entries()) {
      const from = kept.has(at) ? line.length : (keptRuns.get(at) ?? 0);
      for (const [index, run] of line.entries()) for (const decoration of claimedBy.get(run.run.index) ?? []) (index < from ? staying : going).add(decoration);
      if (kept.has(at)) continue;
      // A SCANNED WORD'S COVER REACHES ACROSS TO THE NEXT WORD SET AGAIN, and the line's last a quarter of its size past its
      // end: the gap between two words of a line set again is that line's own, and a recogniser's box can stop short of a
      // word's trailing punctuation, which touches none of the letters the cover grows through. On the guide's scan a
      // comma and a full stop 3 pt past their words' boxes stayed on the page under the new words (2026-11-19).
      const coveredAt = line.flatMap((run, index) => (index >= from && scanRuns[at]?.[index] === true ? [run] : []));
      const byLeft = [...coveredAt].sort((a, b) => a.run.left - b.run.left);
      for (const [index, run] of line.entries()) {
        if (index < from) continue;
        empty(run.members);
        if (scanRuns[at]?.[index] !== true) continue;
        const next = byLeft[byLeft.indexOf(run) + 1];
        const op = ops[run.first];
        const quarter = op === undefined ? 0 : TRAILING_REACH * stateOf(op).size * run.origin.unit;
        covers.push({ left: run.run.left, bottom: run.run.bottom, right: next === undefined ? run.run.right + quarter : Math.max(run.run.right, next.run.left), top: run.run.top });
      }
      // EVERY RUN KEPT, words added after them: nothing of the line is emptied, its spaces between runs among it.
      if (from < line.length) emptyBetween(line[from]?.first ?? 0, line.at(-1)?.last ?? -1);
    }
    for (const decoration of going) if (!staying.has(decoration)) decorationsGone.add(decoration);
    const lastLine = lines.at(-1) ?? firstLine;
    const lastRun = lastLine.at(-1) ?? firstRun;
    if (uncarried.size > 0) continue;
    for (const at of own) emptied.add(at);
    written.push(laid.join('\n'));
    checked.push(...setLines);
    baselinesOut.push({ first: baselines[0] ?? 0, last: previous, lastBefore: baselines.at(-1) ?? 0 });

    const segments = visual.flatMap((line) => line.segments.map((segment) => ({ ...segment, baseline: line.baseline })));
    // WHAT THE CODES SHOW, which the structural read-back reads them as: a tab's segment means a tab and draws its gap
    // (W9; read as the tab it stood for, every tab edit on this writer was refused as not reading as what it drew).
    const drawnWords = segments.map((segment) => (segment.actual === '\t' ? TAB_GAP : segment.text)).join('');
    // NOTHING TO DRAW is nothing to insert, unless a scan's old words were taken away: their ink is still covered.
    if (segments.length === 0 && covers.length === 0) continue;
    // THE CTM WHERE THE NEW OBJECT STANDS, which every position below is converted into: an arranged block is carried with
    // its first line's state (`contentCarry.ts`); lines only added go after the last run's text object; anything else goes
    // at the first text object it empties. These are one CTM while a block's lines share one; where they differ by a
    // translation (above), the first line's would set every line the edit writes off by the difference.
    const standsAt =
      blockPlace?.arrange !== undefined
        ? firstRun.first
        : own.size === 0
          ? lastRun.last
          : [...own].reduce((best, at) => ((ops[at]?.textObject ?? 0) < (ops[best]?.textObject ?? 0) ? at : best));
    const here = ops[standsAt]?.state.ctm;
    const toBt = here === undefined ? null : inverse(here);
    if (toBt === null || here === undefined) throw new Refused({ reason: 'transformed', where: 'singular-ctm' });
    /**
     * An operator's text matrix (its scale, turn and skew) for drawing it under `here`: its own, where it was drawn under
     * `here` too, and else its own times its CTM times `here`'s inverse, which places every glyph where its own CTM did.
     */
    const inStandingSpace = (op: ShowOperator): Matrix => {
      const { matrix, ctm: own } = op.state;
      if (own.every((value, at) => Math.abs(value - (here[at] ?? 0)) <= SAME)) return matrix;
      return multiply(multiply([matrix[0], matrix[1], matrix[2], matrix[3], 0, 0], own), toBt);
    };
    const decoder = new TextDecoder('latin1');
    // THE BLOCK PLACED (ADR-0188): one `cm` in front of the object, which is the placement in the space the words are
    // written in, so it moves, scales and turns every line of the block, the ones carried as they were and the ones set
    // afresh, as the one thing the block is. The placement is worked out in user space, as the PDFium writer works it out:
    // scaled about the block's top left, turned about the centre of what that leaves, then moved. (A turn is about a
    // centre and no other placement needs one, so the extent is worked out only for a turn.)
    let cm: Matrix | null = null;
    if (blockPlace !== undefined && movesBlock(blockPlace)) {
      const anchor = { x: Math.min(...lines.flat().map((run) => run.run.left)), y: Math.max(...lines.flat().map((run) => run.run.top)) };
      let centre = anchor;
      if ((blockPlace.rotate ?? 0) !== 0) {
        const pointSize = lead.state.size * firstRun.origin.up;
        const above = Math.max(ASCENT_EM * pointSize, ...lines.flat().map((run) => run.run.top - run.origin.y));
        const below = Math.max(DESCENT_EM * pointSize, ...lines.flat().map((run) => run.origin.y - run.run.bottom));
        const reaches = visual.map((line) => ({
          left: line.extent?.left ?? Math.min(...line.segments.map((segment) => segment.x)),
          right: line.extent?.right ?? Math.max(...line.segments.map((segment) => segment.x + segmentWidth(segment))),
          top: line.baseline + above,
          bottom: line.baseline - below,
        }));
        centre = {
          x: (Math.min(...reaches.map((reach) => reach.left)) + Math.max(...reaches.map((reach) => reach.right))) / 2,
          y: (Math.min(...reaches.map((reach) => reach.bottom)) + Math.max(...reaches.map((reach) => reach.top))) / 2,
        };
      }
      cm = multiply(multiply(here, placementMatrix(blockPlace, anchor, centre)), toBt);
    }
    const parts = cm === null ? ['q BT'] : ['q', `${cm.map(num).join(' ')} cm`, 'BT'];
    /** An instruction's settings as bytes, to tell whether two operators were drawn under the same ones. */
    const settingsKey = (op: ShowOperator): string => op.settings.map((setting) => `${String(setting.start)}:${String(setting.end)}`).join(',');
    let replayed: ShowOperator | null = null;
    let font: string | null = null;
    let fontSize = 0;
    /** Whether the fill colour in force is a mark's, so the next segment starts from the source's own again. */
    let tinted = false;
    /** The `Tr` this writer last said, or `null` while the source's own settings are what is in force. */
    let modeSaid: number | null = null;
    /**
     * Each decoration of the block as stretches of one kind and colour on one line, in user space: a rule under or through
     * words is drawn after the text object, a highlight BEFORE it, so the words are over it.
     */
    const stretches: { readonly kind: DecorationKind; readonly colour: readonly number[]; readonly baseline: number; readonly left: number; right: number; readonly bottom: number; readonly top: number }[] = [];
    /** The stretch of each kind the last segment drew, which the next continues where it is the same. */
    const open = new Map<DecorationKind, (typeof stretches)[number]>();
    /**
     * The `Tc` this writer last said, or `null` while it has said none and the page's own is in force. Once said it is
     * said again wherever it differs from what the next segment needs: a source's settings replayed need not name a `Tc`,
     * so a mark's spacing would otherwise carry on into the words after it, the fill colour's reason (`tinted`).
     */
    let said: number | null = null;
    let scaleSaid: number | null = null;
    for (const segment of segments) {
      const style = segment.style;
      if (segment.source !== replayed || tinted) {
        // OPERATORS CARRIED AS THEY WERE under the same settings as the one before say them once.
        const sameAsBefore =
          !tinted && segment.verbatim !== undefined && replayed !== null && settingsKey(segment.source) === settingsKey(replayed);
        if (!sameAsBefore) {
          const settings = segment.source.settings.map((setting) => decoder.decode(settingBytes(setting)));
          parts.push(...settings);
          // A PAGE THAT NEVER SET A FILL COLOUR draws in the default, which is black; leaving a mark's colour in force would
          // paint every word after it in that colour, so the default is said where the source says nothing.
          if (tinted && !settings.some((setting) => /(^|\s)(g|rg|k|sc|scn)(\s|$)/u.test(setting))) parts.push('0 g');
          font = segment.source.state.font;
          fontSize = segment.source.state.size;
          if (settings.some((setting) => /(^|\s)Tr(\s|$)/u.test(setting))) modeSaid = null;
          if (settings.some((setting) => /(^|\s)Tz(\s|$)/u.test(setting))) scaleSaid = null;
        }
        replayed = segment.source;
        tinted = false;
      }
      // A SCAN'S WORDS SET AGAIN ARE DRAWN, in fill mode, where the source's own settings paint them invisibly; and a
      // segment after them from text that is not a scan's goes back to the source's own mode. AND A WORD OF A FONT WHOSE
      // LETTERS PAINT NOTHING over nothing that shows, set in another font, is set invisibly: its run painted nothing, and
      // words nobody can see do not become words everybody can (ADR-0289).
      const seen = drawnVisible.get(segment.source);
      const staysUnseen = seen === undefined && segment.font.paintsNothing !== true && segment.source.state.font !== null && fonts.get(segment.source.state.font)?.paintsNothing === true;
      const mode = seen !== undefined ? 0 : staysUnseen ? 3 : segment.source.state.render;
      if (mode !== (modeSaid ?? segment.source.state.render)) {
        parts.push(`${String(mode)} Tr`);
        modeSaid = mode;
      }
      // THE COLOUR OF THE WORDS A PERSON SEES (ADR-0289), where the person chose none: what the content has in force there
      // is one no letter of it ever showed.
      const colour = style?.colour ?? (seen === undefined ? undefined : [seen.r, seen.g, seen.b]);
      if (colour !== undefined) {
        parts.push(`${colour.map((channel) => num(channel / 255)).join(' ')} rg`);
        tinted = true;
      }
      // A SCAN'S WORD drawn visible UNSQUEEZED, where its source's settings squeezed it for the font that paints nothing
      // (`stateOf`); and any segment after one goes back to its own source's squeeze. `scaleSaid` is the squeeze this
      // object last said that its source's settings did not, so a page that never squeezed says nothing new.
      const drawnState = stateOf(segment.source);
      const wantedScale = drawnState.scale;
      if (scaleSaid !== null ? Math.abs(scaleSaid - wantedScale) > 1e-6 : Math.abs(segment.source.state.scale - wantedScale) > 1e-6) {
        parts.push(`${num(wantedScale * 100)} Tz`);
        scaleSaid = Math.abs(segment.source.state.scale - wantedScale) > 1e-6 ? wantedScale : null;
      }
      const size = drawnState.size * (style?.factor ?? 1);
      if (segment.font.resource !== font || Math.abs(size - fontSize) > SAME) {
        parts.push(`${pdfName(segment.font.resource)} ${num(size)} Tf`);
        font = segment.font.resource;
        fontSize = size;
      }
      // CHARACTER SPACING AS `Tc`, in the unscaled text space `Tc` is stated in: the user-space spacing over the units one
      // text-space unit is on the page, on top of the source's own (ADR-0228 Decision 1).
      const unit = placed(indexOf.get(segment.source) ?? -1).unit;
      const wanted = segment.source.state.charSpacing + (style?.spacing === undefined || style.spacing === 0 || unit === 0 ? 0 : style.spacing / unit);
      if ((said !== null || wanted !== segment.source.state.charSpacing) && (said === null || Math.abs(said - wanted) > 1e-6)) {
        parts.push(`${num(wanted)} Tc`);
        said = wanted;
      }
      const [a, b, c, d] = inStandingSpace(segment.source);
      const raised = segment.baseline + (style?.rise ?? 0);
      const [e, f] = apply(toBt, segment.x, raised);
      const shown = `${[a, b, c, d, e, f].map(num).join(' ')} Tm ${segment.verbatim ?? `${hexOf(segment.font, segment.codes)} Tj`}`;
      // A MARKED GAP SAYS WHAT IT IS: marked content around its spaces, its text the tab or the spaces in UTF-16 (ADR-0228
      // Decision 2 and its correction of 2026-10-16).
      parts.push(segment.actual === undefined ? shown : `/Span <</ActualText ${actualTextString(segment.actual)}>> BDC ${shown} EMC`);
      // THE RULES: this thick, under the baseline and through the words, in the words' colour where a mark set one and else
      // black — the page's own fill is not something its operators can be asked; a rule the words already carried keeps its
      // own colour. The highlight in its own colour. Each in the ONE band its kind is drawn in (`decorationBand`, B3a).
      const pointSize = drawnState.size * unit * (style === undefined || style.factor === 0 ? 1 : style.factor);
      const ink = (carried: readonly [number, number, number] | undefined): readonly number[] => style?.colour ?? carried ?? [0, 0, 0];
      const decorations: Partial<Record<DecorationKind, readonly number[]>> = {
        ...(style?.underline === true ? { under: ink(style.underInk) } : {}),
        ...(style?.strike === true ? { through: ink(style.throughInk) } : {}),
        ...(style?.highlight === undefined ? {} : { behind: style.highlight }),
      };
      for (const kind of DECORATION_KINDS) {
        const colour = decorations[kind];
        if (colour === undefined) {
          open.delete(kind);
          continue;
        }
        const { bottom, top } = decorationBand(kind, raised, pointSize);
        const right = segment.x + segmentWidth(segment);
        // ONE STRETCH ACROSS THE GAPS BETWEEN DECORATED WORDS, as the editor draws it: a space no font carries moves the pen
        // and is no segment, and a rule per segment left the page's underline broken at every space (the walk's L2).
        const going = open.get(kind);
        if (
          going?.baseline === segment.baseline &&
          going.colour.join() === colour.join() &&
          Math.abs(going.bottom - bottom) <= SAME &&
          Math.abs(going.top - top) <= SAME &&
          segment.x >= going.right - SAME
        ) {
          going.right = right;
          continue;
        }
        const stretch = { kind, colour, baseline: segment.baseline, left: segment.x, right, bottom, top };
        stretches.push(stretch);
        open.set(kind, stretch);
      }
    }
    /**
     * A stretch as a rectangle in the space the words are written in, MARKED AS WHAT IT IS (`markDecorations.ts`): an
     * artifact of its kind, as the PDFium writer marks one, so a later read gives it back to these words and a later edit
     * takes it away with them (the owner's L2).
     */
    const drawnStretch = (stretch: (typeof stretches)[number]): string => {
      const fill = `${stretch.colour.map((channel) => num(channel / 255)).join(' ')} rg`;
      const open = `${pdfName(DECORATION_TAG)} <<${pdfName(DECORATION_KEY)} (${stretch.kind})>> BDC q`;
      // IN A FRAME (ADR-0273) the rule is a rectangle of the frame, which `toBt` turns, slants or flips: two of its corners
      // through `toBt` would make the upright box around them, a flat rule under turned words. So the rectangle is said in
      // the frame and `toBt` once in front of it, which is the exact shape. Upright, `toBt` keeps the axes, and the rule
      // is the box it always was, byte for byte.
      if (frame !== null) {
        const box = [stretch.left, stretch.bottom, stretch.right - stretch.left, stretch.top - stretch.bottom].map(num).join(' ');
        return `${open} ${toBt.map(num).join(' ')} cm ${fill} ${box} re f Q EMC`;
      }
      const [x0, y0] = apply(toBt, stretch.left, stretch.bottom);
      const [x1, y1] = apply(toBt, stretch.right, stretch.top);
      const box = [Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)].map(num).join(' ');
      return `${open} ${fill} ${box} re f Q EMC`;
    };
    const rules = stretches.filter((stretch) => stretch.kind !== 'behind').map(drawnStretch);
    const behind = stretches.filter((stretch) => stretch.kind === 'behind').map(drawnStretch);
    parts.push(...(rules.length === 0 ? ['ET Q\n'] : ['ET', ...rules, 'Q\n']));
    // THE COLOURS BEHIND go between the `q` (and the placement's `cm`) and the `BT`, so they are drawn first.
    if (behind.length > 0) {
      if (cm === null) parts.splice(0, 1, 'q', ...behind, 'BT');
      else parts.splice(2, 0, ...behind);
    }
    // THE PAPER OVER A SCAN'S OLD INK (ADR-0187, ADR-0271's correction of 2026-10-26) goes first of all, straight after the
    // `q`: over the picture, which is drawn before these words, under any highlight and the words, and before a
    // placement's `cm`, since it covers where the old words were and not where the block is put. In the page's own fill.
    if (covers.length > 0) {
      // THE PAPER IS THE PAGE'S, sampled and drawn in page space: under a frame (ADR-0273) the covers are in the frame's
      // space and `toBt` reads the frame, so both are taken back to the page's first. Only a scan's words are covered, and
      // `pictures` reads none in a frame, so a framed edit reaches here with none; the rule is said where it is used.
      const inPage = (box: PageBox): PageBox => {
        if (frame === null) return box;
        const corners = [apply(frame, box.left, box.bottom), apply(frame, box.right, box.bottom), apply(frame, box.left, box.top), apply(frame, box.right, box.top)];
        return {
          left: Math.min(...corners.map(([x]) => x)),
          right: Math.max(...corners.map(([x]) => x)),
          bottom: Math.min(...corners.map(([, y]) => y)),
          top: Math.max(...corners.map(([, y]) => y)),
        };
      };
      const drawBack = frame === null ? toBt : inverse(multiply(here, frame));
      if (drawBack === null) throw new Refused({ reason: 'transformed', where: 'singular-ctm' });
      const papers = arrangeWith.paper(covers.map(inPage)).flatMap((cells) =>
        cells.map(({ box, colour }) => {
          const [x0, y0] = apply(drawBack, box.left, box.bottom);
          const [x1, y1] = apply(drawBack, box.right, box.top);
          const rect = [Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)].map(num).join(' ');
          return `q ${[colour.r, colour.g, colour.b].map((channel) => num(channel / 255)).join(' ')} rg ${rect} re f Q`;
        }),
      );
      if (parts[0] === 'q BT') parts.splice(0, 1, 'q', ...papers, 'BT');
      else parts.splice(1, 0, ...papers);
    }
    // AN ARRANGED BLOCK goes just past the object it was arranged past (ADR-0264 Decision 5): after its unit going forward,
    // before it going backward, inside a `q … Q` that carries the state its first line was drawn under there
    // (`contentCarry.ts`, the drawn object's own carry). Its operators are emptied where they stood, as a placement's are.
    const arrangement = blockPlace?.arrange;
    if (arrangement !== undefined) {
      const members = lines.flat().flatMap((run) => run.members);
      const first = Math.min(...members.map((at) => ops[at]?.start ?? Number.POSITIVE_INFINITY));
      const last = Math.max(...members.map((at) => ops[at]?.end ?? Number.NEGATIVE_INFINITY));
      const layout = contentLayout(content, arrangeWith.kinds);
      const span = neighbourSpan(layout, arrangement.past);
      if (span === undefined) throw new Refused({ reason: 'numbering', detail: `the page holds no ${arrangement.past.kind} the arrange names` });
      const unit = layout.unitOf(span);
      const forward = arrangement.to === 'forward';
      // THE NEIGHBOUR IS ON THE SIDE THE ARRANGE GOES, or holds the block in its own text object: past it either way.
      if (forward ? unit.end < last : unit.start > first) {
        throw new Refused({ reason: 'numbering', detail: `the ${arrangement.past.kind} named is not ${forward ? 'after' : 'before'} the block` });
      }
      const at = forward ? unit.end : unit.start;
      const [one, two] = contentLayout(content, arrangeWith.kinds, forward ? [first, at] : [at, first]).states;
      const from = forward ? one : two;
      const to = forward ? two : one;
      if (from === undefined || to === undefined) throw new Error('the content pass answered no state at an offset it was asked for');
      const runs = lines.flat().map((run) => run.run);
      const box = {
        left: Math.min(...runs.map((run) => run.left)),
        bottom: Math.min(...runs.map((run) => run.bottom)),
        right: Math.max(...runs.map((run) => run.right)),
        top: Math.max(...runs.map((run) => run.top)),
      };
      const carry = carried(content, from, to, box, arrangeWith.plainState);
      if (carry === 'cropped') throw new Refused({ reason: 'cropped' });
      plain ||= carry.plain;
      insertions.push({ at, text: `\n${carry.before}${parts.join('\n')}${carry.after}`, drawn: drawnWords });
      continue;
    }
    /**
     * WHERE THE PAGE'S OWN CLIP WOULD HIDE THE LINES (ADR-0266's correction of 2026-10-25): `text` placed at `at`, or, where
     * a clip window in force there does not hold the lines' box, past the end of the outermost such window, carrying the
     * state there and the windows that do hold it — never the one that would hide the words. A placed block's box is its
     * placement's, which this does not work out, so it is placed as before.
     */
    const pastHidingClip = (at: number, text: string): { readonly at: number; readonly text: string } => {
      if (cm !== null || visual.length === 0 || !setsAClip) return { at, text };
      const extents = visual.map((line) => {
        const size = Math.max(...line.segments.map((segment) => stateOf(segment.source).size * placed(indexOf.get(segment.source) ?? -1).unit * (segment.style?.factor ?? 1)));
        return {
          left: Math.min(...line.segments.map((segment) => segment.x)),
          right: Math.max(...line.segments.map((segment) => segment.x + segmentWidth(segment))),
          bottom: line.baseline - DESCENT_EM * size,
          top: line.baseline + ASCENT_EM * size,
        };
      });
      const box = {
        left: Math.min(...extents.map((each) => each.left)),
        bottom: Math.min(...extents.map((each) => each.bottom)),
        right: Math.max(...extents.map((each) => each.right)),
        top: Math.max(...extents.map((each) => each.top)),
      };
      const [here] = contentLayout(content, arrangeWith.kinds, [at]).states;
      const hiding = here?.windows.find((window) => !holds(window, box));
      // A WINDOW NEVER CLOSED has no end to be placed past: the words stay where they were, as before.
      if (here === undefined || hiding === undefined || hiding.end >= content.length) return { at, text };
      // PAST ITS `Q`, which `end` names the first byte of.
      const past = hiding.end + 1;
      const [there] = contentLayout(content, arrangeWith.kinds, [past]).states;
      if (there === undefined) return { at, text };
      const carry = carried(content, { ...here, windows: here.windows.filter((window) => holds(window, box)) }, there, box, arrangeWith.plainState);
      if (carry === 'cropped') return { at, text };
      plain ||= carry.plain;
      return { at: past, text: `\n${carry.before}${text}${carry.after}` };
    };
    // BEFORE THE FIRST EDITED OPERATOR'S BT, so inside its marked content; for lines only added below the block, before
    // its last run's, whose marked content they continue.
    if (insert !== undefined) {
      // AN ADDED BOX goes at the end of the content, after the `Q`s that close what the content left open (said once), so it
      // is drawn on top of the page under the CTM the page itself is drawn under.
      // A LINE BREAK FIRST, since the content need not end in white space and its last token must not run into a `Q`.
      const closers = closed || closing === undefined ? '' : 'Q\n'.repeat(closing.depth);
      closed = true;
      insertions.push({ at: content.length, text: `\n${closers}${parts.join('\n')}`, drawn: drawnWords });
      continue;
    }
    if (own.size === 0) {
      // LINES ONLY ADDED BELOW THE BLOCK go after its last run's text object, still inside the marked content it continues
      // and under the graphics state it was drawn under, so a reader that takes the page in content order reads them after
      // the lines they follow and the block's words are one stretch of its reading (a join is such an edit).
      const after = objectEnds.get(ops[lastRun.last]?.textObject ?? -1);
      if (after !== undefined) {
        // A LINE BREAK FIRST: the text object it follows ends at its `ET`, and a `q` set against it would be one token.
        insertions.push({ ...pastHidingClip(after, `\n${parts.join('\n')}`), drawn: drawnWords });
        continue;
      }
    }
    const anchors = own.size > 0 ? [...own] : [lastRun.last];
    const anchor = Math.min(...anchors.map((at) => ops[at]?.textObject ?? Number.POSITIVE_INFINITY));
    if (!Number.isFinite(anchor) || anchor < 0) throw new Refused({ reason: 'numbering', detail: 'an edited operator is outside a text object' });
    // WHERE THE BLOCK'S KEPT WORDS BEFORE THE EDIT END (ADR-0176's correction of 2026-10-19): a text object that holds a
    // kept operator before the first edited one, and none after it, is followed by the new object rather than preceded,
    // so a reader that takes the page in content order reads the kept words first. Before its `BT`, a line whose ` – `
    // stayed in that object was read as the new words and then the dash, and the read-back refused a correct edit.
    const firstEdited = Math.min(...anchors.filter((at) => ops[at]?.textObject === anchor));
    const inAnchor = ops.flatMap((op, at) => (op.textObject === anchor && op.object !== null ? [at] : []));
    const keptBefore = inAnchor.some((at) => at < firstEdited && !own.has(at) && !emptied.has(at));
    const keptAfter = inAnchor.some((at) => at > firstEdited && !own.has(at) && !emptied.has(at));
    const ends = objectEnds.get(anchor);
    if (own.size > 0 && keptBefore && !keptAfter && ends !== undefined) {
      // A LINE BREAK FIRST, for the reason the lines added below give: a `q` set against the `ET` would be one token.
      insertions.push({ ...pastHidingClip(ends, `\n${parts.join('\n')}`), drawn: drawnWords });
      continue;
    }
    insertions.push({ ...pastHidingClip(anchor, parts.join('\n')), drawn: drawnWords });
  }
  if (uncarried.size > 0) throw new Refused({ reason: 'needs-a-face', characters: [...uncarried] });
  if (emptied.size === 0 && insertions.length === 0) throw new Refused({ reason: 'unchanged' });

  // THE SPLICES, in the order they sit in the bytes: each emptied operator's span, and each insertion at its BT.
  const splices: { readonly start: number; readonly end: number; readonly text: string; readonly inserted: boolean; readonly drawn?: string }[] = [];
  for (const at of emptied) {
    const op = ops[at];
    if (op === undefined) continue;
    // SPACING ALONE, THE SAME ADVANCE: only where a later operator is placed by it; otherwise none is needed.
    const dependent = ops[at + 1]?.positionedAt !== undefined && (ops[at + 1]?.positionedAt ?? at + 1) <= at;
    const tx = dependent ? needAdvance(at) : 0;
    const scale = op.state.size * op.state.scale;
    const spacing = tx === 0 || scale === 0 ? '[] TJ' : `[${num((-tx * 1000) / scale)}] TJ`;
    const text =
      op.operator === "'"
        ? `T* ${spacing}`
        : op.operator === '"'
          ? `${num(op.state.wordSpacing)} Tw ${num(op.state.charSpacing)} Tc T* ${spacing}`
          : spacing;
    splices.push({ start: op.start, end: op.end, text, inserted: false });
  }
  // A DECORATION THAT WENT WITH ITS WORDS is taken away whole, from its tag to past its `EMC`, where nothing else stands.
  for (const decoration of decorationsGone) splices.push({ start: decoration.start, end: decoration.end, text: '', inserted: false });
  for (const insertion of insertions) splices.push({ start: insertion.at, end: insertion.at, text: insertion.text, inserted: true, drawn: insertion.drawn });
  // AN INSERTION SITS BEFORE AN EMPTIED OPERATOR AT THE SAME OFFSET, and two blocks' insertions keep their order.
  splices.sort((left, right) => left.start - right.start || Number(right.inserted) - Number(left.inserted));
  // WHAT EACH INSERTED OBJECT DRAWS, in the order the objects now sit: the order `changes` lists them in.
  const drawn = splices.flatMap((splice) => (splice.inserted ? [splice.drawn ?? ''] : []));

  const pieces: Uint8Array[] = [];
  const changes: { before: Span; after: Span; inserted: boolean }[] = [];
  let read = 0;
  let length = 0;
  for (const splice of splices) {
    pieces.push(content.subarray(read, splice.start));
    length += splice.start - read;
    const bytes = encoder.encode(splice.text);
    changes.push({ before: { start: splice.start, end: splice.end }, after: { start: length, end: length + bytes.length }, inserted: splice.inserted });
    pieces.push(bytes);
    length += bytes.length;
    read = splice.end;
  }
  pieces.push(content.subarray(read));
  length += content.length - read;
  const out = new Uint8Array(length);
  let at = 0;
  for (const piece of pieces) {
    out.set(piece, at);
    at += piece.length;
  }
  return { content: out, emptied: [...emptied].sort((x, y) => x - y), changes, written, checked, drawn, baselines: baselinesOut, plain };
}

/**
 * Decision 6's structural read-back: every byte outside the edit's own changes is the content's as it was, every
 * operator outside the inserted objects is the one that was there in the same order, an emptied one shows nothing, and
 * the inserted objects show the blocks' words. Answers what failed, so the refusal can say nothing more than the
 * owner's sentence while the log keeps the reason.
 */
export function checkOperatorEdit(
  before: Uint8Array,
  edit: OperatorEdit,
  fonts: ReadonlyMap<string, PageFont>,
): Result<void, string> {
  const after = edit.content;
  // EVERY OTHER BYTE: the content's gaps between the changes, in order, are the new content's.
  let readBefore = 0;
  let readAfter = 0;
  const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((byte, at) => byte === b[at]);
  for (const change of edit.changes) {
    if (!same(before.subarray(readBefore, change.before.start), after.subarray(readAfter, change.after.start))) {
      return err('a byte outside the edit changed');
    }
    readBefore = change.before.end;
    readAfter = change.after.end;
  }
  if (!same(before.subarray(readBefore), after.subarray(readAfter))) return err('a byte outside the edit changed');

  const { operators: was, decorations } = operatorsAndDecorations(before);
  const now = showOperators(after);
  // EVERY SPAN TAKEN AWAY is an emptied operator's or a whole marked decoration's: the edit names nothing else it changed.
  const emptiedSpans = new Set(edit.emptied.map((at) => `${String(was[at]?.start)}-${String(was[at]?.end)}`));
  const decorationSpans = new Set(decorations.map((decoration) => `${String(decoration.start)}-${String(decoration.end)}`));
  for (const change of edit.changes) {
    if (change.inserted) continue;
    const span = `${String(change.before.start)}-${String(change.before.end)}`;
    if (!emptiedSpans.has(span) && !decorationSpans.has(span)) return err('a span the edit took away is neither an emptied operator nor a decoration');
  }
  const insertedSpans = edit.changes.filter((change) => change.inserted).map((change) => change.after);
  const inside = (op: ShowOperator): boolean => insertedSpans.some((span) => op.start >= span.start && op.end <= span.end);
  const kept = now.filter((op) => !inside(op));
  if (kept.length !== was.length) return err(`${String(was.length)} operators became ${String(kept.length)}`);
  const emptied = new Set(edit.emptied);
  for (const [at, op] of was.entries()) {
    const now = kept[at];
    if (now === undefined) return err(`operator ${String(at)} is gone`);
    if (emptied.has(at)) {
      if (now.codes.length > 0) return err(`emptied operator ${String(at)} still shows a code`);
    } else if (!same(before.subarray(op.start, op.end), after.subarray(now.start, now.end))) {
      return err(`operator ${String(at)} changed`);
    }
  }
  // THE WORDS, as the inserted objects' own fonts read them: positions are MuPDF's to read back.
  /** What an operator shows, through its own font. */
  const reads = (op: ShowOperator): string => {
    const font = op.state.font === null ? undefined : fonts.get(op.state.font);
    if (font?.toUnicode === null || font === undefined) return '\u0000';
    return codesOf(font, op.codes).map((code) => font.toUnicode?.text.get(code) ?? '\u0000').join('');
  };
  // EACH INSERTED OBJECT AGAINST WHAT IT WAS TO DRAW, one by one in the order they sit: a concatenation would let one
  // object's words stand in for another's.
  if (insertedSpans.length !== edit.drawn.length) return err('the inserted text does not read as the words drawn');
  for (const [at, span] of insertedSpans.entries()) {
    // A MARKED SEQUENCE READS AS ITS `/ActualText`, once, as both engines read it: a joined-letter glyph as its letters.
    let sequence: number | undefined;
    const shown = now
      .filter((op) => op.start >= span.start && op.end <= span.end)
      .map((op) => {
        if (op.actualText === undefined) return reads(op);
        if (op.actualText.start === sequence) return '';
        sequence = op.actualText.start;
        return op.actualText.text;
      })
      .join('');
    if (shown !== edit.drawn[at]) return err('the inserted text does not read as the words drawn');
  }
  return ok(undefined);
}
