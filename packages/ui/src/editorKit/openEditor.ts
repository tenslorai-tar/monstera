import type { BlockMarkSet, FaceStyle, PARAGRAPH_ALIGNMENTS } from '@monstera/contract';

import { WORDS_NOT_WRITTEN_DIALOG_ID, WORDS_NOT_WRITTEN_RESULT } from '../dialogs/wordsNotWritten.js';
import { type FormatAction as KitAction, type StyleValue, format } from './format.js';
import { type Alignment, type FormatState as KitState, type RunStyle, isCollapsed, styleAt } from './model.js';
import type { EditorStore } from './store.js';
import type { Nudge } from '../textPlacement.js';

/**
 * The open kit editor, as the commands and panels that format it see it
 * ([ADR-0180](../../../../docs/DECISIONS/0180-formatting-is-marks-over-a-blocks-words-and-a-block-is-moved-resized-and-added-by-its-own-commands.md),
 * [ADR-0271](../../../../docs/DECISIONS/0271-the-edit-text-editor-is-rebuilt-on-the-kept-writer.md) section 3).
 *
 * ## One editor at a time, and a command asks *is there one*
 *
 * A formatting command is a projection like any other (ribbon, shortcut, palette), and a projection has no editor to
 * hand: the editor lives in a component. This holds the one that is open, registered by it for its life, so a command's
 * `when` can say *an editor is open* and its `run` can act on it, with no second wiring place (B3a).
 *
 * ## The state is the STORE'S, subscribed
 *
 * What the controls show — Bold pressed, the size in the field — is the kit store's format state, published by the
 * store on every change and read through {@link openEditorSnapshot}, one object per change. Nothing reads the DOM: the
 * selection the state is of is the model's, which keeps the words a control acts on when a field takes the focus.
 */
export interface OpenEditor {
  readonly store: EditorStore;
  /** The editable surface, for the focus to go back to. */
  readonly root: () => HTMLElement | null;
  /** What is done to the BLOCK rather than to its words: removed, or placed by one key's step. */
  readonly block: {
    readonly remove: () => void;
    readonly nudge: (nudge: Nudge) => void;
  };
  /** Writes the words and closes the editor, as a press outside it does. */
  readonly finish: () => void;
  /** Whether it holds words a write refused, which are in no document (ADR-0278). */
  readonly held: () => boolean;
  /** Puts the page's text back and closes, as Escape in a refused editor does. */
  readonly putBack: () => void;
  /** The names of the fonts the page's text is drawn in: the picker's *In this document*. */
  readonly fonts: readonly string[];
  /** The chain's faces for the words in `face` (the kit's face key), from the block's read on open; absent while read. */
  readonly faces?: (face: string) => EditorFaces | undefined;
  /**
   * The family a person is told words in `face` are in, or `undefined` where there is none to name. A face key is the
   * kit's own (`run:3` for a run whose font the page does not name) and is never shown as it is.
   */
  readonly familyOf: (face: string) => string | undefined;
}

/** The chain's faces for the words at the selection: the picker's *Closest matches*, and the styles each family has. */
export interface EditorFaces {
  /** Best first, one per family, Monstera's choice among them. */
  readonly closest: readonly { readonly family: string; readonly styles: readonly FaceStyle[] }[];
  /** The family Monstera sets a new word in, which the picker marks. */
  readonly chosen: string | undefined;
}

/** A formatting action as a command or a panel asks it: the contract's names for the letters' properties. */
export type FormatAction =
  | { readonly kind: 'toggle'; readonly property: 'bold' | 'italic' | 'underline' | 'strike' }
  | { readonly kind: 'rise'; readonly rise: 'superscript' | 'subscript' }
  | { readonly kind: 'set'; readonly change: { readonly [K in 'family' | 'size' | 'colour' | 'highlight' | 'spacing']?: BlockMarkSet[K] | null } }
  | { readonly kind: 'align'; readonly align: (typeof PARAGRAPH_ALIGNMENTS)[number] }
  | { readonly kind: 'indent'; readonly steps: number }
  | { readonly kind: 'list'; readonly list: 'bullet' | 'number' }
  | { readonly kind: 'spacing'; readonly lineSpacing: number | null }
  | { readonly kind: 'space-after'; readonly points: number | null };

/** What the words at the selection are, as the controls show them: a toggle is pressed where every letter has it. */
export interface FormatState {
  readonly bold: boolean;
  readonly italic: boolean;
  readonly underline: boolean;
  readonly strike: boolean;
  readonly size?: number;
  readonly colour?: { readonly r: number; readonly g: number; readonly b: number };
  readonly highlight?: { readonly r: number; readonly g: number; readonly b: number };
  readonly spacing?: number;
  readonly family?: string;
  readonly rise?: 'superscript' | 'subscript';
}

/** How the paragraph at the selection is set, for the fields that show a paragraph's setting. */
export interface ParagraphState {
  readonly align?: Alignment;
  readonly lineSpacing?: number;
  readonly spaceAfter?: number;
}

/**
 * The attribute that marks an element whose focus is the open editor's own (the owner's K11): the Properties panel's text
 * section. A focus moving into it does not finish the editor; the section finishes it when the focus leaves both.
 */
export const KEEPS_EDITOR = 'data-keeps-editor';

let open: OpenEditor | undefined;
let unsubscribeStore: (() => void) | undefined;
const listeners = new Set<() => void>();
/** Counts every change a subscriber can see: the editor opening, closing, or what {@link openEditorSnapshot} shows moving. */
let revision = 0;

const announce = (): void => {
  revision += 1;
  for (const listener of [...listeners]) listener();
};

/** What {@link openEditorSnapshot} last showed, as one comparable string, while an editor is open. */
let shownKey: string | undefined;

/**
 * A change in the open editor's store, announced ONLY WHERE WHAT A SUBSCRIBER READS MOVED: its words' state, its
 * paragraph's, its fonts or its faces. A letter typed changes none of them, and announcing it anyway re-rendered the
 * Properties panel and recomputed every command's `when` on every key (the local agent's measurement on the owner's
 * laptop, 2026-10-27: keystrokes from 12 / 23 ms at M1 to 22 / 36 ms).
 */
const storeChanged = (): void => {
  const key = JSON.stringify(shownNow());
  if (key === shownKey) return;
  shownKey = key;
  announce();
};

/** Registers the open editor; the answer unregisters it. */
export function registerEditor(editor: OpenEditor): () => void {
  unsubscribeStore?.();
  open = editor;
  unsubscribeStore = editor.store.subscribe(storeChanged);
  shownKey = JSON.stringify(shownNow());
  announce();
  return () => {
    if (open !== editor) return;
    unsubscribeStore?.();
    unsubscribeStore = undefined;
    open = undefined;
    shownKey = undefined;
    announce();
  };
}

/** Whether an editor is open: what every formatting command's `when` asks. */
export const editorIsOpen = (): boolean => open !== undefined;

/** An editor whose refused words the person chose to discard: held no longer, while it closes. */
const discarded = new WeakSet<OpenEditor>();

/** Whether the open editor holds words a write refused: unsaved work the status bar says so of (ADR-0278 Decision 4). */
export const editorHoldsWords = (): boolean => open !== undefined && !discarded.has(open) && open.held();

/** How the leaving question is asked: the application's dialog host, bound once (ADR-0278). */
type LeaveQuestion = (id: typeof WORDS_NOT_WRITTEN_DIALOG_ID, props: Record<string, never>) => Promise<unknown>;
let question: LeaveQuestion | undefined;

/** Binds the dialog host {@link leaveOpenEditor} asks through; the answer unbinds it. */
export function answerLeavingWith(ask: LeaveQuestion): () => void {
  question = ask;
  return () => {
    if (question === ask) question = undefined;
  };
}

/** Told by the open editor when what {@link editorHoldsWords} answers changed, for its subscribers to read again. */
export function editorHeldChanged(): void {
  announce();
}

/**
 * THE ONE RULE EVERY ROUTE THAT WOULD END AN EDITOR AWAITS FIRST (ADR-0278): the tool changing, the document switching or
 * closing, the window closing, split view, a command that moves the version. `true` is *go on*.
 *
 * With no editor open, or one holding no refused words, it answers at once and asks nothing, so a route ends such an
 * editor as it always has. With refused words it asks *Your words were not written*: Keep editing — the default, and what
 * a dismissal answers — puts the focus back in the editor and answers *stay*; Discard puts the page's text back and
 * answers *go on*. A route that does not await this is the silent loss the ADR records. With no dialog host bound it
 * answers *stay*: a question nobody can ask is never a discard.
 *
 * A ROUTE WHOSE NEXT STEP IS TIMED tests {@link editorHoldsWords} first and awaits this only then: an `await` yields even
 * on the answer that asks nothing, and a command that entered its document's lane one turn late was overtaken by a save
 * copy sent after it (measured 2026-10-30, `orderedClient.test.ts` and `writeMarkers.test.ts`).
 */
export async function leaveOpenEditor(): Promise<boolean> {
  const editor = open;
  if (editor === undefined || !editorHoldsWords()) return true;
  if (question === undefined) return false;
  const answer = WORDS_NOT_WRITTEN_RESULT.safeParse(await question(WORDS_NOT_WRITTEN_DIALOG_ID, {}));
  // THE EDITOR THAT WAS ASKED ABOUT: one closed while the question stood holds nothing more to keep.
  if (open !== editor) return true;
  if (answer.success && answer.data === 'discard') {
    // HELD NO LONGER AT ONCE, so the route that goes on is not asked again before the editor has closed.
    discarded.add(editor);
    editor.putBack();
    announce();
    return true;
  }
  refocusOpenEditor();
  return false;
}

/** Subscribes to the editor opening, closing and anything it shows changing. */
export function onEditorChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whether a focus arriving at `node` stays with the open editor: inside an element marked {@link KEEPS_EDITOR}. */
export function keepsEditor(node: EventTarget | null): boolean {
  return node instanceof Element && node.closest(`[${KEEPS_EDITOR}]`) !== null;
}

/** Whether a focus going to `node` leaves the open editor altogether: not into its frame, and not into what keeps it. */
export function leavesEditor(node: EventTarget | null): boolean {
  if (keepsEditor(node)) return false;
  const frame = openFrame();
  if (frame === undefined) return false;
  return !(node instanceof Node && frame.contains(node));
}

/**
 * Whether `node` is inside the open editor's frame: what lies under the pointer there is the editor's words, whatever
 * the page has beneath them. A layer that hit-tests the page by geometry (a link's box) asks this, because it hears the
 * pointer before the editor on top of it does.
 */
export function withinOpenEditor(node: EventTarget | null): boolean {
  const frame = openFrame();
  return frame !== undefined && node instanceof Node && frame.contains(node);
}

/** The open editor's frame, or its surface where it has none, or `undefined` while no editor is open. */
function openFrame(): Element | undefined {
  const surface = open?.root();
  if (surface === undefined || surface === null) return undefined;
  return surface.closest('[data-kit-frame]') ?? surface;
}

/** Finishes the open editor, for a surface that keeps it and is left. */
export function finishOpenEditor(): boolean {
  if (open === undefined) return false;
  open.finish();
  return true;
}

/** Puts the focus back in the open editor's words, after a value control that took it was used. */
export function refocusOpenEditor(): void {
  // WITHOUT SCROLLING: handing the focus back is not a request to move the page.
  open?.root()?.focus({ preventScroll: true });
}

/** Removes the open block from the page when the editor next writes: its words go, which is what removes a block. */
export function removeOpenBlock(): boolean {
  if (open === undefined) return false;
  open.block.remove();
  return true;
}

/** Places the open block one step, as a key does a drag. */
export function nudgeOpenBlock(nudge: Nudge): boolean {
  if (open === undefined) return false;
  open.block.nudge(nudge);
  return true;
}

/** The fonts of the page the open editor is on, or none with no editor open. */
export function openEditorFonts(): readonly string[] {
  return open?.fonts ?? [];
}

/** Runs `action` on the open editor, answering whether anything changed. */
export function formatOpenEditor(action: FormatAction): boolean {
  if (open === undefined) return false;
  return format(open.store, kitAction(action));
}

/** A command's action in the kit's terms: the family a mark names is the face the kit draws and keeps. */
function kitAction(action: FormatAction): KitAction {
  if (action.kind !== 'set') return action;
  const change: { [K in StyleValue]?: RunStyle[K] | null } = {};
  const { family, size, colour, highlight, spacing } = action.change;
  if (family !== undefined) change.face = family;
  if (size !== undefined) change.size = size;
  if (colour !== undefined) change.colour = colour;
  if (highlight !== undefined) change.highlight = highlight;
  if (spacing !== undefined) change.spacing = spacing;
  return { kind: 'set', change };
}

/** The kit's state as the controls show it: a mixed toggle is not pressed, and each value is the one most letters use. */
function shownState(state: KitState, here: RunStyle, familyOf: OpenEditor['familyOf']): FormatState {
  const family = familyOf(state.face.value);
  return {
    bold: state.bold === 'on',
    italic: state.italic === 'on',
    underline: state.underline === 'on',
    strike: state.strike === 'on',
    size: state.size.value,
    colour: state.colour.value,
    ...(here.highlight === null ? {} : { highlight: here.highlight }),
    ...(here.spacing === 0 ? {} : { spacing: here.spacing }),
    ...(family === undefined ? {} : { family }),
    ...(state.superscript === 'on' ? { rise: 'superscript' as const } : state.subscript === 'on' ? { rise: 'subscript' as const } : {}),
  };
}

/** What the words at the selection are now, for the controls that show a state; `undefined` with no editor open. */
export function openEditorState(): FormatState | undefined {
  if (open === undefined) return undefined;
  const { model, selection, pending } = open.store.get();
  const here = pending ?? styleAt(model, isCollapsed(selection) ? selection.focus : selection.anchor);
  return shownState(open.store.format(), here, open.familyOf);
}

/** How the paragraph at the caret is set; `undefined` with no editor open. */
export function openParagraphState(): ParagraphState | undefined {
  if (open === undefined) return undefined;
  const { model, selection } = open.store.get();
  const paragraph = model.paragraphs[selection.focus.paragraph];
  return paragraph === undefined ? undefined : { align: paragraph.align, lineSpacing: paragraph.lineSpacing, spaceAfter: paragraph.spaceAfter };
}

/**
 * The chain's faces for the words at the selection: those of the face they are in, else of the face they were in on the
 * page (a family the person chose is not one the read answered), else none.
 */
export function openEditorFaces(): EditorFaces | undefined {
  if (open?.faces === undefined) return undefined;
  const { model, selection, pending } = open.store.get();
  const at = isCollapsed(selection) ? selection.focus : selection.anchor;
  const here = pending ?? styleAt(model, at);
  const paragraph = model.paragraphs[at.paragraph];
  let offset = 0;
  const run = paragraph?.runs.find((each) => {
    offset += each.text.length;
    return offset >= at.offset;
  });
  return open.faces(here.face) ?? (run?.base === undefined ? undefined : open.faces(run.base.face));
}

/** What a control showing the open editor reads: its words' state, its paragraph's, its page's fonts and its faces. */
export interface EditorSnapshot {
  readonly state: FormatState | undefined;
  readonly paragraph: ParagraphState | undefined;
  readonly fonts: readonly string[];
  readonly faces: EditorFaces | undefined;
}

let snapshot: { readonly revision: number; readonly value: EditorSnapshot } | undefined;

/** `useSyncExternalStore`'s snapshot: ONE OBJECT PER REVISION, the same object until something it shows changes. */
export function openEditorSnapshot(): EditorSnapshot {
  if (snapshot?.revision !== revision) snapshot = { revision, value: shownNow() };
  return snapshot.value;
}

/** What a control showing the open editor reads, made now. */
function shownNow(): EditorSnapshot {
  return { state: openEditorState(), paragraph: openParagraphState(), fonts: openEditorFonts(), faces: openEditorFaces() };
}

/** The sizes a step up or down moves through, a word processor's list. */
const SIZE_STEPS = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72] as const;
/** The largest a step goes; past the list it moves by ten, to the contract's bound. */
const MAX_STEPPED_SIZE = 400;

/** The size one step up (`+1`) or down (`-1`) from `size`: the next on the list, then tens past it, never under one. */
export function steppedSize(size: number, direction: 1 | -1): number {
  if (direction === 1) {
    const next = SIZE_STEPS.find((step) => step > size);
    return next ?? Math.min(MAX_STEPPED_SIZE, Math.floor(size / 10) * 10 + 10);
  }
  const top = SIZE_STEPS[SIZE_STEPS.length - 1] ?? 72;
  if (size > top) return Math.max(top, Math.ceil(size / 10) * 10 - 10);
  const previous = [...SIZE_STEPS].reverse().find((step) => step < size);
  return previous ?? Math.max(1, size - 1);
}
