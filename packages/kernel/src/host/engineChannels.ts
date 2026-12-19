import {
  type CommandKind,
  type CommandOfKind,
  accessibilitySpotsSchema,
  certificationLevelSchema,
  listedAnnotationSchema,
  displayBoxSchema,
  documentFontSchema,
  MAX_FONT_FAMILIES,
  DOCUMENT_ACCESS_VALUES,
  DOCUMENT_PASSWORD_MAX_CHARS,
  FLAT_FIELD_KINDS,
  MAX_CALCULATED_NAME,
  MAX_CALCULATED_PRIORS,
  MAX_CALCULATED_TEXT,
  MAX_MERGE_DOCUMENTS,
  addAnnotationSchema,
  textRewriteSchema,
  pageSetSchema,
  placeImageSchema,
  placeSignatureMarkSchema,
  placeSignaturePictureSchema,
  deleteFormFieldsSchema,
  fieldFillSchema,
  MAX_ANNOTATION_TEXT,
  MAX_ANNOTATION_DATA_BYTES,
  MAX_REMOVED_ANNOTATIONS,
  fillFormFieldSchema,
  resetFormSchema,
  resetWholeFormSchema,
  showHideFieldsSchema,
  flattenFormFieldsSchema,
  setDocumentProtectionSchema,
  applyRedactionsSchema,
  applyRedactionMarkSchema,
  markMatchesForRedactionSchema,
  sanitizeDocumentSchema,
  setDocumentInformationSchema,
  documentInformationSchema,
  addLinkSchema,
  setLinkOutlineSchema,
  editLinkSchema,
  linkOutlineSchema,
  annotationRectSchema,
  MAX_BLANK_PAGES,
  PAGE_ADJUSTMENTS,
  PAGE_ADJUSTMENT_OUTCOMES,
  encodedFormDataFormatSchema,
  actionFieldsSchema,
  formDataImportFormatSchema,
  annotationDataFormatSchema,
  annotationImportReportSchema,
  fieldFormatSchema,
  fieldLookSchema,
  fieldRangeSchema,
  listedFieldActionsSchema,
  formFieldKindSchema,
  importFormDataSchema,
  importAnnotationsSchema,
  editTextOperatorsSchema,
  editDrawnObjectSchema,
  type AnswerRoute,
  channel,
  fileAnswered,
  fileRequested,
  fileRequestedAndAnswered,
  WORD_MODES,
  outputNameSchema,
  cropPagesSchema,
  setPageTransitionSchema,
  deletePagesSchema,
  duplicatePageSchema,
  insertBlankPageSchema,
  mergeDocumentSchema,
  movePageSchema,
  ocrLanguagesSchema,
  PAGE_IMAGE_FORMATS,
  PROTECTION_TERMS_MAX,
  placeAnnotationSchema,
  reshapeAnnotationSchema,
  styleAnnotationSchema,
  editAnnotationTextSchema,
  setAnnotationAuthorSchema,
  annotationAuthorSchema,
  replyToAnnotationSchema,
  removeAnnotationSchema,
  replacePageSchema,
  importPageAsLayerSchema,
  deskewPagesSchema,
  enhancePagesSchema,
  straightenScansSchema,
  resizePagesSchema,
  rotatePagesSchema,
  setLayerVisibilitySchema,
  swapPagesSchema,
  watermarkPagesSchema,
  watermarkPictureSchema,
  restyleWatermarkPictureSchema,
  headerFooterPagesSchema,
  batesNumberPagesSchema,
  removePageMarksSchema,
  pageMarksSchema,
  setPageBackgroundSchema,
  createFormFieldSchema,
  duplicateFormFieldSchema,
  editFormFieldsSchema,
  formFieldHandleSchema,
  formFieldReadSchema,
  buttonStepsSchema,
  importSkippedSchema,
  MAX_IMPORT_SKIPS,
  MAX_IMPORT_SKIP_NAME,
  MAX_READ_FIELDS,
  setTabOrderSchema,
  ocrPageSchema,
  generateTocSchema,
  drawableSignatureSchema,
  signDocumentSchema,
  signaturePlacementSchema,
  drawnBoxesShape,
  embeddableImageTypeSchema,
  formPathSchema,
  formsLeftOutSchema,
  MAX_FORM_PLACEMENTS,
} from '@monstera/contract/host';
import { z } from 'zod';

import { HUMAN_CHECKS } from '../accessibilityRules.js';
import type { CommandPrior } from '../commandLog.js';
import { type DeclaredCommands, declaredCommands } from '../commandDeclarations.js';
import type { KindsRoutedTo } from '../commandRouting.js';
import { COPY_STANDINGS } from '../openCopy.js';
import type { PlaceholderRequest } from '../signatureHole.js';
import { CLIP_IDENTITY_PATTERN, TEXT_CLIP_RANGES_MAX, TEXT_CLIPS_MAX } from '../textClipRanges.js';
import { CLIP_IDENTITY_LENGTH } from '../textOperators.js';
import { TEXT_FACE_FONTS_MAX, TEXT_FACE_NAME_MAX, TEXT_FACE_RANGES_MAX } from '../textFaceRanges.js';
import {
  BLOCK_FACE_CANDIDATES_MAX,
  BLOCK_FACE_FAMILY_MAX,
  BLOCK_FACE_FONTS_MAX,
  BLOCK_FACE_RUNS_MAX,
  BLOCK_FACE_TEXT_MAX,
  FACE_STYLES,
} from '../blockFaceAnswer.js';
import { LETTERS_FILE_MAX_BYTES } from '../textLetters.js';
import { PAGE_TEXT_READS } from '../textStructure.js';
import { PROBE_CODE_MAX_CHARS, PROBE_CODE_PATTERN } from './containment.js';
import { pageRunsSchema } from './pageRunsWire.js';

/** The most writer defects one answer carries, and the longest each may be: enough to name what differed and where. */
export const MAX_WRITER_NOTES = 8;
export const MAX_WRITER_NOTE = 400;

/** What a text edit's host answers beside its boxes. Kernel-only: the renderer is told nothing of it. */
export const writerNotesShape = {
  /**
   * Writer defects a kept write's own checks found (ADR-0270), for the diagnostics log: a few, each a short line of our
   * words and numbers. Bounded so a host that found many cannot fill the frame; the proof counts the same checks at 0.
   */
  noted: z.array(z.string().max(MAX_WRITER_NOTE)).max(MAX_WRITER_NOTES),
};

/**
 * The engine host's channels (ADR-0023 Decision 11).
 *
 * ## Why these are declared HERE and not in `packages/contract`
 *
 * `engine/capture` **answers with prior state**, and
 * `packages/contract/src/commands.ts` states in its own header why a schema for
 * that cannot live beside the renderer's channels: *"Inverses are deliberately
 * absent from this file. They stay kernel-only: they carry structural prior
 * state the renderer must not see, and a renderer-supplied inverse would let the
 * UI dictate undo."* `packages/ui` imports `packages/contract`; it may not
 * import this package, and that is a red build rather than a convention.
 *
 * So the *discipline* is shared and the *declaration* sits where its schemas may
 * live — `channel()` from the contract package, one declaration, validated in
 * the same `wrapHandler` everything else goes through.
 * `ARCHITECTURE.md` §5 carries the amendment.
 *
 * ## The session is a STRING here, and that is 10b
 *
 * The host mints and owns session identity; main holds an opaque handle it
 * cannot dereference. A branded `MupdfSession` never crosses — it could not,
 * being a token whose meaning is membership of an adapter's `WeakMap` in one
 * process. What crosses is the id that adapter recorded beside it.
 *
 * ## The lifecycle channels exchange FILES, and only ONE direction carries a path
 *
 * `open`, `serialise` and `close` move document images through the two handed
 * directories rather than through the pipe (Decision 7's verb split, measured).
 * The asymmetry below is the whole security content of that:
 *
 * - **main → host may carry a path.** Main created those directories and wrote
 *   their DACLs, so it is naming something it granted. The string is an
 *   address; the *capability* is the ACE, and the host reaches nothing by being
 *   told a name it was not granted.
 * - **host → main carries no path, and no component of one.** A compromised
 *   host that could name the file main reads back would have main open an
 *   arbitrary path and treat the bytes as the user's document. So main mints
 *   the output file name in the **request**, and the answer carries a byte
 *   count. Nothing this side joins to a directory came from the peer (B5).
 *
 * That is why `serialise` takes `into` rather than returning a name, which is
 * the shape a first implementation reaches for.
 *
 * ## Why the pair is PER SESSION, and the reason is lifetime rather than isolation
 *
 * Stated precisely because the obvious reading is wrong and would be believed.
 * There is **one host per engine** (Decision 9c), not one per document, and
 * every session's directories are granted to the same container SID — so
 * per-session directories do **not** isolate one document's snapshot from a
 * host compromised while parsing another. They cannot; that would need a
 * container per session, which is not this design.
 *
 * What they buy is that a snapshot's lifetime is the **session's** rather than
 * the host's. A host outlives every document that passes through it, so a pair
 * handed at host creation would accumulate a copy of every document the user
 * had opened, readable by the host, until the app exited.
 */

/** How long a session handle may be. Bounded for the reason a correlation id is:
 * an unbounded id is a peer deciding how many bytes of our frame it spends. */
export const ENGINE_SESSION_ID_MAX_CHARS = 64;

/**
 * How many pages one geometry read may name.
 *
 * The same argument `MAX_RANGE_BYTES` makes: any constant satisfies L11, so the
 * only real constraint is the lower one — it must sit above what a working
 * renderer actually asks for. A viewer asks about the pages it is drawing, and
 * a window of 512 is far above any plausible one; the value exists so that
 * *the whole document* is not a request a peer can make.
 *
 * **The trigger, so this is a number with an expiry rather than a guess:** the
 * first surface that legitimately needs more than this in one read — a thumbnail
 * strip over a long document is the obvious candidate — is the evidence the
 * bound is wrong, and the fix is a measurement of what that surface draws.
 */
export const ENGINE_GEOMETRY_MAX_PAGES = 512;

/**
 * How large one page's structured-text payload may be.
 *
 * **The host is hostile by invariant 25's own premise**, so an unbounded string
 * here is a peer choosing how many bytes of our frame it spends — the argument
 * `ENGINE_SESSION_ID_MAX_CHARS` already makes, applied to the one payload on
 * this contract whose size follows a document's content.
 *
 * 8 MB against a measured page. `scripts/research/textRetention.mjs` reads a
 * dense 50-line page at roughly 8 KB of JSON, so this is three orders of
 * magnitude above the shape it was measured on — the lower bound is the real
 * constraint, exactly as it is for `MAX_RANGE_BYTES`, because a bound that
 * refuses a page a working viewer must render stops being a guard.
 *
 * **The trigger:** the first page refused by this is the evidence the bound is
 * wrong, and the fix is a measurement of what such a page contains — not a
 * larger round number.
 */
export const ENGINE_PAGE_TEXT_MAX_BYTES = 8 * 1024 * 1024;

/**
 * How many links one page may report.
 *
 * A COUNT rather than a byte size, because links cross as a declared shape and
 * each one is bounded by its own schema — so the only unbounded axis is how
 * many there are.
 *
 * {@link ENGINE_DESTINATIONS_MAX}' derivation: the answer ceiling over {@link SMALLEST_LINK_BYTES} and a comma,
 * rounded down to a hundred (ADR-0130 Decision 3). It was 4,096 and the answer was refused whole past it, so the page's
 * every link was unreadable (JOURNAL, *No document-size refusals*, table A row 7); the renderer reads them in parts.
 */
export const ENGINE_PAGE_LINKS_MAX = 68_700;
/**
 * The fewest bytes one link serialises to on this wire. Measured by `engineChannels.test.ts`: 67 until ADR-0212 gave every
 * link a required `outline` (the shortest value, `none`, adds 17), which moved {@link ENGINE_PAGE_LINKS_MAX} from 123,300;
 * 84 until ADR-0249 gave every link its `rect` in PDF user space (37 more), which moved it from 98,600.
 */
export const SMALLEST_LINK_BYTES = 121;

/**
 * How many filled shapes one page's `engine/page-fills` answer may carry. The host is hostile by
 * invariant 25's premise, so a page claiming a million shapes is a peer spending our frame; the
 * reader stops collecting here, so a real page past it answers its first shapes rather than being
 * refused. Declared HERE, beside the schema, because this file loads in `main` and the reader loads
 * the engine — the bound may not travel the other way.
 */
export const ENGINE_PAGE_FILLS_MAX = 4096;

/**
 * The bounds on one page's `engine/scan-tables` answer (ADR-0233): tables, cells across them, and characters in one line
 * of a cell. A page is a sheet of paper; past these the reader answers its first tables whole rather than being refused.
 * Declared here, beside the schema, for {@link ENGINE_PAGE_FILLS_MAX}'s reason.
 */
export const ENGINE_SCAN_TABLES_MAX = 64;
export const ENGINE_SCAN_TABLE_CELLS_MAX = 4096;
export const ENGINE_SCAN_TABLE_TEXT_MAX = 2048;
/** The lines one cell of a scanned table answers, at most. */
const ENGINE_SCAN_TABLE_CELL_LINES_MAX = 64;

/**
 * How many tokens one `engine/word-boxes` answer boxes (ADR-0137). A dense page holds a few thousand; the reader stops
 * boxing here and says so, and the tokens past it keep the estimate rather than the page being refused. Declared here
 * for {@link ENGINE_PAGE_FILLS_MAX}'s reason.
 */
export const ENGINE_WORD_BOXES_MAX = 16_384;

/**
 * How many lines one word-box answer carries: four times the text layer's 2,048, a bound only a crafted page reaches.
 * LITERALS, because this file loads the host's half of the contract and the text layer's bounds are in the renderer's
 * (`host.ts` keeps `channels.js` out of the host); `wordBoxes.test.ts` holds each to the text layer's own.
 */
export const ENGINE_WORD_BOXES_LINES_MAX = 8192;

/** A walked line's text, cut where the text layer cuts its own (1,024), so the two cut lines still pair and agree. */
export const ENGINE_WORD_LINE_MAX = 1024;

/**
 * How long a link's URI may be.
 *
 * The one string in this shape that a document controls, so it is the one that
 * needs a length. A real document DOES cross it — a tracking link runs past 2,048 —
 * so the reader shows a longer URI shortened (`shownName.ts`) rather than the
 * answer being refused, and nothing follows the shown text.
 */
export const ENGINE_LINK_URI_MAX = 2048;

/**
 * How long an address may be when a person follows its link (ADR-0167): sixteen times the shown bound, so a tracking
 * link is opened as the document holds it. Past this it is not opened at all, since an address cut short is another
 * address.
 */
export const ENGINE_LINK_ADDRESS_MAX = 32_768;

/**
 * How many recognised lines one page may answer with.
 *
 * Measured 2026-09-10 across the eleven-document corpus at 200 dpi: **5 to 54
 * lines** per page, the densest being a two-column HTML-engine export. Two
 * thousand is two orders of magnitude past that — a page whose image Tesseract
 * reads two thousand lines out of is a page of noise, and the bound's job is to
 * stop a hostile host claiming a hundred thousand rather than to characterise a
 * document.
 *
 * **The trigger:** the first real page refused by this is the evidence it is
 * wrong, and the fix is a measurement of what such a page contains.
 */
export const ENGINE_OCR_LINES_MAX = 2048;

/** How many words one recognised line may carry. Measured: the densest is 34. */
export const ENGINE_OCR_WORDS_PER_LINE_MAX = 512;

/**
 * How long one recognised line's text may be.
 *
 * A line is a line of a page, not a paragraph: the longest in the corpus is
 * under 120 characters. The bound is generous against a page set sideways, where
 * Tesseract's idea of a line is the long edge.
 */
export const ENGINE_OCR_LINE_TEXT_MAX = 4096;

/** How long one recognised word may be. A real word is short; noise is not. */
export const ENGINE_OCR_WORD_TEXT_MAX = 256;

/**
 * A recognised box, in PDF user space.
 *
 * `linkBoundsSchema`'s reason for existing, on a second noun: a hostile host can
 * send `Infinity` or `NaN` through JSON as easily as a coordinate, and a box
 * carrying either reaches the text layer's arithmetic. `z.number()` refuses both
 * — zod 4.4.3 rejects non-finite numbers by default.
 *
 * A TUPLE, matching `RecognisedWord['box']` exactly, so the handler needs no
 * cast to satisfy this schema and no reshaping to satisfy the type.
 */
const ocrBoxSchema = z.tuple([z.number(), z.number(), z.number(), z.number()]).readonly();

/** A colour `engine/block-faces` says a font's words are drawn in where they paint nothing (ADR-0289), each channel 0 to 255. */
const wordsInkSchema = z
  .object({ r: z.number().int().min(0).max(255), g: z.number().int().min(0).max(255), b: z.number().int().min(0).max(255) })
  .strict();

/** A face `engine/block-faces` names (`blockFaceAnswer.ts`' `FaceChoice`): a family, the weight and slant set, its styles. */
const faceChoiceSchema = z
  .object({
    family: z.string().min(1).max(BLOCK_FACE_FAMILY_MAX),
    weight: z.number().min(1).max(1000),
    italic: z.boolean(),
    styles: z.array(z.enum(FACE_STYLES)).max(FACE_STYLES.length).readonly(),
  })
  .strict();

/**
 * A link's rectangle, in the page's own units.
 *
 * A hostile host can send `Infinity` or `NaN` through JSON as easily as a
 * coordinate, and a rectangle carrying either reaches a renderer's layout
 * arithmetic — where it produces an element of infinite size rather than an
 * error anybody can trace. **`z.number()` refuses both**: zod 4.4.3 rejects
 * non-finite numbers by default, so the base schema is what carries this and
 * `.finite()` is a deprecated no-op. Stated because the property matters and
 * the modifier that used to advertise it is gone.
 */
const linkBoundsSchema = z
  .object({
    x0: z.number(),
    y0: z.number(),
    x1: z.number(),
    y1: z.number(),
  })
  .strict();

/**
 * How many outline entries one answer may carry, and how long a title may be.
 *
 * {@link ENGINE_ANNOTATIONS_MAX}' derivation: the answer ceiling over {@link SMALLEST_DESTINATION_BYTES} and a comma,
 * rounded down to a hundred, which no real outline reaches (ADR-0130 Decision 3). It was 4,096, and the walk cut a
 * longer outline in silence.
 *
 * The title length is generous for the same reason every bound here is: the
 * lower bound is the real constraint, and a heading of 512 characters is one a
 * panel truncates rather than one it refuses to show.
 */
export const ENGINE_DESTINATIONS_MAX = 239_600;
/** The fewest bytes one outline entry serialises to on this wire. Measured by `engineChannels.test.ts`. */
export const SMALLEST_DESTINATION_BYTES = 34;
export const ENGINE_DESTINATION_TITLE_MAX = 512;

/**
 * How many layers one answer may carry, and how long a name may be.
 *
 * {@link ENGINE_DESTINATIONS_MAX}' derivation: the answer ceiling over {@link SMALLEST_LAYER_BYTES} and a comma,
 * rounded down to a hundred (ADR-0130 Decision 3). It was 1,024, which a CAD export's layers pass, and the answer was
 * then refused whole (JOURNAL, *No document-size refusals*, table A row 6). A longer name is shown shortened
 * (`shownName.ts`) rather than refusing every other layer.
 */
export const ENGINE_LAYERS_MAX = 226_700;
/** The fewest bytes one layer serialises to on this wire. Measured by `engineChannels.test.ts`. */
export const SMALLEST_LAYER_BYTES = 36;
export const ENGINE_LAYER_NAME_MAX = 256;

/**
 * How many signatures one document may report, and how long each field is.
 *
 * A document with more signatures than this is one nothing downstream could
 * usefully show; the field bound is `MAX_SIGNATURE_FIELD`'s, from the other
 * side — a signature this build wrote cannot exceed it, and one it did not is
 * a stranger's string that must be bounded like every other.
 */
export const ENGINE_SIGNATURES_MAX = 256;
export const ENGINE_SIGNATURE_FIELD_MAX = 256;

/** One signature, verified, as it crosses from the host. */
const engineSignatureSchema = z
  .object({
    signer: z.string().max(ENGINE_SIGNATURE_FIELD_MAX),
    organisation: z.string().max(ENGINE_SIGNATURE_FIELD_MAX),
    reason: z.string().max(ENGINE_SIGNATURE_FIELD_MAX),
    location: z.string().max(ENGINE_SIGNATURE_FIELD_MAX),
    notBefore: z.string().max(ENGINE_SIGNATURE_FIELD_MAX),
    notAfter: z.string().max(ENGINE_SIGNATURE_FIELD_MAX),
    coversDocument: z.boolean(),
    coversWholeFile: z.boolean(),
    // WHERE THE SIGNED BYTES END (ADR-0291 Decision 7): a byte offset, so a count a file can hold.
    signedThrough: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  })
  .strict();

/** One optional-content group, as it crosses from the host. */
const engineLayerSchema = z
  .object({
    index: z.number().int().nonnegative(),
    name: z.string().max(ENGINE_LAYER_NAME_MAX),
    visible: z.boolean(),
  })
  .strict();

/**
 * How many duplicate page indices may cross in one answer.
 *
 * Larger than every other bound in this file, and the reason is the shape
 * rather than generosity: a scanned bundle of one repeated blank page is
 * duplicates all the way down, which is an ordinary document rather than a
 * hostile one. The renderer's own bound
 * (`MAX_DUPLICATE_PAGES` in `packages/contract`) is the same number for the
 * same reason, and the two are separate because this boundary is hostile by
 * invariant 25 while that one is not.
 */
export const ENGINE_DUPLICATE_PAGES_MAX = 4096;

/**
 * How many annotations one answer may list — a bound against a HOSTILE host, derived, and one no real document
 * reaches ([ADR-0130](../../../../docs/DECISIONS/0130-a-documents-size-never-refuses-an-action.md) Decision 3).
 *
 * It was 4,096, a guess about real documents, and a heavily reviewed document carries thousands of comments. What
 * stays is the most annotations an answer within `ENGINE_ANSWER_FILE_MAX_BYTES` (8 MiB, ADR-0125) could carry at the
 * smallest one serialises to, {@link SMALLEST_ANNOTATION_BYTES}, and a comma: the division, rounded down to a hundred.
 * The renderer receives the list in parts (`document.annotations`), so this is never what a panel shows. A literal
 * for `ENGINE_TEXT_OBJECTS_MAX`' reason, held to the division by `engineChannels.test.ts`. How much of a note one
 * entry carries is the contract's `MAX_ANNOTATION_CONTENTS`, inside the row both crossings take.
 */
export const ENGINE_ANNOTATIONS_MAX = 44_100;
/** The fewest bytes one annotation serialises to on this wire. Measured by `engineChannels.test.ts`. */
export const SMALLEST_ANNOTATION_BYTES = 189;

/**
 * How many form fields one answer may list, and how much of a value, name or option.
 *
 * {@link ENGINE_ANNOTATIONS_MAX}' derivation one noun along: a generated form pack carries fields in the thousands
 * and is ordinary, so the count is the hostile-host bound — the answer ceiling over
 * {@link SMALLEST_FORM_FIELD_BYTES} and a comma, rounded down to a hundred (ADR-0130 Decision 3).
 *
 * The text is a SLICE rather than a refusal for the note's reason — a value
 * longer than this is still a value, and refusing the field would hide it from
 * the list it belongs in.
 */
export const ENGINE_FORM_FIELDS_MAX = 33_200;
/**
 * The fewest bytes one form field serialises to on this wire. Measured by `engineChannels.test.ts`: 125 until the fill
 * rules joined the row (ADR-0226 Decision 4, 2026-10-10), 251 since, which halves the hostile-host bound above.
 */
export const SMALLEST_FORM_FIELD_BYTES = 251;
export const ENGINE_FORM_FIELD_TEXT_MAX = 512;
/** How many skipped fields an import's report names, and how much of each name: shown, so cut to what a row can hold. */
export const ENGINE_IMPORT_SKIPS_MAX = MAX_IMPORT_SKIPS;
export const ENGINE_IMPORT_SKIP_NAME_MAX = MAX_IMPORT_SKIP_NAME;
export const ENGINE_FORM_FIELD_OPTIONS_MAX = 512;
/** How many values one field may carry. The contract's bound, on this wire. */
export const ENGINE_FORM_FIELD_VALUES_MAX = 256;

/**
 * How many field candidates one page may propose, and how long a label may be.
 *
 * `MAX_FLAT_CANDIDATES`' number on this wire, and it is the create's bound
 * rather than a second opinion about it: a proposal a person accepts becomes
 * one `createFormField`, so a page that could propose more than that command
 * carries would offer something the accept could not send.
 */
export const ENGINE_FLAT_CANDIDATES_MAX = 256;
export const ENGINE_FLAT_LABEL_MAX = 128;

/**
 * How many barcodes one page may report, and how long one's text may be.
 *
 * The text bound is the most any symbology zxing-cpp reads can carry: a QR code of 7,089 digits.
 * `barcode.test.ts` writes that symbol and is refused one digit more, so a barcode is never cut
 * to fit the wire. The count is a page a person reads a list of, not a label sheet.
 */
export const ENGINE_BARCODES_MAX = 64;
export const ENGINE_BARCODE_TEXT_MAX = 7089;

/**
 * One annotation, as it crosses from the host: the contract's `listedAnnotationSchema`, the same row `main` hands
 * the renderer, so a key the reader lists is admitted at both crossings or refused at both (B3a). This was a copy
 * of that row until 2026-10-16, and the copy lacked two keys the renderer's had gained, so the host refused its
 * own answer for every document with marks (KKKKKKKK-1). `annotationsChannel.test.ts` crosses the real wire.
 */
const engineAnnotationSchema = listedAnnotationSchema;

/**
 * One AcroForm field's widget, as it crosses from the host.
 *
 * **`kind` is the contract's enum**, for `engineAnnotationSchema`'s reason and
 * with its history: the annotation name list was written down five times before
 * `commands.ts` was made to own it, and a sixth spelling here would be the same
 * defect one walk along.
 *
 * `on` is nullable rather than optional, and `rect` likewise, for
 * `engineDestinationSchema`'s reason — JSON cannot carry `undefined`, so an
 * optional property would make the wire spelling differ from the reader's.
 */
const engineFormFieldSchema = z
  .object({
    page: z.number().int().nonnegative(),
    /**
     * Its position in the WIDGET walk on that page, which shares no entries
     * with the annotation walk beside it — measured, seven widgets against zero
     * annotations on one page. It crosses for the annotation handle's reason: a
     * list nothing can point into is a list nothing can fill.
     */
    index: z.number().int().nonnegative(),
    kind: formFieldKindSchema,
    /** Not unique — a radio group is one field with several widgets. */
    name: z.string().max(ENGINE_FORM_FIELD_TEXT_MAX),
    /**
     * Empty for every button kind, by construction. See `formFields.ts`.
     *
     * A LIST, because a multi-select choice field's `/V` is an array — and
     * measured 2026-09-08, `getValue()` answers `""` for one, so the string
     * this replaced reported a field holding two options as holding none.
     */
    values: z
      .array(z.string().max(ENGINE_FORM_FIELD_TEXT_MAX))
      .max(ENGINE_FORM_FIELD_VALUES_MAX)
      .readonly(),
    /** Whether THIS widget is on, or null for a field with no on-state. */
    on: z.boolean().nullable(),
    options: z
      .array(z.string().max(ENGINE_FORM_FIELD_TEXT_MAX))
      .max(ENGINE_FORM_FIELD_OPTIONS_MAX)
      .readonly(),
    readOnly: z.boolean(),
    /** Whether a text field takes line breaks; false for every other kind. */
    multiline: z.boolean(),
    /** PDF user space, or null for a page that displays no region. */
    rect: annotationRectSchema.nullable(),
    /** Present and true where a value is a slice of a longer one, exactly optional for the annotation's `cut`. */
    cut: z.literal(true).exactOptional(),
    /** Present and true where the widget carries the Hidden flag (`/F` bit 2), for `cut`'s reason. */
    hidden: z.literal(true).exactOptional(),
    /** A push button's triggers that have actions (ADR-0259 Decision 4), present only on one that has any. */
    actions: listedFieldActionsSchema.exactOptional(),
    /** What filling it must respect (ADR-0226 Decision 4), from `fieldRules.ts`. Bounded scalars. */
    required: z.boolean(),
    maxLength: z.number().int().positive().nullable(),
    comb: z.boolean(),
    masked: z.boolean(),
    multiSelect: z.boolean(),
    editable: z.boolean(),
    calculated: z.boolean(),
    format: fieldFormatSchema.nullable(),
    /** Present only on a field that has one (ADR-0230), as `cut` is, so the smallest row and the bound it derives stay put. */
    range: fieldRangeSchema.exactOptional(),
    /** A radio option's own value (the owner's F9), present only on a radio widget, for `range`'s reason. */
    option: z.string().max(ENGINE_FORM_FIELD_TEXT_MAX).exactOptional(),
    /** A button whose action is Reset form (the owner's F7), present only on one, for `range`'s reason. */
    action: z.literal('reset').exactOptional(),
    /** How a dropdown or a list box is drawn (the owner's F1), present only on one, for `range`'s reason. */
    look: fieldLookSchema.exactOptional(),
    /** A signature field that holds a signature (the owner's F8), present only on one, for `range`'s reason. */
    signed: z.literal(true).exactOptional(),
  })
  .strict();

/** One group of identical pages, as it crosses from the host. */
const engineDuplicateGroupSchema = z
  .object({
    pages: z.array(z.number().int().nonnegative()).min(2).max(ENGINE_DUPLICATE_PAGES_MAX),
  })
  .strict();

/**
 * One outline entry, as it crosses from the host.
 *
 * `page` is **nullable rather than optional**, matching the reader: an entry
 * that resolves to no page is a real state — an external URI, or a destination
 * the document does not define — and it must reach a panel rather than be
 * dropped, because a gap in a table of contents is more confusing than an entry
 * that cannot be followed.
 *
 * Nullable and not optional because JSON cannot carry `undefined`: an optional
 * property would make the wire spelling differ from the reader's, with a
 * conversion at each end that nobody would remember.
 */
const engineDestinationSchema = z
  .object({
    title: z.string().max(ENGINE_DESTINATION_TITLE_MAX),
    page: z.number().int().nonnegative().nullable(),
    depth: z.number().int().nonnegative(),
  })
  .strict();

/**
 * One link, as it crosses from the host.
 *
 * A DISCRIMINATED UNION, so `{kind: 'internal', uri}` is unrepresentable rather
 * than merely unexpected — an internal link carries a page and an external one
 * carries a URI, and a shape with both optional would let a hostile host send
 * the pair and leave every reader to decide which to believe (B5).
 */
/** A fill's coordinate: finite by zod 4's own rule, and inside any page this build opens. */
const fillCoordinate = z.number().min(-1e7).max(1e7);
/** A colour channel, 0..1. */
const fillChannel = z.number().min(0).max(1);

/** How a link is outlined, as the host reports it (ADR-0212): one of the four a person may choose, or what the document brought. */
const engineLinkLook = {
  outline: z.union([linkOutlineSchema, z.literal('other')]),
  colour: z.tuple([fillChannel, fillChannel, fillChannel]).optional(),
};

const engineLinkSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('internal'),
      page: z.number().int().nonnegative(),
      bounds: linkBoundsSchema,
      // IN PDF USER SPACE, `editLink`'s frame (ADR-0249 Decision 4): `pageLinks.ts`' `LinkRect`.
      rect: linkBoundsSchema,
      ...engineLinkLook,
    })
    .strict(),
  z
    .object({
      kind: z.literal('external'),
      uri: z.string().max(ENGINE_LINK_URI_MAX),
      bounds: linkBoundsSchema,
      rect: linkBoundsSchema,
      ...engineLinkLook,
    })
    .strict(),
]);

export const sessionSchema = z.string().min(1).max(ENGINE_SESSION_ID_MAX_CHARS);

/**
 * Which clip each text object of a page is drawn through (`textClipRanges.ts`, ADR-0281): `engine/text-clips`' answer,
 * and the input the PDFium host's two run reads take, so the one shape is the one schema. A range names a clip the
 * answer lists, and runs forward.
 */
export const textClipRangesSchema = z
  .object({
    objects: z.number().int().nonnegative(),
    clips: z.array(z.string().length(CLIP_IDENTITY_LENGTH).regex(CLIP_IDENTITY_PATTERN)).max(TEXT_CLIPS_MAX),
    ranges: z
      .array(
        z
          .object({
            first: z.number().int().nonnegative(),
            last: z.number().int().nonnegative(),
            clip: z.number().int().nonnegative().max(TEXT_CLIPS_MAX - 1),
          })
          .strict()
          .refine((range) => range.last >= range.first, { message: 'a range cannot end before it starts' }),
      )
      .max(TEXT_CLIP_RANGES_MAX),
    truncated: z.boolean(),
  })
  .strict()
  .refine((answer) => answer.ranges.every((range) => range.clip < answer.clips.length), { message: 'a range names a clip the answer does not list' });

/**
 * One page's prior `/Rotate`, verbatim (ADR-0009 §3).
 *
 * `present: false` is a page that **inherited**, and its inverse is a delete
 * rather than a write — which is why absence is a case in the union rather than
 * a sentinel value. `raw` is the number as MuPDF stored it, unnormalised: §3
 * requires prior state restored verbatim, and a page carrying `45` is restored
 * to `45`.
 */
const priorRotationSchema = z.discriminatedUnion('present', [
  z.object({ present: z.literal(false) }).strict(),
  z.object({ present: z.literal(true), raw: z.number() }).strict(),
]);

const priorPageRotationSchema = z
  .object({ page: z.number().int().nonnegative(), prior: priorRotationSchema })
  .strict();

/**
 * A box as the document held it, verbatim.
 *
 * `priorRotationSchema`'s shape and its argument: absence is a case rather than
 * a sentinel, because a page that inherited its box is restored by deleting the
 * key and no value can express that. The numbers are **unnormalised** — §3 asks
 * for prior state restored verbatim, and a box written `[0 0 612 792]` comes
 * back the way it went in.
 */
const priorBoxSchema = z.discriminatedUnion('present', [
  z.object({ present: z.literal(false) }).strict(),
  z.object({ present: z.literal(true), raw: z.array(z.number()).readonly() }).strict(),
]);

const priorPageCropSchema = z
  .object({ page: z.number().int().nonnegative(), prior: priorBoxSchema })
  .strict();

/**
 * A page's `/Contents` **shape**, not its value.
 *
 * `wasArray` is not cosmetic: a bare stream reference and a one-element array
 * render identically and are two different documents, which is the same
 * argument absence gets above.
 */
const priorContentsSchema = z.discriminatedUnion('present', [
  z.object({ present: z.literal(false) }).strict(),
  z
    .object({
      present: z.literal(true),
      wasArray: z.boolean(),
      length: z.number().int().nonnegative(),
    })
    .strict(),
]);

const priorPageResizeSchema = z
  .object({
    page: z.number().int().nonnegative(),
    mediaBox: priorBoxSchema,
    cropBox: priorBoxSchema,
    contents: priorContentsSchema,
  })
  .strict();

/** A deskewed page's prior state: the wrap's shape, and no box. */
const priorPageDeskewSchema = z
  .object({
    page: z.number().int().nonnegative(),
    contents: priorContentsSchema,
  })
  .strict();

/**
 * One entry of a page's `/Trans` dictionary, typed by what it holds.
 *
 * The three members are the value kinds the format uses there, and they are
 * separated rather than carried as a string because restoring `/D 3` as the
 * name `/3` is a different dictionary that parses.
 */
const priorTransitionEntrySchema = z.discriminatedUnion('kind', [
  z.object({ key: z.string(), kind: z.literal('name'), value: z.string() }).strict(),
  z.object({ key: z.string(), kind: z.literal('number'), value: z.number() }).strict(),
  z.object({ key: z.string(), kind: z.literal('boolean'), value: z.boolean() }).strict(),
]);

const priorTransitionSchema = z.discriminatedUnion('present', [
  z.object({ present: z.literal(false) }).strict(),
  z
    .object({ present: z.literal(true), entries: z.array(priorTransitionEntrySchema).readonly() })
    .strict(),
]);

const priorPageTransitionSchema = z
  .object({ page: z.number().int().nonnegative(), prior: priorTransitionSchema })
  .strict();

/**
 * Prior state, tagged by the command kind it belongs to.
 *
 * The tag is not redundant with the request's own `command.kind`. A response is
 * validated on its own terms — the correlation id says which call it answers,
 * and nothing else about the request is in scope at the point the body is
 * parsed. A kernel that narrowed by the kind it *sent* would be trusting the
 * peer to have answered the question it was asked.
 *
 * ## THIS UNION CARRIED TWO OF NINE UNTIL 2026-09-07
 *
 * Measured, not reasoned: `engineChannels['engine/capture'].result.safeParse`
 * accepted a `rotatePages` prior and **refused** `swapPages` and `movePage`.
 * Seven of the nine invertible MuPDF commands had no member here, so on a real
 * engine host their capture answered a value the outbound validation rejected —
 * which `wrapHandler` turns into `internal` plus an incident, and the command
 * fails. Undo was not degraded; the command did not run.
 *
 * Nothing saw it because every case that drives this channel uses
 * `rotatePages`. That is NNN-1's shape exactly — a fixture SET that holds one
 * argument constant, where no individual case looks wrong — and the reason it
 * survived is that a member being absent and a member being unexercised produce
 * the same green.
 *
 * ## So the set is now tied to the declarations, in both directions
 *
 * {@link CaptureCoversEveryInvertibleKind} and its sibling below are the
 * mechanism. The tie is not just over the KINDS: {@link PriorPairs} pairs each
 * kind with `CommandPrior[K]`, so a member present with the wrong shape — the
 * version of this defect that reads as covered — is a compile error too. Both
 * are written here rather than in a test for `MupdfChannelCoversEveryRoutedKind`'s
 * reason: an omission should fail at the line that omitted it.
 */
const capturedPriorSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('setDocumentProtection'),
      /**
       * The protection the session stood with (ADR-0171 Decision 8). Its terms carry the passwords, so they are NAMED
       * as a credential: a capture answers through a file and an invert takes its params from one, and the transport
       * lifts every credential-named value into the frame (ADR-0171's correction of 2026-10-05). Main holds them beside
       * the log entry in memory and never in it. `PROTECTION_TERMS_MAX` is the contract's, so the frame bounds the same.
       */
      prior: z.discriminatedUnion('standing', [
        z
          .object({
            standing: z.literal('protected'),
            passwordTerms: z.string().min(1).max(PROTECTION_TERMS_MAX),
            userPassword: z.string().max(DOCUMENT_PASSWORD_MAX_CHARS).optional(),
          })
          .strict(),
        z.object({ standing: z.literal('unprotected') }).strict(),
      ]),
    })
    .strict(),
  z
    .object({
      kind: z.literal('rotatePages'),
      // `.readonly()` so the inferred wire type IS `CommandPrior['rotatePages']`
      // rather than a mutable neighbour of it. Without it the two differ only in
      // mutability, and every crossing needs a cast that reads as a formality
      // while being the only thing standing between them.
      prior: z.array(priorPageRotationSchema).readonly(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('setLayerVisibility'),
      /**
       * The layer's own visibility, as it was.
       *
       * **The state, not the negation of the command.** A command setting a
       * layer to the value it already had must invert to a no-op, and an
       * inverse derived as `!command.visible` flips it — which is why this
       * crosses at all rather than being recomputed on arrival.
       */
      prior: z
        .object({
          layer: z.number().int().nonnegative(),
          visible: z.boolean(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('movePage'),
      /**
       * Where the page was and where it went.
       *
       * The one prior here that is not state read off the document: a single
       * move has no prior structure to hold, because the tree it produces is a
       * function of the tree it started from and the two indices.
       */
      prior: z
        .object({
          from: z.number().int().nonnegative(),
          to: z.number().int().nonnegative(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('duplicatePage'),
      /** Where the copies landed, so the inverse removes those pages and not the originals. */
      // `.readonly()` so the inferred wire type IS `CommandPrior['duplicatePage']`, `rotatePages`' reason above.
      prior: z.object({ at: z.array(z.number().int().nonnegative()).min(1).readonly() }).strict(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('swapPages'),
      /** The pair, as validated against the document. A transposition is its own inverse. */
      prior: z
        .object({
          a: z.number().int().nonnegative(),
          b: z.number().int().nonnegative(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('insertBlankPage'),
      /** Where the new pages landed, and how many. */
      prior: z.object({ at: z.number().int().nonnegative(), count: z.number().int().min(1).max(MAX_BLANK_PAGES) }).strict(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('cropPages'),
      /**
       * Each page's own `/CropBox`, including its **absence**.
       *
       * `present: false` is a page that inherited, and its inverse is a delete —
       * the same §3 shape `priorRotationSchema` carries, and the same reason it
       * is a case in a union rather than a sentinel.
       */
      prior: z.array(priorPageCropSchema).readonly(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('resizePages'),
      /** Each page's two boxes and the SHAPE of its `/Contents`. */
      prior: z.array(priorPageResizeSchema).readonly(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('deskewPages'),
      /** The SHAPE of each page's `/Contents`, and nothing else — no box moved. */
      prior: z.array(priorPageDeskewSchema).readonly(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('setPageTransition'),
      /**
       * Each page's own `/Trans`, with **all** of its entries.
       *
       * A page may carry `/Dm`, `/M` or `/Di` from another producer, so an
       * inverse restoring only what this command writes would leave a document
       * neither the user nor the producer made.
       */
      prior: z.array(priorPageTransitionSchema).readonly(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('fillFormField'),
      /**
       * The value a field held, and **which widget puts it back**.
       *
       * The index is part of it because a radio group's inverse acts on a
       * different widget from the one the command named — measured, toggling
       * the second radio moves the field to it and turns the first off, so the
       * inverse of *select the second* is *select the first*.
       */
      prior: z
        .object({
          page: z.number().int().nonnegative(),
          index: z.number().int().nonnegative(),
          value: fieldFillSchema,
          /** Each calculated field's value before the fill (ADR-0226 Decision 6), restored exactly by the inverse. */
          calculated: z
            .array(
              z
                .object({ name: z.string().max(MAX_CALCULATED_NAME), text: z.string().max(MAX_CALCULATED_TEXT) })
                .strict(),
            )
            .max(MAX_CALCULATED_PRIORS)
            .readonly(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('editAnnotationText'),
      /**
       * What an annotation said, and which one to say it to again.
       *
       * The member above's shape on the annotation walk. **An empty string is a
       * value here**, not an absence: a mark that carried no text is restored
       * to carrying none, which is why the bound has no `min(1)` where the
       * drafts that CREATE a text-bearing annotation do.
       */
      prior: z
        .object({
          page: z.number().int().nonnegative(),
          index: z.number().int().nonnegative(),
          text: z.string().max(MAX_ANNOTATION_TEXT),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('setAnnotationAuthor'),
      /** Who a mark named, and which mark — the member above's shape with `/T` (ADR-0103). */
      prior: z
        .object({
          page: z.number().int().nonnegative(),
          index: z.number().int().nonnegative(),
          author: annotationAuthorSchema,
        })
        .strict(),
    })
    .strict(),
]);

/**
 * What a capture answers.
 *
 * `captured: false` is an **outcome, not a failure** (ADR-0009's 2026-08-19
 * decision): the bus answers it by taking a checkpoint and applying anyway. So
 * it travels in the result rather than in a failure code, and a `reason` is
 * required — a refusal nobody can explain is one nobody can act on.
 *
 * **It is also the ordinary outcome at scale, measured 2026-08-26** (ADR-0023,
 * Decision 10's correction): a select-all `rotatePages` inverse on this
 * project's stated 20,000-page extreme weighs 809,018 bytes absent and 969,018
 * present — three to four times the whole frame. So this branch is a live path,
 * not a defensive one.
 */
/** Prior state with its kind, as it crosses. */
export type CapturedPrior = z.infer<typeof capturedPriorSchema>;

/**
 * The MuPDF-routed kinds that declare an inverse.
 *
 * Derived, and 4c's rule says why that is the right direction here: the failure
 * feared is a kind arriving with no member above, which makes this set BIGGER.
 * A hand-kept list would have to be edited by whoever adds the tenth invertible
 * command, and forgetting is exactly what left seven of nine unrepresentable.
 */
type InvertibleMupdfKind = {
  [K in KindsRoutedTo<'mupdf'>]: DeclaredCommands[K]['invertible'] extends true ? K : never;
}[KindsRoutedTo<'mupdf'>];

/**
 * Each such kind paired with the prior the kernel actually captures for it.
 *
 * **The load-bearing half.** Tying the kinds alone would accept a member whose
 * `prior` is the wrong shape — which is the version of this defect that reads
 * as covered, because the union would have an entry for the kind and refuse
 * every value of it at run time.
 */
type PriorPairs = {
  [K in InvertibleMupdfKind]: { readonly kind: K; readonly prior: CommandPrior[K] };
}[InvertibleMupdfKind];

export type CaptureCoversEveryInvertibleKind = Covers<CapturedPrior, PriorPairs>;
export type CaptureExcludesEveryOtherKind = Excludes<PriorPairs, CapturedPrior>;

/**
 * Pairs a command kind with the prior state captured for it.
 *
 * ## The correlated-union limit, for the third time in one change
 *
 * `{ kind: command.kind, prior: captured.prior }` builds an object whose two
 * fields are each widened to a union independently — `{kind: A|B, prior: X|Y}`
 * — and that is not assignable to `{kind:A,prior:X} | {kind:B,prior:Y}`, which
 * is what the schema declares. The value is correct by construction and the
 * checker cannot see the correlation.
 *
 * It compiled while there was one command, because a union of one is its own
 * member. The second command surfaced it in three places at once:
 * `CommandLog.record`, `localMupdfExecution`'s dispatch, and here.
 *
 * **This is the one that got a constructor rather than a cast**, because it is
 * the one with more than one caller — the capture handler and the inverse it
 * sends back both build this pair. A function is where the claim can be stated
 * once and where a future caller inherits it, instead of copying a cast whose
 * reasoning lives in someone else's comment (B3a).
 */
export function taggedPrior<K extends CommandKind>(
  kind: K,
  prior: CommandPrior[K],
): CapturedPrior {
  return { kind, prior } as CapturedPrior;
}

/**
 * How long a capture's refusal may explain itself. The reasons are sentences this build writes (`formFields.ts`,
 * `documentSign.ts` and their siblings), a few hundred characters each; a bound is what makes the capture's answer
 * one whose size a schema can state at all (ADR-0125's walk found it unbounded on this field alone).
 */
export const ENGINE_CAPTURE_REASON_MAX = 1024;

const captureResultSchema = z.discriminatedUnion('captured', [
  z.object({ captured: z.literal(true), value: capturedPriorSchema }).strict(),
  z.object({ captured: z.literal(false), reason: z.string().min(1).max(ENGINE_CAPTURE_REASON_MAX) }).strict(),
]);

/**
 * The inverse travelling back to be applied.
 *
 * Carries its `kind` and nothing of the command, which is §3's rule in the
 * schema: an inverse that could see the intent could be computed *from* the
 * intent — rotate back by the same quarter turns — and that is the one
 * implementation §3 forbids, because a page that inherited its rotation is
 * restored by deleting the key and no amount of rotating backwards reaches that
 * state.
 */
const inverseSchema = capturedPriorSchema;

/**
 * The commands this host may be asked to run — **the MuPDF-routed ones, and
 * they are derived rather than listed**
 * ([ADR-0039](../../../../docs/DECISIONS/0039-a-byte-image-writer-round-trips-the-live-session.md)).
 *
 * ## Why the whole `commandSchema` stopped being right
 *
 * These two channels carried it while every command routed to MuPDF. With a
 * second writer of record, a `watermarkPages` arriving here would be a
 * well-formed command handed to `localMupdfExecution`, which would look up its
 * spec — the table holds every kind — and call pdf-lib's `apply` with a
 * **MuPDF session handle** as the document's bytes. That is not a crash at the
 * boundary; it is a native library handed a pointer where a byte array was
 * expected, inside the process invariant 25 assumes is hostile.
 *
 * The compiler found it: `CommandExecution<'mupdf'>` binds `K` to
 * `KindsRoutedTo<'mupdf'>`, so the handler stopped accepting the channel's own
 * payload. Narrowing the schema is what makes the two agree, rather than a cast
 * that would have made the error go away and the hazard stay.
 *
 * ## Derived, and this is the direction where derivation is right
 *
 * 4c's rule: derive from a set when the failure you fear makes that set
 * **bigger**. It does here — the danger is a command routed elsewhere being
 * accepted, which is a member arriving. A hand-kept list would have to be
 * edited by whoever adds the ninth command, and forgetting is the failure that
 * reopens exactly this hole.
 *
 * The filter reads `declaredCommands`, which is the routing table itself, so
 * this cannot disagree with what `CommandExecution` will accept.
 */
const mupdfCommandSchema = z.discriminatedUnion('kind', [
  rotatePagesSchema,
  setLayerVisibilitySchema,
  movePageSchema,
  deletePagesSchema,
  duplicatePageSchema,
  swapPagesSchema,
  insertBlankPageSchema,
  cropPagesSchema,
  setPageTransitionSchema,
  resizePagesSchema,
  deskewPagesSchema,
  // THE PAGE STAMPS, the MuPDF writer's since ADR-0235.
  watermarkPagesSchema,
  // A PICTURE (ADR-0300), the fifth asset-bearing kind, `.omit` for `placeImage`'s reason; and its look alone.
  watermarkPictureSchema.omit({ bytes: true }),
  restyleWatermarkPictureSchema,
  headerFooterPagesSchema,
  batesNumberPagesSchema,
  // ITS REMOVAL, the same writer's (ADR-0246).
  removePageMarksSchema,
  enhancePagesSchema,
  straightenScansSchema,
  mergeDocumentSchema,
  replacePageSchema,
  importPageAsLayerSchema,
  addAnnotationSchema,
  removeAnnotationSchema,
  placeAnnotationSchema,
  reshapeAnnotationSchema,
  // WITHOUT ITS IMAGE, and this is the only member that differs from the kernel's
  // own schema for its kind
  // ([ADR-0044](../../../../docs/DECISIONS/0044-an-image-reaches-the-engine-the-way-the-document-does.md)).
  // This wire is JSON — `client.ts` frames `JSON.stringify` and `runtime.ts`
  // parses it — so a `Uint8Array` arrives as an object of numeric keys and
  // `placeImageSchema`'s own `instanceof` refines it away. The bytes travel the
  // granted directory instead, named by `asset` on the call.
  //
  // `.omit` rather than a second schema written out, because two hand-kept
  // shapes for one command would be a second opinion about what that command is
  // (B3a) — and the derivation is in the direction 4c allows: a field added to
  // the payload arrives here on its own, and the one field removed is named.
  placeImageSchema.omit({ bytes: true }),
  // A PLACED SIGNATURE (ADR-0133): the typed or drawn look carries no asset and crosses as it is; the picture look is
  // the fourth asset-bearing kind, `.omit` for `placeImage`'s reason.
  placeSignatureMarkSchema,
  placeSignaturePictureSchema.omit({ bytes: true }),
  styleAnnotationSchema,
  editAnnotationTextSchema,
  setAnnotationAuthorSchema,
  replyToAnnotationSchema,
  addLinkSchema,
  setLinkOutlineSchema,
  editLinkSchema,
  fillFormFieldSchema,
  resetFormSchema,
  resetWholeFormSchema,
  showHideFieldsSchema,
  deleteFormFieldsSchema,
  flattenFormFieldsSchema,
  // CARRIES PASSWORDS ACROSS THIS PIPE, and that is ADR-0055's rule rather than
  // an exception to it: they reach the process that is holding the plaintext
  // anyway, which is the one place they can do the work.
  setDocumentProtectionSchema,
  applyRedactionsSchema,
  applyRedactionMarkSchema,
  markMatchesForRedactionSchema,
  sanitizeDocumentSchema,
  setDocumentInformationSchema,
  // THE SECOND ASSET-BEARING KIND, and `.omit` for `placeImage`'s reason: two
  // hand-kept shapes for one command would be a second opinion about what that
  // command is, and the derivation runs in the direction 4c allows — a field
  // added to the payload arrives here on its own, and the one removed is named.
  importFormDataSchema.omit({ bytes: true }),
  // THE THIRD, for the second's reason (ADR-0077).
  importAnnotationsSchema.omit({ bytes: true }),
  // A DRAWN OBJECT EDITED WHERE IT IS DRAWN (ADR-0264): a few numbers, framed like every intent of its size.
  editDrawnObjectSchema,
]);

/**
 * The MuPDF kinds whose intent can outgrow a frame, carried by `engine/apply-file` with their pre-read (ADR-0176's note
 * on Decision 2). DECLARED PER KIND, ADR-0138's rule: a kind is here because its schema was measured past the frame,
 * never because one message happened to be large, and a framed kind that grows still turns the request rule red.
 *
 * `editTextOperators` carries `editTextBlock`'s block wire, which ADR-0138 Decision 4 measured past the frame.
 */
// A UNION OF ONE, so it is read as every command channel's union is: by its options (`hostRoutes.test.ts`).
const mupdfFileCommandSchema = z.discriminatedUnion('kind', [editTextOperatorsSchema]);

/** The MuPDF kinds `engine/apply-file` carries. */
export const MUPDF_FILE_KINDS: ReadonlySet<string> = new Set<MupdfFileKind>(['editTextOperators']);
type MupdfFileKind = z.infer<typeof mupdfFileCommandSchema>['kind'];

// A FILE-ROUTED KIND IS UNDONE BY ITS CHECKPOINT, because `engine/capture` is framed and cannot carry it: main answers
// its capture without a round trip (`remoteEngine.ts`). A file-routed kind declared invertible is a compile error here,
// and the repair is a file-requested capture, never a quiet one.
const _fileRoutedKindsAreCheckpointed: (typeof declaredCommands)[MupdfFileKind]['invertible'] extends false ? true : never = true;

/** What travels in place of a command, once its asset has been taken out: by frame, or for a file-routed kind by file. */
export type MupdfWireCommand = z.infer<typeof mupdfCommandSchema> | z.infer<typeof mupdfFileCommandSchema>;

/** Whether a wire command is one `engine/apply-file` carries: the set above, read once. */
export function isFileRouted(command: MupdfWireCommand): command is z.infer<typeof mupdfFileCommandSchema> {
  return MUPDF_FILE_KINDS.has(command.kind);
}

/**
 * Splits a command into what crosses the wire and what does not.
 *
 * **The axis decides, not the kind.** `declaredCommands` is where a command
 * says whether it carries an asset, so this reads that rather than naming
 * `placeImage` — which would be a second opinion about a question the
 * declaration table owns, and one that agrees with it until somebody adds the
 * next image-carrying command.
 *
 * One function for both `engine/apply` and `engine/capture`, because a capture
 * carries the same command and has the same reason not to carry its bytes.
 */
export function splitAsset(command: CommandOfKind<KindsRoutedTo<'mupdf'>>): {
  readonly command: MupdfWireCommand;
  readonly asset: Uint8Array | undefined;
} {
  if (declaredCommands[command.kind].asset === 'none') {
    return { command, asset: undefined };
  }
  // A NARROWING, NOT A CAST. `CommandAsset<K>` admits `'bytes'` only for a kind
  // whose payload has `bytes`, so this cannot be false — and writing it as a
  // check means the day the axis gains a third member the compiler asks here
  // instead of a `Uint8Array` reaching `JSON.stringify` unremarked.
  if (!('bytes' in command)) {
    throw new Error(
      `"${command.kind}" declares an asset and carries no bytes to send. The declaration and the ` +
        `payload have diverged, which CommandAsset exists to make impossible.`,
    );
  }
  const { bytes, ...rest } = command;
  return { command: rest, asset: bytes };
}

/**
 * Which kinds declare an asset — **derived from the declaration table**, so a
 * command that starts carrying one appears here without anybody editing this.
 *
 * The alternative is a union written out, and it fails in 4c's dangerous
 * direction: the danger is a kind arriving, which a hand-kept list is blind to,
 * and the symptom would be an image silently reaching `JSON.stringify`.
 */
type AssetBearingKind = {
  [K in keyof typeof declaredCommands]: (typeof declaredCommands)[K]['asset'] extends 'none'
    ? never
    : K;
}[keyof typeof declaredCommands];

/**
 * Whether the command that arrived is one whose bytes were taken out.
 *
 * A type predicate, which is a claim — and both halves of this one come from
 * `declaredCommands`, the type from its `asset` fields and the answer from the
 * same fields at run time, so they cannot disagree with each other or with what
 * {@link splitAsset} decided on the other side of the pipe.
 */
function carriesAsset(
  command: MupdfWireCommand,
): command is Extract<MupdfWireCommand, { kind: AssetBearingKind }> {
  return declaredCommands[command.kind].asset !== 'none';
}

/**
 * Puts an asset back into the command it was taken out of — {@link splitAsset}
 * read backwards, on the host's side of the wire.
 *
 * @returns the whole command, or `undefined` when one that needs an asset
 *   arrived without its bytes. That is an OUTCOME rather than a throw because
 *   the handler answers it as `asset-missing`: the file main named is not in
 *   the directory this session reads, which is a defect on main's side, and a
 *   distinguishable answer is what stops the supervisor reading it as a sick
 *   host.
 */
export function joinAsset(
  command: MupdfWireCommand,
  asset: Uint8Array | undefined,
): CommandOfKind<KindsRoutedTo<'mupdf'>> | undefined {
  if (!carriesAsset(command)) {
    // AN ASSET FOR A COMMAND THAT DECLARED NONE is a peer contradicting the
    // declaration table, and this host's peer is main rather than the hostile
    // side — so it is our own defect and refused as one rather than ignored,
    // which would apply a command whose sender believed it carried bytes.
    return asset === undefined ? command : undefined;
  }
  if (asset === undefined) return undefined;
  return { ...command, bytes: asset };
}

/**
 * The list above is **exactly** `KindsRoutedTo<'mupdf'>`, checked in both
 * directions at compile time.
 *
 * ## Why a list and not a filter over `commandSchema.options`
 *
 * The derived version was written first and it needed two type assertions: zod
 * cannot see that a filtered `.options` is still non-empty and still
 * discriminated, and — the half that actually mattered — the filtered array's
 * element type stays the **whole** union, so the schema parsed correctly and
 * inferred a payload including commands the handler cannot run. A derivation
 * whose narrowing has to be re-stated by a cast is not a derivation; it is a
 * list with a cast in front of it.
 *
 * Written out, the inference is exact and there is no assertion anywhere. What
 * a list gives up is 4c's growth direction — nothing makes you add the ninth
 * MuPDF command here — and that is what this check buys back, more cheaply than
 * the filter did: an omission fails `Covers`, an extra fails `Excludes`, and
 * both are compile errors at the line rather than a refusal at runtime.
 *
 * `Covers` and `Excludes` are separate on purpose. One conditional checking
 * `A extends B ? B extends A ? …` would report a single failure and leave a
 * reader to work out which way round it went; two named aliases say whether a
 * kind is missing from this channel or present in it and routed elsewhere,
 * which are opposite repairs.
 *
 * A mutual `extends` constraint on one generic — `<A extends B, B extends A>` —
 * was the first spelling and TypeScript rejects it as a circular constraint.
 */
type Covers<Whole, Listed extends Whole> = Listed;
type Excludes<Listed, Whole extends Listed> = Whole;
// BOTH OF THE MuPDF HOST'S COMMAND CHANNELS, framed and file-requested: together they carry every kind routed here.
type ChannelKind = z.infer<typeof mupdfCommandSchema>['kind'] | MupdfFileKind;
// AND NO KIND ON BOTH: a file-routed kind on the framed union would be a kind with two routes.
const _noKindHasTwoRoutes: Extract<z.infer<typeof mupdfCommandSchema>['kind'], MupdfFileKind> extends never ? true : never = true;
export type MupdfChannelCoversEveryRoutedKind = Covers<ChannelKind, KindsRoutedTo<'mupdf'>>;
export type MupdfChannelExcludesEveryOtherKind = Excludes<ChannelKind, KindsRoutedTo<'mupdf'>>;

/**
 * The commands routed to pdf-lib, as `engine/applyPdfLib` carries them to the MuPDF host that runs them
 * ([ADR-0121](../../../../docs/DECISIONS/0121-main-never-holds-two-images.md) Decision 3). A list, for
 * {@link mupdfCommandSchema}'s reason, checked against the routing table in both directions below.
 *
 * No pdf-lib kind carries bytes, so this is the commands as they are (`_noPdfLibKindCarriesBytes` below).
 */
const pdfLibCommandSchema = z.discriminatedUnion('kind', [
  setPageBackgroundSchema,
  createFormFieldSchema,
  editFormFieldsSchema,
  duplicateFormFieldSchema,
  setTabOrderSchema,
  ocrPageSchema,
  generateTocSchema,
]);

/** A pdf-lib command as `engine/applyPdfLib` carries it. */
export type PdfLibWireCommand = z.infer<typeof pdfLibCommandSchema>;

type PdfLibChannelKind = PdfLibWireCommand['kind'];
export type PdfLibChannelCoversEveryRoutedKind = Covers<PdfLibChannelKind, KindsRoutedTo<'pdf-lib'>>;
export type PdfLibChannelExcludesEveryOtherKind = Excludes<PdfLibChannelKind, KindsRoutedTo<'pdf-lib'>>;

/**
 * NO pdf-lib KIND CARRIES BYTES, and this fails to compile the day one declares `asset: 'bytes'`: `engine/applyPdfLib`
 * then has no asset to carry them in, and this host route needs one again (`splitAsset`'s rule, as the MuPDF route
 * takes it). The last such kind was `insertImagePage`, removed 2026-10-17 (ADR-0044's correction); a channel field
 * kept for bytes nothing sends would be a door left open on a wire that a hostile host can read.
 */
const _noPdfLibKindCarriesBytes: Extract<AssetBearingKind, KindsRoutedTo<'pdf-lib'>> extends never ? true : never = true;

/**
 * The signing command as `engine/prepareSignature` carries it to the MuPDF host
 * ([ADR-0148](../../../../docs/DECISIONS/0148-signings-parse-runs-in-the-mupdf-host-and-main-keeps-only-the-key.md)).
 *
 * **No certificate and no passphrase, by the schema**: `signDocumentSchema` with both omitted, so a host cannot be
 * handed a key whatever main's code does. The picture of a visible signature travels without its bytes, for
 * `placeImage`'s reason: this wire is JSON, so they cross as an asset in the session's snapshot directory.
 */
const placeholderRequestSchema = signDocumentSchema
  .omit({ bytes: true, passphrase: true, appearance: true })
  .extend({
    appearance: signaturePlacementSchema
      .extend({
        mark: z.discriminatedUnion('kind', [
          ...drawableSignatureSchema.options,
          z.object({ kind: z.literal('image'), mediaType: embeddableImageTypeSchema }).strict(),
        ]),
      })
      .strict()
      .optional(),
  })
  .strict();

/** A placeholder request once its picture has been taken out. */
export type PlaceholderWireRequest = z.infer<typeof placeholderRequestSchema>;

/** {@link splitAsset} for a signature's picture: the request without its bytes, and the bytes. */
export function splitPlaceholderAsset(request: PlaceholderRequest): {
  readonly request: PlaceholderWireRequest;
  readonly asset: Uint8Array | undefined;
} {
  const { appearance, ...rest } = request;
  if (appearance === undefined) return { request: rest, asset: undefined };
  const { mark, ...where } = appearance;
  if (mark.kind !== 'image') return { request: { ...rest, appearance: { ...where, mark } }, asset: undefined };
  const { bytes, ...picture } = mark;
  return { request: { ...rest, appearance: { ...where, mark: picture } }, asset: bytes };
}

/** {@link joinAsset} for a signature's picture: whole again, or `undefined` where the request and asset disagree. */
export function joinPlaceholderAsset(
  request: PlaceholderWireRequest,
  asset: Uint8Array | undefined,
): PlaceholderRequest | undefined {
  const { appearance, ...rest } = request;
  if (appearance === undefined) return asset === undefined ? rest : undefined;
  const { mark, ...where } = appearance;
  if (mark.kind !== 'image') return asset === undefined ? { ...rest, appearance: { ...where, mark } } : undefined;
  if (asset === undefined) return undefined;
  return { ...rest, appearance: { ...where, mark: { ...mark, bytes: asset } } };
}

/**
 * The refusals a hosted command can meet that a person can act on, by the code each crosses the pipe as. A throw
 * crossing the boundary becomes `internal` with its diagnostic withheld, so each is returned under its own code and
 * main rethrows the class its outcomes are chosen by (`documentCommands.insertImage`, `documentCommands.sign`).
 * `hostRefusals.ts` is the one table both directions read.
 *
 * A picture past the pixel bound is any picture's: Insert image's, run in pdf-lib here since ADR-0121, and a visible
 * signature's. A picture its decoder refuses is Insert image's (`ImageDecodeRefused`, thrown around the decode alone);
 * without its own code it crossed as `apply-failed`, which is every defect's code too.
 */
export const PICTURE_REFUSALS = ['picture-too-many-pixels', 'picture-unreadable'] as const;

/**
 * A change to a form field's refusals (ADR-0193), one wire code per reason: `field-edit-` and the reason. They are
 * the answers of `engine/applyPdfLib` alone, since the three commands are pdf-lib's.
 */
export const FIELD_EDIT_REFUSALS = [
  'field-edit-not-found',
  'field-edit-name-taken',
  'field-edit-name-parent',
  'field-edit-options-count',
  'field-edit-options-duplicate',
  'field-edit-options-radio-labels',
  'field-edit-duplicate-radio',
  'field-edit-duplicate-signature',
  'field-edit-encrypted',
  'field-edit-comb-without-length',
  'field-edit-comb-excludes',
  'field-edit-family-kind',
  'field-edit-style-kind',
] as const;

/**
 * A protected document whose protection a pdf-lib command cannot write again, because the password people open it with is
 * not known here (ADR-0220). Any command that runs on a protected document's readable copy can meet it, so it travels
 * with the picture's refusal on both channels that do.
 */
export const PROTECTION_REFUSALS = ['protection-not-reproducible'] as const;

/**
 * {@link PICTURE_REFUSALS}, and the one only a signature meets: its appearance's picture would not decode. A protected
 * document is signed under its own key (ADR-0227), not refused.
 */
export const PLACEHOLDER_REFUSALS = ['signature-picture-unreadable', ...PICTURE_REFUSALS] as const;

/**
 * How long a handed path may be.
 *
 * Bounded because every field on this wire is, not because a long path is the
 * hazard here — these travel main → host, and main composed them. `\\?\`-form
 * Windows paths exceed `MAX_PATH`, so the bound is well clear of 260 rather
 * than at it.
 */
export const ENGINE_PATH_MAX_CHARS = 1024;

/**
 * The file name main asks the host to write into — declared in the contract's host protocol since ADR-0125, because
 * the request envelope names one too, and re-exported here for every channel that takes one.
 */
export { outputNameSchema };

const pathSchema = z.string().min(1).max(ENGINE_PATH_MAX_CHARS);

/**
 * A user's document password, travelling main → host on `engine/open`
 * ([ADR-0055](../../../../docs/DECISIONS/0055-a-password-crosses-into-the-host-and-unlocking-is-an-open.md)).
 *
 * **Unconstrained in its characters, and bounded in length.** Every other
 * string on this wire is an allowlist because main composed it; this one is
 * typed by a person, and a charset rule here would refuse a legitimate password
 * for looking unusual. What a password can do to this process is nothing — it
 * reaches `pdf_authenticate_password`, which hashes it — so the bound exists
 * for the reason every bound on this wire exists, which is that the frame is
 * sized.
 *
 * The bound is `DOCUMENT_PASSWORD_MAX_CHARS`, from `@monstera/contract`, which
 * is also what `document.unlock` uses. Two bounds for one value is the pair
 * that disagrees the day one is raised, with the failure landing as a frame
 * error in the middle of somebody typing (B3a).
 */
export const documentPasswordSchema = z.string().max(DOCUMENT_PASSWORD_MAX_CHARS);

/**
 * How many keys one `engine/open` may carry: the password a document was opened with and one per protect that set a
 * user password in its session, distinct.
 *
 * **Sized to the frame.** Every request must fit one 262,144-byte frame, and a key at its 512-character bound costs
 * about 3,100 bytes of JSON at worst, every character escaped: 256 keys measured 800,796 bytes against that frame
 * (`hostRoutes.test.ts`, 2026-10-05), and 64 leave room for the rest of the request. Main offers the key the document
 * opens with and the newest others up to this; a person would have to protect one document with more than 63 different
 * passwords in one sitting for an old copy's key to go unoffered.
 */
export const ENGINE_OPEN_KEYS_MAX = 64;

/**
 * One attempt's outcome, exactly as `containment.ts` defines it.
 *
 * The code's bound and charset are imported rather than restated: the host
 * composes with `probeCode` and this validates the same rule, so there is no
 * pair of spellings that can drift into a host producing codes its own channel
 * refuses (B3a).
 */
const probeCodeSchema = z.string().min(1).max(PROBE_CODE_MAX_CHARS).regex(PROBE_CODE_PATTERN);

const probeOutcomeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('read'), bytes: z.number().int().nonnegative() }).strict(),
  z.object({ kind: z.literal('refused'), code: probeCodeSchema }).strict(),
  z.object({ kind: z.literal('absent'), code: probeCodeSchema }).strict(),
  z.object({ kind: z.literal('error'), code: probeCodeSchema }).strict(),
]);

/**
 * How a WRITER SHAPE looks on the wire — everything about a host's protocol
 * that is decided by `writerShapes` rather than by which library is behind it
 * ([ADR-0048](../../../../docs/DECISIONS/0048-what-a-second-engine-host-owes-and-what-it-holds.md),
 * as corrected 2026-09-09).
 *
 * ## Why this is one object and not six parameters
 *
 * The first attempt spread these across `CoreChannelSchemas` beside the command
 * union, and that spelling said the differences are each engine's — which is
 * exactly what the correction found to be false. They are `byte-image`'s and
 * `live-session`'s, and there are two of them: {@link liveSessionWire} and
 * {@link byteImageWire}. A third engine of either shape takes the matching
 * constant and supplies only its commands, which is what makes *one host body,
 * parameterised by engine* a claim about a parameter rather than about a set of
 * parallel ones.
 */
export interface WireShape<
  TOpen extends z.ZodRawShape,
  TOpenFailure extends readonly string[],
  TOpened extends z.ZodRawShape,
  TRead extends z.ZodRawShape,
  TWrite extends z.ZodRawShape,
  TWrote extends z.ZodType,
  TTransferFailure extends readonly string[],
  TApplyFailure extends readonly string[] = readonly [],
  TInvertFailure extends readonly string[] = readonly [],
> {
  /**
   * What `engine/invert` can refuse with beyond the transfer failures, {@link applyFailures}' rule from the other side:
   * an undo that regenerates a page writes the prior's text back and reads it back as an edit does, so it can meet a
   * font that does not carry what it wrote. Declared where an engine's invert can produce it and nowhere else.
   */
  readonly invertFailures?: TInvertFailure;
  /**
   * What `engine/apply` ALONE can refuse with, beyond the transfer failures.
   *
   * A refusal only an apply can produce belongs on the apply and nowhere else:
   * listed with the transfer failures, it would be declared on capture and
   * invert too, which cannot produce it — a failure on a wire with nothing
   * behind it, which is what ADR-0048 refuses one channel up. PDFium's
   * `text-not-writable` (ADR-0096) is the first; the generic wires carry none,
   * and an engine's own channel set adds its own.
   */
  readonly applyFailures?: TApplyFailure;
  /**
   * What `engine/open` carries beyond the two granted directories.
   *
   * `{ snapshotName }` for a **live-session** engine: its open opens a
   * *document* and keeps the parse. Empty for a **byte-image** engine, whose
   * open registers the granted area and nothing else — at that moment there is
   * no document, and the area's lifetime is the host's rather than any
   * document's.
   */
  readonly open: TOpen;
  /**
   * What `engine/open` can fail with.
   *
   * `['open-failed']` for a live-session engine, which parses. **Empty** for a
   * byte-image one, which does not: registering an area the host was granted
   * has nothing in it that can go wrong, and declaring a failure it cannot
   * produce is what ADR-0048 refuses one channel up.
   */
  readonly openFailures: TOpenFailure;
  /**
   * What `engine/open` ANSWERS beyond the session id.
   *
   * `{ access }` for a live-session engine, which authenticated the document
   * and is the only thing that can say what the password bought — MuPDF's own
   * bitfield, `1` unencrypted, `2` user, `4` owner, `6` both. Empty for a
   * byte-image engine, whose open parsed nothing and has nothing to report.
   *
   * **Answered rather than asked for later**, and that is ADR-0055's
   * measurement rather than a preference: every MuPDF call that answers this
   * question is an authentication attempt, and an attempt that fails destroys
   * the session's key. The one moment it is safe to obtain is the open, so the
   * open is what carries it.
   */
  readonly opened: TOpened;
  /**
   * Where this engine READS the document image it is about to work on.
   *
   * Empty for a live-session engine, whose session *is* the parse it is
   * holding. `{ from: outputNameSchema }` for a byte-image engine, which holds
   * no parse between commands and is handed the bytes each time (ADR-0047).
   *
   * A NAME, never a place: the directory is the one this host's area granted.
   * So nothing here lets a caller point the host at a path it was not granted,
   * and Decision 2's containment property survives a decision about where a
   * parse lives.
   */
  readonly read: TRead;
  /**
   * Where this engine WRITES what a command produced.
   *
   * {@link read}'s sibling in the other direction, and empty for the same
   * reason: a live-session apply mutates the session and produces nothing to
   * write. `{ into: outputNameSchema }` for a byte-image engine, whose apply
   * answers new bytes.
   */
  readonly write: TWrite;
  /**
   * What a write ANSWERS — `engine/apply` and `engine/invert`'s result.
   *
   * `z.object({}).strict()` for a live-session engine; a byte count for a
   * byte-image one, which is `engine/serialise`'s own result schema and is not
   * a coincidence: a byte-image `engine/apply` **is** that channel's job and
   * this engine's apply in one call.
   *
   * `CommandExecution<W>` declared this asymmetry before any of it was built —
   * `apply` returns `Promise<ByteImage>` for a byte-image writer and
   * `Promise<void>` for a live-session one — so this is that sentence reaching
   * the wire rather than a new idea.
   */
  readonly wrote: TWrote;
  /**
   * What a call that names a **transfer** can fail with, beyond the codes every
   * host declares.
   *
   * Empty for a live-session engine: an apply against a parse the host is
   * holding can miss the session or the ADR-0044 asset, and both are already
   * declared. A byte-image engine adds two — the input image can be gone
   * (`asset-missing`, ours), and the engine can refuse the call against those
   * bytes (`engine-refused`, nobody's fault but not the host's health).
   *
   * **The second is the correction's own consequence.** Decision 3 put that
   * failure at `engine/open`; withdrawing it moves the failure to the call that
   * needed the engine, which is the moment it actually matters — a document the
   * viewer can display and PDFium cannot parse refuses one command rather than
   * being poisoned.
   */
  readonly transferFailures: TTransferFailure;
}

/**
 * The three schemas a core channel set cannot be built without, plus the wire
 * shape of the writer it serves.
 *
 * The three carry the engine's own **commands**, which is exactly what
 * `CommandExecution<W>` binds per writer. The fourth carries everything
 * `writerShapes` decides, and is one of two constants rather than a set of
 * fields.
 */
export interface CoreChannelSchemas<
  TCommand extends z.ZodType,
  TCapture extends z.ZodType,
  TInverse extends z.ZodType,
  TWire,
> {
  /** The union of commands routed to this engine. `mupdfCommandSchema`. */
  readonly command: TCommand;
  /** What a capture answers for those commands. */
  readonly capture: TCapture;
  /** The prior state an invert restores. */
  readonly inverse: TInverse;
  /** {@link liveSessionWire} or {@link byteImageWire}. */
  readonly wire: TWire;
  /**
   * How `engine/apply`'s and `engine/capture`'s params cross: `frame` where this engine's commands fit a frame at their
   * worst, `file` where they can outgrow one (ADR-0138). DECLARED per engine rather than derived from the union's size,
   * so a kind that grows past the frame on a framed engine turns `hostRoutes.test.ts` red instead of moving a route.
   */
  readonly commandRoute: AnswerRoute;
}

/**
 * The wire of a writer whose session is a parse the host holds.
 *
 * MuPDF's, and any future live-session engine's. Read it against
 * {@link byteImageWire} — the pair is the whole of what `writerShapes` decides
 * about a host's protocol, and the two being constants is what stops an engine
 * inventing a third arrangement.
 */
export const liveSessionWire = {
  open: {
    snapshotName: outputNameSchema,
    // EVERY KEY A COPY OF THE DOCUMENT MAY NEED, the one it opens with now first (ADR-0171 Decision 8): a checkpoint
    // a protect encrypted needs that protect's password once the protect is undone. Tried in order, each a fresh open
    // (ADR-0055), then no password. Empty for a document no password opened or set. Required, ADR-0069's rule.
    keys: z.array(documentPasswordSchema).max(ENGINE_OPEN_KEYS_MAX).readonly(),
    // HOW THE DOCUMENT STANDS, which the copy may not say: a checkpoint encrypted by a protect since undone is the
    // document unprotected, so `unprotected` decrypts it in memory. `as-copied` keeps the copy's own encryption.
    standing: z.enum(COPY_STANDINGS),
  },
  openFailures: ['open-failed', 'needs-password', 'wrong-password'],
  opened: { access: z.literal(DOCUMENT_ACCESS_VALUES) },
  read: {},
  write: {},
  wrote: z.object({}).strict(),
  transferFailures: [],
} as const satisfies WireShape<
  z.ZodRawShape,
  readonly string[],
  z.ZodRawShape,
  z.ZodRawShape,
  z.ZodRawShape,
  z.ZodType,
  readonly string[]
>;

/**
 * The wire of a writer whose session is the document's bytes and the key that
 * opens them (ADR-0171's addendum).
 *
 * PDFium's, and any future byte-image engine's that runs in a host. Every call
 * names where its image is and carries its key; a write also names where its
 * result goes and answers how many bytes arrived.
 *
 * **`engine-refused` is where ADR-0048's withdrawn Decision 3 went.** That
 * decision put *this engine cannot read this document* at `engine/open`; main's
 * answer to a failed open is to poison the document, which is right for the
 * engine a document is read through and wrong for one only needed to edit. So
 * the failure belongs to the call that wanted the engine.
 */
export const byteImageWire = {
  open: {},
  openFailures: [],
  opened: {},
  // THE KEY TRAVELS WITH THE NAME (ADR-0171's addendum): a document opened with its password serialises to its own
  // encrypted form, and the host holds nothing between calls to open it with. REQUIRED and `null` for none, so a frame
  // that leaves it out is a compile error rather than a document opened without its key (ADR-0069's rule).
  read: { from: outputNameSchema, password: documentPasswordSchema.nullable() },
  write: { into: outputNameSchema },
  // AND WHAT IT DREW AS BOXES (ADR-0174): only the apply knows, so its answer carries them, capped and counted.
  wrote: z.object({ bytes: z.number().int().nonnegative(), ...drawnBoxesShape, ...writerNotesShape }).strict(),
  transferFailures: ['asset-missing', 'engine-refused'],
} as const satisfies WireShape<
  z.ZodRawShape,
  readonly string[],
  z.ZodRawShape,
  z.ZodRawShape,
  z.ZodRawShape,
  z.ZodType,
  readonly string[]
>;

/**
 * The three channels EVERY contained host owes: the containment probe, and a
 * granted area's open and close
 * ([ADR-0060](../../../../docs/DECISIONS/0060-an-imported-source-is-parsed-in-a-contained-host-that-holds-no-document.md)
 * Decision 3).
 *
 * ## Why these three are not only {@link coreEngineChannels}' any more
 *
 * They were built inside it, beside `apply`, `capture` and `invert`, while every
 * host was a writer. The compose host is not: it changes no open document, so it
 * is asked none of the three that carry a command union — and it still owes the
 * probe, because its verdict is about its own token, and the area, because a host
 * that took its directories per call is the shape §3 refuses for the redirection
 * reason `engine/open`'s comment gives.
 *
 * Nothing here reads a command schema. The probe's schemas are module-level, and
 * `open` and `close` take only the wire's open fields — so the writer factory
 * spreads this in, and a host that writes nothing calls it with
 * {@link byteImageWire}. One definition of each channel, whichever host asks.
 */
export function hostAreaChannels<
  TOpen extends z.ZodRawShape,
  const TOpenFailure extends readonly string[],
  TOpened extends z.ZodRawShape,
>(
  // THE WIRE'S OWN TYPE, narrowed to the open fields, rather than a hand-written
  // object: the failure tuple has to stay a literal so each host's `engine/open`
  // declares its own codes, and `WireShape` is where that tuple is already typed.
  wire: Pick<
    WireShape<TOpen, TOpenFailure, TOpened, z.ZodRawShape, z.ZodRawShape, z.ZodType, readonly string[]>,
    'open' | 'openFailures' | 'opened'
  >,
) {
  return {
    /**
     * ADR-0023 §5's startup check, and the ONE channel whose answer decides
     * whether this host is allowed to see a document at all.
     *
     * ## The request carries two paths and nothing else
     *
     * `classifyContainment` takes a request AND a report, and the request half
     * stays in main: `negative.readableBytes` is main's own reading taken
     * immediately before the ask, and `positive.origin` is main's knowledge of
     * which path it named. Neither crosses. So the host supplies
     * **observations** and main supplies **everything the observations are
     * judged against** — a host that wanted a `contained` verdict cannot reach
     * the inputs that produce one, which is the split `containment.ts`
     * describes as *measured inside, decided outside* expressed in the wire
     * shape rather than in a comment (B5).
     *
     * ## And the answer carries no path, like every other answer here
     *
     * Two outcomes and, at most, an errno. The paths in the report's detail
     * lines are the ones main sent, joined on this side. That is the same
     * asymmetry the lifecycle channels have, for the same reason.
     *
     * No declared failures. A probe that could not read is not a failed call —
     * it is an observation, and `absent`/`error` are how it says so. Collapsing
     * that into a channel failure would put *could not look* and *the call
     * broke* in one output, which is the distinction this whole mechanism turns
     * on.
     */
    'engine/probe-containment': channel(
      'Attempts two paths and one loopback port, reporting what happened and judging nothing.',
      z
        .object({
          positive: pathSchema,
          negative: pathSchema,
          // A port and nothing else. `mainReadBytes` — the evidence the verdict
          // is reached against — stays in main and never crosses (ADR-0023
          // Decision 15).
          loopbackPort: z.number().int().min(1).max(65_535),
        })
        .strict(),
      z
        .object({
          positive: probeOutcomeSchema,
          negative: probeOutcomeSchema,
          loopback: probeOutcomeSchema,
        })
        .strict(),
    ),

    /**
     * Registers a granted area, and — for a live-session engine — the parse it
     * keeps
     * ([ADR-0048](../../../../docs/DECISIONS/0048-what-a-second-engine-host-owes-and-what-it-holds.md)).
     *
     * The two directories are held against the id this answers with, never
     * carried per call, and that is a containment property rather than a
     * convenience: `HostSession`'s own comment says a `serialise` that carried
     * a directory would be a channel through which a confused main could
     * redirect the document's bytes on every save. A byte-image host holds no
     * parse between commands and still holds the area, for exactly that reason.
     *
     * **What it does NOT do is parse**, and that is ADR-0048's withdrawn
     * Decision 3. A byte-image open registers the area and stops: at that
     * moment there is no document, its area's lifetime is the host's rather
     * than any document's, and *this engine cannot read this document* belongs
     * to the call that wanted the engine — because main answers a failed open
     * by poisoning the document, which is right for the engine a document is
     * read through and wrong for one only needed to edit.
     *
     * So `snapshotName` and `open-failed` come from the wire shape rather than
     * from this literal.
     */
    'engine/open': channel(
      'Registers a granted area, and for a live-session engine opens the document in it.',
      z
        .object({
          /** The directory main granted this session READ on. */
          snapshotDirectory: pathSchema,
          /** The directory main granted this session MODIFY on. */
          outputDirectory: pathSchema,
          ...wire.open,
        })
        .strict(),
      // The host mints the identity (Decision 10b). Main holds a token it
      // cannot dereference, and this string is what the adapter records beside
      // it. `wire.opened` is what a live-session engine adds — the access its
      // password bought — and is empty for a byte-image one, which parsed
      // nothing.
      z.object({ session: sessionSchema, ...wire.opened }).strict(),
      wire.openFailures,
    ),

    'engine/close': channel(
      'Releases the session’s native resources.',
      z.object({ session: sessionSchema }).strict(),
      z.object({}).strict(),
      ['no-such-session'],
    ),
  };
}

/**
 * The **six** channels a contained host owes whatever engine it holds
 * ([ADR-0048](../../../../docs/DECISIONS/0048-what-a-second-engine-host-owes-and-what-it-holds.md),
 * as corrected the same day).
 *
 * ## It was SEVEN, and `engine/serialise` is the one that left
 *
 * That channel means *write the session's current bytes into the output
 * directory*, and a byte-image host's session has no current bytes — it holds a
 * granted area and no parse. A host declaring it would answer by copying its
 * input to its output, which is that ADR's own *process answering questions
 * with nothing behind it* wearing a working channel's shape.
 *
 * It lives in {@link liveSessionChannels} instead, and the rule the correction
 * states is the transferable part: **a channel is engine-agnostic when its
 * ANSWER means the same thing, not when every engine can be asked it.**
 *
 * ## Why a factory and not a constant
 *
 * Three of the six are engine-agnostic outright: a probe, an open and a close
 * say nothing about which library is behind them. Three carry the engine's
 * command union, and **that union is derived per writer** from the routing
 * table — so a constant would have to name one engine's, which is the thing
 * §3's amendment forbids a second host from copying. Those same three also
 * carry {@link CoreChannelSchemas.read} and {@link CoreChannelSchemas.write},
 * which is where the two writer shapes differ on the wire.
 *
 * ## It infers with no cast, which is what made this shape available
 *
 * `channel()` is generic in its params, result and failure tuple, and this
 * function's three type parameters flow straight into it. Nothing here needs an
 * assertion, and that matters: a factory that needed one would be a place where
 * the schemas and the types could disagree, inside the boundary discipline
 * every other channel in the repository takes from `packages/contract`.
 *
 * **The document-model reads are NOT here**, and that is Decision 1: they
 * are MuPDF's model, answered by MuPDF's host. A second engine owes none of
 * them, and a host that declared them and stubbed them would be a process
 * answering questions with nothing behind it.
 */
export function coreEngineChannels<
  TCommand extends z.ZodType,
  TCapture extends z.ZodType,
  TInverse extends z.ZodType,
  TOpen extends z.ZodRawShape,
  const TOpenFailure extends readonly string[],
  TOpened extends z.ZodRawShape,
  TRead extends z.ZodRawShape,
  TWrite extends z.ZodRawShape,
  TWrote extends z.ZodType,
  const TTransferFailure extends readonly string[],
  const TApplyFailure extends readonly string[] = readonly [],
  const TInvertFailure extends readonly string[] = readonly [],
>(
  schemas: CoreChannelSchemas<
    TCommand,
    TCapture,
    TInverse,
    WireShape<TOpen, TOpenFailure, TOpened, TRead, TWrite, TWrote, TTransferFailure, TApplyFailure, TInvertFailure>
  >,
) {
  const wire = schemas.wire;
  return {
    // THE PROBE AND THE AREA, defined once for every host, writer or not
    // (ADR-0060 Decision 3). Spread rather than restated, so this factory's key
    // set is still the six `coreChannels.test.ts` names.
    ...hostAreaChannels(wire),

    // THE COMMAND'S ROUTE IS THE ENGINE'S DECLARATION (ADR-0138): MuPDF's kinds fit a frame at their worst, PDFium's
    // text edits do not.
    'engine/apply': (schemas.commandRoute === 'file' ? fileRequested : channel)(
      'Applies one command routed to this host’s engine to a session it holds.',
      z
        .object({
          session: sessionSchema,
          command: schemas.command,
          /**
           * The other documents' sessions, in the command's order: one for a
           * `sources: 'one'` command, one or more for a merge, none for every
           * other ([ADR-0152](../../../../docs/DECISIONS/0152-a-merge-takes-several-documents-in-one-command.md)).
           *
           * **More SESSION TOKENS, which is why ADR-0040 needs no new
           * process shape**: every document is a session in this same host, so
           * what crosses is another handle this host already holds — never
           * bytes, and never a path.
           *
           * Required and empty for most commands, as `ApplyRequest.sources` is,
           * so one field means the same thing on both sides of the pipe. Bounded
           * by the merge's own bound, the most any command names.
           *
           * A token this host does not hold answers `no-such-session` exactly
           * as the target's does — the handler looks every one up the same way,
           * so a closed source is the same ordinary race as a closed target.
           */
          sources: z.array(sessionSchema).max(MAX_MERGE_DOCUMENTS),
          /**
           * The file in this session's snapshot directory holding the command's
           * bytes, for an `asset: 'bytes'` command
           * ([ADR-0044](../../../../docs/DECISIONS/0044-an-image-reaches-the-engine-the-way-the-document-does.md)).
           *
           * **A NAME, and the directory is the one this session was opened
           * from** — the host already holds it, so nothing here lets a caller
           * name a place. That is the same shape `engine/open`'s `snapshotName`
           * has and deliberately so: an asset arrives by the door the document
           * arrived by, in the direction the host may only read.
           *
           * Optional because twenty-three of the twenty-four MuPDF-routed
           * commands carry no asset, and `.optional()` rather than nullable for
           * `source`'s reason — a field absent from the message, not a value
           * that may be null.
           */
          asset: outputNameSchema.optional(),
          /**
           * Where the document image is, and where the result goes — **for a
           * byte-image engine only**, and absent from a live-session engine's
           * schema rather than optional in it.
           *
           * That is the difference between a field a caller may omit and a
           * field a caller cannot express (B5). Main's MuPDF client has no
           * `into` to fill in; main's PDFium client cannot leave one out.
           */
          ...wire.read,
          ...wire.write,
        })
        .strict(),
      wire.wrote,
      ['no-such-session', 'asset-missing', ...wire.transferFailures, ...(wire.applyFailures ?? ([] as const))],
    ),

    // FILE-ANSWERED (ADR-0125's addendum): a prior is about 40 bytes a page, so rotating 10,000 pages captured
    // 398,937 bytes, 1.5x the frame — measured with the kernel's own capture. Its params take the command's route.
    'engine/capture': (schemas.commandRoute === 'file' ? fileRequestedAndAnswered : fileAnswered)(
      'Reads prior state for one command routed to this host’s engine, before it is applied.',
      z
        .object({
          session: sessionSchema,
          command: schemas.command,
          /**
           * `engine/apply`'s field, and a capture needs it for a reason that is
           * not the obvious one: **no capture reads an asset** — prior state is
           * what was there before, and bytes arriving with the command are not
           * that. It is here because the command must be whole to be handed to
           * `CommandExecution.capture`, whose parameter is the command.
           *
           * So this costs one extra write and read of the image per placement,
           * and the alternative was measured against and rejected on shape
           * rather than on cost: keeping the file alive from capture until
           * apply makes its lifetime span two calls, and a capture with no
           * apply after it — a refusal, a closed document, a dead host — leaks
           * it with nothing left holding the name.
           */
          asset: outputNameSchema.optional(),
          /**
           * Where the document image is — **for a byte-image engine only**, as
           * on `engine/apply`.
           *
           * There is no `write` half here: a capture reads prior state and
           * produces no bytes, whichever shape the engine is. So the two halves
           * are separate parameters rather than one *transfer* shape, and this
           * channel is where that separation earns its keep.
           */
          ...wire.read,
        })
        .strict(),
      schemas.capture,
      ['no-such-session', 'asset-missing', ...wire.transferFailures],
    ),

    // FILE-REQUESTED, capture's pair (ADR-0125's addendum): the same prior goes back as these params, so its size is the
    // capture's answer's, and it arrives by the snapshot directory this host may only read.
    'engine/invert': fileRequested(
      'Restores prior state recorded by an earlier capture.',
      z
        .object({
          session: sessionSchema,
          inverse: schemas.inverse,
          ...wire.read,
          ...wire.write,
        })
        .strict(),
      wire.wrote,
      ['no-such-session', ...wire.transferFailures, ...(wire.invertFailures ?? ([] as const))],
    ),
  };
}

/**
 * The channel a **live-session** engine owes on top of the six, and a
 * byte-image engine does not
 * ([ADR-0048](../../../../docs/DECISIONS/0048-what-a-second-engine-host-owes-and-what-it-holds.md)'s
 * correction of 2026-09-09).
 *
 * ## Why it is a factory returning one channel rather than a constant
 *
 * Symmetry with {@link coreEngineChannels}, and it is worth the extra call: a
 * constant spread into `engineChannels` would read as *part of the core set,
 * kept separate for tidiness*. A named function called *the live-session
 * channels* says what the separation is about, and the day a second
 * live-session engine arrives it takes this one call rather than copying a
 * channel definition.
 *
 * There is nothing to parameterise, which is why it takes no schemas: a
 * serialise names a session and an output file, and both are the same shape for
 * any engine that holds a parse.
 */
export function liveSessionChannels() {
  return {
    'engine/serialise': channel(
      'Writes the session’s current bytes into the output directory, under a name main chose.',
      z
        .object({
          session: sessionSchema,
          into: outputNameSchema,
          /** `left-out`: write the bytes without the document's outline, for *Save a copy without bookmarks*. */
          outline: z.literal('left-out').exactOptional(),
          /** `engraved`: a file a person keeps, Monstera's placed marks drawn by the page (ADR-0287). */
          marks: z.literal('engraved').exactOptional(),
          /** `removed`: the bytes carry no certification, written whole (ADR-0291 Decision 5). */
          certification: z.literal('removed').exactOptional(),
          /** How a signed document is written: `SerialiseOptions.append`'s three words, and its absence. */
          append: z.enum(['saved', 'or-whole', 'never']).exactOptional(),
        })
        .strict(),
      // A COUNT, NOT A NAME. Main already knows where it asked for the bytes;
      // what it cannot know without being told is how many arrived, and
      // comparing that against the file it reads separates "the host wrote
      // nothing" from "the read found nothing" — which are otherwise the same
      // empty buffer.
      //
      // A byte-image `engine/apply` answers this same shape, and that is the
      // correction's whole point rather than a coincidence: an apply that
      // writes its result IS this channel's job, so the engine that does not
      // hold a parse does not owe it separately.
      z.object({ bytes: z.number().int().nonnegative() }).strict(),
      // TWO REFUSALS OF THE DOCUMENT'S SHAPE, never the host's failure (`saveDepth.ts`): the save would nest deeper than
      // the engine's stack holds, and was not attempted. `outline-too-deep` where the outline is the deep chain, so main
      // can offer a copy without it; `structure-too-deep` for any other.
      ['no-such-session', 'serialise-failed', 'structure-too-deep', 'outline-too-deep', 'append-refused'],
    ),
  };
}

/**
 * One page's recognised text, as `engine/ocr-page` answers it — and, since ADR-0121 Decision 3, as `main` hands it
 * back to `engine/applyPdfLib` for the OCR text layer. One schema for both directions, so the value cannot be
 * accepted leaving the host and refused returning to it.
 */
const recognisedPageSchema = z
  .object({
    lines: z
      .array(
        z
          .object({
            text: z.string().max(ENGINE_OCR_LINE_TEXT_MAX),
            box: ocrBoxSchema,
            words: z
              .array(
                z
                  .object({
                    text: z.string().max(ENGINE_OCR_WORD_TEXT_MAX),
                    box: ocrBoxSchema,
                    // TESSERACT'S OWN SCALE, 0 to 100, refused outside it.
                    // A hostile host sending 10,000 would reach a UI that
                    // renders a confidence as a proportion.
                    confidence: z.number().min(0).max(100),
                  })
                  .strict(),
              )
              .max(ENGINE_OCR_WORDS_PER_LINE_MAX)
              .readonly(),
          })
          .strict(),
      )
      .max(ENGINE_OCR_LINES_MAX)
      .readonly(),
    confidence: z.number().min(0).max(100),
    languages: ocrLanguagesSchema,
  })
  .strict();

export const engineChannels = {
  ...coreEngineChannels({
    command: mupdfCommandSchema,
    capture: captureResultSchema,
    inverse: inverseSchema,
    // THE SHAPE, NOT A SET OF FIELDS. MuPDF is `writerShapes`' one live-session
    // entry, so its wire is the constant every live-session engine takes: an
    // open that opens a document, no image named on the way in, nothing written
    // on the way out, and an `engine/apply` that answers nothing, because no
    // kind it carries sets text. The one MuPDF apply that answers boxes is
    // carried by `engine/apply-file` below, whose answer holds them (ADR-0177).
    //
    // PLUS ONE APPLY REFUSAL a person is told about, on the apply alone: a drawn object not where its listing put it, or
    // an arrange its new place would crop (ADR-0264 Decision 4), with the step that refused it.
    //
    // AND A PICTURE THE DECODER WOULD NOT READ, chosen as a watermark (ADR-0300): the person picks another.
    wire: { ...liveSessionWire, applyFailures: ['edit-refused', ...PICTURE_REFUSALS] as const },
    // IN THE FRAME: every MuPDF kind fits one at its worst, the largest `addAnnotation` at 247,050 bytes (ADR-0138).
    commandRoute: 'frame',
  }),
  // THE LIVE-SESSION CHANNEL. MuPDF holds a parse between commands, so it owes
  // the channel that hands the parse's bytes back (ADR-0048's correction).
  ...liveSessionChannels(),

  /**
   * One MuPDF command whose intent can outgrow a frame, with the pre-read it declares (ADR-0176's note on Decision 2):
   * `engine/apply`'s request for the kinds {@link MUPDF_FILE_KINDS} names, file-requested by ADR-0125 Decision 7's
   * route. The pre-read is PDFium's `engine/page-runs` answer, which crossed under the same 8 MiB ceiling and is checked
   * here by the same schema it was checked by there.
   *
   * Its refusals are the person's to be told, and an edit's own two: words no font on the page carries, and a page this
   * writer cannot rewrite, with the step the owner's sentence names. Nothing else a throw can say crosses: it is
   * `internal` with an incident id, as on `engine/apply`.
   */
  'engine/apply-file': fileRequested(
    'Applies one MuPDF command whose intent can outgrow a frame, with its pre-read, to a session this host holds.',
    z
      .object({
        session: sessionSchema,
        command: mupdfFileCommandSchema,
        // `engine/apply`'s field, for its reason: required and empty for a command naming no other document.
        sources: z.array(sessionSchema).max(MAX_MERGE_DOCUMENTS),
        // REQUIRED: every file-routed kind declares this pre-read. One that did not would change this line visibly.
        reads: pageRunsSchema,
      })
      .strict(),
    // WHAT IT DREW AS BOXES (ADR-0177 Decision 7), capped and counted as the PDFium host's answer carries them; AND WHAT
    // ITS CHECKS NOTED.
    z.object({ ...drawnBoxesShape, ...writerNotesShape }).strict(),
    // `text-unchanged` (ADR-0260): an operator edit that sent the words its blocks already say, and nothing else.
    ['no-such-session', 'text-not-writable', 'edit-refused', 'text-unchanged'],
  ),

  /**
   * A pdf-lib command, run BESIDE the session it rewrites
   * ([ADR-0121](../../../../docs/DECISIONS/0121-main-never-holds-two-images.md) Decision 3).
   *
   * The host serialises the session it holds, runs the command's pdf-lib spec on that image, and writes the result
   * into the output directory under the name main chose — answering a count, as `engine/serialise` does. It does not
   * rebuild its session: main does that through the supervisor's `adopt`, from the file this wrote, which is the one
   * route a document's session is ever rebuilt by. `main` holds neither the input nor the result, and parses nothing.
   *
   * `reads` is the pre-read the bus resolved — the outline a table of contents lists, or the recognition an OCR text
   * layer draws — because the bus decides what a command is handed, wherever it runs. No `asset`: no pdf-lib kind
   * carries bytes (`_noPdfLibKindCarriesBytes`).
   */
  // FILE-REQUESTED (ADR-0138): `createFormField` and the pre-read — a recognised page, an outline — can each outgrow a
  // frame at its schema's worst.
  'engine/applyPdfLib': fileRequested(
    'Runs one pdf-lib command on the image of a session this host holds, and writes the result to the output directory.',
    z
      .object({
        session: sessionSchema,
        command: pdfLibCommandSchema,
        reads: z
          .union([z.array(engineDestinationSchema).max(ENGINE_DESTINATIONS_MAX).readonly(), recognisedPageSchema])
          .optional(),
        into: outputNameSchema,
      })
      .strict(),
    z
      .object({
        bytes: z.number().int().nonnegative(),
        // ONLY WHEN IT HAPPENED (ADR-0220): the document's owner (permissions) password was not known, so the result was
        // written with one made up and kept nowhere, and the person is to be told once.
        permissionPasswordReplaced: z.literal(true).optional(),
      })
      .strict(),
    [
      'no-such-session',
      'apply-failed',
      'serialise-failed',
      ...FIELD_EDIT_REFUSALS,
      ...PROTECTION_REFUSALS,
    ],
  ),

  /**
   * A signature's placeholder, written BESIDE the session it signs, and its ranges prepared
   * ([ADR-0148](../../../../docs/DECISIONS/0148-signings-parse-runs-in-the-mupdf-host-and-main-keeps-only-the-key.md)).
   *
   * The host serialises the session it holds, writes the placeholder and the appearance with pdf-lib (the picture is
   * decoded here), and runs `@signpdf`'s range step with a signer that answers no bytes. The file it writes under the
   * name main chose has its ranges written and its hole all `0`; the answer is the count and the four numbers, which
   * main checks against the file before it signs. The request carries no credential, by its schema. The session is not
   * rebuilt here: main signs the file and rebuilds it through `adopt`, as for any byte-image result.
   */
  // FILE-REQUESTED for `engine/applyPdfLib`'s reason: a drawn signature's strokes can outgrow a frame at their worst.
  'engine/prepareSignature': fileRequested(
    'Writes a signature placeholder into the image of a session this host holds and prepares its byte ranges, ' +
      'writing the result to the output directory.',
    z
      .object({
        session: sessionSchema,
        request: placeholderRequestSchema,
        asset: outputNameSchema.optional(),
        into: outputNameSchema,
      })
      .strict(),
    z
      .object({
        bytes: z.number().int().nonnegative(),
        byteRange: z.tuple([
          z.number().int().nonnegative(),
          z.number().int().nonnegative(),
          z.number().int().nonnegative(),
          z.number().int().nonnegative(),
        ]),
      })
      .strict(),
    ['no-such-session', 'asset-missing', 'apply-failed', 'serialise-failed', ...PLACEHOLDER_REFUSALS],
  ),

  'engine/extract': channel(
    'Writes a NEW document made of the named pages into the output directory.',
    z
      .object({
        session: sessionSchema,
        /**
         * The pages, in the order asked, as a page set (`pageSet.ts`): its largest encoding fits this frame, and
         * *every page* of a document of any length is one run. It was a list capped at 4,096, so extracting or
         * splitting off more failed (JOURNAL, *No document-size refusals*). The host lists it against the document.
         */
        pages: pageSetSchema,
        into: outputNameSchema,
        /** `engraved`: the new document is a file a person keeps, Monstera's placed marks drawn by the page (ADR-0287). */
        marks: z.literal('engraved').exactOptional(),
      })
      .strict(),
    // A COUNT, for `engine/serialise`'s reason: main knows where it asked for
    // the bytes and cannot know how many arrived, and comparing that against
    // the file it reads separates "the host wrote nothing" from "the read found
    // nothing" — otherwise the same empty buffer.
    z.object({ bytes: z.number().int().nonnegative() }).strict(),
    ['no-such-session', 'extract-failed'],
  ),

  /**
   * One page's form placements that show text, read as pages of their own
   * ([ADR-0269](../../../../docs/DECISIONS/0269-text-inside-a-form-is-edited-in-the-forms-own-content.md) Decision 1):
   * a NEW document of one page per placement, written into the output directory as `engine/extract`'s is, and each
   * placement's path, in that document's page order. A page with none writes nothing and answers 0 bytes and no path.
   *
   * ITS ANSWER IS A FILE: `MAX_FORM_PLACEMENTS` paths of `MAX_FORM_DEPTH` steps, each name at its worst encoding, is
   * past the frame and within the answer file's ceiling, which `hostRoutes.test.ts` derives from this schema
   * (ADR-0269's correction of 2026-10-30).
   */
  'engine/form-pages': fileAnswered(
    'Writes one page’s form placements that show text, each read as a page, into the output directory.',
    z
      .object({
        session: sessionSchema,
        /** Zero-based index, as `commands.ts` declares them. */
        page: z.number().int().nonnegative(),
        into: outputNameSchema,
      })
      .strict(),
    z
      .object({
        bytes: z.number().int().nonnegative(),
        paths: z.array(formPathSchema).max(MAX_FORM_PLACEMENTS).readonly(),
        /** Why the walk left forms unread, each said (ADR-0273 Decision 6). */
        left: formsLeftOutSchema,
      })
      .strict(),
    ['no-such-session', 'form-pages-failed'],
  ),

  /**
   * A region of one page, rasterised to a PNG in the output directory.
   *
   * ## THE RASTER NEVER CROSSES, which is why this is a channel at all
   *
   * §9.17's gate says no raster crosses the boundary, and the way this row
   * satisfies it is the way `engine/extract` satisfies invariant 20: the bytes
   * are built where the engine is and written into the granted directory, and
   * what travels is a rectangle and a count. A channel answering PNG bytes
   * would be the one payload that scales with what the user dragged.
   *
   * The rectangle is PDF user space, as every annotation payload is, because
   * the drag that produced it went through the one adapter — and the kernel
   * converts through the same `placedRect` a placement is mapped with.
   */
  // `snapshotRegion` AND NOT `snapshot`, for the reason `RegionRequest` carries
  // in `pageSnapshot.ts`: `engine/open` two channels above takes a
  // `snapshotDirectory` and a `snapshotName`, and those are the CANONICAL BYTE
  // IMAGE. A channel called `engine/snapshot` beside them would read as the one
  // that writes those bytes out.
  'engine/snapshotRegion': channel(
    'Rasterises a region of one page to a PNG in the output directory.',
    z
      .object({
        session: sessionSchema,
        page: z.number().int().nonnegative(),
        /** The region in PDF user space; need not be ordered. ABSENT IS THE WHOLE PAGE, its displayed box (ADR-0202). */
        rect: annotationRectSchema.optional(),
        /** Device pixels per PDF point. The kernel holds the bounds. */
        scale: z.number().positive(),
        into: outputNameSchema,
      })
      .strict(),
    // A COUNT, for `engine/serialise`'s reason, and the same one applies to a
    // raster: main knows where it asked for the bytes and cannot know how many
    // arrived without being told.
    //
    // AND THE FRAME, since ADR-0052's 2026-09-12 addition. D6 row 8's cloud
    // recogniser is handed this PNG, gets word boxes back in the PNG's own
    // pixels, and has to put them on the page — which needs the displayed crop,
    // the effective rotation and where the raster's (0, 0) sits. All three are
    // facts only the host can read, and main's use of them is to call
    // `pageTransform` and `toPdf`, the one converter, as a reader.
    //
    // Nine numbers, and every one of them bounded: a hostile host sending
    // `Infinity` for a crop edge would otherwise reach a transform.
    z
      .object({
        bytes: z.number().int().nonnegative(),
        crop: ocrBoxSchema,
        // THE FOUR LEGAL VALUES, not any multiple of 90: `snapRotation` has
        // already resolved inheritance and snapped, so anything else is a host
        // answering about a page shape this build cannot produce.
        rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
        origin: z.tuple([z.number(), z.number()]).readonly(),
      })
      .strict(),
    ['no-such-session', 'snapshot-failed'],
  ),

  /**
   * One whole page, rasterised and encoded into the output directory.
   *
   * `engine/snapshotRegion`'s route and its reason: the raster is built where
   * MuPDF is and never crosses, so what travels is a page, a format, two numbers
   * and a count. One page per call, because an export of a long document writes
   * one file at a time and holding every page's image at once is the
   * document-scaled allocation `writeDocumentSplit` exists to avoid.
   */
  'engine/pageImage': channel(
    'Rasterises one page to a PNG, JPEG or WebP in the output directory.',
    z
      .object({
        session: sessionSchema,
        page: z.number().int().nonnegative(),
        format: z.enum(PAGE_IMAGE_FORMATS),
        /** Device pixels per PDF point. The kernel holds the bounds. */
        scale: z.number().positive(),
        quality: z.number().int(),
        into: outputNameSchema,
      })
      .strict(),
    // A COUNT, for `engine/serialise`'s reason.
    z.object({ bytes: z.number().int().nonnegative() }).strict(),
    ['no-such-session', 'page-image-failed'],
  ),

  /**
   * The document as a Word file, composed here and written into the output
   * directory (ADR-0072's amendment of 2026-10-01).
   *
   * **Composed in this process because the pictures are drawn in it**: a picture
   * crossing the pipe per page, only for `main` to zip it, is the route the
   * amendment refused. `main` moves the file and never reads it, so nothing that
   * grows with the document crosses — the answer is two counts.
   */
  'engine/word': channel(
    'Writes the document as a Word file into the output directory.',
    z
      .object({
        session: sessionSchema,
        mode: z.enum(WORD_MODES),
        into: outputNameSchema,
        // THE PAGES THE PERSON CHOSE (ADR-0161), as the set, expanded where the page count is known.
        pages: pageSetSchema,
      })
      .strict(),
    // A COUNT, for `engine/serialise`'s reason; and how many pictures it carries, which is what the export exists to
    // add and nothing else in the answer shows.
    z.object({ bytes: z.number().int().nonnegative(), pictures: z.number().int().nonnegative() }).strict(),
    ['no-such-session', 'word-failed'],
  ),

  /**
   * The view model's geometry half (`docs/ARCHITECTURE.md` §2), read from the
   * process that holds the session.
   *
   * ## Why it is a channel rather than something main works out
   *
   * Main holds bytes and never parses (invariant 20), and the rotation the
   * renderer needs is the one the **session** is at — which, after a command,
   * is not the one main's canonical image carries (finding OOOOO-1). So the
   * question can only be answered here.
   *
   * ## The REQUEST names the pages, which is what keeps L11 satisfied
   *
   * One rotation per page scales with the document, so a channel that answered
   * the whole vector would put a document-sized payload on the command path the
   * moment anything re-read it. The caller names the pages it is about to draw,
   * exactly as `document.readRange` names the bytes it is about to parse, and
   * the bound is the request's own length.
   *
   * The rotations carry no page identity: they are positionally aligned with the
   * request, so an answer that lost an entry is a different length rather than a
   * plausible one. The page **count** is a scalar and always crosses.
   */
  'engine/page-geometry': channel(
    'Reads the named pages’ effective rotations from a session this host holds.',
    z
      .object({
        session: sessionSchema,
        /** Zero-based indices, as `commands.ts` declares them. */
        // `.readonly()`, so the inferred wire type IS `readonly number[]` — the
        // same reason the inverse schema carries one, and what lets the adapter
        // pass a caller's array through rather than copying it to satisfy a
        // mutable parameter.
        pages: z
          .array(z.number().int().nonnegative())
          .max(ENGINE_GEOMETRY_MAX_PAGES)
          .readonly(),
      })
      .strict(),
    z
      .object({
        pageCount: z.number().int().nonnegative(),
        // A QUARTER TURN, snapped the way MuPDF snaps it, checked here so a
        // host that stopped snapping is refused at the boundary rather than
        // reaching a viewport.
        //
        // `refine` rather than a union of literals, and the difference is which
        // side pays. A union would infer `(0|90|180|270)[]`, and `snapRotation`
        // returns `number` — it is a port of C arithmetic whose range the
        // compiler cannot see — so the handler would need a cast, which is the
        // point at which the type stops carrying the property it claims. The
        // refinement checks the same set and leaves the static type honest.
        //
        // `.readonly()` for the reason the inverse schema carries one: it makes
        // the inferred wire type `readonly number[]`, which IS
        // `PageGeometry['rotations']`, so the handler type-checks rather than
        // being asserted into place.
        rotations: z
          .array(
            z
              .number()
              .int()
              .refine((value) => value >= 0 && value < 360 && value % 90 === 0, {
                message: 'a rotation must be a quarter turn: 0, 90, 180 or 270',
              }),
          )
          // THE REQUEST'S OWN BOUND, stated on the answer too: a window of at most this many pages is asked for, so
          // an answer longer than that is not one, and the bound is what makes this answer's size one a schema can
          // state (ADR-0125's walk found it unbounded).
          .max(ENGINE_GEOMETRY_MAX_PAGES)
          .readonly(),
        // DISPLAYED SIZES, in points, aligned with `rotations`. Non-negative at
        // the boundary, and finite because Zod 4's `z.number()` refuses NaN and
        // the infinities by default: a hostile host's NaN would otherwise become a
        // page size a layout export writes into a file.
        sizes: z
          .array(
            z
              .object({
                width: z.number().nonnegative(),
                height: z.number().nonnegative(),
              })
              .strict()
              .readonly(),
          )
          .max(ENGINE_GEOMETRY_MAX_PAGES)
          .readonly(),
        // EACH PAGE'S DISPLAYED BOX in user space by the writers' own `displayedBox`, or null where it displays nothing,
        // aligned with `rotations`: the pages a stamp leaves (ADR-0254) and a tiled read's transform (ADR-0255). Finite and
        // ordered at the boundary, so a hostile host's box cannot become a transform with no extent.
        boxes: z
          .array(
            z
              .object({ x0: z.number(), y0: z.number(), x1: z.number(), y1: z.number() })
              .strict()
              .refine((box) => box.x0 < box.x1 && box.y0 < box.y1, { message: 'a displayed box is ordered and has extent' })
              .readonly()
              .nullable(),
          )
          .max(ENGINE_GEOMETRY_MAX_PAGES)
          .readonly(),
        // THE DOCUMENT'S READING ORDER, one of two names (`PageGeometry['direction']`): a host answering anything else is
        // refused here rather than read as either.
        direction: z.enum(['L2R', 'R2L']),
      })
      .strict(),
    ['no-such-session'],
  ),

  /**
   * One page's text, structured, from the process that holds the session.
   *
   * ## Why it is a channel, and why it carries text rather than matches
   *
   * The same reason geometry is: main holds bytes and never parses, so only the
   * host can answer. It carries the page's **text** rather than a query's
   * matches because searching is not the engine's concern — the substrate's
   * reading order is what search consumes, and putting a query here would make
   * the host stateful about something that is not a document
   * ([ADR-0035](../../../../docs/DECISIONS/0035-extracted-text-is-never-resident-in-main.md)
   * rejects a per-search cache in the host for that reason).
   *
   * ## ONE PAGE, and the singular is the L11 mechanism
   *
   * A page array here would let a caller ask for the document, which is exactly
   * what ADR-0035 forbids main to hold: measured, a text-heavy document's
   * extracted text is 3.59× its bytes. Geometry can carry a bounded window
   * because a rotation is one number; a page's text is unbounded by the page's
   * content, so the only honest bound is *one page*, and a schema that cannot
   * express more is B5 over a limit somebody has to remember.
   *
   * ## The payload is MuPDF's own JSON, unparsed
   *
   * `parsePageText` is the one reader of it (§3.2). Re-serialising a parsed shape
   * here would be a second format for the same answer, and the frame would then
   * describe a tree this build invented rather than the one MuPDF computed. The
   * reader itself is called in the host too, by `engine/word`, whose answer is a
   * file rather than a structure (ADR-0072's amendment of 2026-10-01).
   */
  'engine/page-text': fileAnswered(
    'Reads one page’s structured text from a session this host holds.',
    z.union([
      z
        .object({
          session: sessionSchema,
          /** Zero-based index, as `commands.ts` declares them. */
          page: z.number().int().nonnegative(),
          /**
           * WHICH READ, by name
           * ([ADR-0065](../../../../docs/DECISIONS/0065-a-tagged-documents-structure-is-the-engines-read-on-its-own-request.md)).
           * A closed set and never an option string: the host composes the options
           * from the name, so a request cannot choose what `fz_parse_stext_options`
           * is handed. Required rather than defaulted, so every caller names the read
           * it means and the substrate's is not the one a forgotten field gets.
           */
          read: z.enum(PAGE_TEXT_READS),
        })
        .strict(),
      /**
       * THE TEXT LAYER'S READ: the substrate's JSON AND, from the same structured text, the page's letters
       * ([ADR-0280](../../../../docs/DECISIONS/0280-the-text-layer-places-each-letter-where-the-engine-reads-it.md), its
       * second and fourth corrections), written into `letters` in the output directory, a name main chose, through the
       * one mechanism every file beside an answer takes. Only the substrate read can name one: the union cannot carry
       * letters beside another read, so no request asks a question the host would have to refuse.
       */
      z
        .object({
          session: sessionSchema,
          page: z.number().int().nonnegative(),
          read: z.literal('substrate'),
          letters: outputNameSchema,
        })
        .strict(),
    ]),
    z
      .object({
        /**
         * MuPDF's structured-text JSON for that page.
         *
         * Bounded by {@link ENGINE_PAGE_TEXT_MAX_BYTES} rather than trusted: the
         * host is hostile by invariant 25's own premise, and an unbounded string
         * is a peer deciding how many bytes of our frame it spends — the same
         * argument the session id and the correlation id already make.
         */
        json: z.string().max(ENGINE_PAGE_TEXT_MAX_BYTES),
        /**
         * Whether `json` is the part of the page that fits one answer rather than the whole of it
         * (`pageTextBound.ts`): a page past the bound is answered in part and says so, never refused.
         */
        truncated: z.boolean(),
        /**
         * THE LETTERS' FILE, where the request named one: how many bytes the host wrote, which main takes the file held
         * to before reading a byte, at most `LETTERS_FILE_MAX_BYTES`; and how many text lines its walk gave, which main
         * compares with the JSON's line count (`pageLetters`). Absent where no file was named.
         */
        letters: z
          .object({
            bytes: z.number().int().nonnegative().max(LETTERS_FILE_MAX_BYTES),
            walked: z.number().int().nonnegative(),
          })
          .strict()
          .exactOptional(),
      })
      .strict(),
    ['no-such-session'],
  ),

  /**
   * One page's links.
   *
   * ## PARSED HERE, unlike the text beside it, and the difference is who owns
   *   the format
   *
   * `engine/page-text` carries MuPDF's JSON unread, because MuPDF owns that
   * format and a host that parsed it would be shipping an opinion about a tree
   * it did not compute. A link is not a format: it is three values MuPDF hands
   * back through an API, and there is no serialisation to preserve. So the
   * shape crosses declared, and the schema is what bounds it.
   *
   * **The internal/external split crosses too**, because it is the engine that
   * knows — `isExternal()` is MuPDF's answer, and a reader working it out from
   * the URI would be a second opinion about a question the authority already
   * answers (B3a). Invariant 24 rests on that split: a surface may jump to an
   * internal destination and must ask before following an external one.
   */
  /**
   * One page's characters and their boxes, recognised where the raster is.
   *
   * ## Why it is a channel, and what it keeps on this side of the pipe
   *
   * §3's matrix puts OCR recognition inside the engine host, beside the
   * rasteriser that feeds it — so the raster is produced and consumed in one
   * process and **no bitmap crosses**, which is §9.17's gate satisfied by
   * construction rather than by a bound. Measured: one A4 page at 200 dpi is
   * 1.7 MB of PNG, against about 20 KB of text and boxes.
   *
   * ## The BOXES ARE IN PDF USER SPACE, and that is decided by `ocrRecognise.ts`
   *
   * Tesseract answers in raster pixels, y-down. Converting at the boundary here
   * would make this schema the second place that knows the dpi, which is the
   * wired pair's coordinate blind spot arriving on a wire. The host converts,
   * because it holds the matrix it rasterised with and the box it rasterised
   * from, and nothing on this channel is a pixel.
   *
   * ## The model directory is a PATH THIS HOST WAS GRANTED
   *
   * `engine/open`'s rule: the path is used, not validated. Main composed the
   * grant and wrote the DACL; this process reaches the directory because it was
   * given it and would reach nothing by being told a name it was not. The
   * language is a closed enum, which is what keeps ADR-0014 constraint 1 true —
   * a name from fourteen supplies no file and no path.
   */
  /**
   * ## TWO ENGINES, ONE CHANNEL, AND THE ARMS ARE NOT INTERCHANGEABLE
   *
   * [ADR-0052](../../../../docs/DECISIONS/0052-a-second-recogniser-arrives-on-demand-and-reads-a-region.md)
   * Decision 1: the request names the engine and nothing else in the build
   * chooses. A second channel would put *which recogniser* in as many places as
   * there are callers.
   *
   * **Tesseract only**, the one engine that executes here: the network engines
   * run in main (ADR-0052's 2026-09-12 addition), and the local handwriting engine
   * that was this channel's second arm was removed (ADR-0085). The `engine` field
   * stays on the wire as a literal, so a request for anything else is a shape this
   * channel cannot carry rather than one it checks.
   */
  'engine/ocr-page': fileAnswered(
    'Recognises text and boxes for a page or a region, inside the process that holds the raster.',
    z
      .object({
        engine: z.literal('tesseract'),
        session: sessionSchema,
        /** Zero-based index, as `commands.ts` declares them. */
        page: z.number().int().nonnegative(),
        /** The models to read with, together (`eng+deu`). The contract's one list schema. */
        languages: ocrLanguagesSchema,
        /**
         * A rectangle of the page to read instead of all of it, in PDF user space.
         *
         * D6 row 6. Bounded by `ocrBoxSchema`'s own shape — four numbers — and
         * absent for a whole page, which is the same distinction `OcrRequest` makes
         * one layer in: *the page* and *a rectangle that happens to cover it* are
         * different requests.
         */
        region: ocrBoxSchema.optional(),
        /** The directory main granted this host READ on for the models. */
        modelDirectory: pathSchema,
      })
      .strict(),
    recognisedPageSchema,
    // A MODEL THAT CANNOT BE READ IS ITS OWN STATE, and not `ocr-failed`: the
    // two are answered by different people. A grant or a provisioning problem is
    // main's to fix; a page Tesseract will not read is this row's.
    ['no-such-session', 'ocr-failed', 'ocr-model-unreadable'],
  ),

  'engine/page-links': fileAnswered(
    'Reads one page’s links from a session this host holds.',
    z
      .object({
        session: sessionSchema,
        /** Zero-based index, as `commands.ts` declares them. */
        page: z.number().int().nonnegative(),
      })
      .strict(),
    z
      .object({
        /**
         * The page's links, bounded in COUNT rather than trusted.
         *
         * The host is hostile by invariant 25's own premise, so a document
         * claiming a hundred thousand links on one page is a peer deciding how
         * many bytes of our frame it spends. A page that genuinely carries more
         * than this is a page no reader can use a panel for.
         */
        links: z.array(engineLinkSchema).max(ENGINE_PAGE_LINKS_MAX),
        /** Whether the bound stopped the walk. See `engine/destinations`. */
        truncated: z.boolean(),
      })
      .strict(),
    ['no-such-session'],
  ),

  /**
   * One external link's address in full, named by its place among the page's links, so `main` reads
   * what a person asked to follow from the document rather than from the renderer (ADR-0167).
   */
  'engine/link-address': fileAnswered(
    'Reads one external link’s address in full, by its place among the page’s links, for a person following it.',
    z
      .object({
        session: sessionSchema,
        page: z.number().int().nonnegative(),
        /** The link's position in `engine/page-links`' answer for the same page. */
        index: z.number().int().nonnegative(),
      })
      .strict(),
    z.object({ uri: z.string().max(ENGINE_LINK_ADDRESS_MAX) }).strict(),
    // TWO REFUSALS BY NAME: no external link at that place, and an address too long to open as written. Neither is
    // a failure of the host, and main tells the person which.
    ['no-such-session', 'no-such-link', 'address-too-long'],
  ),

  /**
   * What a page tool would do to one page, read before it writes (the owner's N3): `readPageAdjustment`, the tools' own
   * decisions answered without writing. A word out.
   */
  'engine/page-adjustment': channel(
    'Answers whether a page tool would change one page of a session this host holds, and why not where it would not.',
    z
      .object({
        session: sessionSchema,
        /** Zero-based index, as `commands.ts` declares them. */
        page: z.number().int().nonnegative(),
        adjustment: z.enum(PAGE_ADJUSTMENTS),
      })
      .strict(),
    z.object({ outcome: z.enum(PAGE_ADJUSTMENT_OUTCOMES) }).strict(),
    ['no-such-session'],
  ),

  /**
   * One scanned page's ruled tables, read from its pixels, each cell holding the words of the page's text layer inside it
   * (ADR-0233). A shape this build owns, bounded here: tables, cells, lines and characters.
   */
  'engine/scan-tables': fileAnswered(
    'Reads the ruled tables of one scanned page from its pixels, in a session this host holds.',
    z
      .object({
        session: sessionSchema,
        /** Zero-based index, as `commands.ts` declares them. */
        page: z.number().int().nonnegative(),
      })
      .strict(),
    z
      .object({
        tables: z
          .array(
            z
              .object({
                columns: z.number().int().min(1).max(ENGINE_SCAN_TABLE_CELLS_MAX),
                rows: z
                  .array(
                    z
                      .array(
                        z
                          .array(
                            z
                              .object({
                                text: z.string().max(ENGINE_SCAN_TABLE_TEXT_MAX),
                                box: z.object({ x0: fillCoordinate, y0: fillCoordinate, x1: fillCoordinate, y1: fillCoordinate }).strict(),
                                size: z.number().nonnegative().max(10_000),
                                font: z
                                  .object({
                                    name: z.string().max(256),
                                    family: z.enum(['serif', 'sans-serif', 'monospace']),
                                    bold: z.boolean(),
                                    italic: z.boolean(),
                                  })
                                  .strict(),
                              })
                              .strict(),
                          )
                          .max(ENGINE_SCAN_TABLE_CELL_LINES_MAX),
                      )
                      .max(ENGINE_SCAN_TABLE_CELLS_MAX),
                  )
                  .max(ENGINE_SCAN_TABLE_CELLS_MAX),
                borders: z
                  .array(
                    z
                      .array(z.object({ top: z.boolean(), left: z.boolean(), bottom: z.boolean(), right: z.boolean() }).strict())
                      .max(ENGINE_SCAN_TABLE_CELLS_MAX),
                  )
                  .max(ENGINE_SCAN_TABLE_CELLS_MAX),
              })
              .strict(),
          )
          .max(ENGINE_SCAN_TABLES_MAX),
      })
      .strict(),
    ['no-such-session'],
  ),

  /**
   * One page's filled shapes and their colours — what a table cell's background is joined from
   * (`cellFills.ts`). A shape, not MuPDF's own format, so the host builds it and the schema bounds
   * it: the count, each coordinate, and each channel.
   */
  'engine/page-fills': fileAnswered(
    'Reads one page’s filled shapes from a session this host holds.',
    z
      .object({
        session: sessionSchema,
        /** Zero-based index, as `commands.ts` declares them. */
        page: z.number().int().nonnegative(),
      })
      .strict(),
    z
      .object({
        fills: z
          .array(
            z
              .object({
                box: z
                  .object({ x0: fillCoordinate, y0: fillCoordinate, x1: fillCoordinate, y1: fillCoordinate })
                  .strict(),
                rgb: z.tuple([fillChannel, fillChannel, fillChannel]).readonly(),
              })
              .strict(),
          )
          .max(ENGINE_PAGE_FILLS_MAX),
      })
      .strict(),
    ['no-such-session'],
  ),

  /**
   * Which writer rewrites one page's text ([ADR-0176](../../../../docs/DECISIONS/0176-a-page-holding-type-3-text-is-edited-in-its-own-content-stream-by-mupdf.md)
   * Decision 1): `operators` where the page's content shows text in a Type 3 font, `objects` everywhere else. One word,
   * so framed: nothing about the answer scales with the page.
   */
  'engine/page-rewrite': channel(
    'Reads which writer rewrites one page’s text, from a session this host holds.',
    z
      .object({
        session: sessionSchema,
        /** Zero-based index, as `commands.ts` declares them. */
        page: z.number().int().nonnegative(),
      })
      .strict(),
    z.object({ rewrite: textRewriteSchema }).strict(),
    ['no-such-session'],
  ),

  /**
   * Each font's face as its descriptor states it, and which of PDFium's text objects shows in which, for one page
   * ([ADR-0256](../../../../docs/DECISIONS/0256-a-type-3-runs-face-is-read-from-its-descriptor-by-mupdf.md)): `main`
   * asks it of a page the operator writer edits, to name the Type 3 runs PDFium reads as no font. Framed: the ranges are
   * as many as the page's font changes, bounded, and the answer says when it stopped.
   */
  'engine/text-faces': channel(
    'Reads each font’s descriptor face and the text objects in it, for one page of a session this host holds.',
    z
      .object({
        session: sessionSchema,
        /** Zero-based index, as `commands.ts` declares them. */
        page: z.number().int().nonnegative(),
      })
      .strict(),
    z
      .object({
        fonts: z
          .array(
            z
              .object({
                face: z.string().max(TEXT_FACE_NAME_MAX).nullable(),
                // ANY NUMBER A DESCRIPTOR STATES (zod 4 refuses NaN and both infinities by itself): `main` reads it as a
                // weight and decides nothing else by it.
                weight: z.number().nullable(),
              })
              .strict(),
          )
          .max(TEXT_FACE_FONTS_MAX),
        ranges: z
          .array(
            z
              .object({
                first: z.number().int().nonnegative(),
                last: z.number().int().nonnegative(),
                font: z.number().int().nonnegative().max(TEXT_FACE_FONTS_MAX - 1),
              })
              .strict(),
          )
          .max(TEXT_FACE_RANGES_MAX),
        truncated: z.boolean(),
      })
      .strict(),
    ['no-such-session'],
  ),

  /**
   * Which clip each text object of one page is drawn through, by the page's own content
   * ([ADR-0281](../../../../docs/DECISIONS/0281-a-run-carries-the-clip-its-content-draws-it-through.md) Decision 2):
   * `main` asks it before PDFium's run reads, which take it, so no run and no block spans two clips. Framed, bounded, and
   * the answer says when it stopped.
   */
  'engine/text-clips': channel(
    'Reads which clip each text object of one page is drawn through, for one page of a session this host holds.',
    z
      .object({
        session: sessionSchema,
        /** Zero-based index, as `commands.ts` declares them. */
        page: z.number().int().nonnegative(),
      })
      .strict(),
    textClipRangesSchema,
    ['no-such-session'],
  ),

  /**
   * What the operator writer does with a new word in each of a block's fonts, the read on open
   * ([ADR-0271](../../../../docs/DECISIONS/0271-the-edit-text-editor-is-rebuilt-on-the-kept-writer.md) section 5,
   * `blockFaces.ts`): asked once when a block is selected. The runs come already in the content's numbering
   * (`blockFaceRunsOf`), so no page's pre-read crosses for it.
   */
  'engine/block-faces': channel(
    'Reads which face the writer sets a new word in, for each font of one block’s runs.',
    z
      .object({
        session: sessionSchema,
        page: z.number().int().nonnegative(),
        form: formPathSchema.exactOptional(),
        runs: z
          .array(
            z
              .object({
                index: z.number().int().nonnegative(),
                object: z.number().int().nonnegative(),
                text: z.string().max(BLOCK_FACE_TEXT_MAX),
                box: z.object({ left: z.number(), bottom: z.number(), right: z.number(), top: z.number() }).strict(),
              })
              .strict(),
          )
          .min(1)
          .max(BLOCK_FACE_RUNS_MAX)
          .readonly(),
      })
      .strict(),
    z
      .object({
        fonts: z
          .array(
            z
              .object({
                own: z.boolean(),
                chosen: faceChoiceSchema.nullable(),
                candidates: z.array(faceChoiceSchema).max(BLOCK_FACE_CANDIDATES_MAX).readonly(),
                ink: wordsInkSchema.exactOptional(),
                unseen: z.literal(true).exactOptional(),
              })
              .strict(),
          )
          .max(BLOCK_FACE_FONTS_MAX)
          .readonly(),
        runs: z.array(z.number().int().nonnegative().max(BLOCK_FACE_FONTS_MAX - 1).nullable()).max(BLOCK_FACE_RUNS_MAX).readonly(),
      })
      .strict(),
    ['no-such-session'],
  ),

  /**
   * One page's word boxes ([ADR-0137](../../../../docs/DECISIONS/0137-a-words-box-is-the-engines-read-on-request.md)):
   * each line's text and box, and each token's box as the union of its characters' quads. A shape the host builds, so
   * the schema bounds it — the token total by {@link ENGINE_WORD_BOXES_MAX}, which the reader itself stops at, and each
   * line's text by the text layer's own line length.
   */
  'engine/word-boxes': fileAnswered(
    'Reads one page’s word boxes from a session this host holds.',
    z
      .object({
        session: sessionSchema,
        /** Zero-based index, as `commands.ts` declares them. */
        page: z.number().int().nonnegative(),
      })
      .strict(),
    z
      .object({
        lines: z
          .array(
            z
              .object({
                text: z.string().max(ENGINE_WORD_LINE_MAX),
                box: z.object({ x0: z.number(), y0: z.number(), x1: z.number(), y1: z.number() }).strict(),
                boxes: z.array(z.number()).max(ENGINE_WORD_BOXES_MAX * 4),
              })
              .strict(),
          )
          .max(ENGINE_WORD_BOXES_LINES_MAX),
        truncated: z.boolean(),
      })
      .strict(),
    ['no-such-session'],
  ),

  /**
   * The document's outline, flattened.
   *
   * **WHOLE-DOCUMENT, and that does not breach invariant 11.** L11 forbids a
   * payload that scales with the document *per operation*; an outline scales
   * with the number of headings an author wrote, which is a property of the
   * document's structure and not of its size. A thousand-page scan has none. It
   * is read once when a document opens rather than per page, so there is no
   * per-operation growth to bound.
   *
   * Bounded anyway, by count, because the host is hostile by invariant 25's own
   * premise — at {@link ENGINE_DESTINATIONS_MAX}, derived and past any real
   * outline. The whole outline crosses to `main` here in a file; the renderer
   * receives it in parts (`document.destinations`).
   */
  'engine/destinations': fileAnswered(
    'Reads the document’s outline from a session this host holds.',
    z.object({ session: sessionSchema }).strict(),
    z
      .object({
        destinations: z.array(engineDestinationSchema).max(ENGINE_DESTINATIONS_MAX),
        /** Whether the bound stopped the walk. See `engine/duplicate-pages`. */
        truncated: z.boolean(),
      })
      .strict(),
    ['no-such-session'],
  ),

  /**
   * The document's optional-content groups.
   *
   * Whole-document for `engine/destinations`' reason: layers are a property of
   * the document's structure, read once when it opens, and a design carries a
   * handful rather than one per page.
   */
  'engine/layers': fileAnswered(
    'Reads the document’s optional-content groups from a session this host holds.',
    z.object({ session: sessionSchema }).strict(),
    z
      .object({
        layers: z.array(engineLayerSchema).max(ENGINE_LAYERS_MAX),
        /** Whether the bound stopped the walk. See `engine/destinations`. */
        truncated: z.boolean(),
      })
      .strict(),
    ['no-such-session'],
  ),

  /**
   * Every font the document names (the owner's B2.8): whole-document for `engine/layers`' reason, a property of the
   * document's resources read when a picker opens over it, and bounded by the picker's own list bound.
   */
  /** Where each kind of page stamp is (ADR-0246 Decision 2), in the shape the renderer's `document.pageMarks` answers. */
  'engine/pageMarks': fileAnswered(
    'Reads where each kind of page stamp is, from a session this host holds.',
    z.object({ session: sessionSchema }).strict(),
    pageMarksSchema,
    ['no-such-session'],
  ),

  /**
   * The document's own information (ADR-0283): the six it states, which copies it has, and the read-only facts. IN A
   * FILE, `engine/fonts`' route: eight texts of up to 4,096 characters each can pass a frame once escaped.
   */
  'engine/document-information': fileAnswered(
    'Reads the document’s own information from a session this host holds.',
    z.object({ session: sessionSchema }).strict(),
    documentInformationSchema,
    ['no-such-session'],
  ),

  'engine/fonts': fileAnswered(
    'Reads every font the document names from a session this host holds.',
    z.object({ session: sessionSchema }).strict(),
    z
      .object({
        fonts: z.array(documentFontSchema).max(MAX_FONT_FAMILIES),
        /** Whether the bound stopped the walk. See `engine/layers`. */
        truncated: z.boolean(),
      })
      .strict(),
    ['no-such-session'],
  ),

  /**
   * Reads and verifies every signature the document carries.
   *
   * ## It runs HERE because a PKCS#7 is a stranger's bytes
   *
   * Invariant 25 names the process a document is parsed in, and an ASN.1 parse
   * over a signature blob is exactly that. `main` holds the document's bytes
   * and serves ranges out of them without reading their structure; a reader
   * there would be the first thing to change that.
   *
   * ## It needs the SERIALISED bytes, and the host makes them
   *
   * A signature's `/ByteRange` indexes into a file, so verification needs one.
   * The host serialises its own session rather than main sending bytes back
   * down the pipe — which would be the document crossing in the direction §9.17
   * spends its budget keeping it out of.
   *
   * **What it verifies is the DIGEST, not the trust chain.** ADR-0054 says so
   * in its own words: chain building, revocation and trust anchors are a
   * different question, and answering half of it under a name that sounds like
   * all of it is the green check that verifies nothing.
   */
  'engine/signatures': fileAnswered(
    'Reads and verifies the signatures in a session this host holds.',
    z.object({ session: sessionSchema }).strict(),
    z
      .object({ signatures: z.array(engineSignatureSchema).max(ENGINE_SIGNATURES_MAX) })
      .strict(),
    ['no-such-session', 'signatures-unreadable', 'signatures-failed'],
  ),

  /**
   * How many signatures the document carries and whether the NEXT SAVE keeps them — Part F's warning before a
   * signature-breaking save. Answered from the writer's own decision about that save (`signaturesKeptBySave`), so
   * nothing is serialised to ask and the answer cannot disagree with the save that follows. Not whether the save keeps
   * a backup: that is the document's fact in main (ADR-0139), which no rebuild of this host's session can lose.
   */
  'engine/signatures-kept': channel(
    'Says whether the next save of a session this host holds keeps its signatures.',
    z.object({ session: sessionSchema }).strict(),
    // A COUNT, unbounded but for being an integer: it crosses as one number, and bounding it at the list's
    // ENGINE_SIGNATURES_MAX made every save of a document with more signatures fail (table A row 14).
    // AND THE CERTIFICATION (ADR-0291), which main's lane asks before every command: what it allows, and who.
    z
      .object({
        signatures: z.number().int().nonnegative(),
        kept: z.boolean(),
        certification: z
          .object({ level: certificationLevelSchema, signer: z.string().max(ENGINE_SIGNATURE_FIELD_MAX) })
          .strict()
          .nullable(),
      })
      .strict(),
    ['no-such-session'],
  ),

  /**
   * The interchange records for named annotations — the annotation clipboard's copy (2026-09-21).
   *
   * ## The records cross to MAIN and stop there
   *
   * Main holds the clipboard, because a paste is an `importAnnotations` and that kind is withheld
   * from the renderer (a command carrying bytes is unrepresentable there, B5). So this answer is
   * read by main, kept by main, and minted back into a command by main; the renderer is told a
   * count and never a record.
   *
   * ## Positional, with `null` for a mark that makes no record
   *
   * `readInterchangeRecordsAt`'s shape, so a caller can say WHICH of the marks it asked about is
   * not exchangeable rather than lining up a shorter list by guesswork. Bounded by the removal
   * bound, which is how many marks a person can select and act on at once.
   */
  'engine/annotation-records': fileAnswered(
    'Reads the exchangeable entries of named annotations on one page.',
    z
      .object({
        session: sessionSchema,
        page: z.number().int().nonnegative(),
        indices: z.array(z.number().int().nonnegative()).min(1).max(MAX_REMOVED_ANNOTATIONS),
      })
      .strict(),
    z
      .object({
        /**
         * The copyable records in the interchange's own JSON, or `''` when none was. TEXT rather
         * than records because main keeps it without reading it — main may not load the module
         * that owns the format — and bounded by the importer's own byte bound, since a paste
         * hands exactly this to it.
         */
        json: z.string().max(MAX_ANNOTATION_DATA_BYTES),
        /** Which of `indices` made it in, positionally — a mark this build does not exchange is `false`. */
        copyable: z.array(z.boolean()).max(MAX_REMOVED_ANNOTATIONS),
      })
      .strict(),
    ['no-such-session', 'no-such-annotation'],
  ),

  'engine/annotations': fileAnswered(
    'Lists every annotation in a session this host holds, in page order.',
    z.object({ session: sessionSchema }).strict(),
    z
      .object({
        annotations: z.array(engineAnnotationSchema).max(ENGINE_ANNOTATIONS_MAX),
        /** Whether the bound stopped the walk. See `engine/duplicate-pages`. */
        truncated: z.boolean(),
      })
      .strict(),
    ['no-such-session'],
  ),

  'engine/annotation-words': fileAnswered(
    'Reads one annotation’s own words whole, for an editor whose listing was cut.',
    z
      .object({
        session: sessionSchema,
        page: z.number().int().nonnegative(),
        index: z.number().int().nonnegative(),
      })
      .strict(),
    z
      .object({
        /** The words, to `MAX_ANNOTATION_TEXT`: the most an edit can write back. */
        text: z.string().max(MAX_ANNOTATION_TEXT),
        /** Whether that is all of them; `false` is a note past the bound, which an editor may not start from. */
        whole: z.boolean(),
      })
      .strict(),
    ['no-such-session', 'no-such-annotation'],
  ),

  'engine/form-fields': fileAnswered(
    'Lists every AcroForm field in a session this host holds, in page order.',
    z.object({ session: sessionSchema }).strict(),
    z
      .object({
        fields: z.array(engineFormFieldSchema).max(ENGINE_FORM_FIELDS_MAX),
        /** Whether the bound stopped the walk. See `engine/duplicate-pages`. */
        truncated: z.boolean(),
      })
      .strict(),
    ['no-such-session'],
  ),

  /**
   * Writes the form's data out, in one of three encodings, to the granted area.
   *
   * ## The FILE goes through the granted directory, for `engine/extract`'s
   * reason
   *
   * An export is a second document's bytes rather than an answer about this
   * one, and it is built where the engine is because reading the fields reaches
   * MuPDF (invariant 20). Answering the bytes on this pipe would be a payload
   * that scales with the form.
   *
   * ## And there is a reason a channel answering the FIELDS would not do
   *
   * `engine/form-fields` already crosses every field, so a serialiser in main
   * looks free. It is not: that answer is bounded — a value is sliced at
   * `ENGINE_FORM_FIELD_TEXT_MAX` and the list stops at `ENGINE_FORM_FIELDS_MAX`
   * — because it feeds a panel a person reads. An export built from it would be
   * silently truncated at both bounds, which is this row's own subject wearing
   * a boundary's clothes. So the export reads the document, and the bounds that
   * exist for a panel stay where they belong.
   */
  'engine/exportFormData': channel(
    'Writes a session’s form data to a file in the output directory.',
    z
      .object({
        session: sessionSchema,
        // HTML FORM DATA TOO, which only a push button's Submit sends (ADR-0259 Decision 6).
        format: encodedFormDataFormatSchema,
        // THE FIELDS A SUBMISSION NAMES, by the one rule an action's names are read by; absent is every field.
        fields: actionFieldsSchema.exactOptional(),
        into: outputNameSchema,
      })
      .strict(),
    // A COUNT, for `engine/serialise`'s reason: main knows where it asked for
    // the bytes and cannot know how many arrived without being told.
    z.object({ bytes: z.number().int().nonnegative() }).strict(),
    // `unrepresentable` IS SEPARATE FROM `export-failed`, because it is the one
    // failure that names a different format the user can choose instead — XFDF
    // cannot carry a control character and the other two can. Folding it into
    // the general code would tell them the export failed and nothing they could
    // act on.
    ['no-such-session', 'export-failed', 'unrepresentable'],
  ),

  /**
   * Writes the document's annotations out, in one of three encodings, to the granted area
   * (ADR-0077).
   *
   * `engine/exportFormData`'s route and both its reasons: the file is a second document's bytes,
   * and `engine/annotations` is bounded for a panel and carries a kind and a box rather than the
   * entries an export needs.
   */
  'engine/exportAnnotations': channel(
    'Writes a session’s annotations to a file in the output directory.',
    z
      .object({ session: sessionSchema, format: annotationDataFormatSchema, into: outputNameSchema })
      .strict(),
    z.object({ bytes: z.number().int().nonnegative() }).strict(),
    ['no-such-session', 'export-failed', 'unrepresentable'],
  ),

  /**
   * Where one page's fields probably are, on a page that has none.
   *
   * **Per PAGE and not per document**, unlike `engine/form-fields` beside it,
   * and the difference is what the answer is for: the field list feeds a panel
   * that describes the whole form, and this feeds a proposal a person reviews
   * on the page in front of them. Walking every page of a long document to
   * offer a hundred candidates is a question nobody asked.
   */
  'engine/flat-fields': fileAnswered(
    'Proposes where a flat page’s form fields probably are.',
    z.object({ session: sessionSchema, page: z.number().int().nonnegative() }).strict(),
    z
      .object({
        candidates: z
          .array(
            z
              .object({
                rect: annotationRectSchema,
                label: z.string().max(ENGINE_FLAT_LABEL_MAX),
                name: z.string().max(ENGINE_FLAT_LABEL_MAX),
                kind: z.enum(FLAT_FIELD_KINDS),
                option: z.string().min(1).max(ENGINE_FLAT_LABEL_MAX).optional(),
                shown: displayBoxSchema,
              })
              .strict(),
          )
          .max(ENGINE_FLAT_CANDIDATES_MAX),
        /** Whether the bound stopped the walk. See `engine/duplicate-pages`. */
        truncated: z.boolean(),
        /** How many places that look like a field already hold one, left out so none is made twice. */
        alreadyFields: z.number().int().nonnegative(),
      })
      .strict(),
    ['no-such-session'],
  ),

  /**
   * What each named field's properties are (ADR-0193): the Properties pane's read.
   *
   * A SEPARATE CHANNEL and not members of `engine/form-fields`, whose answer is bounded by the smallest field: a tooltip
   * and a list of choices per field would put its worst case past the answer ceiling. This one is bounded by the handles
   * it is asked for (`MAX_READ_FIELDS`), so an answer cannot outgrow the request. `null` is a handle that no longer
   * names its field.
   */
  'engine/field-properties': fileAnswered(
    'Reads the properties of the named form fields.',
    z.object({ session: sessionSchema, fields: z.array(formFieldHandleSchema).min(1).max(MAX_READ_FIELDS).readonly() }).strict(),
    z.object({ fields: z.array(formFieldReadSchema.nullable()).max(MAX_READ_FIELDS).readonly() }).strict(),
    ['no-such-session'],
  ),

  /**
   * What one push button does, step by step (ADR-0259 Decision 3). One button, `engine/field-properties`' reason for a
   * channel of its own; FILE-ANSWERED because one chain of actions each naming fields is past a frame at its worst.
   */
  'engine/button-actions': fileAnswered(
    'Reads what one push button does, on each trigger, in order.',
    z.object({ session: sessionSchema, field: formFieldHandleSchema }).strict(),
    z.object({ steps: buttonStepsSchema.nullable() }).strict(),
    ['no-such-session'],
  ),

  /**
   * What importing a data file would do to this form, without doing it: how many fields it fills, which it leaves and why.
   *
   * A READ that parses a file, so it runs here for invariant 20's reason: the file is hostile input. The file crosses
   * as an ASSET in the session's snapshot directory, `engine/applyPdfLib`'s door, and is read from there. Bounded where
   * the wire is: {@link ENGINE_IMPORT_SKIPS_MAX} names, each cut to {@link ENGINE_IMPORT_SKIP_NAME_MAX}, and the rest
   * counted.
   */
  'engine/annotation-import-plan': channel(
    'Plans which comments can be placed in this session, and reports every shortfall.',
    z.object({ session: sessionSchema, format: annotationDataFormatSchema, asset: outputNameSchema }).strict(),
    annotationImportReportSchema,
    ['no-such-session', 'asset-missing', 'plan-failed'],
  ),
  'engine/form-import-plan': channel(
    'Plans what a form data file would fill in this session’s form, and reports it.',
    z.object({ session: sessionSchema, format: formDataImportFormatSchema, asset: outputNameSchema }).strict(),
    z
      .object({
        filled: z.number().int().nonnegative(),
        named: z.number().int().nonnegative(),
        matched: z.number().int().nonnegative(),
        skipped: z.array(importSkippedSchema).max(ENGINE_IMPORT_SKIPS_MAX).readonly(),
        more: z.number().int().nonnegative(),
      })
      .strict(),
    ['no-such-session', 'asset-missing', 'plan-failed'],
  ),

  /**
   * The barcodes on one page (ADR-0076).
   *
   * Read HERE because the page's raster is a document's pixels and zxing-cpp is a C++ decoder:
   * a crafted symbol is input to it, so it is decoded inside invariant 25's containment. The
   * raster itself never crosses; what does is a symbology name and a text per barcode.
   */
  'engine/page-barcodes': fileAnswered(
    'Reads the barcodes on one page of a session this host holds.',
    z.object({ session: sessionSchema, page: z.number().int().nonnegative() }).strict(),
    z
      .object({
        barcodes: z
          .array(
            z
              .object({
                // zxing-cpp's own names, the longest 14 characters (`TelepenNumeric`, zxing-wasm
                // 3.1.4's `BARCODE_FORMATS`). Bounded rather than closed, because a closed list
                // here would import the decoder's package into the channel map every process
                // loads; the renderer shows the name as data, never as a message key.
                format: z.string().min(1).max(32),
                text: z.string().max(ENGINE_BARCODE_TEXT_MAX),
                // WHERE IT IS, in the page's display space at scale 1 (points): the decoder reports pixels of the raster
                // it was given, and the host divides by the scale the raster was made at.
                box: displayBoxSchema,
              })
              .strict(),
          )
          .max(ENGINE_BARCODES_MAX),
        /** Whether the bound stopped the list. See `engine/duplicate-pages`. */
        truncated: z.boolean(),
      })
      .strict(),
    ['no-such-session', 'barcode-read-failed'],
  ),

  /**
   * The PDF/UA-1 object rules for a whole document (ADR-0078).
   *
   * A read of the catalog, the structure tree and every page's annotations and fonts, all MuPDF's
   * object model, so it runs here. The answer is a fixed set of rules, each with a count and at
   * most sixteen pages — bounded by the rule set, never by the document.
   */
  'engine/accessibility-check': channel(
    'Checks a session’s document against the PDF/UA-1 rules its objects can decide.',
    z.object({ session: sessionSchema }).strict(),
    z
      .object({
        rules: z
          .array(
            z
              .object({
                clause: z.string().max(16).regex(/^\d+(?:\.\d+){0,3}$/u),
                test: z.number().int().positive().max(99),
                verdict: z.enum(['passed', 'failed', 'not-applicable', 'not-determined']),
                count: z.number().int().nonnegative(),
                pages: z.array(z.number().int().nonnegative()).max(16).readonly(),
                spots: accessibilitySpotsSchema,
              })
              .strict(),
          )
          .max(32)
          .readonly(),
        humanChecks: z.array(z.enum(HUMAN_CHECKS)).max(HUMAN_CHECKS.length).readonly(),
      })
      .strict(),
    ['no-such-session'],
  ),

  'engine/duplicate-pages': fileAnswered(
    'Groups pages of a session this host holds whose content and resources are identical.',
    z.object({ session: sessionSchema }).strict(),
    z
      .object({
        groups: z.array(engineDuplicateGroupSchema).max(ENGINE_DUPLICATE_PAGES_MAX),
        /**
         * Whether the bound stopped the report.
         *
         * Computed on THIS side, because only the side that walked the document
         * knows there was more. Main receiving a full array and inferring
         * truncation from its length would be inferring it from the bound it
         * already knows — which answers *you asked for that many* every time.
         */
        truncated: z.boolean(),
      })
      .strict(),
    ['no-such-session'],
  ),

} as const;

export type EngineChannels = typeof engineChannels;

/**
 * The declared failures.
 *
 * `no-such-session` is **an outcome rather than a defect**, and named rather
 * than left to `internal`, because it is reachable without anything being
 * wrong: a host dies, main rebuilds it, and a call issued against the old
 * session arrives at the new process. The supervisor's answer to that is a
 * rebuild, which it cannot decide from an opaque `internal`.
 *
 * `open-failed` and `serialise-failed` are named for a different reason, and it
 * is the one that matters here: they are the **document's** fault, not the
 * host's. A file that is not a PDF, or a save the engine refuses, must not
 * reach the supervisor as evidence that the host is unhealthy — invariant 25's
 * premise is that a host death is a plausible compromise signal, and a
 * rebuild-and-retry loop driven by a document that will never parse is exactly
 * the runaway Decision 9a bounds. Distinguishable codes are what let the
 * supervisor decline to count them.
 */
export type EngineFailureCode =
  | 'no-such-session'
  | 'open-failed'
  | 'serialise-failed'
  // THE DOCUMENT'S SHAPE, for `serialise-failed`'s reason: a save that would nest past the engine's stack, refused
  // before it was attempted (`saveDepth.ts`), with whether the outline is the deep chain.
  | 'structure-too-deep'
  | 'outline-too-deep'
  // AN APPENDED SAVE THE FILE COULD NOT TAKE (ADR-0291 question 4): the document's, so never a host death.
  | 'append-refused'
  // THE DOCUMENT'S FAULT, joining the two above for their reason. An extract
  // whose page list the document cannot satisfy, or a graft the engine refuses,
  // is a statement about that document — and it must not reach the supervisor
  // as evidence the host is unhealthy, because a rebuild-and-retry loop driven
  // by a request that will never succeed is the runaway Decision 9a bounds.
  | 'extract-failed'
  // The third of that class, and a snapshot's refusals are all of that shape: a
  // page the document does not have, a page that displays no region, a region
  // with no extent, a scale outside its bounds. None of them says anything
  // about the host's health.
  | 'snapshot-failed'
  // OURS, and it is the only code here that is. The asset a command named is
  // not in the directory this session reads, which means main wrote it and it
  // went, or main did not write it at all — a defect on our side of the pipe
  // either way. It is a code rather than a throw because the alternative is the
  // handler calling an apply with no bytes to give it, and a distinguishable
  // answer is what stops the supervisor reading our own bug as a sick host.
  | 'asset-missing'
  // NOT THE HOST'S, and it is where ADR-0048's withdrawn Decision 3 went. A
  // byte-image host is handed an image per call, so a document it cannot parse
  // is a per-call outcome; that used to be `open-failed` at `engine/open`, and
  // main answers a failed open by POISONING the document — right for the engine
  // a document is read through, wrong for one only needed to edit.
  //
  // ONE CODE FOR TWO CAUSES, deliberately: a document this engine cannot parse,
  // and a request this document cannot satisfy — a page or an object index it
  // does not have. They are one code because the axis a code exists to separate
  // is *is the host sick*, and neither of them is; main refuses the command
  // either way, and the supervisor rebuilds for neither. A pair of codes here
  // would be two names for one decision.
  | 'engine-refused'
  // A THIRD REFUSAL THAT IS NOT THE HOST'S, and its own code because it answers
  // a different question: not *is the host sick* but *what can the person do*.
  // An in-place edit whose typed text the page's font cannot carry is refused
  // before anything is generated (ADR-0096), and main turns this into the
  // sentence that says so — where `engine-refused` becomes `internal` with an
  // incident id, for a document the engine could not work with.
  | 'text-not-writable'
  // AND ONE OCCURRENCE NAMED BY ITS POINT that no single text object holds there (ADR-0156): the person's too.
  | 'text-not-in-place'
  // AND A REPLACEMENT THAT WOULD CHANGE NOTHING, which makes no version (ADR-0169 Decision 6): the person's too.
  | 'nothing-to-replace'
  // AND A REPLACEMENT THAT WOULD MOVE THE TEXT AFTER IT on its line, which a Replace cannot do (`replaceLineRule.ts`).
  | 'replace-moves-line'
  // AND A BLOCK EDIT SENT THE WORDS ITS BLOCKS ALREADY SAY, and nothing else (ADR-0260): an answer, never an incident.
  | 'text-unchanged';
