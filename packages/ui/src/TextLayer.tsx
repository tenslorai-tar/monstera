import { type LineMatch, findInLines, toPdf, viewportPoint } from '@monstera/shared';
import { type ReactElement, useEffect, useLayoutEffect, useMemo, useRef } from 'react';

import { exactCaretOf, holdAnchorAtPress, withinClickWobble } from './pressAnchor.js';
import { layoutOrder } from './textLayerOrder.js';
import type { OverlayPage } from './annotations/annotationSpace.js';
import { engineBoxOnScreen, overlayTransform } from './annotations/annotationSpace.js';
import { type HighlightPainter, type SearchHighlight, sharedPainter } from './searchHighlight.js';
import {
  type LayerPoint,
  type LetterRun,
  type LineLetters,
  type SpanShape,
  bandPlace,
  boxPlacement,
  caretAt,
  letterAt,
  letterRun,
  spanEnd,
  spanShape,
} from './textLayerLetters.js';

/**
 * One line of the page, as the channel reports it.
 *
 * Restated here rather than imported from `@monstera/contract` because this
 * component takes what a caller hands it, and the caller is what talks to the
 * channel — the same split every other overlay here makes.
 */
export interface TextLayerLine {
  readonly text: string;
  /** The line's box in the page's display space at scale 1. */
  readonly box: {
    readonly x0: number;
    readonly y0: number;
    readonly x1: number;
    readonly y1: number;
  };
  /** Where its letters are, as the engine read them (ADR-0280, Decision 2); absent for a line placed as before. */
  readonly letters?: LineLetters | undefined;
  /** Which way the line runs, on a line with a right-to-left letter in it: the browser lays that one out (ADR-0280). */
  readonly direction?: 'ltr' | 'rtl' | undefined;
}

/** Whether a line's element reads right to left, so that it begins at its right. */
const beginsAtRight = (line: Element): boolean => line.getAttribute('dir') === 'rtl';

/**
 * Where a line's words are on screen, across and down. Of a line the browser lays out it is its text's own extent: the
 * element's rectangle is its box and then the fit, wider or narrower than the words by as much as they were fitted.
 */
function wordsBox(line: Element): DOMRect {
  if (!line.hasAttribute('dir')) return line.getBoundingClientRect();
  const words = line.ownerDocument.createRange();
  words.selectNodeContents(line);
  return words.getBoundingClientRect();
}

/** The caret past a line's end at `side`: its first letter's or its last's, by which way the line runs. */
const caretAtSide = (line: Element, text: Text, side: 'left' | 'right'): number => ((side === 'left') === beginsAtRight(line) ? text.length : 0);

/**
 * Each rendered line's letters on screen, keyed by its ELEMENT, set once per layout (`useLayoutEffect` below): the one
 * geometry the selection's painter, `readTextSelection` and every press and drag rule read (ADR-0280, Decision 4). A line
 * placed as before has no entry. A `WeakMap`, for {@link LAYERS}' reason.
 */
const RUNS = new WeakMap<Element, LetterRun>();

/** One line a selection crosses: which, the span of its text, and the shape that span covers in the layer's pixels. */
interface SelectedSpan {
  readonly line: Element;
  readonly from: number;
  readonly to: number;
  readonly shape: SpanShape;
  /** Where the span's first letter begins and its last ends, where those are not the shape's own two ends. */
  readonly ends?: { readonly from: LayerPoint; readonly to: LayerPoint };
}

/**
 * THE ONE FUNCTION OF A SELECTION'S RANGE (ADR-0280, Decision 5, rule (i)): for each line the range crosses, in reading
 * order, the span of its text the range holds and the shape that span covers, in the layer's pixels. The painter draws
 * these shapes and `readTextSelection` reads its ends and boxes from them, so what a person sees selected and what every
 * command takes cannot disagree.
 *
 * A line with letters is shaped from them ({@link spanShape}); a line placed as before keeps the shape the browser lays
 * its range out in, as it did before letters existed. Nothing else is read: not the pointer, not a previous paint.
 */
function selectionSpans(range: Range, layer: Element): SelectedSpan[] {
  // ONE ANSWER PER RANGE AND LAYOUT: the painter and `readTextSelection` both ask on one change, and the second is given
  // the first's spans rather than every line's shape built again (cloud queue item A3, `textLayerSmoothness.measure.ts`).
  const asked = { layer, layout: LAYOUT.version, start: range.startContainer, startOffset: range.startOffset, end: range.endContainer, endOffset: range.endOffset };
  const held = LAST_SPANS.asked;
  if (
    held?.layer === asked.layer &&
    held.layout === asked.layout &&
    held.start === asked.start &&
    held.startOffset === asked.startOffset &&
    held.end === asked.end &&
    held.endOffset === asked.endOffset
  ) {
    return LAST_SPANS.spans;
  }
  const spans = spansOf(range, layer);
  LAST_SPANS.asked = asked;
  LAST_SPANS.spans = spans;
  return spans;
}

/**
 * How many times any layer has laid its lines out ({@link RUNS}), so an answer of {@link selectionSpans} from before is
 * never given after.
 */
const LAYOUT = { version: 0 };

/** {@link selectionSpans}' last question and answer. */
const LAST_SPANS: {
  asked:
    | { readonly layer: Element; readonly layout: number; readonly start: Node; readonly startOffset: number; readonly end: Node; readonly endOffset: number }
    | undefined;
  spans: SelectedSpan[];
} = { asked: undefined, spans: [] };

/** {@link selectionSpans}' answer, built. */
function spansOf(range: Range, layer: Element): SelectedSpan[] {
  const origin = layer.getBoundingClientRect();
  const spans: SelectedSpan[] = [];
  for (const line of layer.querySelectorAll('[data-text-line]')) {
    if (!range.intersectsNode(line)) continue;
    const node = line.firstChild;
    if (node?.nodeType !== Node.TEXT_NODE) continue;
    const text = node as Text;
    // AN END INSIDE THE LINE is in its text node (an offset into it) or on the line element (before or after the text);
    // an end outside it means the line is held from its start, or to its end.
    const inLine = (container: Node, offset: number): number => (container === text ? offset : offset === 0 ? 0 : text.length);
    const from = line.contains(range.startContainer) ? inLine(range.startContainer, range.startOffset) : 0;
    const to = line.contains(range.endContainer) ? inLine(range.endContainer, range.endOffset) : text.length;
    if (!(to > from)) continue;
    const run = RUNS.get(line);
    if (run !== undefined) {
      const shape = spanShape(run, from, to);
      if (shape !== null) spans.push({ line, from, to, shape });
      continue;
    }
    if (line.hasAttribute('dir')) {
      spans.push(...browserSpans(line, text, from, to, origin));
      continue;
    }
    // PLACED AS BEFORE: ACROSS from the range's own rectangles in this line, as the browser lays it out in the fitted
    // substitute, and UP AND DOWN from the line's element, placed at the engine's box (`engineBoxOnScreen`). The range's
    // rectangles alone are the substitute's line box, its top 4 px above the line's on a 28 pt line (`markLook.pw.ts`,
    // 2026-10-21, 1600 by 900), and a look drawn from them stood above the words it marks.
    const part = range.cloneRange();
    part.setStart(text, from);
    part.setEnd(text, to);
    const across = [...part.getClientRects()].filter((rect) => rect.width > 0);
    if (across.length === 0) continue;
    const box = line.getBoundingClientRect();
    const left = Math.min(...across.map((rect) => rect.left)) - origin.left;
    const right = Math.max(...across.map((rect) => rect.right)) - origin.left;
    const top = box.top - origin.top;
    const bottom = box.bottom - origin.top;
    spans.push({ line, from, to, shape: [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }] });
  }
  return spans;
}

/**
 * A span of a line the browser laid out in both directions: ONE SHAPE FOR EACH PIECE it covers, since a run of a Hebrew line
 * that ends inside an English word is two pieces with other words between them, and one box over both would show and mark
 * those. Where the span begins and ends is asked of the browser as well: a caret's place at each, which is its first
 * letter's side and not a shape's left.
 */
function browserSpans(line: Element, text: Text, from: number, to: number, origin: DOMRect): SelectedSpan[] {
  const box = line.getBoundingClientRect();
  // A LINE TURNED A QUARTER runs up or down the screen, so its pieces lie along that way (`boxPlacement`).
  const turn = line instanceof HTMLElement ? Number.parseFloat(line.style.getPropertyValue('--m-line-turn')) || 0 : 0;
  const upright = Math.abs(Math.sin(turn)) < 0.5;
  const part = text.ownerDocument.createRange();
  const rectsOf = (start: number, end: number): DOMRect[] => {
    part.setStart(text, start);
    part.setEnd(text, end);
    return [...part.getClientRects()];
  };
  const pieces = rectsOf(from, to).filter((rect) => (upright ? rect.width : rect.height) > 0);
  const at = (x: number, y: number): LayerPoint => ({ x: x - origin.left, y: y - origin.top });
  /** A caret's place: the middle of the line there. */
  const caret = (offset: number): LayerPoint | undefined => {
    const [rect] = rectsOf(offset, offset);
    if (rect === undefined) return undefined;
    return upright ? at(rect.left, (box.top + box.bottom) / 2) : at((box.left + box.right) / 2, rect.top);
  };
  const [begins, ends] = [caret(from), caret(to)];
  return pieces.map((rect) => {
    const [left, right, top, bottom] = upright ? [rect.left, rect.right, box.top, box.bottom] : [box.left, box.right, rect.top, rect.bottom];
    const shape: SpanShape = [at(left, top), at(right, top), at(right, bottom), at(left, bottom)];
    return begins === undefined || ends === undefined ? { line, from, to, shape } : { line, from, to, shape, ends: { from: begins, to: ends } };
  });
}

/** The axis-aligned box around a span's shape, in the layer's pixels. */
function boxOfShape(shape: SpanShape): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
  const xs = shape.map((point) => point.x);
  const ys = shape.map((point) => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/**
 * RULE (ii), the caret a pointer means where it is ON a line (ADR-0280, Decision 6): from the engine's letters where the
 * line has them ({@link caretAt}), and otherwise the browser's caret at the point, as before. `null` off every line.
 */
function caretUnder(root: Element, event: PointerEvent): { readonly node: Node; readonly offset: number } | null {
  const line = lineUnder(event);
  if (line === null) return null;
  const node = line.firstChild;
  const run = RUNS.get(line);
  if (run !== undefined && node?.nodeType === Node.TEXT_NODE) {
    const origin = root.getBoundingClientRect();
    return { node, offset: caretAt(run, { x: event.clientX - origin.left, y: event.clientY - origin.top }) };
  }
  return exactCaretOf(event);
}

export interface TextLayerProps {
  /** The lines, in reading order. Empty until the page's text has arrived. */
  readonly lines: readonly TextLayerLine[];
  /** Which page this layer sits on, zero-based. */
  readonly page: number;
  /** The page as drawn, for the transform. The overlay's own geometry. */
  readonly geometry: OverlayPage;
  /**
   * The search whose matches should be painted over these glyphs, if any.
   *
   * Absent while nothing has been searched, which is not the same as a search
   * that found nothing — the second still paints (nothing), and the difference
   * is that it has an answer.
   *
   * **Required, and `| undefined`.** See `PageListProps.search`: a prop crossing
   * four components must be dropped deliberately or not at all.
   */
  readonly search: SearchHighlight | undefined;
  /**
   * Where the ranges go. The window's shared painter unless a caller says
   * otherwise, which is what lets a test read what would have been painted in
   * an environment that has no `CSS.highlights` at all.
   */
  readonly painter?: HighlightPainter | null | undefined;
}

/** Text a person has selected on one page, and the two ends of the run in PDF user space. */
export interface TextSelection {
  /** The page, zero-based. */
  readonly page: number;
  /** The selected text, each line's end read as the space between two words ({@link selectedText}), trimmed. Never empty. */
  readonly text: string;
  /** Where the run starts and ends, in PDF user space — what the markup tools send. */
  readonly from: { readonly x: number; readonly y: number };
  readonly to: { readonly x: number; readonly y: number };
  /**
   * The selected words' boxes on the page as drawn, one per line, in the page's own pixels — the text layer's, which is
   * laid over the page as the held looks are: what a markup's final look covers while the page has not drawn it
   * (ADR-0257). One per line, so overlapping spans of one line do not lay a highlight over itself twice.
   */
  readonly boxes: readonly { readonly x: number; readonly y: number; readonly width: number; readonly height: number }[];
}


/**
 * Each mounted layer's page and its viewport-to-PDF conversion, keyed by the layer's ELEMENT.
 *
 * By element rather than by page, because split view mounts two layers for one page at different
 * zooms: the selection resolves through the layer it actually sits in. A `WeakMap`, so a layer that
 * unmounts without its effect's cleanup running still takes its entry with it.
 */
const LAYERS = new WeakMap<Element, { readonly page: number; readonly toPdf: (x: number, y: number) => { x: number; y: number } }>();

/**
 * The text a person has selected in ONE page's text layer — the range clipped to that layer where
 * one end lies outside every layer, and `undefined` where the two ends are in two.
 *
 * The selection is the platform's (the component's header below): this reads it and converts, and
 * decides nothing about where a run starts or stops. The two ends are the first and last rectangle
 * the range occupies — the start of the first, the end of the last, each at mid-height — converted
 * through the layer's own transform; MuPDF then resolves the text between them, as it does for a
 * drag. A selection across two pages is not one run on one page, and answers `undefined`.
 *
 * The rectangles are only where the ink is because each line's text is FITTED to its box
 * (`fitLines`): unfitted, a substitute font wider than the page's own put every point read here
 * further right than the glyph it stood for, and a highlight of *The quarterly totals* ran on
 * through *are lis*.
 *
 * @param selection the browser's selection; `document.getSelection()` by default
 */
export function readTextSelection(selection: Selection | null = globalThis.document.getSelection()): TextSelection | undefined {
  if (selection === null || selection.isCollapsed || selection.rangeCount === 0) return undefined;
  const layerOf = (node: Node | null): Element | null =>
    (node instanceof Element ? node : (node?.parentElement ?? null))?.closest('[data-text-layer]') ?? null;
  const range = selection.getRangeAt(0);
  const startLayer = layerOf(range.startContainer);
  const endLayer = layerOf(range.endContainer);
  // TWO LAYERS is two pages, and not one run.
  if (startLayer !== null && endLayer !== null && startLayer !== endLayer) return undefined;
  const layer = startLayer ?? endLayer;
  if (layer === null) return undefined;
  const entry = LAYERS.get(layer);
  if (entry === undefined) return undefined;
  // ONE END OUTSIDE EVERY LAYER is clipped to the layer rather than refused. A triple-click on a
  // page's last line ends the range at the start of the next block, which is the page slot —
  // measured in the live app, 2026-09-21 — so the words are selected and neither end names a
  // second page. Refusing it left the menu offering page items over visibly selected text.
  const clipped = range.cloneRange();
  if (startLayer === null) clipped.setStart(layer, 0);
  if (endLayer === null) clipped.setEnd(layer, layer.childNodes.length);
  const text = selectedText(clipped, layer);
  if (text === '') return undefined;

  // THE SAME SPANS THE PAINTER DRAWS (`selectionSpans`, rule (i)): the run's ends are the first span's start and the
  // last span's end, each on its band's middle, and the boxes are the spans' own, so a markup made from this covers what
  // the person saw selected.
  const spans = selectionSpans(clipped, layer);
  const first = spans[0];
  const last = spans.at(-1);
  if (first === undefined || last === undefined) return undefined;
  const from = first.ends?.from ?? spanEnd(first.shape, 'from');
  const to = last.ends?.to ?? spanEnd(last.shape, 'to');
  return {
    page: entry.page,
    text,
    from: entry.toPdf(from.x, from.y),
    to: entry.toPdf(to.x, to.y),
    boxes: spans.map((span) => boxOfShape(span.shape)),
  };
}

/**
 * RULE (i)'s painter: the selection, drawn from its range alone ({@link selectionSpans}), into the layer's own surface.
 * The browser's highlight is transparent (`app.css`), so this is what a person sees selected. A selection in no line of
 * this layer clears it.
 */
export function paintSelection(root: Element, surface: SVGElement): void {
  const selection = root.ownerDocument.getSelection();
  const range = selection !== null && selection.rangeCount > 0 && !selection.isCollapsed ? selection.getRangeAt(0) : null;
  drawShapes(surface, (range === null ? [] : selectionSpans(range, root)).map((span) => ({ shape: span.shape, active: false })));
}

/**
 * A SEARCH'S MATCHES, painted by rule (i) as the selection is (ADR-0280, Decision 5): each match's range through
 * {@link selectionSpans}, so a match stands over the engine's letters and not the substitute's. The registry the ranges
 * are also given to (`searchHighlight.ts`) records which words match across every mounted page; its own highlight is
 * transparent (`app.css`), for `::selection`'s reason.
 */
function paintMatches(root: Element, surface: SVGElement, all: readonly Range[], active: readonly Range[]): void {
  const held = new Set(active);
  drawShapes(
    surface,
    all.flatMap((range) => selectionSpans(range, root).map((span) => ({ shape: span.shape, active: held.has(range) }))),
  );
}

/** Writes shapes into a surface as polygons, an active one marked; rewritten only when they changed. */
function drawShapes(surface: SVGElement, shapes: readonly { readonly shape: SpanShape; readonly active: boolean }[]): void {
  const points = shapes.map(({ shape, active }) => `${active ? '*' : ''}${shape.map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(' ')}`);
  // REWRITTEN ONLY WHEN IT CHANGED: a growing drag fires a selection change per move, and most leave a line's shape alone.
  const drawn = surface.getAttribute('data-shapes') ?? '';
  const next = points.join('|');
  if (drawn === next) return;
  surface.setAttribute('data-shapes', next);
  const owner = surface.ownerDocument;
  surface.replaceChildren(
    ...points.map((each) => {
      const polygon = owner.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      const active = each.startsWith('*');
      polygon.setAttribute('points', active ? each.slice(1) : each);
      if (active) polygon.setAttribute('class', 'is-active');
      return polygon;
    }),
  );
}

/**
 * The characters after which a line joins the next with no space ({@link selectedText}): the hyphen-minus, the soft hyphen
 * and the hyphen. Built from code points, so no invisible character sits in the source.
 */
const LINE_END_HYPHENS = new Set([0x2d, 0xad, 0x2010].map((code) => String.fromCodePoint(code)));

/**
 * The words a range selects in one layer: the selected part of each line it crosses, in reading order, with a space where
 * one line ends and the next begins. The one reading of a selection's text (B3a): `readTextSelection` answers it, and the
 * copy ({@link copySelectedText}), *Search for this* and the assistant's items all take it from there.
 *
 * Each line is its own element holding its words and nothing after them, so the platform's own text of the range runs
 * the last word of one line into the first of the next: `Range.toString()`, `Selection.toString()` and a plain Ctrl+C
 * all read *provided thatall fees* for a sentence wrapped after *that* (measured in Chromium 151, 2026-10-29).
 *
 * A SPACE and not a line break: a line ends where the page's layout wrapped, not where the words do, and a line break
 * is what the find field, an `<input>`, strips from a value it is given, which would join the two words again there.
 * No space is added where the line already ends in one or the next begins with one. A line that ends in a HYPHEN
 * joins the next line's first word with nothing: the text layer holds each line's characters and no mark telling a
 * hyphen that breaks a word from one that is part of it, so the hyphen is kept, never dropped — *well-known* reads
 * whole, and a word broken in two reads *pay-able* rather than losing a character the page shows.
 */
function selectedText(range: Range, layer: Element): string {
  let text = '';
  for (const line of layer.querySelectorAll('[data-text-line]')) {
    if (!range.intersectsNode(line)) continue;
    const part = range.cloneRange();
    if (!line.contains(range.startContainer)) part.setStart(line, 0);
    if (!line.contains(range.endContainer)) part.setEnd(line, line.childNodes.length);
    const words = part.toString();
    if (words === '') continue;
    const joined = text === '' || /\s$/u.test(text) || LINE_END_HYPHENS.has(text.at(-1) ?? '') || /^\s/u.test(words);
    text += joined ? words : ` ${words}`;
  }
  return text.trim();
}

/**
 * Puts a page selection's text on the clipboard as {@link selectedText} reads it, for every copy of it: Ctrl+C, the Edit
 * menu's Copy and the selection menu's, which all reach the page as one `copy` event. Left alone, the platform copies
 * the lines run together. A copy of anything that is not a page's selected text (the editor's words, a field's) is not
 * this listener's, and neither is one a listener nearer the selection already answered.
 *
 * @returns the cleanup that removes the listener
 */
export function copySelectedText(owner: Document): () => void {
  const onCopy = (event: ClipboardEvent): void => {
    if (event.defaultPrevented || event.clipboardData === null) return;
    const selection = readTextSelection(owner.getSelection());
    if (selection === undefined) return;
    event.preventDefault();
    event.clipboardData.setData('text/plain', selection.text);
  };
  owner.addEventListener('copy', onCopy);
  return (): void => {
    owner.removeEventListener('copy', onCopy);
  };
}


/**
 * Keeps a drag's selection on the page's text anchored where the press put it (`holdAnchorAtPress`, the mechanism and
 * its repair), and answers a press on blank space itself.
 *
 * On a line the anchor is the caret at the press's exact point. BESIDE A LINE it is that line's nearest end
 * (`caretBesideLine`): on the layer between lines Chromium places it at the end of the nearest LONG line, and a drag
 * from 1 pt before *This Agreement…* selected nothing, or only the line's last word (measured 2026-10-24).
 *
 * @returns the cleanup that removes every listener this added
 */
export function holdPressedAnchor(root: HTMLElement): () => void {
  const owner = root.ownerDocument;
  /**
   * A press that began off every line's letters, whose selection this owns until the button is let go: where it was
   * pressed, and its anchor — beside a line, that line's nearest end from the press; on blank space, the caret on the
   * line the pointer first reaches (`undefined` until then).
   */
  let blank:
    | { readonly x: number; readonly y: number; anchor: { readonly node: Text; readonly offset: number } | undefined; dragging: boolean }
    | undefined;

  const blankMoved = (event: PointerEvent): void => {
    if (blank === undefined || (event.buttons & 1) === 0) return;
    const selection = owner.getSelection();
    if (selection === null) return;
    // A CLICK'S WOBBLE IS NO DRAG: until the pointer leaves the platform's drag rectangle about the press, the press is a
    // click, and a click on blank space selects nothing. A hand's 1 to 2 px drift from a gap between lines reached the next
    // line's letters and selected one character (measured on the owner's page on Windows, 2026-10-28, `selectProbe`).
    if (!blank.dragging) {
      if (withinClickWobble(blank, { x: event.clientX, y: event.clientY })) {
        selection.removeAllRanges();
        return;
      }
      blank.dragging = true;
    }
    const line = lineUnder(event);
    // THE LETTER UNDER THE POINTER, by rule (ii) (`caretUnder`): the engine's where the line has letters.
    const under = line === null ? null : caretUnder(root, event);
    const onLetters = under !== null && under.node.nodeType === Node.TEXT_NODE && root.contains(under.node) ? { node: under.node as Text, offset: under.offset } : null;
    // NOTHING IS SELECTED UNTIL THE POINTER REACHES A LINE'S LETTERS: blank space and a line's band beside its end are
    // no text crossed (the local agent's gesture, 2026-10-27: a press right of a short line's end, drifting down into its
    // band, selected from the page's first character to that line's end). Then the anchor is that line's caret where
    // the press was across, so the drag selects what it crossed of the line it reached.
    if (blank.anchor === undefined) {
      if (onLetters === null || line === null) {
        selection.removeAllRanges();
        return;
      }
      blank.anchor = caretOnLine(line, blank.x, blank.y) ?? onLetters;
    }
    // ONCE STARTED, the moving end is the letter under the pointer, or beside a line in its band that line's nearest end
    // (`caretBesideLine`, F1's rule for a drag past a line's end); over blank space it holds where it was.
    const focus = onLetters ?? caretBesideLine(root, event.clientX, event.clientY);
    if (focus === null) return;
    if (focus.node === blank.anchor.node && focus.offset === blank.anchor.offset) {
      selection.removeAllRanges();
      return;
    }
    selection.setBaseAndExtent(blank.anchor.node, blank.anchor.offset, focus.node, focus.offset);
  };
  const blankReleased = (): void => {
    blank = undefined;
    owner.removeEventListener('pointermove', blankMoved, true);
    owner.removeEventListener('pointerup', blankReleased, true);
    owner.removeEventListener('pointercancel', blankReleased, true);
  };
  /**
   * A press on BLANK SPACE — on no line, and in no line's band — is this layer's, not the browser's: the browser puts its
   * caret at the layer's start, the first line's first letter, measured 2026-10-27 in Chromium 151 at every blank point
   * of a page, and the local agent measured on Windows that a drift then selected from there, everything from the page's
   * top (1,252 characters in its probe; a heading and a paragraph in the owner's video). So the press selects nothing
   * until the pointer reaches a line's letters, and then from that line where the press was across ({@link caretOnLine})
   * to the pointer: what it crossed. The browser's own handling of the press is cancelled, so no platform's version of it
   * can differ.
   * The focus goes where the press would have taken it: the nearest focusable ancestor, else nowhere.
   */
  const pressedOnBlank = (event: PointerEvent, beside?: { readonly node: Text; readonly offset: number }): boolean => {
    event.preventDefault();
    owner.getSelection()?.removeAllRanges();
    focusAsPress(root);
    blank = { x: event.clientX, y: event.clientY, anchor: beside, dragging: false };
    owner.addEventListener('pointermove', blankMoved, true);
    owner.addEventListener('pointerup', blankReleased, true);
    owner.addEventListener('pointercancel', blankReleased, true);
    return true;
  };

  // ON A LINE, the caret at the exact point (absent in happy-dom, where the press is the platform's alone). OFF EVERY
  // LINE'S LETTERS the press is this layer's own: on blank space with no anchor until the drag reaches letters, and
  // BESIDE a line with that line's nearest end as its anchor from the press. A press beside a line is on the layer, not
  // on a line, so the browser parks its caret at the page's first letter for it exactly as for a blank press; left to
  // the browser, the line-end follower extended that caret to the line's end — a press in a gap of one column that lay in
  // the band of a line in another selected 1,252 characters from the top of the owner's page (2026-10-28).
  const unhold = holdAnchorAtPress(root, (event) => {
    const place = pressPlace(root, event);
    // ON A LINE, THE ENGINE'S LETTER the press is on, and the side of it the press is on (`caretUnder`, rule (ii)).
    if (place === 'line') return caretUnder(root, event);
    pressedOnBlank(event, place === 'blank' ? undefined : place);
    return null;
  });
  /**
   * A CLICK ON A LINE WITH LETTERS leaves the engine's caret, as a drag from it anchors there: the press's own point,
   * from `pointerdown`, whose coordinates are the exact ones (`holdAnchorAtPress`' reason). Only a drag is re-anchored
   * there, so a click kept the browser's caret, its hit test of the substitute face, and a Shift+click or Shift+Arrow
   * after it extended from a letter before or after the one pressed: two of four clicks on a Times line in the
   * development app on Windows, 2026-11-01.
   */
  let clicked: PointerEvent | undefined;
  const pressedForClick = (event: PointerEvent): void => {
    const line = lineUnder(event);
    clicked = event.button === 0 && event.pointerType !== 'touch' && line !== null && RUNS.has(line) ? event : undefined;
  };
  // ON `click`, which comes after the browser's own handling of the release: a press inside a selection is placed by
  // that release, not by the press. A SHIFT+CLICK moves the selection's end there instead, which the browser had put at
  // its own caret too: *Effect* for a Shift+click on the second half of *Effe*'s last letter.
  const clickedOnLetters = (event: MouseEvent): void => {
    const press = clicked;
    clicked = undefined;
    if (press === undefined || event.detail !== 1) return;
    const selection = owner.getSelection();
    if (selection === null || (!press.shiftKey && !selection.isCollapsed)) return;
    const caret = caretUnder(root, press);
    if (caret === null || !root.contains(caret.node)) return;
    if (selection.focusNode === caret.node && selection.focusOffset === caret.offset) return;
    if (press.shiftKey && selection.rangeCount > 0) selection.extend(caret.node, caret.offset);
    else selection.collapse(caret.node, caret.offset);
  };
  root.addEventListener('pointerdown', pressedForClick);
  root.addEventListener('click', clickedOnLetters);
  return (): void => {
    unhold();
    blankReleased();
    root.removeEventListener('pointerdown', pressedForClick);
    root.removeEventListener('click', clickedOnLetters);
  };
}

/**
 * Where a press landed: on a line, beside one in its band (that line's nearest end, {@link caretBesideLine}), or on blank
 * space. The one answer both {@link holdPressedAnchor} and {@link followPastLineEnds} take, so a press the first treats as
 * blank is one the second never extends.
 */
function pressPlace(root: Element, event: PointerEvent): 'line' | 'blank' | { readonly node: Text; readonly offset: number } {
  if (lineUnder(event) !== null) return 'line';
  return caretBesideLine(root, event.clientX, event.clientY) ?? 'blank';
}

/**
 * The line a pointer is ON, or `null`: the one rule for a press ({@link pressPlace}) and for a drag begun on blank space
 * reaching a line ({@link holdPressedAnchor}). ON A LINE means inside the box the engine read for it, not merely on its
 * element: the line's letters are laid out in a substitute face whose line box stands above that box, so a point on blank
 * paper just over a line hits its element. As a press on the line it went to the browser, which took a click's 1 to 2 px
 * wobble for a drag and selected a letter (the owner's page on Windows, 2026-10-28); as a drag's move it started the
 * selection on that line while the pointer stayed on the paper above it (2 px above the demo contract's first paragraph,
 * measured in the development app on Windows, 2026-10-29).
 */
function lineUnder(event: MouseEvent): Element | null {
  const target = event.target instanceof Element ? event.target : null;
  // A LINE WITH LETTERS IS FOUND BY THEM (`bandPlace`), across every line of the layer the pointer is over: the
  // substitute's text and the element's upright box are what the browser hit-tests, and on a turned page (where the
  // substitute lies across the line) or an angled line (whose upright box covers its neighbours) they are over other
  // lines. Where two bands hold the point, the line whose middle is nearer.
  const layer = target?.closest('[data-text-layer]') ?? null;
  if (layer !== null) {
    const origin = layer.getBoundingClientRect();
    const point = { x: event.clientX - origin.left, y: event.clientY - origin.top };
    let best: { readonly line: Element; readonly middle: number } | null = null;
    for (const line of layer.querySelectorAll('[data-text-line]')) {
      const run = RUNS.get(line);
      if (run === undefined) continue;
      const at = bandPlace(run, point);
      if (at.place === 'on' && (best === null || at.middle < best.middle)) best = { line, middle: at.middle };
    }
    if (best !== null) return best.line;
  }
  const line = target?.closest('[data-text-line]') ?? null;
  // A LINE WITH LETTERS THE POINT IS NOT ON, by them, is not under it, whatever the browser hit.
  if (line === null || RUNS.has(line)) return null;
  const box = line.getBoundingClientRect();
  return event.clientY >= box.top && event.clientY <= box.bottom ? line : null;
}

/**
 * The caret on one line at a point across it: the line's start before its left edge, its end past its right, and between
 * them the letter under the point; `null` for a line with no text. Where a press on blank space anchors once the drag
 * reaches that line ({@link holdPressedAnchor}).
 *
 * On a line with letters the point is `(x, y)` taken along the line's own direction (`caretAt`), so on a turned or
 * angled line *across* is along its letters; `y` is the line's middle where it is not given.
 */
export function caretOnLine(line: Element, x: number, y?: number): { readonly node: Text; readonly offset: number } | null {
  const first = line.firstChild;
  if (first?.nodeType !== Node.TEXT_NODE) return null;
  const node = first as Text;
  const box = wordsBox(line);
  // THE ENGINE'S LETTERS where the line has them (rule (ii)).
  const run = RUNS.get(line);
  const layer = line.closest('[data-text-layer]');
  if (run !== undefined && layer !== null) {
    const origin = layer.getBoundingClientRect();
    return { node, offset: caretAt(run, { x: x - origin.left, y: (y ?? (box.top + box.bottom) / 2) - origin.top }) };
  }
  if (x <= box.left) return { node, offset: caretAtSide(line, node, 'left') };
  if (x >= box.right) return { node, offset: caretAtSide(line, node, 'right') };
  // THE LETTER UNDER THE POINT ACROSS, asked on the line's own middle, where the browser's hit test meets its text.
  const owner = line.ownerDocument;
  const hit = typeof owner.caretPositionFromPoint === 'function' ? owner.caretPositionFromPoint(x, (box.top + box.bottom) / 2) : null;
  if (hit?.offsetNode === node) return { node, offset: hit.offset };
  const across = (x - box.left) / (box.right - box.left);
  return { node, offset: Math.round((beginsAtRight(line) ? 1 - across : across) * node.length) };
}

/**
 * The caret a point BESIDE a line means: the end of the line whose band holds the point, nearest it across, where the
 * point is past that line's right edge, and its start where the point is before its left. `null` where no line's band
 * holds the point, which is between two lines or beyond the last.
 *
 * Bands are the lines' elements on screen, so the rule reads the boxes the engine reported, in whatever zoom and turn
 * the page is shown at. Where two bands hold the point (a paragraph's boxes overlap by a point), the line whose middle is
 * nearer is the one meant.
 */
export function caretBesideLine(root: Element, x: number, y: number): { readonly node: Text; readonly offset: number } | null {
  let best: { readonly node: Text; readonly offset: number; readonly across: number; readonly down: number } | null = null;
  const origin = root.getBoundingClientRect();
  for (const line of root.querySelectorAll('[data-text-line]')) {
    const node = line.firstChild;
    if (node?.nodeType !== Node.TEXT_NODE) continue;
    const text = node as Text;
    // A LINE WITH LETTERS: its band, at its own angle (`bandPlace`), so a turned or angled line's ends are its letters'.
    const run = RUNS.get(line);
    if (run !== undefined) {
      const point = { x: x - origin.left, y: y - origin.top };
      const at = bandPlace(run, point);
      if (at.place === 'off') continue;
      if (best !== null && (at.distance > best.across || (at.distance === best.across && at.middle >= best.down))) continue;
      const offset = at.place === 'before' ? 0 : at.place === 'after' ? text.length : caretAt(run, point);
      best = { node: text, offset, across: at.distance, down: at.middle };
      continue;
    }
    const box = wordsBox(line);
    if (y < box.top || y > box.bottom) continue;
    const across = x > box.right ? x - box.right : x < box.left ? box.left - x : 0;
    const down = Math.abs(y - (box.top + box.bottom) / 2);
    if (best !== null && (across > best.across || (across === best.across && down >= best.down))) continue;
    best = { node: text, offset: caretAtSide(line, text, x < box.left ? 'left' : 'right'), across, down };
  }
  return best === null ? null : { node: best.node, offset: best.offset };
}

/** The platform's word breaker, which is the one Chromium's own double click selects by (ICU's, behind both). */
const WORDS = new Intl.Segmenter(undefined, { granularity: 'word' });

/**
 * The unit a press of `clicks` selects around `letter` of a line: its word, by the platform's word breaker, for a double
 * click, and the whole line for a triple. The one rule {@link wordsByLetters} selects by and a held double or triple
 * click's drag ({@link followPastLineEnds}) extends by.
 */
function unitAt(text: Text, letter: number, clicks: number): { readonly from: number; readonly to: number } | undefined {
  if (clicks >= 3) return { from: 0, to: text.length };
  const word = WORDS.segment(text.data).containing(letter);
  return word === undefined ? undefined : { from: word.index, to: word.index + word.segment.length };
}

/**
 * A DOUBLE CLICK ON A LINE WITH LETTERS selects the word the engine has under the pointer (rule (ii)): the browser's
 * own double click picks the word under the substitute face's letters, which on a line drawn in a face unlike the
 * page's is a word or two away, and on a turned page, where the substitute lies across the line, anywhere along it.
 * The word is the platform's own word segment holding the engine's letter ({@link letterAt}), so its bounds are where
 * the browser would put them; a triple click selects that line whole. The browser still handles the press, focus and
 * all, and what it selected is corrected to the engine's span. A line placed as before keeps the browser's.
 *
 * @returns the cleanup that removes the listener
 */
export function wordsByLetters(root: HTMLElement): () => void {
  const owner = root.ownerDocument;
  /** The word or line the press means, until the browser's own selection of it has been corrected to it. */
  let pending: { readonly text: Text; readonly from: number; readonly to: number } | undefined;
  /** Puts the pending span in place of whatever the browser selected for the press; once. */
  const correct = (): void => {
    const held = pending;
    pending = undefined;
    if (!held?.text.isConnected) return;
    const selection = owner.getSelection();
    if (selection === null) return;
    const range = selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    const already =
      range?.startContainer === held.text && range.startOffset === held.from && range.endContainer === held.text && range.endOffset === held.to;
    if (!already) selection.setBaseAndExtent(held.text, held.from, held.text, held.to);
  };
  const pressed = (event: MouseEvent): void => {
    if ((event.detail !== 2 && event.detail !== 3) || event.button !== 0 || event.shiftKey) return;
    const line = lineUnder(event);
    const run = line === null ? undefined : RUNS.get(line);
    const node = line?.firstChild;
    if (run === undefined || node?.nodeType !== Node.TEXT_NODE) return;
    const text = node as Text;
    // A TRIPLE CLICK, the line the engine has under the pointer, whole: the browser's takes the line its hit test of the
    // substitute meets, which on a turned page is another line's text lying across this one.
    const origin = root.getBoundingClientRect();
    const span = unitAt(text, letterAt(run, { x: event.clientX - origin.left, y: event.clientY - origin.top }), event.detail);
    if (span === undefined) return;
    // AFTER THE BROWSER'S OWN, never instead of it: the browser's handling of the press runs after this listener and
    // selects its word or line, and is corrected at the first of the change it reports, the next input, and the next
    // task. Cancelling it instead left the browser's state from the press before standing — a first click inside a
    // selection, whose release then removed the selection the third click of a triple click had made (Chromium 151,
    // 2026-11-01).
    pending = { text, ...span };
    globalThis.setTimeout(correct, 0);
  };
  // THE NEXT INPUT AS WELL AS THE REPORT: `selectionchange` is a queued task, and input already queued is handled before
  // it. A quick double click's release, click and dblclick all came before it in every one of 79 double clicks recorded
  // on Windows (Chromium 151, 2026-11-01), so a reader at the release — the highlighter marks on `pointerup` — took the
  // browser's word, and on Windows its trailing space. A held press's first move is input too, and the drag extends from
  // the word this puts in place ({@link followPastLineEnds}). On the document and capturing, so the correction lands
  // before any handler of that input reads the selection.
  const inputs = ['pointermove', 'pointerup', 'pointercancel', 'keydown', 'contextmenu'] as const;
  root.addEventListener('mousedown', pressed);
  owner.addEventListener('selectionchange', correct);
  for (const input of inputs) owner.addEventListener(input, correct, true);
  return (): void => {
    pending = undefined;
    root.removeEventListener('mousedown', pressed);
    owner.removeEventListener('selectionchange', correct);
    for (const input of inputs) owner.removeEventListener(input, correct, true);
  };
}

/** Where a press the layer cancelled would have taken the focus: the nearest focusable ancestor, else nowhere. */
function focusAsPress(root: Element): void {
  const owner = root.ownerDocument;
  const holder = root.parentElement?.closest<HTMLElement>('[tabindex]');
  if (holder !== null && holder !== undefined) holder.focus({ preventScroll: true });
  else if (owner.activeElement instanceof HTMLElement) owner.activeElement.blur();
}

/** Each layer's corrections of the selection that must land before its selection is painted for a frame. */
const SETTLERS = new WeakMap<Element, Set<() => void>>();

/**
 * Registers `settle` to run before `root`'s selection is painted for a frame, in the one order a frame may have: the
 * selection corrected, then painted. Two frame callbacks asked for separately run in the order they were asked for,
 * which is the order of the listeners that asked, so the paint could run first and draw the uncorrected selection.
 *
 * @returns the cleanup that removes it
 */
function settleBeforePaint(root: Element, settle: () => void): () => void {
  const held = SETTLERS.get(root) ?? new Set<() => void>();
  SETTLERS.set(root, held);
  held.add(settle);
  return (): void => {
    held.delete(settle);
  };
}

/** Runs every correction registered for `root` ({@link settleBeforePaint}). */
function settleSelection(root: Element): void {
  for (const settle of SETTLERS.get(root) ?? []) settle();
}

/**
 * Takes a drag's moving end to the end of the line it runs past, which the gap cover alone does not.
 *
 * ## The mechanism, measured 2026-10-24 in Chromium 151
 *
 * Past a line's right edge the pointer is over `.m-text-layer__gaps`, which is not selectable, so Chromium leaves the
 * selection where the LAST move event over the line put it. A move event is a sample of the pointer, not every pixel it
 * crosses, so that event can be a word or two before the end: a drag from the start of *…continue for the term of* to
 * 3 pt past its end, in 20 moves, selected up to *term* and marked nothing of *of*, while a 16 character line in the
 * same 20 moves was whole. The text was not short — each line's text ended within 0.01 px of its box — and the
 * selection, the copy and the markup made from it all lost the same words.
 *
 * So over the cover, the moving end is placed by {@link caretBesideLine}: past a line's end within its band, the end of
 * that line. Between two lines nothing is placed and the selection still holds, which is what the cover is for.
 *
 * **Never on the first drag event,** for {@link holdPressedAnchor}'s reason: that event decides whether the press drags
 * selected text, so the moving end is touched only once Chromium has already made that decision.
 *
 * **Only a selection this press began on a line, or beside one in its band.** A press on the layer outside every band
 * leaves the platform's caret at the page's first letter, and extending that caret to a line's end selected everything
 * from the page's top to there: 318 to 1,155 characters for a press between two lines, right of a short line's end,
 * drifting 1 to 3 px down into its band (the local agent's measurement on Windows, 2026-10-27, in every build since
 * this follower was added). Such a press is {@link holdPressedAnchor}'s to answer, and it selects only what it crosses.
 *
 * @returns the cleanup that removes every listener this added
 */
export function followPastLineEnds(root: HTMLElement): () => void {
  let moves = 0;
  let besideText = false;
  /**
   * The drag's last sample over a line with letters, while the button is held: the browser moves the selection's end by
   * the substitute's letters in its own handling of the move, AFTER this layer's listeners, so the engine's letter is put
   * back on the change that follows ({@link heldToLetters}).
   */
  let onLettersAt: PointerEvent | undefined;
  /** The press's click count, from `mousedown` (`PointerEvent.detail` is 0): a held double or triple click drags by units. */
  let clicks = 1;
  /**
   * The word or line a held double or triple click selected, read on the drag's first move: before the browser's own
   * handling of that move extends it, and after {@link wordsByLetters} has put the engine's unit in place, on that same
   * move at the latest.
   */
  let unit: { readonly text: Text; readonly from: number; readonly to: number } | undefined;
  /** Moves the selection's end to `caret` where it is not there already; one change, so no loop. */
  const extendTo = (caret: { readonly node: Node; readonly offset: number } | null): void => {
    const selection = root.ownerDocument.getSelection();
    const anchor = selection?.anchorNode ?? null;
    if (caret === null || selection === null || anchor === null || !root.contains(anchor)) return;
    if (selection.focusNode === caret.node && selection.focusOffset === caret.offset) return;
    selection.extend(caret.node, caret.offset);
  };
  /**
   * A HELD DOUBLE OR TRIPLE CLICK extends by whole words or lines (`unitAt`), as the browser does on a line with no
   * letters: the unit first selected stays whole, and the end is the far side of the unit the pointer is on, before it
   * or after it. Moved to the bare letter instead, the end selected *commence on the Effec* where the browser selected
   * *commence on the Effective* (Chromium 151, 2026-11-01).
   */
  const extendByUnits = (caret: { readonly node: Node; readonly offset: number } | null): void => {
    const selection = root.ownerDocument.getSelection();
    if (unit === undefined || caret === null || selection === null || caret.node.nodeType !== Node.TEXT_NODE || !root.contains(caret.node)) return;
    const text = caret.node as Text;
    const first = root.ownerDocument.createRange();
    first.setStart(unit.text, unit.from);
    first.setEnd(unit.text, unit.to);
    const side = first.comparePoint(text, caret.offset);
    const [anchor, focus] =
      side === 0
        ? [unit.from, { node: unit.text, offset: unit.to }]
        : side > 0
          ? [unit.from, { node: text, offset: unitAt(text, Math.max(caret.offset - 1, 0), clicks)?.to ?? caret.offset }]
          : [unit.to, { node: text, offset: unitAt(text, caret.offset, clicks)?.from ?? caret.offset }];
    if (selection.anchorNode === unit.text && selection.anchorOffset === anchor && selection.focusNode === focus.node && selection.focusOffset === focus.offset) return;
    selection.setBaseAndExtent(unit.text, anchor, focus.node, focus.offset);
  };
  /** The moving end to `caret`, by letters or, for a held double or triple click, by its units. */
  const follow = (caret: { readonly node: Node; readonly offset: number } | null): void => {
    if (clicks >= 2) extendByUnits(caret);
    else extendTo(caret);
  };
  const pressed = (event: PointerEvent): void => {
    moves = 0;
    onLettersAt = undefined;
    unit = undefined;
    besideText = pressPlace(root, event) !== 'blank';
  };
  const counted = (event: MouseEvent): void => {
    clicks = event.detail;
  };
  const moved = (event: PointerEvent): void => {
    if ((event.buttons & 1) === 0 || !besideText) {
      onLettersAt = undefined;
      return;
    }
    moves += 1;
    if (moves === 1 && clicks >= 2) {
      const selection = root.ownerDocument.getSelection();
      const range = selection !== null && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
      unit =
        range !== null && range.startContainer === range.endContainer && range.startContainer.nodeType === Node.TEXT_NODE && root.contains(range.startContainer)
          ? { text: range.startContainer as Text, from: range.startOffset, to: range.endOffset }
          : undefined;
    }
    // OVER A LINE WITH LETTERS, the moving end is the engine's letter the pointer is on (rule (ii)); found by the letters
    // (`lineUnder`), so over the cover too. Held from the FIRST move, for the corrections that come after the browser's
    // own handling of it (`heldToLetters`): by then the press's drag decision is made, and the first frame of a drag was
    // drawn with the browser's letter while this waited for a second move.
    const line = lineUnder(event);
    onLettersAt = line !== null && RUNS.has(line) ? event : undefined;
    if (moves < 2) return;
    if (!(event.target instanceof Element)) return;
    const overGaps = event.target.closest('.m-text-layer__gaps') !== null;
    if (onLettersAt !== undefined) follow(caretUnder(root, event));
    else if (overGaps) follow(caretBesideLine(root, event.clientX, event.clientY));
  };
  /**
   * RULE (ii) AFTER THE BROWSER: the change its own handling of a move made is corrected to the engine's letter — on the
   * change it reports, or BEFORE THE NEXT FRAME is painted ({@link settleBeforePaint}), whichever comes first.
   * `selectionchange` is a queued task: recorded frame by frame in the development app on Windows, 2026-11-01
   * (`textLayerWalk.mjs`, FLICKER), 26 of 80 frames of a slow drag were drawn with the browser's letter, one from the
   * engine's, while the correction waited for the report; corrected before each frame, 0 of 79.
   */
  const heldToLetters = (): void => {
    if (onLettersAt === undefined || (onLettersAt.buttons & 1) === 0) return;
    follow(caretUnder(root, onLettersAt));
  };
  const released = (): void => {
    onLettersAt = undefined;
  };
  // A PRESS THAT STARTED DRAGGING SELECTED TEXT is the browser's drag and drop, which cancels the pointer: the selection
  // it carries is never moved under it.
  const abandoned = (): void => {
    onLettersAt = undefined;
  };
  const owner = root.ownerDocument;
  const unsettle = settleBeforePaint(root, heldToLetters);
  root.addEventListener('pointerdown', pressed);
  root.addEventListener('mousedown', counted);
  root.addEventListener('pointermove', moved);
  root.addEventListener('dragstart', abandoned);
  owner.addEventListener('selectionchange', heldToLetters);
  owner.addEventListener('pointerup', released, true);
  owner.addEventListener('pointercancel', abandoned, true);
  return (): void => {
    unsettle();
    root.removeEventListener('pointerdown', pressed);
    root.removeEventListener('mousedown', counted);
    root.removeEventListener('pointermove', moved);
    root.removeEventListener('dragstart', abandoned);
    owner.removeEventListener('selectionchange', heldToLetters);
    owner.removeEventListener('pointerup', released, true);
    owner.removeEventListener('pointercancel', abandoned, true);
  };
}

/**
 * Scales each line's text horizontally so it spans exactly its box.
 *
 * The page's own font is not available here, so the browser draws each line in a substitute —
 * measured 2026-09-19 on a 16 pt Helvetica line in the live app: the box is 334 px and the
 * substitute runs 437 px, 31% past the ink. Widening the element does not narrow its glyphs, so the
 * text is measured as it is laid out and scaled by *box ÷ natural*, which is how PDF.js fits its own
 * text layer.
 *
 * **The natural width is the DOM's own layout of the line, read through a range**, never a canvas's
 * measure of the same string: the two lay text out by different rules, and where they differ the
 * fitted line ends short of its box. Measured 2026-10-24 in Chromium 151 on an 80 character line at
 * 14 px: a canvas read 467.40 px where the line laid out at 466.64 in `serif`, and 512.57 where it
 * laid out at 511.80 in `sans-serif`, so the line ended 0.6 px inside its box and a whole line's
 * selection, and the markup made from it, ended there. In `monospace` the two agreed.
 *
 * Every transform is cleared, then every line read, then every line written, so the page lays out
 * once for all its lines rather than once per line.
 *
 * Written onto the elements rather than rendered, because the width it measures exists only after
 * layout, and a state set from a layout effect to feed it back is a second render React's own lint
 * refuses. `transform` is a property this component's render never sets, so a re-render cannot
 * overwrite it.
 *
 * Where nothing is laid out (happy-dom answers every range with an empty box) the lines are left
 * unscaled, which is where they were.
 */
function fitLines(root: HTMLElement): void {
  const lines = [...root.querySelectorAll<HTMLElement>('.m-text-line')];
  for (const element of lines) element.style.transform = '';
  const range = root.ownerDocument.createRange();
  const measured = lines.map((element) => {
    range.selectNodeContents(element);
    return { natural: range.getBoundingClientRect().width, box: Number.parseFloat(getComputedStyle(element).width) };
  });
  lines.forEach((element, at) => {
    const { natural = 0, box = 0 } = measured[at] ?? {};
    // THE LINE'S TURN FIRST (`linePlacement`), so the fit runs along it.
    element.style.transform = natural > 0 && box > 0 ? `rotate(var(--m-line-turn, 0rad)) scaleX(${String(box / natural)})` : 'rotate(var(--m-line-turn, 0rad))';
  });
}

/**
 * The invisible text a person selects and copies.
 *
 * ## What this is, and what it deliberately is not
 *
 * A PDF page on screen is a bitmap; there is nothing in it to select. Every
 * viewer that supports selection puts transparent text over the raster in the
 * places the glyphs are, and lets the browser do the rest — the selection, the
 * caret, the drag, the double-click-to-word, the copy, the accessibility tree,
 * *find in page*. None of that is reimplemented here and none of it should be:
 * a hand-written selection model is a second answer to a question the platform
 * already owns, and it is the answer that will not match the user's other
 * applications.
 *
 * So this component's whole job is **placement**. It is not interactive in the
 * sense the annotation overlay is: it registers no handlers and makes no
 * decisions. It is also not inert — `pointer-events` must reach it or there is
 * nothing to select, which is the one way it differs from `SelectionLayer`.
 *
 * ## The text comes from the KERNEL, and that was measured
 *
 * PDF.js draws these pages and has its own `getTextContent`, which would need no
 * channel at all. Taking it would put two extraction paths in one application:
 * one deciding what the user finds, one deciding what the user copies. Measured
 * 2026-09-08 — on a two-column page drawn row-major the two share **0 of 6
 * lines**, the substrate reading column-major and PDF.js reading straight across
 * the gutter; on a label separated from its value by a wide gap they share
 * **0 of 2**. A user could search for a phrase, be told it is there, select it,
 * and copy something else.
 *
 * ## Two conversions, both named, and neither invented here
 *
 * The channel's boxes are display space at scale 1 — `/Rotate` applied, no zoom
 * — because the crop box belongs to PDF.js and deriving one main-side would be a
 * second opinion about it. So a box becomes a CSS rectangle in two steps:
 * `toPdf` through the page's transform **at scale 1**, then `toViewport` through
 * the same page **at the current zoom**.
 *
 * Multiplying the reported box by the zoom would also work and is rejected: it
 * is a third implementation of a conversion `annotationSpace.ts` owns, and its
 * rotation handling is invisible at rotation 0 — which is precisely how the
 * substrate's own coordinate brand was wrong for weeks without a single test
 * noticing.
 *
 * ## Why the text is scaled rather than positioned per glyph
 *
 * A line's box is where its glyphs are; the font that drew them is not
 * available here and would not match a web font anyway. So each line is one
 * element stretched to its box, with the text scaled horizontally to fill it.
 * Selection then follows the line, and a partial selection lands within a
 * character or two of where the pointer is — which is what every viewer that
 * does this achieves, and is why the text is transparent rather than merely
 * hidden: a person dragging across a page must see the browser's own selection
 * highlight land on the words.
 *
 * ## It now paints a search's matches, and that is still placement
 *
 * The paragraph above said this component "registers no handlers and makes no
 * decisions". It still registers none. What it gained is one effect that turns
 * a search into DOM ranges over the nodes it just rendered, because those nodes
 * are its own and the alternative is a second component reaching into them.
 *
 * The matches are recomputed HERE from the same lines this layer drew, rather
 * than taken from `document.searchPage`'s offsets. That is not duplication of
 * the search — it is the same resolver, `findInLines`, run over the text the
 * reader is actually looking at. Taking the channel's offsets would put a
 * correspondence between two strings at the call site: the channel normalises
 * before matching, and NFC can change a line's length, so an offset computed
 * there is not an index into the string rendered here unless something states
 * that it is. `CLAUDE.md`'s page-index finding is that shape exactly, and the
 * remedy it names is to remove the second frame rather than to write the
 * correspondence down.
 */
export function TextLayer({
  lines,
  page,
  geometry,
  search,
  painter,
}: TextLayerProps): ReactElement | null {
  const container = useRef<HTMLDivElement | null>(null);
  // EACH LINE'S LETTERS ON SCREEN (`letterRun`), once per page and zoom: where a line with letters is laid out
  // (`linePlacement`) and what every rule here reads (`RUNS`, set from these after layout).
  const runs = useMemo(() => lines.map((line) => (line.direction === undefined ? letterRun(line.letters, line.text.length, geometry) : null)), [geometry, lines]);
  const layout = useMemo(() => layoutOrder(lines), [lines]);

  // THIS LAYER'S CONVERSION, registered against its element for `readTextSelection`. The same
  // transform the lines below are placed with, so a point read off the layer maps back through
  // exactly the conversion that put the text there.
  useEffect(() => {
    const root = container.current;
    if (root === null) return undefined;
    const shownNow = overlayTransform(geometry);
    LAYERS.set(root, {
      page,
      toPdf: (x, y) => {
        const point = toPdf(viewportPoint(x, y), shownNow);
        return { x: point.x, y: point.y };
      },
    });
    return (): void => {
      LAYERS.delete(root);
    };
  }, [geometry, page, lines.length]);

  // A DRAG KEEPS ITS PRESS (`holdPressedAnchor`): on this element, so a press anywhere else is the platform's alone.
  // Keyed on whether the element exists, which is whether there are lines (the early return below), and not on
  // their count, so a version that changes the count mid-drag does not drop the press.
  const hasLines = lines.length > 0;
  useEffect(() => {
    const root = container.current;
    return root === null ? undefined : holdPressedAnchor(root);
  }, [hasLines]);
  // AND ITS MOVING END REACHES THE END OF A LINE IT RUNS PAST (`followPastLineEnds`), keyed as the press is.
  useEffect(() => {
    const root = container.current;
    return root === null ? undefined : followPastLineEnds(root);
  }, [hasLines]);
  // A DOUBLE CLICK SELECTS THE ENGINE'S WORD (`wordsByLetters`), keyed as the press is.
  useEffect(() => {
    const root = container.current;
    return root === null ? undefined : wordsByLetters(root);
  }, [hasLines]);
  // A COPY OF THE SELECTION carries its text as `readTextSelection` reads it (`copySelectedText`). On the document, since
  // a selection begun beside the layer sends its `copy` to an element outside it; a second mounted layer's listener
  // finds the copy already answered.
  useEffect(() => {
    const root = container.current;
    return root === null ? undefined : copySelectedText(root.ownerDocument);
  }, [hasLines]);

  // FITTED AFTER LAYOUT AND BEFORE PAINT, so no frame shows the unfitted text under a drag. Again
  // on a new zoom: the font size is the box's height, and the substitute's width does not scale
  // with it exactly.
  useLayoutEffect(() => {
    const root = container.current;
    if (root === null) return;
    fitLines(root);
    // EACH LINE'S LETTERS ON SCREEN, once per layout (ADR-0280, Decision 4): the geometry every rule here reads.
    // BY THE LINE'S OWN INDEX: the elements are in layout order, which is not always the runs' (`layoutOrder`).
    root.querySelectorAll('[data-text-line]').forEach((element) => {
      const run = runs[Number(element.getAttribute('data-text-line'))] ?? null;
      if (run === null) RUNS.delete(element);
      else RUNS.set(element, run);
    });
    LAYOUT.version += 1;
  }, [runs]);

  // RULE (i): THE SELECTION IS PAINTED FROM ITS RANGE ALONE (`paintSelection`), on every change of it and once the
  // geometry under it moves; the browser's own highlight is transparent (`app.css`).
  const surface = useRef<SVGSVGElement | null>(null);
  useEffect(() => {
    const root = container.current;
    const drawn = surface.current;
    if (root === null || drawn === null) return undefined;
    const paint = (): void => {
      paintSelection(root, drawn);
    };
    // AND BEFORE THE NEXT FRAME WHILE A DRAG MOVES IT, corrected first (`settleSelection`): `selectionchange` is a queued
    // task, and the browser may draw a frame after a move has changed the selection and before the change is reported.
    // Recorded frame by frame in the development app on Windows, 2026-11-01 (`textLayerWalk.mjs`, FLICKER, reading each
    // frame after the application's own frame callbacks): with the correction waiting for the report, 26 of 80 frames
    // of a slow drag were drawn with the browser's letter, one from the engine's; corrected and painted here, 0 of 79.
    // Only the layer the selection is in, or whose shapes it is leaving, asks; a paint that changes nothing writes
    // nothing (`drawShapes`).
    let frame: number | undefined;
    const beforeFrame = (event: PointerEvent): void => {
      if ((event.buttons & 1) === 0 || frame !== undefined) return;
      const selection = root.ownerDocument.getSelection();
      const holds = (node: Node | null | undefined): boolean => node !== null && node !== undefined && root.contains(node);
      if (!holds(selection?.anchorNode) && !holds(selection?.focusNode) && drawn.childElementCount === 0) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        // CORRECTED, THEN PAINTED (`settleBeforePaint`): a drag's end the browser moved by its own letters is put on the
        // engine's before this frame shows it.
        settleSelection(root);
        paint();
      });
    };
    // ONLY A LAYER THAT ALREADY SHOWS A SELECTION is painted again here, when its geometry moves under it; the selection is
    // not even asked for otherwise. A layer whose lines just arrived cannot hold the selection, since its text did not
    // exist, a change of geometry changes no selection, and any later selection reaches it through `selectionchange`.
    // Profiled in the development app on Windows, 2026-11-01 (`frameTimes.mjs`, `--scenarios arrive --arrive-profile`):
    // painting every arriving page cost 4.5 to 5.3 ms of its own time a page in a scroll with nothing selected, and
    // reading only the selection's two end nodes still cost 4.9 to 6.8.
    if (drawn.childElementCount > 0) paint();
    root.ownerDocument.addEventListener('selectionchange', paint);
    root.ownerDocument.addEventListener('pointermove', beforeFrame, true);
    return (): void => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      root.ownerDocument.removeEventListener('selectionchange', paint);
      root.ownerDocument.removeEventListener('pointermove', beforeFrame, true);
    };
  }, [geometry, lines]);
  // THE DEFAULT IS RESOLVED IN THE EFFECT, not here: `sharedPainter` reads
  // `globalThis`, and reading it during render would fix the answer before a
  // test could arrange an environment. `undefined` means "ask"; an explicit
  // `null` means "record nowhere" and is not overridden. The layer paints the
  // matches itself either way (`paintMatches`).
  const askedFor = painter;

  const matchSurface = useRef<SVGSVGElement | null>(null);
  useEffect(() => {
    const given = askedFor === undefined ? sharedPainter() : askedFor;
    const root = container.current;
    const drawn = matchSurface.current;
    if (root === null || drawn === null) return undefined;
    // THE MATCHES ARE PAINTED HERE whether or not a registry exists to record them (`paintMatches`).
    const sink = given ?? { setPage: (): void => undefined };

    // A CLEANUP THAT ALWAYS RUNS, including on the paths that paint nothing.
    // A page scrolled out of view unmounts, and a contribution left behind
    // would paint ranges over nodes that are gone — which is not a visual
    // defect but a growing set of detached ranges the registry keeps alive.
    const forget = (): void => {
      sink.setPage(page, null);
      paintMatches(root, drawn, [], []);
    };

    if (search === undefined || search.query === '') {
      forget();
      return forget;
    }

    const found = findInLines(
      lines.map((line) => line.text),
      search.query,
      search.options,
    );
    // A PATTERN THAT DOES NOT COMPILE PAINTS NOTHING, and is not an error here.
    // The find bar has its own state for it and says so; a layer that threw
    // would take the page down for a half-typed regex.
    if (!found.ok) {
      forget();
      return forget;
    }

    const all: Range[] = [];
    const active: Range[] = [];
    for (const match of found.value) {
      const range = rangeOf(root, match);
      if (range === null) continue;
      all.push(range);
      if (
        search.active?.page === page &&
        search.active.line === match.line &&
        search.active.offset === match.offset
      ) {
        active.push(range);
      }
    }
    sink.setPage(page, { all, active });
    paintMatches(root, drawn, all, active);
    return forget;
    // GEOMETRY TOO: the matches' shapes are the letters on screen, which a zoom or a turn moves.
  }, [askedFor, geometry, lines, page, search]);

  // NOTHING AT ALL RATHER THAN AN EMPTY SURFACE, which is `AnnotationOverlay`'s
  // rule and `SelectionLayer`'s: an element over the page that holds nothing is
  // a thing that can go wrong silently, and *absent* is checkable in a way
  // *empty* is not. It also matters here in particular — an empty layer that
  // accepts pointer events would swallow drags meant for the page.
  if (lines.length === 0) return null;

  return (
    <div className="m-text-layer" data-text-layer={String(page)} ref={container}>
      {/* FIRST, so every line paints and hit-tests above it: what a drag meets between the lines (`.m-text-layer__gaps`). */}
      <div className="m-text-layer__gaps" aria-hidden="true" />
      {/* THE SELECTION AS PAINTED (`paintSelection`), under the lines and taking no pointer, so it never hit-tests. */}
      {/* A SEARCH'S MATCHES AS PAINTED (`paintMatches`), beneath the selection. */}
      <svg aria-hidden="true" className="m-text-layer__matches" ref={matchSurface} />
      <svg aria-hidden="true" className="m-text-layer__selection" ref={surface} />
      {/* IN LAYOUT ORDER, which is what a selection runs through (`layoutOrder`); each line keeps its index. */}
      {layout.map((index) => {
        const line = lines[index];
        if (line === undefined) return null;
        const { left, top, width, height, turn } = linePlacement(line, runs[index] ?? null, geometry);

        return (
          <span
            className="m-text-line"
            // THE READING-ORDER INDEX, which is what a line is identified by
            // here: the lines are one page's answer at one version, replaced
            // whole when the version moves, so an index is stable across a
            // re-render in the way a position in a re-fetched array is not.
            data-text-line={String(index)}
            // ON A LINE OF BOTH DIRECTIONS ONLY (ADR-0280, 2026-12-20): the browser lays it out by this, as it was typed.
            dir={line.direction}
            key={index}
            style={{
              left: `${String(left)}px`,
              top: `${String(top)}px`,
              width: `${String(width)}px`,
              height: `${String(height)}px`,
              // The line's own height, so a selection highlight is the height of
              // the text rather than of the CSS default.
              fontSize: `${String(height)}px`,
              // THE LINE'S TURN, which `fitLines` writes before its fit (`linePlacement`).
              ['--m-line-turn' as string]: `${String(turn)}rad`,
              // FITTED FROM WHERE IT BEGINS: a line that runs from the right overflows at its left.
              ...(line.direction === 'rtl' ? { transformOrigin: '100% 0' } : {}),
            }}
          >
            {line.text}
          </span>
        );
      })}
    </div>
  );
}

/**
 * WHERE A LINE'S ELEMENT IS LAID OUT, in the layer's pixels, and its turn in radians clockwise on screen.
 *
 * A line with letters is laid along them: its element's top-left at the band's top over the first letter, as long as
 * the letters run and as tall as the band, turned to the line's angle (`fitLines` writes the turn). The browser's own
 * handling of the line — a click inside a selection, a caret, the accessibility tree's boxes — then meets text lying
 * where the page's does. Placed in the line's upright box instead, a line on a turned page was an upright box as tall
 * as the line is long, its text fitted into a width the height of a letter: `scaleX(0.000828)` on a page turned 90
 * degrees (Chromium 151, 2026-11-01). There a double click after a drag selected its word and Chromium itself then
 * removed the selection, with no call from this application (every `Selection` method traced); on the upright page the
 * same gestures kept it.
 *
 * A line placed as before keeps the box the engine reported (`engineBoxOnScreen`), upright.
 */
function linePlacement(
  line: TextLayerLine,
  run: LetterRun | null,
  geometry: OverlayPage,
): { readonly left: number; readonly top: number; readonly width: number; readonly height: number; readonly turn: number } {
  if (run === null) {
    const box = engineBoxOnScreen(line.box, geometry);
    return line.direction === undefined ? { ...box, turn: 0 } : boxPlacement(line.letters, box, line.direction === 'rtl', geometry);
  }
  const [below, above] = run.band;
  return {
    left: run.origin.x + run.up.x * above,
    top: run.origin.y + run.up.y * above,
    width: run.edges.at(-1) ?? 0,
    height: above - below,
    turn: Math.atan2(run.along.y, run.along.x),
  };
}

/**
 * One match as a DOM range over the line elements it covers.
 *
 * ## Why it walks the rendered nodes rather than trusting the index
 *
 * The line elements carry `data-text-line`, and the match carries a line index
 * into the same array that produced them — so `children[match.line]` would be
 * right. It is queried by attribute anyway, because the two agree by
 * construction and disagreeing is exactly the failure this returns `null` for:
 * a layer mid-update, a line the browser has not laid out yet. A `null` paints
 * one match less; an index into the wrong node paints a highlight over the
 * wrong words, which reads as the search being wrong.
 *
 * ## The two ends may be different elements
 *
 * A match that spans a wrap starts in one line and ends in the next, and a
 * `Range` across two elements is exactly what the Custom Highlight API paints
 * as one region. That is the whole reason `LineMatch` reports its end as a
 * `(line, offset)` pair rather than a length.
 *
 * @returns the range, or `null` when either end cannot be located.
 */
function rangeOf(root: HTMLElement, match: LineMatch): Range | null {
  const start = textNodeOf(root, match.line);
  const end = textNodeOf(root, match.endLine);
  if (start === null || end === null) return null;
  // CLAMPED, because a `Range` throws on an offset past its node's length and
  // one bad match must not take the whole page's highlighting with it. The
  // clamp cannot fire while the layer and the search read the same lines; it is
  // here for the moment they do not.
  const from = Math.min(match.offset, start.length);
  const to = Math.min(match.endOffset, end.length);
  const range = root.ownerDocument.createRange();
  range.setStart(start, from);
  range.setEnd(end, to);
  return range;
}

/** The text node inside the `index`-th rendered line, or `null`. */
function textNodeOf(root: HTMLElement, index: number): Text | null {
  const element = root.querySelector(`[data-text-line="${String(index)}"]`);
  const node = element?.firstChild ?? null;
  // A TEXT NODE SPECIFICALLY. `firstChild` is one whenever the line rendered
  // its string, and an element there would mean this component grew a wrapper
  // — at which point every offset below is measured against the wrong thing and
  // the honest answer is to paint nothing until someone updates this.
  return node !== null && node.nodeType === Node.TEXT_NODE ? (node as Text) : null;
}
