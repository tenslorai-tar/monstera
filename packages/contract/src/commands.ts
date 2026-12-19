import type { DocId, DocVersion } from '@monstera/shared';
import {
  CERTIFICATION_LEVELS,
  DEFAULT_TEXT_LINE_HEIGHT,
  MAX_TEXT_LINE_HEIGHT,
  MAX_TEXT_PADDING,
  MIN_TEXT_LINE_HEIGHT,
  sameTextFrame,
  type TextFrame,
} from '@monstera/shared';

// THE LEVELS ARE SHARED'S, because a refusal's detail carries one (ADR-0291); re-exported where the payload uses them.
export { CERTIFICATION_LEVELS, type CertificationLevel } from '@monstera/shared';
import { z } from 'zod';

import { isFollowable, schemeOf } from './followedLinks.js';
import { MAX_PAGE_INDEX, MAX_PAGE_SET_ENTRIES, pageSetOfAtMost, pageSetSchema, pairedPageSetSchema } from './pageSet.js';
import {
  DOCUMENT_PASSWORD_MAX_CHARS,
  MAX_SIGNATURE_FIELD,
  OCR_ENGINES,
  docIdSchema,
  docVersionSchema,
  fileHandleSchema,
  ocrLanguagesSchema,
} from './schemas.js';

/**
 * Every mutation the renderer can ask for, declared **once** (ADR-0009 §6).
 *
 * A zod discriminated union with the TypeScript type inferred from it, so the
 * wire schema and the type cannot drift — there is no second declaration to
 * forget to update.
 *
 * Commands are **intent**, not payload. `deletePages([3, 5])` is the same size
 * whether the document is 2 pages or 20,000 (invariant L11); any design where
 * the bytes crossing scale with document size per operation is wrong.
 *
 * **Inverses are deliberately absent from this file.** They stay kernel-only:
 * they carry structural prior state the renderer must not see, and a
 * renderer-supplied inverse would let the UI dictate undo (§6).
 */

/**
 * Rotate pages by a quarter turn multiple.
 *
 * `quarterTurns` rather than degrees, and the reason is a measured engine
 * behaviour rather than taste: **MuPDF stores `/Rotate 45` verbatim**, so a
 * degrees-typed command lets an arbitrary angle reach the page tree, where the
 * PDF specification permits only multiples of 90. The kernel normalises before
 * writing; making the wire type incapable of carrying 45 means it never has to
 * reject one.
 *
 * The *inverse* is a different matter and is not constrained to quarter turns —
 * §3 requires prior state restored **verbatim**, so a page that arrived
 * carrying a raw `45` must come back carrying `45`, not a tidied `0`.
 */
export const rotatePagesSchema = z.object({
  kind: z.literal('rotatePages'),
  /** Zero-based pages, as single pages and runs (`pageSet.ts`). */
  pages: pageSetSchema,
  /** Clockwise quarter turns. 0 is not a command; it is a no-op with a log entry. */
  quarterTurns: z.union([z.literal(1), z.literal(2), z.literal(3)]),
}).strict();

/**
 * The command union.
 *
 * Adding a kind here is what makes the routing table below incomplete, which is
 * a compile error — see `commandSpecs.ts`. That is the mechanism: a new command
 * cannot be added without routing it and without declaring both of §3a's axes.
 */
/**
 * Show or hide one optional-content group.
 *
 * ## A COMMAND, not a view setting, and the distinction is where it is stored
 *
 * A layer's visibility lives in the document — `/OCProperties`' default
 * configuration — so turning one off and saving produces a file that opens with
 * it off, in every other reader. That makes it a mutation, and a mutation goes
 * through the bus with a capture and an inverse like every other one. A toggle
 * held in renderer state would render correctly and vanish on save, which is
 * the wired-tools rule's own example of a control that does not survive.
 *
 * ## The layer is named by INDEX, which is its position in `/OCGs`
 *
 * Naming a layer by its title instead would need a second opinion about which
 * layer a title means — two layers may share one — and would put this build in
 * the business of resolving that.
 *
 * **The index is NOT MuPDF's layer index**, and the difference is measured
 * rather than notional: a document listing *Visible* then *Hidden* in `/OCGs`
 * is reported by `countLayers`/`getLayerName` with Hidden at 0
 * (`layers.test.ts`, 2026-09-03). This said the opposite until the same day's
 * round-trip case showed that MuPDF's layer API writes session state a save
 * does not carry, so the whole command moved to the object tree — see
 * `layers.ts`, which is the one place either enumeration is read.
 */
export const setLayerVisibilitySchema = z.object({
  kind: z.literal('setLayerVisibility'),
  /** The layer's position in `/OCProperties/OCGs`. */
  layer: z.number().int().nonnegative(),
  /** What it becomes. The inverse carries what it was. */
  visible: z.boolean(),
}).strict();

/**
 * Move one page to another position.
 *
 * ## A MOVE, not a permutation, and invariant 11 is why
 *
 * The obvious shape for reorder is the one the spike's reference implementation
 * takes: `permutation: number[]`, a source index for every destination slot.
 * **That is a payload that scales with the document** — 20,000 numbers for a
 * 20,000-page file, on every drag — which is exactly the design §2 rules out:
 * *"any design where payload size scales with document size per operation is
 * wrong."*
 *
 * A move is two integers whatever the document. The kernel derives the full
 * permutation from them, on the side that holds the document anyway, so nothing
 * is lost but the crossing.
 *
 * It also removes a shape the permutation form cannot police: `rearrangePages`
 * semantics make an omitted index a **deletion**, so a permutation that is
 * short by one silently deletes a page. A move cannot express that. B5 —
 * the illegal state is unrepresentable rather than validated.
 *
 * ## `from` and `to` are both destination-frame indices
 *
 * `to` is where the page ends up in the finished document, not a slot in the
 * original. Those differ whenever `to > from`, and the difference is an
 * off-by-one that renders plausibly: moving page 0 to index 2 of a five-page
 * document gives `1 2 0 3 4`, not `1 2 3 0 4`. Stated here because the two
 * readings are equally natural and only one of them is what a reader dragging a
 * thumbnail onto a gap means.
 */
export const movePageSchema = z.object({
  kind: z.literal('movePage'),
  /** Zero-based index of the page to move. */
  from: z.number().int().nonnegative(),
  /** Zero-based index it occupies afterwards. */
  to: z.number().int().nonnegative(),
}).strict();

/**
 * Remove pages from the document.
 *
 * ## The indices are all in the ORIGINAL frame, and all removed at once
 *
 * `deletePages([1, 3])` removes the pages that are at 1 and 3 **now**, not the
 * page at 1 followed by whatever slid into 3. The two readings differ on every
 * multi-page delete and both render plausibly, so the frame is stated rather
 * than left to whoever writes the loop — this file's header already makes the
 * same statement about `movePage`'s two indices, for the same reason.
 *
 * Applying them one at a time in the kernel is the shape that has the bug: it
 * needs each later index shifted by how many earlier ones were removed, which
 * is arithmetic a reader has to re-derive at every call site. The kernel builds
 * one keep-set instead, so the order the indices arrive in cannot matter.
 *
 * ## Duplicates are accepted and a delete of everything is refused
 *
 * A repeated index is the same page named twice, which is a set operation with
 * an obvious answer, and refusing it would make a UI that gathers a selection
 * responsible for de-duplicating it. **A document with no pages is a different
 * matter**: it is not a PDF a reader can open, and the refusal cannot live in
 * this schema because it needs the page count. It is the kernel's, stated in
 * `pageOrder.ts` and thrown before anything is written.
 */
export const deletePagesSchema = z.object({
  kind: z.literal('deletePages'),
  /** Zero-based pages, as single pages and runs (`pageSet.ts`), in the document as it stands. */
  pages: pageSetSchema,
}).strict();

/**
 * Duplicate pages, placing each copy immediately after its source.
 *
 * ## A LIST, since the Organize grid (ADR-0104)
 *
 * This took one `page` until the grid gave a person a ticked set to act on. Four ticked pages duplicated one command
 * at a time would be four undo steps for one request, which is `deletePages`' reason for taking a list too — so the
 * copies are one command and one step. Sorted and deduplicated by the kernel before it places anything, since the
 * answer is a set of pages and a page named twice is not two copies anybody asked for.
 *
 * ## The destination is not a parameter, and that is a decision
 *
 * *Duplicate and put it somewhere* is two operations, and this build already
 * has the second: `movePage`. A `to` here would let one command express a
 * duplicate-and-move whose undo is a single step, which is a different feature
 * — and one whose inverse has to know which of the two halves to reverse.
 *
 * The copy lands **after** the source because that is where every application
 * this one replaces puts it, and because the alternative — after the last
 * page — makes the result invisible on a long document.
 */
export const duplicatePageSchema = z.object({
  kind: z.literal('duplicatePage'),
  /** Zero-based pages to copy, as single pages and runs (`pageSet.ts`), in the document as it stands. */
  pages: pageSetSchema,
}).strict();

/**
 * Exchange two pages.
 *
 * ## Not two moves, and not one move
 *
 * Two `movePage` commands put an intermediate document in the log and cost the
 * reader two presses of undo for one intent. One move is a *different*
 * operation: moving page 0 to index 3 of `0 1 2 3` gives `1 2 3 0`, where
 * swapping them gives `3 1 2 0`. They coincide only for adjacent pages, which
 * is exactly the case a reader tries first and the reason this needs its own
 * kind rather than a clever call site.
 *
 * ## `a` and `b` are interchangeable, and that is a property of the operation
 *
 * The permutation is symmetric, so the command carries no notion of source and
 * destination and neither does its inverse — a transposition is its own
 * inverse. `movePage`'s comment warns that its inverse is *not* the transposed
 * move; the difference is that nothing else shifts here.
 */
export const swapPagesSchema = z.object({
  kind: z.literal('swapPages'),
  /** Zero-based index of one page. */
  a: z.number().int().nonnegative(),
  /** Zero-based index of the other. */
  b: z.number().int().nonnegative(),
}).strict();

/**
 * The two page tools that change a page only where there is something to change (the owner's N3): `level` turns a tilted
 * page straight (`deskewPages`), and `crop-to-sheet` crops a photographed page to the sheet of paper in it
 * (`straightenScans`). Asked of a page BEFORE the write, so the person is told what happened to each page.
 */
export const PAGE_ADJUSTMENTS = ['level', 'crop-to-sheet'] as const;
export type PageAdjustment = (typeof PAGE_ADJUSTMENTS)[number];

/**
 * What a page tool would do to one page, by the kernel's own decision — the one its write takes: `changes`, or why not.
 * `already-level` is the levelling tool's; the rest are the crop's (`pageScan.ts`' outcomes).
 */
export const PAGE_ADJUSTMENT_OUTCOMES = ['changes', 'already-level', 'no-sheet', 'not-one-image', 'unreadable', 'too-large'] as const;
export type PageAdjustmentOutcome = (typeof PAGE_ADJUSTMENT_OUTCOMES)[number];

/**
 * The PDF/A levels a person may choose, each Ghostscript's `-dPDFA` part with conformance B (ADR-0075's 2026-10-13
 * correction). `2` first: it is the default.
 */
export const PDFA_LEVELS = [2, 1, 3] as const;
export type PdfaLevel = (typeof PDFA_LEVELS)[number];

/**
 * What a PDF/A copy cannot keep, named by kind (ADR-0075's 2026-10-13 correction): a comment's pop-up window, whose link
 * Ghostscript's pdfwrite cuts though the comment and its text are kept; a mark hidden from view, which PDF/A would make
 * visible; and the kinds PDF/A forbids outright. What the converter still removes after this, said only in its own
 * words, is COUNTED beside these and never quoted.
 */
export const PDFA_LEFT_OUT_KINDS = ['comment-popup', 'hidden-mark', 'sound', 'movie', '3d'] as const;
export type PdfaLeftOutKind = (typeof PDFA_LEFT_OUT_KINDS)[number];

/**
 * The most left-out entries a PDF/A preparation names, one per page and kind; what lies past them is COUNTED, never
 * dropped. 4096 was refused by the host route check (336,409 bytes at worst against a 262,144-byte frame, 2026-10-13),
 * and a notice listing more pages than this is past reading anyway.
 */
export const MAX_PDFA_LEFT_OUT = 1024;

/**
 * What *Convert text to curves* counts in the document before and in the copy after, so that anything the converter
 * drops is said by name and number (ADR-0282 Decision 4): Ghostscript announces none of its removals. `marks` are the
 * annotations a person made, links and form widgets apart; `link-targets` the links that still go somewhere. Fonts are
 * counted apart from these, because removing them is what the command is for.
 */
export const KEPT_KINDS = ['pages', 'marks', 'links', 'link-targets', 'bookmarks', 'attachments', 'layers', 'fields', 'tags', 'title'] as const;
export type KeptKind = (typeof KEPT_KINDS)[number];

/** One count per {@link KEPT_KINDS} entry: the compose host's wire and the renderer's channel take this one schema. */
export const keptCountsSchema = z
  .object({
    pages: z.number().int().nonnegative(),
    marks: z.number().int().nonnegative(),
    links: z.number().int().nonnegative(),
    'link-targets': z.number().int().nonnegative(),
    bookmarks: z.number().int().nonnegative(),
    attachments: z.number().int().nonnegative(),
    layers: z.number().int().nonnegative(),
    fields: z.number().int().nonnegative(),
    tags: z.number().int().nonnegative(),
    title: z.number().int().nonnegative(),
  } satisfies Record<KeptKind, z.ZodNumber>)
  .strict();

/** A count that fell between a document and its copy: the most there can be is one per kind. */
export const keptLossesSchema = z
  .array(z.object({ kind: z.enum(KEPT_KINDS), before: z.number().int().nonnegative(), after: z.number().int().nonnegative() }).strict())
  .max(KEPT_KINDS.length)
  .readonly();

/**
 * The most blank pages one insert adds. A bound so a typed count cannot ask the engine for a million pages; a hundred is
 * more than any document's run of blank pages, and more is a second insert.
 */
export const MAX_BLANK_PAGES = 100;

/**
 * Insert an empty page.
 *
 * ## No size on the wire, and that is a decision rather than a gap
 *
 * The new page takes the geometry of the page it follows — its `/MediaBox`,
 * `/CropBox` and `/Rotate` — which is what every application this one replaces
 * defaults to and the only default that cannot be wrong for a document of one
 * size. A width and a height here would be a **renderer-supplied geometry**,
 * and the renderer's coordinate spaces are branded precisely so a bare pair of
 * numbers cannot travel as a page box (invariant L3).
 *
 * Choosing a *different* size — A4 into a Letter document — is a separate
 * feature with a dialog, and it arrives as a second field on this command
 * rather than as a second command. Stated so the absence reads as a decision.
 *
 * `at` is where the new page ends up, so `at: 0` puts it first and
 * `at: pageCount` appends. That is the destination frame `movePage`'s own `to`
 * uses, and stating it here is what keeps the two from disagreeing.
 *
 * `count` pages go in at `at` as ONE command (the owner's O3), so five blank pages are one undo step rather than five.
 * Absent is one, which is what the command sent before it could carry a count.
 */
export const insertBlankPageSchema = z.object({
  kind: z.literal('insertBlankPage'),
  /** Zero-based index the first new page occupies afterwards. */
  at: z.number().int().nonnegative(),
  count: z.number().int().min(1).max(MAX_BLANK_PAGES).optional(),
}).strict();

/**
 * Crop pages by insetting their visible box.
 *
 * ## MARGINS, not a rectangle, and the difference is the multi-page case
 *
 * A crop rectangle is the obvious wire shape and it is the wrong one: pages in
 * one document need not be the same size, so a single box means *the same
 * absolute region* rather than *the same trim*, and cropping a mixed document
 * would clip some pages and leave white on others. Margins are the operation a
 * person means, and the kernel computes each page's own box from its own.
 *
 * It also keeps the payload off invariant L11: four numbers whatever the
 * document, where one box per page scales with it.
 *
 * ## The numbers are POINTS, in PDF user space
 *
 * Not a branded {@link PdfPoint}, because these are **lengths and not
 * positions** — an inset has no origin to be wrong about, which is what L3's
 * branding exists to prevent. A surface collecting millimetres converts before
 * it dispatches; the wire states one unit so nothing downstream has to ask.
 *
 * `left` and `right` are the box's own left and right, before rotation. A page
 * displayed at `/Rotate 90` shows the crop turned with it, which is what a
 * reader dragging a margin expects, and it is why the kernel writes the box
 * rather than the renderer computing one.
 */
export const cropPagesSchema = z.object({
  kind: z.literal('cropPages'),
  /**
   * Which pages, as a **scope** rather than always a list.
   *
   * `'all'` is not sugar. Cropping every page is the ordinary use, and a list
   * for it is one integer per page — a payload that scales with the document,
   * which invariant L11 rules out by name. The kernel resolves the scope where
   * it already holds the page count, so nothing is lost but the crossing.
   *
   * This is the first command to need it. `rotatePages` and `deletePages` carry
   * lists because their whole-document forms are not operations anybody asks
   * for; the day one is, it takes this shape rather than a second one.
   */
  pages: z.union([z.literal('all'), pageSetSchema]),
  /** How much to take off each edge, in points. Non-negative; zero is legal. */
  margins: z
    .object({
      top: z.number().nonnegative(),
      right: z.number().nonnegative(),
      bottom: z.number().nonnegative(),
      left: z.number().nonnegative(),
    })
    .strict(),
}).strict();

/**
 * How many font families one list may name, and how long a name may be: a Windows machine ships about 200 families and a
 * designer's can hold thousands; a family name is a few words (`fontFamiliesOf` in the kernel). Here, before the schemas
 * that take a family, so each is defined when they are.
 */
export const MAX_FONT_FAMILIES = 4096;
export const MAX_FONT_FAMILY_NAME = 128;

/**
 * The family a text mark is set in by NAME, as the one font picker lists it (K2,
 * [ADR-0228](../../../docs/DECISIONS/0228-the-formatting-set-is-whole-in-both-text-writers-and-a-tab-is-a-marked-gap.md)
 * Decision 3): Helvetica, Times or Courier, drawn in the base 14 unembedded, or any family the resolver knows, embedded as a
 * subset. Beside {@link annotationFontSchema}, which stays the base-14 class a reader that draws neither `/AP` nor `/RC` is
 * given; where both are sent the kernel takes the class from the family, so the two cannot disagree.
 *
 * A page stamp's family is this one (ADR-0235): its words are set by the text box's own typesetter.
 */
export const annotationFamilySchema = z.string().min(1).max(MAX_FONT_FAMILY_NAME);

/** What a page stamp is set in where nobody chose: Helvetica, the face every stamp was set in before ADR-0235. */
export const STAMP_FAMILY_DEFAULT = 'Helvetica';

/**
 * A colour an annotation is drawn in, as the three components `/C` holds.
 *
 * A tuple rather than a hex string, because that is what the format stores and
 * what MuPDF's `setColor` takes — a string here would be parsed at both ends,
 * which is two opinions about a notation neither of them owns. Components run
 * 0 to 1, as PDF's DeviceRGB does, not 0 to 255.
 *
 * A document value rather than chrome, so it is exempt from the design-token
 * rule by that rule's own words (`docs/ARCHITECTURE.md` §10.2 names *a
 * user-chosen annotation color* as genuinely dynamic). Declared ahead of the page
 * stamps, which take it for their colour too (ADR-0246 Decision 7).
 */
export const annotationColourSchema = z.tuple([
  z.number().min(0).max(1),
  z.number().min(0).max(1),
  z.number().min(0).max(1),
]);

/** An annotation's colour. See {@link annotationColourSchema}. */
export type AnnotationColour = z.infer<typeof annotationColourSchema>;

/**
 * Whether a stamp command REPLACES the stamps of its kind already on the pages (ADR-0246 Decision 3): Edit. Before it
 * draws, every removable stamp of its kind is taken off every page, in the same command, so one undo restores both.
 * Left out, a stamp is added beside any already there, as before.
 */
const replacesStampsSchema = z.literal(true).optional();

/**
 * Draw a text watermark across pages.
 *
 * **The first command routed to a byte-image writer**
 * ([ADR-0039](../../../docs/DECISIONS/0039-a-byte-image-writer-round-trips-the-live-session.md)),
 * and the first whose effect is *content* rather than a page transform — which
 * is the trigger ADR-0032 wrote against its own rejection of the byte refresh.
 *
 * ## Everything here is bounded, because a command is not a document
 *
 * `text` carries a maximum for invariant L11's reason and not for a parser's:
 * a renderer that could send an unbounded string could make one command's
 * payload scale with anything it liked. 200 characters is a watermark; a novel
 * is a different feature.
 *
 * `pages` is the scope union `cropPages` introduced, for the same reason it was
 * introduced — watermarking every page is the ordinary use, and a list for it
 * is one integer per page.
 *
 * ## What is deliberately absent
 *
 * **A position.** The watermark is centred on each page's own visible box, so
 * a mixed-size document watermarks correctly with no per-page geometry
 * crossing. An offset here would be a renderer-supplied position, which
 * invariant L3's branding exists to stop travelling as a bare pair of numbers.
 */
export const watermarkPagesSchema = z.object({
  kind: z.literal('watermarkPages'),
  /** Which pages. `'all'` is resolved by the kernel, which holds the count. */
  pages: z.union([z.literal('all'), pageSetSchema]),
  /** The text drawn. Bounded — see this schema's own note on L11. */
  text: z.string().min(1).max(200),
  /** Fill opacity, 0 (invisible) to 1 (opaque). */
  opacity: z.number().min(0).max(1),
  /**
   * Counter-clockwise rotation in degrees, about the text's own centre.
   *
   * A plain `number` bounded to one full turn rather than a branded angle:
   * this is a rotation *within* the page's own space and never a coordinate,
   * so there is no origin for L3's branding to protect.
   */
  rotationDegrees: z.number().min(-360).max(360),
  /** Type size in points. Bounded above so one command cannot ask for a page-sized glyph run. */
  fontSize: z.number().positive().max(1000),
  /** The family the text is set in, any the font picker lists (ADR-0235). */
  family: annotationFamilySchema,
  /** The colour it is drawn in; left out, the mid grey every watermark was before ADR-0246. */
  colour: annotationColourSchema.optional(),
  replace: replacesStampsSchema,
}).strict();

/**
 * How large a picture watermark may be asked to be, as a share of the largest it can be inside the page at its own
 * proportions ({@link watermarkPictureSchema}): four times that covers any page with any picture less than four times
 * as long as the page is, which is what a person asking for more than the whole page wants.
 */
export const MAX_WATERMARK_SCALE = 4;

/**
 * A picture watermark's look: what its window collects and what its record holds, with no picture in either.
 *
 * `opacity` and `rotationDegrees` are {@link watermarkPagesSchema}'s. `scale` is a SHARE OF THE PAGE (ADR-0300
 * Decision 3): 1 is the largest the picture can be, at its own proportions, inside the page as the reader sees it and
 * before it is turned, so one number suits a document of mixed page sizes and no position crosses.
 */
const pictureLookShape = {
  opacity: z.number().min(0).max(1),
  rotationDegrees: z.number().min(-360).max(360),
  scale: z.number().positive().max(MAX_WATERMARK_SCALE),
} as const;

/** The pages a watermark is drawn on, {@link watermarkPagesSchema}'s union. */
const watermarkScope = z.union([z.literal('all'), pageSetSchema]);

/**
 * Draw a picture as the watermark
 * ([ADR-0300](../../../docs/DECISIONS/0300-a-watermark-may-be-a-picture.md)).
 *
 * The bytes are `placeImage`'s in every respect (ADR-0044): main reads the file, the declaration says `asset: 'bytes'`,
 * and no media type is carried, since the decoder reads the bytes.
 */
export const watermarkPictureSchema = z
  .object({
    kind: z.literal('watermarkPicture'),
    pages: watermarkScope,
    bytes: z.custom<Uint8Array>((value) => value instanceof Uint8Array && value.byteLength > 0 && value.byteLength <= MAX_IMAGE_BYTES, {
      message: 'not a picture within MAX_IMAGE_BYTES',
    }),
    ...pictureLookShape,
    replace: replacesStampsSchema,
  })
  .strict();

/**
 * {@link watermarkPictureSchema} AS A RENDERER SENDS IT: the file by the handle main answered when it was picked, where
 * main's command has its bytes (ADR-0300 Decision 4). Derived, so a field the command gains is one a renderer sends, and
 * the bytes have no field here to travel in.
 */
export const watermarkPictureRequestSchema = watermarkPictureSchema.omit({ bytes: true }).extend({ picked: fileHandleSchema }).strict();

/**
 * Change a picture watermark's look and keep its picture (ADR-0300 Decision 5): three numbers, and the engine takes the
 * picture from the watermark this replaces. Always a replacement, so it has no `replace` to say so.
 */
export const restyleWatermarkPictureSchema = z
  .object({ kind: z.literal('restyleWatermarkPicture'), pages: watermarkScope, ...pictureLookShape })
  .strict();

/**
 * The three slots one edge of a page carries.
 *
 * Left, centre and right is what every application this one replaces offers,
 * and it is not a layout system: three fixed positions cannot overlap in a way
 * the user did not ask for, where free placement can. An **empty string means
 * the slot is unused** — not a missing key — so the shape is the same whether a
 * person fills one slot or three, and `exactOptionalPropertyTypes` has nothing
 * to say about it.
 */
const stampSlotsSchema = z
  .object({
    left: z.string().max(200),
    centre: z.string().max(200),
    right: z.string().max(200),
  })
  .strict();

/**
 * The two tokens, spelt once: the kernel resolves them (`resolveStampTokens`) and the dialog names them to the person.
 *
 * ONE SPELLING because there were two and they disagreed in effect: the dialog's hint carried `{n}` and `{N}` inside
 * its message, where the message format reads a brace as a value to fill, so the hint drew *"Type  for the page number
 * and  for the page count"* with both tokens missing (the gallery's reading, 2026-10-03).
 */
export const STAMP_TOKENS = { page: '{n}', count: '{N}' } as const;

/**
 * Draw headers and footers on pages.
 *
 * ## The page number is a TOKEN, and there are exactly two
 *
 * `{n}` is this page's number and `{N}` is the document's total, both 1-based
 * because they are read by a person rather than indexed by code — which is the
 * one place in this contract where a 1-based number is right, and it is stated
 * here so nothing downstream has to guess which frame a header is in.
 *
 * Two tokens and no expression language. A template that can compute is a
 * second place document content is decided, and every version of it grows
 * conditionals; a person who wants *Page 3 of 12* writes `Page {n} of {N}`, and
 * a person who wants something a template cannot say is asking for a feature
 * rather than a longer syntax. An unrecognised `{…}` is left **verbatim**,
 * because silently deleting text a person typed is the worse failure.
 *
 * ## Why headers and footers are ONE command
 *
 * They are one operation to a person — the dialog offers both and applying one
 * without the other is a slot left empty. Two commands would put two entries in
 * the log for one intent and cost two undos, which is `swapPages`' argument
 * against being two `movePage`s.
 */
export const headerFooterPagesSchema = z.object({
  kind: z.literal('headerFooterPages'),
  /** Which pages. `'all'` is resolved by the kernel, which holds the count. */
  pages: z.union([z.literal('all'), pageSetSchema]),
  /** The top edge's three slots. All empty means no header. */
  header: stampSlotsSchema,
  /** The bottom edge's three slots. All empty means no footer. */
  footer: stampSlotsSchema,
  /** Type size in points. */
  fontSize: z.number().positive().max(1000),
  /** The family the text is set in, any the font picker lists (ADR-0235). */
  family: annotationFamilySchema,
  /**
   * How far in from the page's edge the text sits, in points.
   *
   * One number rather than four: a header inset differently from its footer is
   * a layout nobody asks for, and the horizontal inset is the same measurement
   * turned ninety degrees. Bounded so a margin cannot push the text off a page.
   */
  marginPoints: z.number().nonnegative().max(500),
  /** The colour it is drawn in; left out, black, as before ADR-0246. */
  colour: annotationColourSchema.optional(),
  replace: replacesStampsSchema,
}).strict();

/**
 * Bates numbering — a continuous sequence stamped across the pages named.
 *
 * ## Why this is not a header with a `{n}` in it
 *
 * `headerFooterPages` resolves `{n}` to the **page's own number**. A Bates
 * number is the **position in the stamped sequence**, and the two are the same
 * number only when the scope is every page from the first. Stamp pages 5, 6 and
 * 9 starting at 1 and Bates gives 1, 2, 3 where a header gives 6, 7, 10 — which
 * is the whole point of the feature: legal exhibits are numbered consecutively
 * across a set regardless of where each page sat in its own file.
 *
 * `start` exists for the same reason. Numbering resumes where the previous
 * document stopped, so a person stamps the second file starting at 431 — a
 * header cannot express that at all.
 *
 * ## `digits` is zero-padding, and it is what makes a set sort
 *
 * `ABC-0001` and `ABC-0002` sort as text in the order they were stamped;
 * `ABC-1` and `ABC-10` do not. Padding is therefore part of the identifier
 * rather than a presentation choice, which is why it crosses rather than being
 * decided by whatever renders it. A number wider than `digits` is **not
 * truncated** — an identifier silently losing its leading digit is a different
 * exhibit — so the field is a minimum width and the kernel says so.
 */
export const batesNumberPagesSchema = z.object({
  kind: z.literal('batesNumberPages'),
  /** Which pages. Resolved by the kernel, and the sequence follows this order. */
  pages: z.union([z.literal('all'), pageSetSchema]),
  /** Text before the number. Empty is ordinary. */
  prefix: z.string().max(100),
  /** Text after the number. Empty is ordinary. */
  suffix: z.string().max(100),
  /** The number the first stamped page carries. */
  start: z.number().int().nonnegative().max(999_999_999),
  /** Minimum digits, zero-padded. A wider number keeps every digit. */
  digits: z.number().int().min(1).max(12),
  /** Which corner or edge the stamp sits in. */
  edge: z.enum(['header', 'footer']),
  slot: z.enum(['left', 'centre', 'right']),
  /** Type size in points. */
  fontSize: z.number().positive().max(1000),
  /** The family the text is set in, any the font picker lists (ADR-0235). */
  family: annotationFamilySchema,
  /** How far in from the page's edge, in points. */
  marginPoints: z.number().nonnegative().max(500),
  replace: replacesStampsSchema,
}).strict();

/** The three kinds of page stamp a person edits and removes as one (ADR-0246). */
export const pageMarkKindSchema = z.enum(['watermark', 'headerFooter', 'bates']);

/** See {@link pageMarkKindSchema}. */
export type PageMarkKind = z.infer<typeof pageMarkKindSchema>;

/**
 * The longest settings record a read carries. A watermark's is under 400 characters and a header and footer's six slots
 * at their bound under 1,500; a record longer than this was not written by these commands, and the reader answers none.
 */
export const MAX_STAMP_SETTINGS = 4_096;

/** One kind's stamps across a document, as `document.pageMarks` answers them (ADR-0246 Decision 2). */
const marksOfKindSchema = z
  .object({
    /** The pages carrying a stamp of this kind that can be edited or removed, or `null` for none. */
    pages: pageSetSchema.nullable(),
    /** The settings Monstera recorded on them, as JSON, or `null` where it wrote none. */
    settings: z.string().max(MAX_STAMP_SETTINGS).nullable(),
    /** How many of those pages carry another tool's stamp of this kind. */
    others: z.number().int().nonnegative(),
    /** How many pages carry another tool's stamp of this kind inside their own content, which is left. */
    inline: z.number().int().nonnegative(),
  })
  .strict();

/**
 * Where each kind of stamp is (ADR-0246 Decision 2): ONE SHAPE for the engine host's answer and the renderer's, so the two
 * boundaries cannot disagree about it.
 */
export const pageMarksSchema = z
  .object({
    watermark: marksOfKindSchema,
    headerFooter: marksOfKindSchema,
    bates: marksOfKindSchema,
    /** Pages carrying a stamp an older Monstera wrote without a record, whose kind cannot be told (Decision 6). */
    older: z.number().int().nonnegative(),
  })
  .strict();

/** See {@link pageMarksSchema}. */
export type PageMarksRead = z.infer<typeof pageMarksSchema>;

/**
 * Remove every stamp of one kind from every page (ADR-0246 Decision 4).
 *
 * Self-contained, as the stamps are: it names a kind and no page, no object and no version, because what it removes is
 * found by the record and the artifact convention each stamp carries, wherever the stamp is. Only a whole appended
 * stream is removed (Decision 5); a stamp an older Monstera wrote without a record is left (Decision 6).
 */
export const removePageMarksSchema = z.object({
  kind: z.literal('removePageMarks'),
  marks: pageMarkKindSchema,
}).strict();

/**
 * Set a page's presentation transition (`/Trans`).
 *
 * ## Routed to MuPDF, and that is a CLASSIFICATION rather than a preference
 *
 * `/Trans` is an entry in the **page dictionary**, so this is a page attribute
 * written in place — `cropPages`' shape exactly, and `rotatePages`' before it.
 * It is not content composition and does not go to `@cantoo/pdf-lib`: nothing
 * is drawn, no content stream is touched, and §3's matrix routes page-tree and
 * page-attribute work to MuPDF. Grouping it with the watermark because both are
 * *presentation* would be grouping by what a feature is called rather than by
 * what it writes.
 *
 * That classification is what makes it **invertible**, which the drawing
 * commands are not: a page's prior `/Trans` is one small dictionary, and
 * absence is a value — a page that declared no transition must come back
 * declaring none, exactly as `cropPages` restores an absent `/CropBox`.
 *
 * ## The style list is PDF 32000-1's, minus the ones needing a second axis
 *
 * Table 161 defines thirteen styles, and six of them are only meaningful
 * alongside `/Dm`, `/M` or `/Di` — a wipe with no direction, a split with no
 * dimension. Shipping those without their axes would offer a control that
 * cannot express what the user picked, so the set here is the styles that are
 * complete on their own. The remainder arrive with the axes they need, as a
 * widened enum and three optional fields, rather than as a second command.
 *
 * `replace` is `/S /R`, the PDF's own name for *no transition*, and it is how a
 * user turns one off without a second command. It is spelt out rather than
 * expressed as absence, because *set every page to no transition* and *leave
 * every page as it was* are different intents and a scope with no style could
 * not tell them apart.
 */
export const setPageTransitionSchema = z.object({
  kind: z.literal('setPageTransition'),
  /** Which pages. `'all'` is resolved by the kernel, which holds the count. */
  pages: z.union([z.literal('all'), pageSetSchema]),
  /** The transition style, as PDF 32000-1 Table 161 names it. */
  style: z.enum(['replace', 'dissolve', 'fade', 'box', 'blinds']),
  /**
   * How long it runs, in seconds.
   *
   * Bounded above so one command cannot set a transition a reader has to sit
   * through, and below by zero because `/D 0` is a legal instantaneous change.
   */
  durationSeconds: z.number().min(0).max(60),
}).strict();

/**
 * Fill pages with a background colour, **behind** their existing content.
 *
 * ## *Behind* is the whole feature, and it is not what a drawing API gives you
 *
 * pdf-lib's `drawRectangle` appends to a page's content stream, and PDF paints
 * in stream order — so the obvious implementation covers the document. A
 * background has to be **prepended**, which is a different operation on the
 * page's `/Contents` rather than a different call. Stated here because a
 * command called *background* that quietly paints over the text is the kind of
 * defect that looks like a rendering bug for a week.
 *
 * ## A COLOUR and not an image
 *
 * An image background needs a file, which needs a picker, which is a dependency
 * this build adds separately. Colour is the whole of what this command does,
 * and the absence is a decision rather than a gap.
 *
 * The channel carries three components rather than a hex string: a hex string
 * is a **presentation** of a colour and would have to be parsed on the far side,
 * which is a second opinion about what `#0a0` means. Zero to one each, which is
 * what PDF's own `rg` operator takes.
 */
export const setPageBackgroundSchema = z.object({
  kind: z.literal('setPageBackground'),
  /** Which pages. `'all'` is resolved by the kernel, which holds the count. */
  pages: z.union([z.literal('all'), pageSetSchema]),
  /** The fill, in PDF's own DeviceRGB range. */
  red: z.number().min(0).max(1),
  green: z.number().min(0).max(1),
  blue: z.number().min(0).max(1),
}).strict();

/**
 * Resize pages to a target box, scaling their content to fit.
 *
 * ## Scaling the CONTENT is what makes this a resize rather than a crop
 *
 * Changing `/MediaBox` alone leaves the content at its old size in a bigger or
 * smaller frame — which is cropping or matting, and this build already has
 * `cropPages` for the first. A resize prepends a scale transform to the page's
 * content and moves the boxes together, so the page looks the same and measures
 * differently. Stated on the wire because the two are easy to confuse and only
 * one of them is what a person means by *resize*.
 *
 * ## IT MOVES THE CROPBOX, WHICH EVERY COORDINATE CONVERSION READS
 *
 * `PageTransform` converts between the branded spaces by reading a page's
 * `/CropBox` origin and size (invariant L3). This command changes both, so a
 * transform built before it is stale afterwards — the same staleness
 * `DocVersion` already governs for the renderer, arriving on geometry rather
 * than on bytes. The view model is what carries the new size to the renderer.
 *
 * ## The target is a SIZE, and the fit is uniform
 *
 * Width and height in points, and the scale is `min(w/W, h/H)` applied to both
 * axes — a non-uniform fit distorts the page, which no application offers
 * because no user wants it. The remainder is centred, so a Letter page fitted
 * to A4 sits in the middle of it rather than in a corner.
 */
export const resizePagesSchema = z.object({
  kind: z.literal('resizePages'),
  /** Which pages. `'all'` is resolved by the kernel, which holds the count. */
  pages: z.union([z.literal('all'), pageSetSchema]),
  /**
   * The target box in points.
   *
   * Bounded by PDF 32000-1's own limit: a page edge may not exceed 14,400 user
   * space units (200 inches), so the bound is the format's rather than one
   * chosen here. The lower bound is exclusive because a zero-width page is not
   * a page.
   */
  widthPoints: z.number().gt(0).max(14_400),
  heightPoints: z.number().gt(0).max(14_400),
}).strict();

/**
 * Straighten crooked pages — turn a scan that went through the feeder at an
 * angle back to level.
 *
 * ## IT CARRIES NO ANGLE, and that is the whole shape of this row
 *
 * The intent is *straighten these pages*, not *turn them by 1.7°*. The kernel
 * measures each page's own tilt at apply time, from the page's ink, and rotates
 * by what it found — which is why the payload is a page list and nothing else.
 *
 * Two reasons it is not a number on the wire, and the second is the one that
 * decided it:
 *
 * 1. a command taking an angle is **rotate by an arbitrary amount**, a
 *    different feature wearing this one's name. Nobody reads a skew off a
 *    screen in tenths of a degree.
 * 2. the measurement is taken in a **raster**, which is y-down, and a content
 *    stream is PDF user space, which is y-up. An angle crossing this boundary
 *    would put the conversion between the two frames at a call site — and the
 *    two sign flips cancel, so a wrong one produces a plausible number rather
 *    than an obvious one. Keeping the measurement and the transform in one
 *    module makes it a named function with a round trip over it.
 *
 * ## A page that reads level is not written to
 *
 * There is no threshold: the detector's sweep has its maximum at 0.0° for a page
 * with no line structure to align — a photograph, a blank sheet, a page already
 * straight — so such a page takes no transform without anybody choosing an angle
 * at which a page counts as crooked.
 *
 * ## It does not change the page's SIZE
 *
 * Unlike `resizePages`, which this shares its content-wrap with, no box is
 * written. Turning the content about the centre of the region the page displays
 * pushes its corners past the sheet and leaves four triangles of paper showing,
 * which is what deskewing looks like in every application that offers it.
 * Growing the sheet to contain the rotated content would change the page's size
 * to correct its angle — two operations, where the user asked for one.
 */
export const deskewPagesSchema = z.object({
  kind: z.literal('deskewPages'),
  /** Which pages. `'all'` is resolved by the kernel, which holds the count. */
  pages: z.union([z.literal('all'), pageSetSchema]),
}).strict();

/**
 * Level the scanned images on the named pages.
 *
 * ## A PAGE LIST, and `'all'` is deliberately not offered
 *
 * Every other page-scoped command here takes `'all' | number[]` because *do this to
 * the whole document* is the ordinary use. Enhancing is not: the operation is only
 * meaningful on a page whose content **is** a raster, and `pageKindOf` is what says
 * which those are. So the surface reads the kinds and names the pages, which keeps
 * *what is this page made of* in the one place that answers it (B3a) rather than
 * giving the kernel a second opinion about it.
 *
 * The list is a page selection the user's own action produced, which is the shape
 * `cropPages` and `deletePages` already carry — bounded by the document and not by
 * anything a document contributes.
 *
 * ## It carries no parameters, because there is nothing to choose
 *
 * The levels come from each image's own histogram through Otsu's two class means,
 * so there is no strength, no threshold and no radius. A slider here would be a
 * tunable in a substrate whose character is that it has none — the scanned-page
 * row's own argument, one operation along.
 */
export const enhancePagesSchema = z.object({
  kind: z.literal('enhancePages'),
  /** Which pages, as single pages and runs (`pageSet.ts`). Zero-based, at least one. */
  pages: pageSetSchema,
}).strict();

/**
 * Find the sheet of paper in each named page's photograph and straighten it into the page.
 *
 * D9's *Document scan (edge detection)*. A picture of a document taken with a camera is a
 * sheet at an angle on a background; this finds the sheet's four corners in the page's own
 * image, corrects the perspective so the sheet is a rectangle, and makes the page the
 * sheet's shape.
 *
 * ## A PAGE LIST, and no corners, for `enhancePages`' reasons
 *
 * The surface names the image-only pages, and the corners are found inside the engine from
 * the page's own pixels. A payload carrying corners would be a second opinion about where
 * the sheet is, taken from a raster the renderer drew rather than the image itself.
 */
export const straightenScansSchema = z.object({
  kind: z.literal('straightenScans'),
  /** Which pages, as single pages and runs (`pageSet.ts`). Zero-based, at least one. */
  pages: pageSetSchema,
}).strict();

/**
 * The largest image this build will make a page from.
 *
 * Sixty-four megabytes, which is far past any scan or photograph and far short
 * of a number that could matter beside `ADR-0021`'s document ceiling. The bound
 * exists because the bytes are read from a file a person chose, and a file
 * picker is a place a user can hand this application a 4 GB video by mistake —
 * refusing it by size is a decided outcome where reading it is a main process
 * that stops responding.
 */
export const MAX_IMAGE_BYTES = 64 * 1024 * 1024;

/**
 * The largest picture this build makes a PAGE from (Images → PDF, Insert images): 256 MiB, the owner's decision of
 * 2026-10-18 (DDDDDDDD-10). Its own bound, because {@link MAX_IMAGE_BYTES} also bounds a placed picture and a signature,
 * whose bytes cross to the window, where this one's go to the compose host as a file.
 *
 * COMPUTED, NOT MEASURED, 2026-10-18 from the page sizes: an A4 page scanned at 600 dpi is 4,960 x 7,016 pixels,
 * 104,394,240 bytes of RGB before compression; an A3 one is 7,016 x 9,921 pixels, 208,817,208 bytes. A photographic PNG
 * of it typically compresses to about half, so 64 MiB refused an A3 600 dpi PNG and sat at an A4 one; this holds the A3
 * one whole. `main` reads the picked file whole once, so the cost is a transient copy of up to this size against
 * `main`'s 1.5 GB budget (ARCHITECTURE §9.17), 17% of it, and a 4 GB video picked by mistake is still refused by size
 * before a byte is read. Its pixels are bounded apart, in the host, by {@link MAX_IMPORT_IMAGE_PIXELS}.
 */
export const MAX_PAGE_IMAGE_BYTES = 256 * 1024 * 1024;

/**
 * The image encodings a picture is embedded from by `@cantoo/pdf-lib`: which decoder to use.
 *
 * A declared value rather than sniffed, because pdf-lib offers `embedJpg` and `embedPng` as two different calls and
 * the choice is the caller's. Whoever reads the file reads it from the name the person picked — and the decoder
 * refusing is what validates it, not this value, for `documentPicker.ts`' reason about filters being a hint. The
 * compose host's image import and a placed signature's picture take it.
 */
export const embeddableImageTypeSchema = z.enum(['image/jpeg', 'image/png']);

/** One of {@link embeddableImageTypeSchema}'s encodings. */
export type EmbeddableImageType = z.infer<typeof embeddableImageTypeSchema>;

/**
 * Build a table of contents page from the document's own outline.
 *
 * ## The COMMAND carries an index and nothing else
 *
 * Not the entries. `@monstera/kernel`'s `readDestinations` is what answers
 * *what are this document's bookmarks*, and ADR-0040's 2026-09-05 extension
 * has the bus hand its answer to the `apply` at apply time — so the outline
 * never crosses this boundary in either direction for this command.
 *
 * The rejected alternative was to put the entries in the payload, which is
 * tempting because the renderer already holds them: `DestinationsPanel` renders
 * `document.destinations`, which is the same reader. It is rejected on
 * **staleness** — that copy was read at an earlier `DocVersion`, and a table of
 * contents is almost entirely page numbers, so a page deleted in between gives
 * a TOC that is wrong and looks right. Secondarily it is the shape L11 names:
 * an outline scales with the document.
 *
 * ## The generated pages SHIFT the pages they point at, and the numbers account
 * for it
 *
 * A TOC inserted at the front pushes every page down by however many pages it
 * takes. So the entries' own indices — read against the document as it stands —
 * are not the numbers to print, and a TOC that printed them would be off by
 * exactly its own length for every entry after it. That arithmetic is the
 * kernel's, because only the kernel knows how many pages the layout took.
 *
 * ## No heading, and that is a decision with a trigger rather than an omission
 *
 * A heading would be synthesised text in a human language written into the
 * user's document, and this build has no answer yet for which language document
 * content takes — the interface locale, the document's own `/Lang`, or a choice
 * the user makes. Writing `Contents` would answer that by accident, in English,
 * for everyone. The entries themselves are the author's own words and carry no
 * such question. The heading arrives with this command's first dialog, which is
 * where a component can resolve a message and the user can overrule it.
 */
/**
 * The most rows one reviewed contents page carries ([ADR-0197](../../../docs/DECISIONS/0197-a-contents-page-is-written-from-the-list-the-person-reviewed.md)),
 * and the longest a row's title is: what a writer's channel frame holds at the worst (`hostRoutes.test.ts` reads it from
 * this schema, not from a figure written here). A contents page prints a title on one line, which fits about eighty
 * characters of a page's width, so the bound loses nothing a page could show. **An outline past either bound is NOT
 * refused**: the review says it cannot be edited here and Insert writes the document's own outline as it stands, which is
 * the command without `entries`.
 */
export const MAX_TOC_ENTRIES = 300;
export const MAX_TOC_TITLE_CHARACTERS = 100;

/** The deepest a row nests: a depth no outline reaches. */
const TOC_DEPTH_MAX = 16;
const TOC_TITLE_MAX = MAX_TOC_TITLE_CHARACTERS;

/** One row of a reviewed contents page: `outlineEntrySchema`'s shape, with the depth bounded. */
export const tocEntrySchema = z
  .object({
    title: z.string().max(TOC_TITLE_MAX),
    /** Zero-based in the document as it stands, or `null` for a row that points nowhere (kept, as an outline's is). */
    page: z.number().int().nonnegative().nullable(),
    depth: z.number().int().nonnegative().max(TOC_DEPTH_MAX),
  })
  .strict();

export const generateTocSchema = z.object({
  kind: z.literal('generateToc'),
  /**
   * The rows the person reviewed, in the order given (ADR-0197). Absent, the table is the document's own outline,
   * read in the lane at apply time; present, these are its rows and the outline read is not consulted for them.
   */
  entries: z.array(tocEntrySchema).min(1).max(MAX_TOC_ENTRIES).optional(),
  /**
   * Zero-based index the first generated page occupies afterwards.
   *
   * `insertBlankPage`'s spelling and its bound: `at` is in the destination
   * frame, so `at: pageCount` appends and the kernel clamps to the count.
   */
  at: z.number().int().nonnegative(),
}).strict();

/**
 * The pages of a SECOND document a command copies: `'all'`, or a page set in the source's own frame, in the order
 * they are to land.
 *
 * **Required, with `'all'` spelt out**, so a payload says which pages it takes rather than leaving *every page* to an
 * absent field. The renderer reads the source's page count through `document.viewModel` to bound the choice it
 * offers; the kernel refuses an index the source does not have when it applies, since the source is a document the
 * renderer's read may have outlived. **A paired set**, since a replace carries it beside its own pages.
 */
export const sourcePagesSchema = z.union([z.literal('all'), pairedPageSetSchema]);

/**
 * The most documents one merge takes (ADR-0152 Decision 3): a bound so the message has a size, chosen and not
 * measured. It is not a figure for how many files people merge, and each one costs the message one id.
 */
export const MAX_MERGE_DOCUMENTS = 32;

/**
 * The most entries the page set of ONE part of a merge holds (ADR-0195): a page set's own bound shared out among the
 * parts, so thirty-two parts at their worst are one set's worst and fit the host frame by the same margin as one set
 * does. The bound is in the shape because `maxEncodedBytes` reads the shape; a refine on the sum would be invisible to it.
 */
export const MAX_MERGE_PART_ENTRIES = MAX_PAGE_SET_ENTRIES / MAX_MERGE_DOCUMENTS;

/**
 * Append another OPEN document's pages into this one.
 *
 * ## The source is a `DocId`, and it is a document the user has open
 *
 * [ADR-0040](../../../docs/DECISIONS/0040-a-command-names-a-second-document-by-docid.md)
 * Decisions 1 and 2. Not a path (invariant L2 makes that a compile error, and
 * it would be a second document-opening path beside `DocumentService.open`),
 * not bytes (invariant L11 by inspection — a payload that scales with a
 * document, and a 200 MB IPC message for a 200 MB merge).
 *
 * The renderer already holds the id it names: a `DocId` is what `document.open`
 * answers, what its tabs are keyed by, and what every other channel takes. So a
 * merge is *these two tabs*, in the vocabulary the renderer already has.
 *
 * ## The visible cost, stated here rather than discovered
 *
 * Decision 2 takes it deliberately: there is no hidden transient open, so
 * merging a file that is not open means opening it as a tab first. What that
 * buys is **one way to open a document** — the place identity is read, the
 * dedup rule runs, the `FileHandle` is minted, the byte ceiling is checked and
 * the engine session is granted its directory. A second path would answer all
 * of that again, and B3a's record is that the second answer agrees with the
 * first until it does not.
 */
export const mergeDocumentSchema = z
  .object({
    kind: z.literal('mergeDocument'),
    /**
     * The open documents whose pages are copied in, in the order they land, each never modified
     * ([ADR-0152](../../../docs/DECISIONS/0152-a-merge-takes-several-documents-in-one-command.md)): one intent and
     * one log entry however many files the person chose, so a failure on any of them changes nothing.
     */
    //
    // TWO SHAPES, and the bound is why: ONE document with the pages chosen of it (*Insert from PDF*), whose set may
    // hold the paired bound, or one to `MAX_MERGE_DOCUMENTS` documents (*Merge*), each taken whole or with its own pages
    // chosen (ADR-0195). A list of parts each free to carry a full set has a worst of 32 sets, past the hosts' frame,
    // and a refine holding their total to one set's is invisible to `maxEncodedBytes`, which reads the shape — so each
    // part's set is held to `MAX_MERGE_PART_ENTRIES`, which makes the thirty-two parts' worst one set's worst.
    documents: z.union([
      z.tuple([
        z
          .object({
            /** An open document. */
            source: docIdSchema,
            /** Which of its pages are copied, in this order. See {@link sourcePagesSchema}. */
            sourcePages: sourcePagesSchema,
          })
          .strict(),
      ]),
      z
        .array(
          z
            .object({
              /** An open document. The same one may appear more than once. */
              source: docIdSchema,
              /**
               * Every page, in its own order, or the pages chosen of this document in the order they land
               * (ADR-0195), held to {@link MAX_MERGE_PART_ENTRIES} so the whole message stays inside the frame.
               */
              sourcePages: z.union([z.literal('all'), pageSetOfAtMost(MAX_MERGE_PART_ENTRIES)]),
            })
            .strict(),
        )
        .min(1)
        .max(MAX_MERGE_DOCUMENTS),
    ]),
    /**
     * Zero-based index the first document's first page occupies afterwards; each next document follows the last.
     *
     * `insertBlankPage`'s spelling and its bound: `at` is in the destination
     * frame, so `at: pageCount` appends and the kernel clamps to the count.
     */
    at: z.number().int().nonnegative(),
  })
  .strict();

/**
 * Replace one page with another open document's pages.
 *
 * ## Why this is a COMMAND and not two commands
 *
 * It is a delete and an insert at one index, and composing it from
 * `deletePages` plus `mergeDocument` would produce **two log entries** — so one
 * user action would take two undos, and a document could rest in the state
 * between them, which is a page missing and nothing put back. One intent is one
 * entry (ADR-0009 §4).
 *
 * ## Its inverse is the target's checkpoint, like every other cross-document
 * command
 *
 * Not a new shape. The prior state is the replaced page and everything it
 * reaches, plus the absence of what arrived — `deletePages`' argument and
 * `mergeDocument`'s in one command. `CommandPrior` types it `never` and the bus
 * checkpoints the target.
 *
 * ## Target pages and source pages, and how they pair
 *
 * `pages` are the target's pages being replaced (the selection, else the page on show — `targetPages`), and
 * `sourcePages` the source's pages that take their place. The kernel sorts and deduplicates `pages`, then:
 *
 * - **the same number of each**: each replaced page is swapped for the source page in the same position of the list,
 *   in place, so pages 2 and 5 replaced by two source pages stay pages 2 and 5 and the count does not change;
 * - **different numbers**: the replaced pages must be ONE RUN, and the run is swapped for the source pages as a block.
 *   Replacing pages that are not next to each other with a different number of pages has no position everybody would
 *   agree on, so it is refused rather than guessed.
 */
export const replacePageSchema = z.object({
  kind: z.literal('replacePage'),
  /** The open document whose pages take the replaced pages' place. */
  source: docIdSchema,
  /** The TARGET's pages being replaced, zero-based, as a paired page set beside `sourcePages`. Each must exist. */
  pages: pairedPageSetSchema,
  /** The source's pages that take their place. See {@link sourcePagesSchema}. */
  sourcePages: sourcePagesSchema,
  /**
   * The version `pages` were read at. A page index is a position in the page tree at a
   * version, and a page inserted or moved since would make it name another page — the
   * one a replace then destroys. The bus refuses a stale one inside the lane
   * (ADR-0062's 2026-09-14 correction).
   */
  version: docVersionSchema,
}).strict();

/**
 * How long an optional-content group's name may be — on the way IN and on the way OUT.
 *
 * Two readers, one number. `document.layers` bounds the names it reports with it, and
 * `importPageAsLayer` bounds the name it writes with it. A command allowed a longer name
 * than the read side accepts would write a document whose next layers read is refused,
 * and the person who just imported a layer would find the Layers panel unavailable.
 *
 * It moved here from `channels.ts` on 2026-09-14 because `channels.ts` imports this file
 * and the command schema now needs it too; `LAYERS_PART` stays there, having one reader.
 * A tab's name is bounded at 255 by `MAX_DOCUMENT_NAME_LENGTH`, so the source tab's name
 * the renderer sends always fits.
 *
 * Declared above the schema that reads it: a `const` is in its temporal dead zone until
 * its declaration evaluates, and a schema referencing it from higher up would throw at
 * import (`MAX_FIND_TEXT`'s note).
 */
export const MAX_LAYER_NAME_LENGTH = 256;

/**
 * Place another OPEN document's first page onto a page of this one, as a layer.
 *
 * [ADR-0064](../../../docs/DECISIONS/0064-a-page-imported-as-a-layer-is-mupdfs-because-the-layer-is.md):
 * the source's page becomes a Form XObject governed by a new optional-content group,
 * visible by default, which the Layers panel lists and `setLayerVisibility` hides.
 *
 * ## The source is a `DocId` of an open document
 *
 * `mergeDocumentSchema`'s reason, ADR-0040 Decisions 1 and 2.
 *
 * ## The source page is chosen
 *
 * `sourcePage`, zero-based in the source. The renderer bounds it by the source's page
 * count read through `document.viewModel` ({@link sourcePagesSchema}'s reason), and the
 * kernel refuses a page the source no longer has.
 *
 * ## The NAME is the renderer's to send
 *
 * It is what the Layers panel shows as the row, and the renderer is the side holding the
 * source tab's name. The kernel holds a session and a `DocId`, so a label invented there
 * would be one nobody chose.
 */
export const importPageAsLayerSchema = z.object({
  kind: z.literal('importPageAsLayer'),
  /** The open document whose page is placed. Never modified. */
  source: docIdSchema,
  /** Zero-based index of the SOURCE page placed. It must exist in the source. */
  sourcePage: z.number().int().min(0).max(MAX_PAGE_INDEX),
  /** The layer's name, as the Layers panel will show it. */
  name: z.string().min(1).max(MAX_LAYER_NAME_LENGTH),
  /** Zero-based index of the TARGET page the layer is placed on. It must exist. */
  at: z.number().int().nonnegative(),
  /**
   * The version `at` was read at — `replacePageSchema`'s reason: a page inserted or moved
   * since would put the layer on another page. The bus refuses a stale one.
   */
  version: docVersionSchema,
}).strict();

/**
 * The largest coordinate an annotation may name, in PDF units.
 *
 * The format's own limit, not one invented here: PDF 32000-1 Annex C.2 puts the
 * maximum page dimension at **14,400 units** — 200 inches — so a coordinate past
 * this cannot lie on any conforming page. It bounds the payload for invariant
 * L11's reason rather than a parser's: a renderer that could send an
 * unbounded number could make one command's payload say anything.
 *
 * Symmetric about zero because a `/MediaBox` may have a negative origin, so a
 * legal page can put content at a negative coordinate.
 */
export const MAX_PAGE_COORDINATE = 14400;

/**
 * The widest border an annotation may carry, in points.
 *
 * Two inches. Not a format limit — the format states none — so it is a
 * statement about what the value means: a border wider than this is not a
 * border, and the number is here rather than at a call site so a reader can
 * disagree with it in one place.
 */
export const MAX_ANNOTATION_BORDER = 144;

/**
 * How many characters a text annotation may carry.
 *
 * `MAX_ANNOTATION_CONTENTS`' argument in the other direction — that one bounds
 * what a hostile document may send **out** to a panel, and this bounds what a
 * renderer may send **in**. The two are separate numbers on purpose: a note
 * this build writes and a note it merely lists are different trusts, and one
 * constant serving both would make a change to either a change to the other.
 *
 * Generous enough that no note a person types meets it, so a refusal here is
 * evidence something built the command from a file rather than from a dialog.
 *
 * **It also bounds the read of one mark's whole words** (`document.annotationWords`), and that is the same number
 * rather than a third one: the read exists to start an edit, and an edit writes back through this bound. Words past
 * it could be read and never saved, so the read answers `whole: false` instead and the editor says the comment is
 * too long to edit here, which leaves it as it is.
 */
export const MAX_ANNOTATION_TEXT = 4096;

/**
 * The point sizes a text annotation may declare.
 *
 * A range rather than a ceiling, because the failure at the bottom is the
 * quieter one: `0` is a legal number the format accepts and renders as nothing,
 * which is a text box the user typed into and cannot see. The floor makes that
 * unrepresentable instead of leaving it to a viewer to be sensible about.
 */
export const MIN_ANNOTATION_FONT = 1;
export const MAX_ANNOTATION_FONT = 1296;

/**
 * The typeface a text box, callout or typewriter is set in — Part F's *"font"* among the editing defaults.
 *
 * **Three, each a base-14 face**, named by what a reader sees rather than by the engine's resource name: every viewer
 * has these, so nothing is embedded and nothing can go missing on another machine. The kernel maps each to the name
 * MuPDF writes (`Helv`, `TiRo`, `Cour`); measured 2026-09-28 on MuPDF 1.28.0, each lands in `/DA` and in the
 * appearance's `/Font` as `Helvetica`, `Times-Roman` and `Courier` Type1, and a name outside the base 14 is silently
 * rewritten to `Helv` — which is why the choice is an enum here rather than a string passed through.
 */
export const ANNOTATION_FONTS = ['sans', 'serif', 'mono'] as const;

export const annotationFontSchema = z.enum(ANNOTATION_FONTS);

export type AnnotationFont = z.infer<typeof annotationFontSchema>;


/**
 * The family a composed document's prose is set in (an imported Markdown or CSV file, the TEXT spec's D1): any family the
 * one font picker lists, which the compose host's resolver finds installed, stands in for with a bundled face, or matches
 * by class. Code is set in Cousine whatever is chosen, because a monospaced block in a proportional face breaks its
 * columns.
 */
export const composedFamilySchema = z.string().min(1).max(MAX_FONT_FAMILY_NAME);

/** What a composition is set in where nobody chose: Arimo, the bundled face every composition was set in before D1. */
export const COMPOSED_FAMILY_DEFAULT = 'Arimo';

/**
 * Each face by the family name a person knows and the one font picker lists (the owner's K4): what the Annotation font
 * setting stores and the Properties tab shows, and how either turns back into the face the writer takes. One table, so
 * the name shown and the face written cannot come apart.
 */
export const ANNOTATION_FONT_FAMILIES = { sans: 'Helvetica', serif: 'Times', mono: 'Courier' } as const satisfies Readonly<
  Record<AnnotationFont, string>
>;

/** A family name the text box writer sets: one of {@link ANNOTATION_FONT_FAMILIES}' values. */
export type AnnotationFontFamily = (typeof ANNOTATION_FONT_FAMILIES)[AnnotationFont];

/** The face a family name stands for, or `undefined` for a family the text box writer cannot set. */
export function annotationFontOf(family: AnnotationFontFamily): AnnotationFont;
export function annotationFontOf(family: string): AnnotationFont | undefined;
export function annotationFontOf(family: string): AnnotationFont | undefined {
  return ANNOTATION_FONTS.find((font) => ANNOTATION_FONT_FAMILIES[font].toLowerCase() === family.toLowerCase());
}

/**
 * Which way a text box's paragraphs run — the editing setting Part F calls *RTL text* (ADR-0128).
 *
 * **The order of the letters is not this.** MuPDF's layout engine orders each run by the Unicode bidi algorithm and
 * shapes it, whatever is chosen here (measured 2026-10-01: Hebrew and Arabic come out right to left either way). What
 * a person chooses is the side the lines sit against: `right-to-left` writes `/Q 2`, so a Hebrew or Arabic box reads
 * from the right edge as it should; `left-to-right` writes nothing, which is MuPDF's own `/Q 0`.
 */
export const TEXT_DIRECTIONS = ['left-to-right', 'right-to-left'] as const;

export const textDirectionSchema = z.enum(TEXT_DIRECTIONS);

export type TextDirection = z.infer<typeof textDirectionSchema>;

/**
 * The stamp library's built-in stamps — the owner's eight (2026-09-28), each a WORD the engine draws in a bordered box,
 * so none carries artwork. The kernel names each for `/Name`: five are the format's standard stamp names (PDF 32000
 * §12.5.6.12), which MuPDF draws in capitals; `for-review`, `void` and `copy` have none, and MuPDF draws a non-standard
 * name as its own text, so they are written in capitals (measured 2026-09-28, MuPDF 1.28.0 — Times-Bold, 20 or 30 pt).
 * The words on the page are the stamp's, in English as a rubber stamp's are, not the interface's language.
 */
export const BUILT_IN_STAMPS = [
  'approved',
  'not-approved',
  'draft',
  'final',
  'confidential',
  'for-review',
  'void',
  'copy',
] as const;

export const builtInStampSchema = z.enum(BUILT_IN_STAMPS);

export type BuiltInStamp = z.infer<typeof builtInStampSchema>;

/**
 * Each built-in stamp's `/Name`, which is the stamp: MuPDF draws the word from it when the appearance is made. Five are
 * the format's standard names (PDF 32000 §12.5.6.12), which MuPDF draws in capitals — `NotApproved` as NOT APPROVED; the
 * other three have none, and MuPDF draws a non-standard name as its own text, so they are spelt as the words to show.
 * Measured 2026-09-28 on MuPDF 1.28.0: each draws its word in Times-Bold inside a bordered box in the annotation's
 * colour. Here, beside the list, because the kernel writes it and the renderer's held look reads it (ADR-0257): one
 * table of names, not one per side. A record over the list, so a stamp added there arrives owing its name.
 */
export const BUILT_IN_STAMP_NAME: Readonly<Record<BuiltInStamp, string>> = {
  approved: 'Approved',
  'not-approved': 'NotApproved',
  draft: 'Draft',
  final: 'Final',
  confidential: 'Confidential',
  'for-review': 'FOR REVIEW',
  void: 'VOID',
  copy: 'COPY',
};

/**
 * How many points one ink stroke may carry.
 *
 * The renderer keeps points two CSS pixels apart, so this is over eight
 * thousand pixels of travel — more than a page holds at any sane zoom. It is
 * declared here rather than in the tool because it bounds the **payload**, and
 * a bound the sender alone knows is a bound the receiver is trusting.
 */
export const MAX_INK_POINTS = 4096;

/**
 * How many vertices one polygon or polyline may carry.
 *
 * **A separate bound from {@link MAX_INK_POINTS}, because it counts a different
 * thing.** A stroke's points are samples of a drag, so its bound is a distance
 * a hand could travel; these are *presses*, one per deliberate click. Two
 * hundred and fifty-six is a shape nobody draws by hand and is three orders of
 * magnitude below the sampled bound — reusing that one would have been a limit
 * whose stated reason is about pixels of travel applied to a count of clicks.
 */
export const MAX_POLYGON_POINTS = 256;

/**
 * The most points a listed line, polygon or polyline carries in the annotation walk, for the select tool's handles on its
 * ends and corners (the owner's O8).
 *
 * BOUNDED BY WHAT AN ENTRY MAY COST, not by what a shape may have: the walk's whole answer from the engine host is one
 * file of at most 8 MiB (ADR-0125), and a point is two numbers of up to about eighteen characters, so thirty-two are about
 * 1.2 KB, the size of the 512-character note an entry already carries. A shape with more is listed without them and keeps
 * its box's handles, which is what every shape had before.
 */
export const LISTED_POINTS_MAX = 32;

/**
 * The smallest and largest insertion mark, by its height in points (the owner's O5). The floor is where a wedge stops
 * reading as a mark at a reader's ordinary zoom; the ceiling is a hand's width on a letter page, past which a caret is a
 * shape rather than a mark beside words. Both bound a person's choice, never a document's own caret, which is read as it
 * is.
 */
export const MIN_CARET_SIZE = 4;
export const MAX_CARET_SIZE = 144;

/**
 * How a polygon's border is drawn — `/BE`, in the format's own vocabulary.
 *
 * **A union rather than `cloudy: true`**, for {@link lineEndingSchema}'s reason
 * and with the same shape: the format defines a border effect with a style and
 * an intensity, this build writes one of them, and a boolean is a field that
 * cannot grow. The polygon tool sends `'solid'` and the cloud tool sends
 * `'cloudy'` — one annotation type, two tools, exactly as a line and an arrow
 * are.
 */
export const borderEffectSchema = z.enum(['solid', 'cloudy']);

/** How a polygon's border is drawn. See {@link borderEffectSchema}. */
export type BorderEffect = z.infer<typeof borderEffectSchema>;

/**
 * A rectangle an annotation occupies, in **PDF user space**.
 *
 * ## The space is the whole of what this type declares
 *
 * These four numbers are the page's own coordinate system — y **up**, origin at
 * the page's visible box as the document defines it. That is not where either
 * end of this command naturally works: the overlay measures a drag in CSS
 * pixels down from the top of a rendered page, and MuPDF's annotation API takes
 * the page's *displayed* space, which is y-down and turned by `/Rotate`.
 *
 * So both ends convert, and this schema is the one place that says what they
 * convert **to**. The wired-tools rule names exactly this hazard: two halves
 * either side of a boundary, each correct in its own frame, with the unit
 * change living in a literal at a call site. Page indices paid for it once;
 * this is the coordinate space the same rule anticipated.
 *
 * Why user space and not either of the two frames that touch it: it is the
 * frame the **document** is written in, so a stored rectangle keeps its meaning
 * when the page is rotated, when the zoom changes, and when a page op moves the
 * page. The other two both vary with something that is not the document.
 *
 * ## Not normalised here
 *
 * A drag runs in whichever direction the pointer went, and requiring
 * `x0 <= x1` at the boundary would mean the renderer normalises and the kernel
 * trusts it. The kernel normalises, where it is already resolving the page.
 */
export const annotationRectSchema = z
  .object({
    x0: z.number().min(-MAX_PAGE_COORDINATE).max(MAX_PAGE_COORDINATE),
    y0: z.number().min(-MAX_PAGE_COORDINATE).max(MAX_PAGE_COORDINATE),
    x1: z.number().min(-MAX_PAGE_COORDINATE).max(MAX_PAGE_COORDINATE),
    y1: z.number().min(-MAX_PAGE_COORDINATE).max(MAX_PAGE_COORDINATE),
  })
  .strict();

/** A rectangle in PDF user space. See {@link annotationRectSchema}. */
export type AnnotationRect = z.infer<typeof annotationRectSchema>;

/**
 * Recognise one page — or a rectangle of it — and write the text into that page,
 * invisibly.
 *
 * D6 rows 2, 3 and 6 are one command, because no part of it is a feature on its own:
 * a recognition nothing writes down is a number on a screen, a text layer with
 * nothing to write is empty, and a region is the same operation with a rectangle.
 * What this carries is **intent** and nothing else — a page, a language and
 * optionally a rectangle — while the text is read inside the engine host at apply
 * time and never crosses a boundary in either direction
 * ([ADR-0051](DECISIONS/0051-a-pre-read-may-be-parameterised-and-a-stored-effect-replays-it.md)).
 *
 * ## IT SITS HERE, AFTER THE RECTANGLE, AND THE POSITION IS LOAD-BEARING
 *
 * `region` names `annotationRectSchema`, and a `const` is not hoisted: this object
 * literal is evaluated when the module is, so naming the rectangle before it exists
 * is a **`ReferenceError` on import** rather than a type error — measured 2026-09-11
 * by writing it above and watching `commands.test.ts` fail to collect a single case.
 * That is the whole reason this declaration is not beside `enhancePages`.
 *
 * ## ONE PAGE, and the scope choice lives in the surface
 *
 * Every other page-scoped command here takes `'all' | number[]`, and this one
 * deliberately does not. Two reasons, and the first is the law's:
 * [ADR-0035](DECISIONS/0035-extracted-text-is-never-resident-in-main.md) measured
 * extracted text at **3.59× a document's bytes** and forbids it being resident in
 * `main`, so a scope would hold every named page's recognition at once. The second
 * is the reader's: recognition is **3.8–4.4 s per page**, and `BUILD-PROMPT.md`
 * M5 requires *"progress bars with real numbers for long operations like OCR"* —
 * which the surface gets by dispatching one command per page and stepping the
 * status bar between them, the shape `document.pageWordCount`' caller already
 * uses.
 *
 * What that costs is stated rather than hidden: undo is **per page**, so
 * recognising ten pages leaves ten entries. That is also what makes a cancelled
 * run coherent — the pages already recognised keep their text, and each is
 * independently reversible.
 *
 * ## The language is a closed enum, which is ADR-0014's constraint 1
 *
 * A name from `OCR_LANGUAGES` supplies no path and no file: the models are
 * provisioned by digest and the datadir is main's. A string here would be a
 * document-influenced or user-supplied datadir, which is the route both of
 * Tesseract's live advisories are reached through.
 */
export const ocrPageSchema = z.object({
  kind: z.literal('ocrPage'),
  /** Zero-based, like every page index that crosses this boundary. */
  page: z.number().int().nonnegative(),
  /**
   * The languages the page is read in — Part F's *"default language(s)"* (`BUILD-PROMPT.md`:619): one, or a few for a
   * page that mixes them. Tesseract reads with every named model at once (`eng+deu`). Distinct and at most
   * `MAX_OCR_LANGUAGES`, because each named model is loaded for the call.
   */
  languages: ocrLanguagesSchema,
  /**
   * A rectangle to read instead of the whole page — **D6 row 6's OCR region**.
   *
   * `annotationRectSchema` rather than four numbers of its own: *a rectangle on a
   * page, in PDF user space* is one shape, and the tool that drags this one is the
   * tool that drags a rectangle annotation (`snapshotTool`'s `toPdf`). A second
   * spelling here would be a second statement of what a page rectangle is.
   *
   * **Optional, and absent means the page** — not a rectangle covering it. The two
   * are different requests: one needs no conversion into the raster's frame and the
   * other does, and a caller that had to name the page's own box would be computing
   * a geometry the kernel already holds.
   */
  region: annotationRectSchema.optional(),
  /**
   * That the person chose THESE WHOLE PAGES to be sent to a service
   * ([ADR-0202](../../../docs/DECISIONS/0202-a-whole-page-may-be-read-by-a-service-when-the-person-chose-these-pages-for-an-export.md)):
   * the handwritten-or-scanned export, after its dialog said what is sent. A network engine reads a region or, with this, the
   * page's own displayed box — never neither, and never both. Tesseract has no use for it: its whole page is no region.
   */
  wholePage: z.literal(true).optional(),
  /**
   * Which recogniser answers — [ADR-0052](../../../docs/DECISIONS/0052-a-second-recogniser-arrives-on-demand-and-reads-a-region.md)
   * Decision 1.
   *
   * `tesseract` for a page or a region in one of fourteen languages; the network
   * engines, which read handwriting since the local one was removed (ADR-0085),
   * for **a region, or whole pages the person chose to send** (ADR-0202).
   */
  engine: z.enum(OCR_ENGINES),
})
  .strict()
  .refine((command) => command.engine === 'tesseract' || command.region !== undefined || command.wholePage === true, {
    message:
      'Only Tesseract is offered on a whole page unless the reader chose to send these pages. A network engine sends what ' +
      'it is given to a service, so a page-scoped request from a surface that did not ask for one would send more of the ' +
      'document than the reader asked about. It must carry the region the reader dragged, or wholePage.',
    path: ['region'],
  })
  .refine((command) => !(command.wholePage === true && (command.region !== undefined || command.engine === 'tesseract')), {
    message:
      'wholePage names the page itself for a network engine: it is refused beside a region (two statements of what is ' +
      'read) and for Tesseract, whose whole page is simply no region.',
    path: ['wholePage'],
  });

/**
 * ## Why this one boundary REFUSES where the host boundary cannot EXPRESS
 *
 * `engine/ocr-page`'s schema is a discriminated union, so a request for an engine
 * that reads only a region, sent without one, is a shape the wire cannot carry at
 * all — B5, at the boundary invariant 25 calls hostile.
 *
 * Here the discriminator would have to be a second one nested inside
 * `commandsSchema`'s own `kind`, which is the one field every command router in
 * this build dispatches on. A refusal at this boundary is a real mechanism
 * rather than a comment — main validates every payload the renderer sends and
 * this one is rejected before a command exists — and the difference between the
 * two is stated here so the weaker one is not read as the same guarantee.
 */

/** The line pitch a text box may be set to, and the margin it may keep (ADR-0211): defined in `@monstera/shared`, named here too. */
export { DEFAULT_TEXT_LINE_HEIGHT, MAX_TEXT_LINE_HEIGHT, MAX_TEXT_PADDING, MIN_TEXT_LINE_HEIGHT };
/**
 * How many runs of styled words one restyle may name, and the most one run may say. The product bounds the frame: at the
 * wire's worst (six bytes a character) 64 runs of 4096 characters were 1.6 MB against the host's 256 KB route
 * (`hostRoutes.test.ts`, measured 2026-10-09), and sixteen of 1024 are about 100 KB. The words together are still held to
 * {@link MAX_ANNOTATION_TEXT} where they are written.
 */
export const MAX_TEXT_RUNS = 16;
export const MAX_TEXT_RUN_CHARS = 1024;

/**
 * The most character spacing any words may ask, as a fraction of their size, either way
 * ([ADR-0228](../../../docs/DECISIONS/0228-the-formatting-set-is-whole-in-both-text-writers-and-a-tab-is-a-marked-gap.md)
 * Decision 1): a page-text mark's, a text box's and a text box run's, one meaning for one control. Measured: PDFium's text
 * page and MuPDF read the words cleanly at 0.125 em and read a space between every letter at 0.15 em, so a wider value
 * would make words search, copy and the editor's own read no longer see as words. A FRACTION RATHER THAN POINTS, so the
 * bound is the wire's and not a check each writer makes against a size it may not be told.
 */
export const MAX_CHARACTER_SPACING = 0.12;

/** Character spacing as the wire carries it: a fraction of the size, {@link MAX_CHARACTER_SPACING} either way. */
export const characterSpacingSchema = z.number().min(-MAX_CHARACTER_SPACING).max(MAX_CHARACTER_SPACING);

/**
 * How a text box's border may be drawn (the owner's text E4): `/BS /S` is `S` or `D`. The other three of the format's
 * styles (beveled, inset, underline) are a widget's and are drawn by no reader on a free text, so they are not offered.
 */
export const TEXT_BOX_BORDER_STYLES = ['solid', 'dashed'] as const;

/**
 * How a text mark's words are drawn, as the file says: the type size, colour, face and the side the lines sit against
 * — a `/FreeText`'s `/DA` and `/Q`. The four fields every text draft carries, under the same bounds, so a value read is
 * one a draft could write back; a mark whose `/DA` says something outside them carries none (ADR-0154 Decision 3).
 */
export const annotationWordsStyleSchema = z
  .object({
    fontSize: z.number().min(MIN_ANNOTATION_FONT).max(MAX_ANNOTATION_FONT),
    colour: annotationColourSchema,
    font: annotationFontSchema,
    /** The family by name a box Monstera styled is set in (K2); absent, `font`'s base-14 family. */
    family: annotationFamilySchema.exactOptional(),
    direction: textDirectionSchema,
    // THE SIDE THE LINES SIT AGAINST, from `/Q`, which the Properties tab shows and sets (item 14b); `justify` is `/DS`'s
    // (ADR-0211). Optional, so a walk written before it reads as it did.
    align: z.enum(['left', 'center', 'right', 'justify']).optional(),
    // WHAT MONSTERA'S OWN APPEARANCE SAYS (ADR-0211), each present only where it is on or set, exactly optional so a mark
    // with none of it reads as it always did.
    bold: z.literal(true).exactOptional(),
    italic: z.literal(true).exactOptional(),
    underline: z.literal(true).exactOptional(),
    strike: z.literal(true).exactOptional(),
    lineHeight: z.number().min(MIN_TEXT_LINE_HEIGHT).max(MAX_TEXT_LINE_HEIGHT).exactOptional(),
    fill: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1), z.number().min(0).max(1)]).exactOptional(),
    padding: z.number().min(0).max(MAX_TEXT_PADDING).exactOptional(),
    /** The box's own character spacing where it has some (ADR-0228). */
    spacing: characterSpacingSchema.exactOptional(),
    /** Present and true where the box's border is dashed (E4); absent is solid, the format's default. */
    dashed: z.literal(true).exactOptional(),
    /**
     * Present and true where Monstera cannot draw this box's styles: a callout, or words outside the base 14 in a
     * process with no fonts bound (K2). The panel says so, and offers the standard faces alone.
     */
    stylesUnavailable: z.literal(true).exactOptional(),
  })
  .strict();

/** See {@link annotationWordsStyleSchema}. */
export type AnnotationWordsStyle = z.infer<typeof annotationWordsStyleSchema>;

/**
 * The side a text box's lines sit against: left, centre or right — a `/FreeText`'s `/Q` 0, 1 and 2 — or justified, which the
 * format's `/Q` has no value for: it is `/DS`'s `text-align` and Monstera's own appearance draws it (ADR-0211), `/Q` keeping
 * left for a reader that draws neither.
 */
export const ANNOTATION_ALIGNMENTS = ['left', 'center', 'right', 'justify'] as const;
export const annotationAlignSchema = z.enum(ANNOTATION_ALIGNMENTS);
export type AnnotationAlign = z.infer<typeof annotationAlignSchema>;

/** A run of a text box's words and what it says of itself over the box's own style (ADR-0211 Decision 7). */
export const annotationTextRunSchema = z
  .object({
    text: z.string().min(1).max(MAX_TEXT_RUN_CHARS),
    bold: z.boolean().optional(),
    italic: z.boolean().optional(),
    underline: z.boolean().optional(),
    strike: z.boolean().optional(),
    colour: annotationColourSchema.optional(),
    /** A colour drawn behind the run's words, or `null` for none (ADR-0228 Decision 1). */
    highlight: annotationColourSchema.nullable().optional(),
    /** The run's character spacing, a fraction of the size (ADR-0228 Decision 1). */
    spacing: characterSpacingSchema.optional(),
  })
  .strict();

/** See {@link annotationTextRunSchema}. */
export type AnnotationTextRun = z.infer<typeof annotationTextRunSchema>;

/**
 * What a restyle may say about a text box's WORDS (the owner's review of 2026-10-07, item 14b, and ADR-0211): the face, size
 * and colour (`/DA`), the side the lines sit against (`/Q`, `/DS`), and what Monstera's own appearance draws that MuPDF cannot —
 * bold, italic, underline, strikethrough, the line pitch, a fill, the margins, and runs of words styled one by one. Every field
 * is optional for the reason `styleAnnotation`'s are: the Properties tab changes one at a time. Each of the styles above
 * writes `/DS`, `/RC`, `/IC` and `/RD` and the appearance with them (`textBoxAppearance.ts`); a box that cannot be drawn so
 * keeps the engine's appearance and the plain words.
 */
export const annotationTextStyleSchema = z
  .object({
    font: annotationFontSchema.optional(),
    /** The family by name (K2); where it is sent, the box's `/DA` class is taken from it and `font` is not read. */
    family: annotationFamilySchema.optional(),
    fontSize: z.number().min(MIN_ANNOTATION_FONT).max(MAX_ANNOTATION_FONT).optional(),
    colour: annotationColourSchema.optional(),
    align: annotationAlignSchema.optional(),
    bold: z.boolean().optional(),
    italic: z.boolean().optional(),
    underline: z.boolean().optional(),
    strike: z.boolean().optional(),
    lineHeight: z.number().min(MIN_TEXT_LINE_HEIGHT).max(MAX_TEXT_LINE_HEIGHT).optional(),
    /** The fill behind the words, or `null` to take it away. */
    fill: annotationColourSchema.nullable().optional(),
    padding: z.number().min(0).max(MAX_TEXT_PADDING).optional(),
    /** The whole box's character spacing, a fraction of the size (ADR-0228 Decision 1). */
    spacing: characterSpacingSchema.optional(),
    /** How the box's border is drawn (`/BS /S`, and `/D` for dashed): the owner's text E4. */
    borderStyle: z.enum(TEXT_BOX_BORDER_STYLES).optional(),
    /** The box's words as runs, replacing its words: joined, they are its `/Contents`. */
    words: z.array(annotationTextRunSchema).min(1).max(MAX_TEXT_RUNS).optional(),
  })
  .strict();

/** See {@link annotationTextStyleSchema}. */
export type AnnotationTextStyle = z.infer<typeof annotationTextStyleSchema>;

/**
 * How a NEW text box is set beyond its face, size and colour (B5.9): the members of {@link annotationTextStyleSchema} the
 * draft has no field of its own for, taken from it so the two cannot disagree on a bound. What *Use as default for new
 * annotations* keeps from the Text section, and what a text box is drawn with when it is made.
 */
export const textBoxLookSchema = annotationTextStyleSchema.pick({
  align: true,
  bold: true,
  italic: true,
  underline: true,
  strike: true,
  lineHeight: true,
  fill: true,
  padding: true,
  spacing: true,
});

/** See {@link textBoxLookSchema}. */
export type TextBoxLook = z.infer<typeof textBoxLookSchema>;

/**
 * How opaque an annotation is drawn — `/CA`, from 0.1 to 1.
 *
 * ## On EVERY member, because it is a property of an annotation
 *
 * `/CA` is defined on the annotation dictionary rather than on any subtype, so a
 * field on some drafts and not others would be this schema deciding which marks
 * a person may fade — a rule the format does not have. It is written by one
 * call at the one creation site for the same reason the `srcRef` mark is: a
 * per-kind line is twelve chances to omit one, and the omission's symptom is a
 * mark that ignores the control.
 *
 * ## The floor is 0.1 and not 0
 *
 * A fully transparent annotation is in the file, is selectable by nothing a
 * person can see, and looks exactly like a tool that did not fire — the
 * display-only defect with a slider in front of it. Ten percent is faint and
 * still visibly there. A person who wants a mark gone deletes it, which is what
 * the eraser is for.
 *
 * The floor is a named value because a control has to state it too: a slider offering less is a control whose
 * value the payload refuses, over the person's document.
 */
export const MIN_ANNOTATION_OPACITY = 0.1;

/** How opaque an annotation is, from {@link MIN_ANNOTATION_OPACITY} to fully opaque. */
export const annotationOpacitySchema = z.number().min(MIN_ANNOTATION_OPACITY).max(1);

/** How opaque an annotation is. See {@link annotationOpacitySchema}. */
export type AnnotationOpacity = z.infer<typeof annotationOpacitySchema>;

/**
 * One point in PDF user space, for an annotation whose shape is not a box.
 *
 * The same frame and the same bounds as {@link annotationRectSchema}, which is
 * why the bound is that constant rather than a second one: a coordinate is a
 * coordinate, and two numbers describing where something is on a page cannot
 * mean different things depending on which annotation asked.
 */
export const annotationPointSchema = z
  .object({
    x: z.number().min(-MAX_PAGE_COORDINATE).max(MAX_PAGE_COORDINATE),
    y: z.number().min(-MAX_PAGE_COORDINATE).max(MAX_PAGE_COORDINATE),
  })
  .strict();

/** A point in PDF user space. See {@link annotationPointSchema}. */
export type AnnotationPoint = z.infer<typeof annotationPointSchema>;

/**
 * How a line's ends are drawn — `/LE`, in the format's own vocabulary.
 *
 * **A union of two rather than a boolean**, because the format has ten endings
 * and this build will want more than one of them: `arrow: true` is a field that
 * cannot grow, where a member added here reaches every reader as a compile
 * error at the one place that maps it.
 *
 * Named for what PDF calls them, not for the tool that produces them. The line
 * tool sends `'none'` and the arrow tool sends `'closed-arrow'`, and they are
 * the same annotation type with a different value — which is what the format
 * says they are.
 */
export const lineEndingSchema = z.enum(['none', 'closed-arrow']);

/** How a line's end is drawn. See {@link lineEndingSchema}. */
export type LineEnding = z.infer<typeof lineEndingSchema>;

/**
 * What one annotation the user just drew IS.
 *
 * ## A union inside ONE command, and not a command per tool
 *
 * Stage 3 lands about twenty drawing tools. A command kind each would be twenty
 * passes through the registration tax — schema, both declaration axes, the spec
 * table, the host channel's union, the renderer's, a dispatch test — for
 * twenty operations that differ in the shape they draw and in nothing else.
 * `docs/ARCHITECTURE.md` §7 already says so from the other side: the registry
 * row is *Annotation types*, whose entry carries a *kernel writer mapping*,
 * which is a mapping precisely because the command is one.
 *
 * Discriminated on `type` with one member today. A one-member union reads as
 * over-engineering only until the second arrives, and the alternative — an
 * inline object now, a union later — is a schema change that reaches every
 * caller rather than a member added to a list.
 */
/**
 * One of the three text markups, as a draft.
 *
 * ## Three members from one factory, because the format says they are one thing
 *
 * `/Highlight`, `/Underline` and `/StrikeOut` differ in their name and in how a
 * viewer paints the same quadrilaterals, and in nothing else. Measured
 * 2026-09-06 against MuPDF 1.28.0: each accepts `addQuadPoint`, each answers
 * `hasRect()` **false**, and each stores the quads it was given. So one factory
 * writes all three, and there is no second place for the fourth to drift from.
 *
 * They stay **separate members** rather than one member with a `markup` field
 * for the reason `square` and `circle` are separate: the reader's vocabulary is
 * derived from this union, and a panel telling somebody *text markup* where the
 * file says *StrikeOut* would be this build's convenience shown as the
 * document's content.
 *
 * ## TWO POINTS, and the text between them is MuPDF's to decide
 *
 * The payload is where the drag started and where it ended — not a rectangle,
 * and not the quads. *Which characters lie between two points* is a question
 * the engine already answers, through `StructuredText.highlight`, and a
 * renderer that computed quads would be a second opinion about it built on a
 * text layer this application does not have (B3a). The kernel resolves them,
 * so the intent stays four numbers whatever the page holds.
 *
 * **A drag that selects no text is refused**, not stored: a markup annotation
 * with no quads is an object in the file that paints nothing, which is the
 * display-only defect at document scale.
 */
function textMarkupDraft<T extends 'highlight' | 'underline' | 'strikeout'>(
  type: T,
): z.ZodObject<{
  type: z.ZodLiteral<T>;
  from: typeof annotationPointSchema;
  to: typeof annotationPointSchema;
  colour: typeof annotationColourSchema;
  opacity: typeof annotationOpacitySchema;
}> {
  return z
    .object({
      type: z.literal(type),
      /** Where the drag started, in PDF user space. */
      from: annotationPointSchema,
      /** Where it ended. Order is not meaningful — a selection has two ends. */
      to: annotationPointSchema,
      /**
       * `/C`, which on these subtypes is the colour of the paint rather than of
       * a stroke: a `/Highlight` is filled with it, an `/Underline` and a
       * `/StrikeOut` draw their rule in it.
       */
      colour: annotationColourSchema,
      opacity: annotationOpacitySchema,
    })
    .strict();
}

/**
 * The units a measurement may be stated in.
 *
 * A CLOSED set, and for `annotationKindNameSchema`'s reason one layer along: the
 * unit is written into the document as text AND shown in a control, so a free
 * string would be a user-supplied string with no message key — B9's ban arriving
 * through a payload. Six units cover what a drawing is dimensioned in.
 */
export const measureUnitSchema = z.enum(['pt', 'mm', 'cm', 'm', 'in', 'ft']);

/** A measurement's unit. See {@link measureUnitSchema}. */
export type MeasureUnit = z.infer<typeof measureUnitSchema>;

/**
 * How many PDF points each unit is, on the page — the one table of physical lengths in this build, read by the
 * measurements and the rulers alike (B3a). A point is 1/72 inch (PDF 32000 §8.3.2.3), and the rest follow from the
 * inch: 2.54 cm and 25.4 mm exactly, twelve inches to the foot. Written as the divisions rather than as rounded
 * decimals so each definition is visible in the value.
 */
export const POINTS_PER_UNIT: Readonly<Record<MeasureUnit, number>> = {
  pt: 1,
  in: 72,
  ft: 72 * 12,
  cm: 72 / 2.54,
  mm: 72 / 25.4,
  m: 72 / 0.0254,
};

/**
 * How a drawing's own units relate to the page's.
 *
 * ## The calibration is in the PAYLOAD, not in the kernel
 *
 * *One centimetre on this plan is fifty metres* is a fact about the drawing that
 * only the person reading it knows, and it changes per document. It travels with
 * the command so the value written into `/Contents` and the one written into
 * `/Measure` are computed from a single number — the alternative is a renderer
 * that formats a label and a kernel that writes a ratio, which is two opinions
 * about one measurement.
 */
/**
 * How many of a drawing's units one PDF point represents.
 *
 * Exported apart from {@link measureScaleSchema} because the settings registry
 * holds this number alone — `editing.measure-scale` is a field a person types
 * into, and a control offering a value the payload refuses is a control that
 * fails on apply. One schema, two callers, rather than two statements of one
 * bound (B3a).
 */
export const measurePerPointSchema = z.number().positive();

export const measureScaleSchema = z
  .object({
    /**
     * How many `unit`s one PDF point represents. Positive and finite.
     *
     * A point rather than an inch or a millimetre because that is the space the
     * geometry arrives in — converting here would put a second unit conversion
     * between the drag and the label.
     *
     * **FINITE WITHOUT `.finite()`**, which is not the same claim as *nobody
     * checks*: zod 4's `z.number()` refuses `Infinity` and `NaN` on its own, so
     * the call is a no-op the deprecation lint reports. Asserting it rather than
     * believing it — `channels.test.ts` sends an infinite scale through the
     * boundary and requires a refusal, because a property nothing states in code
     * is a property that leaves with the library's next default.
     */
    perPoint: measurePerPointSchema,
    unit: measureUnitSchema,
  })
  .strict();

/** A drawing's scale. See {@link measureScaleSchema}. */
export type MeasureScale = z.infer<typeof measureScaleSchema>;

/**
 * One of the three measurements, as a draft.
 *
 * ## Three members, because the FILE distinguishes them
 *
 * A measurement is one of the shapes this build already writes plus `/Measure`
 * and an `/IT`: a distance is a `/Line` with `/IT /LineDimension`, an area a
 * `/Polygon` with `/PolygonDimension`, a perimeter a `/PolyLine` with
 * `/PolyLineDimension`. The callout's rule exactly — `/IT` is a key the document
 * carries, so a reader told *line* for a dimension would be told something the
 * file disagrees with.
 *
 * ## The kernel computes the number
 *
 * The payload carries the points and the scale and no text. Length, area and
 * perimeter are arithmetic on the points, and doing it in the renderer would put
 * the number that ends up in `/Contents` on one side of the boundary and the
 * ratio that ends up in `/Measure` on the other — two statements of one
 * measurement, which is how they come to disagree.
 */
function measureDraft<T extends 'measure-distance' | 'measure-area' | 'measure-perimeter'>(
  type: T,
  minimum: 2 | 3,
): z.ZodObject<{
  type: z.ZodLiteral<T>;
  points: z.ZodArray<typeof annotationPointSchema>;
  scale: typeof measureScaleSchema;
  colour: typeof annotationColourSchema;
  opacity: typeof annotationOpacitySchema;
  borderWidth: z.ZodNumber;
}> {
  return z
    .object({
      type: z.literal(type),
      /** The points measured, in PDF user space and in order. */
      points: z.array(annotationPointSchema).min(minimum).max(MAX_POLYGON_POINTS),
      scale: measureScaleSchema,
      colour: annotationColourSchema,
      opacity: annotationOpacitySchema,
      borderWidth: z.number().min(0).max(MAX_ANNOTATION_BORDER),
    })
    .strict();
}

export const annotationDraftSchema = z.discriminatedUnion('type', [
  z
    .object({
      /** `/Subtype /Square`, which is what a rectangle annotation is. */
      type: z.literal('square'),
      /** Where it sits, in PDF user space. See {@link annotationRectSchema}. */
      rect: annotationRectSchema,
      /** The stroke colour. */
      colour: annotationColourSchema,
      opacity: annotationOpacitySchema,
      /**
       * The stroke width in points. Zero is legal and means a hairline.
       *
       * No interior colour, so the shape is an outline. A fill is a second
       * colour and a control to choose it, which arrives with the style
       * controls rather than as a field nothing can set.
       */
      borderWidth: z.number().min(0).max(MAX_ANNOTATION_BORDER),
    })
    .strict(),
  z
    .object({
      /**
       * `/Subtype /Circle`, which the format uses for an ellipse.
       *
       * **The same four fields as `square`, deliberately repeated** rather
       * than shared through an intersection. A discriminated union's members
       * are read one at a time — a reader asking *what is a circle draft*
       * should find the answer here rather than in a base type two files away
       * — and the day one of them gains a field the other does not, a shared
       * base becomes an intersection with an exception in it.
       */
      type: z.literal('circle'),
      /** The box the ellipse is inscribed in, in PDF user space. */
      rect: annotationRectSchema,
      colour: annotationColourSchema,
      opacity: annotationOpacitySchema,
      borderWidth: z.number().min(0).max(MAX_ANNOTATION_BORDER),
    })
    .strict(),
  z
    .object({
      /**
       * `/Subtype /Line`, which is a line and an arrow both.
       *
       * **One member for two tools**, because that is what the format says
       * they are: an arrow is a line whose `/LE` names an ending. Two members
       * would mean two writers doing the same three calls, and the second
       * would drift.
       *
       * Two POINTS rather than a rectangle, and that is not a spelling
       * preference — a rectangle cannot express which diagonal was drawn, so a
       * line stored as one comes back with its arrowhead at whichever corner
       * the reader chose to call the end.
       */
      type: z.literal('line'),
      /** Where the drag started. */
      from: annotationPointSchema,
      /** Where it ended — the end an arrowhead is drawn at. */
      to: annotationPointSchema,
      /** How the `to` end is drawn. `'none'` for a plain line. */
      ending: lineEndingSchema,
      colour: annotationColourSchema,
      opacity: annotationOpacitySchema,
      borderWidth: z.number().min(0).max(MAX_ANNOTATION_BORDER),
    })
    .strict(),
  z
    .object({
      /**
       * `/Subtype /Ink` — one freehand stroke.
       *
       * **ONE stroke, not a list of them**, although `/InkList` holds several.
       * A drag produces one, and a field the surface cannot fill is the shape
       * that got a whole command backed out of this file once: the multi-stroke
       * form needs a tool that can continue an annotation, which does not
       * exist. The kernel wraps this in the list the format wants.
       */
      type: z.literal('ink'),
      /**
       * Where the pointer went, in PDF user space, in order.
       *
       * **Bounded, and the bound is not invariant L11's.** L11 forbids a
       * payload that scales with the DOCUMENT; a stroke scales with the drag,
       * which is a different thing and still needs a limit — intent that can
       * grow without one is a renderer that can send anything. The renderer
       * decimates as it records, so this is thousands of pixels of travel
       * rather than a few seconds of dragging.
       *
       * Two points minimum: one point is a dot, which is a click rather than a
       * stroke, and the kernel would have nothing to draw.
       */
      points: z.array(annotationPointSchema).min(2).max(MAX_INK_POINTS),
      colour: annotationColourSchema,
      opacity: annotationOpacitySchema,
      borderWidth: z.number().min(0).max(MAX_ANNOTATION_BORDER),
    })
    .strict(),
  // ------------------------------------------------------------------
  // ONE STORED KIND, TWO GESTURES, as a union inside this union.
  //
  // `/Subtype /Redact` — a MARK, and marking is the whole of it. Burning a redaction in is a full
  // rewrite with object GC and no prior revisions
  // ([ADR-0008](../../../docs/DECISIONS/0008-save-mode-is-determined-by-purpose.md) rule 1),
  // because an incremental save leaves the covered content readable by walking the xref chain.
  // That is a different command with a different save mode, and this one must never be mistaken
  // for it: a mark says *this is to be removed* and removes nothing.
  //
  // **NO BORDER WIDTH** on either member, and it is a measurement rather than an omission: MuPDF
  // 1.28.0 answers `setBorderWidth` on a Redact with *"Redact annotations have no BS property"*,
  // and `setInteriorColor` with *"no IC property"*. A field the writer of record refuses is the
  // display-only sin inside a payload — a value a person could set that nothing could apply.
  //
  // The nesting is what keeps the reader-facing names honest: a redaction is one kind whatever
  // placed it, so `AnnotationKindName` gains nothing, and the pair of compile-time checks below
  // this union (*every draft is nameable*, *every name is written*) still hold.
  // ------------------------------------------------------------------
  z.discriminatedUnion('over', [
  z
    .object({
      type: z.literal('redact'),
      /**
       * WHICH GESTURE PLACED IT, and it is a discriminator rather than a flag.
       *
       * A mark over a region carries the rectangle it swept; a mark over selected text carries the
       * run's two ends and lets the engine resolve the lines, exactly as a highlight does
       * (`markupKind`) — because the rectangle a selection sweeps is not the selection: two lines
       * taken from the middle of one to the middle of the next cover two part-width lines, and
       * their bounding box covers everything between. MuPDF's `StructuredText.highlight` is the one
       * answer to *what text lies between these points*, and a second opinion here would disagree
       * with the highlight drawn over the same words (B3a).
       *
       * **Measured 2026-09-20, MuPDF 1.28.0**: a `/Redact` whose quads name the middle line of
       * three, with a rect spanning all three, removes **only** the middle line; the same rect with
       * no quads removes all three. So the stored quads decide what `applyRedactions` takes, and a
       * text redaction removes the words a person selected rather than the box their gesture swept.
       *
       * The two shapes are two members of this union rather than optional fields, so a draft
       * carrying a rectangle AND two ends cannot be written down (B5). What is STORED is one kind
       * either way — the page's read-back names both `redact`, because the difference is the
       * gesture and not the object, and a reader is told what the object is.
       */
      over: z.literal('region'),
      /** The region marked for removal, in PDF user space. */
      rect: annotationRectSchema,
      /** What the mark is outlined in until it is applied. */
      colour: annotationColourSchema,
      opacity: annotationOpacitySchema,
    })
    .strict(),
  z
    .object({
      /** `/Subtype /Redact` over a run of text. See the region member above for the whole reason. */
      type: z.literal('redact'),
      over: z.literal('text'),
      /** Where the selected run starts and ends, in PDF user space. */
      from: annotationPointSchema,
      to: annotationPointSchema,
      /** What the mark is outlined in until it is applied. */
      colour: annotationColourSchema,
      opacity: annotationOpacitySchema,
    })
    .strict(),
  ]),
  z
    .object({
      /**
       * `/Subtype /FreeText` — text that sits on the page rather than in a
       * popup, which is what makes it the first draft carrying words.
       *
       * **The first member whose content a person types**, and therefore the
       * first that cannot be built from a gesture alone: its tool has to ask.
       * That is what made `commit` able to await a dialog
       * ([ADR-0038](../../../docs/DECISIONS/0038-a-dialog-answers-the-command-that-opened-it.md)'s
       * shape on a tool rather than on a command).
       */
      type: z.literal('text-box'),
      /** The box the text is laid out in, in PDF user space. */
      rect: annotationRectSchema,
      /**
       * What it says.
       *
       * **Bounded, and the bound is a payload rule rather than a view of what a
       * person would type.** Intent that can grow without a limit is a renderer
       * that can send anything, which is the argument `/Contents` is bounded by
       * on the way out. It is generous enough that no real note meets it, so a
       * refusal here means something built this command from a file.
       *
       * **Not optional and not empty.** A `/FreeText` with no text is a
       * rectangle with an invisible border — a control that appears to do
       * nothing, which is the display-only sin arriving as a payload. The tool
       * answers `undefined` when the dialog is dismissed or the field is blank,
       * so nothing here has to represent *a text box with no text*.
       */
      text: z.string().min(1).max(MAX_ANNOTATION_TEXT),
      /** The colour the text is drawn in. */
      colour: annotationColourSchema,
      opacity: annotationOpacitySchema,
      /**
       * Point size.
       *
       * A field the style controls will own, carried now for the reason the
       * shape tools' colour is: a command field that exists and a control that
       * does not is the shape this build has taken four times, and a schema
       * that has to grow later is the one it rejected.
       */
      fontSize: z.number().min(MIN_ANNOTATION_FONT).max(MAX_ANNOTATION_FONT),
      /** The typeface, {@link ANNOTATION_FONTS}: the base-14 class, which `family` decides where both are sent. */
      font: annotationFontSchema,
      /** The family by name ({@link annotationFamilySchema}); absent, the box is set in `font`'s base-14 face. */
      family: annotationFamilySchema.optional(),
      /** The side the lines sit against, {@link TEXT_DIRECTIONS}. */
      direction: textDirectionSchema,
      /**
       * The words as runs where some were styled one by one while typed (the owner's B5.8): joined they are `text`, which a
       * writer refuses them otherwise, and they are written as `/RC` and `/DS` with an appearance Monstera draws.
       */
      words: z.array(annotationTextRunSchema).min(1).max(MAX_TEXT_RUNS).optional(),
      /**
       * The rest of the box's look, where *Use as default* kept one (B5.9): written by the one writer a restyle uses, so a box
       * made in a look and a box restyled to it are the same box. Absent, the box is set as MuPDF's own text box is.
       */
      look: textBoxLookSchema.optional(),
    })
    .strict(),
  z
    .object({
      /**
       * `/Subtype /Text` — the note icon a reader clicks to read a comment.
       *
       * **THE FIRST MEMBER PLACED BY A POINT RATHER THAN A SHAPE**, and the
       * point is a measurement rather than a simplification. MuPDF 1.28.0
       * **clamps** a `/Text`'s box to between 10 and 20 points square, anchored
       * at the displayed top-left corner — measured 2026-09-06 across seven
       * requested sizes on a `/MediaBox [0 0 200 300]` page: 0, 1, 5 and 10 all
       * store a 10-square box and 20, 30 and 60 all store a 20-square one. So
       * the size a caller asks for survives only inside a ten-point band and is
       * discarded outside it, which makes a `rect` field four numbers of which
       * two are mostly ignored by the writer of record — a value a person could
       * set that nothing reliably applies, which is the display-only sin
       * arriving inside a payload and the argument that took the border width
       * off the redact mark.
       *
       * The first reading of that measurement said *a fixed 20 by 20*, from a
       * single 30-point sample. It was one axis of evidence carrying a claim
       * about a rule, and the number it predicted for a point — the one this
       * member actually sends — was wrong by half.
       *
       * An icon's size is the reader's business anyway: a note is a marker, and
       * a marker that scaled with how far somebody happened to drag would be
       * two notes at two sizes meaning the same thing.
       */
      type: z.literal('sticky-note'),
      /** Where the icon is anchored, in PDF user space. */
      at: annotationPointSchema,
      /**
       * The comment the icon opens.
       *
       * `text-box`' bound and its argument. **Required**, for the same reason
       * that one is: a note icon carrying nothing is a control a reader clicks
       * to be shown an empty popup, which is the display-only sin one
       * interaction further on than a blank text box. The tool answers
       * `undefined` when the dialog is dismissed, so nothing here represents a
       * note with no note in it.
       *
       * `/Contents` here is a comment ABOUT the page rather than text drawn on
       * it, which is the ordinary meaning of the key and the opposite of what
       * `text-box` needs — one more reason those are two members rather than
       * one with a flag.
       */
      text: z.string().min(1).max(MAX_ANNOTATION_TEXT),
      /**
       * What the icon is drawn in — `/C`, which for a `/Text` colours the icon
       * itself rather than a stroke.
       *
       * No icon SHAPE beside it, and that is the distinction this file has
       * otherwise blurred: a field with no control is carried here when a
       * FEATURES row already owes the control (colour, border width and font
       * size are all owed by *style controls*), and refused when nothing owes
       * it. No row in `docs/FEATURES.md` promises a choice of note icon, so
       * `/Name` is the kernel's constant rather than a payload field nothing
       * would ever set.
       */
      colour: annotationColourSchema,
      opacity: annotationOpacitySchema,
    })
    .strict(),
  z
    .object({
      /**
       * `/Subtype /Caret` — *something belongs here*, drawn as a wedge between
       * two characters.
       *
       * **The first member with no content at all**, and that is what it is
       * for: a caret is a proofreader's insertion mark, so the annotation IS
       * the position. A `text` field would make it a note that happens to be
       * caret-shaped, and the member above already is one.
       *
       * Placed by a point for `sticky-note`'s measured reason and by a
       * DIFFERENT rule, which is why the two are separate members rather than
       * one point-shaped shape. A caret is a **genuinely fixed 20 by 14,
       * centred** on whatever rectangle it is given: measured over the same
       * seven requested sizes that showed the note's clamp, every one from a
       * degenerate request to a 60-point one produced the same extent about the
       * requested centre.
       *
       * So one of these two subtypes clamps and the other does not, and both
       * were nearly written down as *fixed*. A helper that took a point and
       * produced *the* point annotation would have hidden exactly that — the
       * clamp is only visible when the two are measured across a range and
       * their answers compared, which two entries force and one would not.
       */
      type: z.literal('caret'),
      /** The insertion point, in PDF user space. */
      at: annotationPointSchema,
      /**
       * How tall the wedge is, in points (the owner's O5): absent takes the size of the text the caret is placed in, as
       * the kernel reads it there, and MuPDF's own 14 where there is none. Its width follows at MuPDF's 20 to 14.
       */
      size: z.number().min(MIN_CARET_SIZE).max(MAX_CARET_SIZE).optional(),
      /** What the wedge is drawn in. */
      colour: annotationColourSchema,
      opacity: annotationOpacitySchema,
    })
    .strict(),
  z
    .object({
      /**
       * `/Subtype /Polygon` — a closed shape, and a cloud.
       *
       * **ONE MEMBER FOR TWO TOOLS**, which is `line`'s arrangement and is what
       * the format says these are: a cloud is a polygon whose `/BE` names an
       * effect. Measured 2026-09-06 —
       * `Polygon.setBorderEffect('Cloudy')` stores `/BE << /S /C /I 2 >>`, grows
       * `/RD` from `[2 2 2 2]` to `[11 11 11 11]` and pushes the computed
       * `/Rect` past the page edge, because the bumps sit outside the vertices.
       *
       * **The first member built from PRESSES rather than from a drag**
       * ([ADR-0042](../../../../docs/DECISIONS/0042-a-gesture-may-span-several-presses-and-the-tool-says-when-it-is-complete.md)).
       * The payload does not say so and should not: a command is intent, and
       * *these are the corners* is the same intent however the person entered
       * them.
       */
      type: z.literal('polygon'),
      /**
       * The corners, in PDF user space, in order.
       *
       * **Three minimum**, where the polyline's bound is two, and it is the
       * shape's own rule rather than a stricter version of one: two corners
       * closed back on themselves is a line drawn twice, which the `line`
       * member already expresses and draws better.
       *
       * MuPDF closes the shape itself — nothing repeats the first vertex at the
       * end, and a payload that did would put a duplicate corner in `/Vertices`
       * for every polygon this build writes.
       */
      points: z.array(annotationPointSchema).min(3).max(MAX_POLYGON_POINTS),
      /** Solid, or the cloud's scalloped border. */
      border: borderEffectSchema,
      colour: annotationColourSchema,
      opacity: annotationOpacitySchema,
      borderWidth: z.number().min(0).max(MAX_ANNOTATION_BORDER),
    })
    .strict(),
  z
    .object({
      /**
       * `/Subtype /PolyLine` — an open run of segments.
       *
       * **NO BORDER EFFECT, and it is measured rather than an oversight.**
       * MuPDF 1.28.0 answers `setBorderEffect` on a `/PolyLine` with *"PolyLine
       * annotations have no BE property"*, so a cloud cannot be an open shape
       * and this member has no field for one. That is the redact mark's rule
       * arriving a second time: a field the writer of record refuses is a value
       * a person could set that nothing could apply.
       *
       * It is also why this is a separate member from `polygon` rather than one
       * with a flag. The two differ in the minimum they accept AND in whether a
       * border effect is expressible, and a shared member would have had to
       * carry a field legal for half of its own values.
       */
      type: z.literal('polyline'),
      /**
       * The points, in PDF user space, in order.
       *
       * **Two minimum**: an open run of one segment is a line, which is legal
       * and is what a person gets if they finish after two presses. Unlike the
       * polygon, nothing closes it.
       */
      points: z.array(annotationPointSchema).min(2).max(MAX_POLYGON_POINTS),
      colour: annotationColourSchema,
      opacity: annotationOpacitySchema,
      borderWidth: z.number().min(0).max(MAX_ANNOTATION_BORDER),
    })
    .strict(),
  z.discriminatedUnion('over', [
    // OVER TEXT, as it always was: `over` is optional so every highlight sent before the area form existed still parses.
    textMarkupDraft('highlight').extend({ over: z.literal('text').optional() }),
    z
      .object({
        /**
         * `/Subtype /Highlight` over an AREA (the owner's O7): a box dragged over anything — a picture, a scan, a
         * diagram — highlighted as words are, with one quad covering the box. The format's own highlight rather than a
         * tinted square, so other readers draw it as a highlight in its blend, and the walk names it `highlight`: the
         * difference is the gesture, as a redaction's region and text are one kind.
         */
        type: z.literal('highlight'),
        over: z.literal('area'),
        /** The box highlighted, in PDF user space. */
        rect: annotationRectSchema,
        colour: annotationColourSchema,
        opacity: annotationOpacitySchema,
      })
      .strict(),
  ]),
  textMarkupDraft('underline'),
  textMarkupDraft('strikeout'),
  measureDraft('measure-distance', 2),
  // THREE POINTS FOR AN AREA and two for a perimeter, which is the same
  // distinction `polygon` and `polyline` carry: a closed shape needs three to
  // enclose anything, and an open run of one segment is a legal thing to
  // measure.
  measureDraft('measure-area', 3),
  measureDraft('measure-perimeter', 2),
  z
    .object({
      /**
       * `/Subtype /FreeText` with `/IT /FreeTextCallout` — a note with a line
       * pointing at what it is about.
       *
       * ## Its own member rather than a field on `text-box`
       *
       * The two write the same subtype, and that is where the resemblance ends.
       * A text box is placed by one drag; a callout is a point AND a box, and
       * an optional `at` on the text-box member would be a field legal for half
       * its values with a tool that can never fill it — the shape this schema
       * rejected for the cloud's border effect and for the same reason.
       *
       * ## MEASURED: `/IT` is what makes it a callout, and MuPDF does not write
       * it
       *
       * 2026-09-06, MuPDF 1.28.0. `setCalloutPoint` and `setCalloutLine` store
       * `/CL` and nothing else — no `/IT` — and the annotation's `/Rect` stays
       * the text box's. Written by hand through the object API, `/IT
       * /FreeTextCallout` makes MuPDF **expand `/Rect` to cover the leader
       * line** and record the inset back to the box in `/RD`. So the key is
       * load-bearing rather than decorative: without it the rectangle a reader
       * hit-tests against excludes the line, and PDF 32000 says `/CL` applies
       * only where `/IT` names a callout.
       *
       * ## Two points of leader, and the elbow is OWED
       *
       * The payload carries where it points and where the note sits, and MuPDF
       * computes which edge of the box the line meets. A three-point leader with
       * a knee needs a press the gesture can tell apart from the box's corner,
       * which is a tool question rather than a payload one.
       */
      type: z.literal('callout'),
      /** What it points AT, in PDF user space. */
      at: annotationPointSchema,
      /** The box the note sits in. */
      rect: annotationRectSchema,
      /** What it says. `text-box`' field and its rules. */
      text: z.string().min(1).max(MAX_ANNOTATION_TEXT),
      colour: annotationColourSchema,
      opacity: annotationOpacitySchema,
      fontSize: z.number().min(MIN_ANNOTATION_FONT).max(MAX_ANNOTATION_FONT),
      /** The typeface, {@link ANNOTATION_FONTS}: the base-14 class, which `family` decides where both are sent. */
      font: annotationFontSchema,
      /** The family by name ({@link annotationFamilySchema}); absent, the box is set in `font`'s base-14 face. */
      family: annotationFamilySchema.optional(),
      /** The side the lines sit against, {@link TEXT_DIRECTIONS}. */
      direction: textDirectionSchema,
    })
    .strict(),
  z
    .object({
      /**
       * `/Subtype /FreeText` with `/IT /FreeTextTypeWriter` — words typed onto
       * the page, with no box around them.
       *
       * ## What separates it from `text-box` had to be MADE REAL
       *
       * The two write the same subtype and the same three calls, and until
       * 2026-09-07 they would have produced identical documents: a text box
       * drew no box. Measured — `createAnnotation('FreeText')` leaves
       * `/BS << /W 0 >>` and MuPDF's appearance stream is `0 w … re W n`, a
       * clip with no stroke. Two controls whose output cannot be told apart is
       * the display-only sin with a second button on it.
       *
       * So the text box gained the border its name promises and this one keeps
       * none, which is what a typewriter is. The key is written too, because
       * `/IT` is what a reader's own editing tools consult, and the format's
       * default for an absent `/IT` is `FreeText` — so the box says nothing and
       * these two say what they are.
       */
      type: z.literal('typewriter'),
      /** The box the words are laid out in, in PDF user space. */
      rect: annotationRectSchema,
      /** What it says. `text-box`' field and its rules. */
      text: z.string().min(1).max(MAX_ANNOTATION_TEXT),
      colour: annotationColourSchema,
      opacity: annotationOpacitySchema,
      fontSize: z.number().min(MIN_ANNOTATION_FONT).max(MAX_ANNOTATION_FONT),
      /** The typeface, {@link ANNOTATION_FONTS}: the base-14 class, which `family` decides where both are sent. */
      font: annotationFontSchema,
      /** The family by name ({@link annotationFamilySchema}); absent, the box is set in `font`'s base-14 face. */
      family: annotationFamilySchema.optional(),
      /** The side the lines sit against, {@link TEXT_DIRECTIONS}. */
      direction: textDirectionSchema,
      /** The words as runs, `text-box`' field and its rule. */
      words: z.array(annotationTextRunSchema).min(1).max(MAX_TEXT_RUNS).optional(),
    })
    .strict(),
  z
    .object({
      /**
       * `/Subtype /Stamp` with a word on it — one of the {@link BUILT_IN_STAMPS}, drawn by the engine from the name
       * alone, so the library needs no artwork (the owner's decision of 2026-09-28; B10 bans committing binaries).
       *
       * A person's own image stamp is NOT this member: its bytes are main's, and it is placed by `placeImage`.
       */
      type: z.literal('stamp'),
      stamp: builtInStampSchema,
      /** The box the stamp is fitted into, in PDF user space. The engine keeps the stamp's own proportions inside it. */
      rect: annotationRectSchema,
      colour: annotationColourSchema,
      opacity: annotationOpacitySchema,
    })
    .strict(),
]);

/** One annotation, as the tool that drew it describes it. */
export type AnnotationDraft = z.infer<typeof annotationDraftSchema>;


/**
 * What a READER may call an annotation it found — every kind this build writes,
 * plus `'other'`.
 *
 * ## It lives here because {@link annotationDraftSchema} is the authority
 *
 * This list used to be spelt out a second time, inside `document.annotations`'
 * answer schema, and the two were kept in step by hand. That is B3a's shape
 * exactly: *which kinds does this build write* is a question the draft union
 * already answers, and a second statement of it agrees most of the time.
 *
 * The sticky note is what found it. Adding a member to the union above reddened
 * the build at the channel — which is the *good* direction, because
 * `ListedAnnotation`'s kind is derived and TypeScript could see the two lists
 * disagree. The other direction is the quiet one: a name added to the channel's
 * enum that no tool writes is a label the catalogue carries and nothing can
 * reach, and nothing at all would have reported it.
 *
 * ## Asserted rather than computed, and that is deliberate
 *
 * Deriving the enum from `annotationDraftSchema.options` would mean mapping over
 * the members, which produces `string[]` — `z.enum` would then answer a schema
 * whose inferred type is `string`, and every reader that switches on a kind
 * would lose its exhaustiveness check. So the list is written and the
 * relationship is a **compile-time assertion in both directions**, which costs
 * two type aliases and keeps the union narrow.
 *
 * Both directions, because they fail differently and only one of them is loud:
 * a missing name is a kind the kernel can produce and the channel cannot carry,
 * and an extra one is a label nothing will ever produce.
 */
export const annotationKindNameSchema = z.enum([
  'square',
  'circle',
  'line',
  'ink',
  'redact',
  'text-box',
  'sticky-note',
  'caret',
  // ONE NAME FOR THE POLYGON AND THE CLOUD, because a reader is being told what
  // is on the page and both are `/Polygon`. The border effect separates the two
  // tools, not the two objects — the same reason a line and an arrow share a
  // name here.
  'polygon',
  'polyline',
  // THREE NAMES FOR THREE SUBTYPES, unlike the pair above, and the difference is
  // what the file says: a cloud and a polygon are both `/Polygon`, where these
  // are `/Highlight`, `/Underline` and `/StrikeOut`. A reader is told what the
  // object is.
  'highlight',
  'underline',
  'strikeout',
  // A NAME OF ITS OWN, although a callout is a `/FreeText` like a text box —
  // and this is the pair the polygon/cloud rule does NOT cover. What separates
  // them is `/IT /FreeTextCallout`, a key in the file rather than a tool's
  // vocabulary, so a reader looking at a callout is looking at something the
  // document itself distinguishes.
  'callout',
  // THE THIRD `/FreeText` KIND, and the three are separated by `/IT` rather
  // than by the subtype — which is a fact about the file and not a tool's
  // vocabulary, so a reader is being told what the document says.
  'typewriter',
  // THREE MORE NAMES SEPARATED BY `/IT` RATHER THAN BY SUBTYPE, the callout's
  // rule on the geometry kinds: a dimension is a `/Line`, `/Polygon` or
  // `/PolyLine` that the file says is a measurement.
  'measure-distance',
  'measure-area',
  'measure-perimeter',
  // EVERY `/Stamp`: a built-in word stamp and a placed image are one subtype, and a reader is told what the object
  // is — a stamp — whichever tool made it.
  'stamp',
  'other',
]);

/** What a reader may call an annotation. See {@link annotationKindNameSchema}. */
export type AnnotationKindName = z.infer<typeof annotationKindNameSchema>;

/** Every kind a tool can write has a name a reader can use. */
const _everyDraftIsNameable: AnnotationDraft['type'] extends AnnotationKindName ? true : never =
  true;

/** And no name exists that no tool writes — `'other'` being the one exception. */
const _everyNameIsWritten: Exclude<AnnotationKindName, 'other'> extends AnnotationDraft['type']
  ? true
  : never = true;

/**
 * What a reader may call an AcroForm field.
 *
 * `annotationKindNameSchema`'s argument, one form along: `/FT` is a `/Name` and
 * a document is hostile by invariant 25's premise, so passing the document's
 * own string through would be an arbitrary value reaching a renderer that has
 * to label it — and B9 bans a literal user-facing string, so there would be no
 * key for a type nobody anticipated.
 *
 * **The six the row names, plus two.** `docs/FEATURES.md`'s D5 row asks for
 * *text, checkbox, radio, dropdown, listbox, signature*. `button` is here
 * because a push button is a widget a form carries and a panel that omitted it
 * would be describing a document it had edited; `other` is the honest answer
 * for the rest, and the field is listed rather than dropped for the reason its
 * annotation counterpart is.
 *
 * **Named for what a person calls them**, not for what the format does:
 * MuPDF answers `radiobutton` and `combobox`, and a reader is shown `radio` and
 * `dropdown` because those are the words on the form the document came from.
 */
/**
 * How a field's border is drawn (`/BS /S`: S, D, B, I, U), and the kinds whose border Monstera draws in a style other than
 * solid (ADR-0230): a list box's and a push button's stay solid, so their Properties offer none.
 */
export const FIELD_BORDER_STYLES = ['solid', 'dashed', 'beveled', 'inset', 'underline'] as const;
export const BORDER_STYLE_FIELD_KINDS = ['text', 'dropdown', 'checkbox', 'radio'] as const;

/** The mark a tick box or a radio shows when on (`/MK /CA`, ZapfDingbats as another widely used PDF editor writes it), drawn by Monstera (ADR-0230). */
export const FIELD_CHECK_STYLES = ['check', 'circle', 'cross', 'diamond', 'square', 'star'] as const;

/** The most a validation range may name either way: past any number a form holds, short of what loses integer precision. */
export const MAX_FIELD_RANGE = 1e15;

/**
 * A number field's range (ADR-0230 Decision 5): the least and the most it accepts, either open where `null`, written as
 * `AFRange_Validate` and never run, checked where the field is filled.
 */
export const fieldRangeSchema = z
  .object({
    min: z.number().min(-MAX_FIELD_RANGE).max(MAX_FIELD_RANGE).nullable(),
    max: z.number().min(-MAX_FIELD_RANGE).max(MAX_FIELD_RANGE).nullable(),
  })
  .strict()
  .refine((range) => range.min !== null || range.max !== null, 'a range names at least one end')
  .refine((range) => range.min === null || range.max === null || range.min <= range.max, 'the least is not more than the most');

/** See {@link fieldRangeSchema}. */
export type FieldRange = z.infer<typeof fieldRangeSchema>;

/** The largest type size a field's look carries, the Properties pane's own bound. */
export const MAX_FIELD_LOOK_SIZE = 1000;

/** The furthest first-shown row a list box's look carries: past any list a person scrolls. */
export const MAX_FIELD_LOOK_TOP = 65_535;

/**
 * How a dropdown or a list box is drawn (the owner's F1): the type size in points (0 for the format's *automatic*), the
 * text colour, the background or `null` where the paper shows, and the first row a list shows. The page draws its choice
 * control in these rather than in the application's theme, so it covers the document's own drawing of the field exactly
 * once.
 */
export const fieldLookSchema = z
  .object({
    size: z.number().min(0).max(MAX_FIELD_LOOK_SIZE),
    text: annotationColourSchema,
    fill: annotationColourSchema.nullable(),
    top: z.number().int().nonnegative().max(MAX_FIELD_LOOK_TOP),
  })
  .strict();

/** See {@link fieldLookSchema}. */
export type FieldLook = z.infer<typeof fieldLookSchema>;

/**
 * The field kinds whose value Monstera's own appearance draws in a real font (ADR-0229 Decision 4): a text field and a
 * dropdown. Every other kind is offered the standard faces alone, and the writer refuses a family on it, so the picker and
 * the writer read one list.
 */
export const REAL_FONT_FIELD_KINDS = ['text', 'dropdown'] as const;

export const formFieldKindSchema = z.enum([
  'text',
  'checkbox',
  'radio',
  'dropdown',
  'listbox',
  'signature',
  'button',
  'other',
]);

/** What a reader may call a form field. See {@link formFieldKindSchema}. */
export type FormFieldKind = z.infer<typeof formFieldKindSchema>;

/**
 * The scripts a field carries that Monstera does NOT run (invariant 24, the owner's decision of 2026-10-18): a
 * calculation, a validation, a format or a keystroke filter that is not one of the standard calls this build reads as
 * data (`AFSimple_Calculate`, `AFNumber`, `AFPercent`, `AFDate`, `AFTime`), and a JavaScript action on any of the
 * field's triggers, a button's press among them. A standard call is not here: it works.
 */
export const FIELD_SCRIPTS = ['calculation', 'validation', 'format', 'keystroke', 'action'] as const;
export const fieldScriptSchema = z.enum(FIELD_SCRIPTS);
/** See {@link FIELD_SCRIPTS}. */
export type FieldScript = z.infer<typeof fieldScriptSchema>;

/**
 * Which encoding a form-data export or import is in.
 *
 * **Declared once and read by four boundaries** — the renderer's ask, the host
 * channel, the picker's filter and the encoder's branch. A second spelling
 * anywhere would be a fifth opinion about which formats this build supports,
 * and it would agree with this one until a format was added.
 *
 * The three are the row's, and each is here for a different reason: FDF is
 * PDF's own, XFDF is the one every other tool exchanges, and JSON is the one a
 * script can read without a library. `@monstera/kernel` writes all three —
 * MuPDF declares no FDF symbol at all, measured 2026-09-08.
 */
export const formDataFormatSchema = z.enum(['json', 'xfdf', 'fdf']);

/** See {@link formDataFormatSchema}. */
export type FormDataFormat = z.infer<typeof formDataFormatSchema>;

/**
 * What the engine host encodes form data as: a file's three, and HTML form data, which only a push button's Submit
 * sends (ADR-0259 Decision 6). A separate enum so the renderer's Export form data is not offered a format it has no
 * file type for.
 */
export const encodedFormDataFormatSchema = z.enum([...formDataFormatSchema.options, 'html']);
/** See {@link encodedFormDataFormatSchema}. */
export type EncodedFormDataFormat = z.infer<typeof encodedFormDataFormatSchema>;

/**
 * How many characters a filled field may carry.
 *
 * {@link MAX_ANNOTATION_TEXT}'s number and its argument, stated separately for
 * that constant's own reason: this bounds what a renderer may send **in** to a
 * form, and a document's `/MaxLen` is the document's opinion rather than this
 * boundary's. Generous enough that no value a person types into a form meets
 * it, so a refusal here is evidence something built the command from a file
 * rather than from a control.
 */
export const MAX_FIELD_VALUE = 4096;

/**
 * How many options a fill of a list that takes several values may name, and how long each may be. A request's worst is
 * measured with every character at its widest JSON escape, six bytes (`hostRoutes.test.ts`), so the product must sit
 * inside one 262,144-byte frame of the engine host's pipe with room for the rest of the command: 128 options of 256
 * characters is 196,608 bytes at worst. A list with more chosen at once is not a list a person picks from.
 */
export const MAX_FILLED_CHOICES = 128;
export const MAX_FILLED_CHOICE = 256;

/**
 * What a fill puts in a field, split by WHAT IS BEING SET rather than by the
 * field's type.
 *
 * ## The three members are MuPDF's three mutators, and that is not a coincidence
 *
 * Measured 2026-09-07 against `mupdf.d.ts:812-834`: `PDFWidget` declares
 * `setTextValue`, `setChoiceValue` and `toggle()`, and nothing else. There is no
 * setter that names a state. So these are the three writes that exist, and a
 * payload member for a fourth would be a promise the writer of record cannot
 * keep.
 *
 * ## The discriminant makes the wrong pairing unsendable, not merely refused
 *
 * A field's kind is a property of the **document**, so no payload type can be
 * conditional on it — the refusal happens at apply, and it has to, because the
 * document is the only thing that knows. What the union does is stop the
 * *intent* being ambiguous: there is no way to spell *set this text field to
 * true*, and a caller that means to tick a box cannot express it as a string
 * that happens to read `"Yes"` — which is the exact confusion `ListedField`
 * exists to prevent on the way out (B5 over a comment, both directions).
 *
 * ## And every type rule below is OURS, because MuPDF applies none
 *
 * Measured 2026-09-07, six attempts and six successes with no throw:
 * `setTextValue` lands on a read-only field and on a push button,
 * `setChoiceValue` stores an option the document does not offer and lands on a
 * text field, `setTextValue` lands on a listbox, and `toggle()` on a text field
 * silently does nothing. The engine will write whatever it is asked, so the
 * refusals live in this build's apply and are proven there.
 */
export const fieldFillSchema = z.discriminatedUnion('set', [
  z
    .object({
      set: z.literal('text'),
      /** What the field should say. Empty clears it. */
      text: z.string().max(MAX_FIELD_VALUE),
    })
    .strict(),
  z
    .object({
      set: z.literal('choice'),
      /**
       * One of the options the document offers.
       *
       * **Membership is checked against the document, not here.** `/Opt` is the
       * document's list and this schema cannot see it; what the kernel refuses
       * is an option that is not in it, because MuPDF stores an unlisted value
       * happily — measured, `setChoiceValue('Professor')` against
       * `["Dr","Mr","Ms"]` reads back as `Professor`.
       */
      option: z.string().max(MAX_FIELD_VALUE),
    })
    .strict(),
  z
    .object({
      set: z.literal('choices'),
      /**
       * Several of the options a list that takes several values offers, in the document's order (ADR-0226 Decision
       * 5). Empty clears it. A list that takes one value refuses this, as a text field refuses a choice: the document
       * decides, at apply.
       */
      options: z.array(z.string().max(MAX_FILLED_CHOICE)).max(MAX_FILLED_CHOICES).readonly(),
    })
    .strict(),
  z
    .object({
      set: z.literal('button'),
      /**
       * Whether the named widget should end up on.
       *
       * **A state, not a toggle**, and the difference is measured: MuPDF's
       * `toggle()` is keyed on `/AS` — what a viewer paints — so on a document
       * whose `/V` and `/AS` disagree one call does something different from
       * what it does on a consistent one. A payload spelt *flip it* would carry
       * that ambiguity to every caller.
       */
      on: z.boolean(),
    })
    .strict(),
]);

/** What a fill puts in a field. See {@link fieldFillSchema}. */
export type FieldFill = z.infer<typeof fieldFillSchema>;

/**
 * Fills one AcroForm field.
 *
 * ## ONE WIDGET, named by its place in the WIDGET walk
 *
 * `removeAnnotation`'s handle on the other walk, and it has to be its own:
 * measured 2026-09-07, a page carrying seven widgets and nothing else answers
 * **0** annotations and **7** widgets, so the two walks share no entries and an
 * annotation handle can never name a field
 * ([ADR-0041](../../../docs/DECISIONS/0041-an-annotation-is-named-by-its-place-in-a-walk-and-a-version.md)
 * measured the same filtering from the other side).
 *
 * **Not the field's name**, which is what a form's own vocabulary would
 * suggest: a radio group is one field with several widgets, and both of the
 * fixture's answer `applicant.post`. A command keyed on the name could not say
 * which option to select — it is the one question a radio group asks.
 *
 * ## One field per command, unlike its annotation neighbours
 *
 * `removeAnnotation` and `styleAnnotation` take a list, because a person
 * selects several comments and acts on them together. Nobody fills two fields
 * with one gesture, and the singular shape is what makes this the **first
 * invertible command on either walk**: `CommandPrior` carries one value per
 * command, and a list is exactly what stopped the other three from recording a
 * prior.
 */
/**
 * When a push button's action runs (ADR-0259 Decision 1): `up` is its `/A`, run when it is pressed and let go, and
 * `down`, `enter` and `exit` are its `/AA /D`, `/E` and `/X`. In the order a person meets them.
 */
export const FIELD_ACTION_TRIGGERS = ['up', 'down', 'enter', 'exit'] as const;
export const fieldActionTriggerSchema = z.enum(FIELD_ACTION_TRIGGERS);
/** See {@link FIELD_ACTION_TRIGGERS}. */
export type FieldActionTrigger = z.infer<typeof fieldActionTriggerSchema>;

/**
 * A push button's triggers that have actions, as a field LISTING carries them (ADR-0259 Decision 4): `runs`, those with
 * at least one action a press carries out, and `kept`, those with one that is the document's content and never run.
 *
 * ONE SHAPE for both listings that carry it, the renderer's (`document.formFields`) and the engine host's
 * (`engine/form-fields`), and here because the host may load this module and not the renderer's channel map. The
 * host's copy of the field was given neither this nor `hidden` when the kernel's listing gained them, and refused its
 * own answer for every form with a button that has actions: "The form fields in this document could not be read" in
 * the live application (2026-10-22), while every renderer test, whose kernel is stubbed, passed.
 */
export const listedFieldActionsSchema = z
  .object({
    runs: z.array(fieldActionTriggerSchema).max(FIELD_ACTION_TRIGGERS.length).readonly(),
    kept: z.array(fieldActionTriggerSchema).max(FIELD_ACTION_TRIGGERS.length).readonly(),
  })
  .strict();

/** How many actions one push button may carry, on all its triggers together (ADR-0259 Decision 1). */
export const MAX_BUTTON_ACTIONS = 8;

/**
 * How far along one trigger's `/Next` chain a reading goes. A document's chain may be longer than an edit writes, and a
 * chain past this is read as kept, never run in part (ADR-0259 Decision 5).
 */
export const MAX_ACTION_CHAIN = 32;

/**
 * Which action of a pressed button a command carries out (ADR-0259 Decision 3): the button by its place in the widget
 * walk at a version, the trigger, and the step's place along that trigger's chain. Never the action itself: the kernel
 * or `main` reads it from the document, so a renderer can choose only among actions the document holds.
 */
const buttonStepShape = {
  /** Zero-based index of the page the button sits on. */
  page: z.number().int().nonnegative(),
  /** Its position in the widget walk that produced the answer this names. */
  index: z.number().int().nonnegative(),
  trigger: fieldActionTriggerSchema,
  /** Zero-based, along the trigger's chain as the document holds it, kept actions counted. */
  step: z.number().int().min(0).max(MAX_ACTION_CHAIN - 1),
  /** The version that answer carried. Refused if the document has moved. */
  version: docVersionSchema,
} as const;

/**
 * Carries out a Reset form action of the button a person pressed (the owner's F7, ADR-0259): every field it names, or
 * every field but those, back to its default (`/DV`, else empty or off), as one step a person can undo.
 *
 * ## The button names the fields, and the document is where that is read
 *
 * `/ResetForm` is one of the standard's actions (ISO 32000-1, 12.6.4.12), not a script, and its `/Fields` and `/Flags`
 * are the document's. So this names the BUTTON's step, and the kernel reads the action off it; a payload that listed
 * the fields would be a second reading of `/Fields` composed in the renderer.
 */
export const resetFormSchema = z.object({ kind: z.literal('resetForm'), ...buttonStepShape }).strict();

/**
 * Clears everything typed into the form (the owner's R23, 2026-10-21: *"some forms might not even have a reset
 * button"*): every field back to its default (`/DV`, else empty or off), as one step a person can undo. A signature is
 * left as it is.
 *
 * **NAMES NOTHING**, so it carries no version: *clear this form* is the same request whatever moved since it was asked,
 * which is `replaceAllText`'s reason. The reset itself is the one a button's Reset form action runs (`resetFields` in the
 * kernel), so a press of such a button and this command cannot clear a form differently.
 */
export const resetWholeFormSchema = z.object({
  kind: z.literal('resetWholeForm'),
}).strict();

/**
 * Carries out a Show or hide fields action of the button a person pressed (ADR-0259): every widget of each field its
 * `/T` names shown or hidden as its `/H` says, as one step a person can undo. Names the BUTTON's step, for
 * {@link resetFormSchema}'s reason: the fields are the document's to say, read again by the kernel.
 */
export const showHideFieldsSchema = z.object({ kind: z.literal('showHideFields'), ...buttonStepShape }).strict();

export const fillFormFieldSchema = z.object({
  kind: z.literal('fillFormField'),
  /** Zero-based index of the page the widget sits on. */
  page: z.number().int().nonnegative(),
  /** Its position in the widget walk that produced the answer this names. */
  index: z.number().int().nonnegative(),
  value: fieldFillSchema,
  /** The version that answer carried. Refused if the document has moved. */
  version: docVersionSchema,
}).strict();

/**
 * Add one annotation to one page.
 *
 * §3's matrix at `docs/ARCHITECTURE.md`:386 puts *Annotations (all types),
 * appearance streams* on MuPDF, so this is written through the structural
 * writer of record rather than composed into the content stream. That is a
 * classification and not a preference: an annotation is an object in
 * `/Annots` with its own appearance stream, which is what makes it selectable,
 * editable and erasable later; drawing the same rectangle into `/Contents`
 * would produce a document that looks identical and has no annotation in it.
 *
 * ## One page, and one annotation
 *
 * A tool commits one shape at the end of one drag, so a command carrying a list
 * would have exactly one member at every call site this stage builds. The
 * multi-page form Stage 3 does name — *stamps: multi-page apply* — repeats an
 * annotation across a scope, which is a different intent with a different undo,
 * and it takes the scope union `cropPages` introduced rather than widening this.
 */
/**
 * How long an annotation's author (`/T`) may be, in characters — a person's name, not a note. Bounded
 * because every string that crosses is, and a document's own `/T` is hostile input when it is read.
 */
export const MAX_ANNOTATION_AUTHOR = 128;
export const annotationAuthorSchema = z.string().max(MAX_ANNOTATION_AUTHOR);

/**
 * An annotation's creation instant, as ISO 8601 in UTC (`2026-09-24T09:38:00.000Z`). The format bounds
 * it in practice; the `max` bounds it in the schema, which is what invariant L11's sweep reads — a
 * pattern is not a length. 40 is past the longest instant the format allows (six-digit years and
 * fractional seconds included) and far below anything worth carrying.
 */
export const annotationInstantSchema = z.iso.datetime().max(40);

/**
 * Who made an annotation and when, carried by every command that creates one (ADR-0103 Decision 1).
 *
 * **In the payload, not read from a clock in the kernel.** The creation commands are declared
 * reproducible — the same command against the same bytes writes the same bytes — and a date stamped
 * by the engine would make every replay write a different one. Here the moment is part of the
 * intent. `created` is an ISO 8601 instant in UTC, which is what `/CreationDate` is written from.
 */
export const annotationStampSchema = z
  .object({
    author: annotationAuthorSchema,
    created: annotationInstantSchema,
  })
  .strict();
export type AnnotationStamp = z.infer<typeof annotationStampSchema>;

export const addAnnotationSchema = z.object({
  kind: z.literal('addAnnotation'),
  /** Zero-based index of the page it goes on. */
  page: z.number().int().nonnegative(),
  /** What was drawn. */
  annotation: annotationDraftSchema,
  /** Who drew it and when (ADR-0103). */
  stamp: annotationStampSchema,
}).strict();

/**
 * How many annotations one removal may name.
 *
 * `MAX_POLYGON_POINTS`' kind of bound and not the channel's: this is **intent**
 * — how many marks a person selected on one page — where `ANNOTATIONS_PART`
 * bounds one part of a document-scaled read. The two numbers are deliberately
 * unrelated and stated separately: two bounds that happen to agree are not one
 * bound.
 *
 * Far past what a marquee over one page collects and far short of what a
 * hostile renderer could try.
 */
export const MAX_REMOVED_ANNOTATIONS = 1024;

/**
 * Removes annotations on one page, named by where they sat in a walk the caller
 * has seen.
 *
 * ## PLURAL, and it became plural the day something could select two
 *
 * This carried one `index` until the select tool, and one index cannot express
 * *delete these*. Not for want of trying: a caller could send one command per
 * annotation, in **descending** index order so the removals below stay valid,
 * taking the new version from each answer. That works, and it is wrong twice
 * over. It makes deleting five marks five undo steps, when a person made one
 * decision. And *descending order keeps the rest valid* is a rule about the
 * kernel's own walk, held in a loop in the renderer — the second opinion B3a
 * spends its time on, about the one question ADR-0041 exists to answer.
 *
 * With the list on this side the rule dissolves rather than moving: the kernel
 * resolves all of them first, and a resolved annotation is a handle to an
 * object rather than a position. `deletePages([3, 5])` is the precedent on the
 * neighbouring noun.
 *
 * ## ONE PAGE, because a selection cannot span two
 *
 * The overlay is mounted per page and a gesture belongs to the page it started
 * on, so neither a click nor a marquee can reach a second one. A payload of
 * `{ page, index }` pairs would be a shape nothing can currently produce —
 * built ahead of its caller, and unexercised in the direction that matters. The
 * day a surface can select across pages is the day this gains that shape.
 *
 * ## The version is part of the NAME, not a precaution beside it
 *
 * [ADR-0041](../../../docs/DECISIONS/0041-an-annotation-is-named-by-its-place-in-a-walk-and-a-version.md).
 * `page` and `index` locate an annotation in `document.annotations`' answer, and
 * that answer is a total order over a fixed set **for one version only** —
 * across versions the pair is not an identity at all, it is arithmetic that
 * still lands somewhere. So the three fields are one name, and the kernel
 * refuses the command when the document has moved rather than acting on two
 * thirds of it.
 *
 * The failure it prevents leaves no trace: a stale index is in range, names a
 * real annotation and deletes it, and the document afterwards is well formed.
 *
 * ## The index is the WALK's, which the reader must not re-derive
 *
 * Not a position in the page's `/Annots` array. MuPDF filters widgets out of
 * the walk, so on a page carrying form fields the two differ by the number of
 * fields above the annotation — and both are in range. `pageAnnotations.ts`
 * mints it and resolves it; nothing else computes either.
 */
export const removeAnnotationSchema = z.object({
  kind: z.literal('removeAnnotation'),
  /** Zero-based index of the page they sit on. */
  page: z.number().int().nonnegative(),
  /**
   * Their positions in the walk that produced the answer this names.
   *
   * **Order is not part of the intent.** The kernel resolves every index to an
   * annotation *before* deleting any of them, so what a removal shifts is
   * positions and these are no longer positions by then. A caller that had to
   * sort — or that sent one command per annotation in descending order — would
   * be holding a rule about the walk on the wrong side of the boundary.
   *
   * At least one, because a removal of nothing is not a command.
   */
  indices: z.array(z.number().int().nonnegative()).min(1).max(MAX_REMOVED_ANNOTATIONS).readonly(),
  /** The version that answer carried. Refused if the document has moved. */
  version: docVersionSchema,
}).strict();

/**
 * How many annotations one placement may move.
 *
 * {@link MAX_REMOVED_ANNOTATIONS}' number and its argument, stated separately
 * because they are separate bounds: this one is *how many a person is dragging*
 * and that one is *how many they are deleting*, and tying them would move either
 * silently.
 */
export const MAX_PLACED_ANNOTATIONS = 1024;

/**
 * Moves or resizes annotations on one page, each to a rectangle it should now
 * occupy.
 *
 * ## ONE COMMAND FOR BOTH, because the payload says where, not how
 *
 * A nudge is a translation and a handle drag is a scale, and the difference is
 * entirely in the rectangles a surface computes. Two commands would be two
 * declarations, two applies and two undo entries for one operation the format
 * cannot tell apart.
 *
 * ## The rectangle is the annotation's own box, and for four subtypes it is
 * DERIVED from the geometry
 *
 * `Ink`, `Line`, `Polygon` and `PolyLine` have no `/Rect` to set — MuPDF refuses
 * `getRect` on them and computes the rectangle from the points. So the kernel
 * maps the geometry from the box it currently occupies into this one, which is
 * what makes a polygon draggable at all rather than a subtype the tool has to
 * exclude.
 *
 * **A `/Text` and a `/Caret` move but do not resize.** MuPDF clamps their boxes
 * (`pageAnnotations.ts` carries the measurement), so a request to make a note
 * bigger stores the same box in the new place. That is the engine's rule
 * arriving intact rather than a refusal invented here.
 *
 * ## Plural for `removeAnnotation`'s reason
 *
 * Nudging four selected marks is one decision and must be one version bump, or
 * three of the four handles are stale before the second command is sent.
 */
export const placeAnnotationSchema = z.object({
  kind: z.literal('placeAnnotation'),
  /** Zero-based index of the page they sit on. */
  page: z.number().int().nonnegative(),
  /** Where each named annotation should end up. Order carries no meaning. */
  placements: z
    .array(
      z.object({
        /** Its position in the walk that produced the answer this names. */
        index: z.number().int().nonnegative(),
        /** The box it should occupy, in PDF user space. */
        rect: annotationRectSchema,
      }).strict(),
    )
    .min(1)
    .max(MAX_PLACED_ANNOTATIONS)
    .readonly(),
  /** The version that answer carried. Refused if the document has moved. */
  version: docVersionSchema,
}).strict();

/**
 * Moves a line's ends, or a polygon's or polyline's corners, each to where it is asked for (the owner's O8).
 *
 * **Its own command and not a placement by points**, for two reasons. A placement maps the mark's box onto another, and a
 * hand-drawn line is never quite flat: its box is a point or two tall, so stretching it by a taller box scales that slope
 * into a diagonal (measured in `pageAnnotations.test.ts`). And `placeAnnotation` names up to a thousand marks, so points
 * on each would size the command past the host's frame; a reshape is one mark's handle, so it names one.
 *
 * The points are in PDF user space, as many as the mark has and in the order the walk lists them
 * (`document.annotations`' `points`), so a reshape moves points and neither adds nor removes one.
 */
export const reshapeAnnotationSchema = z
  .object({
    kind: z.literal('reshapeAnnotation'),
    /** Zero-based index of the page it sits on. */
    page: z.number().int().nonnegative(),
    /** Its position in the walk that produced the answer this names. */
    index: z.number().int().nonnegative(),
    points: z.array(annotationPointSchema).min(2).max(LISTED_POINTS_MAX),
    /** The version that answer carried. Refused if the document has moved. */
    version: docVersionSchema,
  })
  .strict();

/**
 * Places an image on one or more pages, as an annotation that can be moved.
 *
 * ## THIS IS BOTH ROWS — place image AND stamps
 *
 * `docs/FEATURES.md` asks for *place image (move/resize/delete)* and *stamps
 * (built-ins + custom image + multi-page apply)* as two rows. Read as documents
 * they are one object: a `/Stamp` whose appearance stream draws an image
 * XObject. What separates them is where the bytes came from and how many pages
 * the command names — a picker and an array — so there is one command and two
 * surfaces, not two commands.
 *
 * **Move, resize and delete are not here** because they already exist:
 * `placeAnnotation` and `removeAnnotation` reach a `/Stamp` through the
 * ordinary walk, exactly as they reach a square.
 *
 * ## The pages are a LIST on one command
 *
 * Stamping ten pages is one decision, so it is one log entry and one undo, and
 * the rectangle is shared because *the same stamp in the same place on every
 * page* is what the feature means. A per-page rectangle would be a different
 * feature nobody asked for, and a loop in a surface would be ten versions of
 * which nine are stale.
 *
 * ## The bytes are here, and they leave before the wire
 *
 * The image *is* the intent, as the text is `watermarkPages'`: its bytes scale
 * with the image and not with the document, so a 40 MB photograph costs the same
 * on a two-page file as on a twenty-thousand-page one, and the renderer never
 * holds it — main reads the file it picked and mints this command straight into
 * the bus. The command is routed
 * to **MuPDF**, which is behind a pipe that carries JSON, and a `Uint8Array`
 * does not survive `JSON.stringify`
 * ([ADR-0044](../../../docs/DECISIONS/0044-an-image-reaches-the-engine-the-way-the-document-does.md)).
 * So the declaration says `asset: 'bytes'`, and the transport writes these
 * bytes into the directory the host was already granted READ on — the one the
 * document itself arrives through. Nothing about that is visible here: the
 * command carries its whole intent, and the log stores it.
 */
export const placeImageSchema = z.object({
  kind: z.literal('placeImage'),
  /**
   * The pages it goes on, as a page set (`pageSet.ts`): *every page* is one run at any length. As a list bounded at
   * 4,096 indices it failed for a document past 4,096 pages (JOURNAL, *No document-size refusals*). A page
   * named twice is refused by the engine, as before.
   */
  pages: pageSetSchema,
  /** The box it occupies on every one of them, in PDF user space. */
  rect: annotationRectSchema,
  /**
   * The image itself.
   *
   * `instanceof` rather than a base64 string, because the command never crosses a
   * boundary that would need encoding and a string would cost a third more memory
   * for the same bytes; and bounded by `MAX_IMAGE_BYTES`, because a file picker is
   * a place a user can hand this application a 4 GB video by mistake.
   *
   * **No `mediaType` beside it**, as a picture embedded by `@cantoo/pdf-lib` has
   * ({@link embeddableImageTypeSchema}): pdf-lib offers `embedJpg` and `embedPng`
   * as two calls, so somebody must choose. This
   * routes to MuPDF, whose `Image` takes bytes and decides — and it decides by
   * reading them, where a caller would be reading a file extension. A field
   * carrying the answer anyway would be a second opinion about a question the
   * decoder already owns (B3a), and the weaker of the two.
   */
  bytes: z.custom<Uint8Array>(
    (value) => value instanceof Uint8Array && value.byteLength <= MAX_IMAGE_BYTES,
    { message: 'not an image this build will place, or larger than the bound' },
  ),
  /** Who placed it and when (ADR-0103). */
  stamp: annotationStampSchema,
}).strict();

/**
 * The URI schemes a link this build writes may carry.
 *
 * ## The list is short because we are the PRODUCER here
 *
 * Invariant 24 says opening a document runs none of its content — no embedded
 * JavaScript, no automatic action. That is a rule about what this application
 * *does with* a document. Writing a link is the other direction: the document
 * we produce travels, and a `javascript:` URI in it is the active content that
 * invariant refuses to run, authored by us for somebody else's reader to meet.
 * Writing what we would not open is the display-only sin turned outward.
 *
 * `file:` is refused for the neighbouring reason: it puts a path off this
 * machine into a document that leaves it, which is a `FileHandle`'s whole
 * argument arriving in a payload nobody thought of as one.
 *
 * So three schemes, and the refusal is in the SCHEMA rather than in a check
 * some caller runs: a link with a scheme this build will not write is
 * unrepresentable (B5), and a surface that wanted one would have to amend this.
 */
export const LINK_SCHEMES = ['https:', 'http:', 'mailto:'] as const;

/**
 * How long a link's URI may be.
 *
 * Intent, so it is bounded for `MAX_ANNOTATION_TEXT`'s reason rather than
 * because a URL cannot be longer: a person types this, and a renderer that
 * could send an unbounded string is one that can send anything.
 */
export const MAX_LINK_URI = 2048;

/**
 * A URI a link may point at — parsed, not pattern-matched.
 *
 * `new URL(...)` is the platform's own parser, which is what decides what a
 * scheme is; a regular expression here would be a second opinion about a
 * grammar that already has one, and it would disagree on exactly the inputs
 * somebody chose deliberately.
 */
/**
 * The platform's URL parser, declared rather than imported.
 *
 * This package compiles with `lib: ["ES2023"]` and `types: []` — no DOM, no
 * Node — because its schemas run in main, in the renderer and inside the engine
 * host, and a lib that named `document` or `process` would let one of them
 * reach for something the others do not have. `URL` is a WHATWG global present
 * in every one of those runtimes and absent from that lib.
 *
 * So this is one line of ambient declaration rather than a widened lib: the
 * alternative was adding `DOM`, which would make the whole browser surface
 * visible in the package whose job is to be environment-free.
 *
 * Only `protocol` is declared, because only `protocol` is used.
 */
declare const URL: new (input: string) => { readonly protocol: string };

export const linkUriSchema = z
  .string()
  .min(1)
  .max(MAX_LINK_URI)
  .refine(
    (value) => {
      try {
        return (LINK_SCHEMES as readonly string[]).includes(new URL(value).protocol);
      } catch {
        return false;
      }
    },
    { message: `not an absolute URL with one of these schemes: ${LINK_SCHEMES.join(' ')}` },
  );

/** Where a link goes. */
export const linkTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('uri'), uri: linkUriSchema }).strict(),
  z
    .object({
      kind: z.literal('page'),
      /** Zero-based, as every page index that crosses this contract is. */
      page: z.number().int().nonnegative(),
    })
    .strict(),
]);

/** Where a link goes. See {@link linkTargetSchema}. */
export type LinkTarget = z.infer<typeof linkTargetSchema>;

/**
 * Adds a link over a rectangle of one page.
 *
 * ## A LINK IS NOT AN ANNOTATION, and that is measured rather than stylistic
 *
 * Measured 2026-09-06 against MuPDF 1.28.0. `PDFPage.createLink(bbox, uri)`
 * makes a `/Link` that `getLinks()` returns and `getAnnotations()` does **not**;
 * `createAnnotation('Link')` makes a different object that appears in the
 * annotation walk, is refused `setRect` — *"Link annotations have no Rect
 * property"* — and does **not** appear in `getLinks()`. Two ways to write the
 * same subtype, with different behaviour, and only one of them produces a link
 * a reader can follow.
 *
 * So this is its own command rather than a member of `annotationDraftSchema`.
 * It also keeps the annotation walk, the eraser and the annotations panel
 * exactly as they were: a link is invisible to all three, and
 * `document.pageLinks` is the read that already answers for them.
 *
 * ## The target is a UNION, not a URI with a convention in it
 *
 * MuPDF spells an internal destination as a URI too — `#page=3&zoom=…` — and it
 * would have been easy to make this one string. Rejected: a page number typed
 * into a URL field is then this build parsing its own convention out of a
 * string, and the schema could not tell a link to page 3 from a link to a site
 * called `#page=3`. The union says which was meant, and the kernel formats it
 * through `formatLinkURI`, which is MuPDF's own rule (B3a).
 */
export const addLinkSchema = z.object({
  kind: z.literal('addLink'),
  /** Zero-based index of the page the link sits on. */
  page: z.number().int().nonnegative(),
  /** The rectangle it covers, in PDF user space. */
  rect: annotationRectSchema,
  target: linkTargetSchema,
  /**
   * Whether the link has a VISIBLE outline in the document itself (the owner's review of 2026-10-07, item 11): `thin` writes
   * a one-point `/Border` in blue, `none` writes an explicit zero-width one, and absent leaves what the engine wrote.
   * **Both are written because a PDF link with no `/Border` is drawn by many viewers as a black rectangle**, and one with
   * none of its own is invisible in others, so a link that is "added" and shows nothing is the standard behaviour that reads as
   * broken. The same field serves a web link and a page link: they are one command.
   */
  border: z.enum(['none', 'thin']).optional(),
}).strict();

/**
 * How a link's outline is drawn in the document (the owner's list of 2026-10-07, item 5.5): none, or a one-point, a three-point
 * or a dashed one-point line. The set is the four a person is offered; a link the document brought with another outline reads
 * back as `other` and is changed to one of these, never left unnamed.
 */
export const LINK_OUTLINES = ['none', 'thin', 'thick', 'dashed'] as const;
export const linkOutlineSchema = z.enum(LINK_OUTLINES);

/**
 * The colour a visible outline is written in when the link has none of its own: a blue that reads on white paper. ONE value,
 * taken by the kernel's writer and by the panel's colour control (which shows it for a link with no colour), so what the
 * control shows is what the writer would write.
 */
export const LINK_OUTLINE_DEFAULT_COLOUR: readonly [number, number, number] = [0, 0.4, 0.8];
export type LinkOutline = z.infer<typeof linkOutlineSchema>;

/**
 * Sets the outline of one link that already exists: how it is drawn, and in what colour.
 *
 * ## A link is named by its PLACE among the page's links, at a version
 *
 * `document.pageLinks` lists a page's links in the engine's order and carries no identity (`captureAddLink` says why that
 * matters for undo). `index` is that position, so the command is the same shape `styleAnnotation` is: rows of an answer the
 * caller was given, refused if the document has moved on since (`version`), because a renumbered page would answer whichever
 * link slid into the place.
 *
 * ## Absent `colour` leaves the colour alone
 *
 * The outline and the colour change one at a time in the panel, as the annotation properties do (ADR-0102). A link with no
 * colour of its own that is made visible is written in the thin outline's blue, so a visible outline is never a black box.
 */
export const setLinkOutlineSchema = z
  .object({
    kind: z.literal('setLinkOutline'),
    /** Zero-based index of the page the link sits on. */
    page: z.number().int().nonnegative(),
    /** The link's position in the page's links, as `document.pageLinks` listed them. */
    index: z.number().int().nonnegative(),
    outline: linkOutlineSchema.optional(),
    colour: annotationColourSchema.optional(),
    /** The version the answer naming this link carried. Refused if the document has moved. */
    version: docVersionSchema,
  })
  .strict()
  // A CHANGE THAT NAMES NOTHING is not a command: it would move the version and put an undo step on a document that did not
  // change.
  .refine((command) => command.outline !== undefined || command.colour !== undefined, {
    message: 'a link outline change names an outline, a colour or both',
  });

/**
 * Moves or resizes one link that already exists, changes where it goes, or both (the owner's O6(c), 2026-10-12).
 *
 * Named as {@link setLinkOutlineSchema} names one: by its place among the page's links, at a version. `rect` is
 * {@link addLinkSchema}'s rectangle in its frame, so a link moved by the select tool's handles is placed by the same
 * conversion that placed it when it was drawn; `target` is its union, so a page typed in Properties is formatted by MuPDF's
 * own rule exactly as one typed on the page was.
 */
export const editLinkSchema = z
  .object({
    kind: z.literal('editLink'),
    /** Zero-based index of the page the link sits on. */
    page: z.number().int().nonnegative(),
    /** The link's position in the page's links, as `document.pageLinks` listed them. */
    index: z.number().int().nonnegative(),
    /** The rectangle it covers after the change, in `addLink`'s frame. */
    rect: annotationRectSchema.optional(),
    /** Where it goes after the change. */
    target: linkTargetSchema.optional(),
    /** The version the answer naming this link carried. Refused if the document has moved. */
    version: docVersionSchema,
  })
  .strict()
  // A CHANGE THAT NAMES NOTHING is not a command, `setLinkOutline`'s reason.
  .refine((command) => command.rect !== undefined || command.target !== undefined, {
    message: 'a link change names a rectangle, a target or both',
  });

/**
 * How many annotations one restyle may name.
 *
 * {@link MAX_PLACED_ANNOTATIONS}' number and its argument, stated separately for
 * the reason those two are: this is *how many a person selected and restyled*,
 * and tying three bounds together moves all of them when one is wrong.
 */
export const MAX_STYLED_ANNOTATIONS = 1024;

/**
 * Changes the appearance of annotations that already exist.
 *
 * ## The OTHER half of the style controls
 *
 * `editing.annotation-colour` and its three neighbours decide what the NEXT mark
 * looks like. This decides what an existing one looks like, which is what a
 * comment styles panel is for — and it is a different command rather than a flag
 * on those settings because the settings are a preference and this is a document
 * mutation with a version, a handle and an undo entry.
 *
 * ## `borderWidth` is OPTIONAL, and that is measured rather than defensive
 *
 * Measured 2026-09-07, MuPDF 1.28.0: `getColor` and `getOpacity` answer on every
 * subtype this build writes, and `setBorderWidth` is **refused** by six of them —
 * *"Redact annotations have no BS property"*, and the same for `Text`, `Caret`,
 * `Highlight`, `Underline` and `StrikeOut`. `hasBorder()` separates them exactly.
 *
 * So a payload that always carried a width would be asking for something the
 * format refuses on more than half the kinds a person can select, and a caller
 * would have to know which — the knowledge this schema exists to keep out of
 * callers. Absent means *leave the width alone*, and the kernel skips a subtype
 * that has none whatever it is asked.
 */
/**
 * The blend modes a person may choose for an annotation (ADR-0103): Multiply lets what is under a
 * mark show through its colour, as a highlighter does; Normal paints over it.
 */
export const annotationBlendSchema = z.enum(['multiply', 'normal']);
export type AnnotationBlend = z.infer<typeof annotationBlendSchema>;

export const styleAnnotationSchema = z
  .object({
    kind: z.literal('styleAnnotation'),
    /** Zero-based index of the page they sit on. */
    page: z.number().int().nonnegative(),
    /** Their positions in the walk that produced the answer this names. */
    indices: z.array(z.number().int().nonnegative()).min(1).max(MAX_STYLED_ANNOTATIONS).readonly(),
    /**
     * Absent leaves each annotation's colour as it is — and the same for the two below.
     *
     * **Each property is optional, because the Properties tab changes one at a time**
     * (ADR-0102). A person who picks a colour for three marks of three opacities has changed their
     * colour; a payload that had to carry an opacity too would set all three to one of them, which
     * is a change nobody asked for arriving with one they did.
     */
    colour: annotationColourSchema.optional(),
    opacity: annotationOpacitySchema.optional(),
    /** Points. */
    borderWidth: z.number().min(0).max(MAX_ANNOTATION_BORDER).optional(),
    /** Written to the dictionary's `/BM` and into the appearance, where viewers read it (ADR-0103). */
    blend: annotationBlendSchema.optional(),
    /**
     * How a text box's words are drawn, set on every text box among those named and skipped on any other mark, as the line
     * width is skipped where a subtype has none. See {@link annotationTextStyleSchema}.
     */
    text: annotationTextStyleSchema.optional(),
    /** The version that answer carried. Refused if the document has moved. */
    version: docVersionSchema,
  })
  .strict()
  // A RESTYLE THAT NAMES NO PROPERTY IS NOT A COMMAND: it would move the version and put an undo
  // step in the log for a document that did not change.
  .refine(
    (command) =>
      command.colour !== undefined ||
      command.opacity !== undefined ||
      command.borderWidth !== undefined ||
      command.blend !== undefined ||
      (command.text !== undefined && Object.values(command.text).some((value) => value !== undefined)),
    { message: 'a restyle names at least one of colour, opacity, line width, blend and a text property' },
  );

/**
 * Rewrites what ONE annotation says — its `/Contents`.
 *
 * ## Singular, where its three neighbours are plural, and that is the intent
 *
 * `removeAnnotation`, `placeAnnotation` and `styleAnnotation` all take a list,
 * because deleting, nudging and restyling a marquee of four marks is one
 * decision a person makes once. **Rewriting text is not**: there is one box to
 * type in and one string to put somewhere, and a payload naming four indices
 * would either have to carry four strings — four decisions in one command — or
 * put the same sentence in all of them, which is not an operation anybody
 * intends. So the index is singular, and a surface that wants to edit four
 * marks sends four commands and gets four undo entries, which is what a person
 * who typed four different things expects to be able to step back through.
 *
 * ## The renderer may NOT say which subtypes carry text
 *
 * The payload is an index and a string. Whether the annotation at that index
 * has anywhere to put it is the kernel's question, answered from the subtype it
 * finds — a renderer-side list of text-bearing kinds would be a second opinion
 * about the format (B3a), and it would be wrong on the day a tool writes a kind
 * nobody added to it. A surface still hides the control for a mark that carries
 * no text; that is a `when` predicate over the walk's own `kind`, which is a
 * different thing from the command deciding what is legal.
 *
 * ## An EMPTY string is allowed, and the INVERSE is who needs it
 *
 * The drafts that create a text-bearing annotation spell `min(1)`, because a
 * note with nothing in it is the display-only defect at document scale: a
 * marker a reader clicks to find nothing. That argument is about a person
 * making one, and it applies just as well to a person emptying one — so the
 * dialog behind this command refuses a blank answer exactly as the note dialog
 * does.
 *
 * What needs the empty string is **undo**. A document may already hold a mark
 * carrying no text — another tool wrote it, or a person typed into a shape —
 * and editing that one captures `''` as its prior. An inverse RESTORES rather
 * than derives, so the schema has to be able to carry the state the document
 * was actually in, which is not the same set as the states a person may ask
 * for.
 */
export const editAnnotationTextSchema = z.object({
  kind: z.literal('editAnnotationText'),
  /** Zero-based index of the page it sits on. */
  page: z.number().int().nonnegative(),
  /** Its position in the walk that produced the answer this names. */
  index: z.number().int().nonnegative(),
  /** What it should say. Bounded by the same number a draft's text is. */
  text: z.string().max(MAX_ANNOTATION_TEXT),
  /** The version that answer carried. Refused if the document has moved. */
  version: docVersionSchema,
}).strict();

/**
 * Rewrites who ONE annotation says made it — its `/T` (ADR-0103 Decision 3).
 *
 * `editAnnotationText`'s shape and its reasons: singular, because one field of one mark is one
 * decision; an empty string allowed, because undo restores a mark that named nobody. The creation
 * time has no such command: a *created* date a person can edit is not one.
 */
export const setAnnotationAuthorSchema = z.object({
  kind: z.literal('setAnnotationAuthor'),
  /** Zero-based index of the page it sits on. */
  page: z.number().int().nonnegative(),
  /** Its position in the walk that produced the answer this names. */
  index: z.number().int().nonnegative(),
  /** Who it should name. */
  author: annotationAuthorSchema,
  /** The version that answer carried. Refused if the document has moved. */
  version: docVersionSchema,
}).strict();

/**
 * Answers one annotation with another — §7's *reply* on the annotation menu.
 *
 * ## The SHAPE is PDF's, not ours (B3a)
 *
 * PDF 32000-1 §12.5.6.2 already defines what a reply is: an annotation carrying
 * `/IRT`, an indirect reference to the annotation it answers, and `/RT` set to
 * `/R` to say the relationship is a reply rather than a grouped set. Nothing
 * here is a design choice — a scheme of our own would be a second opinion about
 * a question the format owns, and every other reader would show the reply as a
 * loose note sitting on top of the one it answers.
 *
 * Measured 2026-09-20 (`scripts/research/annotationReply.mjs`), because a type
 * declaration is not behaviour and MuPDF declares no `/IRT` accessor at all:
 * putting the parent's object under `/IRT` writes a **reference** rather than
 * copying the dictionary inline, the reference survives a save and a reopen,
 * and the walk still enumerates both marks with `/IRT` resolving to the parent's
 * walk index. The inline-copy answer was the one that would have been invisible
 * — it also saves, also reopens, and reads back a dictionary under `/IRT`.
 *
 * ## `index` names the PARENT, and the reply's own identity is not in the payload
 *
 * Like {@link addAnnotationSchema}, this mints an annotation whose index nobody
 * can predict, so its capture refuses and undo falls back to the checkpoint. The
 * index it carries is the mark being ANSWERED, which is why this command belongs
 * to {@link NamesAnAnnotation} and is refused when the document has moved.
 *
 * ## No `at`
 *
 * A reply is placed where the comment it answers is — that is what makes a
 * thread a thread rather than two notes. The rectangle is read from the parent
 * in the kernel; a payload carrying a point would let a surface put a reply
 * somewhere its parent is not, which is a state no reader could draw sensibly.
 */
export const replyToAnnotationSchema = z.object({
  kind: z.literal('replyToAnnotation'),
  /** Zero-based index of the page the annotation being answered sits on. */
  page: z.number().int().nonnegative(),
  /** The ANSWERED mark's position in the walk that produced this answer. */
  index: z.number().int().nonnegative(),
  /**
   * What the reply says. `min(1)` for the reason every draft spells it: a reply
   * carrying nothing is a marker a reader opens to find no answer in it.
   */
  text: z.string().min(1).max(MAX_ANNOTATION_TEXT),
  /** Who replied and when (ADR-0103). The reply's own, never the mark it answers. */
  stamp: annotationStampSchema,
  /** The version that answer carried. Refused if the document has moved. */
  version: docVersionSchema,
}).strict();

/**
 * The commands naming annotations that leave the page's annotation walk as it was: every mark in
 * the same place, of the same kind, and none added or removed
 * ([ADR-0102](../../../docs/DECISIONS/0102-a-selection-survives-a-command-that-keeps-the-walk.md)).
 *
 * After one of these, a handle minted at the version it was composed against names the same mark at
 * the version it produced, so a selection is re-read there rather than dropped. The walk is a total
 * order over a fixed set per version (ADR-0041), and these four change neither the order nor the
 * set: a restyle writes `/C`, `/CA`, `/BS` and `/BM`, an edit writes `/Contents`, an author change
 * writes `/T`, and a placement writes the geometry — each on the object the handle names, in place.
 *
 * `removeAnnotation` shrinks the set and `replyToAnnotation` grows it, so neither is here. **The
 * kernel proves each member keeps the walk and each of those two does not**, against the engine, so
 * a member whose apply started adding or reordering marks turns that case red rather than leaving a
 * selection pointing at the wrong mark.
 */
export const KEEPS_THE_ANNOTATION_WALK: ReadonlySet<WalkKeepingKind> = new Set([
  'placeAnnotation',
  // A RESHAPE WRITES THE POINTS of the object its handle names, in place, as a placement writes the geometry.
  'reshapeAnnotation',
  'styleAnnotation',
  'editAnnotationText',
  'setAnnotationAuthor',
] as const);

/** The kinds {@link KEEPS_THE_ANNOTATION_WALK} names. */
export type WalkKeepingKind =
  | 'placeAnnotation'
  | 'reshapeAnnotation'
  | 'styleAnnotation'
  | 'editAnnotationText'
  | 'setAnnotationAuthor';

/** Whether `command` is one of them — the set's one reader for a command in hand. */
export function keepsTheAnnotationWalk<C extends { readonly kind: string }>(
  command: C,
): command is Extract<C, { readonly kind: WalkKeepingKind }> {
  return (KEEPS_THE_ANNOTATION_WALK as ReadonlySet<string>).has(command.kind);
}

/**
 * The form-field commands that leave the WIDGET walk as it was: the same widgets, of the same kinds, at the same places in
 * each page's walk. {@link KEEPS_THE_ANNOTATION_WALK}'s rule on the widget walk. An edit changes a field's dictionary and
 * its widget's geometry and appearance in place; it adds, removes and reorders no widget, and the kernel proves it against
 * the engine (`fieldWalkKeeping.test.ts`). A duplicate adds widgets and a delete removes them, so neither is here.
 *
 * A FILL is here too (the owner's O6a, 2026-10-14): it writes a field's value and redraws its widgets' appearances, and
 * a second press 3 to 5 s after one, composed before the first's re-read landed, was refused as out of date because the
 * lane did not follow a fill. The same test proves every kind of fill against the engine.
 */
export const KEEPS_THE_FIELD_WALK: ReadonlySet<FieldWalkKeepingKind> = new Set([
  'editFormFields',
  'fillFormField',
  // A RESET writes values and redraws, as a fill does, and adds or removes no widget (the owner's F7).
  'resetForm',
  // A SHOW OR HIDE writes each widget's `/F` and nothing else: the widget stays in the walk, hidden or not.
  'showHideFields',
] as const);

/** The kinds {@link KEEPS_THE_FIELD_WALK} names. */
export type FieldWalkKeepingKind = 'editFormFields' | 'fillFormField' | 'resetForm' | 'showHideFields';

/** The three walks a command can name an item in by its index, each at a version. */
export type CommandWalk = 'annotation' | 'field' | 'object';

/**
 * Which walk each versioned kind names its target in: a total map over the three name types below, so a kind added to one
 * of them is a compile error here until it says which walk it is.
 */
const WALK_NAMED_BY: Readonly<Record<NamesAnAnnotation | NamesAFormField | NamesATextObject, CommandWalk>> = {
  removeAnnotation: 'annotation',
  placeAnnotation: 'annotation',
  reshapeAnnotation: 'annotation',
  styleAnnotation: 'annotation',
  editAnnotationText: 'annotation',
  setAnnotationAuthor: 'annotation',
  replyToAnnotation: 'annotation',
  applyRedactionMark: 'annotation',
  fillFormField: 'field',
  resetForm: 'field',
  showHideFields: 'field',
  deleteFormFields: 'field',
  editFormFields: 'field',
  duplicateFormField: 'field',
  setTabOrder: 'field',
  flattenFormFields: 'field',
  replaceTextObject: 'object',
  editTextBlock: 'object',
  editTextOperators: 'object',
  editDrawnObject: 'object',
};

/** The walk `command` names its target in, or `undefined` for a kind that names none of the three. */
export function walkNamedBy(command: { readonly kind: string }): CommandWalk | undefined {
  return Object.hasOwn(WALK_NAMED_BY, command.kind) ? WALK_NAMED_BY[command.kind as keyof typeof WALK_NAMED_BY] : undefined;
}

/** The walk `command` leaves as it was, by the three sets above, or `undefined` where it keeps none of them. */
export function walkKeptBy(command: { readonly kind: string }): CommandWalk | undefined {
  if (keepsTheAnnotationWalk(command)) return 'annotation';
  if ((KEEPS_THE_FIELD_WALK as ReadonlySet<string>).has(command.kind)) return 'field';
  return undefined;
}

/**
 * How many form fields one deletion may name.
 *
 * {@link MAX_REMOVED_ANNOTATIONS}' argument on the other walk: this is *how
 * many a person selected in a panel and removed*, not how many a document may
 * hold. Stated separately rather than shared, for the reason every bound here
 * is: two bounds that happen to agree are not one bound.
 */
export const MAX_DELETED_FIELDS = 1024;

/**
 * Deletes form fields, named by where they sit in the widget walk.
 *
 * ## It deletes WIDGETS and prunes what that empties
 *
 * Measured 2026-09-07 (`scripts/research/formFieldDelete.mjs`): MuPDF's
 * `deleteAnnotation` removes a widget from the page's `/Annots` **and** from
 * wherever the field tree references it — a split field's `/Kids` goes 1 → 0
 * and a radio group's 2 → 1. There is no dangling reference. What it leaves is
 * a **field with no children**, which every other reader still lists by name:
 * `@cantoo/pdf-lib` answers with it after its only widget is gone. So a command
 * that stopped at the engine call would leave the document in two states — this
 * build's reader walking widgets and saying the field is gone, everything else
 * saying it is there and unfillable.
 *
 * The merged shape — a field and its one widget in a single dictionary, which
 * pdf-lib never writes and real forms often carry — needs no pruning at all: it
 * leaves `/Fields` on its own.
 *
 * ## Plural, unlike the fill beside it
 *
 * `removeAnnotation`'s shape and its reason: a person selects several rows and
 * removes them together, and a loop of single deletions would be one version
 * bump per field, one undo step each, and every handle after the first stale.
 * A fill is singular because nobody fills two fields with one gesture; nobody
 * deletes one at a time either.
 */
export const deleteFormFieldsSchema = z.object({
  kind: z.literal('deleteFormFields'),
  /** Zero-based index of the page they sit on. */
  page: z.number().int().nonnegative(),
  /** Their positions in the widget walk that produced the answer this names. */
  indices: z.array(z.number().int().nonnegative()).min(1).max(MAX_DELETED_FIELDS).readonly(),
  /** The version that answer carried. Refused if the document has moved. */
  version: docVersionSchema,
}).strict();

/**
 * Burns form fields' appearances into the page and removes them from the form: every field, or the ones selected.
 *
 * ## The engine bakes; this build only chooses what it sees
 *
 * MuPDF's `bake(bakeAnnots, bakeWidgets)` takes no page and no field list. A
 * per-field flatten that drew each field's appearance itself would be this
 * build re-deriving *which objects make up this field's appearance* — the
 * engine's own rule, and B3a's second opinion. So a flatten of the selected
 * fields (ADR-0226 Decision 16) puts the others aside for the bake and back
 * after it, and the engine bakes exactly as it bakes the whole form.
 *
 * **It carries a version** since 2026-10-11: the selection names positions in
 * the widget walk an answer produced, so it is refused if the document has
 * moved, as the fill and the delete beside it are.
 *
 * ## It flattens the FORM, not the comments
 *
 * Measured 2026-09-07: `bake(true, false)` leaves widgets and fields untouched,
 * so the two arguments are separate decisions rather than one. Flattening
 * annotations is D7's *sanitize / flatten document* and is deliberately not
 * reachable from here — a person fixing a form should not lose the ability to
 * edit the note beside it.
 *
 * ## The one command so far whose purpose is REMOVAL
 *
 * `docs/ARCHITECTURE.md` §4 has required such a command to classify itself
 * since 2026-08-16 and this is the first
 * ([ADR-0045](../../../docs/DECISIONS/0045-a-removals-garbage-collection-belongs-to-the-command.md)).
 * The bake unlinks the widgets and a plain save writes them straight back out —
 * measured, the object count **grows** 49 to 55 — so the kernel's session
 * records the removal and collects on every serialise from then on.
 */
export const flattenFormFieldsSchema = z.object({
  kind: z.literal('flattenFormFields'),
  /**
   * The whole form, or only the widgets a person selected, each by its page and its place in that page's widget walk
   * (ADR-0226 Decision 16, the owner's G1). Bounded as a delete is, for its reason.
   *
   * **No name beside each place**, unlike the handle the field edits carry: this command crosses to the MuPDF host's
   * 256 KiB frame, and 1,024 handles with a 512-character name each measured 3,222,286 bytes at worst
   * (`hostRoutes.test.ts`, 2026-10-11). The version is what refuses a walk that moved, as it is for the delete.
   */
  fields: z.union([
    z.literal('all'),
    z
      .array(z.object({ page: z.number().int().nonnegative(), index: z.number().int().nonnegative() }).strict())
      .min(1)
      .max(MAX_DELETED_FIELDS),
  ]),
  /**
   * The version the fields were read at. A selection names places in the widget walk, so it carries one, and so does
   * the whole form's, so the one command has one rule: the paragraphs above said *no version* while it named nothing.
   */
  version: docVersionSchema,
}).strict();

// HOW LONG A SIGNATURE'S DESCRIPTIVE FIELDS MAY BE is `schemas.ts`' now, since a refusal's detail names a certifier
// (ADR-0291) and that module cannot import this one; re-exported here, where every other reader finds it.
export { MAX_SIGNATURE_FIELD } from './schemas.js';

/**
 * The faces a typed signature may be set in, in the order a person is offered them
 * ([ADR-0150](../../../docs/DECISIONS/0150-a-typed-signature-is-written-as-outlines-of-a-bundled-face.md)).
 *
 * **Fifteen bundled OFL faces, twelve of them script or italic**, and what reaches a document is their OUTLINES,
 * never a font: the renderer makes the path from the face's own glyphs ({@link outlinedSignatureMarkSchema}), so no
 * font program and no subsetting goes into the file. Which characters a face can draw is the face's character map,
 * read where the faces are (B3a), and this list carries no character rule of its own.
 */
export const SIGNATURE_FONTS = [
  'dancing-script',
  'great-vibes',
  'allura',
  'alex-brush',
  'sacramento',
  'parisienne',
  'pinyon-script',
  'mr-dafoe',
  'herr-von-muellerhoff',
  'la-belle-aurore',
  'caveat',
  'garamond-italic',
  'garamond',
  'source-sans',
  'courier-prime',
] as const;

/** One of {@link SIGNATURE_FONTS}. */
export type SignatureFont = (typeof SIGNATURE_FONTS)[number];

/**
 * The faces a signature KEPT before ADR-0150 may name, each with the face it is shown and placed in now — the nearest:
 * the sans, the serif, its italic and the mono. A library on disk is read whole and refused whole when one entry does
 * not parse, so these stay readable for as long as a kept entry may name one; nothing writes them.
 */
export const RETIRED_SIGNATURE_FONTS = {
  helvetica: 'source-sans',
  'times-roman': 'garamond',
  'times-italic': 'garamond-italic',
  courier: 'courier-prime',
} as const satisfies Readonly<Record<string, SignatureFont>>;

/** A face a kept typed signature may name: a current one, or a retired one it is mapped from. */
export type KeptSignatureFont = SignatureFont | keyof typeof RETIRED_SIGNATURE_FONTS;

/** The face a kept typed signature is shown and placed in: its own, or the one its retired face maps to. */
export function signatureFontOf(font: KeptSignatureFont): SignatureFont {
  return font in RETIRED_SIGNATURE_FONTS ? RETIRED_SIGNATURE_FONTS[font as keyof typeof RETIRED_SIGNATURE_FONTS] : (font as SignatureFont);
}

/**
 * The grid an outline's points lie on: whole numbers from 0 to this, y down, the outline's own box scaled to fit on
 * its longer side. Five digits at most, so a coordinate's encoded size is bounded by its shape.
 */
export const SIGNATURE_OUTLINE_GRID = 32767;

/**
 * How many points an outline may carry: 10,240. At most five digits and a comma per coordinate, the points are at most
 * 122,880 bytes; the operators, at most one and a half per point and two bytes each, 30,720 — together under three
 * quarters of the engine host's frame, where `hostRoutes.test.ts` holds every command it can measure (ADR-0150
 * Decision 7). At about 160 points a letter in the most intricate face measured, that is some sixty letters.
 */
export const MAX_SIGNATURE_OUTLINE_POINTS = 10240;

/**
 * The path operators, by the code an outline carries: a move, a line, a quadratic, a cubic, a close.
 *
 * **Codes rather than letters**, because a string is priced at a `\u` escape a character wherever a bound is read
 * (`maxEncodedBytes`), so a string of operators cost six bytes each where a code costs two.
 */
export const OUTLINE_OPS = ['M', 'L', 'Q', 'C', 'Z'] as const;

/** One of {@link OUTLINE_OPS}. */
export type OutlineOp = (typeof OUTLINE_OPS)[number];

/** The codes for operators written as letters — `'MLQZ'` — which is how a path is read by a person and by a font. */
export function outlineOpCodes(letters: string): number[] {
  const codes: number[] = [];
  // BY INDEX: an operator is one ASCII letter, so a code unit is a letter, and anything else is refused below.
  for (let at = 0; at < letters.length; at += 1) {
    const letter = letters.charAt(at);
    const code = OUTLINE_OPS.indexOf(letter as OutlineOp);
    if (code < 0) throw new RangeError(`${letter} is not a path operator`);
    codes.push(code);
  }
  return codes;
}

/** How many points each operator takes, in {@link OUTLINE_OPS}' order. */
const OUTLINE_ARITY: readonly number[] = [1, 1, 2, 3, 0];

/** {@link OUTLINE_OPS}' codes for the two operators the path rule is about. */
const MOVE = OUTLINE_OPS.indexOf('M');
const CLOSE = OUTLINE_OPS.indexOf('Z');

/**
 * How many points an outline's operators take — THE ONE COUNT, for the schema's check and for the renderer that
 * writes the path, so the two cannot disagree about an operator's arity (B3a).
 */
export function outlinePointsOf(ops: readonly number[]): number {
  let points = 0;
  for (const op of ops) points += OUTLINE_ARITY[op] ?? 0;
  return points;
}

/**
 * Whether operators make a path — THE ONE RULE for what a well-formed outline is: every subpath a move followed by at
 * least one line or curve, closed or not. So a subpath holds two points at least, and there are never more than one and
 * a half operators a point, which is what {@link MAX_SIGNATURE_OUTLINE_POINTS}' bound on the operators rests on.
 */
export function outlineOpsArePath(ops: readonly number[]): boolean {
  // HOW MANY LINES AND CURVES THE OPEN SUBPATH HAS, or that none is open: before the first move, and after a close.
  let segments: number | 'none open' = 'none open';
  for (const op of ops) {
    if (op === MOVE) {
      if (segments === 0) return false;
      segments = 0;
    } else if (op === CLOSE) {
      if (segments === 'none open' || segments === 0) return false;
      segments = 'none open';
    } else {
      if (segments === 'none open') return false;
      segments += 1;
    }
  }
  // AN OPEN SUBPATH AT THE END is a path if it drew something; no subpath at all is not one.
  return segments === 'none open' ? ops.length > 0 : segments > 0;
}

/** A coordinate on {@link SIGNATURE_OUTLINE_GRID}. */
const outlineCoordinate = z.number().int().min(0).max(SIGNATURE_OUTLINE_GRID);

/**
 * A typed name's outline: a path, filled by the nonzero rule both TrueType and CFF outlines use.
 *
 * - `ops` — the operators, by {@link OUTLINE_OPS}' codes, each subpath a move followed by lines and curves and closed
 *   or not. A quadratic is kept as one: the kernel turns it into the cubic that is the same curve, so nothing is
 *   approximated on the way.
 * - `points` — the operators' points, flat, `x` then `y`, on {@link SIGNATURE_OUTLINE_GRID}.
 * - `frame` — the face's line box on the same grid, `[left, top, right, bottom]`: the name's advance by the face's
 *   ascender and descender. The kernel fits this and the ink together, so a name without descenders is not drawn
 *   taller than one with them, and a swash past the advance is not cut.
 */
const signatureOutlineSchema = z
  .object({
    ops: z
      .array(z.number().int().min(0).max(OUTLINE_OPS.length - 1))
      .min(2)
      .max((3 * MAX_SIGNATURE_OUTLINE_POINTS) / 2),
    points: z.array(outlineCoordinate).min(4).max(2 * MAX_SIGNATURE_OUTLINE_POINTS),
    frame: z.tuple([outlineCoordinate, outlineCoordinate, outlineCoordinate, outlineCoordinate]),
  })
  .strict()
  .refine(({ ops }) => outlineOpsArePath(ops), { message: 'the operators do not make a path' })
  .refine(({ ops, points }) => points.length === 2 * outlinePointsOf(ops), {
    message: 'the points are not the ones the operators take',
  })
  .refine(({ frame: [left, top, right, bottom] }) => left < right && top < bottom, {
    message: 'the frame has no area',
  });

/** See {@link signatureOutlineSchema}. */
export type SignatureOutline = z.infer<typeof signatureOutlineSchema>;

/**
 * The RFC 3161 timestamp authorities a signature may ask, each with its one URL
 * ([ADR-0058](../../../docs/DECISIONS/0058-a-timestamp-authority-is-verified-not-trusted-and-its-request-may-be-plain-http.md)).
 *
 * **A closed list, named by id.** The signing payload carries the id and never a
 * URL, so a renderer cannot send a request anywhere; and no authority a person
 * types exists until the SSRF guard §9 requires for user-supplied URLs does.
 *
 * **Plain HTTP is ADR-0058's one exception to the network rule** and it applies
 * to these entries only. The widely used authorities publish HTTP endpoints; a
 * token's integrity comes from verifying it, which the kernel does before one is
 * embedded. Each URL is the authority's own published endpoint, with the date it
 * was read and where — a URL that moves is a row that fails its request, never one
 * that silently asks somebody else.
 */
export const TIMESTAMP_AUTHORITIES = {
  /** DigiCert's knowledge base, *RFC3161 compliant Time Stamp Authority server*, last modified 04/23/2026; read 2026-09-13. */
  digicert: { url: 'http://timestamp.digicert.com' },
  /** GlobalSign support, *Code Signing for Windows 7, 8 and 10*, dated Jan 6, 2026; read 2026-09-13. */
  globalsign: { url: 'http://timestamp.globalsign.com/tsa/r45standard' },
  /**
   * Sectigo's resource library, *Time Stamping Server*, dated October 3, 2018;
   * read 2026-09-13. The page asks scripted callers to wait 15 seconds between
   * requests, which one person signing one document does not approach.
   */
  sectigo: { url: 'http://timestamp.sectigo.com' },
  // FREETSA IS NOT OFFERED, and the reason was a live run, 2026-09-13
  // (`npm run probe:tsa`): its token is signed with ECDSA over an EC key
  // (`1.2.840.10045.4.3.4`, `1.2.840.10045.2.1`), and the verifier then was
  // node-forge, which verifies RSA only — *implemented correctly or not offered*.
  // CORRECTED 2026-10-15: that reason no longer holds. Signatures are verified by
  // Node's `crypto.verify` since GGGGGG-2 (`signedDataCheck.ts`), which reads ECDSA,
  // and node-forge verifies nothing in this build (`engine-advisories.json`'s
  // `forge-rsa-verify`). FreeTSA stays out until a live run shows its token accepted
  // through the shipped path; offering it is a change to the authority list, so a
  // B4 amendment first, and the owner's to ask for.
} as const satisfies Readonly<Record<string, { readonly url: string }>>;

/** An authority's id, as the signing payload names it. */
export type TimestampAuthority = keyof typeof TIMESTAMP_AUTHORITIES;

/** Every authority id, in the order a person is offered them. */
export const TIMESTAMP_AUTHORITY_IDS = ['digicert', 'globalsign', 'sectigo'] as const satisfies readonly TimestampAuthority[];

/**
 * Every way `document.sign` ends without a signature that is not a person's
 * own cancel — THE ONE LIST.
 *
 * The channel builds its refusal members from it and the renderer's problem
 * dialog takes its reasons from it. Until 2026-09-13 the dialog kept a copy
 * beside a comment saying the two were *the same words*; nothing compared them,
 * and the renderer's `ask` takes `unknown` props, so a refusal the channel
 * gained and the copy lacked would compile and fail only when a person met it.
 */
export const SIGN_REFUSALS = [
  'wrong-passphrase',
  'unreadable',
  'image-unreadable',
  'image-too-large',
  /** A scanned signature PDF whose first page carries no ink. */
  'scan-blank',
  /** A scanned signature PDF that needs a password to be read. */
  'scan-locked',
  /** The signature and its timestamp do not fit the space the placeholder reserves. */
  'signature-too-large',
  /** The authority could not be reached, or answered with an HTTP error. */
  'timestamp-unreachable',
  /** The authority answered, and refused: a status other than granted. */
  'timestamp-refused',
  /** The authority answered with a token that failed verification (ADR-0058 Decision 3). */
  'timestamp-unverifiable',
  /** A kept signature was named that the library no longer holds — removed since the dialog opened. */
  'saved-signature-missing',
  /** A certification asked of a document that already holds a signature; a certification is the first (ADR-0291). */
  'already-signed',
] as const;

/** One of {@link SIGN_REFUSALS}. */
export type SignRefusal = (typeof SIGN_REFUSALS)[number];

/** How many strokes a drawn signature may carry. */
export const MAX_SIGNATURE_STROKES = 64;

/**
 * How many points one stroke may carry.
 *
 * With {@link MAX_SIGNATURE_STROKES} this bounds a drawn signature at 65,536
 * pairs of numbers whatever the document — the L11 question answered in the
 * schema rather than trusted to a pad that samples politely.
 */
export const MAX_SIGNATURE_STROKE_POINTS = 1024;

/**
 * One point of a drawn stroke, in the PAD's own unit: both coordinates divided
 * by the pad's width, origin at its top-left, y down.
 *
 * **Not page space, and not normalised per axis.** Dividing both by the same
 * length keeps a circle a circle, and the kernel fits the ink's own bounding box
 * into the placed rectangle — so the pad's shape, and where in it a person
 * started, decide nothing about where the ink lands.
 */
const signaturePointSchema = z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]);

/** A typed name as it is MADE and kept: the name, and the face. */
export const typedSignatureMarkSchema = z
  .object({
    kind: z.literal('typed'),
    text: z.string().min(1).max(MAX_SIGNATURE_FIELD),
    font: z.enum(SIGNATURE_FONTS),
  })
  .strict();

/** A typed name as the library READS it: a current face, or a retired one ({@link RETIRED_SIGNATURE_FONTS}). */
const keptTypedSignatureMarkSchema = typedSignatureMarkSchema
  .extend({
    font: z.enum([
      ...SIGNATURE_FONTS,
      ...(Object.keys(RETIRED_SIGNATURE_FONTS) as (keyof typeof RETIRED_SIGNATURE_FONTS)[]),
    ]),
  })
  .strict();

/**
 * A typed name as it is DRAWN: the name and the face, and the outline the renderer made of it
 * ([ADR-0150](../../../docs/DECISIONS/0150-a-typed-signature-is-written-as-outlines-of-a-bundled-face.md) Decision 3).
 *
 * **Its own kind rather than an optional field on `typed`**, so a typed mark that reaches a writer without its outline
 * cannot be written: the kept form and the drawn form are different shapes, and a writer takes only this one (B5). The
 * name and the face travel with it so a placement can be kept as the person made it.
 */
export const outlinedSignatureMarkSchema = z
  .object({
    kind: z.literal('outlined'),
    text: z.string().min(1).max(MAX_SIGNATURE_FIELD),
    font: z.enum(SIGNATURE_FONTS),
    outline: signatureOutlineSchema,
  })
  .strict();

/** See {@link outlinedSignatureMarkSchema}. */
export type OutlinedSignatureMark = z.infer<typeof outlinedSignatureMarkSchema>;

/** A typed name as it is made and kept: {@link typedSignatureMarkSchema}. */
export type TypedSignatureMark = z.infer<typeof typedSignatureMarkSchema>;

export const drawnSignatureMarkSchema = z
  .object({
    kind: z.literal('drawn'),
    strokes: z
      .array(z.array(signaturePointSchema).min(2).max(MAX_SIGNATURE_STROKE_POINTS))
      .min(1)
      .max(MAX_SIGNATURE_STROKES),
  })
  .strict();

/**
 * THE PERSON'S LIBRARY — their own image stamps and the signatures they keep (Part F, `BUILD-PROMPT.md`:616).
 *
 * `main` keeps it, under the application's own data folder: a picture is a file main picked and read, and its bytes
 * cross only as the picture of an entry, bounded. A signature typed or drawn is the signing look itself, kept so it
 * need not be made again. **A stamp is only ever a picture** — the built-in stamps are words (`BUILT_IN_STAMPS`) and
 * are never stored — so the kind decides the looks an entry may carry, and a stamp that is a typed signature cannot be
 * written (B5).
 */
export const LIBRARY_KINDS = ['stamp', 'signature'] as const;

export const libraryKindSchema = z.enum(LIBRARY_KINDS);

export type LibraryKind = z.infer<typeof libraryKindSchema>;

/**
 * How many entries each library keeps. Sixteen: a drawn signature may carry 65,536 points, so a list of these is
 * bounded at about 21 MB of numbers — past what a chooser can show a person anyway, and short of a payload that a
 * hostile file on disk could inflate without limit.
 */
export const MAX_LIBRARY_ENTRIES = 16;

/**
 * The largest picture the library keeps: 2 MiB. A stamp or a signature is small by nature, and every entry's picture
 * crosses to the page whenever its chooser opens — {@link MAX_LIBRARY_ENTRIES} of them — so the bound is the library's
 * own rather than the 64 MiB a placed page image may be.
 */
export const MAX_LIBRARY_PICTURE_BYTES = 2 * 1024 * 1024;

/**
 * The most runs one `document.blockFaces` read names, and so the most one `engine/block-faces` request carries. Each
 * run crosses to the host with its words, up to {@link MAX_BLOCK_FACE_TEXT} of them, so sixty-four keeps a request
 * under a third of the host's 256 KiB frame at its worst (`hostRoutes.test.ts`). A block of more runs is asked in reads
 * of this many: the bound decides how many reads a long block costs rather than whether its faces are read.
 */
export const MAX_BLOCK_FACE_RUNS = 64;

/** The most of one run's words a `document.blockFaces` read carries to the host: the sample a face is chosen for. */
export const MAX_BLOCK_FACE_TEXT = 200;

/**
 * The most fonts one `document.blockFaces` answer carries: one per distinct font among the runs it was asked about,
 * however many runs share it. A run in a font past the sixteenth is answered with none and drawn in its kind of face.
 */
export const MAX_BLOCK_FONTS = 16;

/** The styles a family has, as the editor's style choice names them (`document.blockFaces`, ADR-0271 section 3). */
export const FACE_STYLES = ['regular', 'bold', 'italic', 'bold-italic'] as const;
export type FaceStyle = (typeof FACE_STYLES)[number];

/** The most faces `document.blockFaces` offers a font as its *Closest matches*: the owner's three to five. */
export const MAX_FACE_CANDIDATES = 5;

/** The longest family name `document.blockFaces` carries: past every family name a catalogue has read. */
export const MAX_FACE_FAMILY = 256;

/** A picture's name, as main takes it from the file's own name: bounded, and shown as text. */
export const MAX_LIBRARY_NAME = 64;

/**
 * An entry's identity: a UUID main mints, never a file name or a path. `.max(36)` states the bound a UUID's format
 * already implies, so the payload check (invariant L11) reads it rather than inferring it from a pattern.
 */
export const libraryIdSchema = z.uuid().max(36);

export type LibraryId = z.infer<typeof libraryIdSchema>;

const libraryPictureSchema = z
  .object({ kind: z.literal('picture'), name: z.string().min(1).max(MAX_LIBRARY_NAME) })
  .strict();

/** One kept entry, as the library lists it. A picture's bytes are asked for separately (`library.picture`). */
export const libraryEntrySchema = z.discriminatedUnion('kind', [
  z.object({ id: libraryIdSchema, kind: z.literal('stamp'), look: libraryPictureSchema }).strict(),
  z
    .object({
      id: libraryIdSchema,
      kind: z.literal('signature'),
      look: z.discriminatedUnion('kind', [libraryPictureSchema, keptTypedSignatureMarkSchema, drawnSignatureMarkSchema]),
    })
    .strict(),
]);

export type LibraryEntry = z.infer<typeof libraryEntrySchema>;

/** A signature a person may keep as it is made: typed or drawn. A picture is added by main's picker. */
export const keepableSignatureSchema = z.discriminatedUnion('kind', [typedSignatureMarkSchema, drawnSignatureMarkSchema]);

/** One of {@link keepableSignatureSchema}'s looks: what is kept. */
export type KeepableSignature = z.infer<typeof keepableSignatureSchema>;

/**
 * A typed or drawn signature as both writers DRAW it: a typed name's outline, or the strokes. The kept typed form is
 * not here, because it has nothing to draw until the renderer makes its outline (ADR-0150).
 */
export const drawableSignatureSchema = z.discriminatedUnion('kind', [outlinedSignatureMarkSchema, drawnSignatureMarkSchema]);

/** One of {@link drawableSignatureSchema}'s looks. */
export type DrawableSignature = z.infer<typeof drawableSignatureSchema>;

/**
 * What the library keeps of a look that was drawn: a typed name's name and face without its outline, which is derived
 * and so is never stored (ADR-0150 Decision 3); a drawing as it is.
 */
export function keptLookOf(mark: DrawableSignature): KeepableSignature {
  return mark.kind === 'outlined' ? { kind: 'typed', text: mark.text, font: mark.font } : mark;
}

/**
 * How many points a drawing may carry where it is PLACED — `placeSignatureMark`, which crosses the MuPDF host's pipe
 * in one frame (finding DDDDDDD-1, 2026-10-02).
 *
 * A kept drawing may carry 64 strokes of 1,024 points, a bound chosen for the renderer's wire; built at that bound
 * with a pad's unrounded numbers, the placing command measured **2,692,503 bytes against `ENGINE_HOST_FRAME_MAX_BYTES`,
 * 262,144**, and the host client refused it as too large. A point encodes to at most 52 bytes here — two numbers of 24
 * characters, their brackets, the comma between and the one after — so 3,072 are 159,744 bytes, under three quarters
 * of the frame, where `hostRoutes.test.ts` holds every command kind it can measure. A drawing longer than this is
 * thinned to fit by {@link placedMarkOf}, never refused: at this many points the strokes are closer together than the
 * pixels they are drawn on.
 */
export const MAX_PLACED_SIGNATURE_POINTS = 3072;

/**
 * A drawing as the placing command carries it: every point in one list, and where each stroke starts in it.
 *
 * **One list rather than strokes of points, so the bound is in the SHAPE**: `maxEncodedBytes` reads a schema's
 * declared maximums, and a total across nested arrays is a refinement it cannot see — the bound would hold at parse
 * and the size check would still read 64 × 1,024 (B5). The refinement left is the starts' order, which no size depends
 * on.
 */
const placedDrawingSchema = z
  .object({
    kind: z.literal('drawn'),
    points: z.array(signaturePointSchema).min(2).max(MAX_PLACED_SIGNATURE_POINTS),
    /** Where each stroke begins in `points`: the first at 0, each after the one before, every stroke two points or more. */
    starts: z.array(z.number().int().min(0).max(MAX_PLACED_SIGNATURE_POINTS)).min(1).max(MAX_SIGNATURE_STROKES),
  })
  .strict()
  .refine(
    ({ points, starts }) =>
      starts[0] === 0 && starts.every((start, at) => (starts[at + 1] ?? points.length) - start >= 2),
    { message: 'each stroke starts after the one before and has at least two points' },
  );

/** See {@link placedDrawingSchema}. */
export type PlacedDrawing = z.infer<typeof placedDrawingSchema>;

/** A signature's look as `placeSignatureMark` carries it: a typed name's outline, or a drawing in its placed form. */
const placedSignatureMarkSchema = z.discriminatedUnion('kind', [outlinedSignatureMarkSchema, placedDrawingSchema]);

/** See {@link placedSignatureMarkSchema}. */
export type PlacedSignatureMark = z.infer<typeof placedSignatureMarkSchema>;

/**
 * A look in the form the placing command carries — the ONE place a drawing is fitted to
 * {@link MAX_PLACED_SIGNATURE_POINTS} and flattened (B3a). An outline is already bounded by its own schema.
 *
 * **Thinned, never cut**: while the drawing is too long, every stroke longer than two points keeps its first point,
 * every other point after it, and its last. Each pass about halves the drawing and keeps every stroke and both its ends,
 * so the shape survives at a lower resolution; cutting the points past the bound would drop the end of the signature.
 */
export function placedMarkOf(mark: DrawableSignature): PlacedSignatureMark {
  if (mark.kind === 'outlined') return mark;
  let strokes = mark.strokes;
  const total = (): number => strokes.reduce((sum, stroke) => sum + stroke.length, 0);
  while (total() > MAX_PLACED_SIGNATURE_POINTS) {
    strokes = strokes.map((stroke) =>
      stroke.length <= 2 ? stroke : stroke.filter((_, at) => at % 2 === 0 || at === stroke.length - 1),
    );
  }
  const starts: number[] = [];
  const points: PlacedDrawing['points'] = [];
  for (const stroke of strokes) {
    starts.push(points.length);
    points.push(...stroke);
  }
  return { kind: 'drawn', points, starts };
}

/** A placed drawing's strokes again, for the module that draws them — {@link placedMarkOf}'s inverse. */
export function strokesOfPlaced(drawing: PlacedDrawing): Extract<KeepableSignature, { kind: 'drawn' }>['strokes'] {
  return drawing.starts.map((start, at) => drawing.points.slice(start, drawing.starts[at + 1] ?? drawing.points.length));
}

/**
 * How a visible signature looks, as a RENDERER may ask for it.
 *
 * `image` carries no picture, for `placeImage`'s reason: the picture is a file main
 * picks and reads, so this side has no field to put one in. Alone, main picks it
 * after the click (*Sign with certificate*); with `picked`, it is the picture main
 * already holds under that handle from `signature.pickPicture`, which the plain
 * Signature's dialog previewed (ADR-0133's second correction). `saved` names a
 * signature the person kept, by its library id — main looks it up, so a kept
 * picture's bytes never have to travel back.
 *
 * **A typed name arrives as its outline**, made by the renderer (ADR-0150), and a KEPT typed one is sent the same way
 * rather than by `saved`: main has the name and the face but no outline to draw.
 */
export const requestedSignatureMarkSchema = z.discriminatedUnion('kind', [
  outlinedSignatureMarkSchema,
  drawnSignatureMarkSchema,
  pictureRequestSchema(),
  savedRequestSchema(),
]);

/** A picture the renderer asks for: picked now by main, or the one main holds under `picked`. */
function pictureRequestSchema() {
  return z.object({ kind: z.literal('image'), picked: fileHandleSchema.optional() }).strict();
}

/** A kept signature, by its library id. */
function savedRequestSchema() {
  return z.object({ kind: z.literal('saved'), id: libraryIdSchema }).strict();
}

/** One of {@link requestedSignatureMarkSchema}'s looks. */
export type RequestedSignatureMark = z.infer<typeof requestedSignatureMarkSchema>;

/**
 * A look as a person CHOSE it, before the renderer has made a typed name's outline: {@link requestedSignatureMarkSchema}
 * with the typed name as it was typed. What the signing dialogs answer; what crosses to main is the requested form.
 */
export const chosenSignatureMarkSchema = z.discriminatedUnion('kind', [
  typedSignatureMarkSchema,
  drawnSignatureMarkSchema,
  pictureRequestSchema(),
  savedRequestSchema(),
]);

/** One of {@link chosenSignatureMarkSchema}'s looks. */
export type ChosenSignatureMark = z.infer<typeof chosenSignatureMarkSchema>;

/**
 * How a visible signature looks, as the COMMAND carries it.
 *
 * {@link requestedSignatureMarkSchema} with the picture attached by main, and
 * its media type from the extension — {@link embeddableImageTypeSchema} and
 * `placeImageSchema`'s bound, for their reasons.
 */
const signatureMarkSchema = z.discriminatedUnion('kind', [
  outlinedSignatureMarkSchema,
  drawnSignatureMarkSchema,
  z
    .object({
      kind: z.literal('image'),
      bytes: z.custom<Uint8Array>(
        (value) => value instanceof Uint8Array && value.byteLength <= MAX_IMAGE_BYTES,
        { message: `not an image of at most ${String(MAX_IMAGE_BYTES)} bytes` },
      ),
      mediaType: embeddableImageTypeSchema,
    })
    .strict(),
]);

/**
 * How long a created field's name may be.
 *
 * A **path**, not a label — measured 2026-09-08
 * (`scripts/research/formFieldCreate.mjs`): a dot in the name makes a parent
 * node in the field tree, so `owner.first` and `owner.second` are siblings
 * under `owner`, and creating `owner` beside `owner.first` is refused by
 * pdf-lib outright. Generous enough that no name a person types meets it, for
 * {@link MAX_FIELD_VALUE}'s reason.
 */
export const MAX_FIELD_NAME = 512;

/**
 * Where a visible signature goes: a page and a rectangle in PDF user space.
 *
 * `placeImage`'s rectangle and its space ({@link annotationRectSchema} says
 * why), on one page — a signature is one field with one widget, and a widget
 * belongs to exactly one page.
 *
 * `field` is the document's own empty signature field the person pressed (the owner's F8), by its full name: the
 * signature is written INTO it rather than beside it as a second field. Absent, a new field is made at the rectangle.
 */
export const signaturePlacementSchema = z
  .object({
    page: z.number().int().nonnegative(),
    rect: annotationRectSchema,
    field: z.string().min(1).max(MAX_FIELD_NAME).optional(),
  })
  .strict();

/** See {@link signaturePlacementSchema}. */
export type SignaturePlacement = z.infer<typeof signaturePlacementSchema>;

/**
 * A plain signature, typed or drawn, placed on one page as a `/Stamp` with no certificate
 * ([ADR-0133](../../../docs/DECISIONS/0133-a-signatures-mark-is-drawn-once-for-both-writers.md)).
 *
 * The mark is the same one *Sign with certificate* draws, from the same schema, and the kernel draws it through the
 * same module — so a signature placed with a certificate and one placed without look the same from the same mark.
 * **One page**, as a visible signature's: a signature is placed where a person clicked, never repeated across pages.
 *
 * Withheld from the renderer with the picture kind below: both are minted by main from `document.placeSignature`,
 * which resolves a kept look and keeps a new one, so there is one route for a placed signature rather than two.
 */
export const placeSignatureMarkSchema = z
  .object({
    kind: z.literal('placeSignatureMark'),
    page: z.number().int().nonnegative(),
    /** The box it occupies, in PDF user space; the mark is fitted inside it, upright as the page is seen. */
    rect: annotationRectSchema,
    /** The look, a drawing in its placed form so the command fits the host's frame ({@link placedMarkOf}). */
    mark: placedSignatureMarkSchema,
    /** Who placed it and when (ADR-0103). */
    stamp: annotationStampSchema,
  })
  .strict();

/**
 * A plain signature that is a picture, placed as {@link placeSignatureMarkSchema}'s is.
 *
 * **Its own kind because it carries bytes**: the asset axis is declared per kind, and `CommandAsset` admits `'bytes'`
 * only for a payload that always carries them (ADR-0133 Decision 2). The bound and the media type are the visible
 * signature's own, so a picture this build would put on a certificate's widget is a picture it will place here.
 */
export const placeSignaturePictureSchema = z
  .object({
    kind: z.literal('placeSignaturePicture'),
    page: z.number().int().nonnegative(),
    rect: annotationRectSchema,
    bytes: z.custom<Uint8Array>(
      (value) => value instanceof Uint8Array && value.byteLength <= MAX_IMAGE_BYTES,
      { message: `not an image of at most ${String(MAX_IMAGE_BYTES)} bytes` },
    ),
    mediaType: embeddableImageTypeSchema,
    stamp: annotationStampSchema,
  })
  .strict();

/** `@monstera/shared`'s `CERTIFICATION_LEVELS` as a schema (ADR-0291): the Sign payload, the host's answer and the refusal. */
export const certificationLevelSchema = z.enum(CERTIFICATION_LEVELS);

/**
 * Signs the document with a PKCS#12 certificate the user picked.
 *
 * ## The certificate's BYTES are the command's asset, and main reads them
 *
 * `document.placeImage`'s shape and its argument, sharpened: the ask carries no
 * bytes, main opens the picker, reads the file and mints this command straight
 * into the bus. A private key must not travel renderer → main, and with this
 * shape it cannot — the renderer has no field to put one in.
 *
 * `renderableCommandSchema` therefore has this command removed, exactly as
 * `importFormData` is: the capability is unrepresentable rather than merely
 * unused.
 *
 * ## The passphrase DOES travel, and is used rather than kept
 *
 * It is typed by a person, so the renderer is where it is composed. ADR-0055's
 * rule applies unchanged: main holds it for the length of one call, nothing
 * records it, and no diagnostic names it.
 *
 * ## What this command is NOT
 *
 * Not a timestamp and not a certification. Both are their own rows and both
 * change the signature dictionary; `signpdf`'s own placeholder writer is the
 * seam they will register into ([ADR-0054](../../../docs/DECISIONS/0054-the-signing-core-ships-and-the-placeholder-is-ours.md)).
 */
export const signDocumentSchema = z.object({
  kind: z.literal('signDocument'),
  /** The PKCS#12 file's bytes, attached by main. */
  // `z.custom` rather than `z.instanceof`, for the reason the two image
  // payloads give and one more: `z.instanceof` narrows to
  // `Uint8Array<ArrayBuffer>`, which a `Uint8Array<ArrayBufferLike>` off a
  // filesystem read is not assignable to — a type error at the one call site
  // that has real bytes, about a distinction nothing here depends on.
  //
  // NO SIZE BOUND, unlike the image payloads: a PKCS#12 is a few kilobytes or
  // it is not one, and the signer's own parse is what says so. A number here
  // would be a second opinion about what a certificate is.
  bytes: z.custom<Uint8Array>((value) => value instanceof Uint8Array, {
    message: 'not a PKCS#12 certificate’s bytes',
  }),
  /** The passphrase that opens it. Empty is a real and common choice. */
  passphrase: z.string().max(DOCUMENT_PASSWORD_MAX_CHARS),
  /** `/Name` — who signed. Absent leaves the field out rather than empty. */
  name: z.string().min(1).max(MAX_SIGNATURE_FIELD).optional(),
  /** `/Reason` — why. */
  reason: z.string().min(1).max(MAX_SIGNATURE_FIELD).optional(),
  /** `/Location` — where. */
  location: z.string().min(1).max(MAX_SIGNATURE_FIELD).optional(),
  /** `/ContactInfo` — how to reach the signer. */
  contactInfo: z.string().min(1).max(MAX_SIGNATURE_FIELD).optional(),
  /**
   * The authority to timestamp the signature with, by id — absent signs without
   * a timestamp.
   *
   * An id and never a URL: the list is the contract's, and a payload that could
   * name an address could send a request anywhere. Present, the signature is
   * refused rather than written without one if the authority fails or its token
   * does not verify (ADR-0058 Decision 3).
   */
  timestamp: z.enum(TIMESTAMP_AUTHORITY_IDS).optional(),
  /**
   * What a reader may still change, for a CERTIFYING signature.
   *
   * Absent means an ordinary approval signature, which says *I signed this*
   * and permits everything a normal document permits. Present writes a
   * `/DocMDP` transform, which says *I am the author and this is what may
   * change* — ISO 32000-2 table 257's `/P`:
   *
   * | | |
   * |---|---|
   * | `no-changes` | 1 — any change invalidates the certification |
   * | `form-fill` | 2 — filling in forms and signing is permitted |
   * | `form-fill-and-annotate` | 3 — that, plus comments |
   *
   * **The words rather than the numbers**, for `/P`'s own reason one row up:
   * the mapping is the format's and the kernel owns it, and a renderer sending
   * `2` would be sending a number whose meaning it had to know.
   */
  certify: certificationLevelSchema.optional(),
  /**
   * Where the signature is SEEN, and how it looks.
   *
   * Absent is the invisible signature — a zero-size widget on the first page,
   * which is a real and common choice. Present gives the widget this rectangle
   * and an `/AP /N` appearance drawn before signing, so the appearance sits
   * inside the covered byte ranges and changing it afterwards breaks the
   * signature like any other change.
   */
  appearance: signaturePlacementSchema.extend({ mark: signatureMarkSchema }).strict().optional(),
}).strict();

/**
 * What a sanitise takes out, by the name a person reads.
 *
 * **Every member is something invariant 24 already says this build never runs**
 * — no embedded JavaScript, no automatic action, no external fetch, no embedded
 * file to disk. That invariant is about what *this* application does with a
 * document it opens; this command is about the document a person hands to
 * somebody else, whose reader makes its own choices.
 *
 * `flatten` is here rather than in a command of its own because it is the same
 * sentence: *make this document inert*. A form that can still be filled in and
 * an annotation that can still be edited are the two remaining ways a reader
 * changes what the page says.
 */
export const PDF_SANITIZE_PARTS = [
  'javascript',
  'embedded-files',
  'external-actions',
  'flatten',
  // ADR-0283 Decision 7: the Info dictionary and the catalogue's XMP packet.
  'document-information',
] as const;

/** One of {@link PDF_SANITIZE_PARTS}. */
export type PdfSanitizePart = (typeof PDF_SANITIZE_PARTS)[number];

/** The longest text one document-information field carries: a title or a keyword list, never a document's worth. */
export const MAX_DOCUMENT_INFORMATION_TEXT = 4096;

/**
 * A date as document properties carries it (ADR-0283): ISO 8601 to the second, with its offset where the PDF stated
 * one (`Z` or `±HH:MM`) and without where it did not, since a PDF date may name no zone and inventing one would change
 * what it says.
 */
export const documentDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})?$/u)
  .max(25);

/** The four texts document properties edits, by the window's names. */
export const DOCUMENT_INFORMATION_TEXTS = ['title', 'author', 'subject', 'keywords'] as const;
export type DocumentInformationText = (typeof DOCUMENT_INFORMATION_TEXTS)[number];

/** The six values document properties edits: four texts, empty for none, and two dates, `null` for none. */
export const documentInformationFieldsSchema = z
  .object({
    title: z.string().max(MAX_DOCUMENT_INFORMATION_TEXT),
    author: z.string().max(MAX_DOCUMENT_INFORMATION_TEXT),
    subject: z.string().max(MAX_DOCUMENT_INFORMATION_TEXT),
    keywords: z.string().max(MAX_DOCUMENT_INFORMATION_TEXT),
    created: documentDateSchema.nullable(),
    modified: documentDateSchema.nullable(),
  })
  .strict();
export type DocumentInformationFields = z.infer<typeof documentInformationFieldsSchema>;

/**
 * Sets the document's own information (ADR-0283): the Info dictionary always, and the XMP packet where the document
 * has one, so no reader shows a stale value. All six together, because the window shows and sends them together.
 */
export const setDocumentInformationSchema = z
  .object({ kind: z.literal('setDocumentInformation'), fields: documentInformationFieldsSchema })
  .strict();

/**
 * What document properties shows (ADR-0283): the six as the document states them (XMP first, then Info), which of the
 * two copies it has, and what is read only.
 */
export const documentInformationSchema = z
  .object({
    fields: documentInformationFieldsSchema,
    has: z.object({ info: z.boolean(), xmp: z.boolean() }).strict(),
    creator: z.string().max(MAX_DOCUMENT_INFORMATION_TEXT).nullable(),
    producer: z.string().max(MAX_DOCUMENT_INFORMATION_TEXT).nullable(),
    /** MuPDF's own report, `PDF-1.7` or the like. */
    format: z.string().max(64),
    /** MuPDF's own report of the encryption, `None` where there is none. */
    encryption: z.string().max(256),
    permissions: z.object({ print: z.boolean(), copy: z.boolean(), edit: z.boolean(), annotate: z.boolean() }).strict(),
    pageCount: z.number().int().nonnegative(),
    /** The first page's displayed size in points, `null` for a document with no page. */
    firstPage: z.object({ width: z.number().nonnegative(), height: z.number().nonnegative() }).strict().nullable(),
    /**
     * The PDF's own permanent id, the FIRST string of its trailer `/ID`, as lower-case hex; `null` where it has none
     * (ADR-0279: what chat history recognises a document by). Bounded at 64 bytes, longer than any writer uses.
     */
    permanentId: z
      .string()
      // THE BOUND SAID TWICE ON PURPOSE: the pattern already stops at 128 characters, but `payloadBounds.test.ts` reads a
      // string's bound from its `.max()`, and a pattern's length is not something a schema walk can see.
      .max(128)
      .regex(/^(?:[0-9a-f]{2}){1,64}$/u)
      .nullable(),
  })
  .strict();
export type DocumentInformation = z.infer<typeof documentInformationSchema>;

/**
 * Strips active content from a document, and optionally flattens it.
 *
 * ## A LIST, because *sanitize* is not one thing
 *
 * A person removing embedded files may want to keep their form fillable, and a
 * person flattening a form for archive may not care about JavaScript. A boolean
 * named `sanitize` would make one choice for all four and put the reason in a
 * tooltip.
 *
 * **Empty is refused by the schema**, because a sanitise that removes nothing
 * is a command that reports success for doing nothing — and it would still
 * take a checkpoint and bump the version.
 */
export const sanitizeDocumentSchema = z.object({
  kind: z.literal('sanitizeDocument'),
  parts: z.array(z.enum(PDF_SANITIZE_PARTS)).min(1).max(PDF_SANITIZE_PARTS.length),
}).strict();

/**
 * The longest find or replacement string this boundary will carry.
 *
 * Not an L11 bound — both are the *renderer's* strings and neither scales with
 * the document — but a schema that accepted an unbounded one would let a
 * renderer hand main an arbitrarily large allocation, and every other payload
 * here is bounded.
 *
 * **THIS COMMENT CLAIMED A DERIVATION THAT HAD BEEN UNDONE**, and said so from
 * one side while `channels.ts` said the opposite from the other: it read
 * *`MAX_QUERY_LENGTH` is derived from this*, while that constant's own comment
 * has recorded since 2026-09-10 that it is **a literal again**, with the reason
 * — a query is a read's parameter and a find string is a command's, and the two
 * can correctly differ. Both halves of a cross-module relationship were in the
 * repository and only one of them was true. Corrected here 2026-09-12, in the
 * half that was stale.
 *
 * Three payloads take this bound and the relationship between them is real
 * rather than coincidental: `replaceAllText`'s find and replace, and
 * `markMatchesForRedaction`'s query. All three are a **command's** string, and
 * all three rewrite a document.
 *
 * **Moved above the redaction schemas 2026-09-12** for a reason with no opinion
 * in it: a `const` is in its temporal dead zone until its declaration
 * evaluates, and a schema that referenced it from higher up the file would
 * throw at import.
 */
export const MAX_FIND_TEXT = 512;

/**
 * How many hits one page may carry before this build refuses to mark any.
 *
 * MuPDF's `PDFPage.search(needle, max_hits)` answers up to `max_hits` and says
 * nothing about whether it stopped. So a cap reached is indistinguishable from
 * a document that had exactly that many — and for a redaction, *some matches
 * were not marked* is the failure the whole feature exists to prevent. The
 * kernel refuses the page rather than marking a prefix of it.
 *
 * 4,096 was the annotation channel's bound, and that reason went on 2026-10-01:
 * the channel now crosses in parts (ADR-0130), so what stands is that
 * `max_hits` must be a number. A dense page carries about 500 words, so 4,096
 * matches on ONE page is every word eight times over; `docs/JOURNAL.md`' entry
 * *No document-size refusals* records it with the rest of the class.
 */
export const MAX_REDACT_MATCHES_PER_PAGE = 4096;

/**
 * Marks every occurrence of a search term for redaction.
 *
 * ## It MARKS, and burning in is still the other command
 *
 * *Find and redact* in one irreversible step is a search that removes content
 * on a guess: a person types a term, and the thing they cannot check is what
 * else matched it. This creates `/Redact` marks, which are visible, movable and
 * erasable; `applyRedactions` is what removes anything, behind its own confirm.
 *
 * The two-step shape is also what makes *mixed in one pass* real — marks from a
 * search and marks somebody drew are the same annotation, and one burn-in takes
 * both.
 *
 * ## NO CASE OPTION, and that is the engine rather than a gap
 *
 * Measured 2026-09-12: MuPDF's page search is **case-insensitive** and its JS
 * binding takes no option to change that — a needle and its upper-cased form
 * answer the same 24 hits. A *match case* control would be one that renders and
 * does nothing.
 *
 * ## Why it does not reuse the application's own search
 *
 * `textSearch.ts` answers *where in this document's text*, as a line and an
 * offset, and the substrate reports no per-character geometry — so a mark built
 * from it would cover the whole **line**, redacting text nobody searched for.
 * MuPDF's page search answers *where on this page*, as quads. Its own header
 * records that the two answer different questions; this is the caller that
 * needs the second one.
 */
export const markMatchesForRedactionSchema = z.object({
  kind: z.literal('markMatchesForRedaction'),
  /** What to look for. Bounded like every string that crosses. */
  query: z.string().min(1).max(MAX_FIND_TEXT),
  pages: z.union([z.literal('all'), pageSetSchema]),
}).strict();

/**
 * What a burned-in redaction leaves where the content was.
 *
 * Measured 2026-09-12 (`.probe/redact.mjs`): MuPDF's `applyRedactions` takes
 * `black_boxes` and draws a filled rectangle into the page's own content when
 * it is true. `none` removes the content and draws nothing, which is what a
 * person wants when the mark's own colour was the design.
 *
 * **There is no `blurred`, and that is a ruling with a measurement behind it.**
 * MuPDF offers no blur. Every way to add one puts either a REMOVABLE annotation
 * over redacted content — a cover a reader can delete — or a second writer
 * inside one command. And the cover is cosmetic by then: the content is gone,
 * so a blur would be an appearance implying something is still underneath it.
 * What replaces it is {@link PDF_REDACT_IMAGES}, which is a real choice about
 * what is removed rather than about how the hole looks.
 */
export const PDF_REDACT_COVERS = ['solid', 'none'] as const;

/** One of {@link PDF_REDACT_COVERS}. */
export type PdfRedactCover = (typeof PDF_REDACT_COVERS)[number];

/**
 * What a burned-in redaction does to an IMAGE it covers.
 *
 * Measured 2026-09-12 (`.probe/redactImages.mjs`) over a one-image page, with a
 * mark across the middle half of it:
 *
 * | MuPDF method | images left | bytes |
 * |---|---|---|
 * | `REDACT_IMAGE_NONE` | 1 | 62,936 — **the covered pixels survive** |
 * | `REDACT_IMAGE_REMOVE` | 0 | 556 |
 * | `REDACT_IMAGE_PIXELS` | 1 | 65,699 — the image is rewritten with the covered pixels blanked |
 * | `REDACT_IMAGE_UNLESS_INVISIBLE` | 0 | 556 |
 *
 * **`none` is not offered**, and that is the whole reason this is an enum of
 * two rather than a passthrough of MuPDF's four: it leaves the covered image
 * content in the file, under a black box, which is the failure redaction exists
 * to prevent. A command that can express it is a command somebody can get
 * wrong (B5).
 *
 * `pixels` is the default a surface offers because it is the one that removes
 * what was marked and nothing else; `remove` is there for a person who wants
 * the whole image gone.
 */
export const PDF_REDACT_IMAGES = ['pixels', 'remove'] as const;

/** One of {@link PDF_REDACT_IMAGES}. */
export type PdfRedactImages = (typeof PDF_REDACT_IMAGES)[number];

/**
 * Burns every redact mark on the named pages into the document.
 *
 * ## It is the OTHER HALF of the mark, and D3 row 131 said so first
 *
 * A `/Subtype /Redact` annotation says *this is to be removed* and removes
 * nothing; `addAnnotation`'s own payload has carried that sentence since
 * 2026-09-06. This is the command it named, and it is a different command with
 * a different save mode: `purpose: 'removal'`, because an incremental save
 * leaves the covered content readable by walking the xref chain
 * ([ADR-0008](../../../docs/DECISIONS/0008-save-mode-is-determined-by-purpose.md)
 * rule 1).
 *
 * ## PAGES, because MuPDF redacts a page at a time
 *
 * `applyRedactions` is on `PDFPage`, so *one pass over the whole document* is a
 * loop this build writes rather than a call the engine offers. The scope
 * travels as `'all'` or a list, exactly as `cropPages`' does and for the same
 * reason: expanding `'all'` would put one integer per page on the wire (L11).
 */
export const applyRedactionsSchema = z.object({
  kind: z.literal('applyRedactions'),
  pages: z.union([z.literal('all'), pageSetSchema]),
  cover: z.enum(PDF_REDACT_COVERS),
  images: z.enum(PDF_REDACT_IMAGES),
  /**
   * Whether the document's **title** survives the burn-in.
   *
   * ## The owner's answer to ADR-0079's open question, 2026-09-21
   *
   * A burn-in removes the XMP packet and the Info dictionary whole, because no
   * region maps to metadata and matching the removed text against it would be a
   * search whose silence is the reassuring answer — a title saying the same
   * thing in other words passes it. What that costs is a document that loses its
   * title, author, subject and keywords, which is a visible loss on a file
   * somebody meant to share. The ADR recorded the trade and left the choice.
   *
   * **The title alone, and never the rest.** Keeping the whole Info dictionary
   * would carry author, subject and keywords with it, and those are fields a
   * redacted document has no reason to keep. So this is one field rather than a
   * *keep metadata* flag: the kernel rebuilds an Info carrying only `/Title`.
   *
   * **`false` is not a default anyone may skip.** The surface spells it out on
   * every call, because the safe side is removal and a payload where absence
   * meant *keep* would make every caller that forgot into a leak. The dialog's
   * checkbox is off, and says a title can itself contain what was redacted.
   */
  keepTitle: z.boolean(),
  /**
   * Keep the bookmarks whose destination is a page this burn-in redacts nothing on (ADR-0163's correction of
   * 2026-11-06, the owner reversing *no option to keep them*). `false` removes the whole outline, as every burn-in did
   * before.
   *
   * **Required, for `keepTitle`'s reason**: the safe side is removal, so absence must never mean *keep*. Every caller
   * spells it out; the prompt on save, close, export, print or send sends `false`.
   */
  keepBookmarks: z.boolean(),
}).strict();

/**
 * Burns ONE redact mark into the document and leaves every other a mark (the owner's request of 2026-12-19).
 *
 * {@link applyRedactionsSchema}'s choices without its scope, and a handle in the scope's place: the mark's page and its
 * place in the walk that listed it, at that walk's version, so a document that has moved is refused rather than another
 * mark burned in. A kind of its own and not an optional field of that one, because the handle's version is what the bus
 * checks by kind, and a burn-in of everything names no annotation to be stale.
 */
export const applyRedactionMarkSchema = applyRedactionsSchema
  .omit({ kind: true, pages: true })
  .extend({
    kind: z.literal('applyRedactionMark'),
    page: z.number().int().nonnegative(),
    index: z.number().int().nonnegative(),
    version: docVersionSchema,
  })
  .strict();

/**
 * The encryption schemes this build will WRITE.
 *
 * Measured 2026-09-12 (`.probe/passwordSave.mjs`, JOURNAL that date): MuPDF's
 * writer accepts all four and each reads back. `aes-256` is what the surface
 * offers; the three weaker ones are here because a document already carrying
 * one has to be re-saved with it rather than silently upgraded, and because
 * removing a password is `none`.
 *
 * **`none` is a member rather than a separate command**, and that is the row
 * boundary being drawn where the format draws it: *set a password*, *change the
 * permission flags* and *remove the password* are three surfaces over one write
 * — `/Encrypt` present with these terms, or absent. Three commands would be
 * three writers of one concern (B3), disagreeing the first time one learns a
 * term the others do not.
 */
export const PDF_ENCRYPTIONS = ['none', 'rc4-40', 'rc4-128', 'aes-128', 'aes-256'] as const;

/** One of {@link PDF_ENCRYPTIONS}. */
export type PdfEncryption = (typeof PDF_ENCRYPTIONS)[number];

/**
 * The permissions a PDF's `/P` entry can withhold, by the name a person reads.
 *
 * **Named rather than numbered on the wire.** `/P` is a bitfield of *negative*
 * permissions in a signed 32-bit integer with reserved bits that must stay set,
 * and a renderer composing one is a renderer holding a rule the format owns
 * (B3a). The composition happens once, in the kernel, from this list.
 *
 * The set is PDF 2.0's, less the two this build cannot honestly offer:
 * bit 10 (accessibility extraction) is **deprecated and always granted** in
 * PDF 2.0, and offering a control that the format says is ignored is the
 * wired-tools rule's own defect.
 */
export const PDF_PERMISSIONS = [
  'print',
  'modify',
  'copy',
  'annotate',
  'fill-forms',
  'assemble',
  'print-high-quality',
] as const;

/** One of {@link PDF_PERMISSIONS}. */
export type PdfPermission = (typeof PDF_PERMISSIONS)[number];

/**
 * Sets, changes or removes a document's protection.
 *
 * ## It is a SAVE-SIDE effect, and that is the engine's own shape
 *
 * Measured 2026-09-12: a plain `saveToBuffer('')` of a document opened from
 * encrypted bytes **keeps the encryption** — MuPDF's default is
 * `encrypt=keep`. So protection is a property of how a document is written,
 * not a mutation of its page tree, and this command records that property on
 * the engine's session for every later serialise to read. It is the same shape
 * `flattenFormFields` already uses for garbage collection (ADR-0045), which is
 * the precedent rather than a new idea.
 *
 * ## The passwords travel to the host and no further
 *
 * Same rule as `document.unlock`'s (ADR-0055): the values reach the process
 * that holds the plaintext anyway, and nothing on this side keeps them.
 *
 * ## `permissions` is what is GRANTED
 *
 * The positive list, because that is what a person chooses. `/P` withholds, so
 * the inversion happens where the bitfield is composed — once, in the kernel.
 * An omitted list means **all of them**, which is what an unprotected document
 * already grants and therefore the only safe default for a command whose
 * payload can be built by something that has not thought about it.
 */
export const setDocumentProtectionSchema = z.object({
  kind: z.literal('setDocumentProtection'),
  encryption: z.enum(PDF_ENCRYPTIONS),
  /**
   * The password a reader needs to OPEN the document, or absent for none.
   *
   * Absent with an owner password set is a real and useful state: the document
   * opens for everybody and only its permissions are protected.
   */
  userPassword: z.string().min(1).max(DOCUMENT_PASSWORD_MAX_CHARS).optional(),
  /** The password that grants full rights, or absent for none. */
  ownerPassword: z.string().min(1).max(DOCUMENT_PASSWORD_MAX_CHARS).optional(),
  /** What a reader without the owner password may do. Absent means everything. */
  permissions: z.array(z.enum(PDF_PERMISSIONS)).max(PDF_PERMISSIONS.length).optional(),
}).strict();

/**
 * How large a form-data file this build will read.
 *
 * A form's values are text — the largest real one anybody has put in front of
 * this build is tens of kilobytes — so this is a bound on a file a **stranger**
 * supplies rather than a promise about what a form may hold. It is checked
 * before the read, for `MAX_IMAGE_BYTES`' reason: refusing a file after loading
 * it into memory is a bound that costs exactly what it exists to avoid.
 */
export const MAX_FORM_DATA_BYTES = 8 * 1024 * 1024;

/**
 * How large a Markdown file this build will compose into a PDF.
 *
 * Checked before the read, for `MAX_IMAGE_BYTES`' reason. The figure is chosen
 * against what composing costs in the compose host
 * ([ADR-0060](../../../docs/DECISIONS/0060-an-imported-source-is-parsed-in-a-contained-host-that-holds-no-document.md)),
 * measured 2026-09-13 with a scratch probe, one input per process, reading the
 * operating system's peak resident set:
 *
 * - four MiB of prose: 5.8 s and 472 MiB, 1,293 pages;
 * - four MiB of alternating emphasis — the costliest shape found, because no two
 *   adjacent runs share a face: 27.6 s and 1,742 MiB.
 *
 * So the worst measured input at this bound stays inside the host's 3 GiB job
 * limit, and a source past it is a file nobody writes by hand. A crafted source
 * under it can still be slow; that is contained in a process whose ending affects
 * no open document, which is why the bound exists for mistakes rather than for
 * attackers.
 */
export const MAX_MARKDOWN_BYTES = 4 * 1024 * 1024;

/**
 * The largest CSV source ONE composition reads. A larger file is not refused: it is cut at record starts into parts each
 * within this bound and composed part by part (the owner's O10, `csvSplit.ts`), so this bounds a part's wait, not a file.
 *
 * **One mebibyte, a quarter of Markdown's, and TIME decided it, not memory.**
 * Measured 2026-09-13 with a scratch probe, one shape per process, composing in the
 * compose host's code on US Letter:
 *
 * | shape | 4 MiB | 1 MiB |
 * |---|---|---|
 * | one column per record | 118.2 s, 1,254 MiB | 18.0 s, 551 MiB |
 * | six short columns | 17.0 s, 771 MiB | 4.1 s, 382 MiB |
 * | eighteen columns | 18.6 s, 958 MiB | 4.7 s, 435 MiB |
 * | three long wrapping cells | 13.4 s, 663 MiB | 4.2 s, 326 MiB |
 *
 * Every reading is under the host's 3 GiB job limit. What is not is the wait: cost
 * follows the number of records, and four mebibytes of one-column rows is about
 * 700,000 rows and two minutes. At one mebibyte the worst shape is 18 s, inside the
 * Markdown import's measured worst of 27.6 s. **Cost grows faster than size** — four
 * times the bytes took 6.6 times as long — so a bound scaled up from a small reading
 * would be too generous.
 */
export const MAX_CSV_BYTES = 1024 * 1024;

/**
 * The largest Office file an import reads, checked before the read
 * ([ADR-0120](../../../docs/DECISIONS/0120-office-import-is-onlyoffices-x2t-contained.md)).
 *
 * **CHOSEN, not measured against the converter.** The converter runs contained under its own
 * memory and time ceilings, so what this bounds is `main`: the file is read whole and copied into
 * the converter's session area, and 100 MiB is that transient copy's ceiling. A slide deck of
 * photographs reaches tens of mebibytes; past this, the person is told the bound.
 */
export const MAX_OFFICE_IMPORT_BYTES = 100 * 1024 * 1024;

/**
 * The bounds on an image import, which composes one page per picked image in the
 * compose host.
 *
 * **Four numbers because the cost has three axes, and none is the file size alone.**
 * Measured 2026-09-13 with a scratch probe running pdf-lib's own embedding, one shape
 * per process:
 *
 * | shape | time | peak |
 * |---|---|---|
 * | one flat PNG, 8,000 × 8,000, 203 KB | 7.2 s | 744 MiB |
 * | one flat PNG, 12,000 × 12,000, 450 KB | 18.2 s | 1,583 MiB |
 * | two / four flat 8,000 × 8,000 PNGs | 15.6 / 29.4 s | 929 / 1,294 MiB |
 * | one noise JPEG, 8,000 × 8,000, 82 MB | 0.26 s | 228 MiB |
 * | three of that JPEG | 1.0 s | 541 MiB |
 * | 500 noise PNGs, 200 × 200 | 10.3 s | 163 MiB |
 *
 * `embedPng` decodes every pixel, about 10.5 bytes of working memory per pixel, which
 * is released once the image is embedded; about 180 MiB of each 64-megapixel PNG stays
 * until the document is saved. `embedJpg` reads only the header, so a JPEG costs its
 * bytes, about twice over. So:
 */

/** The most images one import takes. 500 small images measured at 10.3 s. */
export const MAX_IMPORT_IMAGES = 500;

/** A worksheet's last row, the format's (ECMA-376 §18.3.1.73) — what a workbook row named anywhere is bounded by. */
export const MAX_WORKBOOK_ROW = 1_048_576;
/** A sheet name as a file may spell it: Excel's own limit is 31, and a file past it is still read, to this bound. */
export const MAX_WORKBOOK_SHEET_NAME = 255;

/**
 * How many calculated fields a fill's prior may name, and how long each name and value may be (the kernel's
 * `fieldCalculation.ts`). A form past any of them is filled with a checkpoint for its undo, which restores it exactly too.
 * A calculated value is a number, so 64 characters is far past any real one; the three bounds' product, about 37 KiB,
 * crosses the host's pipe in one frame. Here rather than beside the calculation, because the MuPDF host's channel map
 * bounds its wire with them, and a channel map that imported a module drawing appearances imported the whole annotation
 * writer back into itself: an import cycle that left the bounds undefined while the schemas were built.
 */
export const MAX_CALCULATED_PRIORS = 64;
export const MAX_CALCULATED_NAME = 512;
export const MAX_CALCULATED_TEXT = 64;

/**
 * The families one answer of the compose host's list carries: a page, because the whole list at its worst is several MB
 * of JSON against the host's 256 KiB frame (`hostRoutes.test.ts`). An entry at its worst is four 128-character names —
 * the family, what it looks like, and since ADR-0250 two `local()` names — each escaped six bytes a character, about
 * 3.2 KB: a page of 128 read 408,279 bytes at its worst (2026-10-16, that test), so a page is 64, about 204 KB.
 */
export const FONT_FAMILIES_PAGE = 64;

/**
 * The families bundled with Monstera, by the names their faces state, which the renderer may ask the bytes of to draw
 * them in the font picker and the editor (ADR-0250 Decision 2): a CLOSED set, so a request for anything else cannot be
 * expressed — the schema refuses it before a handler runs. `main` answers each from a table keyed by this list, never a
 * path made from the name; a member with no pinned file there is a compile error in that table.
 */
export const BUNDLED_FAMILIES = [
  'Arimo',
  'Tinos',
  'Cousine',
  'Carlito',
  'Caladea',
  'Noto Sans Arabic',
  'Noto Naskh Arabic',
  'Noto Sans Symbols 2',
] as const;
export const bundledFamilySchema = z.enum(BUNDLED_FAMILIES);
export type BundledFamily = z.infer<typeof bundledFamilySchema>;

/**
 * The most bytes one bundled face's answer carries: the largest upright file the provisioner pins is NotoSansSymbols2
 * at 1,233,128 bytes (`scripts/provision/fonts.mjs`, read 2026-10-16), and this is 1.25 MiB. A test holds every pinned
 * upright file under it, so a larger pin is a red test rather than a refused answer.
 */
export const MAX_BUNDLED_FACE_BYTES = 1_310_720;

/**
 * A face's name as a renderer's `local()` may carry it (ADR-0250): the letters, digits and punctuation PostScript names
 * use, so the name cannot close the CSS string it is written in. The ONE statement of it: the host lists a family's
 * `local` only where its name passes this, so the list is never refused for a name the schema would not take.
 */
export const LOCAL_FONT_NAME = /^[A-Za-z0-9 ._+-]+$/u;

/** One font family a picker lists: its name, where it is, what its licence allows, and its bold and italic. */
export const fontFamilySchema = z
  .object({
    name: z.string().min(1).max(MAX_FONT_FAMILY_NAME),
    origin: z.enum(['installed', 'bundled']),
    embedding: z.enum(['subset', 'whole', 'never']),
    bold: z.boolean(),
    italic: z.boolean(),
    /** For a bundled family drawn to another's measure, that family: the picker says *Carlito (looks like Calibri)*. */
    looksLike: z.string().min(1).max(MAX_FONT_FAMILY_NAME).optional(),
    /**
     * For an installed family, the names its face nearest an upright regular may be found by, which the renderer draws it
     * by through `local()`, each in turn (ADR-0250 Decision 1): its PostScript name and, for a variable face, the family
     * Windows draws it as. Each in {@link LOCAL_FONT_NAME}, so none can close the CSS string it is placed in.
     */
    locals: z.array(z.string().min(1).max(MAX_FONT_FAMILY_NAME).regex(LOCAL_FONT_NAME)).min(1).max(2).optional(),
  })
  .strict();

/** See {@link fontFamilySchema}. */
export type FontFamilyEntry = z.infer<typeof fontFamilySchema>;

/** A computer's font families as a host lists them: what the list holds, and how many past its bound it could not. */
export interface ListedFontFamilies {
  readonly families: readonly FontFamilyEntry[];
  readonly more: number;
}

/**
 * What `app.fontFamilies` answers, and what a dialog that offers the one font picker is handed: the ONE statement of the
 * list's shape, so the channel and every dialog prop carrying its answer cannot disagree (B3a).
 */
export const listedFontFamiliesSchema = z
  .object({
    listed: z.boolean(),
    families: z.array(fontFamilySchema).max(MAX_FONT_FAMILIES),
    more: z.number().int().min(0),
  })
  .strict();

/**
 * One font a document names, for the picker's *In this document* (the owner's B2.8): the name it states, its subset tag
 * kept, and whether it is a subset, which the picker says in words.
 */
export const documentFontSchema = z
  .object({
    name: z.string().min(1).max(MAX_FONT_FAMILY_NAME),
    partial: z.boolean(),
  })
  .strict();

/** See {@link documentFontSchema}. */
export type DocumentFontEntry = z.infer<typeof documentFontSchema>;
/**
 * Part PDFs ONE JOIN takes (decision C): the compose host's `engine/join-pdfs` list. It bounded a whole workbook import
 * until 2026-10-02, and a workbook of 1,025 visible sheets was refused at it (JOURNAL, *No document-size refusals*, table
 * A row 12); main now joins more parts in stages of this many, so it bounds a request, never a workbook.
 */
export const MAX_WORKBOOK_PARTS = 1024;

/**
 * The most pixels one PNG may have: 100 megapixels, about 1.1 GiB of decode working
 * memory by the slope above, inside the host's 3 GiB job limit with room to spare.
 */
export const MAX_IMPORT_IMAGE_PIXELS = 100_000_000;

/**
 * THE ONE SET TOTAL of a picture import, the owner's decision of 2026-10-18 (question 8, (b)), in place of the two there
 * were (256 MiB of bytes and 200 megapixels of PNG): 1 GiB of pictures, refused at once, before any work starts.
 *
 * DERIVED FROM THE COMPOSE HOST'S BUDGET, MEASURED 2026-10-18 on this project's Windows laptop by
 * `_review/imageSetMemory.mjs`, the composer the host runs, over JPEGs of 256 MiB: a set's peak private memory rose about
 * twice its bytes — 520 MB for 256 MiB, 1,033 for 512, 1,548 for 768, 2,062 for 1 GiB, 2,140 MB in all — because the
 * composer holds every embedded picture and the finished PDF together. The host is ended at its budget less 512 MiB,
 * about 2.5 GB (ADR-0023, corrected 2026-10-03), so 1 GiB is the largest set that stays inside it with room.
 *
 * MEASURED FOR JPEGS, which are embedded without decoding; a PNG is decoded and embedded again, so its share follows its
 * pixels, each picture bounded apart by {@link MAX_IMPORT_IMAGE_PIXELS}. Each file is also bounded by
 * {@link MAX_PAGE_IMAGE_BYTES} before it is read. The camera's frames, which cross to `main` as bytes, take the same total.
 */
export const MAX_IMPORT_IMAGE_BYTES = 1024 * 1024 * 1024;

/**
 * Which encodings an IMPORT can read.
 *
 * It was `['json', 'fdf']` for one commit, because XFDF needed a reader this
 * repository did not have and a command admitting a format whose apply refuses
 * is the display-only defect one layer below the surface. The reader landed
 * ([ADR-0046](../../../docs/DECISIONS/0046-a-strict-xfdf-reader-rather-than-an-xml-parser.md))
 * and the member joined it.
 *
 * **Still its own enum rather than `formDataFormatSchema`**, now that the two
 * agree: they are two questions — *what can this build write* and *what can it
 * read* — and they were different a commit ago. Collapsing them the moment they
 * coincide is the shape that makes the next divergence a surprise.
 */
export const formDataImportFormatSchema = z.enum(['json', 'xfdf', 'fdf']);

/** See {@link formDataImportFormatSchema}. */
export type FormDataImportFormat = z.infer<typeof formDataImportFormatSchema>;

/**
 * The formats annotations are exchanged in (ADR-0077). The same three names as form data's and a
 * set of its own, for {@link formDataImportFormatSchema}'s reason: two features that coincide
 * today are not one decision.
 */
export const annotationDataFormatSchema = z.enum(['json', 'xfdf', 'fdf']);

/** See {@link annotationDataFormatSchema}. */
export type AnnotationDataFormat = z.infer<typeof annotationDataFormatSchema>;

/** How large an annotation file this build reads: {@link MAX_FORM_DATA_BYTES}' bound and reason. */
export const MAX_ANNOTATION_DATA_BYTES = 8 * 1024 * 1024;

/** The entries a skipped comment can name; diagnostics never carry a parser's text. */
export const ANNOTATION_IMPORT_FIELDS = [
  'entry', 'page', 'subtype', 'rect', 'colour', 'interiorColour', 'opacity', 'borderWidth',
  'contents', 'author', 'subject', 'modified', 'quadPoints', 'inkList', 'vertices', 'line',
  'lineEndings', 'icon', 'defaultAppearance',
] as const;
export const MAX_ANNOTATION_IMPORT_SKIPS = 100;
export const annotationImportSkippedSchema = z.object({
  comment: z.number().int().positive(),
  page: z.number().int().positive().optional(),
  reason: z.enum(['missing-page', 'unsupported-kind', 'missing-entry', 'invalid-entry']),
  field: z.enum(ANNOTATION_IMPORT_FIELDS).optional(),
}).strict();
export type AnnotationImportSkipped = z.infer<typeof annotationImportSkippedSchema>;
export const annotationImportReportSchema = z.object({
  imported: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  pages: z.number().int().nonnegative(),
  skipped: z.array(annotationImportSkippedSchema).max(MAX_ANNOTATION_IMPORT_SKIPS).readonly(),
  more: z.number().int().nonnegative(),
}).strict();
export type AnnotationImportReport = z.infer<typeof annotationImportReportSchema>;

/**
 * Adds the annotations a file carries (ADR-0077).
 *
 * `importFormData`'s route and its reasons: main picks and reads the file, the bytes travel the
 * granted directory, and the parse happens in the engine host, where a stranger's file belongs.
 * The shared import plan checks each record and destination page before creating the valid
 * comments. Its query reports each shortfall (ADR-0223).
 */
export const importAnnotationsSchema = z.object({
  kind: z.literal('importAnnotations'),
  format: annotationDataFormatSchema,
  bytes: z.custom<Uint8Array>(
    (value) => value instanceof Uint8Array && value.byteLength <= MAX_ANNOTATION_DATA_BYTES,
    { message: 'not annotation data this build will read, or larger than the bound' },
  ),
  /**
   * A PASTE: the page EVERY record lands on, overriding the page each record names, and whether to
   * nudge them — the annotation clipboard (2026-09-21). Absent for a file import.
   *
   * ## One importer, not a second writer of annotations from records
   *
   * A paste is a set of interchange records written into a document, which is exactly what this
   * command already is. A `pasteAnnotations` kind beside it would be a second path from a record
   * to an annotation — two opinions about `writeEntries` the day either learns a subtype. So the
   * clipboard mints THIS command in main, from records main read and held, and the renderer — for
   * which this kind stays withheld — never holds a byte of them.
   *
   * ## `nudge` is MAIN'S decision, never inferred from a page number
   *
   * A copy written exactly over its original is a paste a person cannot see and will run again, so
   * a paste onto the page it came from moves 12 points right and down, geometry and all. What
   * decides that is *the same page of the same document*, and the kernel cannot see the second
   * half: a record names a page, not a document. Inferring it from `record.page === page` was the
   * first version, and it nudged a stamp copied from page 1 of one file onto page 1 of another.
   * Main holds the clipboard and knows where it came from, so main says.
   */
  paste: z
    .object({
      page: z.number().int().nonnegative(),
      nudge: z.boolean(),
    })
    .strict()
    .optional(),
}).strict();

/**
 * Fills every field a data file names, matching by the field's own name.
 *
 * ## THE BYTES ARE HERE, and they leave before the wire
 *
 * `placeImage`'s argument, unchanged: the file *is* the intent, it scales with
 * the file and not with the document, and the renderer never holds it — main
 * picks it, reads it and mints this. It is routed to MuPDF, whose pipe carries
 * JSON, so the declaration says `asset: 'bytes'` and the transport moves them
 * through the granted directory
 * ([ADR-0044](../../../docs/DECISIONS/0044-an-image-reaches-the-engine-the-way-the-document-does.md),
 * corrected 2026-09-08 — the member was called `'image'` and the axis was never
 * about images).
 *
 * **Decoding an FDF needs MuPDF** — an FDF is PDF syntax, and MuPDF declares no
 * FDF symbol at all, so the file opens as a `PDFDocument` rather than through a
 * reader. Invariant 20 keeps MuPDF out of `main`, so the parse happens where
 * the engine is, which is also where hostile input belongs: an imported file is
 * the most attacker-controlled thing this row touches.
 *
 * ## Matching is by NAME, so there is no version and no handle
 *
 * A data file names fields, not walk positions. So this command names nothing a
 * walk answered and cannot be stale against an earlier read — `targets: 'none'`,
 * for `flattenFormFields`' reason.
 *
 * ## What it refuses, and why refusing beats a partial fill
 *
 * An entry naming a field the document does not have is **ignored**: a form
 * exported from another revision carries them, and that is ordinary. But a
 * value the field's own type rules reject — an option a dropdown does not
 * offer, text aimed at a tick box — refuses the **whole** command, naming the
 * field. A half-applied form with no report is the reassuring failure this row
 * exists to prevent, and `undo: 'checkpoint'` means there is no partial state
 * to unwind.
 *
 * And a file that matches **nothing** refuses too. Filling zero fields
 * successfully is indistinguishable from importing the wrong file, which is the
 * most likely mistake a person makes here.
 */
export const importFormDataSchema = z.object({
  kind: z.literal('importFormData'),
  format: formDataImportFormatSchema,
  // `z.custom` AND NOT `z.instanceof(...).refine(...)`, which is `placeImage`'s
  // spelling and not a style choice: `instanceof` infers
  // `Uint8Array<ArrayBuffer>` where the rest of this build passes
  // `Uint8Array<ArrayBufferLike>`, so the narrower one fails to accept a buffer
  // read off disk — the compiler said so at the transport, which is the right
  // place for it to have said so.
  bytes: z.custom<Uint8Array>(
    (value) => value instanceof Uint8Array && value.byteLength <= MAX_FORM_DATA_BYTES,
    { message: 'not form data this build will read, or larger than the bound' },
  ),
}).strict();

/** Why an import left a field as the document had it. The words a person reads for each are the surface's. */
export const IMPORT_SKIP_REASONS = [
  'not-in-document',
  'read-only',
  'several-values',
  'option-not-offered',
  'cannot-be-filled',
  // A RECORD OF THE FILE no field can be read from: no name, or a value that is not text. The rest of the file is read.
  'unreadable-record',
] as const;

/** How many skipped fields an import's report names, and how much of each name: shown, so cut to what a row can hold. */
export const MAX_IMPORT_SKIPS = 100;
export const MAX_IMPORT_SKIP_NAME = 128;

/** One field an import left alone, and why. */
export const importSkippedSchema = z
  .object({ name: z.string().max(MAX_IMPORT_SKIP_NAME), reason: z.enum(IMPORT_SKIP_REASONS) })
  .strict();

/** See {@link importSkippedSchema}. */
export type ImportSkipped = z.infer<typeof importSkippedSchema>;

/** How many options a created choice field may offer, and how long each may be. */
export const MAX_FIELD_OPTIONS = 256;
/** See {@link MAX_FIELD_OPTIONS}. */
export const MAX_FIELD_OPTION = 512;

/**
 * One choice of a dropdown or a list: a plain string where the value a form stores and the text a person reads are the
 * same, and a pair where they are not (`/Opt` entries of two strings: the export value, then the text shown).
 *
 * A string is the common case and stays one, so a document with no pairs sends and reads exactly what it did before.
 */
export const fieldChoiceSchema = z.union([
  z.string().min(1).max(MAX_FIELD_OPTION),
  z.object({ value: z.string().min(1).max(MAX_FIELD_OPTION), label: z.string().max(MAX_FIELD_OPTION) }).strict(),
]);

/** See {@link fieldChoiceSchema}. */
export type FieldChoice = z.infer<typeof fieldChoiceSchema>;

/** The value a form stores for a choice. */
export function choiceValueOf(choice: FieldChoice): string {
  return typeof choice === 'string' ? choice : choice.value;
}

/** The text a person reads for a choice; an empty label is the value, as a reader shows it. */
export function choiceLabelOf(choice: FieldChoice): string {
  if (typeof choice === 'string') return choice;
  return choice.label === '' ? choice.value : choice.label;
}

/** The one spelling of a choice: a string when the text is the value, a pair when it is not. */
export function choiceOf(value: string, label: string): FieldChoice {
  return label === '' || label === value ? value : { value, label };
}

/**
 * A field name, as this boundary defines one.
 *
 * **The empty-segment refusal is this boundary's opinion, not the format's** —
 * the same standing {@link MAX_FIELD_VALUE} takes about `/MaxLen`. A dot makes
 * a parent, so `a..b` asks for a node whose name is nothing, and a tree with an
 * unnameable node in it is a document no reader can address a field in. Refusing
 * it here is cheaper than every reader downstream deciding what it meant.
 *
 * Leading and trailing dots are the same case and are caught by the same rule,
 * which is why it is written over segments rather than as three checks.
 */
const fieldNameSchema = z
  .string()
  .min(1)
  .max(MAX_FIELD_NAME)
  .refine((name) => name.split('.').every((segment) => segment.length > 0), {
    message:
      'a dot in a field name makes a parent in the field tree, so an empty segment asks for a ' +
      'node with no name',
  });

/**
 * What kind of field to create, and what that kind needs.
 *
 * ## Five members, and signature's absence is a MEASUREMENT
 *
 * `formFieldKindSchema` lists eight kinds a reader may report. This union has
 * five, and the gap is not a scoping choice: measured 2026-09-08,
 * `@cantoo/pdf-lib` declares `createTextField`, `createCheckBox`,
 * `createDropdown`, `createOptionList`, `createRadioGroup` and `createButton`,
 * and **no signature factory**. `scripts/research/formFields.mjs` built a
 * signature field by hand out of `context.obj` to have a fixture; a command
 * cannot, without this build writing a field dictionary itself — which is a
 * second writer for the concern §3's matrix has just assigned to pdf-lib (B3).
 *
 * So *create a signature field* is a stated limit of the row, and it is stated
 * as a fact about the writer of record rather than as a to-do.
 *
 * `button` is absent for a different reason and it is not a limit: the D5 row
 * names six types and a push button is not one of them. A factory exists, so
 * the day the row asks for it, it is a member here and nothing else moves.
 *
 * ## NO VALUE, and that is B3 rather than economy
 *
 * A created field is empty. `fillFormField` already exists and §3's matrix puts
 * *Form fields: fill* on **MuPDF**, so a create that also set a value would be
 * writing a value through pdf-lib — two writers for one concern, in the one
 * command where it would be invisible, because the document would look right.
 * A person who draws a field and then types in it sends two commands, which is
 * also what they did.
 */
const createdTextField = z.object({ type: z.literal('text') }).strict();

/**
 * A date format's pattern: `d`, `dd`, `m`, `mm`, `mmm`, `mmmm`, `yy`, `yyyy` and the separators `/`, `-`, `.`, `,` and a
 * space. Named once because a created date field and a set date format are the same rule (B3a).
 */
const fieldDatePatternSchema = z
  .string()
  .min(1)
  .max(32)
  .regex(/^(?:d{1,2}|m{1,4}|y{2}|y{4}|[/\-., ])+$/u);
const createdCheckboxField = z.object({ type: z.literal('checkbox') }).strict();
const createdRadioField = z
  .object({
    type: z.literal('radio'),
    /**
     * Which option in the group this widget is.
     *
     * **A radio group is one field with several widgets** — measured on the
     * fill row, where both of a two-option group answer the same name — so a
     * create names the group and the option separately. Drawing a second
     * option into an existing group is this command again with the same
     * `name` and a different `option`, which is what the gesture is.
     */
    option: z.string().min(1).max(MAX_FIELD_OPTION),
  })
  .strict();

/**
 * The kinds that carry no list of options: text, check box and radio. A create of SEVERAL fields takes only these
 * (ADR-0138 Decision 3), which is what flat field detection sends; a choice field arrives one to a create, as a drawing
 * tool sends it.
 */
export const simpleCreatedFieldSchema = z.discriminatedUnion('type', [
  createdTextField,
  createdCheckboxField,
  createdRadioField,
]);

export const createdFieldSchema = z.discriminatedUnion('type', [
  createdTextField,
  createdCheckboxField,
  createdRadioField,
  /**
   * A push button, with the words drawn on it (ADR-0226 Decision 13). It is made with no action: what a button does
   * when pressed is a script or a submission, which this application neither writes nor runs (invariant 24).
   */
  z
    .object({ type: z.literal('button'), label: z.string().min(1).max(MAX_FIELD_OPTION) })
    .strict(),
  /** A signature field: the empty place a signature is later put (`/FT /Sig`), built from the dictionary. */
  z.object({ type: z.literal('signature') }).strict(),
  /** A date field: a text field carrying a date format, written by `fieldActions.ts` as every reader reads it. */
  z
    .object({ type: z.literal('date'), pattern: fieldDatePatternSchema })
    .strict(),
  z
    .object({
      type: z.literal('dropdown'),
      /** What it offers. At least one, or the control refuses every choice. */
      options: z
        .array(z.string().min(1).max(MAX_FIELD_OPTION))
        .min(1)
        .max(MAX_FIELD_OPTIONS)
        .readonly(),
    })
    .strict(),
  z
    .object({
      type: z.literal('listbox'),
      /** What it offers. See the dropdown beside it. */
      options: z
        .array(z.string().min(1).max(MAX_FIELD_OPTION))
        .min(1)
        .max(MAX_FIELD_OPTIONS)
        .readonly(),
    })
    .strict(),
]);

/** What kind of field a create makes. See {@link createdFieldSchema}. */
export type CreatedField = z.infer<typeof createdFieldSchema>;

/**
 * Creates one AcroForm field where a person drew it.
 *
 * ## The writer is pdf-lib, and the frames on the two sides of this differ
 *
 * `docs/ARCHITECTURE.md`:388 assigns *Form fields: create* to
 * `@cantoo/pdf-lib` — *"the one concern MuPDF has no API for"* — so this is the
 * only form-field command not routed to the structural writer of record.
 *
 * That matters here rather than being a routing note. MuPDF's `setRect` takes
 * the page's **displayed** space, and measured 2026-09-08, pdf-lib's
 * `addToPage` writes `/Rect` in **raw user space, verbatim** — identical on an
 * upright page, on `/Rotate 90` and on a page cropped to `[30 70 380 560]`. So
 * {@link annotationRectSchema}'s frame reaches this writer unchanged and the
 * conversion is the identity, which is a fact that had to be measured on the
 * two page shapes that could have falsified it rather than on the one where
 * every candidate answer agrees.
 *
 * ## No version, like `addAnnotation` and unlike the fill beside it
 *
 * It carries the whole of its intent: a page, a rectangle, a name and a kind.
 * There is no earlier answer it could be stale against, so `targets: 'none'`
 * and there is nothing for the bus to compare. The one piece of document state
 * it can collide with is an existing field of the same name, and that is a
 * refusal at apply rather than staleness — the document is the only thing that
 * knows, exactly as it is for every type rule on the fill.
 */
/**
 * How many fields one create may mint.
 *
 * The drawing tools send one. What sends many is flat-field detection, which
 * proposes a page's worth of candidates a person accepts — and a page of a real
 * form carries tens rather than thousands.
 */
export const MAX_CREATED_FIELDS = 256;

/** One field a create mints: where it goes, what it is called, and what it is. */
export const createdFieldPlacementSchema = z.object({
  /** Where it goes, in PDF user space. See {@link annotationRectSchema}. */
  rect: annotationRectSchema,
  /** What the field is called. A path, not a label — see {@link MAX_FIELD_NAME}. */
  name: fieldNameSchema,
  field: createdFieldSchema,
}).strict();

/**
 * One of several fields a create mints: {@link createdFieldPlacementSchema} with a kind that carries no options, and the
 * page it goes on when that is not the command's (ADR-0226 Decision 14: Detect's *All pages* is one decision).
 */
const simpleFieldPlacementSchema = createdFieldPlacementSchema
  .extend({ field: simpleCreatedFieldSchema, page: z.number().int().nonnegative().optional() })
  .strict();

export const createFormFieldSchema = z.object({
  kind: z.literal('createFormField'),
  /** Zero-based index of the page to put it on. */
  page: z.number().int().nonnegative(),
  /**
   * The fields to mint, all on the page above.
   *
   * **A LIST, and the drawing tools send one.** What made it plural is flat
   * field detection, which proposes a page's worth of candidates a person ticks
   * — and accepting twenty is ONE decision, so it is one log entry and one
   * undo. A loop in the surface would be twenty version bumps of which nineteen
   * are stale, which is `removeAnnotation`'s argument for a plural payload
   * arriving on the other walk.
   *
   * The page is shared for the same reason the rectangle is shared on
   * `placeImage`: *these fields, on this page* is what the request means. One of
   * several may name its own, which is Detect's *All pages* accepted as one
   * decision (ADR-0226 Decision 14, the owner's K7).
   *
   * **MANY SIMPLE FIELDS, OR ONE OF ANY KIND** (ADR-0138 Decision 3). Detection sends text fields and a tool sends
   * one, so no caller sends several choice fields — and that combination was the whole of the command's worst, 256
   * fields of 256 options each, 202 MB. Either shape is a list, so a reader iterates it the same way.
   */
  fields: z.union([
    z.array(simpleFieldPlacementSchema).min(1).max(MAX_CREATED_FIELDS),
    z.tuple([createdFieldPlacementSchema]),
  ]),
}).strict();

/**
 * One form field, named as every field is named: its page, its place in that page's widget walk, and its own name.
 *
 * **The name is a CHECK and not a key.** The walk position is what finds the widget (`fillFormField`'s handle), and the
 * name says which field it was meant to be, so a position that has moved under the renderer is refused rather than
 * edited. The version the walk was read at rides on the command (`targets: 'field'`).
 */
export const formFieldHandleSchema = z
  .object({
    page: z.number().int().nonnegative(),
    index: z.number().int().nonnegative(),
    name: fieldNameSchema,
  })
  .strict();

/** See {@link formFieldHandleSchema}. */
export type FormFieldHandle = z.infer<typeof formFieldHandleSchema>;

/** The faces a field may be set in: the standard three families, which every reader carries. */
export const FIELD_FONTS = ['helvetica', 'times', 'courier'] as const;

/** How many characters a field's tooltip or default value may hold. */
export const MAX_FIELD_TOOLTIP = 1024;
/** See {@link MAX_FIELD_TOOLTIP}. */
export const MAX_FIELD_DEFAULT = 4096;

/** The five separator styles `AFNumber_Format` numbers 0 to 4, so each is one a reader of the file understands. */
export const FIELD_SEPARATORS = ['comma-dot', 'none-dot', 'dot-comma', 'none-comma', 'apostrophe-dot'] as const;

const fieldSeparatorsSchema = z.enum(FIELD_SEPARATORS);

/**
 * How a field shows its value, as DATA the application writes and reads and never as a script it runs.
 *
 * Written as the standard `AFNumber_Format`, `AFPercent_Format`, `AFDate_FormatEx` and `AFTime_FormatEx` calls every
 * reader understands, read back by a parser that accepts exactly that grammar, and applied by this application's own
 * code (ADR-0193, invariant 24). A field whose format is anything else keeps it untouched and shows no format here.
 */
export const fieldFormatSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('number'),
      /** Digits after the decimal point. */
      decimals: z.number().int().min(0).max(12),
      /** How thousands and the decimal point are written. */
      separators: fieldSeparatorsSchema,
      /** How a negative number is written. */
      negative: z.enum(['minus', 'red', 'parens']),
      /** A currency sign, or none. */
      currency: z.string().max(8).optional(),
      /** The sign before the number (true) or after it. */
      currencyBefore: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('percent'),
      decimals: z.number().int().min(0).max(12),
      separators: fieldSeparatorsSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal('date'),
      pattern: fieldDatePatternSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal('time'),
      pattern: z.enum(['HH:MM', 'h:MM tt', 'HH:MM:ss', 'h:MM:ss tt']),
    })
    .strict(),
]);

/** How a field shows its value. See {@link fieldFormatSchema}. */
export type FieldFormat = z.infer<typeof fieldFormatSchema>;

/** The simple calculations a field may be given: a function of other named fields' numbers. */
export const FIELD_CALCULATIONS = ['sum', 'product', 'average', 'min', 'max'] as const;

/** How many fields one calculation may read. */
export const MAX_CALCULATION_FIELDS = 64;

/**
 * A field whose value is worked out from other fields', written as the standard `AFSimple_Calculate` and listed in the
 * form's calculation order (`/CO`). DATA, like {@link fieldFormatSchema}: this application evaluates the five it knows
 * and runs no script.
 */
export const fieldCalculationSchema = z
  .object({
    operation: z.enum(FIELD_CALCULATIONS),
    /** The fields it reads, by name, in the order written. */
    fields: z.array(fieldNameSchema).min(1).max(MAX_CALCULATION_FIELDS).readonly(),
  })
  .strict();

/** See {@link fieldCalculationSchema}. */
export type FieldCalculation = z.infer<typeof fieldCalculationSchema>;

/**
 * What a detected place may be (the owner's F1): a text field, a tick box (a small square), or a radio (a small circle).
 * Named once, here where the engine's channel can take it too, so it, the renderer's channel and the review dialog
 * cannot answer three different sets (B3a).
 */
export const FLAT_FIELD_KINDS = ['text', 'checkbox', 'radio'] as const;

/** How a text field's words sit across it: `/Q` 0, 1 and 2, in that order. */
export const FIELD_ALIGNMENTS = ['left', 'centre', 'right'] as const;

/** Whether a widget shows: on screen and on paper, on neither, or on screen only (a widely used PDF editor's three). */
export const FIELD_VISIBILITIES = ['visible', 'hidden', 'no-print'] as const;

/**
 * The longest `/MaxLen` a Properties edit writes: a text field's bound on what it takes, far past any form a person
 * fills, and the value `MAX_FIELD_TEXT` a fill may hold.
 */
export const MAX_FIELD_LENGTH = 65_536;

/**
 * What one field's properties may be set to. EVERY MEMBER IS OPTIONAL and a member present is set, so a change is the
 * members it names and nothing else: a command that restated the whole field would write back what it read, which is a
 * stale value wearing a change's clothes.
 *
 * `null` where the property can be taken away: a tooltip, a default value, a border or a fill, a format, a calculation.
 */
/** The most an `/XYZ` destination's zoom is read as: 64 is 6,400%, another widely used PDF editor's own ceiling. */
export const MAX_DESTINATION_ZOOM = 64;

/** How many fields one action may name. A reset or a submission of more names every field, or every field but some. */
export const MAX_ACTION_FIELDS = 64;

/** The fields an action names, by fully qualified name. */
/** The fields an action names: one or more fully qualified names. The engine host's export takes the same list. */
export const actionFieldsSchema = z.array(fieldNameSchema).min(1).max(MAX_ACTION_FIELDS).readonly();

/**
 * The encodings a submission is sent in, by `/SubmitForm`'s `/Flags` (ISO 32000-1, table 237): FDF with no format bit,
 * XFDF (bit 6), HTML form data (bit 3) and THE WHOLE DOCUMENT (bit 9, `SubmitPDF`), which is staged as Save would write
 * it and posted from a file a part at a time, never read into `main` (ADR-0263, amending ADR-0259's correction of
 * 2026-10-22).
 */
export const SUBMIT_FORMATS = ['fdf', 'xfdf', 'html', 'pdf'] as const;
/** One of {@link SUBMIT_FORMATS}. */
export type SubmitFormat = (typeof SUBMIT_FORMATS)[number];
/** The encodings that carry the form's fields, which a submission may choose among; the whole document carries them all. */
export type SubmitDataFormat = Exclude<SubmitFormat, 'pdf'>;

/** Whether a form may be sent to an address: `https:` posted through the guard, or `mailto:` handed to the mail app. */
export function isSubmitAddress(address: string): boolean {
  const scheme = schemeOf(address);
  return scheme === 'https:' || scheme === 'mailto:';
}

/** How long a file name an action writes may be: Windows' own limit for one name. */
export const MAX_ACTION_FILE = 255;

/**
 * A file an action names, as this build writes it: ONE NAME, with no folder and no `..`, so it can only mean a file
 * beside the document. A document's own path to somewhere else is read as kept (ADR-0259 Decision 5).
 */
const actionFileSchema = z
  .string()
  .min(1)
  .max(MAX_ACTION_FILE)
  .refine((name) => !/[/\\:]/u.test(name) && name !== '.' && name !== '..', {
    message: 'an action names one file beside the document, with no folder in its name',
  });

/**
 * One action a push button runs, as this build writes it (ADR-0259 Decision 2): each is the standard's own action, so
 * any reader runs it, and each runs here by the route that already owns what it does.
 */
export const fieldActionSchema = z.discriminatedUnion('kind', [
  z
    .object({
      /** `/ResetForm`: the fields named, or every field where `null`, back to their defaults by `resetFields`. */
      kind: z.literal('reset'),
      fields: actionFieldsSchema.nullable(),
    })
    .strict(),
  z
    .object({
      /** `/GoTo` a page of this document (ISO 32000-1, 12.3.2.2), shown as the reader shows every page it goes to. */
      kind: z.literal('goTo'),
      /** Zero-based, like every page that crosses. */
      page: z.number().int().min(0).max(MAX_PAGE_INDEX),
      /** `keep` is `/XYZ`, the zoom the reader has; `fit` is `/Fit`, the whole page; `fit-width` is `/FitH`. */
      view: z.enum(['keep', 'fit', 'fit-width']),
      /**
       * The place and zoom an `/XYZ` names, or the top a `/FitH` names, KEPT as the document wrote them so an edit that
       * changes nothing else does not drop them: `null` for a destination that names none, as this build writes.
       */
      at: z
        .object({
          left: z.number().min(-MAX_PAGE_COORDINATE).max(MAX_PAGE_COORDINATE).nullable(),
          top: z.number().min(-MAX_PAGE_COORDINATE).max(MAX_PAGE_COORDINATE).nullable(),
          /** As the standard writes it: 1 is 100%; `null` keeps the reader's. */
          zoom: z.number().gt(0).max(MAX_DESTINATION_ZOOM).nullable(),
        })
        .strict()
        .nullable(),
    })
    .strict(),
  z
    .object({
      /**
       * `/URI` (ISO 32000-1, 12.6.4.7): an address `main` opens in the person's browser or mail app after they agree,
       * read again from the document (ADR-0167's route). Only a scheme `isFollowable` takes; the editor writes `https:`.
       */
      kind: z.literal('link'),
      address: z
        .string()
        .min(1)
        .max(MAX_LINK_URI)
        .refine(isFollowable, { message: 'a button opens only an https:, http: or mailto: address' }),
    })
    .strict(),
  z
    .object({
      /**
       * `/Named /N /Print`, the named action every major reader runs as its own Print (another widely used PDF editor's menu item, which the
       * standard's table 212 leaves to the reader). It opens the application's Print, whose dialogs are the question.
       */
      kind: z.literal('print'),
    })
    .strict(),
  z
    .object({
      /**
       * `/ImportData` (ISO 32000-1, 12.7.5.4): form data from an FDF file. A press runs the application's own *Import form
       * data (FDF)*, so the person picks the file; `file` is the name the standard requires and other readers look for
       * beside the document, and Monstera never opens a path a document names.
       */
      kind: z.literal('importData'),
      file: actionFileSchema,
    })
    .strict(),
  z
    .object({
      /**
       * `/Hide` (ISO 32000-1, 12.6.4.10): the fields named, each widget's Hidden flag set where `hide`, else cleared.
       * The document's own action, so `/T` names fields by their fully qualified names; a press sends the step and the
       * kernel reads them again (`showHideFields`).
       */
      kind: z.literal('showHide'),
      fields: actionFieldsSchema,
      hide: z.boolean(),
    })
    .strict(),
  z
    .object({
      /**
       * `/SubmitForm` (ISO 32000-1, 12.7.5.2): the form's data, in `format`, sent to `address` (ADR-0259 Decision 6).
       * An `https:` address is posted to by `main` through ADR-0061's guard; a `mailto:` address opens the person's
       * mail app with the data in the message. A press asks first, naming the address, the format and the fields.
       */
      kind: z.literal('submit'),
      address: z
        .string()
        .min(1)
        .max(MAX_LINK_URI)
        .refine(isSubmitAddress, { message: 'a form is sent only to an https: or mailto: address' }),
      format: z.enum(SUBMIT_FORMATS),
      /**
       * The fields sent, or every field where `null`; never the exclude form, which this build keeps rather than writes.
       * ALWAYS `null` for the whole document: the standard ignores the field list when bit 9 is set, so a list beside it
       * would be a choice nothing honours (ADR-0263 Decision 1).
       */
      fields: actionFieldsSchema.nullable(),
    })
    .strict()
    .refine((action) => action.format !== 'pdf' || action.fields === null, {
      message: 'a submission of the whole document names no fields',
    }),
  z
    .object({
      /**
       * `/GoToR` (ISO 32000-1, 12.6.4.3) to the first page of a PDF beside this document, in a new window. A press asks
       * first, naming the file, and `main` opens it in Monstera through the one route a document is opened by; nothing
       * else is ever started (`Launch` is kept, ADR-0259 Rejected).
       */
      kind: z.literal('openFile'),
      file: actionFileSchema.refine((name) => /\.pdf$/iu.test(name), { message: 'a button opens only a PDF' }),
    })
    .strict(),
]);
/** See {@link fieldActionSchema}. */
export type FieldAction = z.infer<typeof fieldActionSchema>;

/** Every kind {@link fieldActionSchema} holds, once, for a schema that names one. */
export const FIELD_ACTION_KINDS = [
  'goTo',
  'link',
  'reset',
  'showHide',
  'print',
  'importData',
  'submit',
  'openFile',
] as const satisfies readonly FieldAction['kind'][];
/** The two lists hold the same kinds: a kind added to the union and not here is a compile error. */
type MissingActionKind = Exclude<FieldAction['kind'], (typeof FIELD_ACTION_KINDS)[number]>;
const _actionKindsComplete: [MissingActionKind] extends [never] ? true : never = true;

/** One action and when it runs. */
export const buttonActionSchema = z.object({ trigger: fieldActionTriggerSchema, action: fieldActionSchema }).strict();
/** See {@link buttonActionSchema}. */
export type ButtonAction = z.infer<typeof buttonActionSchema>;

/** A push button's actions, in the order each trigger runs its own. Empty is a button that does nothing. */
export const buttonActionsSchema = z.array(buttonActionSchema).max(MAX_BUTTON_ACTIONS).readonly();

/** How long an action's `/S` may be as a reading names it: the standard's longest is `SetOCGState`. */
export const MAX_ACTION_SUBTYPE = 32;

/**
 * An action a button holds that this build does not write (ADR-0259 Decision 5): a script, a `Launch`, a `GoTo` to a
 * named destination, or one of this build's own kinds holding more than an edit writes. It is kept as it is.
 */
export const keptActionSchema = z
  .object({
    kind: z.literal('kept'),
    /** The action's `/S` as the document names it, so a person can be told what it is; empty where it names none. */
    subtype: z.string().max(MAX_ACTION_SUBTYPE),
    /**
     * The kind a press carries it out as all the same, or `null` for never: a kind this build runs, read from the
     * document at the press, whose contents are past what an edit writes (a reset of every field but some). A script
     * never.
     */
    runsAs: z.enum(FIELD_ACTION_KINDS).nullable(),
  })
  .strict();

/**
 * What a press does with one step (ADR-0259 Decision 3): the kind it runs as, or `null` where it is the document's own
 * and never run. The one rule, which the kernel's listing and the renderer's press both take (B3a).
 */
export function stepRunsAs(action: FieldAction | z.infer<typeof keptActionSchema>): FieldAction['kind'] | null {
  return action.kind === 'kept' ? action.runsAs : action.kind;
}

/** One step of a button as the document holds it: its trigger, its place along that trigger's chain, and what it is. */
export const buttonStepSchema = z
  .object({
    trigger: fieldActionTriggerSchema,
    step: z.number().int().min(0).max(MAX_ACTION_CHAIN - 1),
    action: z.union([fieldActionSchema, keptActionSchema]),
  })
  .strict();
/** See {@link buttonStepSchema}. */
export type ButtonStep = z.infer<typeof buttonStepSchema>;

/** Every step of a button, trigger by trigger in {@link FIELD_ACTION_TRIGGERS}' order, at most {@link MAX_ACTION_CHAIN}. */
export const buttonStepsSchema = z.array(buttonStepSchema).max(MAX_ACTION_CHAIN).readonly();

export const formFieldPropertiesSchema = z
  .object({
    /** Renames the field. A dot makes a parent, so the same rule as a create's name applies. */
    name: fieldNameSchema,
    /** The text shown when the pointer rests on the field (`/TU`). */
    tooltip: z.string().max(MAX_FIELD_TOOLTIP).nullable(),
    /** Whether the field must be filled before the form is submitted (`/Ff` bit 2). */
    required: z.boolean(),
    /** Whether the field refuses to be filled (`/Ff` bit 1). */
    readOnly: z.boolean(),
    /** The value the field starts from, and returns to (`/DV`). */
    defaultValue: z.string().max(MAX_FIELD_DEFAULT).nullable(),
    /** The face the field's text is set in, one of the standard three. */
    font: z.enum(FIELD_FONTS),
    /**
     * A real family the field's text is drawn in by Monstera's own appearance (ADR-0229), `font` then the standard face a
     * reader that draws its own falls back to; `null` takes it away. Only a kind in {@link REAL_FONT_FIELD_KINDS}.
     */
    family: annotationFamilySchema.nullable(),
    /** The size of its text in points; `0` is the reader's automatic size. */
    fontSize: z.number().min(0).max(200),
    /** The border's colour, or none (`/MK /BC`). */
    borderColour: annotationColourSchema.nullable(),
    /** The background's colour, or none (`/MK /BG`). */
    fillColour: annotationColourSchema.nullable(),
    /** The border's width in points (`/BS /W`). */
    borderWidth: z.number().min(0).max(12),
    /** How the border is drawn (`/BS /S`), on a kind in {@link BORDER_STYLE_FIELD_KINDS} (ADR-0230). */
    borderStyle: z.enum(FIELD_BORDER_STYLES),
    /** The mark a tick box or a radio shows when on (`/MK /CA`, ADR-0230). */
    checkStyle: z.enum(FIELD_CHECK_STYLES),
    /** The number range a text field accepts, or `null` for none (`/AA /V`, ADR-0230 Decision 5). */
    validation: fieldRangeSchema.nullable(),
    /** The choices of a dropdown or a list, or the export values of a radio group's options in the order they sit. */
    options: z.array(fieldChoiceSchema).min(1).max(MAX_FIELD_OPTIONS).readonly(),
    /** Whether a text field takes line breaks. */
    multiline: z.boolean(),
    /** Where the field is, in PDF user space: how a field is moved, resized, aligned or made the size of another. */
    rect: annotationRectSchema,
    /** How it shows its value, or `null` for none. */
    format: fieldFormatSchema.nullable(),
    /** What it is worked out from, or `null` for nothing. */
    calculation: fieldCalculationSchema.nullable(),
    /** Where it sits in the form's calculation order (`/CO`), from 0; a position past the end is the end. */
    calculationPosition: z.number().int().min(0).max(4096),
    /** How a text field's words sit across it (`/Q`): the owner's E1 *alignment*. */
    alignment: z.enum(FIELD_ALIGNMENTS),
    /** The most characters a text field takes (`/MaxLen`), or `null` for no limit. */
    maxLength: z.number().int().min(1).max(MAX_FIELD_LENGTH).nullable(),
    /** One character per cell (`/Ff` bit 25); a reader draws the cells from the length, so it needs one. */
    comb: z.boolean(),
    /** The characters drawn as dots (`/Ff` bit 14, a password field). Named for what it does, never what it holds. */
    masked: z.boolean(),
    /** Whether the widget is shown, hidden, or shown and left off a print (`/F` bits 2 and 3). */
    visibility: z.enum(FIELD_VISIBILITIES),
    /** The words on a push button (`/MK /CA`). */
    buttonLabel: z.string().min(1).max(MAX_FIELD_OPTION),
    /**
     * What a push button does, on each trigger, in order (ADR-0259): its `/A` and `/AA /D`, `/E` and `/X`, written whole.
     * A button holding an action this build does not write (a script, a `Launch`) is refused, never written over, so an
     * edit here can never drop the document's own content.
     */
    buttonActions: buttonActionsSchema,
    /** The colour the field's text is drawn in, written into its default appearance (`/DA`). */
    textColour: annotationColourSchema,
    /** Whether a dropdown also takes words typed into it (`/Ff` bit 19, Edit). */
    editable: z.boolean(),
    /** Whether a list takes several choices at once (`/Ff` bit 22, MultiSelect). */
    multiSelect: z.boolean(),
    /** Whether a reader checks the spelling of what is typed (`/Ff` bit 23, DoNotSpellCheck, read the other way). */
    spellCheck: z.boolean(),
  })
  .partial()
  .strict();

/** See {@link formFieldPropertiesSchema}. */
export type FormFieldProperties = z.infer<typeof formFieldPropertiesSchema>;

/** How many characters a default value may hold when one command changes several fields. */
export const MAX_SHARED_FIELD_DEFAULT = 512;

/**
 * The properties a command that changes SEVERAL fields may carry: every member but the three that are lists, and a
 * default value under {@link MAX_SHARED_FIELD_DEFAULT}.
 *
 * A bound on the sum and not on each: a command crosses an engine host in one frame, and one list of 256 edits each
 * carrying a 256-choice list and a 4,096-character default is 260 MB at its worst (measured 2026-10-07 by
 * `hostRoutes.test.ts`). Choices, a calculation and a button's actions belong to ONE field, so they ride in the
 * single-edit shape.
 */
export const sharedFieldPropertiesSchema = formFieldPropertiesSchema
  .omit({ options: true, calculation: true, buttonActions: true })
  .extend({ defaultValue: z.string().max(MAX_SHARED_FIELD_DEFAULT).nullable().optional() })
  .strict();

/**
 * What a field's properties ARE, as the Properties pane reads them: {@link formFieldPropertiesSchema}'s members, all
 * present, in the shape an edit writes them back in, so a value read is one an edit can send.
 *
 * `null` is a third answer and not an absence: a tooltip the field has none of, a border it does not draw. The two
 * `custom` flags say a format or a calculation is there and is a script this application did not write, which is kept
 * untouched and shown as a script (invariant 24) rather than as *none*.
 */
export const formFieldReadSchema = z
  .object({
    page: z.number().int().nonnegative(),
    index: z.number().int().nonnegative(),
    kind: formFieldKindSchema,
    name: z.string().max(MAX_FIELD_NAME),
    tooltip: z.string().max(MAX_FIELD_TOOLTIP).nullable(),
    required: z.boolean(),
    readOnly: z.boolean(),
    defaultValue: z.string().max(MAX_FIELD_DEFAULT).nullable(),
    font: z.enum(FIELD_FONTS),
    /** The real family Monstera draws the field's text in, or `null` for `font` alone (ADR-0229). */
    family: annotationFamilySchema.nullable(),
    fontSize: z.number().min(0).max(200),
    borderColour: annotationColourSchema.nullable(),
    fillColour: annotationColourSchema.nullable(),
    borderWidth: z.number().min(0).max(12),
    borderStyle: z.enum(FIELD_BORDER_STYLES),
    checkStyle: z.enum(FIELD_CHECK_STYLES),
    /** The range this application reads, or `null`; a script it did not write is `customValidation` (ADR-0230). */
    validation: fieldRangeSchema.nullable(),
    customValidation: z.boolean(),
    // A document may hold an empty value, so a read is as lenient as the file; an edit is not (fieldChoiceSchema).
    options: z
      .array(
        z.union([
          z.string().max(MAX_FIELD_OPTION),
          z.object({ value: z.string().max(MAX_FIELD_OPTION), label: z.string().max(MAX_FIELD_OPTION) }).strict(),
        ]),
      )
      .max(MAX_FIELD_OPTIONS)
      .readonly(),
    multiline: z.boolean(),
    rect: annotationRectSchema.nullable(),
    format: fieldFormatSchema.nullable(),
    customFormat: z.boolean(),
    calculation: fieldCalculationSchema.nullable(),
    customCalculation: z.boolean(),
    /** Where it sits in the form's calculation order, or `null` for a field that is not calculated. */
    calculationPosition: z.number().int().nonnegative().nullable(),
    alignment: z.enum(FIELD_ALIGNMENTS),
    /** As the document holds it, which may be past what an edit writes; `null` for none. */
    maxLength: z.number().int().nonnegative().nullable(),
    comb: z.boolean(),
    masked: z.boolean(),
    visibility: z.enum(FIELD_VISIBILITIES),
    /** A push button's words, or `null` for a field that is not one or a button with none. */
    buttonLabel: z.string().max(MAX_FIELD_OPTION).nullable(),
    /**
     * Whether a push button holds an action this build does not write (a script, a `Launch`, ADR-0259 Decision 5), which
     * is kept as it is and never run, so its actions are not offered for editing; `null` for a field that is not a push
     * button. What it does is `document.buttonActions`' answer, one button at a time.
     */
    buttonActionsKept: z.boolean().nullable(),
    /** The text's colour from the default appearance, or `null` where it names none (a reader draws black). */
    textColour: annotationColourSchema.nullable(),
    editable: z.boolean(),
    multiSelect: z.boolean(),
    spellCheck: z.boolean(),
  })
  .strict();

/** See {@link formFieldReadSchema}. */
export type FormFieldRead = z.infer<typeof formFieldReadSchema>;

/**
 * How many fields one properties read may name. The pane shows the FIRST selected field's values (a control averaged over
 * several would be a value nothing in the document holds), so a read needs few; and 16 handles at a field name's worst
 * encoding fit one frame of the host's pipe, where 256 would not (measured 2026-10-07 by `hostRoutes.test.ts`: 803,296
 * bytes against 262,144).
 */
export const MAX_READ_FIELDS = 16;

/** How many fields one edit may change: a form's worth, since selecting all of them is one decision. */
export const MAX_EDITED_FIELDS = 256;

/**
 * Changes the properties of fields that already exist (ADR-0193).
 *
 * ## A LIST OF EDITS, each its own field and its own members
 *
 * One change to ten selected fields is ONE command and one undo step, and aligning or resizing several is the same
 * command with a different `rect` for each, which is why the members sit beside the handle and not above the list.
 * `fillFormField` is singular because nobody fills two fields with one gesture; this is plural for the opposite reason.
 *
 * **Written by `@cantoo/pdf-lib`**, `createFormField`'s writer and for its reason: the field's dictionary is the concern
 * and MuPDF has no setters for most of what is named here. The fill stays MuPDF's.
 */
export const editFormFieldsSchema = z
  .object({
    kind: z.literal('editFormFields'),
    /**
     * MANY FIELDS WITH THE SHARED MEMBERS, or ONE FIELD WITH ANY: `createFormField`'s two shapes and for its reason. The
     * product of the two bounds was the command's whole worst case, and the only gesture that needs a list of choices or
     * a calculation names a single field. Either shape is a list, so a reader iterates it the same way.
     */
    edits: z.union([
      z
        .array(z.object({ field: formFieldHandleSchema, set: sharedFieldPropertiesSchema }).strict())
        .min(1)
        .max(MAX_EDITED_FIELDS)
        .readonly(),
      z.tuple([z.object({ field: formFieldHandleSchema, set: formFieldPropertiesSchema }).strict()]),
    ]),
    /** The version the handles were read at. Refused if the document has moved. */
    version: docVersionSchema,
  })
  .strict();

/**
 * Copies one field: onto other pages at the same place (ADR-0193, the owner's *duplicate a field across pages*), or to
 * ONE place on one page, its own included, which is how a paste and a duplicate are written (ADR-0226 Decision 8).
 *
 * Each copy is a new field with a name of its own (`name_p2`, made unique), because a second widget with the SAME name
 * is not a copy but another place for the one field, which shows one value everywhere.
 *
 * `to` is a discriminated pair rather than a page set with an optional place beside it, so *a place on several pages*
 * and *neither* are not shapes a command can have.
 */
export const duplicateFormFieldSchema = z
  .object({
    kind: z.literal('duplicateFormField'),
    field: formFieldHandleSchema,
    to: z.discriminatedUnion('kind', [
      /** The pages to copy it onto, zero-based, none of them its own: a page set, so a run of pages is one entry. */
      z.object({ kind: z.literal('pages'), pages: pageSetSchema }).strict(),
      /** One place on one page, in PDF user space; the field's own page is allowed. */
      z.object({ kind: z.literal('place'), page: z.number().int().nonnegative(), rect: annotationRectSchema }).strict(),
    ]),
    version: docVersionSchema,
  })
  .strict();

/** The order a reader moves through a page's fields (`/Tabs`): by row, by column or by the document's structure. */
export const TAB_ORDERS = ['row', 'column', 'structure'] as const;

/**
 * How many fields a given tab order may name: {@link MAX_DELETED_FIELDS}' bound, for its reason. Each is clicked by hand,
 * and at its worst (a 512-character name each) the payload has to fit the pdf-lib host's file ceiling, which 4,096 did
 * not (12,981,501 bytes against 8,388,608, `hostRoutes.test.ts`, 2026-10-11).
 */
export const MAX_TAB_ORDER_FIELDS = MAX_DELETED_FIELDS;

/**
 * Sets the order the Tab key moves through each named page's fields (ADR-0193, ADR-0226 Decision 15).
 *
 * The order is the page's widgets put in that order in its `/Annots`, which this application's Tab and every reader
 * that ignores `/Tabs` follow, and `/Tabs` beside it for the readers that read it. **A given order** is the fields a
 * person clicked, one after another, named by their handles: those fields first in that order, and the page's others
 * after them in the order they had. Its handles name the pages it orders, so `pages` says nothing more for it.
 */
export const setTabOrderSchema = z
  .object({
    kind: z.literal('setTabOrder'),
    pages: z.union([z.literal('all'), pageSetSchema]),
    order: z.union([
      z.enum(TAB_ORDERS),
      z.object({ given: z.array(formFieldHandleSchema).min(1).max(MAX_TAB_ORDER_FIELDS) }).strict(),
    ]),
    /** The version the fields were read at: a row order sorts the walk it was read against, and a given one names it. */
    version: docVersionSchema,
  })
  .strict();

/**
 * How many text objects one edit may name — a PAGE's runs, written once for both text edits
 * ([ADR-0142](../../../docs/DECISIONS/0142-a-text-edit-carries-one-list-of-objects-and-one-text.md)).
 *
 * Above the PDFium host's bound on a page's runs (39,100, `ENGINE_TEXT_OBJECTS_MAX`), so a surface that offers a
 * person everything a page read answered can send all of it as one command — `MAX_CREATED_FIELDS`' relationship to
 * `MAX_FLAT_FIELD_CANDIDATES`. It was 512 per line, which a dense page's read could pass.
 *
 * Document-wide replace-all is not this command with a longer list: a payload carrying every occurrence in a document
 * scales with the document, which the *mutations are commands* rule refuses whatever number sits here.
 */
export const MAX_EDIT_RUNS = 65_536;

/**
 * How many characters one edit's text may carry — every run's, or every block's, words together (ADR-0142).
 *
 * A page's text with room: the densest page measured, a 12 × 70 table at 6pt, is a few thousand characters. A block
 * or a run is bounded only by this, so a translated paragraph past the 4,096 a single text once had is written rather
 * than refused (JOURNAL, *No document-size refusals*, table A row 10). With {@link MAX_EDIT_RUNS} and an added box's
 * {@link MAX_INSERT_TEXT} it keeps both edits under the 8 MiB file a writer command crosses in, at their worst
 * (`hostRoutes.test.ts`); the two share it (ADR-0273 Decision 5).
 */
export const MAX_EDIT_TEXT = 524_288;

/** The highest object index an edit may name, in the page-object walk's numbering: a page of 16 million objects. */
export const MAX_OBJECT_INDEX = 16_777_215;

const objectIndexSchema = z.number().int().min(0).max(MAX_OBJECT_INDEX);

/** Where an entry begins in a list or a text: the first at 0, each at or after the one before. */
function startsAscendFrom0(starts: readonly number[]): boolean {
  return starts[0] === 0 && starts.every((start, at) => at === 0 || start >= (starts[at - 1] ?? 0));
}

/** One object and what it should say: what an edit names before it is put in its wire form. */
export interface TextReplacement {
  readonly index: number;
  readonly text: string;
}

/**
 * Replacements in `replaceTextObject`'s wire form — the ONE place they are flattened (B3a), and {@link replacementsOf}
 * is its inverse.
 */
export function replacementFieldsOf(replacements: readonly TextReplacement[]): {
  readonly objects: number[];
  readonly text: string;
  readonly starts: number[];
} {
  const starts: number[] = [];
  let text = '';
  for (const replacement of replacements) {
    starts.push(text.length);
    text += replacement.text;
  }
  return { objects: replacements.map((replacement) => replacement.index), text, starts };
}

/** A `replaceTextObject`'s replacements again, for the writer — {@link replacementFieldsOf}'s inverse. */
export function replacementsOf(command: {
  readonly objects: readonly number[];
  readonly text: string;
  readonly starts: readonly number[];
}): TextReplacement[] {
  return command.objects.map((index, at) => ({
    index,
    text: command.text.slice(command.starts[at] ?? 0, command.starts[at + 1] ?? command.text.length),
  }));
}

/**
 * Replaces the text of one or more text objects on one page — **in-place text
 * editing**, the first command routed to PDFium.
 *
 * ## Named by its place in the page's OBJECT order, and by a version
 *
 * `fillFormField`'s shape on a third walk
 * ([ADR-0041](../../../docs/DECISIONS/0041-an-annotation-is-named-by-its-place-in-a-walk-and-a-version.md)
 * Decision 3), and the walk is a different one again: PDFium's page objects are
 * neither the annotation walk nor the widget walk, and an index means something
 * different under each. The index comes from **PDFium's own read of this page**
 * and never from a join against MuPDF's structured text — those two number the
 * same page differently, and a correspondence held in a literal at a call site
 * is `SHOWN_PAGE`'s defect with the two frames one engine apart.
 *
 * ## The text, not a range
 *
 * A text object is replaced whole. PDFium's `FPDFText_SetText` sets an object's
 * string, and there is no API for a substring of one — so a payload naming a
 * character range would be an intent this writer of record cannot keep, and the
 * kernel would have to reconstruct the whole string anyway to honour it.
 *
 * ## A LIST, because a content stream is regenerated once per command
 *
 * [ADR-0047](../../../docs/DECISIONS/0047-an-in-place-text-edit-is-a-byte-image-command.md)
 * Decision 2, measured at **13.7× over forty replacements**: the cost of an
 * edit is `FPDFPage_GenerateContent`, and it is paid per command. A visual line
 * is several text objects — PDFium answers one rect per run, measured, which is
 * why the editor groups them at all — so a line edit written as one command per
 * run would pay that cost once per run, and would arrive in the undo log as
 * several steps for one thing the person did.
 *
 * So the plural is not generality kept in reserve. It is what makes *one edit,
 * one undo, one regeneration* expressible, and `replaceTextObjects` in the
 * adapter has taken a list since the day it was written for exactly this.
 *
 * ## Distinct indices, refused HERE rather than resolved downstream
 *
 * Two entries naming one object are two opinions about what it should say, and
 * every rule for picking between them (last wins, first wins, concatenate) is a
 * rule someone has to look up. B5: the boundary refuses it, so no layer below
 * needs one — and the capture, which records one prior per index, cannot be
 * handed a list whose priors would collide.
 *
 * `deletePages` accepts duplicates for the opposite reason and it is worth
 * seeing why the two differ: a page named twice is a set operation with an
 * obvious answer, and de-duplicating it would be work pushed onto a UI that
 * gathered a selection. There is no obvious answer here.
 */
export const replaceTextObjectSchema = z
  .object({
    kind: z.literal('replaceTextObject'),
    /**
     * Zero-based index of the page the objects sit on. Shared, `createFormField`'s reason: *these objects, on this
     * page* is what the request means, and a per-entry page would make the regeneration cost per page again.
     */
    page: z.number().int().nonnegative(),
    /**
     * The objects, in the page-object walk's numbering — ONE list, and ONE text with where each object's words begin
     * in it (ADR-0142), so the bound is in the shape: built by {@link replacementFieldsOf}, read by
     * {@link replacementsOf}. An object's words may be empty, which clears its text.
     */
    objects: z.array(objectIndexSchema).min(1).max(MAX_EDIT_RUNS),
    text: z.string().max(MAX_EDIT_TEXT),
    starts: z.array(z.number().int().min(0).max(MAX_EDIT_TEXT)).min(1).max(MAX_EDIT_RUNS),
    /** The version that answer carried. Refused if the document has moved. */
    version: docVersionSchema,
  })
  .strict()
  .refine((command) => new Set(command.objects).size === command.objects.length, {
    message: 'names one text object more than once',
    path: ['objects'],
  })
  .refine(
    (command) =>
      command.starts.length === command.objects.length &&
      startsAscendFrom0(command.starts) &&
      (command.starts.at(-1) ?? 0) <= command.text.length,
    { message: 'each object’s words begin at or after the one before, from 0, inside the text', path: ['starts'] },
  );

/**
 * The largest and smallest a scale factor may be.
 *
 * A range rather than *any positive number*, and both ends earn their place.
 * Zero and below are excluded because a factor of zero collapses an object to
 * nothing — a delete wearing a placement's clothes — while a negative one
 * mirrors it, which is a different operation nobody
 * asked for and which no surface could express by dragging. The upper bound is
 * `MAX_PAGE_COORDINATE`-shaped reasoning rather than a guess: a scale past this
 * puts every object off any conforming page, so it is a payload that can only
 * be a mistake or an attack.
 */
export const MIN_OBJECT_SCALE = 0.001;
export const MAX_OBJECT_SCALE = 1000;

/**
 * Normalize-then-edit: promote a page's Form XObject content into the page.
 *
 * ## The payload is a PAGE, and there is nothing else it could be
 *
 * `BUILD-PROMPT.md`:278 asks for the promotion *"on first edit of such a page"*.
 * What is promoted is every form on that page, because a form is not something
 * a person selected — they selected some words, and the form is the container
 * those words turned out to be in. A payload naming forms would be asking a
 * renderer to name a structure it has no channel for and no reason to know
 * about.
 *
 * ## It is TERMINAL
 *
 * `flattenFormFields`' prior is unserialisable; `replaceAllText`'s is
 * document-scaled. This one's prior would be **a Form XObject and its
 * placement**, and PDFium's public API can take a form apart and cannot build
 * one — so the inverse is unrepresentable: every piece is recoverable and the
 * container is not. Undo takes a checkpoint.
 *
 * ## And it RENUMBERS, which is why it is its own command
 *
 * The obvious design is to promote silently inside the first edit of such a
 * page. It cannot be: promotion inserts objects and removes the form, so every
 * index on that page moves — and `replaceTextObject`'s prior is a list of
 * indices. An edit that quietly renumbered its own page would record a prior
 * naming objects that no longer exist, which is an undo that puts text in the
 * wrong place rather than one that fails.
 *
 * So a person is told, and asks for it. That is also the honest shape: the
 * promotion changes how the page is built, and a reader who saves afterwards
 * has a different document from the one they opened, whether or not they went
 * on to edit anything.
 *
 * ## It carries NO version, and that is the axis rather than an omission
 *
 * A version is compared for commands that point **into a walk** — an
 * annotation, a field, an object index — because a stale index names a
 * different thing. This names a page and every form on it, so there is no index
 * to go stale: the promotion is the same operation whatever else moved. Its
 * `targets` is `'none'`, and `commandDeclarations.test.ts` ties the two halves
 * together so a version here would have to be a decision rather than a habit.
 */
export const promoteFormObjectsSchema = z.object({
  kind: z.literal('promoteFormObjects'),
  page: z.number().int().nonnegative(),
}).strict();


/**
 * Replaces every occurrence of a string across the whole document.
 *
 * ## THE PAYLOAD IS THE INTENT, and a list of occurrences is not available to it
 *
 * *Mutations are commands*: any design whose payload scales with the document is
 * wrong. A replace-all carrying every occurrence it should change is exactly
 * that — a thousand-page document with a common word in it would put a
 * thousand-entry list on a wire that exists so `deletePages([3, 5])` can be
 * eleven bytes. So this carries the two strings and the engine finds the
 * occurrences in its own text.
 *
 * ## And that is why it is NOT `replaceTextObject` with a longer list
 *
 * `MAX_TEXT_REPLACEMENTS` bounds a page's worth, which is the right bound for a
 * command a person aims at one page. Raising it would not make the other shape
 * legal; the scaling is the objection and no number fixes it.
 *
 * ## The occurrences are found in PDFIUM's text, never in a search's answer
 *
 * `document.searchPage` matches against MuPDF's structured text — the READING
 * engine — and `proof:lineagreement` scored **52.9%** agreement between the two
 * engines' readings of one page. Feeding a search's matches to this command
 * would be a cross-engine join naming the wrong run about half the time, which
 * is the shape `CommandTargets`' note refuses. So the kernel re-finds them in
 * the editing engine's own runs, through the **same matching rule**
 * (`@monstera/shared`'s `textMatch.ts`) rather than a second one (B3a).
 *
 * ## NO `normalise`, and the omission is load-bearing
 *
 * `compileQuery` matches against NORMALISED text and answers offsets into it.
 * A replacement has to splice into the string PDFium holds, and normalisation
 * changes length — NFKC turns one ligature into two letters — so an offset from
 * a normalised match does not index the text being edited. The alternatives are
 * both worse than refusing the option: splice at the wrong place, or write the
 * whole object back in normalised form, which silently rewrites characters
 * nobody asked to change.
 *
 * The consequence is stated rather than hidden: a search normalising its query
 * may report matches this command will not replace. Closing that needs an
 * offset mapping from normalised text back to original, which is its own index
 * space and its own decision.
 *
 * ## It names nothing, so it carries no version
 *
 * `flattenFormFields`' shape: there is no answer this could be stale against,
 * which is why `targets` is `'none'` and no `version` rides along. A replace-all
 * is *change these words wherever they are*, and the document having moved since
 * the box was typed into does not make that a different request.
 */
export const replaceAllTextSchema = z.object({
  kind: z.literal('replaceAllText'),
  /** What to look for. Refused when empty, `document.searchPage`'s reason. */
  find: z.string().min(1).max(MAX_FIND_TEXT),
  /**
   * What to put in its place. Empty is legal — deleting every occurrence of a
   * word is a thing people do.
   *
   * Bounded by a person's typing rather than by what an object may hold: the
   * object's resulting string is not a payload, so `MAX_REPLACED_TEXT` is not
   * the right bound for it and nothing here pretends to cap it.
   */
  replace: z.string().max(MAX_FIND_TEXT),
  /**
   * How the string is compared — three of the four the find bar offers.
   *
   * Optional with defaults on the far side, `document.searchPage`'s reason
   * exactly: the matching rule lives in one module and restating its defaults
   * here would be a second opinion about what an omitted flag means.
   */
  caseSensitive: z.boolean().optional(),
  wholeWord: z.boolean().optional(),
  regex: z.boolean().optional(),
}).strict();

/**
 * Replaces ONE occurrence of a word, named by where it is on the page (ADR-0156 Decision 4).
 *
 * ## The point is the occurrence's name, because a list position cannot cross
 *
 * The word was found in MuPDF's reading of the page, and page text is written through PDFium's text objects; the two
 * engines' readings of one page agreed on 52.9% of lines (`proof:lineagreement`), so *the third match on page 4* names
 * a different word about half the time. The page's geometry is what both engines share. `at` is the word's centre in
 * PDF user space, and the kernel replaces `find` — whole word, exactly as written — in the one text object whose
 * bounds hold `at`, and only when that object holds it exactly once. Anything else is refused as `text-not-in-place`
 * and nothing changes.
 *
 * ## It names nothing it could be stale against, so it carries no version
 *
 * `replaceAllText`'s reason: it is content-addressed. A document that has moved either still holds the word at that
 * point, and the edit is the one asked for, or it does not, and the refusal says so.
 */
export const replaceTextAtSchema = z
  .object({
    kind: z.literal('replaceTextAt'),
    page: z.number().int().nonnegative(),
    /** The word as it is on the page. Refused when empty: there is nothing to find. */
    find: z.string().min(1).max(MAX_FIND_TEXT),
    /** What it becomes; `replaceAllText`'s bound, a person's typing. */
    replace: z.string().max(MAX_FIND_TEXT),
    /** The occurrence's centre, in PDF user space. */
    at: annotationPointSchema,
  })
  .strict();

/** How a block edit takes words that no longer fit its box (ADR-0097 4b). */
export const TEXT_FIT_MODES = ['reflow', 'shrink'] as const;

/**
 * The most marks and paragraph settings one edit may carry (invariant L11): a person formats spans by hand, so a
 * thousand is two orders over any real edit, and a translation sends none.
 *
 * 1024 until ADR-0228 gave a mark three more properties: the worst edit then read 8,420,695 bytes against the 8 MiB file
 * a PDFium command crosses in (`commands.test.ts`, 2026-10-11), and 960 is where it fits again. Still two orders over a
 * real edit.
 */
export const MAX_BLOCK_MARKS = 960;

/** A colour of a mark, in 0 to 255 per channel. */
const markColourSchema = z
  .object({ r: z.number().int().min(0).max(255), g: z.number().int().min(0).max(255), b: z.number().int().min(0).max(255) })
  .strict();

/** What a mark makes its words: the properties it names, and only those ([ADR-0180](../../../docs/DECISIONS/0180-formatting-is-marks-over-a-blocks-words-and-a-block-is-moved-resized-and-added-by-its-own-commands.md) Decision 1). */
export const blockMarkSetSchema = z
  .object({
    bold: z.boolean(),
    italic: z.boolean(),
    underline: z.boolean(),
    /** A line through the words (ADR-0228 Decision 1). */
    strike: z.boolean(),
    /** A colour drawn behind the words, or `null` for none (ADR-0228 Decision 1). */
    highlight: markColourSchema.nullable(),
    /** Space added after each character, as a fraction of the words' size: {@link MAX_CHARACTER_SPACING} either way. */
    spacing: characterSpacingSchema,
    /** Absolute, in points. */
    size: z.number().min(1).max(400),
    colour: markColourSchema,
    /** A family the resolver knows, by name: the one bound a family name has. */
    family: z.string().min(1).max(MAX_FONT_FAMILY_NAME),
    rise: z.enum(['superscript', 'subscript']),
  })
  .partial()
  .strict();

/** See {@link blockMarkSetSchema}. */
export type BlockMarkSet = z.infer<typeof blockMarkSetSchema>;

/**
 * One mark: the words from `from` to `to` (UTF-16 offsets into that block's text) ARE `set` after the edit. `block` is
 * the block's place in the edit. A mark names what the words are, not what changed (ADR-0180 Decision 1).
 */
export const blockMarkSchema = z
  .object({
    block: z.number().int().min(0).max(MAX_EDIT_RUNS),
    from: z.number().int().min(0).max(MAX_EDIT_TEXT),
    to: z.number().int().min(1).max(MAX_EDIT_TEXT),
    // AT LEAST ONE PROPERTY (VVVVVVV-26): a mark that names nothing says nothing about its words, and the renderer never
    // sends one (`editOf` keeps a mark only over letters whose style differs from the page's). An insert's `base` may be empty, and
    // that is the base's schema, not this one.
    set: blockMarkSetSchema.refine((set) => Object.keys(set).length > 0, 'a mark names at least one property of its words'),
  })
  .strict();

export type BlockMark = z.infer<typeof blockMarkSchema>;

/** The alignments a paragraph may be set in: justify widens a wrapped line's spaces to the measure (ADR-0228 Decision 1). */
export const PARAGRAPH_ALIGNMENTS = ['left', 'center', 'right', 'justify'] as const;

/**
 * How one paragraph is set, where the person said: absent means as the read found it (ADR-0180 Decision 2). `block` and
 * `paragraph` name it, the paragraph by its place among the block text's line breaks.
 */
export const paragraphPropsSchema = z
  .object({
    block: z.number().int().min(0).max(MAX_EDIT_RUNS),
    paragraph: z.number().int().min(0).max(MAX_EDIT_TEXT),
    align: z.enum(PARAGRAPH_ALIGNMENTS).optional(),
    firstIndent: z.number().min(-1000).max(1000).optional(),
    leftIndent: z.number().min(0).max(1000).optional(),
    /** A multiple of the block's pitch. */
    lineSpacing: z.number().min(0.5).max(5).optional(),
    spaceBefore: z.number().min(0).max(500).optional(),
    /** Points below the paragraph's last line, before the next paragraph (ADR-0228 Decision 1). */
    spaceAfter: z.number().min(0).max(500).optional(),
  })
  .strict();

export type ParagraphProps = z.infer<typeof paragraphPropsSchema>;

/** The kinds of drawn object `editDrawnObject` names, as `document.pageObjects` lists them (ADR-0264 Decision 2). */
export const DRAWN_OBJECT_KINDS = ['path', 'image', 'form', 'shading'] as const;

/**
 * The object an arrange goes past (ADR-0264 Decision 3): a text object by its place in PDFium's walk of the page's text,
 * which is the numbering `textOperators.ts` states once, or a drawn object by its kind and ordinal. The renderer names
 * it, since it holds every object's box and the writer does not; the writer finds where it is drawn.
 */
export const arrangeNeighbourSchema = z.union([
  z.object({ kind: z.literal('text'), object: objectIndexSchema }).strict(),
  z.object({ kind: z.enum(DRAWN_OBJECT_KINDS), ordinal: objectIndexSchema }).strict(),
]);
export type ArrangeNeighbour = z.infer<typeof arrangeNeighbourSchema>;

/** One object as `document.pageObjects` lists it, as far as an arrange asks: its place in the walk, its kind, its box. */
export interface ListedObject {
  readonly index: number;
  readonly kind: 'unknown' | 'text' | 'path' | 'image' | 'shading' | 'form';
  /** What shows of it: its box cut to its clip, where a clip narrows it. */
  readonly box: { readonly left: number; readonly bottom: number; readonly right: number; readonly top: number };
}

/**
 * THE ONE RULE for which object an arrange goes past (ADR-0264 Decision 3): the nearest object after the arranged one in
 * PDFium's walk (forward) or before it (backward) whose box overlaps its box, so every press changes what is drawn over
 * what. The renderer sends by it and the kernel check (`editObject.proof.mjs`) tries by it, so the two cannot disagree.
 *
 * `self` is a drawn object (its one index) or a text block (the indices its runs begin with, and its box): a text object
 * whose centre lies in a block's box is part of that block and never its neighbour. An object of a kind no command can
 * name (`unknown`) is passed over. `undefined` where nothing overlaps on that side: the step is not offered.
 */
export function arrangeNeighbourOf(
  objects: readonly ListedObject[],
  self: { readonly text: boolean; readonly indices: readonly number[]; readonly box: ListedObject['box'] },
  to: 'forward' | 'backward',
): ArrangeNeighbour | undefined {
  const own = new Set(self.indices);
  const first = Math.min(...self.indices);
  const last = Math.max(...self.indices);
  const overlaps = (box: ListedObject['box']): boolean =>
    Math.min(box.right, self.box.right) > Math.max(box.left, self.box.left) && Math.min(box.top, self.box.top) > Math.max(box.bottom, self.box.bottom);
  const inside = (box: ListedObject['box']): boolean => {
    const x = (box.left + box.right) / 2;
    const y = (box.bottom + box.top) / 2;
    return x >= self.box.left && x <= self.box.right && y >= self.box.bottom && y <= self.box.top;
  };
  const ordered = to === 'forward' ? objects.filter((object) => object.index > last) : objects.filter((object) => object.index < first).reverse();
  const found = ordered.find(
    (object) => !own.has(object.index) && object.kind !== 'unknown' && !(self.text && object.kind === 'text' && inside(object.box)) && overlaps(object.box),
  );
  if (found === undefined) return undefined;
  // ITS PLACE AMONG ITS KIND in the walk, which is how the writer finds it: a text object by PDFium's own number for it.
  const before = objects.filter((object) => object.index < found.index && object.kind === found.kind).length;
  return found.kind === 'text' ? { kind: 'text', object: before } : { kind: found.kind as (typeof DRAWN_OBJECT_KINDS)[number], ordinal: before };
}

/** The most blocks one edit may place (invariant L11): a person drags one, so this is an order over a real edit; bounded where the whole edit's worst encoding still fits the
 * 8 MiB file a PDFium command crosses in (`commands.test.ts`). */
export const MAX_BLOCK_PLACES = 64;

/**
 * How a block is placed after its words are laid out
 * ([ADR-0180](../../../docs/DECISIONS/0180-formatting-is-marks-over-a-blocks-words-and-a-block-is-moved-resized-and-added-by-its-own-commands.md),
 * corrected 2026-10-06): moved, scaled about its top left, rotated about its centre, and laid out at a new measure.
 * Every field is optional and at least one is named; each is an INTENT in points and degrees: a matrix on this wire
 * would make every caller compose the anchor.
 *
 * ONE SHAPE. A second, a placement about a named box, served Edit object alone and left with it on 2026-10-21 (R20;
 * ADR-0240's correction of that date).
 */
export const blockPlaceSchema = z
  .object({
    block: z.number().int().min(0).max(MAX_EDIT_RUNS),
    /** Points added to every object of the block, in PDF user space. */
    move: z
      .object({
        x: z.number().min(-MAX_PAGE_COORDINATE).max(MAX_PAGE_COORDINATE),
        y: z.number().min(-MAX_PAGE_COORDINATE).max(MAX_PAGE_COORDINATE),
      })
      .strict()
      .optional(),
    /** A factor about the block's top left; one is a pure move. */
    scale: z.number().min(MIN_OBJECT_SCALE).max(MAX_OBJECT_SCALE).optional(),
    /** Degrees about the block's centre, counter-clockwise as PDF measures them. */
    rotate: z.number().min(-360).max(360).optional(),
    /** The measure the block is laid out at, in points: how a text box is resized. */
    width: z.number().min(1).max(MAX_PAGE_COORDINATE).optional(),
  })
  .strict();

export type BlockPlace = z.infer<typeof blockPlaceSchema>;

/**
 * {@link blockPlaceSchema} as the OPERATOR writer takes it, with one step in the page's drawing order
 * ([ADR-0264](../../../docs/DECISIONS/0264-edit-object-returns-and-an-edit-changes-only-the-bytes-of-the-object-it-names.md)
 * Decision 5): the block drawn just after `past` (forward) or just before it (backward), its lines carried as they were.
 *
 * A member of this schema and not of the shared one, because PDFium's block writer regenerates the page in its own order
 * and has no place to put a block: `editTextBlock` cannot carry the key, so its strict place refuses it at the boundary
 * and its worst encoding — which must fit the file a PDFium command crosses in — does not pay for it.
 */
export const operatorPlaceSchema = blockPlaceSchema
  .extend({
    arrange: z
      .object({ to: z.enum(['forward', 'backward']), past: arrangeNeighbourSchema })
      .strict()
      .optional(),
    /**
     * For a block of ONE line, the page x its words may grow to before they wrap (`oneLineReach`, the rule the editor
     * lays the line out by), so the line breaks written are the ones the person saw. Absent, a block wraps at its own
     * right edge. Not a measure: nothing is moved, and a block of several lines ignores it.
     */
    reach: z.number().min(-MAX_PAGE_COORDINATE).max(MAX_PAGE_COORDINATE).optional(),
  })
  .strict();

export type OperatorPlace = z.infer<typeof operatorPlaceSchema>;

/**
 * The most boxes one edit may add, and the most characters in each (invariant L11). An added box takes what is typed or
 * pasted into it to what one command can cross beside {@link MAX_EDIT_TEXT} (ADR-0273 Decision 5): at 4,096 a paste past
 * it failed the wire's schema and reached the person as *Something went wrong*.
 */
export const MAX_PAGE_INSERTS = 2;
export const MAX_INSERT_TEXT = 131_072;

/**
 * A box of new text, on a page that has no run to take its style from (ADR-0180 Decision 6, corrected 2026-10-06): its
 * left edge and first baseline in PDF user space, the measure it wraps at, the size it is set in, and the style the
 * family, weight, slant and colour of `base` name. Its words, marks and paragraphs are an edit's, and it is laid out by
 * the same writer as one.
 */
export const pageInsertSchema = z
  .object({
    left: z.number().min(-MAX_PAGE_COORDINATE).max(MAX_PAGE_COORDINATE),
    baseline: z.number().min(-MAX_PAGE_COORDINATE).max(MAX_PAGE_COORDINATE),
    measure: z.number().min(1).max(MAX_PAGE_COORDINATE),
    size: z.number().min(1).max(400),
    base: blockMarkSetSchema.optional(),
    text: z.string().min(1).max(MAX_INSERT_TEXT),
    marks: z.array(blockMarkSchema.omit({ block: true })).max(32).optional(),
    paragraphs: z.array(paragraphPropsSchema.omit({ block: true })).max(32).optional(),
  })
  .strict();

export type PageInsert = z.infer<typeof pageInsertSchema>;

/** A block's marks and paragraph settings, as an edit names them before the wire form (ADR-0180). */
export interface BlockFormatting {
  /** Offsets into this block's `text`, ascending and not overlapping. */
  readonly marks?: readonly Omit<BlockMark, 'block'>[];
  /** By paragraph, ascending. */
  readonly paragraphs?: readonly Omit<ParagraphProps, 'block'>[];
  /**
   * How the block is placed once its words are laid out (ADR-0180, corrected 2026-10-06). The operator writer's own
   * `arrange` included: a block edit for PDFium that names one is refused by `editTextBlock`'s schema.
   */
  readonly place?: Omit<OperatorPlace, 'block'>;
}

/**
 * One block as an edit names it before it is put in its wire form: its lines' runs, whether each line ENDED in a soft
 * wrap when the block was read, and its words after the edit
 * ([ADR-0179](../../../docs/DECISIONS/0179-a-paragraph-is-the-editors-unit-and-a-reflow-keeps-each-word-in-its-own-style.md)).
 */
export interface EditedBlock extends BlockFormatting {
  readonly lines: readonly (readonly number[])[];
  /** Per line: whether its end was a soft wrap. The last line's is `false`: it ends nothing. */
  readonly soft: readonly boolean[];
  readonly text: string;
}

/**
 * Blocks in their wire form — every run in ONE list, every block's words in ONE text, and where each line, block and
 * block's words begin (ADR-0142). Shared by `editTextBlock` and `ai.translatePage`'s answer, so the shape that crosses
 * from the translation is the one the command carries.
 *
 * Every number is bounded by {@link MAX_EDIT_RUNS} or {@link MAX_EDIT_TEXT}, so the walk reads a sum: a line holds a
 * run, a block a line, so none of the three lists is longer than `runs`.
 */
export const blockEditSchema = z
  .object({
    /** Every run every block names: blocks in order, lines in order, runs in reading order. */
    runs: z.array(objectIndexSchema).max(MAX_EDIT_RUNS),
    /** Where each line begins in `runs`. */
    lineStarts: z.array(z.number().int().min(0).max(MAX_EDIT_RUNS)).max(MAX_EDIT_RUNS),
    /** Where each block begins in `lineStarts`. */
    blockStarts: z.array(z.number().int().min(0).max(MAX_EDIT_RUNS)).max(MAX_EDIT_RUNS),
    /**
     * Every block's words after the edit, blocks joined: each block's PARAGRAPHS, a hard break a line break and a soft
     * wrap one space (ADR-0179 Decision 1), so the words are what the block says and not how the page happened to break
     * them.
     */
    text: z.string().max(MAX_EDIT_TEXT),
    /**
     * The lines, in `lineStarts`' numbering, whose end was a soft wrap when the blocks were read. REQUIRED, and empty for
     * blocks with none: a writer that was never told would take every line break for a paragraph's, and the words would
     * be diffed against the wrong lines. Never a block's last line.
     */
    softLines: z.array(z.number().int().min(0).max(MAX_EDIT_RUNS)).max(MAX_EDIT_RUNS),
    /** Where each block's words begin in `text`. */
    textStarts: z.array(z.number().int().min(0).max(MAX_EDIT_TEXT)).max(MAX_EDIT_RUNS),
    /**
     * What spans of the person's words ARE after the edit (ADR-0180 Decision 1). OPTIONAL: an edit that formats
     * nothing sends none, and a writer treats absence as *every word in the style of the run that wrote it*.
     */
    marks: z.array(blockMarkSchema).max(MAX_BLOCK_MARKS).optional(),
    /** How named paragraphs are set (ADR-0180 Decision 2). Optional, absence meaning as the read found them. */
    paragraphs: z.array(paragraphPropsSchema).max(MAX_BLOCK_MARKS).optional(),
    /** How named blocks are moved, scaled, rotated and set at a new measure (ADR-0180, corrected 2026-10-06). */
    places: z.array(blockPlaceSchema).max(MAX_BLOCK_PLACES).optional(),
    /** Boxes of new text, laid out by the same writer as a block's words. An edit may hold only these. */
    inserts: z.array(pageInsertSchema).max(MAX_PAGE_INSERTS).optional(),
  })
  .strict();

/** See {@link blockEditSchema}. */
export type BlockEdit = z.infer<typeof blockEditSchema>;

/** {@link blockEditSchema} as the operator writer takes it: its places may arrange ({@link operatorPlaceSchema}). */
export const operatorEditSchema = blockEditSchema
  .extend({ places: z.array(operatorPlaceSchema).max(MAX_BLOCK_PLACES).optional() })
  .strict();

/** See {@link operatorEditSchema}: the widest block edit, which {@link blockEditOf} builds for either writer. */
export type OperatorBlockEdit = z.infer<typeof operatorEditSchema>;

/**
 * Whether a block edit's starts describe its lists: each ascending from 0, every line holding a run and every block a
 * line, one text start per block inside the text, and every run named once — a run in two lines or two blocks would be
 * written twice. Order and agreement only; no size depends on them.
 */
export function blockEditAgrees(edit: OperatorBlockEdit): boolean {
  const {
    runs,
    lineStarts,
    blockStarts,
    text,
    textStarts,
    softLines,
    marks = [],
    paragraphs = [],
    places = [],
    inserts = [],
  } = edit;
  // AN ADDED BOX'S MARKS AND PARAGRAPHS ARE BOUNDED BY ITS OWN WORDS, as a block's are, and ascend the same way.
  const insertsAgree = inserts.every((insert) => {
    const lines = insert.text.split('\n').length;
    return (
      (insert.marks ?? []).every((mark, at, all) => {
        const before = all[at - 1];
        return mark.from < mark.to && mark.to <= insert.text.length && (before === undefined || mark.from >= before.to);
      }) &&
      (insert.paragraphs ?? []).every(
        (setting, at, all) => setting.paragraph < lines && (at === 0 || setting.paragraph > (all[at - 1]?.paragraph ?? -1)),
      )
    );
  });
  // AN EDIT OF ADDED BOXES ALONE names no block, and then nothing that belongs to a block either: an edit with neither
  // blocks nor boxes says nothing, and a writer handed it would regenerate a page for no change.
  if (blockStarts.length === 0) {
    return (
      insertsAgree &&
      inserts.length > 0 &&
      runs.length === 0 &&
      lineStarts.length === 0 &&
      textStarts.length === 0 &&
      text === '' &&
      softLines.length === 0 &&
      marks.length === 0 &&
      paragraphs.length === 0 &&
      places.length === 0
    );
  }
  // PLACES ASCEND BY BLOCK, name a block of the edit, and each says something: a place that names nothing is a block the
  // writer would re-lay out for no change. WHAT IT SAYS IS READ FROM ITS OWN FIELDS, every one but the block it names, so
  // a field a place schema gains counts here without a second list to keep: a hand-kept list of the fields refused every
  // place that carried only a `reach`, which the editor sends with each changed one-line block.
  const placesAgree = places.every(
    (place, at) =>
      place.block < blockStarts.length &&
      (at === 0 || place.block > (places[at - 1]?.block ?? -1)) &&
      Object.entries(place).some(([field, value]) => field !== 'block' && value !== undefined),
  );
  // A BLOCK'S WORDS, to bound its marks and its paragraphs by.
  const wordsOf = (block: number): string => text.slice(textStarts[block] ?? 0, textStarts[block + 1] ?? text.length);
  // MARKS ASCEND BY (block, from), each non-empty and inside its block's words, none overlapping the one before it: a
  // word with two opinions about its style is one the writer would have to pick between.
  const marksAgree = marks.every((mark, at) => {
    const before = marks[at - 1];
    const sameBlock = before?.block === mark.block;
    return (
      mark.block < blockStarts.length &&
      mark.from < mark.to &&
      mark.to <= wordsOf(mark.block).length &&
      (before === undefined || mark.block > before.block || (sameBlock && mark.from >= before.to))
    );
  });
  const paragraphsAgree = paragraphs.every((setting, at) => {
    const before = paragraphs[at - 1];
    return (
      setting.block < blockStarts.length &&
      setting.paragraph <= wordsOf(setting.block).split('\n').length - 1 &&
      (before === undefined ||
        setting.block > before.block ||
        (setting.block === before.block && setting.paragraph > before.paragraph))
    );
  });
  const strictlyInside = (starts: readonly number[], length: number): boolean =>
    startsAscendFrom0(starts) && starts.every((start, at) => start < (starts[at + 1] ?? length));
  // A SOFT LINE IS A LINE OF THE LIST THAT DOES NOT END ITS BLOCK: a block's last line ends nothing, and a soft end on it
  // would join the next block's first line to it.
  const lastLines = new Set([...blockStarts.slice(1).map((start) => start - 1), lineStarts.length - 1]);
  const softAgrees = softLines.every(
    (line, at) => line < lineStarts.length && !lastLines.has(line) && (at === 0 || line > (softLines[at - 1] ?? -1)),
  );
  return (
    strictlyInside(lineStarts, runs.length) &&
    strictlyInside(blockStarts, lineStarts.length) &&
    textStarts.length === blockStarts.length &&
    startsAscendFrom0(textStarts) &&
    (textStarts.at(-1) ?? 0) <= text.length &&
    new Set(runs).size === runs.length &&
    softAgrees &&
    marksAgree &&
    paragraphsAgree &&
    placesAgree &&
    insertsAgree
  );
}

/** Blocks in their wire form — the ONE place they are flattened (B3a); {@link blocksOfEdit} is its inverse. */
export function blockEditOf(blocks: readonly EditedBlock[], inserts: PageInsert[] = []): OperatorBlockEdit {
  const runs: number[] = [];
  const lineStarts: number[] = [];
  const blockStarts: number[] = [];
  const textStarts: number[] = [];
  const softLines: number[] = [];
  const marks: BlockMark[] = [];
  const paragraphs: ParagraphProps[] = [];
  const places: OperatorPlace[] = [];
  let text = '';
  for (const [place, block] of blocks.entries()) {
    blockStarts.push(lineStarts.length);
    textStarts.push(text.length);
    text += block.text;
    for (const mark of block.marks ?? []) marks.push({ ...mark, block: place });
    for (const setting of block.paragraphs ?? []) paragraphs.push({ ...setting, block: place });
    if (block.place !== undefined) places.push({ ...block.place, block: place });
    for (const [at, line] of block.lines.entries()) {
      if (block.soft[at] === true && at < block.lines.length - 1) softLines.push(lineStarts.length);
      lineStarts.push(runs.length);
      runs.push(...line);
    }
  }
  // ABSENT where there are none, so an edit that formats nothing is byte for byte what it was before ADR-0180.
  return {
    runs,
    lineStarts,
    blockStarts,
    text,
    textStarts,
    softLines,
    ...(marks.length === 0 ? {} : { marks }),
    ...(paragraphs.length === 0 ? {} : { paragraphs }),
    ...(places.length === 0 ? {} : { places }),
    ...(inserts.length === 0 ? {} : { inserts }),
  };
}

/** The blocks again, for the writer that lays them out — {@link blockEditOf}'s inverse. */
export function blocksOfEdit(edit: OperatorBlockEdit): EditedBlock[] {
  const lineOf = (line: number): number[] =>
    edit.runs.slice(edit.lineStarts[line] ?? 0, edit.lineStarts[line + 1] ?? edit.runs.length);
  const soft = new Set(edit.softLines);
  return edit.blockStarts.map((first, block) => {
    const end = edit.blockStarts[block + 1] ?? edit.lineStarts.length;
    const marks = (edit.marks ?? []).filter((mark) => mark.block === block).map(({ block: _block, ...mark }) => mark);
    const paragraphs = (edit.paragraphs ?? []).filter((setting) => setting.block === block).map(({ block: _block, ...rest }) => rest);
    const placed = (edit.places ?? []).find((setting) => setting.block === block);
    return {
      lines: Array.from({ length: end - first }, (_, at) => lineOf(first + at)),
      soft: Array.from({ length: end - first }, (_, at) => soft.has(first + at)),
      text: edit.text.slice(edit.textStarts[block] ?? 0, edit.textStarts[block + 1] ?? edit.text.length),
      ...(marks.length === 0 ? {} : { marks }),
      ...(paragraphs.length === 0 ? {} : { paragraphs }),
      ...(placed === undefined ? {} : { place: (({ block: _block, ...rest }) => rest)(placed) }),
    };
  });
}

/** A box in PDF user space, as `document.pageObjects` lists one. */
const drawnBoxSchema = z
  .object({
    left: z.number().min(-MAX_PAGE_COORDINATE).max(MAX_PAGE_COORDINATE),
    bottom: z.number().min(-MAX_PAGE_COORDINATE).max(MAX_PAGE_COORDINATE),
    right: z.number().min(-MAX_PAGE_COORDINATE).max(MAX_PAGE_COORDINATE),
    top: z.number().min(-MAX_PAGE_COORDINATE).max(MAX_PAGE_COORDINATE),
  })
  .strict();

/**
 * Moves and resizes the object: a move in points, then a scale on each axis about the listed box's lower-left corner,
 * one axis at a time for a side handle. An INTENT, `blockPlaceSchema`'s reason: the anchor needs the engine's own box.
 */
const drawnPlaceSchema = z
  .object({
    op: z.literal('place'),
    moveBy: z
      .object({
        x: z.number().min(-MAX_PAGE_COORDINATE).max(MAX_PAGE_COORDINATE),
        y: z.number().min(-MAX_PAGE_COORDINATE).max(MAX_PAGE_COORDINATE),
      })
      .strict(),
    scaleBy: z
      .object({
        x: z.number().min(MIN_OBJECT_SCALE).max(MAX_OBJECT_SCALE),
        y: z.number().min(MIN_OBJECT_SCALE).max(MAX_OBJECT_SCALE),
      })
      .strict(),
  })
  .strict();

/** Recolours a SHAPE: the channels its paint uses take this colour, in 0 to 255 (ADR-0264 Decision 3). */
const drawnRecolorSchema = z
  .object({
    op: z.literal('recolor'),
    colour: z
      .object({
        r: z.number().int().min(0).max(255),
        g: z.number().int().min(0).max(255),
        b: z.number().int().min(0).max(255),
      })
      .strict(),
  })
  .strict();

/** Removes the object; a shape that also sets the clip keeps its clip and loses only its paint (ADR-0264 Decision 3). */
const drawnDeleteSchema = z.object({ op: z.literal('delete') }).strict();

/** Moves the object one step in the drawing order: drawn just after `past` (forward), or just before it (backward). */
const drawnArrangeSchema = z
  .object({
    op: z.literal('arrange'),
    to: z.enum(['forward', 'backward']),
    past: arrangeNeighbourSchema,
  })
  .strict();

/** What `editDrawnObject` does to the object it names (ADR-0264 Decision 3). */
export const drawnEditSchema = z.discriminatedUnion('op', [drawnPlaceSchema, drawnRecolorSchema, drawnArrangeSchema, drawnDeleteSchema]);
export type DrawnEdit = z.infer<typeof drawnEditSchema>;

/**
 * Edits one picture, shape or group WHERE THE PAGE DRAWS IT
 * ([ADR-0264](../../../docs/DECISIONS/0264-edit-object-returns-and-an-edit-changes-only-the-bytes-of-the-object-it-names.md)):
 * MuPDF changes, moves or removes the object's own bytes in the page's content and copies every other byte, so no text
 * on the page is written again and no font can refuse the edit. PDFium only listed it.
 *
 * Named twice, and both are checked: `index` is its place in PDFium's walk, which the selection and the command lane
 * hold, and `object` with `ordinal` its place among the page's objects of that kind, which is how the writer finds its
 * instructions (ADR-0264 Decision 2). `box` is the box the listing gave, which the found object must land on, so a page
 * that moved under the listing is refused rather than edited somewhere else.
 */
export const editDrawnObjectSchema = z
  .object({
    kind: z.literal('editDrawnObject'),
    page: z.number().int().nonnegative(),
    index: objectIndexSchema,
    object: z.enum(DRAWN_OBJECT_KINDS),
    ordinal: objectIndexSchema,
    box: drawnBoxSchema,
    edit: drawnEditSchema,
    /** The version the listing was read at. Refused if the document has moved. */
    version: docVersionSchema,
  })
  .strict()
  // A PICTURE IS NOT RECOLOURED in this version, nor a group, whose colours are its own content's (ADR-0264's *Not in
  // this version*): refused at the boundary rather than written as a colour nothing draws in.
  .refine((command) => command.edit.op !== 'recolor' || command.object === 'path', {
    message: 'only a shape is recoloured',
  });

/**
 * Edit blocks of a page's text in place, reflowing what no longer fits
 * ([ADR-0096](../../../docs/DECISIONS/0096-text-is-edited-in-place-on-the-page-in-blocks-that-reflow.md);
 * a list of blocks since [ADR-0097](../../../docs/DECISIONS/0097-a-page-is-translated-as-one-block-edit-and-a-font-that-cannot-carry-it-falls-back.md)).
 *
 * ## Each block AS THE PERSON SAW IT, and what they typed
 *
 * A block's `lines` are its lines, each the runs it is made of, in the engine's
 * own object numbering — exactly what `document.textBlocks` answered at
 * `version`. `text` is the block's words after the edit, lines separated by
 * line breaks. The kernel re-reads each run's text off the page at that version
 * and diffs against it; a renderer never says which object a typed character
 * belongs to, because that is `replacementsForLine`'s question and it is asked
 * once, where the write happens.
 *
 * ## An INTENT, not a layout
 *
 * Where a line breaks, where a new line goes and how far the lines below move
 * are the kernel's — it measures with the engine that will draw the words. A
 * renderer does not have the page's fonts, so a list of positions from it
 * would be a guess about a font it cannot load, and a payload that scales with
 * the text rather than with the intent.
 *
 * ## TERMINAL
 *
 * It creates and removes objects, and PDFium can describe an object and cannot
 * rebuild one. Undo takes a checkpoint.
 *
 * ## One index once
 *
 * An object named in two lines is two opinions about which line it is in, and
 * the boundary refuses it, as `replaceTextObjectSchema` refuses one named twice.
 */
export const editTextBlockSchema = blockEditCommandObject('editTextBlock')
  .extend({
    /**
     * The blocks name the page with its forms' content moved onto it, as the read that offered them was taken
     * ([ADR-0232](../../../docs/DECISIONS/0232-packed-text-is-unpacked-by-the-edit-that-changes-it.md)): the writer moves
     * them first, in this command, so the indices name the same objects. Absent for a page read as it is.
     */
    unpack: z.literal(true).exactOptional(),
  })
  // ACROSS BLOCKS, not only within one: a run in two blocks would be written twice. AN ARRANGE needs no check here: its
  // key is the operator writer's place alone (`operatorPlaceSchema`), so this command's strict place refuses it.
  .refine((command) => blockEditAgrees(command), blockEditDisagrees());

/**
 * {@link editTextBlockSchema}'s intent for a page whose text includes a Type 3 font, which PDFium cannot regenerate
 * ([ADR-0176](../../../docs/DECISIONS/0176-a-page-holding-type-3-text-is-edited-in-its-own-content-stream-by-mupdf.md)):
 * written by MuPDF into the page's own content stream, changing only the instructions it edits. The SAME fields, built
 * by one function, so the editor sends one block wire to either writer and the two kinds cannot drift apart; the reading
 * says per page which one the page needs (Decision 1), and the renderer picks the kind from it.
 */
/**
 * THE THREE BOUNDS OF A FORM PLACEMENT'S PATH, each stated here once: the path's schema, `engine/form-pages`' answer and
 * the kernel's walk all take them. Every byte a path may hold is paid at its worst encoding by `editTextOperators`'
 * file ceiling and by `engine/form-pages`' answer, which travels as a file for that reason (the owner's decision of
 * 2026-10-30, ADR-0269's correction of that date, with the worst-case figures). The corpus read 2026-10-25 (13 documents
 * and the brochure fixture, scratch `formDepth.mjs`) holds 9 placements, the deepest 2 steps from the page, the longest
 * name 7 characters, the busiest page 6; the depth and count are set well past it, so a person's document is not why its
 * text is not offered. A placement past any bound is not offered, and the editor says which bound (`formsLeftOutSchema`).
 */
/** Steps a form placement's path may take from the page: a form inside a form inside … this many deep. */
export const MAX_FORM_DEPTH = 16;

/**
 * Characters of one step's resource name: ISO 32000-2's own limit (127 bytes, so never more characters), so a name a
 * valid file holds is never why its text is not offered. The corpus's longest is 7.
 */
export const MAX_FORM_NAME = 127;

/** Placements of forms showing text read on one page; a page past this offers its first ones. */
export const MAX_FORM_PLACEMENTS = 256;

/**
 * Where a form is drawn on a page ([ADR-0269](../../../docs/DECISIONS/0269-text-inside-a-form-is-edited-in-the-forms-own-content.md)
 * Decision 1): the `Do` operators from the page's content down to it, each the resource name it draws and which
 * occurrence of that name in the stream that holds it, from 0. Read by `main`, sent back with an edit, and found again
 * by the writer from the page as it is.
 */
export const formPathSchema = z
  .array(
    z
      .object({
        // A RESOURCE NAME, decoded: printable, since a name with a control character in it names nothing a page draws.
        name: z.string().min(1).max(MAX_FORM_NAME).regex(/^[^\p{Cc}]+$/u),
        occurrence: z.number().int().min(0).max(9999),
      })
      .strict()
      .readonly(),
  )
  .min(1)
  .max(MAX_FORM_DEPTH)
  .readonly();
export type FormPath = z.infer<typeof formPathSchema>;

/**
 * Why a page's walk over its forms left some unread, each a reason the editor states (ADR-0273 Decision 6): `deeper`, a
 * form drawn further from the page than {@link MAX_FORM_DEPTH} steps; `more`, the walk reached its count with forms still
 * to read; `unnamed`, a form drawn by a resource name a path cannot carry. Each means "may hold text": a form left unread
 * is not opened to find out. Defined once, for the host's answer and the kernel's walk.
 */
export const formsLeftOutSchema = z.object({ deeper: z.boolean(), more: z.boolean(), unnamed: z.boolean() }).strict().readonly();
export type FormsLeftOut = z.infer<typeof formsLeftOutSchema>;

/** A walk that left nothing unread, or a read that walks no form. */
export const NO_FORMS_LEFT: FormsLeftOut = { deeper: false, more: false, unnamed: false };

/** Whether two paths name one placement: the same names and occurrences, step for step. The ONE comparison of them. */
export function sameFormPath(a: FormPath, b: FormPath): boolean {
  const key = (path: FormPath): string => JSON.stringify(path.map((step) => [step.name, step.occurrence]));
  return key(a) === key(b);
}

/**
 * Whether two blocks of a page are in the same stream — the page's own content, or one form placement's — which is what
 * one command may write together (ADR-0269 Decision 2): a join, a split or a replacement across two streams is two edits.
 */
export function sameStream(a: { readonly form?: FormPath }, b: { readonly form?: FormPath }): boolean {
  if (a.form === undefined || b.form === undefined) return a.form === b.form;
  return sameFormPath(a.form, b.form);
}

/**
 * Whether two blocks of a page may be written by ONE command: in the same stream ({@link sameStream}) and set in the same
 * frame (`sameTextFrame`), since a writer lays one command's blocks out in one frame (ADR-0273 Decision 3). The one answer
 * a join, a split and a replacement take, so none can send what the writer must refuse.
 */
export function oneCommand(
  a: { readonly form?: FormPath; readonly frame?: TextFrame | undefined },
  b: { readonly form?: FormPath; readonly frame?: TextFrame | undefined },
): boolean {
  return sameStream(a, b) && sameTextFrame(a.frame ?? null, b.frame ?? null);
}

/**
 * A page's blocks by the command that writes them ({@link oneCommand}), in the order each group's first block comes, each
 * with its blocks in their order: what a writer of several blocks sends one command per. The page's own blocks come first
 * in a read.
 */
export function commandsOf<B extends { readonly form?: FormPath; readonly frame?: TextFrame | undefined }>(
  blocks: readonly B[],
): { readonly form: FormPath | null; readonly blocks: readonly B[] }[] {
  const groups: { readonly form: FormPath | null; readonly blocks: B[] }[] = [];
  for (const block of blocks) {
    const held = groups.find((group) => group.blocks[0] !== undefined && oneCommand(group.blocks[0], block));
    if (held === undefined) groups.push({ form: block.form ?? null, blocks: [block] });
    else held.blocks.push(block);
  }
  return groups;
}

// NO `unpack`: a page whose text is in a Type 3 font is never read unpacked (ADR-0232 Decision 5).
export const editTextOperatorsSchema = blockEditCommandObject('editTextOperators')
  .extend({
    // ITS PLACES MAY ARRANGE (ADR-0264 Decision 5), which PDFium's command cannot name.
    places: operatorEditSchema.shape.places,
    /**
     * The form whose own content holds the blocks
     * ([ADR-0269](../../../docs/DECISIONS/0269-text-inside-a-form-is-edited-in-the-forms-own-content.md) Decision 2), as
     * the read named it; absent for the page's own content. One command edits one stream, so its blocks share it.
     */
    form: formPathSchema.exactOptional(),
  })
  .refine((command) => blockEditAgrees(command), blockEditDisagrees());

/**
 * Which of the two a page's text is rewritten by: `objects` for {@link editTextBlockSchema}, PDFium's page rewrite, and
 * `operators` for {@link editTextOperatorsSchema}, the operator writer. Defined once, beside the two kinds it chooses
 * between: `document.textBlocks` carries it, the renderer sends by it.
 *
 * `main` answers `operators` for every page since
 * [ADR-0266](../../../docs/DECISIONS/0266-edit-text-writes-only-the-edited-blocks-own-instructions.md): PDFium's page
 * rewrite writes every object of the page again, and was measured re-fonting and moving text nobody edited.
 */
export const textRewriteSchema = z.enum(['objects', 'operators']);
export type TextRewrite = z.infer<typeof textRewriteSchema>;

/**
 * Whether a page is read again unpacked
 * ([ADR-0232](../../../docs/DECISIONS/0232-packed-text-is-unpacked-by-the-edit-that-changes-it.md) Decision 1): only where its
 * plain read found characters no object holds, and only where PDFium writes it, since the operator writer names the page
 * as it is. The one rule, so a page with nothing packed, a logo form among them, is never unpacked.
 */
export function readsUnpacked(unaddressable: number, rewrite: TextRewrite): boolean {
  return unaddressable > 0 && rewrite === 'objects';
}

/** A block edit command of `kind`: {@link editTextBlockSchema}'s fields, declared once for both kinds. */
function blockEditCommandObject<K extends 'editTextBlock' | 'editTextOperators'>(kind: K) {
  return z
    .object({
      kind: z.literal(kind),
      /** Zero-based index of the page the blocks are on. */
      page: z.number().int().nonnegative(),
      /**
       * The blocks this edit writes — one for a person typing, every block of the page for a translation (ADR-0097).
       * One command, so one checkpoint and one undo either way. In {@link blockEditSchema}'s wire form (ADR-0142):
       * built by {@link blockEditOf}, read by {@link blocksOfEdit}.
       */
      ...blockEditSchema.shape,
      /**
       * How the blocks take words that no longer fit (ADR-0097 4b): `reflow` grows downward, which is what a person
       * typing sees; `shrink` scales each block to the box it had, which is what a translation keeps. ONE for the
       * command, because no caller mixes them (ADR-0142), and REQUIRED, so a caller cannot write a translation without
       * deciding what happens to the page's layout.
       */
      fit: z.enum(TEXT_FIT_MODES),
      /** The version the blocks were read at. Refused if the document has moved. */
      version: docVersionSchema,
    })
    .strict();
}

/** What both kinds are refused with by their one rule, `blockEditAgrees`, a function so both declarations above can name it. */
function blockEditDisagrees(): { readonly message: string } {
  return { message: 'the starts must describe the lists, and an object may be named once in a block edit' };
}

export const commandSchema = z.discriminatedUnion('kind', [
  rotatePagesSchema,
  setLayerVisibilitySchema,
  movePageSchema,
  deletePagesSchema,
  duplicatePageSchema,
  swapPagesSchema,
  insertBlankPageSchema,
  cropPagesSchema,
  watermarkPagesSchema,
  watermarkPictureSchema,
  restyleWatermarkPictureSchema,
  headerFooterPagesSchema,
  batesNumberPagesSchema,
  removePageMarksSchema,
  setPageTransitionSchema,
  setPageBackgroundSchema,
  resizePagesSchema,
  deskewPagesSchema,
  enhancePagesSchema,
  straightenScansSchema,
  ocrPageSchema,
  generateTocSchema,
  mergeDocumentSchema,
  replacePageSchema,
  importPageAsLayerSchema,
  addAnnotationSchema,
  removeAnnotationSchema,
  placeAnnotationSchema,
  reshapeAnnotationSchema,
  placeImageSchema,
  placeSignatureMarkSchema,
  placeSignaturePictureSchema,
  addLinkSchema,
  setLinkOutlineSchema,
  editLinkSchema,
  styleAnnotationSchema,
  editAnnotationTextSchema,
  setAnnotationAuthorSchema,
  replyToAnnotationSchema,
  fillFormFieldSchema,
  resetFormSchema,
  resetWholeFormSchema,
  showHideFieldsSchema,
  deleteFormFieldsSchema,
  flattenFormFieldsSchema,
  setDocumentProtectionSchema,
  applyRedactionsSchema,
  applyRedactionMarkSchema,
  markMatchesForRedactionSchema,
  sanitizeDocumentSchema,
  setDocumentInformationSchema,
  signDocumentSchema,
  createFormFieldSchema,
  editFormFieldsSchema,
  duplicateFormFieldSchema,
  setTabOrderSchema,
  importFormDataSchema,
  importAnnotationsSchema,
  replaceTextObjectSchema,
  promoteFormObjectsSchema,
  replaceAllTextSchema,
  replaceTextAtSchema,
  editTextBlockSchema,
  editTextOperatorsSchema,
  editDrawnObjectSchema,
]);

/**
 * The commands a **renderer** may put on `document.execute`.
 *
 * `commandSchema` with the kinds main mints itself removed — the ones named in
 * `WithheldFromRenderer` below — and that is the only difference. Every other
 * kind is intent a renderer can express in a few numbers; those carry a picked
 * file's bytes or a key, which main reads from a file the user picked and mints
 * directly into the bus.
 *
 * ## Written out, for `mupdfCommandSchema`'s reason
 *
 * A filter over `commandSchema.options` is the obvious spelling and it needs
 * two type assertions: zod cannot see that a filtered array is still non-empty
 * and still discriminated, and — the half that matters — the filtered array's
 * element type stays the **whole** union, so the schema would parse correctly
 * while inferring a payload that still includes the member it removed. A
 * derivation whose narrowing has to be restated by a cast is a list with a cast
 * in front of it.
 *
 * Listed, the inference is exact and there is no assertion anywhere. What that
 * costs is a member added here and not there, which is the failure a
 * **compile-time exhaustiveness check** below catches rather than a reviewer.
 */
export const renderableCommandSchema = z.discriminatedUnion('kind', [
  rotatePagesSchema,
  setLayerVisibilitySchema,
  movePageSchema,
  deletePagesSchema,
  duplicatePageSchema,
  swapPagesSchema,
  insertBlankPageSchema,
  cropPagesSchema,
  watermarkPagesSchema,
  // THE ONE MEMBER THAT IS NOT THE COMMAND'S OWN SCHEMA (ADR-0300 Decision 4): the picked file's handle where the
  // command has its bytes, which main puts in before anything else reads the command.
  watermarkPictureRequestSchema,
  restyleWatermarkPictureSchema,
  headerFooterPagesSchema,
  batesNumberPagesSchema,
  removePageMarksSchema,
  setPageTransitionSchema,
  setPageBackgroundSchema,
  resizePagesSchema,
  // RENDERABLE, and it is the union's own test in its purest form: the intent
  // is a page list and nothing else. The number this command turns a page by is
  // measured main-side from the page's own ink at apply time, so there is no
  // payload for it to scale with.
  deskewPagesSchema,
  // RENDERABLE, and the page list is what makes it so: the intent is *these pages*
  // and nothing else. The image data it rewrites is read and written inside the
  // engine — the renderer could not express a bitmap here if it wanted to.
  enhancePagesSchema,
  // RENDERABLE, for the line above's reason: the corners are found in the engine from
  // the page's own image, so the intent is a page list and nothing else.
  straightenScansSchema,
  // RENDERABLE, and it is the sharpest case in this union: the page's recognised
  // text is what the command produces and none of it is in the payload. A page
  // index and a language name the intent, the recognition is read inside the
  // engine host at apply time, and what the renderer sends is the same size for
  // a blank page and a dense one.
  ocrPageSchema,
  // RENDERABLE, and worth stating because the neighbour above is not. This
  // carries one integer; what makes it unusual is where its DATA comes from,
  // and that is resolved main-side at apply time rather than sent. The test for
  // this union is whether a renderer can express the intent in a few numbers,
  // never whether the operation is simple.
  generateTocSchema,
  // RENDERABLE, and this is the clearest case of the test above: a merge names
  // a second document by an id the renderer already holds, so the intent is two
  // ids and an index however large the documents are. What must not cross is
  // the source's BYTES, and nothing here can express those.
  mergeDocumentSchema,
  replacePageSchema,
  // RENDERABLE, for merge's reason: two ids, a name a tab already has, an index and a
  // version — the same size however large either document is. The source page's content
  // is read inside the engine and never crosses.
  importPageAsLayerSchema,
  // RENDERABLE, and it is the union's own test rather than an exception: the
  // intent is a page index and a rectangle in the page's own space, which is
  // six numbers whatever the document weighs. The picture the user is pointing
  // at never crosses, in either direction.
  addAnnotationSchema,
  // RENDERABLE, and its intent is three numbers — but note what it is NOT: the
  // renderer names a row of an answer it was given, never an object. It cannot
  // reach an annotation main did not just describe to it, and cannot express one
  // that was never listed.
  removeAnnotationSchema,
  // RENDERABLE, and the same test with a rectangle added: the renderer names
  // rows of an answer it was given and says where each should end up. What it
  // cannot express is HOW — a placement carries a box, and the kernel maps the
  // geometry a polygon or a stroke is made of onto it.
  placeAnnotationSchema,
  // RENDERABLE, and the one place the geometry DOES cross: a line's ends or a polygon's corners, at most thirty-two,
  // which the renderer was given by the walk and hands back moved. Numbers in PDF space, never the document's own.
  reshapeAnnotationSchema,
  // RENDERABLE, and the payload is a rectangle plus either a URI a person typed
  // or a page index. What the renderer cannot express is the destination's
  // FORM: a page link is written through MuPDF's own `formatLinkURI`, so the
  // `/GoTo` array is never something a surface spells.
  addLinkSchema,
  // RENDERABLE, and the payload is a position in an answer the renderer was given, an outline from a set of four and a
  // colour: nothing in it is a document's own string.
  setLinkOutlineSchema,
  // RENDERABLE, `addLink`'s rectangle and target on `setLinkOutline`'s handle.
  editLinkSchema,
  // RENDERABLE, and its intent is a handful of numbers naming rows of an answer
  // it was given — `removeAnnotation`'s shape with an appearance instead of a
  // deletion.
  styleAnnotationSchema,
  // RENDERABLE, and the same shape with a SINGULAR index and a string a person
  // typed. What it cannot express is whether the mark at that index has
  // anywhere to put the string: the subtype decides, and the kernel is what
  // reads it.
  editAnnotationTextSchema,
  // RENDERABLE, the same shape again with a name in place of the text (ADR-0103).
  setAnnotationAuthorSchema,
  // RENDERABLE, and the only draft-like command whose index names something it
  // does NOT change. The reply's own identity is minted in the kernel, as every
  // add's is; what crosses is which mark is being answered and what the answer
  // says. Where it is PLACED is not expressible here on purpose — a reply sits
  // where its parent does, read from the parent in the kernel.
  replyToAnnotationSchema,
  // RENDERABLE, and it is `removeAnnotation`'s shape on the other walk: the
  // renderer names a row of an answer it was given and says what that field
  // should hold. The value is a string a person typed or a boolean, bounded by
  // `MAX_FIELD_VALUE`, so the payload is the intent whatever the form weighs.
  // What it cannot express is WHICH WRITE — `setTextValue`, `setChoiceValue` or
  // a bounded sequence of toggles is the kernel's choice, made from the widget.
  fillFormFieldSchema,
  // RENDERABLE, a button's place at a version: which fields it resets is the button's own action, read in the kernel.
  resetFormSchema,
  // RENDERABLE, and it carries nothing but its kind: every field, read in the kernel.
  resetWholeFormSchema,
  // RENDERABLE, `resetFormSchema`'s shape: which fields it shows or hides is the button's own action, read in the kernel.
  showHideFieldsSchema,
  // RENDERABLE, and `removeAnnotation`'s shape on the widget walk: the renderer
  // names rows of an answer it was given. What it cannot express is what a
  // delete has to do to the field TREE, which is measured behaviour the kernel
  // owns and nothing on this side could describe.
  deleteFormFieldsSchema,
  flattenFormFieldsSchema,
  // RENDERABLE, and it passes the test on its most sensitive field: what a
  // person types in a protection dialog IS the intent, and the payload is the
  // same size for a two-page document and a two-thousand-page one — two bounded
  // strings, a scheme name and a list of at most seven words.
  //
  // What the renderer cannot express is `/P`. It is a bitfield of NEGATIVE
  // permissions in a signed 32-bit integer with reserved bits that must stay
  // set, and a renderer composing one would be a second opinion about a rule
  // the format owns (B3a). So the wire carries what is GRANTED, by name, and
  // the kernel — which is the only side that should hold that rule — inverts.
  setDocumentProtectionSchema,
  // RENDERABLE, and it is `cropPages`' shape: a scope and two closed choices.
  // The payload is the same size for a two-page document and a two-thousand
  // page one, because `'all'` stays `'all'`.
  //
  // What the renderer cannot express is WHICH MARKS. There is no list of
  // annotations here, and there must not be: the marks are in the document, the
  // engine walks them, and a renderer naming a subset would be a second opinion
  // about which annotations are redactions — with the failure mode that a mark
  // it did not know about survives a burn-in that reported success.
  applyRedactionsSchema,
  // RENDERABLE: one mark by its handle, which the person pressed, and the same choices. It reports one mark applied and
  // never all of them, so a mark the renderer did not know about is not what it claimed to remove.
  applyRedactionMarkSchema,
  // RENDERABLE, and its payload is a term somebody typed plus a scope. What it
  // cannot express is WHERE the matches are: the geometry comes from MuPDF's
  // own page search, which is the only reader that answers *where on this page*
  // with quads rather than a line and an offset.
  markMatchesForRedactionSchema,
  // RENDERABLE, and the payload is four words at most — the same size for any
  // document. What it cannot express is WHICH OBJECTS: the catalogue entries,
  // the page actions and the annotation actions that carry each part are the
  // format's, and a renderer naming them would be a second opinion about what
  // JavaScript lives in a PDF.
  sanitizeDocumentSchema,
  // RENDERABLE: six bounded values (ADR-0283), the same size whatever the document weighs.
  setDocumentInformationSchema,
  // RENDERABLE, and the test it passes is the one `addAnnotation` passes: the
  // intent is a page index, a rectangle in the page's own space, a name and a
  // kind — bounded by `MAX_FIELD_NAME` and `MAX_FIELD_OPTIONS`, so the payload
  // is the same size whatever the document weighs.
  //
  // What the renderer cannot express is the PLACEMENT. pdf-lib turns a widget's
  // box about the anchor it is given, so landing a field on a rotated page
  // needs the pre-image of that turn plus `/MK /R` — measured 2026-09-08, and a
  // field created without it renders 3 pixels of sideways ink where 111 belong.
  // None of that is spellable here: the surface says where the box goes and the
  // kernel, which is the only side that knows the page's `/Rotate`, says how.
  createFormFieldSchema,
  // RENDERABLE, the three that change a field that exists (ADR-0193): each names fields by handles of an answer the
  // renderer was given and says what they should become, whatever the document weighs.
  editFormFieldsSchema,
  duplicateFormFieldSchema,
  setTabOrderSchema,
  // RENDERABLE, and `fillFormField`'s shape on the page-object walk: the
  // renderer names a row of an answer it was given and says what that row
  // should say. The payload is a page, an index, a bounded string and a
  // version, whatever the document weighs.
  //
  // What it cannot express is WHERE the string goes in the content stream, or
  // what happens to the glyphs around it — that is PDFium's, and the renderer
  // cannot even name the object except through an answer PDFium produced.
  replaceTextObjectSchema,
  // RENDERABLE, all three, and for `replaceTextObject`'s reason with a
  // different noun: the intent is a page, indices from an answer PDFium
  // produced, and a few bounded numbers — the payload is the same size whatever
  // the document weighs.
  //
  // RENDERABLE, and its payload is ONE INTEGER — the smallest on this list. The
  // renderer says *make this page's text editable*; what it cannot express is
  // which forms, how deeply they nest, or what matrix each child needs composed
  // in, none of which it has ever been told.
  promoteFormObjectsSchema,
  // RENDERABLE, and it is the clearest case on this list: two strings and three
  // flags, the same payload for a one-page note and a thousand-page report.
  //
  // What the renderer cannot express is WHERE the occurrences are. It could ask
  // `document.searchPage` and send a list, and that list would be MuPDF's
  // reading of the page handed to PDFium as if it were PDFium's — a join the
  // 52.9% line-agreement score refuses. The kernel finds them in the editing
  // engine's own runs.
  replaceAllTextSchema,
  // RENDERABLE: two strings and a point. The point is what the renderer CAN say about where one occurrence is — the
  // page's own geometry, read from MuPDF's quads — where a position in MuPDF's list would name another word in
  // PDFium's about half the time (ADR-0156).
  replaceTextAtSchema,
  // RENDERABLE: the block a person saw, as indices a read answered, and the
  // words they typed. What it cannot express is where a line breaks or where a
  // new one goes — the renderer does not have the page's fonts, so those are
  // the kernel's (ADR-0096).
  editTextBlockSchema,
  // RENDERABLE for the same reason, the same fields: the reading said this page needs its own content written (ADR-0176).
  editTextOperatorsSchema,
  // RENDERABLE: an object as a listing named it, the box it listed, and an intent of a few numbers (ADR-0264). What the
  // renderer cannot express is where the object's instructions are, which is the writer's to find.
  editDrawnObjectSchema,
]);

/** A command a renderer may send. */
export type RenderableCommand = z.infer<typeof renderableCommandSchema>;

/** The one a renderer sends with a handle where main's command has a picture's bytes ({@link watermarkPictureRequestSchema}). */
export type WatermarkPictureRequest = z.infer<typeof watermarkPictureRequestSchema>;

/** A command with its stamp removed, where it has one. */
type Unstamped<C> = C extends { readonly stamp: AnnotationStamp } ? Omit<C, 'stamp'> : C;

/**
 * A command as a SURFACE builds it: every renderable command, the creation commands without their
 * stamp (ADR-0103).
 *
 * A tool, a menu command or a panel says what to make; who made it and when is the dispatcher's to
 * say, from the person's name for comments and the moment it is sent. Typed so a surface cannot
 * write a stamp at all — a tool that forged an author or a date would be a second writer of both —
 * and so the dispatcher cannot forget one: {@link withStamp} is the only way from this type to the
 * wire's.
 */
export type DispatchableCommand = Unstamped<RenderableCommand>;

/** Attaches the dispatcher's stamp to a creation command, and passes every other command through. */
export function withStamp(command: DispatchableCommand, stamp: AnnotationStamp): RenderableCommand {
  // THE TWO RENDERABLE CREATION KINDS BY NAME. The compiler holds the list: a third renderable kind
  // gaining a required `stamp` leaves it in the unstamped half of `DispatchableCommand`, and the
  // `return command` below stops type-checking until it is named here.
  if (command.kind === 'addAnnotation' || command.kind === 'replyToAnnotation') return { ...command, stamp };
  return command;
}

/**
 * Which kinds a renderer may **not** send, checked in both directions.
 *
 * The list above is exactly `commandSchema`'s members minus the ones named
 * here, and this pair of assignments is what says so at compile time:
 *
 * - a kind added to `commandSchema` and forgotten here makes the first line
 *   fail, because the leftover would not be assignable to the named set;
 * - a kind named here that is not actually absent makes the second fail.
 *
 * Without them the two unions drift silently in the direction that matters —
 * a new command quietly becoming unreachable from the renderer, which reads at
 * every call site as a control that does nothing.
 */
// `placeImage` carries a picked picture's bytes, which main reads and mints into the bus.
// `importFormData` JOINS IT, and for its reason exactly: it
// carries a picked file's bytes, main is what picks and reads it, and a
// renderer able to send one would be a renderer holding a multi-megabyte
// payload. Withheld rather than merely unused — `renderableCommandSchema` has
// it removed, so the capability is unrepresentable (B5).
// `signDocument` JOINS THEM on 2026-09-12 and for a sharper version of the same
// reason: what it carries is a PKCS#12 private key. Main picks the file, reads
// it and mints the command, so the renderer has no field to put one in — the
// capability is unrepresentable rather than discouraged.
// `importAnnotations` JOINS `importFormData`, for its reason exactly: a picked file's bytes.
// The two PLACED-SIGNATURE kinds join on 2026-10-02 (ADR-0133): the picture one carries a picked file's bytes, and
// the typed or drawn one is minted beside it by main from `document.placeSignature`, which resolves a kept look and
// keeps a new one — so a placed signature has one route rather than a second the renderer could take round it.
type WithheldFromRenderer =
  | 'placeImage'
  | 'placeSignatureMark'
  | 'placeSignaturePicture'
  | 'importFormData'
  | 'importAnnotations'
  | 'signDocument';
type LeftOver = Exclude<Command['kind'], RenderableCommand['kind']>;
const _withheldIsExactlyThat: LeftOver extends WithheldFromRenderer ? true : never = true;
const _andNothingElseIsWithheld: WithheldFromRenderer extends LeftOver ? true : never = true;

export type Command = z.infer<typeof commandSchema>;
export type CommandKind = Command['kind'];

/** Narrows the union to one member, for a spec's `apply` signature. */
export type CommandOfKind<K extends CommandKind> = Extract<Command, { kind: K }>;

/**
 * Which OTHER documents a command's payload names.
 *
 * ## This lives here because the payload does
 *
 * ADR-0040 Decision 3 has the bus handed *"the sessions of the documents the
 * command names, resolved by its caller"* — so the caller has to know which
 * ids those are, and the only honest source for that is the schema that
 * declared them. `documentCommands.ts` calling this is asking the contract
 * about a contract thing.
 *
 * The alternative was for `documentCommands.ts` to read the kernel's
 * `declaredCommands[kind].sources`, and that is the wrong table twice over:
 * that file removed its last routing-table read on 2026-09-04 for B3a reasons
 * it records at `execute`, and `sources` answers *does the apply need a
 * session* — the seam's question — where this answers *which ids are in the
 * payload*. Decision 4 is explicit that those are two different statements.
 *
 * ## It is a SWITCH on the kind, deliberately, and not a structural scan
 *
 * `'source' in command` would be shorter and would silently pick up any future
 * field that happened to be called `source`, including one that is not a
 * `DocId`. Naming the kinds means a command that gains a second-document field
 * without being added here is a command whose sessions never get resolved —
 * which surfaces at `MissingSourceSessionError` on its first run rather than as
 * a wrong document quietly merged.
 *
 * **The exhaustiveness is checked below**, so the failure is at compile time
 * for anything declaring the seam's axis.
 */
export function sourceIdsOf(command: Command): readonly DocId[] {
  // AN `if` ON THE KIND, not a `switch` and not `'source' in command`.
  //
  // The structural test is rejected for the reason above — it would pick up any
  // future field called `source`, including one that is not a `DocId`. A
  // `switch` with a `default` is rejected by
  // `@typescript-eslint/switch-exhaustiveness-check`, and correctly: a default
  // arm makes a switch over a discriminated union stop being exhaustive, so a
  // new kind would fall through it silently — which is the whole failure this
  // function's own comment says naming the kinds prevents.
  //
  // Listing every arm to satisfy the rule would be a list nobody reads, nearly
  // all of whose arms are the same line. The `if` says the same thing and the
  // type check below is what keeps the names honest.
  if (command.kind === 'mergeDocument') return command.documents.map((part) => part.source);
  if (command.kind === 'replacePage' || command.kind === 'importPageAsLayer') return [command.source];
  return NO_SOURCES;
}

/**
 * The empty answer, as one frozen array.
 *
 * Every command but one returns it, and a fresh `[]` per call would allocate on
 * the hot path of every `execute` for a value nobody mutates.
 */
const NO_SOURCES: readonly DocId[] = Object.freeze([]);

/**
 * Which kinds {@link sourceIdsOf} answers non-empty for.
 *
 * **Exported so the kernel can anchor it**, which is the whole point. The `if`
 * above is a hand-kept list, and a hand-kept list is right only where something
 * else refuses to let it drift. The anchor is the kernel's `sources` axis; this
 * package cannot import the kernel, so the tie is written *there*, in
 * `commandDeclarations.test.ts`, as a mutual assignability between this type
 * and the kinds whose declaration names another document (`sources: 'one'`,
 * or `'several'` since ADR-0152).
 *
 * ## The line below checks less than its old name claimed
 *
 * It checks that both names are real `CommandKind`s. That is all it has ever
 * checked. It was called `_switchCoversExactlyThose` and introduced as
 * *"checked in both directions"*, and it is neither: adding a third kind to
 * this type leaves it green, and so does dropping one from the `if`.
 *
 * The comment also said the kernel's `commandDeclarations.test.ts` held the
 * other half. **That file did not mention this axis at all** until 2026-09-06 —
 * measured with `grep -n sources` over it, which returned nothing. The citation
 * named a real file doing real work of its own, so opening it confirmed a test
 * exists rather than that this claim was in it, and the half the comment itself
 * called load-bearing was resting on no assertion anywhere.
 *
 * Kept and renamed rather than deleted: a misspelt kind here is still worth a
 * compile error, and a name that overstates a check is worse than no check.
 */
export type NamesASecondDocument = 'mergeDocument' | 'replacePage' | 'importPageAsLayer';
const _bothNamesAreCommandKinds: NamesASecondDocument extends CommandKind ? true : never = true;

/**
 * The version a command's payload says it was composed against, if any.
 *
 * `sourceIdsOf`'s sibling on ADR-0041's axis, and deliberately the same shape:
 * *which state a payload names* is a question about the payload, and the payload
 * is the contract's. The kernel asks rather than reading fields, so a second
 * command that names existing state is added in one place.
 *
 * The `if` is on the KIND for `sourceIdsOf`'s reason. A structural test —
 * `'version' in command` — would pick up any future field spelt `version`,
 * including one that is not a `DocVersion` and one that means something else
 * entirely; and a `switch` with a `default` stops being exhaustive, so a new
 * kind falls through it silently.
 */
export function targetVersionOf(command: Command | RenderableCommand): DocVersion | undefined {
  if (command.kind === 'removeAnnotation') return command.version;
  if (command.kind === 'placeAnnotation') return command.version;
  if (command.kind === 'reshapeAnnotation') return command.version;
  if (command.kind === 'styleAnnotation') return command.version;
  if (command.kind === 'editAnnotationText') return command.version;
  if (command.kind === 'setAnnotationAuthor') return command.version;
  if (command.kind === 'replyToAnnotation') return command.version;
  if (command.kind === 'applyRedactionMark') return command.version;
  if (command.kind === 'fillFormField') return command.version;
  if (command.kind === 'resetForm') return command.version;
  if (command.kind === 'showHideFields') return command.version;
  if (command.kind === 'editFormFields') return command.version;
  if (command.kind === 'duplicateFormField') return command.version;
  if (command.kind === 'deleteFormFields') return command.version;
  if (command.kind === 'setTabOrder') return command.version;
  if (command.kind === 'flattenFormFields') return command.version;
  if (command.kind === 'replaceTextObject') return command.version;
  if (command.kind === 'editTextBlock') return command.version;
  if (command.kind === 'editTextOperators') return command.version;
  if (command.kind === 'editDrawnObject') return command.version;
  if (command.kind === 'replacePage') return command.version;
  if (command.kind === 'importPageAsLayer') return command.version;
  if (command.kind === 'setLinkOutline') return command.version;
  if (command.kind === 'editLink') return command.version;
  return undefined;
}

/**
 * {@link targetVersionOf}'s inverse: the same command, composed against `version` instead.
 *
 * For applying an edit to a COPY of the document it was composed on
 * ([ADR-0149](../../../docs/DECISIONS/0149-a-signature-is-appended-and-an-edit-that-breaks-one-is-asked-first.md)
 * Decision 5): the copy holds the same content under its own version, so a command naming the original's must name the
 * copy's to apply there. Keyed on {@link targetVersionOf}'s kinds, never on a field spelt `version`, for that function's
 * reason; a kind that names no version comes back unchanged.
 */
export function withTargetVersion<C extends Command | RenderableCommand>(command: C, version: DocVersion): C {
  return targetVersionOf(command) === undefined ? command : { ...command, version };
}

/**
 * Which kinds {@link targetVersionOf} answers with a version for.
 *
 * Exported for the kernel to anchor against its `targets` axis, exactly as
 * {@link NamesASecondDocument} is anchored against `sources`. That tie lives in
 * `commandDeclarations.test.ts` and is a mutual assignability — this package
 * cannot import the kernel, so the half checkable here is only that the name is
 * a real kind, and saying so is what stopped the sibling above from spending a
 * range asserting nothing.
 */
export type NamesAnAnnotation =
  | 'removeAnnotation'
  | 'placeAnnotation'
  | 'reshapeAnnotation'
  | 'styleAnnotation'
  | 'editAnnotationText'
  | 'setAnnotationAuthor'
  // A MARK, burned in alone.
  | 'applyRedactionMark'
  // THE ONE MEMBER WHOSE INDEX IS NOT THE MARK IT CHANGES. A reply names the
  // annotation it ANSWERS, which is still a handle into this walk and still
  // stale the moment the document moves — the staleness question is about what
  // the index points at, never about what the command then does to it.
  | 'replyToAnnotation';
const _thatNameIsACommandKind: NamesAnAnnotation extends CommandKind ? true : never = true;

/**
 * Which kinds {@link targetVersionOf} answers for on the WIDGET walk.
 *
 * **A second type rather than a member of {@link NamesAnAnnotation}**, and the
 * seam's own note is why: `CommandTargets`' value names *what* is named, not the
 * mechanism for checking it, so a form field gets its own member and its own
 * refusal. Folding it into the annotation name would make the two indexes read
 * as one index space — which is precisely the confusion the disjoint walks
 * make possible.
 *
 * Anchored the same way, in `commandDeclarations.test.ts`, and against the
 * union of both: this package cannot import the kernel, so the half checkable
 * here is only that the name is a real kind.
 */
export type NamesAFormField =
  | 'fillFormField'
  // A RESET names the button pressed, whose action says which fields (the owner's F7).
  | 'resetForm'
  // A SHOW OR HIDE names the button pressed, for the reset's reason.
  | 'showHideFields'
  | 'deleteFormFields'
  | 'editFormFields'
  | 'duplicateFormField'
  // A TAB ORDER a person gave names its fields by their place in the widget walk (ADR-0226 Decision 15), and a row or
  // column order is composed against the same walk, so every tab order carries the version it was read at.
  | 'setTabOrder'
  // A FLATTEN OF THE SELECTED FIELDS names them by their places in the walk (ADR-0226 Decision 16).
  | 'flattenFormFields';
const _theFieldNameIsACommandKind: NamesAFormField extends CommandKind ? true : never = true;

/**
 * Which kinds {@link targetVersionOf} answers for on the PAGE-OBJECT walk.
 *
 * A **third** type rather than a member of either above, for
 * {@link NamesAFormField}'s reason one walk further out — and here the reason
 * is stronger than it was there, because this walk is a different **engine's**.
 * An annotation index and a widget index are two of MuPDF's walks; a page-object
 * index is PDFium's, and the two engines do not number a page the same way.
 * Folding this into either name would make three index spaces read as one, which
 * is exactly what a caller must never be able to assume.
 *
 * Anchored the same way, in `commandDeclarations.test.ts`, against the union of
 * all three: this package cannot import the kernel, so the half checkable here
 * is only that the name is a real kind.
 *
 * ## The walk is PDFium's page objects
 *
 * Numbered by `FPDFPage_GetObject`, which is what makes them one index space and therefore one member of
 * `CommandTargets`. Edit object's drawn command names a picture, a shape or a group in it (ADR-0264); the rest name text.
 */
export type NamesATextObject =
  | 'replaceTextObject'
  | 'editTextBlock'
  // PDFium's page object indices too: the writer is MuPDF, the names are the reading's (ADR-0176's correction).
  | 'editTextOperators'
  // The same walk's index, and the writer finds the object by kind and ordinal (ADR-0264 Decision 2).
  | 'editDrawnObject';
const _theObjectNameIsACommandKind: NamesATextObject extends CommandKind ? true : never = true;

/**
 * Which kinds {@link targetVersionOf} answers for on the PAGE TREE.
 *
 * A **fourth** type rather than a member of any above, for {@link NamesAFormField}'s
 * reason: a page index is a position in the page tree, and folding it into an
 * annotation, widget or page-object name would make four index spaces read as one.
 * Added 2026-09-14 by ADR-0062's correction, when `replacePage`'s index was found to
 * point into this document's tree at a version.
 */
export type NamesAPage = 'replacePage' | 'importPageAsLayer';
const _thePageNameIsACommandKind: NamesAPage extends CommandKind ? true : never = true;

/**
 * Which kinds {@link targetVersionOf} answers for on a page's LINKS (ADR-0212).
 *
 * A **fifth** type for {@link NamesAFormField}'s reason: a link's position is read from `getLinks()`, which is a different list
 * from the annotation walk (a page carrying links answers zero annotations for them), so folding it into an annotation name would
 * make two index spaces read as one.
 */
export type NamesALink = 'setLinkOutline' | 'editLink';
const _theLinkNameIsACommandKind: NamesALink extends CommandKind ? true : never = true;
