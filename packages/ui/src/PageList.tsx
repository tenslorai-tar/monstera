import { useLingui } from '@lingui/react';
import type { ContractClient, DispatchableCommand } from '@monstera/contract';
import type { DocId, DocVersion, MessageKey } from '@monstera/shared';
import type React from 'react';
import {
  type ReactElement,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { flushSync } from 'react-dom';

import { AnnotationLayer } from './AnnotationLayer.js';
import { AnnotationOverlay } from './AnnotationOverlay.js';
import { type MarkLook, selectionLook } from './markLook.js';
import { MarkLookLayer } from './MarkLookLayer.js';
import { type OverlayPage, overlayTransform } from './annotations/annotationSpace.js';
import type { AnnotationSelection, LinkSelection } from './annotations/selectTool.js';
import { SelectionLayer } from './SelectionLayer.js';
import type { TextEditing } from './editText/editing.js';
import type { PatchArea } from './editText/AreaPatch.js';
import { EditTextPage } from './editText/EditTextPage.js';
import { shownTextOf } from './editText/pdfjsFaces.js';
import { type ObjectEditing, ObjectEditPage } from './ObjectEditLayer.js';
import { type FieldEditing, FieldDesignLayer } from './forms/FieldDesignLayer.js';
import { type TabOrderEditing, TabOrderLayer } from './forms/TabOrderLayer.js';
import { keysByPage } from './forms/fieldSelection.js';
import { InlineWriter } from './InlineWriter.js';
import type { Draft, WriteRequest } from './pageWriting.js';

/** What a press on the page edits, when a mode rather than a drawing tool holds the tool slot. */
export type PageEditing = TextEditing | ObjectEditing | FieldEditing | TabOrderEditing;

/** The one pending request for words on a page, its draft, and where its answer goes (ADR-0154). */
export interface PageWriting {
  /** Which request this is, one number per request in the window. */
  readonly id: number;
  readonly request: WriteRequest;
  readonly draft: Draft;
  readonly onDone: (words: string | undefined) => void;
}
import { TextLayer, type TextLayerLine, readTextSelection } from './TextLayer.js';
import { type FollowedLink, LinkLayer, useLinkPointer } from './LinkLayer.js';
import { type DifferenceMark, DifferenceLayer } from './DifferenceLayer.js';
import type { Spot } from './accessibility/view.js';
import { SpotlightLayer } from './SpotlightLayer.js';

/** What a mark over a page sits on: the paper. */
const ON_PAPER: readonly string[] = ['--page'];

/** No marks on a page, one identity for every page without any. */
const NO_MARKS: readonly DifferenceMark[] = [];
const NO_SPOTS: readonly Spot[] = [];
const NO_FIELDS: readonly ListedField[] = [];
const NO_INDICES: ReadonlySet<number> = new Set();
/** A page list with no holder (the side-by-side view's): nothing held, and nothing to subscribe to. */
const NO_HELD: readonly HeldLook[] = [];
const NO_HELD_LOOKS = (): readonly HeldLook[] => NO_HELD;
const NO_HELD_SUBSCRIBE = (): (() => void) => () => undefined;
import { type PageAnnotation, usePageAnnotations } from './usePageAnnotations.js';
import { usePageRotations } from './usePageRotations.js';
import { type PagePlans, type PlannedPage, plannedRotation } from './pagePlan.js';
import { usePlannedPages } from './usePlannedPages.js';
import { type PageTextAnswer, usePageText } from './usePageText.js';
import { type PageLinkOnPage, usePageLinks } from './usePageLinks.js';
import { useSettledPages } from './useSettledPages.js';
import { FormLayer, type PageFill } from './forms/FormLayer.js';
import type { FieldProblem } from './forms/fieldCheck.js';
import type { ListedField } from './forms/fieldFill.js';
import { usePageFormFields } from './forms/usePageFormFields.js';
import { useSelectedTextPages } from './useSelectedTextPages.js';
import {
  ANNOTATION_SURFACE_LABEL,
  PAGE_IMAGE_ONLY,
  PAGE_LIST_LABEL,
  PAGE_NOT_DRAWN,
  PAGE_OPENING,
  PAGE_PICTURE_NOT_SHOWN,
  TEXT_EDIT_RECOGNISE,
} from './messages/en.js';
import { Icon } from './primitives/Icon.js';
import { useOnColor } from './primitives/useOnColor.js';
import type { LiveReading, UiTool } from './registries/tools.js';
import { type HeldLook, type HeldLooks, heldOnPage, looksOn, released, sendHeld } from './heldLooks.js';
import type { DocumentView } from './documentView.js';
import { FIRST_PAGE, pdfjsPageOf } from './pageNumbering.js';
import { holdPage } from './pageResidency.js';
import { motionReduced } from './settings/appearance.js';
import type { PageLayout } from './settings/viewing.js';
import { facesPages, spreadPages, spreadPlace, stepSpread } from './pageSpreads.js';
import {
  type PageRotation,
  RenderCancelledError,
  type SecondRasteriser,
  drawWithout,
  pageBoxAtOne,
  pageGeometry,
  presentTurned,
  renderPage,
  renderRegion,
} from './renderPage.js';
import { givePixelsBack, holdPixels, mayHoldAhead, subscribePixels } from './pixelLedger.js';
import { type Tile, tilesCovering } from './tiles.js';
import type { SearchHighlight } from './searchHighlight.js';
import { Loupe } from './Loupe.js';
import { Rulers } from './Rulers.js';
import { type GridLook, type RulerSpan, type RulerUnit, gridSpacing } from './rulerGeometry.js';
import { type MenuAt, inPageMenu } from './surfaces/ContextMenu.js';
import { pageSlotAt, useVisiblePages } from './useVisiblePages.js';
import { type Box, type ZoomDirection, type ZoomMode, resolveZoom } from './zoom.js';

/**
 * Continuous scroll, with each page rasterised only while it is near the
 * viewport.
 *
 * ## Why an IntersectionObserver rather than a scroll handler
 *
 * A scroll handler runs on the main thread at the frequency the user scrolls
 * and then has to work out what is visible from geometry it reads back — which
 * is a layout read per event, in the frame that is already trying to draw. An
 * observer is told by the browser, off that path, and answers the question
 * directly. The row names it for that reason and this does not second-guess it.
 *
 * ## Slots exist before pages do, and that is what makes the scrollbar honest
 *
 * Every page gets an element from the first render, sized before anything is
 * rasterised — so the scrollbar describes the document rather than the part of
 * it that has been drawn, and it does not lurch as pages arrive.
 *
 * **The height is an ESTIMATE until a page has been drawn once, and it is an
 * estimate rather than a measurement on purpose.** Asking PDF.js for every
 * page's viewport up front is `getPage` per page, which parses every page
 * dictionary at open — the cost lazy rendering exists to avoid. So an unvisited
 * slot takes the last known page size, and a drawn one takes its own. Nothing
 * downstream depends on the estimate being right: the slot is corrected the
 * moment its page renders, and the only visible consequence is that a document
 * whose pages differ in size adjusts its scrollbar as those pages are visited.
 *
 * Stated rather than hidden, because it is the one modelled number here.
 *
 * ## RELEASED WHEN IT LEAVES, which is the whole memory story
 *
 * A viewer that rasterises on the way in and never releases holds every page the
 * user has passed — a bitmap per page, at device resolution, for the life of the
 * document. §9.17's renderer budget is *provisional and two-term* precisely
 * because of this cache, and its absolute term is a bitmap-cache cap. What ships
 * here is the discipline that term will measure: a canvas is dropped when its
 * page is no longer in use, so what is resident tracks the window rather than the
 * history.
 *
 * ## The pages in use: on screen, and one page ahead (ADR-0247)
 *
 * Rendering exactly what is visible means a page arrives blank and fills in
 * after the scroll stops, so the page after the last one on screen is drawn
 * too, within the memory limit. NOT A MARGIN: this
 * read *"one viewport of margin either side"*, and `MARGIN` never reached past
 * the scroll box, because the observer's root is the window and a slot inside
 * the scroller is clipped by it before a margin applies (`useVisiblePages`'
 * own note; measured 2026-10-15, the page below the screen held no canvas). So
 * the reading list drew the pages on screen alone until ADR-0247.
 */
export interface PageListProps {
  readonly client: ContractClient;
  /**
   * The parser, once it is open. **Slots exist without it.**
   *
   * A viewer that rendered nothing until the parse completed would show an empty
   * surface for as long as a large document takes to open, and would make the
   * scrollbar appear at the end rather than the start. The list is the document's
   * shape, which the view model already answered; the view is what fills it.
   */
  readonly view: DocumentView | undefined;
  /** How many pages the document has, from the view model. */
  readonly pageCount: number;
  readonly docId: DocId;
  readonly version: DocVersion;
  /** Told which page the user is looking at, zero-based. */
  readonly onCurrentPage: (page: number) => void;
  /**
   * Told each drawn page's visible box in PDF user space, `[x0, y0, x1, y1]` — PDF.js' own `page.view`
   * (see `RasterisedPage.crop`). For a caller placing something on a page it did not draw, such as the
   * assistant's *Add as note*, so the box is the one answer this list already has and not a second read.
   */
  readonly onPageBox?: ((page: number, crop: readonly [number, number, number, number]) => void) | undefined;
  /**
   * What the reader asked for — a scale, or a fit.
   *
   * A MODE rather than a number, because a fit has no number until this
   * component has measured its own box and a page's. See `zoom.ts`.
   */
  readonly mode: ZoomMode;
  /** Asks the shell to zoom one step in or out — by the reader's *Zoom step*, which the shell holds (`stepZoom`). */
  readonly onZoomStep: (direction: ZoomDirection) => void;
  /**
   * Reports the scale a fit resolved to.
   *
   * The owner holds the mode and cannot resolve it, so without this the `±`
   * commands would have no number to step from at fit-width — they would step
   * from the last explicit scale, which is not what the reader can see.
   */
  readonly onShownZoom: (shown: number) => void;
  /**
   * A page to reveal, or `undefined` for none outstanding.
   *
   * **A REQUEST, flowing the opposite way from `onCurrentPage`.** Collapsing
   * the two into one number makes a loop: the observer would set the value the
   * scroller reads as an instruction. Two names, one each way, has no loop.
   */
  readonly goTo: number | undefined;
  /**
   * The page this scroller is MOUNTING at, seeded visible.
   *
   * Different from `goTo` in the one way that matters: this is read once, at
   * mount, and a request is honoured whenever it arrives. With tabs a scroller
   * mounts every time a reader returns to a document, and a seed of page 1
   * would report *the reader is on page 1* to that document's own store a
   * moment after it was asked where they were.
   */
  readonly startAt: number;
  /**
   * Says the request has been acted on, so the owner can clear it.
   *
   * Cleared by this component rather than by a timer, so a jump to a page that
   * is already visible is still consumed — otherwise the next unrelated render
   * would scroll again.
   */
  readonly onWentTo: () => void;
  /** Whether the loupe follows the pointer. `viewing.loupe`. */
  readonly loupe: boolean;
  /**
   * Whether a page in the margin mounts its canvas. `false` behind (ADR-0129, corrected 2026-10-14): the slots keep
   * their measured sizes and the scroller its offset, and no page holds pixels or decoded images; the margin is drawn
   * again when the layer comes forward.
   */
  readonly drawsPages: boolean;
  /** Whether the two rulers are drawn. `viewing.rulers`. */
  readonly rulers: boolean;
  /** The grid overlay as chosen — how big a major square is and how many faint ones it holds — or `false` while it is off. `viewing.grid`. */
  readonly showGrid: GridLook | false;
  /**
   * Follows a link a person pressed on a page (ADR-0167), or `undefined` where this list follows none — the comparison
   * view's panes, whose pages are being read against each other. With it, each visible page draws its links.
   */
  readonly onFollowLink: ((followed: FollowedLink) => void) | undefined;
  /** Whether each link's edge is drawn: the Comment section is on show, where links are made. */
  readonly linksOutlined: boolean;
  /**
   * Told a page on show whose Hebrew or Arabic an earlier version's recognition wrote backwards (ADR-0301 Decision 4).
   * Every time one is shown: whoever is told decides how often to say so.
   */
  readonly onEarlierLayer?: ((page: number) => void) | undefined;
  /** Whether a form's fields are washed and its required ones outlined (`viewing.highlight-fields`, ADR-0226). */
  readonly fieldsHighlighted?: boolean;
  /**
   * Fills a form field a person pressed on its page (ADR-0168), named by page, walk index and the version its list was
   * read at, or `undefined` where this list fills none — the comparison view's panes. With it, each visible page draws
   * its fillable fields.
   */
  readonly onFillField: ((fill: PageFill & { readonly version: DocVersion }) => void) | undefined;
  /**
   * The fields selected in the form, outlined on their pages, and what a press on one does to the selection
   * (`forms/fieldSelection.ts`). `reveal` asks for one to be brought into view. Absent where this list fills no field.
   */
  readonly fieldSelection?:
    | {
        readonly selected: ReadonlySet<string>;
        readonly reveal: { readonly page: number; readonly index: number; readonly stamp: number } | undefined;
        /** A field the form's order sends the focus to, stamped (ADR-0226 Decision 3). */
        readonly focus?:
          | { readonly page: number; readonly index: number; readonly stamp: number; readonly say?: FieldProblem | undefined }
          | undefined;
        readonly onFocused?: (stamp: number) => void;
        /** Tab or Shift+Tab in a field on a page: the form's order decides where the focus goes. */
        readonly onTab?: (page: number, index: number, backwards: boolean, filled: boolean) => void;
      }
    | undefined;
  /**
   * What both are read in. `viewing.ruler-unit`.
   *
   * ONE unit for both, passed as one prop, because a grid line a reader cannot
   * find on the ruler means nothing.
   */
  readonly unit: RulerUnit;
  /**
   * An accessible name for this viewport, when there is more than one.
   *
   * Absent for the only scroller on screen: that one is the document surface
   * and needs no name distinguishing it from anything. In a split view both
   * panes are scrollable regions, and two unnamed ones are two a screen-reader
   * user cannot tell apart — which is the whole of what the split is for.
   */
  readonly label?: MessageKey;
  /**
   * What a placeholder in {@link label} stands for.
   *
   * A key and its values, never a resolved string, for `Button`'s reason: a
   * caller that formatted the name itself would hold user-facing text and
   * would format it in whatever language it assumed. Compare names its pane
   * with the document in it, which is the first label here to carry one.
   */
  readonly labelValues?: Readonly<Record<string, string | number>> | undefined;
  /**
   * The drawing tool a reader has selected and where its commands go, or
   * `undefined` when nothing is being drawn.
   *
   * **One prop for the pair**, so a tool with nowhere to send its command is
   * unrepresentable rather than avoided by discipline (B5): two optional props
   * have three legal combinations and only two of them mean anything, and the
   * meaningless one is a control that draws a rectangle into nothing.
   *
   * **The tool itself and not its id**, so this component never consults a
   * registry: resolving an id here would make the scroller a second place that
   * knows tools exist, where its whole job is to give each page a surface for
   * whichever one is active.
   *
   * `undefined` mounts no overlay element at all rather than an inert one —
   * `AnnotationOverlay`'s note says why a transparent element over every page
   * is worse than none.
   */
  /**
   * The editing mode on the page — Edit text's (ADR-0096), Edit object's (ADR-0264), Edit fields' or Tab order's — or
   * `undefined` when none is on.
   *
   * A sibling of {@link drawing} rather than a member of it, because the two
   * never hold at once — they share one slot in the application, the tool id —
   * and a surface that is not a gesture has nothing to put in `tool`. ONE prop for
   * both modes, discriminated by `mode`, for the same reason: they share that slot
   * too, so a type that could hold both at once would describe a state the
   * application does not have.
   */
  readonly editing?: PageEditing | undefined;
  /**
   * Words being typed on a page, asked for by a tool or a command (ADR-0154), or `undefined` for none. Drawn over the
   * request's own page only. Required and `| undefined` for {@link search}'s reason: a request dropped on the way to
   * the slot would leave a tool waiting for words nobody can type.
   */
  readonly writing: PageWriting | undefined;
  /**
   * The HAND tool (§10.3's floating toolbar): a drag on the page area scrolls it, and the pages' own
   * layers stop taking the pointer so a drag never selects text on the way. Another value of the same
   * one slot the drawing tools and Edit text share, so it never holds beside them.
   */
  readonly panning?: boolean;
  readonly drawing?:
    | {
        readonly tool: UiTool;
        /** Sends a gesture's command; resolves whether the version moved (`AnnotationOverlay.onCommand`). */
        readonly onCommand: (command: DispatchableCommand, page?: OverlayPage) => Promise<boolean>;
        /**
         * What the select tool has picked, drawn over its own page.
         *
         * **Part of this prop rather than a sibling**, and for the same reason
         * the pair above is one: a selection with no tool active is a state the
         * application does not have — the tool change clears it — so two props
         * would have a fourth combination meaning *boxes on a page nothing can
         * act on*.
         */
        readonly selection?: AnnotationSelection | undefined;
        /** The link the select tool picked, drawn over its own page with the same handles (the owner's O6(c)). */
        readonly link?: LinkSelection | undefined;
        /** Told a measurement reshape's live reading, page by page (`AnnotationOverlay.onReading`, the owner's B1). */
        readonly onReading?: ((page: number, reading: LiveReading | undefined) => void) | undefined;
      }
    | undefined;
  /**
   * The document's holder of released marks in their final look
   * ([ADR-0257](../../../docs/DECISIONS/0257-a-released-mark-is-held-in-its-final-look-until-the-page-draws-it.md)):
   * every page shows its own until it is drawn from a newer version, and drops them then. Absent where nothing is
   * drawn on the pages, the side-by-side view's.
   */
  readonly held?: HeldLooks | undefined;
  /**
   * The document's page plan
   * ([ADR-0261](../../../docs/DECISIONS/0261-a-page-command-is-shown-at-once-from-the-pages-already-drawn.md)): while a
   * page command is sent and not yet drawn, the slots show its pages from the view they hold. Absent where no page
   * command is sent from this list's document, the side-by-side view's.
   */
  readonly plans?: PagePlans | undefined;
  /**
   * The search whose matches the text layers should paint, if one has been run.
   *
   * Passed straight through to every slot rather than resolved here: the ranges
   * are DOM nodes and only the layer that rendered them can build one, so this
   * scroller's part is to hand each page the same description. `undefined`
   * paints nothing, which is the state before a search rather than the state of
   * a search that found nothing.
   *
   * **Required, and `| undefined` rather than optional.** Under
   * `exactOptionalPropertyTypes` that makes a caller say `search={undefined}`
   * on purpose instead of leaving the prop off, and the reason is the whole
   * chain this sits in: a highlight crosses four components, and a prop
   * silently dropped at any of them leaves every test green and the feature
   * dead. B5 over another case — the omission is a compile error rather than
   * something a reader has to notice.
   */
  readonly search: SearchHighlight | undefined;
  /**
   * A comparison's marks on each page (Side by Side, ADR-0131), or `undefined` where this list shows no comparison.
   * Required for `search`'s reason: a mark crossing three components and dropped at one leaves every case green.
   */
  readonly differences: ReadonlyMap<number, readonly DifferenceMark[]> | undefined;
  /**
   * The place an accessibility tool marked, by page (ADR-0183), or `undefined` for none. Required for `search`'s reason.
   */
  readonly spotlights: ReadonlyMap<number, readonly Spot[]> | undefined;
  /**
   * §6.1's second engine, or `undefined` where the setting is off.
   *
   * Handed straight to each slot, `search`'s reason: this scroller decides
   * nothing about how a page is drawn, it hands each page the same description
   * of who draws it. Required and `| undefined` rather than optional for the
   * same reason too — a prop silently dropped between here and the canvas would
   * leave every test green and the setting dead.
   */
  readonly secondRasteriser: SecondRasteriser | undefined;
  /**
   * The zoom above which a page is drawn in tiles (E1; `rendering.tile-threshold`), as a scale. Required for
   * `secondRasteriser`'s reason: a threshold dropped between the setting and the slot would draw whole pages at 400%.
   */
  readonly tileAbove: number;
  /**
   * The reader's page-sharpness factor (E1's `renderQuality`; `rendering.quality`), 1 by default. It multiplies the
   * drawing scale and never the shown size, and counts toward the tile threshold, since that bounds the canvas.
   */
  readonly quality: number;
  /** Whether each page carries its number at its foot (`viewing.page-badges`). */
  readonly pageBadges: boolean;
  /** Whether going to a page glides there (`viewing.smooth-scroll`); reduced motion overrides it. */
  readonly smoothScroll: boolean;
  /**
   * How the pages are laid out (`viewing.page-layout`): one column, one page at a time, one facing pair at a time, or
   * facing pairs one after another (ADR-0284). Required for `secondRasteriser`'s reason.
   */
  readonly layout: PageLayout;
  /** Whether the facing layouts start with page 1 alone on the right (`viewing.cover-page`, ADR-0284 Decision 3). */
  readonly coverPage: boolean;
  /**
   * AUTOSCROLL's pace in CSS pixels a second while it runs (`view.autoscroll`, at `viewing.autoscroll-speed`), or
   * `undefined` while it does not. Only the pane in front is given one.
   */
  readonly autoscroll?: number | undefined;
  /**
   * Told that autoscroll stopped here — Esc, a press or a wheel in this pane, or the last page's end — so the shell's
   * state follows. Stable across renders: the running scroll's effect depends on it.
   */
  readonly onAutoscrollEnd?: (() => void) | undefined;
  /**
   * The page context menu (§7) for the page a right-click lands on, or `undefined` for a pane with no document
   * commands behind it. ONE menu around the slots (`PageMenuArea`), which asks for the page the target sits in when
   * the right-click happens — so it acts on the page right-clicked, never the current one, which would be
   * `SHOWN_PAGE`'s defect arriving through a gesture. Required and `| undefined` for `secondRasteriser`'s reason.
   */
  readonly menuAt: MenuAt<number> | undefined;
  /**
   * Called when the reader presses in this pane or moves focus into it — *focus follows the
   * pane*. With two panes the owner routes the reports above to the one last used, so the status
   * bar and the navigation commands follow the pane the reader is working in. Absent for a pane
   * that can never be the one reporting.
   */
  readonly onActivate?: (() => void) | undefined;
  /**
   * Told once, when this scroller's first frame is shown: its starting page drawn at the zoom it is shown at (or
   * failed to draw). For the reads that may wait for it — the thumbnail strip's — so the first page is the first thing
   * main's lane works for.
   */
  readonly onFirstFrame?: (() => void) | undefined;
  /**
   * Told, while `drawsPages` holds, each time every page in the viewport holds its drawing (or failed to draw) — and at
   * once while the first frame is still pending, whose loading state is a finished screen. For a layer coming forward:
   * a layer behind gave its pixels back (ADR-0129, corrected 2026-10-14), so the one on show stays until this says the
   * one arriving is drawn. `undefined` where nothing waits on it.
   */
  readonly onViewDrawn?: ViewDrawn | undefined;
}

/**
 * A layer coming forward, told when it may be shown, and whether the first frame's loading state counts.
 *
 * `openingIsShowable` is true where the list is a document opening, whose loading state is a finished screen; false
 * where it is a parked layer rebuilt on its way forward, which had a finished page a minute ago and waits for its pages
 * (ADR-0129's correction of 2026-10-17). Beside the callback rather than a prop of its own, so only a caller that
 * waits says which it is.
 */
export interface ViewDrawn {
  readonly told: () => void;
  readonly openingIsShowable: boolean;
}

/**
 * How long a zoom must settle before the pages are drawn again.
 *
 * **The row's number, not one invented here**: *"instant CSS stretch + 150 ms
 * debounced true re-render"*. It is the interval a gesture is allowed to be
 * cheap for, and E1 permits the stretch only transiently — so the debounce is
 * what guarantees the *transiently*.
 */
const RERENDER_AFTER_MS = 150;

/**
 * NONE: the visible set is the pages on screen, which is what the pixels, the text, the marks and the rotations are
 * read for, and the page ahead is added to it by name (ADR-0247). This was `'100%'`, which did nothing: with the window
 * as the observer's root, a slot inside the scroller is clipped by it before a margin applies (see the header).
 */
const MARGIN = '0px';

/** How long after one page turn by the wheel, in single page, the next may come (see `onWheel`). */
const TURN_AFTER_MS = 400;

/**
 * A page's bitmap, and the scale it was drawn at.
 *
 * **The scale is what makes the stretch computable.** A page's CSS size at any
 * zoom is `bitmap ÷ drawnAt × (devicePixelRatio × zoom)`, so a bitmap drawn at
 * one zoom can be displayed at another — which is the first tier. Storing only
 * the pixel size would leave the ratio unrecoverable and the stretch would have
 * to guess.
 */
interface Measured {
  readonly width: number;
  readonly height: number;
  /** `devicePixelRatio × zoom` at the moment this bitmap was rasterised. */
  readonly drawnAt: number;
  /**
   * The page's visible box in PDF user space, and the rotation it was drawn at.
   *
   * **Carried with the bitmap rather than fetched**, because the annotation
   * overlay needs the frame the bitmap under it was drawn in, and any other
   * source is a frame that may have moved: a second `getPage` answers about the
   * page as it is now, and this slot may still be showing the previous render
   * while a zoom settles. `renderPage` reports both because it has just parsed
   * the page.
   */
  readonly crop: readonly [number, number, number, number];
  readonly rotation: number;
}

/**
 * What a page canvas shows now: the view's page, the plan's quarter turns from the rotation that view draws it at
 * (none for an unplanned draw), and the measurement it was drawn with. Written by the slot at every whole-page draw, and read when a page plan changes, so a
 * planned slot can take the drawing of its source from wherever it is on screen (ADR-0261's correction).
 */
interface Shown {
  readonly view: DocumentView;
  readonly source: number;
  readonly turn: number;
  readonly measured: Measured;
  /**
   * Whether the drawing lacks a picture PDF.js could not decode (ADR-0296): carried with the pixels, so a slot that
   * takes this drawing says what it lacks too (KKKKKKKKK-2), where a copy showed it with no note.
   */
  readonly picturesDropped: boolean;
}

/** A page canvas's drawing kept at the moment a plan changed, beside what it shows. */
interface DrawnCopy extends Shown {
  readonly copy: HTMLCanvasElement;
}

const SHOWS = new WeakMap<HTMLCanvasElement, Shown>();

/**
 * Device pixels per CSS pixel, read at the point of use.
 *
 * Not cached: a window moved between a 1× and a 2× display changes it, and a
 * value captured at mount would render every later page at the old density —
 * which is E1's *pixel-exact at every zoom on every display* failing on the one
 * event that makes it interesting.
 */
function devicePixels(): number {
  return typeof window === 'undefined' ? 1 : window.devicePixelRatio;
}

export function PageList({
  client,
  view,
  pageCount: viewPageCount,
  plans,
  docId,
  version,
  onCurrentPage,
  onPageBox,
  onFirstFrame,
  onViewDrawn,
  mode,
  onZoomStep,
  onShownZoom,
  goTo,
  onWentTo,
  loupe,
  drawsPages,
  rulers,
  showGrid,
  onFollowLink,
  onEarlierLayer,
  linksOutlined,
  fieldsHighlighted = true,
  onFillField,
  fieldSelection,
  unit,
  label,
  labelValues,
  startAt,
  drawing,
  held,
  editing,
  writing,
  panning = false,
  search,
  differences,
  spotlights,
  secondRasteriser,
  tileAbove,
  quality,
  pageBadges,
  smoothScroll,
  layout,
  coverPage,
  autoscroll,
  onAutoscrollEnd,
  menuAt,
  onActivate,
}: PageListProps): ReactElement {
  const { i18n } = useLingui();
  // THE PAGES SHOWN, while a page command is ahead of the view (ADR-0261): slot `i` draws `planned[i]` from the view, and
  // the list is as long as the plan. Every count below is this one, so a deleted page's slot is gone with it.
  const planned = usePlannedPages(plans, view);
  const pageCount = planned?.length ?? viewPageCount;
  /** A planned page's rotation: its source's at the view's version, as the model gave it, turned by the plan. */
  const plannedRotationOf = (entry: PlannedPage): PageRotation =>
    plannedRotation(entry, view === undefined ? undefined : rotationsAt(view.version)?.get(entry.source));
  // WHERE A HAND DRAG STARTED: the pointer and the scroll position at the press, so each move sets
  // the scroll from the start rather than accumulating deltas that drift with rounding.
  const [grab, setGrab] = useState<
    { readonly x: number; readonly y: number; readonly left: number; readonly top: number } | undefined
  >(undefined);
  // THE SHARED MECHANISM, not a copy. The thumbnail sidebar asks the same
  // question of a different container, and a second implementation here would
  // be two opinions about what *near the viewport* means (B3a).
  const { visible, slotRef, slotFor } = useVisiblePages(MARGIN, startAt);
  // THE PAGES ON SCREEN are the visible set itself: no margin (`MARGIN`, ADR-0247's correction).
  const onScreen = visible;
  // THE PAGE AHEAD (ADR-0247 as corrected): the page after the last one on screen, in reading order. Not by the scroll's
  // direction, which would render the list whenever it turned, and a scroll must not render it (row 303).
  const aheadPage = useMemo((): number | undefined => {
    if (onScreen.size === 0) return undefined;
    const next = Math.max(...onScreen) + 1;
    return next < pageCount ? next : undefined;
  }, [onScreen, pageCount]);
  // THE PAGES WHOSE ROTATION IS READ: those near the screen, and the page ahead, which cannot draw without its own.
  const nearAndAhead = useMemo(
    (): ReadonlySet<number> => (aheadPage === undefined || visible.has(aheadPage) ? visible : new Set([...visible, aheadPage])),
    [aheadPage, visible],
  );
  // THE SHARED READ, which the strip and the loupe take too. Presence means
  // answered for THIS version; see `usePageRotations` for the three states.
  //
  // DECLARED FIRST AMONG THE READS, so its effect asks first: every read of the document waits in main's one lane for
  // it, and this is the one the first page cannot draw without. The text and the marks below wait for the first frame.
  const { now: rotations, at: rotationsAt, direction } = usePageRotations(client, docId, version, nearAndAhead);
  /**
   * WHETHER THE FIRST FRAME HAS BEEN SHOWN: the mount's starting page drawn at the zoom it is shown at, and scrolled to
   * (the owner's rule, *never show an unfinished screen*; the review of 0.1.8.0 saw seconds of empty slots, a flash of
   * page 2's lower half and a blank before page 1). Until then the pages are laid out and drawn out of sight under a
   * loading state, so the first frame anybody sees is the finished page; once shown it stays shown for this mount.
   */
  const [firstFrame, setFirstFrame] = useState(false);
  /**
   * SINGLE PAGE's page on show, with the request and the layout it was last settled against.
   *
   * **Adjusted while rendering, when either moves** — React's own form for state that follows a prop — rather than in
   * an effect, which would paint the old page once first. A request (`goTo`) chooses the page; entering the layout
   * keeps the page the reader was on (the topmost visible, as `onCurrentPage` reports it); a wheel past an edge turns
   * it. Every other page's slot is hidden, so the observer sees only this one and reports it as current.
   */
  const [single, setSingle] = useState<{
    readonly page: number;
    readonly request: number | undefined;
    readonly layout: PageLayout;
  }>({ page: startAt, request: goTo, layout });
  // ONE SCREEN AT A TIME: Single page shows one page, Facing one pair (ADR-0284). Both keep `single` above.
  const oneScreen = layout === 'single' || layout === 'pair';
  if (single.request !== goTo || single.layout !== layout) {
    const [topmost] = [...visible].sort((a, b) => a - b);
    const wasOneScreen = single.layout === 'single' || single.layout === 'pair';
    setSingle({
      page:
        goTo !== undefined && goTo !== single.request
          ? goTo
          : oneScreen && !wasOneScreen && topmost !== undefined
            ? topmost
            : single.page,
      request: goTo,
      layout,
    });
  }
  // A PAGE PAST THE END MEANS THE LAST PAGE, the request's rule below: a delete can leave the page on show beyond it.
  const onShow = Math.min(single.page, pageCount - 1);
  /**
   * The pages on show in a one-screen layout: the page, or in Facing the pair holding it (`pageSpreads.ts`), so a
   * search hit, a link or a thumbnail on a right-hand page shows that page's pair.
   */
  const shownPages = useMemo(
    () => (layout === 'pair' ? spreadPages(onShow, pageCount, coverPage) : [onShow]),
    [coverPage, layout, onShow, pageCount],
  );
  /**
   * WHICH SLOTS ARE OUT OF THE LAYOUT, written by the list onto the slots' own elements: the one writer of `hidden`.
   *
   * Not a slot prop. As one, a switch into or out of Single page or Facing changed it on every slot and re-rendered all
   * of them, 38 to 41 slot renders a switch whose pages kept their size, for one attribute each (measured 2026-11-02,
   * `layoutSwitch.measure.ts`). The slot draws nothing from it: a hidden slot is never visible, so never drawn.
   *
   * After EVERY commit of the list rather than on its own inputs, so a slot element made again by a render is put right
   * by that same render's effect, before the browser paints; and only where the value differs, since writing a boolean
   * attribute its own value can still invalidate the element's style.
   */
  useLayoutEffect(() => {
    for (let page = 0; page < pageCount; page += 1) {
      const slot = slotFor(page);
      const out = oneScreen && !shownPages.includes(page);
      if (slot !== undefined && slot.hidden !== out) slot.hidden = out;
    }
  });
  /** The page a turn forward or back lands on: the next page, or in Facing the next pair's first. */
  const turned = useCallback(
    (direction: 1 | -1): number =>
      layout === 'pair' ? stepSpread(onShow, pageCount, coverPage, direction) : Math.min(Math.max(onShow + direction, 0), pageCount - 1),
    [coverPage, layout, onShow, pageCount],
  );
  const lastTurn = useRef(Number.NEGATIVE_INFINITY);
  // THE SELECTABLE TEXT FOR WHAT IS ON SCREEN. Held here rather than lifted to
  // a caller because `visible` is this component's answer and it changes on
  // every scroll — a caller owning the fetch would re-render on scroll to hand
  // back a set the scroller already had.
  //
  // NOT BEFORE THE FIRST FRAME, with the marks below: both are reads in main's one lane, and asked at mount they were
  // queued ahead of the rotation the first page waits for. Neither is drawn before a page is measured anyway.
  const scroller = useRef<HTMLDivElement | null>(null);
  // THE DRAWINGS ON SCREEN WHEN A PLAN CHANGES (ADR-0261's correction): each page canvas's pixels, by the view's page they
  // show, so a planned slot presents its source's at once instead of waiting for PDF.js. Kept in a LAYOUT effect, which
  // runs after the render that hands the slots their plan and before any slot's draw effect touches a canvas. Let go when
  // the plan changes again or ends; a copy is a page's bitmap, held only while a plan is being shown.
  const copies = useRef<ReadonlyMap<number, DrawnCopy>>(new Map());
  useLayoutEffect(() => {
    for (const each of copies.current.values()) givePixelsBack(each.copy);
    const kept = new Map<number, DrawnCopy>();
    const list = scroller.current;
    if (planned !== null && list !== null && view !== undefined) {
      for (const canvas of list.querySelectorAll<HTMLCanvasElement>('canvas.m-page')) {
        const shows = SHOWS.get(canvas);
        if (shows?.view !== view || canvas.width === 0 || kept.has(shows.source)) continue;
        const copy = canvas.ownerDocument.createElement('canvas');
        holdPixels(copy, canvas.width, canvas.height);
        copy.getContext('2d')?.drawImage(canvas, 0, 0);
        kept.set(shows.source, { ...shows, copy });
      }
    }
    copies.current = kept;
  }, [planned, view]);
  const copyOf = useCallback((source: number): DrawnCopy | undefined => copies.current.get(source), []);
  // THE ACCENT ON THE PAPER, solved once for every mark drawn over a page — an outline, a handle, a preview, a caret —
  // against `--page`, which is what those marks sit on: the accent itself is 3.30:1 on white in light, 2.54:1 in dark
  // and 1.49:1 in high contrast (measured 2026-10-04 with `contrast`), under the 3:1 a boundary needs in two of three.
  // `--accent-on-paper` inherits to every slot, and the rules fall back to the accent where nothing is solved.
  useOnColor(scroller, '--accent-on-paper', '--accent', ON_PAPER, 3);
  // AND THE GRID'S LINES, by the same rule: the soft border they were drawn in is a colour for the shell's own
  // surfaces, and on the paper it all but vanishes. A boundary's 3:1, against `--page`, since the grid is over a page.
  useOnColor(scroller, '--grid-on-paper', '--border-soft', ON_PAPER, 3);
  // AND THE PAGES A SELECTION IS IN, on screen or not: their layers hold the selection's ends (`useSelectedTextPages`).
  const selectedPages = useSelectedTextPages(scroller);
  // THE PAGES THE SCROLL STOPPED ON, which the reads below are asked for (`useSettledPages`): a scroll passing a page
  // starts no read of it, and no answer lands in the middle of the frames that draw the next one. The pages a selection
  // is in are not waited for, since their layers hold the selection's ends. PAUSED is the same moment for every mounted
  // page, which an editing mode's reads wait for (`useSettledRead`).
  const { pages: settled, paused } = useSettledPages(firstFrame ? visible : NOTHING_VISIBLE);
  // EACH PAGE'S SELECTED FIELDS, split once per selection (`keysByPage`): a set made per page in the loop below is new
  // on every render, and a page handed a new one draws everything over it again.
  const selectedFieldKeys = fieldSelection?.selected;
  const selectedByPage = useMemo(() => keysByPage(selectedFieldKeys ?? []), [selectedFieldKeys]);
  const pageText = usePageText(client, docId, version, firstFrame ? new Set([...settled, ...selectedPages]) : NOTHING_VISIBLE);
  const earlierPage = [...pageText].find(([, answer]) => answer.earlierLayer)?.[0];
  useEffect(() => {
    if (earlierPage !== undefined) onEarlierLayer?.(earlierPage);
  }, [earlierPage, onEarlierLayer]);
  // THE LINKS ON WHAT IS ON SCREEN (ADR-0167), after the first frame for the text's reason, and only where this list
  // follows links: a list with nothing to hand a press to reads nothing to draw.
  const pageLinks = usePageLinks(
    onFollowLink === undefined ? undefined : client,
    docId,
    version,
    settled,
  );
  // THE FORM'S FIELDS ON WHAT IS ON SCREEN (ADR-0168), read whole once per version and handed to each visible page,
  // and only where this list fills fields.
  const pageFields = usePageFormFields(
    onFillField === undefined ? undefined : client,
    docId,
    version,
    settled,
  );
  // AT THE VERSION THE FIELDS WERE READ AT, never the version on show: while a write's re-read is in flight the page
  // still draws the last list, and its indices name widgets at that list's version, which the lane then judges.
  const fieldsVersion = pageFields.version;
  // EVERY SLOT TAKES THIS, so it keeps its identity for as long as the parent's does (`sameSlotProps`): App's is stable
  // across page changes for that reason (`fillOrPress`).
  const fillOnPage = useMemo(
    () =>
      onFillField === undefined || fieldsVersion === undefined
        ? undefined
        : (fill: PageFill): void => {
            onFillField({ ...fill, version: fieldsVersion });
          },
    [onFillField, fieldsVersion],
  );
  // EVERY PAGE'S MARKS, one read per version: the channel is whole-document, so there is nothing
  // to narrow to the visible set, and the layer is mounted only on slots that are measured.
  const pageAnnotations = usePageAnnotations(firstFrame ? client : undefined, docId, version);
  /** The pane around the scroller, which holds what must not scroll: the rulers and the loupe. */
  const pane = useRef<HTMLDivElement | null>(null);
  /**
   * The scroller's own box, remeasured whenever it changes.
   *
   * **A `ResizeObserver` and not a `resize` listener on the window**: the box
   * that matters is this element's, and it changes for reasons the window does
   * not see — a sidebar opening, a panel resizing, a font loading. A window
   * listener would answer for three of those and miss the rest, which is a fit
   * that is correct until the first time the layout moves without the window.
   *
   * `undefined` until the first observation, which `resolveZoom` treats as *no
   * answer yet* rather than as a box of zero.
   *
   * **A BOX NO SCROLLBAR CHANGES**, because a fit is measured from it and changes what overflows: a box that lost a
   * scrollbar's room when the fit made the pages overflow is a fit that changes its own box. The width is the content
   * box's, which the stylesheet keeps clear of the vertical bar whether or not it shows (`scrollbar-gutter`). The
   * height is the border box's less its borders and padding, because a horizontal bar takes its room from the content
   * box and `scrollbar-gutter` reserves none for it. Measured 2026-11-05 (`fitStability.pw.ts`): two A4 pages in
   * Facing at Fit width flipped 68% and 70% every frame through the vertical bar, and one A4 page in Single page at
   * Fit page, from 100% in a pane narrower than the page, answered 45% and then 47% through the horizontal one.
   *
   * **AND NO PADDING THE MODE CHANGES**: the height is less the list's normal padding (`--m-list-padding-block`, the one
   * property the stylesheet pads it by), never the padding it has now, because Fit page in Continuous takes the padding
   * away, and a fit measured less the padding it had answered 63% and then 67% once it was gone (2026-11-05).
   */
  const [viewport, setViewport] = useState<Box | undefined>(undefined);
  /**
   * The scroller's whole height inside its borders: Fit page in Continuous centres each page in it, since that layout
   * has no padding. Read from the same border box, so it moves exactly when the viewport does.
   */
  const [frameHeight, setFrameHeight] = useState<number | undefined>(undefined);
  /**
   * The gap between two pages side by side, READ from the stylesheet — the token is `app.css`' to set, and a number
   * here would be a second opinion about it. Only facing pages use it: a fit there spans two pages and this.
   */
  const [spreadGap, setSpreadGap] = useState(0);

  useEffect(() => {
    const element = scroller.current;
    if (element === null) return;
    const seen = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      const border = entry?.borderBoxSize[0];
      const style = getComputedStyle(element);
      if (entry !== undefined && border !== undefined) {
        const along = (name: string): number => Number.parseFloat(style.getPropertyValue(name)) || 0;
        const frame = border.blockSize - along('border-top-width') - along('border-bottom-width');
        const height = frame - 2 * along('--m-list-padding-block');
        const width = entry.contentRect.width;
        // THE SAME BOX IS NOT A NEW ONE: an equal answer must not render the list again.
        setViewport((was) => (was?.width === width && was.height === height ? was : { width, height }));
        setFrameHeight(frame);
      }
      const gap = Number.parseFloat(style.columnGap);
      setSpreadGap(Number.isFinite(gap) ? gap : 0);
    });
    // THE BORDER BOX IS OBSERVED, which is all the answer reads now: a scrollbar coming or going and the padding Fit
    // page takes away both leave it as it was, and what moves it (the window, a panel) is what moves the fit.
    seen.observe(element, { box: 'border-box' });
    return (): void => {
      seen.disconnect();
    };
  }, []);

  const [sizes, setSizes] = useState<ReadonlyMap<number, Measured>>(new Map());
  // A REF, so `measured` stays stable — see its note — while the parent passes a new callback.
  // Updated after render, never during it.
  const onPageBoxRef = useRef(onPageBox);
  useEffect(() => {
    onPageBoxRef.current = onPageBox;
  }, [onPageBox]);

  /**
   * The page's box at scale 1, which is the other half of a fit.
   *
   * A bitmap divided by the scale it was drawn at IS the page in CSS pixels,
   * which is what `Measured` carries `drawnAt` for — so the fit costs no extra
   * measurement and cannot disagree with what is on screen.
   *
   * **Undefined before anything has drawn**, so a fit has no answer then; that
   * is correct rather than a gap, because there is no page to fit yet.
   *
   * **The FIRST measured page and not the current one**, which is a limitation
   * and is stated: a document whose pages differ in size will fit to the first
   * one visited rather than to the page under the reader. Fixing that means the
   * fit changing as the reader scrolls, which is a design question about
   * whether *fit* follows the page or the document, and is not answered here.
   */
  //
  // **THE STARTING PAGE'S OWN BOX, ASKED BEFORE IT IS DRAWN**, ahead of any measurement. One `getPage` of one page —
  // not the every-page parse the slots' estimate exists to avoid — and what lets the first drawing be at the fit:
  // waiting for a drawing to learn the box drew the first page at 100%, then the fit stretched it and redrew it, which
  // is the jump and the blank the owner saw on first open. Asked once the rotation is answered, so a turned page's box
  // is the turned one.
  const [mountedAt] = useState(startAt);
  const startPage = Math.min(mountedAt, pageCount - 1);
  const startRotation = rotations.get(startPage);
  const startAnswered = rotations.has(startPage);
  const [startBox, setStartBox] = useState<{ readonly key: string; readonly box: Box } | undefined>(undefined);
  // THE BOX COULD NOT BE READ: the first drawing then learns it, as before this read existed, rather than nothing
  // drawing at all — a page whose box PDF.js refuses is one whose drawing will say why on its own canvas.
  const [startBoxRefused, setStartBoxRefused] = useState(false);
  const startKey = `${String(startPage)}@${String(startRotation)}`;
  useEffect(() => {
    if (view === undefined || !startAnswered) return;
    let cancelled = false;
    void pageBoxAtOne(view.document, pdfjsPageOf(startPage), startRotation).then(
      (box) => {
        if (!cancelled) setStartBox({ key: startKey, box });
      },
      () => {
        if (!cancelled) setStartBoxRefused(true);
      },
    );
    return (): void => {
      cancelled = true;
    };
  }, [startAnswered, startKey, startPage, startRotation, view]);
  const pageBox = useMemo((): Box | undefined => {
    const [first] = [...sizes.values()];
    const drawn = first === undefined ? undefined : { width: first.width / first.drawnAt, height: first.height / first.drawnAt };
    // THE ASKED BOX WHILE THE DRAWING AGREES WITH IT: a drawing's size is `ceil`ed to whole device pixels, so its box
    // differs from the exact one by under a pixel, and switching to it would move the fit by that much and redraw the
    // page a moment after it was shown. A drawing that differs by more — a page cropped or resized since — wins.
    if (startBox !== undefined) {
      const agrees =
        first === undefined ||
        drawn === undefined ||
        (Math.abs(drawn.width - startBox.box.width) * first.drawnAt <= 1 &&
          Math.abs(drawn.height - startBox.box.height) * first.drawnAt <= 1);
      if (agrees) return startBox.box;
    }
    return drawn;
  }, [sizes, startBox]);
  /** Every slot's size before any page has drawn: the starting page's box, at scale 1, as an unvisited slot takes. */
  const startEstimate = useMemo(
    (): Measured | undefined =>
      startBox === undefined
        ? undefined
        : {
            width: startBox.box.width,
            height: startBox.box.height,
            drawnAt: 1,
            crop: [0, 0, startBox.box.width, startBox.box.height],
            rotation: startRotation ?? 0,
          },
    [startBox, startRotation],
  );

  /**
   * What the reader's mode resolves to, right now.
   *
   * A fit that cannot be answered falls back to **1**, and that fallback is the
   * one place this component draws a zoom nobody asked for. It is bounded to
   * the frames before the first page has been measured — a fit needs a page,
   * and a page has to be drawn once at some scale for there to be one.
   */
  // FACING PAGES FIT A SPREAD, two pages and the gap between them: fitting one page's width would push its partner
  // off the pane. The gap is taken from the pane rather than added to the pages, because it does not scale with them.
  //
  // A ONE-PAGE DOCUMENT FITS AS ONE PAGE (the owner's decision, 2026-11-05): it has no partner to make room for, and
  // fitting two widths drew it at half the pane. The odd last page of a longer document, and a lone cover page in
  // one, keep the pair's size, so the zoom does not jump while reading on. The gap still comes off the pane: the
  // grid keeps its two tracks, the empty one is no width, and the gap between them stands.
  const spread = facesPages(layout);
  const fitsPair = spread && pageCount > 1;
  /** Fit page in one column: each page takes the whole pane, so no part of another shows (`.m-page-list--fit-page`). */
  const fitOnePage = mode.kind === 'fit-page' && layout === 'continuous';
  const resolved = resolveZoom(
    mode,
    spread && viewport !== undefined ? { width: viewport.width - spreadGap, height: viewport.height } : viewport,
    fitsPair && pageBox !== undefined ? { width: pageBox.width * 2, height: pageBox.height } : pageBox,
  );
  const shown = resolved ?? 1;

  /**
   * The zoom the pages are actually rasterised at, which lags `shown`.
   *
   * **The two tiers are these two numbers.** `shown` moves the moment a reader
   * asks — or the moment a resize changes what a fit means — and the browser
   * stretches the bitmap it already has; `renderZoom` follows once things
   * settle, and the page is redrawn at `devicePixelRatio × renderZoom`, one
   * device pixel per bitmap pixel, which is E1's bar.
   *
   * **A RESIZE FEEDS THE SAME DEBOUNCE**, which is the reason this is derived
   * from `shown` rather than from the mode: dragging a window edge at fit-width
   * produces a continuous stream of new scales, and rasterising each one would
   * redraw every visible page per pixel of drag. The stretch covers the drag
   * and one true render lands when it stops — the same mechanism the ± ladder
   * already used, for free.
   */
  const [renderZoom, setRenderZoom] = useState(shown);
  // BEFORE THE FIRST FRAME THERE IS NOTHING TO STRETCH, so the zoom a page is drawn at follows the one it is shown at at
  // once — adjusted while rendering, React's form for state that follows a value — and the first drawing is at the
  // fit rather than at the fallback and then again 150 ms later.
  if (!firstFrame && renderZoom !== shown) setRenderZoom(shown);

  useEffect(() => {
    if (renderZoom === shown) return;
    const timer = setTimeout(() => {
      setRenderZoom(shown);
    }, RERENDER_AFTER_MS);
    // CLEARED ON EVERY CHANGE, which is what makes this a debounce rather than
    // a throttle: a reader stepping the zoom five times gets one re-render, not
    // five, and the interval restarts from the last step.
    return (): void => {
      clearTimeout(timer);
    };
  }, [renderZoom, shown]);

  // Told upward so the commands can step the ladder from what is on screen. A
  // fit's number lives here and nowhere else, so a `+` pressed at fit-width
  // would otherwise step from a mode that has no number.
  //
  // NOT THE FALLBACK: a fit with no page box yet resolves to nothing, and reporting the 1 drawn in its place put 100% in
  // the status bar for the length of an open, then the fit.
  useEffect(() => {
    if (resolved !== undefined) onShownZoom(resolved);
  }, [onShownZoom, resolved]);

  /**
   * Ctrl+scroll, which is a zoom rather than a scroll.
   *
   * `preventDefault` is what stops the browser's own page zoom, which would
   * scale the whole shell — chrome and all — instead of the document.
   *
   * **React's `onWheel` is passive on the root in some builds**, and a passive
   * listener cannot preventDefault. It is attached here rather than through an
   * explicit non-passive `addEventListener` because the element is not the
   * document root, where that default applies; if a browser is ever observed
   * ignoring it, the fix is an effect with `{ passive: false }` and not a
   * different gesture.
   */
  const grid = showGrid === false ? undefined : gridSpacing(unit, shown, showGrid);

  /**
   * Where the loupe is, and over which page.
   *
   * `undefined` when the pointer is not over a page, which is what makes the
   * loupe disappear over the gutter rather than freezing at the last place it
   * saw — a magnifier stuck over nothing reads as a broken one.
   */
  const [lens, setLens] = useState<
    { page: number; at: { x: number; y: number }; screen: { x: number; y: number } } | undefined
  >(undefined);

  /**
   * Tracks the pointer for the loupe.
   *
   * ## Delegated on the LIST, not attached per slot
   *
   * One listener for a document of any length, and it goes on finding the page
   * as slots mount and unmount underneath it. A handler per slot would be a
   * thousand listeners on a thousand-page document, added and removed as the
   * reader scrolls.
   *
   * The page is read from the slot's own `data-page`, which the visibility hook
   * already writes — so there is one place that says which element is which
   * page, and this is a reader of it rather than a second scheme.
   */
  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>): void => {
      // A HAND DRAG IN PROGRESS moves the pane with the pointer: dragging down reveals what is above.
      const box = scroller.current;
      if (grab !== undefined && box !== null) {
        box.scrollLeft = grab.left - (event.clientX - grab.x);
        box.scrollTop = grab.top - (event.clientY - grab.y);
        return;
      }
      if (!loupe) return;
      const target = pageSlotAt(event.target);
      if (target === undefined || box === null) {
        setLens(undefined);
        return;
      }
      const { page } = target;
      const slot = target.element.getBoundingClientRect();
      const outer = (pane.current ?? box).getBoundingClientRect();
      setLens({
        page,
        at: { x: event.clientX - slot.left, y: event.clientY - slot.top },
        // Positioned against the PANE, because that is what the loupe is
        // absolutely placed inside — viewport coordinates would put it in the
        // wrong place the moment the window is not at the origin. Not the
        // scroller: an absolute child of a scroll container is laid out in its
        // scrolled content, so the loupe landed `scrollTop` above the pointer.
        screen: { x: event.clientX - outer.left, y: event.clientY - outer.top },
      });
    },
    [grab, loupe],
  );

  const onPointerLeave = useCallback((): void => {
    setLens(undefined);
  }, []);

  /**
   * Takes the reader to a requested page.
   *
   * **`scrollIntoView` on the slot, rather than arithmetic on the offsets.**
   * Slot heights are estimates until a page has been drawn, so a computed
   * offset would be wrong by the accumulated error of every unvisited page
   * above it — and it would go on being wrong as those pages corrected
   * themselves. The element knows where it is.
   *
   * The request is reported as consumed whether or not a slot was found, so it
   * cannot retry on every render for ever.
   *
   * **A PAGE PAST THE END MEANS THE LAST PAGE.** The page a reader was on is
   * re-requested after every edit (App's remount effect), and deleting the page
   * they were on makes it one past the end; landing them on the new last page is
   * where they were, where the top of the document is not.
   */
  useEffect(() => {
    if (goTo === undefined) return;
    const box = scroller.current;
    // SINGLE PAGE AND FACING: the request already chose the page on show (`single`, adjusted as the request arrived), and
    // in Facing its pair, so going there is starting at its top.
    if (oneScreen) {
      if (box !== null) box.scrollTop = 0;
    } else {
      // A GLIDE only where the reader chose one AND nothing asked for stillness (`viewing.smooth-scroll`).
      const glide = smoothScroll && !motionReduced(document.documentElement);
      slotFor(Math.min(goTo, pageCount - 1))?.scrollIntoView({ block: 'start', behavior: glide ? 'smooth' : 'auto' });
    }
    onWentTo();
  }, [goTo, oneScreen, onWentTo, pageCount, slotFor, smoothScroll]);

  /**
   * The page this scroller MOUNTS at, revealed once — the scroll half of `startAt`.
   *
   * `startAt` only seeded the page visible, and every remount route had to pair it with a `goTo`
   * from above: a tab brought forward did, the error boundary's retry did, and a new version —
   * every edit since ADR-0084 — did not, so each edit put the reader on page 1 (seen live
   * 2026-09-18). Pairing it from above cannot work for that route at all: the request is issued
   * in the render that moves the version, where the OLD scroller is still mounted and consumes
   * it, and the new one mounts at the top a moment later. The scroller that mounts is the one
   * place that knows it mounted, so it reveals its own starting page, and no route has a half
   * left to forget. (An edit stopped remounting it on 2026-10-01, when `useDocumentView` began
   * keeping the shown view until the next opens; a tab brought forward and the retry still do.)
   *
   * ONCE, by a ref: `slotFor` and `pageCount` may change while this scroller lives, and a reveal
   * that re-fired on them would pull the reader back to where they started.
   *
   * **AND NOT BEFORE A PAGE IS MEASURED.** At mount every slot is at its minimum, so a reveal then
   * scrolls to where page N sits among minimum slots; the first measurement arrives a moment later,
   * every estimate takes it at once (`estimatesOf`), and the same scroll offset is inside an
   * earlier page. Traced over the debugging port 2026-09-18: slots `260,260,260,260,260` and
   * `top=568` at the reveal, then `792,…` and the status at page 1 of 5, for a reader on page 3.
   *
   * **ANY page, not the starting one.** The scroller mounts at the top, so its observer reports
   * page 1 and replaces the seeded visible set before the starting page draws — which then never
   * draws, so a reveal waiting for ITS measurement waited for ever (reproduced in Chromium by
   * `pagePosition.pw.ts`: one canvas, every slot sized, and no reveal). The first measurement is
   * the one that sets every estimate, which is all the position needs.
   */
  //
  // **THE MOUNT'S `startAt`, held, because the prop is live.** The caller passes the reader's
  // current page, and the new scroller's own observer reports page 1 before the starting page is
  // measured — so read live, `startAt` had become 0 by the time the reveal could run, and it
  // revealed nothing (traced 2026-09-18: status at page 1 of 4 while page 3 was measuring). The
  // prop's contract was always *read once, at mount*; this is that, spelt so a re-render cannot
  // change it.
  //
  // **OR ONCE THE STARTING PAGE'S OWN BOX IS KNOWN** (`startBox`, below the first-frame note): every slot is then
  // estimated from it, so the position is right before anything has drawn, and the starting page is the first drawn.
  const revealedStart = useRef(false);
  const anyMeasured = sizes.size > 0;
  const sized = anyMeasured || startBox !== undefined;
  useEffect(() => {
    if (revealedStart.current) return;
    if (mountedAt <= 0) {
      revealedStart.current = true;
      return;
    }
    if (!sized) return;
    revealedStart.current = true;
    slotFor(startPage)?.scrollIntoView({ block: 'start' });
  }, [mountedAt, sized, slotFor, startPage]);

  /**
   * THE FIRST FRAME, decided: scrolled to the starting page, and EVERY page in the viewport drawn at the zoom it is shown
   * at — the starting page, and the top of the next where it shows — or failed to draw, which is shown rather than
   * hidden behind a loading state for ever. Pages in the margin below are not waited for: nobody can see them yet.
   * Marked for the performance timeline, so what each step of an open costs can be read on the machine that runs it
   * (`monstera:parsed`, `monstera:rotation`, `monstera:page-box`, `monstera:first-frame`).
   */
  const [failedPages, setFailedPages] = useState<ReadonlySet<number>>(new Set());
  const failed = useCallback((page: number): void => {
    setFailedPages((current) => (current.has(page) ? current : new Set(current).add(page)));
  }, []);
  useEffect(() => {
    // THE REVEAL'S REF, read rather than mirrored in state: the reveal effect above runs first in the same commit, and
    // every later change this waits on — a page measured — runs this again.
    if (firstFrame || !revealedStart.current || resolved === undefined || renderZoom !== shown) return;
    const required = pagesInView(scroller.current, visible, slotFor, [startPage]);
    if (required === undefined) return;
    const scale = devicePixels() * renderZoom * quality;
    const drawn = (page: number): boolean => {
      const size = sizes.get(page);
      return failedPages.has(page) || (size !== undefined && Math.abs(size.drawnAt - scale) < 1e-9);
    };
    if (!required.includes(startPage) || !required.every(drawn)) return;
    setFirstFrame(true);
    performance.mark('monstera:first-frame');
    onFirstFrame?.();
  }, [failedPages, firstFrame, onFirstFrame, quality, renderZoom, resolved, shown, sized, sizes, slotFor, startPage, visible]);
  /**
   * WHICH PAGES HOLD THEIR DRAWING NOW — not the measurement, which outlives the pixels: `sizes` keeps a page's
   * `drawnAt` after its canvas is given back, so it cannot tell a layer coming forward that its pages are blank. A slot
   * says when a draw has presented and when its canvas goes (`PageSlot.onPainted`).
   */
  const [painted, setPainted] = useState<ReadonlySet<number>>(new Set());
  const paintedPage = useCallback((page: number, holds: boolean): void => {
    setPainted((current) => {
      if (current.has(page) === holds) return current;
      const next = new Set(current);
      if (holds) next.add(page);
      else next.delete(page);
      return next;
    });
  }, []);
  useEffect(() => {
    if (onViewDrawn === undefined || !drawsPages) return;
    // THE LOADING STATE IS A FINISHED SCREEN, so a layer that has not framed may come forward at once — unless it is a
    // parked layer rebuilt on its way forward, which waits for its first frame and then its pages.
    if (!firstFrame) {
      if (onViewDrawn.openingIsShowable) onViewDrawn.told();
      return;
    }
    const required = pagesInView(scroller.current, visible, slotFor, NO_PAGES_SHOWN);
    if (required?.every((page) => painted.has(page) || failedPages.has(page)) !== true) return;
    onViewDrawn.told();
  }, [drawsPages, failedPages, firstFrame, onViewDrawn, painted, slotFor, visible]);
  useEffect(() => {
    // MOUNTED, which is the parser open: the list exists only once PDF.js has the document.
    performance.mark('monstera:parsed');
  }, []);
  useEffect(() => {
    if (startAnswered) performance.mark('monstera:rotation');
  }, [startAnswered]);
  useEffect(() => {
    if (startBox !== undefined) performance.mark('monstera:page-box');
  }, [startBox]);

  /**
   * AUTOSCROLL, one frame at a time: the distance is the pace times the time since the last frame, so a slow frame
   * does not slow the reading. Whole pixels move and the remainder is carried, because a scroll position set to a
   * fraction is rounded by the browser and a pace below one pixel a frame would otherwise never move at all.
   *
   * It stops on Esc, a press or a wheel in this pane — the reader taking the page back — and at the end of the last
   * page. In single page the end of a page turns to the next, where it carries on.
   */
  useEffect(() => {
    const box = scroller.current;
    if (autoscroll === undefined || box === null) return;
    let frame = 0;
    let last: number | undefined;
    let carry = 0;
    const stop = (): void => {
      onAutoscrollEnd?.();
    };
    const step = (now: number): void => {
      if (last !== undefined) {
        carry += (autoscroll * (now - last)) / 1000;
        const whole = Math.floor(carry);
        if (whole > 0) {
          box.scrollTop += whole;
          carry -= whole;
        }
      }
      last = now;
      if (box.scrollTop + box.clientHeight >= box.scrollHeight - 1) {
        const next = turned(1);
        if (oneScreen && next !== onShow) {
          box.scrollTop = 0;
          setSingle((current) => ({ ...current, page: next }));
          return;
        }
        stop();
        return;
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    // IN THE CAPTURE PHASE, and the Escape is spent here: the scroll is the innermost thing running, so it stops first
    // and the tool on (App's shortcut handler, ADR-0154 Decision 4) stops only at the next Escape.
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      stop();
    };
    window.addEventListener('keydown', onKey, true);
    box.addEventListener('pointerdown', stop);
    box.addEventListener('wheel', stop);
    return (): void => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKey, true);
      box.removeEventListener('pointerdown', stop);
      box.removeEventListener('wheel', stop);
    };
  }, [autoscroll, oneScreen, onAutoscrollEnd, onShow, turned]);

  const onWheel = useCallback(
    (event: React.WheelEvent<HTMLDivElement>): void => {
      if (!event.ctrlKey) {
        // SINGLE PAGE AND FACING: a wheel that would scroll past the page's end turns to the next page or pair, and past
        // its top to the one before, which lands at its top.
        const box = scroller.current;
        if (!oneScreen || box === null) return;
        const atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 1;
        const next = event.deltaY > 0 && atEnd ? turned(1) : event.deltaY < 0 && box.scrollTop <= 0 ? turned(-1) : undefined;
        if (next === undefined || next === onShow) return;
        // ONE TURN PER GESTURE: a wheel sends a burst of events, and every one after the first arrives at the new
        // page's edge too. The interval is chosen, not measured — long enough to span a notch's burst, short enough
        // that a reader turning deliberately never waits on it.
        if (event.timeStamp - lastTurn.current < TURN_AFTER_MS) return;
        lastTurn.current = event.timeStamp;
        box.scrollTop = 0;
        setSingle((current) => ({ ...current, page: next }));
        return;
      }
      event.preventDefault();
      // DIRECTION ONLY. A wheel's `deltaY` is in units that differ by device
      // and by `deltaMode`, so treating its magnitude as an amount makes a
      // trackpad and a mouse zoom at different rates. The reader's step is the amount.
      onZoomStep(event.deltaY < 0 ? 'in' : 'out');
    },
    [oneScreen, onShow, onZoomStep, turned],
  );
  /**
   * What a slot reports after drawing, as ONE stable callback.
   *
   * **A new arrow per slot per render re-rasterises every visible page on every
   * render of this component**, because it is in the slot's effect dependencies.
   * Measured: the page drew twice for one visible page, which is a full
   * re-render of a bitmap for a parent state change that had nothing to do with
   * it — and on a scroller, parent state changes constantly.
   *
   * Takes the page as an argument rather than closing over it, which is what
   * lets it be stable at all.
   */
  const measured = useCallback((page: number, size: Measured): void => {
    setSizes((current) => {
      // UNCHANGED SIZE, UNCHANGED MAP. Returning a new map for an equal value
      // sets state on every draw, which re-renders, which redraws.
      const known = current.get(page);
      if (known?.width === size.width && known.height === size.height) return current;
      return new Map(current).set(page, size);
    });
    onPageBoxRef.current?.(page, size.crop);
  }, []);

  /** The page occupying the most of the viewport, as the current one. */
  useEffect(() => {
    // TOPMOST OF THE VISIBLE SET, not the most-covered one. Most-covered needs a
    // measurement per page per scroll and answers differently for a page taller
    // than the viewport, where nothing is ever "most" covered. The topmost
    // visible page is what a reader means by "the page I am on" and it is
    // already known here.
    const [first] = [...visible].sort((a, b) => a - b);
    if (first !== undefined) onCurrentPage(first);
  }, [onCurrentPage, visible]);

  /**
   * A TOOL WHOSE GESTURE IS SELECTING TEXT (`UiTool.fromSelection`, the highlighter): no drawing surface is mounted
   * for it, so the text layer takes the drag and the browser selects the words, and the release marks them.
   */
  const fromSelection = drawing?.tool.fromSelection;
  const selectsText = fromSelection !== undefined;
  const markSelection = useCallback((): void => {
    if (fromSelection === undefined || drawing === undefined) return;
    const selection = readTextSelection();
    if (selection === undefined) return;
    const command = fromSelection(selection);
    if (command === undefined) return;
    // NOT AWAITED: whether the version moved decides nothing here — the selection is spent either way — and the
    // command reports its own refusal. HELD IN ITS FINAL LOOK over the selection's own lines first, in this task, so
    // the words never show unmarked between the release and the page drawing the mark (ADR-0257).
    void sendHeld(held, selection.page, selectionLook(command, selection.boxes), () => drawing.onCommand(command));
    // THE SELECTION IS SPENT once it is a mark: left in place it would still offer the selected-text menu for words
    // that are already marked, and the next drag would start from it.
    globalThis.document.getSelection()?.removeAllRanges();
  }, [drawing, fromSelection, held]);

  // THE PAGES IN USE (ADR-0247): those on screen, and the page after them, drawn only within the memory limit
  // (`pixelLedger.ts`). Every other page keeps its slot and holds no pixels.
  const estimates = useMemo(() => estimatesOf(sizes, pageCount), [sizes, pageCount]);
  const aheadSize = aheadPage === undefined ? undefined : (sizes.get(aheadPage) ?? estimates[aheadPage] ?? startEstimate);
  // ITS BYTES WHEN DRAWN at the scale pages are drawn at now: the measured box, rescaled from the scale it was measured
  // at, four bytes a pixel.
  const aheadBytes =
    aheadSize === undefined ? 0 : ((aheadSize.width * aheadSize.height) / aheadSize.drawnAt ** 2) * (devicePixels() * renderZoom * quality) ** 2 * 4;
  const aheadHeld = aheadPage !== undefined && painted.has(aheadPage);
  // SUBSCRIBED TO THE DECISION, NOT TO THE COUNT: a page drawn or given back anywhere, or a new limit, takes it again,
  // and this list renders only when the answer changes. A snapshot of the count would render every list in every tab,
  // and every slot in each, for each canvas sized anywhere (`tabSwitchRenders.pw.ts`).
  const aheadAllowed = useSyncExternalStore(subscribePixels, () => mayHoldAhead(aheadBytes, aheadHeld));
  const inUse = (page: number): boolean => onScreen.has(page) || (page === aheadPage && aheadAllowed);

  return (
    <div
      // THE PANE: the scroller, and beside it what must NOT scroll with the pages. The rulers take their own grid tracks
      // and the loupe is placed against this box; inside the scroller both were laid out in its scrolled content.
      className={rulers ? 'm-page-pane m-page-pane--rulers' : 'm-page-pane'}
      ref={pane}
      // UNTIL THE FIRST FRAME the pages are laid out, observed and drawn out of sight (`app.css`), and the opening state
      // stands in their place; the attribute is what the stylesheet and the rendered cases read.
      data-first-frame={firstFrame ? 'shown' : 'pending'}
    >
      {/* THE LOADING STATE ONLY WHERE IT IS A FINISHED SCREEN: a list arriving behind what is on show — a parked layer
          rebuilt, or the pages coming back from Organize's grid (R12) — opens nothing, so it says nothing, not even to a
          screen reader under the screen that stays. */}
      {firstFrame || onViewDrawn?.openingIsShowable === false ? null : <OpeningState />}
      {loupe && lens !== undefined ? (
        <div
          className="m-loupe-at"
          style={{ insetInlineStart: `${String(lens.screen.x)}px`, insetBlockStart: `${String(lens.screen.y)}px` }}
        >
          <Loupe view={view} page={lens.page} zoom={shown} rotation={rotations.get(lens.page)} at={lens.at} />
        </div>
      ) : null}
      {rulers ? (
        <PageSpans
          scroller={scroller}
          slotFor={slotFor}
          visible={visible}
          viewport={viewport}
          sizes={sizes}
          unit={unit}
          zoom={shown}
        />
      ) : null}
    <div
      // A NAMED, FOCUSABLE REGION: the document scrolls here, and a scroller with nothing focusable inside — a page of
      // plain text, a scan — could not be scrolled from the keyboard at all (WCAG 2.1.1; axe's
      // `scrollable-region-focusable`, found by the menu bar's rendered case on 2026-09-26). Focused, the arrows and
      // Page Up/Down scroll it, which is the browser's own behaviour for a focused scroller.
      role="region"
      tabIndex={0}
      className={[
        'm-page-list',
        // BOTH FACING LAYOUTS ARE THE TWO-COLUMN GRID: Facing hides every slot but its pair's, as Single page does.
        spread ? 'm-page-list--facing' : '',
        // ONE PAGE TO A SCREEN, centred, at Fit page in a continuous layout (`app.css`); facing pages fit a spread, and
        // single page already shows one.
        fitOnePage ? 'm-page-list--fit-page' : '',
        panning ? 'm-page-list--panning' : '',
        selectsText ? 'm-page-list--selects-text' : '',
        grab === undefined ? '' : 'is-grabbing',
      ]
        .filter((name) => name !== '')
        .join(' ')}
      // THE HAND TOOL'S DRAG. Pointer capture keeps the drag alive when the pointer leaves the pane,
      // and the scroll is set from where the press started, never summed from deltas.
      onPointerDown={
        panning
          ? (event) => {
              const element = scroller.current;
              if (event.button !== 0 || element === null) return;
              // A PRESS THAT STARTS ON A FORM FIELD FILLS IT (ADR-0226 Decision 2): capturing the pointer here would
              // send its release and its click to the scroller, and the field would never hear the press.
              if (event.target instanceof Element && event.target.closest('[data-form-field]') !== null) return;
              element.setPointerCapture(event.pointerId);
              setGrab({ x: event.clientX, y: event.clientY, left: element.scrollLeft, top: element.scrollTop });
            }
          : undefined
      }
      onPointerUp={
        panning
          ? () => {
              setGrab(undefined);
            }
          : selectsText
            ? markSelection
            : undefined
      }
      onPointerCancel={
        panning
          ? () => {
              setGrab(undefined);
            }
          : undefined
      }
      // THE SPACING IS A CUSTOM PROPERTY, not an inline background. The grid is
      // a repeating gradient in `app.css`, so its colour is a token there and
      // this passes only the number that has to be computed — which is the
      // token rule's own line: a value that is genuinely dynamic.
      style={
        grid === undefined && !fitOnePage
          ? undefined
          : ({
              // INHERITED BY EVERY PAGE'S GRID, whose origin is its own page's corner, the zero the rulers read from.
              ...(grid === undefined
                ? {}
                : {
                    '--m-grid': `${String(grid.major)}px`,
                    // THE FAINT LINES' SPACING, or the major's own where there are none: the two layers then coincide and the
                    // faint one is hidden under the stronger.
                    '--m-grid-minor': `${String(grid.minor ?? grid.major)}px`,
                  }),
              //
              // FIT PAGE'S ROOM: the scroller's whole height inside its borders, which this layout does not pad.
              ...(fitOnePage && frameHeight !== undefined ? { '--m-fit-room': `${String(frameHeight)}px` } : {}),
            } as React.CSSProperties)
      }
      // ALWAYS NAMED, since it is a focusable region (2026-09-26): *Document pages* alone, and in the split view each
      // pane's own name — two scrollable regions under one name are two a screen-reader user cannot tell apart, and
      // telling them apart is the whole of what the split view is for. *Corrected:* this was named only when there were
      // two, which was right while the scroller could not take the focus.
      aria-label={
        label === undefined
          ? i18n._(PAGE_LIST_LABEL)
          : labelValues === undefined
            ? i18n._(label)
            : i18n._(label, labelValues)
      }
      ref={scroller}
      onWheel={onWheel}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      // CAPTURE, so a press on a page's own controls — an annotation, the text layer — still
      // makes this the pane the reader is in; a bubbling handler would miss any that stop it.
      onPointerDownCapture={onActivate}
      onFocusCapture={onActivate}
    >
      {inPageMenu(menuAt, Array.from({ length: pageCount }, (_, page) => (
        <PageSlot
          key={page}
          page={page}
          ref={slotRef(page)}
          view={view}
          // THE ELEMENT FOLLOWS THE MARGIN and the draw follows the answer, and they are two props because
          // they part company on every command: a new version empties the rotation answers until the model
          // is asked again, and when one prop did both, the canvases on screen unmounted for those frames
          // and came back empty. Now the canvas keeps the previous drawing until a draw can start.
          mounted={drawsPages && inUse(page)}
          // `has`, not a truthy `get`: a page answered with `undefined` is
          // answered, and a page answered with `0` is upright. Both draw.
          //
          // AND NOT BEFORE THE ZOOM IS RESOLVED: a fit with no page box falls back to 1, and a page drawn at that is
          // the first-open jump — drawn at 100%, then stretched, then drawn again.
          //
          // AND NOT BEHIND, the same `drawsPages` the canvas takes: the slot draws when this turns true, so a draw
          // left true while the tab was behind never ran again for the canvas that came back, which stayed blank.
          //
          // AND NOT WAITING ON THE MODEL WHILE A PLAN IS SHOWN: a planned page's rotation is its own in the view, turned
          // by the plan (`plannedRotation`), and the model's answer at the store's version is for another page.
          draw={drawsPages && inUse(page) && (planned !== null || rotations.has(page)) && (resolved !== undefined || startBoxRefused)}
          source={planned?.[page]?.source ?? page}
          turn={planned?.[page]?.turn ?? 0}
          copyOf={planned === null ? undefined : copyOf}
          keeps={plans?.unchangedBetween}
          rotation={planned === null ? rotations.get(page) : plannedRotationOf(planned[page] ?? { source: page, turn: 0 })}
          size={sizes.get(page) ?? estimates[page] ?? startEstimate}
          zoom={shown}
          renderZoom={renderZoom}
          onMeasured={measured}
          onFailed={failed}
          onPainted={paintedPage}
          // THE SLOT'S OWN MEASUREMENT, not the inherited estimate: an overlay
          // placed over a page using a neighbour's box would put every
          // rectangle in the wrong frame. `estimatesOf` above is a size
          // estimate for layout, which is a different tolerance from a
          // coordinate system.
          drawing={sizes.has(page) ? drawing : undefined}
          // THE HOLDER FOR EVERY PAGE, measured or not: a held look is placed by the page's own measurement when it draws.
          held={held}
          // GATED ON THE SLOT'S OWN MEASUREMENT for `drawing`'s reason: an outline
          // placed with a neighbour's box would sit over the wrong words.
          editing={sizes.has(page) ? editing : undefined}
          // ONLY WHERE AN EDITING MODE READS IT (`useSettledRead`): the scroll sets and clears it as it starts and stops,
          // and handed to every slot it rendered every slot of the document each time.
          paused={sizes.has(page) && editing !== undefined && paused}
          // ONLY THE REQUEST'S OWN PAGE, gated on its measurement for `drawing`'s reason.
          writing={sizes.has(page) && writing?.request.page === page ? writing : undefined}
          // THE SLOT'S OWN MEASUREMENT GATES THIS TOO, and for `drawing`'s
          // reason: a text layer placed with a neighbour's box would put every
          // line in the wrong frame, which reads as a selection that drifts
          // rather than as a missing measurement.
          text={sizes.has(page) ? pageText.get(page)?.lines : undefined}
          // NOT GATED ON THE MEASUREMENT, unlike the layer beside it. The note
          // carries no geometry — it is a sentence about the page, not a thing
          // placed on it — and gating it on `sizes` would hide it for exactly
          // as long as the page has not been drawn, which is when a reader is
          // most likely to be wondering.
          kind={pageText.get(page)?.kind}
          // THE SLOT'S OWN MEASUREMENT GATES THIS, for the text layer's reason: a preview placed
          // with a neighbour's box would cover the wrong region of the page.
          annotations={sizes.has(page) ? pageAnnotations.get(page) : undefined}
          search={search}
          // ONE MAP FOR THE LIST, the slot taking its own page's marks: an absent page is no marks, never a lookup the
          // slot has to know to skip.
          differences={differences}
          spotlights={spotlights}
          secondRasteriser={secondRasteriser}
          tiled={renderZoom * quality > tileAbove}
          quality={quality}
          badge={pageBadges}
          grid={grid !== undefined}
          // GATED ON THE SLOT'S OWN MEASUREMENT for the text layer's reason: a link placed with a neighbour's box would
          // be pressed where the link is not.
          links={sizes.has(page) && onFollowLink !== undefined ? pageLinks.get(page) : undefined}
          linksOutlined={linksOutlined}
          fieldsHighlighted={fieldsHighlighted}
          onFollowLink={onFollowLink}
          // THE LAST LIST READ while the next is read: a fill moves the version and the list is read afresh, and a layer
          // unmounted for that moment loses what it holds, the box being typed in, the sentence beside a field and where
          // Tab sent the focus (ADR-0226) — and so do its controls when it is handed none (`usePageFormFields`).
          fields={sizes.has(page) && fillOnPage !== undefined ? (pageFields.byPage.get(page) ?? NO_FIELDS) : undefined}
          onFillField={fillOnPage}
          selectedFields={fieldSelection === undefined ? undefined : (selectedByPage.get(page) ?? NO_INDICES)}
          revealField={fieldSelection?.reveal?.page === page ? fieldSelection.reveal : undefined}
          focusField={fieldSelection?.focus?.page === page ? fieldSelection.focus : undefined}
          onFocusedField={fieldSelection?.onFocused}
          // ONE CALLBACK FOR THE LIST, taking the page: an arrow made here per slot was new on every render of the list,
          // and every slot then rendered with it (`sameSlotProps`).
          onTabField={fieldSelection?.onTab}
          scroller={scroller}
          // WHERE THE PAGE STANDS in a facing layout, from the one pairing rule and the document's reading order
          // (`spreadPlace`). Facing shows one pair, so its pair stands on the first row; two numbers rather than an
          // object, so `sameSlotProps` compares them by value.
          spreadRow={spread ? (layout === 'pair' ? 0 : spreadPlace(page, coverPage, direction).row) : undefined}
          spreadColumn={spread ? spreadPlace(page, coverPage, direction).column : undefined}
        />
      )))}
    </div>
    </div>
  );
}

/**
 * WHAT THE PAGE AREA SHOWS UNTIL ITS FIRST PAGE IS DRAWN (§10.5's loading state): one sentence and a document mark,
 * centred, never an empty slot. A status, so a screen reader hears that the document is opening. The mark does not
 * move, and `app.css` says why: this state lasts exactly as long as the engine host takes to start, and a moving mark
 * competed with that start for the processor. Exported because the page area shows it while the parser opens too,
 * before there is a list.
 */
export function OpeningState(): ReactElement {
  const { i18n } = useLingui();
  return (
    <div className="m-page-opening" role="status">
      <Icon name="FileText" size="control" />
      <span>{i18n._(PAGE_OPENING)}</span>
    </div>
  );
}

/** The empty visible set, one identity, for a read that must not ask yet. */
const NOTHING_VISIBLE: ReadonlySet<number> = new Set();
/** A scroller with no height shows no page, so a layer coming forward waits on none (`pagesInView`). */
const NO_PAGES_SHOWN: readonly number[] = [];

/**
 * THE PAGES A FRAME MUST SHOW DRAWN, one rule for the first frame and for a layer coming forward: every page in the
 * margin whose slot crosses the scroller's box. Where the scroller has no height — laid out nowhere, or not laid out at
 * all — there is no viewport to judge by, and `fallback` stands in rather than a page set that can never be complete:
 * the starting page for the first frame, and nothing for a layer coming forward, which shows no page there and must not
 * wait on one that may not be in the margin to draw. `undefined` before the scroller exists.
 */
function pagesInView(
  scroller: HTMLElement | null,
  margin: ReadonlySet<number>,
  slotFor: (page: number) => HTMLElement | undefined,
  fallback: readonly number[],
): readonly number[] | undefined {
  const box = scroller?.getBoundingClientRect();
  if (box === undefined) return undefined;
  if (box.height <= 0) return fallback;
  return [...margin].filter((page) => {
    const slot = slotFor(page)?.getBoundingClientRect();
    return slot !== undefined && slot.height > 0 && slot.bottom > box.top && slot.top < box.bottom;
  });
}

/**
 * The nearest measured page before `page`, as the estimate for an unvisited one.
 *
 * Before, rather than nearest in either direction: a document is read forwards,
 * so the page above the one being estimated is the one most likely to share its
 * size, and it is the one already drawn.
 *
 * **AND AFTER, WHEN NOTHING BEFORE IS MEASURED.** A scroller mounting mid-document
 * — every edit since ADR-0084, and every tab brought back — draws its starting
 * page first, so the pages above it had no estimate and sat at the slot's minimum.
 * They grew as they drew, pushing the revealed page down: measured live
 * 2026-09-18, a reader on page 3 of 4 landed on page 2 after an insert. The page
 * below is the only size known then, and a wrong estimate is still a better one
 * than none.
 */
/**
 * Where the pages on screen lie inside the scroller, in CSS pixels, for the rulers and the grid — measured on every
 * scroll, and the rulers drawn from it.
 *
 * **Read from the slots' own boxes**, not computed from the page size and
 * a guessed margin: the slot is centred by CSS and the margin is a token, so
 * arithmetic here would be a second opinion about a layout the stylesheet
 * owns — and it would be wrong the day the margin changes.
 *
 * EVERY PAGE NEAR THE VIEWPORT, not the first page alone. Measured from page 1 only, the vertical ruler counted on
 * past page 1's foot, so every later page read a continuation of page 1's numbers (the owner's review of 0.1.6.0).
 * The pages are the ones `visible` already names, so this asks the slots the observer is watching and no others.
 *
 * The numbers go NEGATIVE once a page is scrolled past, which is correct: a ruler whose origin clamped to zero would
 * put its zero mark wherever the viewport happened to start.
 *
 * ## ITS OWN COMPONENT, so a scroll renders this and nothing else
 *
 * The spans move with every scroll event, and while they were `PageList`'s state each event rendered the whole list:
 * every slot, and around each one its context-menu area, which evaluates the command registry when it renders.
 * Measured 2026-10-01 on the 210 MB scan: that render cost 1.48 s of an 8.1 s scroll, and 830 ms of garbage
 * collection beside it. Held here, a scroll renders the rulers; the list renders when a page enters or leaves
 * `visible`, which is what it draws.
 *
 * The grid needs nothing from here: it is drawn inside each page's slot, so its origin is that page's corner, the
 * zero each ruler reads from, with no reading to keep up with a scroll.
 */
function PageSpans({
  scroller,
  slotFor,
  visible,
  viewport,
  sizes,
  unit,
  zoom,
}: {
  readonly scroller: React.RefObject<HTMLDivElement | null>;
  readonly slotFor: (page: number) => HTMLElement | undefined;
  readonly visible: ReadonlySet<number>;
  /** What moves the pages' corners besides a scroll, with `zoom`: read by nothing here, and a dependency of the measure. */
  readonly viewport: unknown;
  readonly sizes: unknown;
  readonly unit: RulerUnit;
  readonly zoom: number;
}): ReactElement | null {
  const [spans, setSpans] = useState<{
    readonly across: readonly RulerSpan[];
    readonly down: readonly RulerSpan[];
    readonly size: { readonly width: number; readonly height: number };
  }>({ across: [], down: [], size: { width: 0, height: 0 } });

  // ON SCROLL, and whenever the zoom, the viewport or the page sizes move the pages' corners: a ruler that updated
  // only on scroll drifts on zoom, silently, and looks right until measured. The first reading is a frame callback
  // like every other, so the effect itself sets nothing.
  useEffect(() => {
    const box = scroller.current;
    if (box === null) return undefined;
    const measure = (): void => {
      const outer = box.getBoundingClientRect();
      const pages = (visible.size > 0 ? [...visible] : [FIRST_PAGE.kernel])
        .sort((a, b) => a - b)
        .flatMap((page) => {
          const slot = slotFor(page);
          if (slot === undefined) return [];
          const inner = slot.getBoundingClientRect();
          // A HIDDEN SLOT (single page layout) has no box, and a span of zero would put a page's zero on another's.
          if (inner.height === 0) return [];
          return [
            {
              left: inner.left - outer.left,
              right: inner.right - outer.left,
              top: inner.top - outer.top,
              bottom: inner.bottom - outer.top,
            },
          ];
        });
      // THE TOPMOST PAGE ON SCREEN. `visible` reaches a viewport beyond the screen either way (`MARGIN`), so its first
      // page can lie wholly above it; the boxes read here say which pages the scrollport actually shows.
      const current = pages.find((page) => page.bottom > 0 && page.top < outer.height) ?? pages[0];
      if (current === undefined) return;
      setSpans({
        across: pages
          .filter((page) => page.top < current.bottom && page.bottom > current.top)
          .map((page) => ({ start: page.left, end: page.right })),
        down: pages.map((page) => ({ start: page.top, end: page.bottom })),
        size: { width: outer.width, height: outer.height },
      });
    };
    const first = requestAnimationFrame(measure);
    box.addEventListener('scroll', measure, { passive: true });
    return (): void => {
      cancelAnimationFrame(first);
      box.removeEventListener('scroll', measure);
    };
  }, [scroller, slotFor, visible, zoom, viewport, sizes]);

  if (spans.size.height === 0) return null;
  return <Rulers unit={unit} zoom={zoom} size={spans.size} across={spans.across} down={spans.down} />;
}

/**
 * Every page's size estimate, in one pass: the nearest page measured before it, and before the first measured page, the
 * first measured page. Asked per slot per render, a scan back from each page was quadratic in the document's length:
 * 39 ms of a 37-page scroll through 300 pages (`longScroll.pw.ts`'s profile, Chromium 151, 2026-11-01).
 */
function estimatesOf(sizes: ReadonlyMap<number, Measured>, pageCount: number): readonly (Measured | undefined)[] {
  const estimates: (Measured | undefined)[] = [];
  // THE LOWEST MEASURED PAGE, which every page before it takes.
  let lowest: number | undefined;
  for (const index of sizes.keys()) if (lowest === undefined || index < lowest) lowest = index;
  const first = lowest === undefined ? undefined : sizes.get(lowest);
  let known: Measured | undefined;
  for (let page = 0; page < pageCount; page += 1) {
    // A MEASURED PAGE takes its own size, so the estimate given for it is never read.
    estimates.push(known ?? first);
    known = sizes.get(page) ?? known;
  }
  return estimates;
}

/**
 * One page's slot: an element that always exists, and a canvas that does not.
 *
 * The canvas is unmounted when the page leaves the margin, which is what
 * releases the bitmap — clearing a canvas by setting `width = 0` keeps the
 * element and its backing store alive, and this is the one place that matters.
 */
function PageSlotBody({
  page,
  source,
  turn,
  copyOf,
  keeps,
  ref,
  view,
  mounted,
  draw,
  rotation,
  size,
  zoom,
  renderZoom,
  onMeasured,
  onFailed,
  onPainted,
  drawing,
  held,
  editing,
  paused,
  writing,
  text,
  kind,
  annotations,
  search,
  differences,
  spotlights,
  secondRasteriser,
  tiled,
  quality,
  badge,
  grid,
  links,
  linksOutlined,
  fieldsHighlighted,
  onFollowLink,
  fields,
  onFillField,
  selectedFields,
  revealField,
  focusField,
  onFocusedField,
  onTabField,
  scroller,
  spreadRow,
  spreadColumn,
}: {
  readonly page: number;
  /**
   * The view's page this slot draws: its own, or the one a page plan shows in its place (ADR-0261). Everything else the
   * slot shows — marks, text, fields — is the store's, whose pages already are the plan's.
   */
  readonly source: number;
  /** The plan's quarter turns from the rotation the view draws `source` at; 0 where no plan is shown. */
  readonly turn: number;
  /** Whether the view's page `page` is drawn the same at `to` as at `from` (ADR-0262); absent, every new view redraws. */
  readonly keeps: ((from: DocVersion, to: DocVersion, page: number) => boolean) | undefined;
  /** While a page plan is shown: the drawing of a view's page the screen had when the plan changed, if any (ADR-0261). */
  readonly copyOf: ((source: number) => DrawnCopy | undefined) | undefined;
  readonly ref: (element: HTMLElement | null) => void;
  readonly view: DocumentView | undefined;
  /** Whether the page is inside the margin, which is what keeps its canvas (and its bitmap) alive. */
  readonly mounted: boolean;
  /** Whether it may rasterise now: mounted, and its rotation answered for this version. */
  readonly draw: boolean;
  readonly rotation: PageRotation;
  readonly size: Measured | undefined;
  readonly zoom: number;
  readonly renderZoom: number;
  readonly onMeasured: (page: number, measured: Measured) => void;
  /** Told that this page would not draw, with `onMeasured`'s need to be stable. */
  readonly onFailed: (page: number) => void;
  /** Told when a draw has presented (`true`) and when the canvas holding it goes (`false`), with `onMeasured`'s need to be stable. */
  readonly onPainted: (page: number, holds: boolean) => void;
  readonly drawing: PageListProps['drawing'];
  readonly held: PageListProps['held'];
  readonly editing: PageEditing | undefined;
  /** Whether no scroll is moving (`useSettledPages`), before which an editing mode does not read the page. */
  readonly paused: boolean;
  /** The pending request for words when it is THIS page's, otherwise `undefined`. */
  readonly writing: PageWriting | undefined;
  readonly text: readonly TextLayerLine[] | undefined;
  /** What the page is made of, or `undefined` before its text has arrived. */
  readonly kind: PageTextAnswer['kind'] | undefined;
  /** This page's existing annotations, or `undefined` before they are known or the slot is measured. */
  readonly annotations: readonly PageAnnotation[] | undefined;
  readonly search: SearchHighlight | undefined;
  /**
   * A comparison's marks on each page (Side by Side, ADR-0131), or `undefined` where this list shows no comparison.
   * Required for `search`'s reason: a mark crossing three components and dropped at one leaves every case green.
   */
  readonly differences: ReadonlyMap<number, readonly DifferenceMark[]> | undefined;
  /** The accessibility tool's mark (ADR-0183), by page; this slot takes its own page's. */
  readonly spotlights: ReadonlyMap<number, readonly Spot[]> | undefined;
  /**
   * §6.1's second engine, or `undefined` where the setting is off.
   *
   * **Must be stable across renders**, like `onMeasured` beside it: the draw
   * effect depends on it, and an inline arrow would redraw every page on every
   * render of the list.
   */
  readonly secondRasteriser: SecondRasteriser | undefined;
  /** Whether this page is drawn in tiles (E1): the settled zoom is above the reader's threshold. */
  readonly tiled: boolean;
  /** The page-sharpness factor on the drawing scale (`rendering.quality`). */
  readonly quality: number;
  /** Whether the page's number is drawn at its foot. */
  readonly badge: boolean;
  /** Whether the grid is drawn over the page; its spacing is the list's `--m-grid`, inherited. */
  readonly grid: boolean;
  /** This page's links, or `undefined` before they are known, the slot is measured, or where none are followed. */
  readonly links: readonly PageLinkOnPage[] | undefined;
  readonly linksOutlined: boolean;
  readonly fieldsHighlighted: boolean;
  readonly onFollowLink: ((followed: FollowedLink) => void) | undefined;
  /** This page's form fields, or `undefined` before they are known, the slot is measured, or where none are filled. */
  readonly fields: readonly ListedField[] | undefined;
  readonly onFillField: ((fill: PageFill) => void) | undefined;
  /** Which places in this page's widget walk are selected, and which one to bring into view. */
  readonly selectedFields: ReadonlySet<number> | undefined;
  readonly revealField: { readonly index: number; readonly stamp: number } | undefined;
  readonly focusField: { readonly index: number; readonly stamp: number; readonly say?: FieldProblem | undefined } | undefined;
  readonly onFocusedField: ((stamp: number) => void) | undefined;
  readonly onTabField: ((page: number, index: number, backwards: boolean, filled: boolean) => void) | undefined;
  /** The scroller the slot sits in, whose box decides which tiles are wanted. */
  readonly scroller: React.RefObject<HTMLElement | null>;
  /** In a facing layout, the row (from 0) and column (1 left, 2 right) `spreadPlace` gives this page; otherwise none. */
  readonly spreadRow: number | undefined;
  readonly spreadColumn: 1 | 2 | undefined;
}): ReactElement {
  const { i18n } = useLingui();
  const canvas = useRef<HTMLCanvasElement>(null);
  // THE SLOT'S OWN ELEMENT, beside the visible-pages ref it hands on: tiles measure it against the scroller, and the
  // paper colour is read from whichever canvas lies under a point in it. `ref` is minted once per page, so this is
  // stable.
  const own = useRef<HTMLDivElement | null>(null);
  const slotRef = useCallback(
    (element: HTMLDivElement | null): void => {
      own.current = element;
      ref(element);
    },
    [ref],
  );
  const paperAt = useCallback((x: number, y: number): string | undefined => paperIn(own.current, x, y), []);
  const pictureOf = useCallback((box: { x0: number; y0: number; x1: number; y1: number }) => pictureIn(own.current, box), []);
  // ONE AREA OF THE NEWEST VIEW, drawn alone for a written edit (`AreaPatch`): the overlay's CSS pixels times the
  // device's are the region's, since the region is drawn at the shown zoom, from the view's page the slot draws.
  const patchArea = useCallback<PatchArea>(
    async (after, area, target, signal) => {
      if (view === undefined || view.version <= after) return undefined;
      // AT THE ZOOM SHOWN NOW: the area was measured at the write's, and a zoom since scales it about the page's corner.
      const pixels = devicePixels() * (zoom / area.zoom);
      const x = Math.floor(area.left * pixels);
      const y = Math.floor(area.top * pixels);
      const region = { x, y, width: Math.ceil((area.left + area.width) * pixels) - x, height: Math.ceil((area.top + area.height) * pixels) - y };
      await renderRegion(view.document, pdfjsPageOf(source), target, devicePixels() * zoom, rotation, region, signal);
      const css = devicePixels();
      return { version: view.version, at: { left: x / css, top: y / css, width: region.width / css, height: region.height / css, zoom } };
    },
    [rotation, source, view, zoom],
  );
  // THE VIEW THE PIXELS ON SCREEN CAME FROM, set when a draw has presented: the drawing overlay holds a
  // released shape until this moves past the view it was released over (`AnnotationOverlay.drawnWith`).
  const [drawnWith, setDrawnWith] = useState<DocumentView | undefined>(undefined);
  // WHAT THE PAGE ON SCREEN LACKS, said on it (ADR-0296 Decision 4): a picture PDF.js could not decode, or the page or
  // a tile of it, whose draw failed. Set by each draw that presents or fails, so a later draw that is whole clears it.
  const [missing, setMissing] = useState<'none' | 'pictures' | 'page'>('none');
  const picturesDropped = useCallback(() => {
    setMissing((now) => (now === 'page' ? now : 'pictures'));
  }, []);
  const tileFailed = useCallback(() => {
    setMissing('page');
  }, []);
  // THE MARK A RESHAPE IS DRAGGING ON THIS PAGE, which the page is drawn without while its live reading stands (the
  // owner's B1): otherwise its stored appearance shows the old reading beside the live one. Read from the reading the
  // overlay reports, which names the mark by its place in the walk; PDF.js names it by object, which the listing carries.
  const [reshaping, setReshaping] = useState<number | undefined>(undefined);
  const forwardReading = drawing?.onReading;
  const onReading = useCallback(
    (at: number, reading: LiveReading | undefined): void => {
      setReshaping(reading?.index);
      forwardReading?.(at, reading);
    },
    [forwardReading],
  );
  // AND ANY LINE OR POLYGON A DRAG RESHAPES OR MOVES (R7): its stored drawing stayed under the preview, and its selection
  // stayed at the old geometry while the line followed the pointer. The overlay draws both where the release puts them.
  const [moving, setMoving] = useState<number | undefined>(undefined);
  // THIS PAGE'S HELD LOOKS (ADR-0257): each released over a version this page still shows. A page drawn from a newer
  // version draws the marks itself, and the look is no longer shown in the render that carries that drawing.
  const drawnVersion = drawnWith?.version;
  // SUBSCRIBED HERE, AND ONLY HERE: a hold renders the page it is on, never the shell (`heldLooks.ts`).
  const looks = useSyncExternalStore(held?.subscribe ?? NO_HELD_SUBSCRIBE, held?.getSnapshot ?? NO_HELD_LOOKS);
  const shownLooks = useMemo(() => heldOnPage(looks, page, drawnVersion), [drawnVersion, looks, page]);
  // AND DROPPED FROM THE HOLDER then, so the document's list holds only what some page still shows.
  const letGo = held?.letGo;
  useEffect(() => {
    if (letGo === undefined || drawnVersion === undefined) return;
    for (const entry of released(looks, page, drawnVersion)) letGo(entry);
  }, [drawnVersion, letGo, looks, page]);
  // A HELD LOOK THAT LEAVES A MARK OUT — a move, a reshape, an erasure — goes on leaving it out until the page draws the
  // result, by R17's own rule below: the look names it, so nothing between the drag's end and the hold forgets it.
  // EACH AS IT LOOKS ON THIS PAGE NOW: a look held by its place in the page's own space is drawn through the page's
  // transform at this zoom (`LookAt`), so it moves with the page.
  const drawnCrop = size?.crop;
  const drawnRotation = size?.rotation;
  const heldTransform = useMemo(
    () =>
      drawnCrop === undefined || drawnRotation === undefined ? undefined : overlayTransform({ crop: drawnCrop, rotation: drawnRotation, zoom }),
    [drawnCrop, drawnRotation, zoom],
  );
  const heldLooksShown = useMemo(() => looksOn(shownLooks, heldTransform), [heldTransform, shownLooks]);
  const heldLeaves = heldLooksShown.find((look) => look.leaves !== undefined)?.leaves;
  const leaving = reshaping ?? moving ?? heldLeaves;
  // THIS PAGE'S WAY INTO THE HOLDER, for its overlay: a look held on this page, dropped by the answer it gives back.
  const holdLook = held?.hold;
  const holdHere = useCallback(
    (look: MarkLook): (() => void) => {
      if (holdLook === undefined || letGo === undefined) return () => undefined;
      const entry = holdLook(page, look);
      return () => {
        letGo(entry);
      };
    },
    [holdLook, letGo, page],
  );
  // WHAT A MOVE'S LOOK NEEDS THAT ITS COMMAND DOES NOT CARRY: the selected marks' kinds and styles, on this page.
  const selectedHere = drawing?.selection?.page === page ? drawing.selection.items : undefined;
  const lookContext = useMemo(() => (selectedHere === undefined ? undefined : { selected: selectedHere }), [selectedHere]);
  // AND A HELD RESHAPE'S READING goes on reaching the Comment until the page draws it (the owner's B1), as the drag's did.
  const heldReading = heldLooksShown.find((look) => look.reading !== undefined)?.reading;
  const heldIndex = heldReading?.index;
  const heldText = heldReading?.text;
  useEffect(() => {
    if (forwardReading === undefined || heldIndex === undefined || heldText === undefined) return undefined;
    forwardReading(page, { page, index: heldIndex, text: heldText });
    return (): void => {
      forwardReading(page, undefined);
    };
  }, [forwardReading, heldIndex, heldText, page]);
  // LEFT OUT OF THE VIEW THE DRAG BEGAN ON, and of no other (R17). The overlay holds the released shape until the page
  // is drawn from a newer view; that newer view has the mark where the release put it, so it is drawn WITH it, and the
  // held shape hands over to a page that already shows the mark. Left out of every view, the newer one was drawn without
  // it, the held shape dropped, and only then was the mark drawn: a frame of neither. The object number is taken when
  // the drag begins, so the listing being read again for the new version cannot put the old drawing back meanwhile.
  const [leftAt, setLeftAt] = useState<{ readonly index: number; readonly view: DocumentView | undefined; readonly object: number | undefined }>();
  const leavingObject = leaving === undefined ? undefined : annotations?.find((annotation) => annotation.index === leaving)?.object;
  if (leaving === undefined ? leftAt !== undefined : leftAt?.index !== leaving || (leftAt.object === undefined && leavingObject !== undefined && leftAt.view === view)) {
    setLeftAt(leaving === undefined ? undefined : { index: leaving, view, object: leavingObject });
  }
  const leftOut = leftAt !== undefined && leftAt.view === view ? leftAt.object : undefined;
  // WHICH MARK THE PAGE ON SCREEN IS DRAWN WITHOUT, set when a draw of it presents — the canvas's, or every tile's — in
  // the same task as the pixels, so the overlay's moving shape appears in the frame the page's drawing of it leaves.
  const [presentedWithout, setPresentedWithoutState] = useState<number | undefined>(undefined);
  const setPresentedWithout = useCallback((without: number | undefined): void => {
    flushSync(() => {
      setPresentedWithoutState(without);
    });
  }, []);
  // A TILED PAGE'S DRAWN VIEW, from its tiles once every one has drawn it, in the same task as their pixels: a held look
  // is dropped in the frame the page shows its mark, never before (ADR-0257).
  const presentView = useCallback((drawn: DocumentView): void => {
    flushSync(() => {
      setDrawnWith(drawn);
    });
  }, []);
  // THE MARK THE PAGE ON SCREEN NO LONGER DRAWS, by its place in the walk: the overlay draws a mark's moving shape only
  // once this names it, so a drag never shows the mark twice (R17). Read by the overlay against its own drag, so the
  // first frame of a drag — before this page has heard which mark moves — draws the mark where it is, once.
  const drawnWithout = leftAt !== undefined && leftOut !== undefined && presentedWithout === leftOut ? leftAt.index : undefined;
  // WHETHER A MARK CAN BE LEFT OUT AT ALL: one the listing gives no object number is drawn moving at once rather than
  // never, since the page cannot draw without it.
  const canLeaveOut = useCallback(
    (index: number): boolean => annotations?.find((annotation) => annotation.index === index)?.object !== undefined,
    [annotations],
  );
  // PUT BACK when the reading ends, before any draw that follows: a layout effect's cleanup runs ahead of every passive
  // effect, the tiles' included.
  useLayoutEffect(() => {
    if (view === undefined || leftOut === undefined) return undefined;
    const document = view.document;
    drawWithout(document, leftOut);
    return (): void => {
      drawWithout(document, undefined);
    };
  }, [leftOut, view]);

  /**
   * What the page occupies on screen, in CSS pixels, at the CURRENT zoom.
   *
   * The bitmap may have been drawn at another one — that is the whole of the
   * first tier — so the ratio between them is what the browser stretches by.
   * `undefined` until a page has been drawn once, where the slot's minimum size
   * stands in.
   */
  const shown =
    size === undefined
      ? undefined
      : {
          width: (size.width / size.drawnAt) * zoom,
          height: (size.height / size.drawnAt) * zoom,
        };

  useEffect(() => {
    // THE CANVAS EXISTS WITHOUT A VIEW and stays blank, which is what lets the
    // surface have a shape while the parse is still running. Drawing is what
    // waits, not the element.
    if (!draw || view === undefined) return;
    // SUPERSEDED, NOT MERELY IGNORED: aborting cancels the PDF.js task holding this canvas, which
    // a flag did not — and the next draw on the same canvas was then refused (`renderPage`).
    const superseded = new AbortController();
    // A NEW DRAW OWNS THE MARKER. A failure belongs to the draw that threw, and one can throw for a
    // reason the next draw does not have: a page scrolled into view while a command's new view is
    // still opening is asked of the previous one, whose range main refuses as stale
    // (`useDocumentView`), and the new view's draw then succeeds. Left set, the marker outlived the
    // page it described. The thumbnail strip already cleared it here.
    if (canvas.current !== null) {
      delete canvas.current.dataset['failed'];
      delete canvas.current.dataset['failedReason'];
    }

    const drawPage = async (): Promise<void> => {
      // `devicePixelRatio × zoom`, which is E1's first rule: one bitmap pixel per
      // device pixel. Supersampling and letting CSS shrink the result is what
      // blurs text, and E1 allows it only as the explicit `renderQuality` setting,
      // which is the one factor here — 1 unless a reader chose otherwise.
      const scale = devicePixels() * renderZoom * quality;
      if (tiled) {
        // A PAGE DRAWN IN TILES IS MEASURED, NOT DRAWN, here: no one canvas holds it, so its size, box and rotation
        // come from PDF.js' viewport alone and each tile draws its own piece.
        const measured = await pageGeometry(view.document, pdfjsPageOf(source), scale, rotation);
        if (superseded.signal.aborted) return;
        // THE TILES SAY AGAIN what this measure's drawing lacks: each draws this view anew and reports a dropped picture
        // or a failure, where a note raised by an earlier view's tile stayed up for good (KKKKKKKKK-2).
        setMissing('none');
        onMeasured(page, { ...measured, drawnAt: scale });
        // MEASURED, NOT DRAWN, so the drawn view is not set here: the tiles say when every one of them has drawn it
        // (`onPresentedView`). Set at the measure, a held look was dropped before the tiles showed the mark (ADR-0257).
        onPainted(page, true);
        return;
      }
      const target = canvas.current;
      if (target === null) return;
      // NOT DRAWN AGAIN WHERE THE NEW VIEW DID NOT CHANGE THIS PAGE (ADR-0262): the canvas shows this page, at this turn,
      // scale and rotation, and no version since the one it was drawn from changed it, so its pixels are already this
      // view's. Counted as drawn from it, which is what lets a held look on another page go and this one stay put.
      const shows = SHOWS.get(target);
      if (
        shows !== undefined &&
        shows.view !== view &&
        shows.source === source &&
        shows.turn === turn &&
        shows.measured.drawnAt === scale &&
        typeof rotation === 'number' &&
        shows.measured.rotation === rotation &&
        leftOut === undefined &&
        keeps?.(shows.view.version, view.version, source) === true
      ) {
        SHOWS.set(target, { ...shows, view });
        setDrawnWith(view);
        setPresentedWithout(leftOut);
        onPainted(page, true);
        return;
      }
      // A PLANNED PAGE FROM THE PIXELS ALREADY ON SCREEN (ADR-0261's correction): its source's drawing at this scale,
      // turned by the difference, presented in this task. Not while a mark is left out, which that drawing has in it.
      const held = copyOf?.(source);
      if (held?.view === view && held.measured.drawnAt === scale && leftOut === undefined) {
        const turns = (((turn - held.turn) % 4) + 4) % 4;
        presentTurned(target, held.copy, turns);
        const odd = turns % 2 === 1;
        const measured = {
          ...held.measured,
          width: odd ? held.measured.height : held.measured.width,
          height: odd ? held.measured.width : held.measured.height,
          rotation: (held.measured.rotation + turns * 90) % 360,
        };
        SHOWS.set(target, { view, source, turn, measured, picturesDropped: held.picturesDropped });
        onMeasured(page, measured);
        setDrawnWith(view);
        setPresentedWithout(leftOut);
        // WHAT THE TAKEN DRAWING LACKS, said here as its own draw said it.
        setMissing(held.picturesDropped ? 'pictures' : 'none');
        onPainted(page, true);
        return;
      }
      const drawn = await renderPage(
        view.document,
        // THE VIEW'S PAGE THIS SLOT SHOWS, which a page plan may make another than its own (ADR-0261).
        pdfjsPageOf(source),
        target,
        scale,
        // `undefined` where the model has not answered yet, which hands PDF.js
        // the page's own `/Rotate`. A flat zero would silently flatten every
        // document that arrives already turned.
        rotation,
        superseded.signal,
        secondRasteriser,
        leftOut,
      );
      if (superseded.signal.aborted) return;
      const measured = {
        width: drawn.width,
        height: drawn.height,
        drawnAt: scale,
        crop: drawn.crop,
        rotation: drawn.rotation,
      };
      // WHAT THIS CANVAS SHOWS NOW, for a plan made next to take it from (ADR-0261's correction).
      SHOWS.set(target, { view, source, turn, measured, picturesDropped: drawn.picturesDropped });
      onMeasured(page, measured);
      setDrawnWith(view);
      setPresentedWithout(leftOut);
      // A PICTURE NEITHER ENGINE COULD DRAW is said on the page, never left out in silence (ADR-0296 Decision 4).
      setMissing(drawn.picturesDropped ? 'pictures' : 'none');
      onPainted(page, true);
    };

    void drawPage().catch((error: unknown) => {
      // A SUPERSEDED DRAW IS NOT A FAILED PAGE: a newer draw of this page is running. Before the
      // draw could be cancelled, the refusal PDF.js gave the newer one landed here as a failure.
      if (error instanceof RenderCancelledError || superseded.signal.aborted) return;
      // A PAGE THAT WILL NOT DRAW SAYS SO, on the element itself.
      //
      // This was a bare swallow, and the swallow is the reassuring answer: a
      // blank slot is what a page still rendering looks like, so a page that
      // threw was indistinguishable from one that had not finished — for ever,
      // and to every observer including `canvasHarness.ts`, which waits sixty
      // seconds and then reports a bound it cannot interpret.
      //
      // One page, not a broken document, so the marker is on the canvas rather
      // than on the surface — but it is *a* marker, which is the difference
      // between a state and a silence.
      if (canvas.current !== null) {
        canvas.current.dataset['failed'] = 'true';
        // AND WHY, for whoever reads the marker from outside — `canvasHarness.ts` reports it, where a bare marker told
        // a CI run only that a draw had thrown.
        canvas.current.dataset['failedReason'] = (error instanceof Error ? error.message : String(error)).slice(0, 200);
      }
      // AND TO A PERSON, ON THE PAGE: the marker above is for whoever reads the element, and a blank slot told a person
      // nothing (ADR-0296 Decision 4).
      setMissing('page');
      onFailed(page);
    });

    return (): void => {
      superseded.abort();
    };
  }, [copyOf, draw, keeps, leftOut, onFailed, onMeasured, onPainted, page, quality, renderZoom, rotation, secondRasteriser, setPresentedWithout, source, tiled, turn, view]);

  // HELD DECODED WHILE MOUNTED (`pageResidency.ts`), so a zoom's redraw of a page in the margin does not decode its
  // images again; released when it leaves the margin, and PDF.js then closes them unless the strip is drawing it.
  useEffect(() => {
    if (!mounted || view === undefined) return undefined;
    return holdPage(view.document, pdfjsPageOf(source));
  }, [mounted, source, view]);

  // THE CANVAS'S PIXELS GO WITH IT. A canvas taken out of the page keeps its backing store until it is collected, and
  // with an accelerated 2D canvas that store is GPU memory; sized to nothing, it is released now. Captured when the
  // canvas mounts, because by the time this cleanup runs the ref has already let go of it.
  useLayoutEffect(() => {
    const element = canvas.current;
    return (): void => {
      // NO LONGER HOLDING THE DRAWING, whichever canvas this was: the next one starts blank.
      onPainted(page, false);
      if (element === null) return;
      givePixelsBack(element);
    };
  }, [mounted, onPainted, page, tiled]);

  // THE PAGE'S FORM FIELDS (ADR-0168), over the text, the links and the marks so a press on a field fills it. Not while
  // an editing mode holds the page: there a press is the mode's. WHERE in the stack depends on the tool
  // (ADR-0226 Decision 1): under a drawing tool's surface, which keeps every press; above the surface of a tool that
  // picks, with the comments taken out of each field so a press on a comment is still the tool's.
  const fieldsOver = drawing?.tool.fillsFields === true;
  // THE LINKS UNDER THE POINTER, whatever layer is on top (`useLinkPointer`, the owner's E1): a plain click follows one
  // where the page is being read — no drawing surface and no mode — and Ctrl+click does wherever a click is a tool's.
  const linkPointer = useLinkPointer(
    page,
    links,
    size === undefined ? undefined : { crop: size.crop, rotation: size.rotation, zoom },
    editing === undefined && (drawing === undefined || drawing.tool.fromSelection !== undefined),
    onFollowLink,
  );
  const tabField = useMemo(
    () =>
      onTabField === undefined
        ? undefined
        : (index: number, backwards: boolean, filled: boolean): void => {
            onTabField(page, index, backwards, filled);
          },
    [onTabField, page],
  );
  const formLayer =
    fields === undefined || size === undefined || onFillField === undefined || editing !== undefined ? null : (
      <FormLayer
        fields={fields}
        geometry={{ crop: size.crop, rotation: size.rotation, zoom }}
        onFill={onFillField}
        page={page}
        reveal={revealField}
        {...(selectedFields === undefined ? {} : { selected: selectedFields })}
        {...(fieldsOver ? { comments: annotations ?? [] } : {})}
        focus={focusField}
        onFocused={onFocusedField}
        onTab={tabField}
        highlight={fieldsHighlighted}
      />
    );

  return (
    <div
      {...linkPointer.props}
      className="m-page-slot"
      // NOT `hidden`: the list writes that onto this element (`PageList`'s layout effect), so a switch of layout that
      // hides or shows a slot does not render it.
      ref={slotRef}
      // ITS HEIGHT ALSO AS A PROPERTY, which Fit page's margins centre it by (`.m-page-list--fit-page`): a value that is
      // genuinely dynamic, the token rule's own line.
      style={
        shown === undefined && spreadColumn === undefined
          ? undefined
          : {
              ...(shown === undefined ? {} : { width: shown.width, height: shown.height, '--m-slot-h': `${String(shown.height)}px` }),
              // ITS CELL IN THE FACING GRID, stated rather than left to the grid's flow: the flow places items left to
              // right, so a right-to-left pair and a cover page alone in its row both need the cell named.
              ...(spreadColumn === undefined || spreadRow === undefined ? {} : { gridRow: spreadRow + 1, gridColumn: spreadColumn }),
            }
      }
    >
      {mounted && tiled ? (
        size === undefined || view === undefined ? null : (
          <PageTiles
            draw={draw}
            // THE VIEW'S PAGE THE SLOT DRAWS (ADR-0261), which the tiles cut from.
            page={source}
            // THE PAGE'S DEVICE SIZE AT THE SCALE TILES DRAW AT, from the measured size and the scale it was measured
            // at — the same ratio `shown` places the slot by, so the tiles and the slot cannot disagree about the page.
            pageSize={{
              width: Math.ceil((size.width / size.drawnAt) * devicePixels() * renderZoom * quality),
              height: Math.ceil((size.height / size.drawnAt) * devicePixels() * renderZoom * quality),
            }}
            rotation={rotation}
            scale={devicePixels() * renderZoom * quality}
            scroller={scroller}
            slot={own}
            view={view}
            zoom={zoom}
            leftOut={leftOut}
            onPresentedWithout={setPresentedWithout}
            onPresentedView={presentView}
            onPicturesDropped={picturesDropped}
            onTileFailed={tileFailed}
          />
        )
      ) : mounted ? (
        <canvas
          className="m-page"
          data-page-canvas={String(page)}
          ref={canvas}
          // THE FIRST TIER. The backing store is whatever the last rasterisation
          // produced; these are what the browser paints it into. While the two
          // agree the page is 1:1 device pixels, and while a zoom is settling
          // they do not — which is the stale bitmap E1 permits transiently, and
          // `renderZoom` is what makes it transient.
          style={shown === undefined ? undefined : { width: shown.width, height: shown.height }}
        />
      ) : null}
      {/* THE GRID, OVER THE PAPER. It was the scroller's background, which every page covers: it showed in the gutters
          and nowhere a person measures. Here it is one box over the page, so its origin is the page's corner — the
          zero the rulers read from — and it takes no pointer. It is the shell's and not the document's: nothing that
          prints, exports or saves reads this element. */}
      {grid ? <div aria-hidden="true" className="m-paper-grid" data-paper-grid={String(page)} /> : null}
      {/* UNDER the annotation overlay and over the canvas. The overlay is
          mounted only while a tool is active, so while somebody is drawing the
          drawing surface takes the pointer and while nobody is, this does —
          which keeps *where does a press go* a question with one answer. */}
      {/* WHY THERE IS NOTHING TO SELECT. A page of words a reader cannot
          select, cannot search and cannot spell-check looks like a broken
          application, and until this row landed nothing in the product said
          otherwise — the substrate simply returned no lines. It is a `<p>` in
          the page's own flow rather than an overlay, so it is in the reading
          order a screen reader takes and carries no geometry to get wrong. */}
      {/* THE PAGE'S NUMBER AT ITS FOOT, as the status bar counts it. Hidden from assistive technology: the page's
          place is what the status bar announces, and a second reading of it on every page would be noise. */}
      {badge ? (
        <span aria-hidden="true" className="m-page-badge" data-page-badge={String(page)}>
          {pdfjsPageOf(page)}
        </span>
      ) : null}
      {kind === 'image-only' ? (
        <p className="m-page-note" data-page-note={String(page)}>
          {i18n._(PAGE_IMAGE_ONLY)}
          {/* AND IN EDIT TEXT, THE OFFER TO READ ITS WORDS (W7, ADR-0181 Decision 9), in the note that says the page is a
              picture rather than in a second note at the same edge: the channel's own attribution decides, not whether a
              read of the page's blocks came back empty. */}
          {editing?.mode === 'text' ? (
            <>
              {' '}
              <button
                className="m-page-note__action"
                onClick={() => {
                  editing.onRecognise(page);
                }}
                type="button"
              >
                {i18n._(TEXT_EDIT_RECOGNISE)}
              </button>
            </>
          ) : null}
        </p>
      ) : null}
      {/* WHAT THE PAGE LACKS, at its foot so it never sits over the note above (ADR-0296 Decision 4). */}
      {missing === 'none' ? null : (
        <p className="m-page-note m-page-note--foot" data-page-missing={missing}>
          {i18n._(missing === 'pictures' ? PAGE_PICTURE_NOT_SHOWN : PAGE_NOT_DRAWN)}
        </p>
      )}
      {text === undefined || size === undefined ? null : (
        <TextLayer
          geometry={{ crop: size.crop, rotation: size.rotation, zoom }}
          lines={text}
          page={page}
          search={search}
        />
      )}
      {/* THE PAGE'S LINKS (ADR-0167), over the text so a press on a link follows it rather than starting a selection,
          and under the drawing overlay, which is mounted only while a tool is on and then takes the press. */}
      {links === undefined || size === undefined || onFollowLink === undefined ? null : (
        <LinkLayer
          geometry={{ crop: size.crop, rotation: size.rotation, zoom }}
          links={links}
          onFollow={onFollowLink}
          outlined={linksOutlined}
          page={page}
        />
      )}
      {/* A COMPARISON'S MARKS (ADR-0131), over the text and under the annotations, gated on the slot's own measurement
          for the text layer's reason: a box placed with a neighbour's geometry would mark the wrong region. */}
      {differences === undefined || size === undefined ? null : (
        <DifferenceLayer
          geometry={{ crop: size.crop, rotation: size.rotation, zoom }}
          marks={differences.get(page) ?? NO_MARKS}
          page={page}
        />
      )}
      {/* THE ACCESSIBILITY TAB'S MARK (ADR-0183), over the text and the comparison's marks and under the annotations, gated
          on the slot's own measurement for the same reason. */}
      {spotlights === undefined || size === undefined ? null : (
        <SpotlightLayer
          geometry={{ crop: size.crop, rotation: size.rotation, zoom }}
          page={page}
          spots={spotlights.get(page) ?? NO_SPOTS}
        />
      )}
      {/* OVER THE TEXT LAYER AND UNDER THE SELECTION: a preview of what a burn-in removes covers
          the page's content, and a selection box around that mark must still show on top of it.
          Mounted whether or not a tool is active — a mark is on the page either way. */}
      {annotations === undefined || size === undefined ? null : (
        <AnnotationLayer
          annotations={annotations}
          geometry={{ crop: size.crop, rotation: size.rotation, zoom }}
          page={page}
        />
      )}
      {/* THE FORM LAYER HERE, under the drawing overlay, while no tool or a drawing tool is on (`formLayer`). */}
      {fieldsOver ? null : formLayer}
      {/* OVER THE TEXT AND ITS MARKS, as the drawing overlay is: while an editing
          mode is on, a press on an outline is the mode's, and nothing else
          holds the pointer — the modes share one slot and never mount together. */}
      {editing === undefined || size === undefined ? null : editing.mode === 'fields' ? (
        <FieldDesignLayer
          fields={fields ?? NO_FIELDS}
          geometry={{ crop: size.crop, rotation: size.rotation, zoom }}
          onClear={editing.onClear}
          onMarquee={(indices, adding) => {
            editing.onMarquee(page, indices, adding);
          }}
          onPlace={(placements) => {
            editing.onPlace(page, placements);
          }}
          onSelect={(index, mode) => {
            editing.onSelect(page, index, mode);
          }}
          page={page}
          selected={selectedFields ?? NO_INDICES}
        />
      ) : editing.mode === 'tab-order' ? (
        <TabOrderLayer
          fields={fields ?? NO_FIELDS}
          geometry={{ crop: size.crop, rotation: size.rotation, zoom }}
          onPick={(index) => {
            editing.onPick(page, index);
          }}
          page={page}
          picked={editing.picked}
        />
      ) : editing.mode === 'objects' ? (
        <ObjectEditPage
          editing={editing}
          geometry={{ crop: size.crop, rotation: size.rotation, zoom }}
          page={page}
          paperAt={paperAt}
          pictureOf={pictureOf}
          paused={paused}
        />
      ) : (
        <EditTextPage
          paperAt={paperAt}
          paused={paused}
          patch={patchArea}
          // THE VERSION THE PAGE SHOWS, set with its pixels: a written editor stays until this is the newer one (ADR-0261).
          drawn={drawnWith?.version}
          editing={editing}
          geometry={{ crop: size.crop, rotation: size.rotation, zoom }}
          page={page}
          pictureNoted={kind === 'image-only'}
          // PDF.JS'S FACES for the page's fonts, which an open block's unchanged words are drawn in (`pdfjsFaces.ts`). A
          // read the view's closing cut short (its version moved) lends none, and the words are drawn in the chain's face.
          shown={async () =>
            view === undefined
              ? undefined
              : { version: view.version, items: await shownTextOf(view.document, pdfjsPageOf(page), globalThis.document.fonts).catch(() => []) }
          }
        />
      )}
      {drawing === undefined || size === undefined ? null : (
        <SelectionLayer
          geometry={{ crop: size.crop, rotation: size.rotation, zoom }}
          leaving={moving}
          link={drawing.link}
          page={page}
          selection={drawing.selection}
        />
      )}
      {/* RELEASED MARKS IN THEIR FINAL LOOK (ADR-0257), over the page until it draws them, under the drawing surface. */}
      {size === undefined ? null : <MarkLookLayer looks={heldLooksShown} />}
      {/* NO DRAWING SURFACE for a tool whose gesture is a text selection: the text layer under it takes the drag. */}
      {drawing === undefined || size === undefined || drawing.tool.fromSelection !== undefined ? null : (
        <AnnotationOverlay
          geometry={{
            // THE BOX AND THE ROTATION THE BITMAP WAS DRAWN WITH, and the
            // CURRENT zoom. That pairing is deliberate: the overlay is laid out
            // over what the browser is painting, which during a settling zoom
            // is a stale bitmap stretched to the new scale. Taking `drawnAt`
            // here instead would place rectangles in the frame of the last
            // rasterisation rather than the one on screen.
            crop: size.crop,
            rotation: size.rotation,
            zoom,
          }}
          label={i18n._(ANNOTATION_SURFACE_LABEL, { page: pdfjsPageOf(page) })}
          onCommand={drawing.onCommand}
          onReading={onReading}
          onReshaping={setMoving}
          onHold={holdHere}
          lookContext={lookContext}
          drawnWithout={drawnWithout}
          canLeaveOut={canLeaveOut}
          page={page}
          tool={drawing.tool}
        />
      )}
      {fieldsOver ? formLayer : null}
      {/* WORDS BEING TYPED, over everything else on the page: the box a person is typing in is what is in front. */}
      {writing === undefined || size === undefined ? null : (
        <InlineWriter
          // A SECOND REQUEST IS A NEW EDITOR, never the first one's words and its answered state.
          key={writing.id}
          draft={writing.draft}
          geometry={{ crop: size.crop, rotation: size.rotation, zoom }}
          onDone={writing.onDone}
          request={writing.request}
        />
      )}
      {linkPointer.hover}
    </div>
  );
}

type PageSlotProps = Parameters<typeof PageSlotBody>[0];

/** Whether two measurements are the same page box drawn at the same scale: equal values, whatever object holds them. */
function sameMeasured(a: Measured | undefined, b: Measured | undefined): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  return (
    a.width === b.width &&
    a.height === b.height &&
    a.drawnAt === b.drawnAt &&
    a.rotation === b.rotation &&
    a.crop.every((value, at) => value === b.crop[at])
  );
}

/**
 * A SLOT RENDERS WHEN SOMETHING IT SHOWS CHANGES, and never because the list did. The list holds every page's state
 * (`sizes`, `painted`, `visible`), so each page that arrives commits the list, and every slot of the document rendered
 * with it: 300 slots about 210 times in a 37-page scroll, measured on Chromium 151 (`longScroll.pw.ts`, 2026-11-01),
 * where the page arriving was the one slot whose props had changed. Every prop is compared by identity, as React's own
 * memo does, but the size, which an unmeasured slot takes from the page measured before it (`estimatesOf`): a new
 * object holding the same box is not a change.
 */
function sameSlotProps(before: Readonly<PageSlotProps>, after: Readonly<PageSlotProps>): boolean {
  for (const key of Object.keys(after) as (keyof PageSlotProps)[]) {
    if (key === 'size' ? !sameMeasured(before.size, after.size) : !Object.is(before[key], after[key])) return false;
  }
  return Object.keys(before).length === Object.keys(after).length;
}

const PageSlot = memo(PageSlotBody, sameSlotProps);

/**
 * The paper's colour at a point in a slot, in CSS pixels from the slot's corner — read from whichever drawn canvas lies
 * under it: the whole page's, or the tile holding that point. ONE reader for both, so the text editor's background
 * cannot depend on how the page happens to be drawn.
 *
 * THE BACKING STORE IS NOT THE CSS BOX: a bitmap is drawn at the device's pixel ratio and at the last settled zoom, so
 * a CSS point is scaled into it before it is read.
 */
function paperIn(slot: HTMLElement | null, x: number, y: number): string | undefined {
  if (slot === null) return undefined;
  const corner = slot.getBoundingClientRect();
  for (const drawn of slot.querySelectorAll<HTMLCanvasElement>('canvas.m-page, canvas.m-page-tile')) {
    const box = drawn.getBoundingClientRect();
    const left = box.left - corner.left;
    const top = box.top - corner.top;
    if (box.width === 0 || x < left || y < top || x >= left + box.width || y >= top + box.height) continue;
    const ratio = drawn.width / box.width;
    const pixel = drawn
      .getContext('2d', { willReadFrequently: true })
      ?.getImageData(Math.max(0, Math.round((x - left) * ratio)), Math.max(0, Math.round((y - top) * ratio)), 1, 1).data;
    if (pixel === undefined) return undefined;
    return `rgb(${String(pixel[0] ?? 255)}, ${String(pixel[1] ?? 255)}, ${String(pixel[2] ?? 255)})`;
  }
  return undefined;
}

/**
 * The drawn page's own pixels inside `box`, a rectangle in the WINDOW's CSS pixels, copied into a canvas of their own;
 * or `undefined` where nothing is drawn there yet. What Edit object draws a picture it moves from: the page as it is,
 * taken from every canvas the page is drawn in, tiles included, at the drawing's own resolution so a picture is not
 * blurred by the copy. In the window's pixels, so no caller has to share this slot's
 * origin to name a place on it.
 */
function pictureIn(slot: HTMLElement | null, box: { x0: number; y0: number; x1: number; y1: number }): HTMLCanvasElement | undefined {
  if (slot === null || box.x1 <= box.x0 || box.y1 <= box.y0) return undefined;
  const drawn = [...slot.querySelectorAll<HTMLCanvasElement>('canvas.m-page, canvas.m-page-tile')].filter((canvas) => canvas.getBoundingClientRect().width > 0);
  const first = drawn[0];
  if (first === undefined) return undefined;
  const ratio = first.width / first.getBoundingClientRect().width;
  const copy = document.createElement('canvas');
  copy.width = Math.max(1, Math.round((box.x1 - box.x0) * ratio));
  copy.height = Math.max(1, Math.round((box.y1 - box.y0) * ratio));
  const into = copy.getContext('2d');
  if (into === null) return undefined;
  for (const canvas of drawn) {
    const place = canvas.getBoundingClientRect();
    const left = place.left;
    const top = place.top;
    // THE PART OF THIS CANVAS INSIDE THE BOX, in the window's pixels, then in the canvas's own and in the copy's.
    const x0 = Math.max(box.x0, left);
    const y0 = Math.max(box.y0, top);
    const x1 = Math.min(box.x1, left + place.width);
    const y1 = Math.min(box.y1, top + place.height);
    if (x1 <= x0 || y1 <= y0) continue;
    const own = canvas.width / place.width;
    into.drawImage(canvas, (x0 - left) * own, (y0 - top) * own, (x1 - x0) * own, (y1 - y0) * own, (x0 - box.x0) * ratio, (y0 - box.y0) * ratio, (x1 - x0) * ratio, (y1 - y0) * ratio);
  }
  return copy;
}

/**
 * A page drawn in tiles (E1): the cells the scroller shows and a margin, each its own canvas placed over the slot.
 *
 * ## What is visible is asked of the SCROLLER, on its own events
 *
 * The slot's rectangle against the scroller's, in CSS pixels, converted to the page's device pixels at the drawing
 * scale — `scale / zoom` per CSS pixel, since the slot is SHOWN at `zoom` and DRAWN at `scale`. Measured on a scroll or
 * a resize, once a frame, and set only when the tiles change, so a scroll inside a cell draws nothing.
 */
function PageTiles({
  view,
  draw,
  page,
  rotation,
  scale,
  zoom,
  pageSize,
  scroller,
  slot,
  leftOut,
  onPresentedWithout,
  onPresentedView,
  onPicturesDropped,
  onTileFailed,
}: {
  readonly view: DocumentView;
  /** Told when a tile was drawn without a picture PDF.js could not decode, for the page to say so (ADR-0296). */
  readonly onPicturesDropped: () => void;
  /** Told when a tile's draw failed, for the page to say so. */
  readonly onTileFailed: () => void;
  /** The slot's: whether a tile may rasterise now. A tile on screen keeps its last drawing until it may. */
  readonly draw: boolean;
  /** The mark a reshape is dragging, which the tiles are drawn without (`renderRegion`'s `leftOut`, the owner's B1). */
  readonly leftOut: number | undefined;
  /** Told which mark the page on screen is drawn without, once EVERY tile shown has presented a draw without it. */
  readonly onPresentedWithout: (without: number | undefined) => void;
  /** Told the view the page on screen is drawn from, once EVERY tile shown has presented a draw of it. */
  readonly onPresentedView: (view: DocumentView) => void;
  readonly page: number;
  readonly rotation: PageRotation;
  readonly scale: number;
  readonly zoom: number;
  /** The page's size in device pixels at `scale`. */
  readonly pageSize: { readonly width: number; readonly height: number };
  readonly scroller: React.RefObject<HTMLElement | null>;
  readonly slot: React.RefObject<HTMLElement | null>;
}): ReactElement {
  const [tiles, setTiles] = useState<readonly Tile[]>([]);
  const { width, height } = pageSize;
  // WHAT EACH TILE ON SCREEN WAS LAST DRAWN WITHOUT: the page is without a mark only when every one of them is.
  const presented = useRef(new Map<string, { readonly without: number | undefined; readonly view: DocumentView }>());
  const shownTiles = useRef(tiles);
  useLayoutEffect(() => {
    shownTiles.current = tiles;
  }, [tiles]);
  const onPresented = useCallback(
    (key: string, without: number | undefined, drawn: DocumentView): void => {
      presented.current.set(key, { without, view: drawn });
      const all = shownTiles.current;
      const every = (same: (entry: { readonly without: number | undefined; readonly view: DocumentView }) => boolean): boolean =>
        all.length > 0 &&
        all.every((tile) => {
          const entry = presented.current.get(tile.key);
          return entry !== undefined && same(entry);
        });
      // THE PAGE IS DRAWN FROM A VIEW once every tile shown has drawn it (ADR-0257), and without a mark once every tile is.
      if (every((entry) => entry.view === drawn)) onPresentedView(drawn);
      if (every((entry) => entry.without === without)) onPresentedWithout(without);
    },
    [onPresentedView, onPresentedWithout],
  );

  useEffect(() => {
    const box = scroller.current;
    const own = slot.current;
    if (box === null || own === null) return;
    let frame = 0;
    const measure = (): void => {
      frame = 0;
      const shown = box.getBoundingClientRect();
      const at = own.getBoundingClientRect();
      const perCss = scale / zoom;
      const next = tilesCovering(
        { width, height },
        {
          x: (shown.left - at.left) * perCss,
          y: (shown.top - at.top) * perCss,
          width: shown.width * perCss,
          height: shown.height * perCss,
        },
      );
      setTiles((current) => (sameTiles(current, next) ? current : next));
    };
    const schedule = (): void => {
      if (frame === 0) frame = requestAnimationFrame(measure);
    };
    measure();
    box.addEventListener('scroll', schedule, { passive: true });
    const resized = new ResizeObserver(schedule);
    resized.observe(box);
    return (): void => {
      box.removeEventListener('scroll', schedule);
      resized.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [height, scale, scroller, slot, width, zoom]);

  return (
    <div className="m-page-tiles" data-page-tiles={String(page)}>
      {tiles.map((tile) => (
        <PageTile
          key={tile.key}
          draw={draw}
          leftOut={leftOut}
          onPresented={onPresented}
          onPicturesDropped={onPicturesDropped}
          onFailed={onTileFailed}
          page={page}
          rotation={rotation}
          scale={scale}
          tile={tile}
          view={view}
          zoom={zoom}
        />
      ))}
    </div>
  );
}

/** Whether two tile lists are the same cells over the same pixels — a scroll inside a cell changes neither. */
function sameTiles(a: readonly Tile[], b: readonly Tile[]): boolean {
  return (
    a.length === b.length &&
    a.every((tile, at) => {
      const other = b[at];
      return (
        other?.key === tile.key &&
        other.x === tile.x &&
        other.y === tile.y &&
        other.width === tile.width &&
        other.height === tile.height
      );
    })
  );
}

/**
 * One tile. It keeps the rectangle and scale it was LAST drawn at and places itself from those, so while a new scale is
 * settling the old bitmap is stretched into its place — E1's two tiers, per tile — rather than drawn in the wrong one.
 * Hidden until its first draw, so a cell never shows an empty box where the page is.
 */
function PageTile({
  view,
  draw,
  page,
  rotation,
  tile,
  scale,
  zoom,
  leftOut,
  onPresented,
  onPicturesDropped,
  onFailed,
}: {
  readonly view: DocumentView;
  readonly draw: boolean;
  /** Told when this tile was drawn without a picture PDF.js could not decode (ADR-0296). */
  readonly onPicturesDropped: () => void;
  /** Told when this tile's draw failed. */
  readonly onFailed: () => void;
  readonly page: number;
  readonly rotation: PageRotation;
  readonly tile: Tile;
  readonly scale: number;
  readonly zoom: number;
  readonly leftOut: number | undefined;
  /** Told, when a draw of this tile is on screen, which mark it was drawn without. */
  readonly onPresented: (key: string, without: number | undefined, view: DocumentView) => void;
}): ReactElement {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState<{ readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly scale: number }>();
  const { x, y, width, height, key: tileKey } = tile;
  // A TILE'S PIXELS GO WITH IT, as a page's do (ADR-0247): it had no release, and kept its store until collected.
  useLayoutEffect(() => {
    const element = canvas.current;
    return (): void => {
      if (element !== null) givePixelsBack(element);
    };
  }, []);

  useEffect(() => {
    const target = canvas.current;
    if (target === null || !draw) return;
    const superseded = new AbortController();
    // A NEW DRAW OWNS THE MARKER: a failure belongs to the draw that threw, and the slot's, above, says why.
    delete target.dataset['failed'];
    const region = { x, y, width, height };
    void renderRegion(view.document, pdfjsPageOf(page), target, scale, rotation, region, superseded.signal, leftOut)
      .then((dropped) => {
        if (superseded.signal.aborted) return;
        setDrawn({ ...region, scale });
        onPresented(tileKey, leftOut, view);
        if (dropped) onPicturesDropped();
      })
      .catch((error: unknown) => {
        if (error instanceof RenderCancelledError || superseded.signal.aborted) return;
        // A TILE THAT WILL NOT DRAW SAYS SO, on the element, as a whole page does, and on the page to a person.
        target.dataset['failed'] = 'true';
        onFailed();
      });
    return (): void => {
      superseded.abort();
    };
  }, [draw, height, leftOut, onFailed, onPicturesDropped, onPresented, page, rotation, scale, tileKey, view, width, x, y]);

  const per = drawn === undefined ? 0 : zoom / drawn.scale;
  return (
    <canvas
      className="m-page-tile"
      data-tile={tile.key}
      ref={canvas}
      style={
        drawn === undefined
          ? { visibility: 'hidden' }
          : { left: drawn.x * per, top: drawn.y * per, width: drawn.width * per, height: drawn.height * per }
      }
    />
  );
}
