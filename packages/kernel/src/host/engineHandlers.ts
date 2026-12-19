import type {
  AnnotationDataFormat,
  ButtonStep,
  CommandOfKind,
  DocumentInformation,
  EncodedFormDataFormat,
  FormDataImportFormat,
  FormFieldHandle,
  FormFieldRead,
  FormPath,
  FormsLeftOut,
  Handlers,
  PageAdjustment,
  PageAdjustmentOutcome,
  PageMarksRead,
  PageSet,
} from '@monstera/contract';
import { cappedBoxes } from '@monstera/contract/host';

import type { KindsRoutedTo } from '../commandRouting.js';
import type { CommandExecution } from '../commandSpecs.js';
import type { ByteImage, DocumentAccess, DrawnBoxes, EngineWriter, MupdfSession, PreReadValue } from '../engineSeam.js';
import { BlockUnchangedError, EditRefusedError, TextNotWritableError } from '../textEditRefusals.js';
// A VALUE IMPORT for the same reason the two below it are: `DocumentLocked` is
// how this handler tells an encrypted document from an unreadable one, and the
// alternative was keying on the wording of an error message. `engineSeam.ts`
// loads no engine.
import { DocumentLocked } from '../engineSeam.js';
import type { PageGeometryReader } from '../pageGeometry.js';
import type { ListedDestinations } from '../destinations.js';
import type { ListedLayers } from '../layers.js';
import type { ListedDocumentFonts } from '../documentFonts.js';
import type { ReadSignature } from '../signatureRead.js';
import type { PlaceholderRequest, PreparedSignature } from '../signatureHole.js';
import type { FlatFieldCandidate } from '../flatFields.js';
import type { ImportReport } from '../formData.js';
import type { readAnnotationImportPlan } from '../annotationInterchange.js';
import type { ListedField } from '../formFields.js';
import type { SignatureFacts } from '../signatureRead.js';
import type { ProtectedWriting } from '../documentProtection.js';
import type { ListedAnnotation } from '../pageAnnotations.js';
// A VALUE IMPORT, and the only one in this file's import list that is not a
// type. `OcrModelUnreadableError` is how the handler below tells a missing model
// from a page that would not recognise, and the alternative was keying on the
// wording of an error message. The class is declared beside `recognisePage` and
// not beside the WASM it loads — importing the name costs this module nothing,
// because nothing in `ocrRecognise.ts` instantiates a core until
// `recognisePage` is called.
import {
  OcrModelUnreadableError,
  type OcrRequest,
  type RecognisedPage,
} from '../ocrRecognise.js';
import type { PageFill } from '../cellFills.js';
import type { ScanTable } from '../scanTableShape.js';
import type { PageRewrite } from '../pageRewrite.js';
import type { TextClipRanges } from '../textClipRanges.js';
import type { TextFaces } from '../textFaceRanges.js';
import type { BlockFaceRun, BlockFaces } from '../blockFaceAnswer.js';
import type { LinkAddress, ListedPageLinks } from '../pageLinks.js';
import type { PageWordBoxes } from '../wordBoxes.js';
import type { PageTextRead } from '../textStructure.js';
import type { AccessibilityReport } from '../accessibilityRules.js';
import type { FoundBarcode } from '../barcodeReader.js';
import type { DuplicatePageGroup } from '../pageDuplicates.js';
import type { PageImageRequest } from '../pageImages.js';
import type { RegionRequest, RegionSnapshot } from '../pageSnapshot.js';
import type { WordMode } from '../wordDocument.js';
import type { ContainmentProbePaths, ContainmentReport } from './containment.js';
import {
  ENGINE_BARCODE_TEXT_MAX,
  ENGINE_BARCODES_MAX,
  ENGINE_DUPLICATE_PAGES_MAX,
  type EngineChannels,
  MAX_WRITER_NOTE,
  MAX_WRITER_NOTES,
  type MupdfWireCommand,
  joinAsset,
  joinPlaceholderAsset,
  taggedPrior,
} from './engineChannels.js';
import { pdfLibRefusalCodeOf, pictureRefusalCodeOf, placeholderRefusalCodeOf, protectionRefusalCodeOf } from './hostRefusals.js';
import { fittedList } from './answerFit.js';
import { boundPageText } from './pageTextBound.js';
import { type CopyEngine, openCopy } from '../openCopy.js';

/**
 * Reads one page's structured text as MuPDF's own JSON.
 *
 * Injected rather than imported for {@link PageGeometryReader}'s reason: a
 * handler proof must be able to drive this channel without a parsed document,
 * and `packages/kernel` is the host body — so its proofs must not need a native
 * library to decide whether a handler is correct.
 *
 * **The JSON is not parsed here.** `parsePageText` is the one reader of that
 * format, and this channel answers MuPDF's own JSON so no second format for the
 * same answer exists. The Word export (`engine/word`) calls that same reader in
 * this process, which is B3a's one reader called twice, not a second one
 * (ADR-0072's amendment of 2026-10-01).
 *
 * **It takes a read's NAME**, never an option string: the substrate composes the
 * options from the name, so a request crossing the pipe cannot choose what
 * `fz_parse_stext_options` is handed (ADR-0065).
 */
export type HostPageTextReader = (
  session: MupdfSession,
  page: number,
  read: PageTextRead,
) => Promise<string>;

/**
 * The text layer's read: the substrate's JSON and the page's letters from ONE structured text, and how many text lines
 * the letters' walk gave (`readPageTextWithLetters`). Injected for {@link HostPageTextReader}'s reason.
 */
export type HostPageTextLettersReader = (
  session: MupdfSession,
  page: number,
) => Promise<{ readonly json: string; readonly letters: Uint8Array; readonly walked: number }>;

/**
 * Reads one page's links.
 *
 * Injected for `HostPageTextReader`'s reason: the handler proof drives this
 * channel with no parsed document, and `packages/kernel` is the host body, so
 * its proofs must not need a native library to decide whether a handler is
 * correct.
 *
 * **The shape IS interpreted here**, unlike the text beside it, and the channel
 * says why: a link is three values MuPDF hands back through an API rather than
 * a format anybody owns, so there is no serialisation for a second reader to
 * disagree with.
 */
export type HostPageLinksReader = (
  session: MupdfSession,
  page: number,
) => Promise<ListedPageLinks>;

/** Reads one external link's address in full, by its place on its page (ADR-0167). */
export type HostLinkAddressReader = (session: MupdfSession, page: number, index: number) => Promise<LinkAddress>;

/** Reads one page's filled shapes — what a table cell's background is joined from. */
export type HostPageFillsReader = (session: MupdfSession, page: number) => Promise<readonly PageFill[]>;

/** Reads one scanned page's ruled tables from its pixels (ADR-0233): `readScanTables` in the host. */
export type HostScanTablesReader = (session: MupdfSession, page: number) => Promise<readonly ScanTable[]>;

/** What a page tool would do to one page, read before it writes (N3): `readPageAdjustment` in the host. */
export type HostPageAdjustmentReader = (
  session: MupdfSession,
  page: number,
  adjustment: PageAdjustment,
) => Promise<PageAdjustmentOutcome>;

/** Which writer rewrites one page's text (ADR-0176 Decision 1): `readPageRewrite` in the host. */
export type HostPageRewriteReader = (session: MupdfSession, page: number) => Promise<PageRewrite>;

/** One page's fonts' descriptor faces and the text objects in each (ADR-0256): `readTextFaces` in the host. */
export type HostTextFacesReader = (session: MupdfSession, page: number) => Promise<TextFaces>;

/** Which clip each text object of one page is drawn through (ADR-0281): `readTextClips` in the host. */
export type HostTextClipsReader = (session: MupdfSession, page: number) => Promise<TextClipRanges>;

/** One page's word boxes (ADR-0137): `readPageWordBoxes` in the host, `remoteMupdfWordBoxes` across the pipe. */
export type HostWordBoxesReader = (session: MupdfSession, page: number) => Promise<PageWordBoxes>;

/** What the writer does with a new word in each font of a block (ADR-0271 section 5): `readBlockFaces` in the host. */
export type HostBlockFacesReader = (
  session: MupdfSession,
  at: { readonly page: number; readonly form?: FormPath | undefined },
  runs: readonly BlockFaceRun[],
) => Promise<BlockFaces>;

/**
 * Recognises one page's text and word boxes.
 *
 * Injected for the readers above's reason, with a second one that is specific to
 * it: `ocrRecognise.ts` instantiates a WASM engine, so a handler proof that
 * imported it would load 2.8 MB of Tesseract to decide whether a session lookup
 * refuses an unknown token. The composition root supplies the real one.
 *
 * **The boxes it answers are in PDF user space.** The conversion from Tesseract's
 * raster pixels belongs to the module that rasterised, which is the one place
 * holding both the matrix and the page's box; a handler that converted would be
 * the second place that knows the dpi.
 */
export type HostOcrReader = (
  session: MupdfSession,
  // THE READER'S OWN REQUEST TYPE plus the directory, rather than a third spelling
  // of the fields: `OcrRequest` is what a caller in main asks for and `recognisePage`
  // is what answers it, so a region added there arrives here without an edit.
  request: OcrRequest & { readonly modelDirectory: string },
) => Promise<RecognisedPage>;

/**
 * Reads the document's outline.
 *
 * Injected for the two readers above's reason. Takes no page: an outline is a
 * property of the document, and a per-page parameter would be a signature
 * inviting a caller to ask a question this has no answer to.
 */
export type HostDestinationsReader = (session: MupdfSession) => Promise<ListedDestinations>;

/** Reads the document's layers. Injected for the readers above's reason. */
export type HostLayersReader = (session: MupdfSession) => Promise<ListedLayers>;

/** Reads every font the document names. Injected for the readers above's reason. */
export type HostFontsReader = (session: MupdfSession) => Promise<ListedDocumentFonts>;

/** Reads the document's own information (ADR-0283). Injected for the readers above's reason. */
export type HostDocumentInformationReader = (session: MupdfSession) => Promise<DocumentInformation>;

/** Reads where each kind of page stamp is (ADR-0246). Injected for the readers above's reason. */
export type HostPageMarksReader = (session: MupdfSession) => Promise<PageMarksRead>;

/**
 * Reading and verifying a document's signatures.
 *
 * Takes the SERIALISED bytes beside the session, unlike every other reader
 * here, and that is what a `/ByteRange` is: an index into a file rather than a
 * question about a parse.
 */
export type HostSignaturesReader = (
  session: MupdfSession,
  bytes: ByteImage,
) => Promise<readonly ReadSignature[]>;

/**
 * Lists every annotation in the document. Injected for the readers above's
 * reason, and it answers the WHOLE document rather than one page — a panel asks
 * where the comments are, which is a question about all of it.
 *
 * The truncation flag comes back from the reader rather than being computed
 * here, because only the walk knows there was more.
 */
export type HostAnnotationsReader = (session: MupdfSession) => Promise<{
  readonly annotations: readonly ListedAnnotation[];
  readonly truncated: boolean;
}>;

/**
 * The clipboard's copy — `copyAnnotationData`: the copyable records serialised in the interchange's
 * own JSON, and which of `indices` made it in. Throws `RangeError` for an index past the walk, which
 * the handler answers as `no-such-annotation`.
 */
export type HostAnnotationRecordsReader = (
  session: MupdfSession,
  page: number,
  indices: readonly number[],
) => Promise<{ readonly json: string; readonly copyable: readonly boolean[] }>;

/**
 * One mark's own words, whole — `readAnnotationWords`, for an editor whose listing was cut. Throws `RangeError` for a
 * handle past the walk, which the handler answers as `no-such-annotation`, {@link HostAnnotationRecordsReader}'s rule.
 */
export type HostAnnotationWordsReader = (
  session: MupdfSession,
  page: number,
  index: number,
) => Promise<{ readonly text: string; readonly whole: boolean }>;

/**
 * Lists every AcroForm field. {@link HostAnnotationsReader}'s shape and its
 * reasons, over the walk that shares no entries with it: measured 2026-09-07, a
 * page carrying seven widgets answers zero annotations, so this cannot be a
 * projection of the list next to it.
 */
export type HostFormFieldsReader = (session: MupdfSession) => Promise<{
  readonly fields: readonly ListedField[];
  readonly truncated: boolean;
}>;

/**
 * Groups pages that are the same page. Injected for the readers above's reason.
 *
 * It answers the **whole** set and the bound is applied where the answer is
 * assembled, not here: a reader that clipped would have to decide what
 * *truncated* means, which is the channel's question and not a document's.
 */
export type HostDuplicatesReader = (
  session: MupdfSession,
) => Promise<readonly DuplicatePageGroup[]>;

/**
 * Builds a NEW document from the named pages. Injected for the readers' reason.
 *
 * **It is not a reader**, and the name says so: every neighbour above answers a
 * question about the session's document, and this produces a second document's
 * bytes. It sits with them because it has the same shape and the same
 * injection reason — a handler proof must be able to drive the channel without
 * a parsed document — not because it belongs to the same family.
 *
 * `extractPages` in the host. It runs THERE rather than in main because it
 * reaches MuPDF, which invariant 20 keeps out of `main` (ADR-0026).
 */
export type HostExtract = (session: MupdfSession, pages: PageSet, marks: 'as-held' | 'engraved') => Promise<ByteImage>;

/**
 * One page's form placements that show text, as a document of one page per placement and each placement's path
 * ([ADR-0269](../../../../docs/DECISIONS/0269-text-inside-a-form-is-edited-in-the-forms-own-content.md)): `formText.ts`'
 * `readFormPages` in the host, injected for {@link HostExtract}'s reason.
 */
export type HostFormPages = (
  session: MupdfSession,
  page: number,
) => Promise<{ readonly bytes: Uint8Array; readonly paths: readonly FormPath[]; readonly left: FormsLeftOut }>;

/**
 * A region of one page, as PNG bytes **and the frame they sit in**.
 *
 * {@link HostExtract}'s sibling and injected for its reason: it produces bytes
 * that are not the session's document, it reaches MuPDF, and a handler proof
 * must be able to drive the channel without rasterising anything.
 *
 * The frame travels because a second reader needs it — D6 row 8's cloud engine
 * gets word boxes back in the PNG's own pixels and has to put them on the page.
 * See `RegionSnapshot`.
 */
export type HostSnapshot = (
  session: MupdfSession,
  request: RegionRequest,
) => Promise<RegionSnapshot>;

/**
 * The form's data, encoded — a THIRD producer of bytes that are not the
 * session's document, for the two above's reason.
 *
 * It runs here rather than in main because reading the fields reaches MuPDF,
 * and because the panel's field list is bounded on both axes and an export
 * built from it would be truncated at both without saying so.
 */
export type HostFormDataExport = (
  session: MupdfSession,
  format: EncodedFormDataFormat,
  /** The fields a submission names; every field where absent (ADR-0259 Decision 6). */
  fields?: readonly string[],
) => Promise<ByteImage>;

/** The PDF/UA-1 object rules for a document (ADR-0078). Injected for the readers' reason. */
export type HostAccessibilityCheck = (session: MupdfSession) => Promise<AccessibilityReport>;

/** The annotations, encoded — {@link HostFormDataExport}'s shape and reasons (ADR-0077). */
export type HostAnnotationDataExport = (
  session: MupdfSession,
  format: AnnotationDataFormat,
) => Promise<ByteImage>;

/**
 * One whole page, encoded as an image — a FOURTH producer of bytes that are not
 * the session's document, for {@link HostSnapshot}'s reason: rasterising reaches
 * MuPDF, and a handler proof must drive the channel without rasterising.
 */
export type HostPageImage = (
  session: MupdfSession,
  request: PageImageRequest,
) => Promise<ByteImage>;

/**
 * The document as a Word package, streamed — injected for {@link HostPageImage}'s reason: composing it reaches
 * MuPDF, and a handler proof must drive `engine/word` without a native library.
 *
 * `pictures` is read once `chunks` has been consumed, which is when the count exists.
 */
export type HostWordExport = (
  session: MupdfSession,
  mode: WordMode,
  pages: PageSet,
) => { readonly chunks: AsyncIterable<Uint8Array>; readonly pictures: () => number };

/**
 * The barcodes on one page, as `readPageBarcodes` answers. Injected for the readers' reason: a
 * handler proof must drive the channel without rasterising or loading a decoder.
 *
 * It answers the whole list, and the bound is applied where the answer is assembled, for
 * {@link HostDuplicatesReader}'s reason.
 */
export type HostBarcodesReader = (
  session: MupdfSession,
  page: number,
) => Promise<readonly FoundBarcode[]>;

/**
 * Where a flat page's fields probably are — a READ, unlike the three above.
 *
 * Per page rather than per document, because what it feeds is a proposal a
 * person reviews on the page in front of them.
 */
export type HostFlatFieldsReader = (
  session: MupdfSession,
  page: number,
) => Promise<{
  readonly candidates: readonly FlatFieldCandidate[];
  readonly truncated: boolean;
  readonly alreadyFields: number;
}>;

/** What importing a data file would do to this form (ADR-0193's neighbour): the plan, read for a report. */
export type HostFormImportPlanner = (
  session: MupdfSession,
  bytes: Uint8Array,
  format: FormDataImportFormat,
) => Promise<ImportReport>;

/** The named fields' properties (ADR-0193), `null` for a handle that no longer names its field. */
export type HostFieldPropertiesReader = (
  session: MupdfSession,
  handles: readonly FormFieldHandle[],
) => Promise<readonly (FormFieldRead | null)[]>;

/** One push button's steps (ADR-0259), `null` for a handle that no longer names a push button. */
export type HostButtonActionsReader = (session: MupdfSession, handle: FormFieldHandle) => Promise<readonly ButtonStep[] | null>;

/**
 * The engine host's side of Decision 10: it looks the spec up and calls it
 * against a session **it** holds.
 *
 * The main-side adapter in `remoteEngine.ts` sends intent; this performs the
 * same `declaredSpecs` lookup `localMupdfExecution` performs, because
 * `packages/kernel` is what the host body runs. One implementation per command,
 * executed where the session is (B3a).
 */

/**
 * **The granted area** — where a session's bytes are allowed to come from and
 * go to, and the whole of what a byte-image host's table holds
 * ([ADR-0048](../../../../docs/DECISIONS/0048-what-a-second-engine-host-owes-and-what-it-holds.md)
 * Decision 2).
 *
 * The directories are held **here**, against the id, rather than arriving on
 * each call. That is the difference between a peer naming a directory per
 * request and a peer naming one at open: main states it once, this process
 * records it, and no later message can move where the bytes land. A `serialise`
 * that carried a directory would be a channel through which a confused main
 * could redirect the document's bytes on every save.
 *
 * **A byte-image host holds no parse between commands and still holds this**,
 * which is the decision the ADR spends its second half on: the obvious reading
 * of ADR-0047 is that such a host needs no table and can take its directories
 * per call, and that is exactly the shape the sentence above refuses. The
 * containment property is not ADR-0047's to spend.
 */
export interface HostArea {
  /** The directory main granted this session MODIFY on. */
  readonly outputDirectory: string;
  /**
   * The directory main granted this session READ on.
   *
   * Held for the output directory's reason above, one direction over: an asset
   * arriving on `engine/apply` names a **file**, never a place, and the place
   * is the one this session was opened from
   * ([ADR-0044](../../../../docs/DECISIONS/0044-an-image-reaches-the-engine-the-way-the-document-does.md)).
   * A per-call directory would be a channel through which a confused main could
   * point this process at a path it was never granted — and the grant is what
   * would refuse it, which is a containment argument made twice instead of a
   * message that cannot express the mistake.
   */
  readonly snapshotDirectory: string;
}

/**
 * A **live-session** engine's entry: the area, plus the parse it is holding.
 *
 * ADR-0048 Decision 2's second half, and the extension is deliberately in this
 * direction. The area is what both hosts hold; a document session is what one
 * of them adds. Writing it the other way — an optional `session` on one type —
 * would make *is this host holding a parse* a runtime question at every handler
 * rather than a fact about which type the host was built with.
 */
export interface HostSession extends HostArea {
  readonly session: MupdfSession;
}

/**
 * The entries one host process holds, keyed by the id it issued.
 *
 * Generic over what an entry IS, because that is precisely what differs between
 * the two writer shapes: a byte-image host's table holds
 * {@link HostArea} and a live-session host's holds {@link HostSession}. The
 * constraint is `HostArea`, so every host's entry carries its granted
 * directories whatever else it carries — which is the property Decision 2 is
 * about, stated as a bound rather than as a rule.
 */
export interface HostSessions<TEntry extends HostArea = HostSession> {
  /** What is behind an id this host issued, or `undefined`. */
  readonly lookup: (id: string) => TEntry | undefined;
  /**
   * Records an entry this host just opened and returns the id it issues.
   *
   * The host mints identity (Decision 10b), so this is where an id comes from —
   * main receives it and holds a token it cannot dereference.
   */
  readonly issue: (held: TEntry) => string;
  /** Forgets an id. A later call through it gets `no-such-session`. */
  readonly forget: (id: string) => void;
}

/**
 * The filesystem this host reaches, which is only ever the two directories it
 * was handed for the session in question.
 *
 * An interface rather than `node:fs` directly, for the reason every surface in
 * this package is one: `packages/kernel` is the host **body** and its proofs
 * must not need a container, a grant or a real path to decide whether the
 * handlers are correct.
 */
export interface HostFilesystem {
  /** Reads the canonical image main placed in the snapshot directory. */
  readonly readSnapshot: (directory: string, name: string) => Promise<Uint8Array>;
  /** Writes serialised bytes into the output directory. Returns how many. */
  readonly writeOutput: (directory: string, name: string, bytes: Uint8Array) => Promise<number>;
  /**
   * {@link writeOutput} for bytes that arrive over time — an export composed a page at a time — so they are never
   * held whole. Returns how many were written.
   */
  readonly writeOutputStream: (directory: string, name: string, chunks: AsyncIterable<Uint8Array>) => Promise<number>;
}

/**
 * How this host attempts a path for ADR-0023 §5's startup check.
 *
 * Injected for the same reason {@link HostFilesystem} is, and with one addition
 * that is specific to this one: the real implementation is `probeContainment`,
 * which opens two paths for real, and a handler proof that had to supply a
 * reachable path and an unreachable one would be a proof that needs a
 * container. The surface is the whole `probeContainment` signature rather than
 * a per-path `open`, because **what the pair means is `containment.ts`'s rule**
 * and re-deriving it from two separate calls here would be a second opinion
 * about it (B3a).
 */
export type HostContainmentProbe = (paths: ContainmentProbePaths) => Promise<ContainmentReport>;

/**
 * What the engine host's handlers are built from — an options object since
 * 2026-09-06, for `DocumentCommandsParts`' reason one layer out.
 *
 * Twelve positional parameters, seven of them readers, and the churn is what
 * made the case: the commit that added the twelfth had to edit seven test call
 * sites to do it. Named keys end that, and they end the mis-slot class with
 * it — two readers answering the same shape stops being a hazard when the
 * compiler pairs each with the key it was written for.
 *
 * @param sessions what this host holds. `undefined` is an OUTCOME here, not a
 *   defect: a rebuilt host holds none of the previous one's sessions, so a call
 *   arriving with an old id is ordinary and gets a declared code.
 * @param execution how this process runs a command — `localMupdfExecution` in
 *   the host, and injectable so a proof can drive both halves without a
 *   document.
 * @param probe how this process attempts the two paths §5's check names.
 *   `probeContainment` in the host.
 * @param geometry how this process reads the view model's geometry half.
 *   `readPageGeometry` in the host, and injectable for the same reason
 *   `execution` is: a handler proof must be able to drive this channel without
 *   a parsed document.
 */
export interface EngineHandlerParts {
  readonly sessions: HostSessions;
  readonly execution: CommandExecution<'mupdf'>;
  readonly writer: EngineWriter<MupdfSession>;
  /**
   * What the password that opened a session bought — `mupdfWriter.accessFor`.
   *
   * Injected rather than imported for `writer`'s reason: naming the adapter
   * here would bind the native engine to this module's import graph, and
   * ADR-0026's barrel discipline is what keeps `main` clear of it.
   *
   * It is a **second member rather than a field on the session**, because a
   * `MupdfSession` is a brand and nothing may hang off it: state on the token
   * is state a forged token could carry too.
   */
  readonly access: (session: MupdfSession) => DocumentAccess;
  /** Reads and verifies the document's signatures. `readSignatures`. */
  readonly signatures: HostSignaturesReader;
  /** How many signatures, whether the next save keeps them, and the certification. `signatureFacts`. */
  readonly signaturesKept: (session: MupdfSession) => Promise<SignatureFacts>;
  readonly files: HostFilesystem;
  readonly probe: HostContainmentProbe;
  readonly geometry: PageGeometryReader;
  readonly pageText: HostPageTextReader;
  /** The text layer's read, JSON and letters together. `readPageTextWithLetters`. */
  readonly pageTextLetters: HostPageTextLettersReader;
  readonly pageLinks: HostPageLinksReader;
  /** One link's whole address, for a person following it. `engine/link-address`. */
  readonly linkAddress: HostLinkAddressReader;
  /** A page's filled shapes. `engine/page-fills`. */
  readonly pageFills: HostPageFillsReader;
  /** A scanned page's ruled tables. `engine/scan-tables`. */
  readonly scanTables: HostScanTablesReader;
  /** What a page tool would do to one page (N3). `engine/page-adjustment`. */
  readonly pageAdjustment: HostPageAdjustmentReader;
  /** Which writer rewrites a page's text (ADR-0176 Decision 1). `engine/page-rewrite`. */
  readonly pageRewrite: HostPageRewriteReader;
  /** A page's fonts' descriptor faces and the text objects in each (ADR-0256). `engine/text-faces`. */
  readonly textFaces: HostTextFacesReader;
  /** Which clip each text object of a page is drawn through (ADR-0281). `engine/text-clips`. */
  readonly textClips: HostTextClipsReader;
  /** A page's word boxes (ADR-0137). `engine/word-boxes`. */
  readonly wordBoxes: HostWordBoxesReader;
  /** The faces a block's new words are set in (ADR-0271 section 5). `engine/block-faces`. */
  readonly blockFaces: HostBlockFacesReader;
  /** How this process turns a raster into characters. `engine/ocr-page`. */
  readonly ocr: HostOcrReader;
  readonly destinations: HostDestinationsReader;
  readonly layers: HostLayersReader;
  /** Every font the document names (B2.8). `engine/fonts`. */
  readonly fonts: HostFontsReader;
  /** The document's own information (ADR-0283). `engine/document-information`. */
  readonly documentInformation: HostDocumentInformationReader;
  /** Where each kind of page stamp is (ADR-0246). `engine/pageMarks`. */
  readonly pageMarks: HostPageMarksReader;
  readonly annotations: HostAnnotationsReader;
  /** How this process reads named marks for the clipboard. `engine/annotation-records`. */
  readonly annotationRecords: HostAnnotationRecordsReader;
  /** How this process reads one mark's whole words. `engine/annotation-words`. */
  readonly annotationWords: HostAnnotationWordsReader;
  readonly formFields: HostFormFieldsReader;
  readonly duplicates: HostDuplicatesReader;
  readonly extract: HostExtract;
  /** How this process reads a page's form placements as pages (ADR-0269). `engine/form-pages`. */
  readonly formPages: HostFormPages;
  /**
   * How this process runs a pdf-lib command on an image. `applyPdfLibImage` — `engine/applyPdfLib`
   * (ADR-0121 Decision 3).
   */
  readonly applyPdfLib: (
    image: ByteImage,
    command: CommandOfKind<KindsRoutedTo<'pdf-lib'>>,
    reads: PreReadValue | undefined,
  ) => Promise<ByteImage>;
  /**
   * How a session whose bytes are protected is read and written again for a pdf-lib command (ADR-0220), or `undefined`
   * for a session whose bytes carry no protection. Absent means every session is unprotected, which is every case that
   * does not run the real engine.
   */
  readonly protectedWriting?: (session: MupdfSession) => Promise<ProtectedWriting | undefined>;
  /**
   * A session's bytes as its next save writes them where that save is protected, and the password they open with, or
   * `undefined` for a session written unprotected (ADR-0227). Absent means every session is unprotected, `protectedWriting`'s
   * reason.
   */
  readonly protectedImage?: (
    session: MupdfSession,
  ) => Promise<{ readonly image: ByteImage; readonly password: string | undefined } | undefined>;
  /**
   * How this process writes a signature's placeholder and prepares its ranges. `prepareSignature` —
   * `engine/prepareSignature` (ADR-0148). Given `protectedBy`, the image is protected and opens with that password, and
   * the placeholder is appended under the file's own key (ADR-0227).
   */
  readonly prepareSignature: (
    image: ByteImage,
    request: PlaceholderRequest,
    protectedBy?: { readonly password: string | undefined },
  ) => Promise<PreparedSignature>;
  readonly snapshot: HostSnapshot;
  /** How this process writes the form's data out. `engine/exportFormData`. */
  readonly exportFormData: HostFormDataExport;
  /** How this process writes the annotations out. `engine/exportAnnotations`. */
  readonly exportAnnotationData: HostAnnotationDataExport;
  /** How this process checks the PDF/UA-1 object rules. `engine/accessibility-check`. */
  readonly accessibility: HostAccessibilityCheck;
  /** How this process encodes one page as an image. `engine/pageImage`. */
  readonly pageImage: HostPageImage;
  /** How this process writes the document as a Word package. `engine/word`. */
  readonly word: HostWordExport;
  /** How this process proposes fields on a flat page. `detectFlatFields`. */
  readonly flatFields: HostFlatFieldsReader;
  /** How this process reads the properties of named fields. `engine/field-properties`. */
  readonly fieldProperties: HostFieldPropertiesReader;
  /** How this process reads one push button's actions. `engine/button-actions`. */
  readonly buttonActions: HostButtonActionsReader;
  /** How this process plans an import of form data. `engine/form-import-plan`. */
  readonly formImportPlan: HostFormImportPlanner;
  readonly annotationImportPlan: typeof readAnnotationImportPlan;
  /** How this process reads a page's barcodes. `engine/page-barcodes`. */
  readonly barcodes: HostBarcodesReader;
}

export function createEngineHandlers({
  sessions,
  execution,
  writer,
  access,
  signatures,
  signaturesKept,
  files,
  probe,
  geometry,
  pageText,
  pageTextLetters,
  pageLinks,
  linkAddress,
  pageFills,
  scanTables,
  pageAdjustment,
  pageRewrite,
  textFaces,
  textClips,
  wordBoxes,
  blockFaces,
  ocr,
  destinations,
  layers,
  fonts,
  documentInformation,
  pageMarks,
  annotations,
  annotationRecords,
  annotationWords,
  formFields,
  duplicates,
  extract,
  formPages,
  applyPdfLib,
  protectedWriting,
  protectedImage,
  prepareSignature,
  snapshot,
  exportFormData,
  exportAnnotationData,
  accessibility,
  pageImage,
  word,
  flatFields,
  fieldProperties,
  buttonActions,
  formImportPlan,
  annotationImportPlan,
  barcodes,
}: EngineHandlerParts): Handlers<EngineChannels> {
  // THE MISS IS RETURNED, NEVER THROWN, and that is the load-bearing choice in
  // this file. A throw crossing this boundary becomes `internal` with its
  // diagnostic withheld — and the supervisor cannot act on `internal`.
  // Decision 9 has it rebuild when a session is gone, which is a decision it can
  // only take from a code it can read.
  //
  // Written out three times rather than behind a helper: a helper returning
  // "either a session or a failure" needs a discriminator over a BRANDED token,
  // which is a type-level trick standing where three plain lines say it.
  const gone = { ok: false, error: { code: 'no-such-session' } } as const;

  /** `openCopy`'s engine calls: this writer, and the protect's own inverse for a document that stands unprotected. */
  const copyEngine: CopyEngine<MupdfSession> = {
    open: (image, password) => writer.open(image, password),
    unprotect: (session) => execution.invert(session, 'setDocumentProtection', { standing: 'unprotected' }).then(() => undefined),
    close: (session) => writer.close(session),
  };

  /**
   * A DOCUMENT's failure, returned rather than thrown, for the reason above and
   * one more that is specific to these two codes.
   *
   * A throw here becomes `internal`, and the supervisor answers `internal` by
   * treating the host as unhealthy. A file that will never parse would then be
   * answered with a rebuild, and the next attempt would fail the same way —
   * which is Decision 9a's runaway with a hostile input at the centre of it.
   *
   * The detail is **discarded**, not forwarded. It comes from a native library
   * parsing a file this design assumes is hostile, and a diagnostic string is
   * one of the things such a library emits from data it was given. The code is
   * what the supervisor acts on; the string would only ever be rendered.
   */
  // GENERIC OVER THE CODE, so each channel's return narrows to the failures IT
  // declares. A helper returning the union of both would compile at neither
  // call site — which is the contract's per-channel failure list doing its job,
  // and worth keeping rather than widening away.
  const failed = <C extends string>(
    code: C,
    _cause: unknown,
  ): { readonly ok: false; readonly error: { readonly code: C } } => ({
    ok: false,
    error: { code },
  });

  /**
   * Puts a command back together with the asset it was sent without
   * ([ADR-0044](../../../../docs/DECISIONS/0044-an-image-reaches-the-engine-the-way-the-document-does.md)).
   *
   * `readSnapshot` against the session's OWN directory, so what a caller
   * supplies is a name inside a place this process was granted rather than a
   * path — the same shape `engine/open` has. Nothing here validates the
   * directory, for the reason that handler states: main composed it and wrote
   * its DACL, and re-deriving a policy here would be a second opinion about a
   * question the ACE already answers.
   */
  const wholeCommand = async (
    held: HostSession,
    command: MupdfWireCommand,
    asset: string | undefined,
  ): Promise<
    | { readonly ok: true; readonly command: CommandOfKind<KindsRoutedTo<'mupdf'>> }
    | { readonly ok: false; readonly failure: { readonly ok: false; readonly error: { readonly code: 'asset-missing' } } }
  > => {
    let bytes: Uint8Array | undefined;
    if (asset !== undefined) {
      try {
        bytes = await files.readSnapshot(held.snapshotDirectory, asset);
      } catch (error) {
        return { ok: false, failure: failed('asset-missing', error) };
      }
    }
    const whole = joinAsset(command, bytes);
    if (whole === undefined) {
      // THE COMMAND AND ITS ASSET DISAGREE, which is main contradicting the
      // declaration table both ends read. Refused rather than ignored: applying
      // it would run a command whose sender believed it carried bytes.
      return {
        ok: false,
        failure: failed(
          'asset-missing',
          new Error(
            `"${command.kind}" and the asset sent with it disagree about whether it carries one`,
          ),
        ),
      };
    }
    return { ok: true, command: whole };
  };

  return {
    // NO try/catch, and that is deliberate rather than an omission. Every
    // outcome this can produce is already one of `ProbeOutcome`'s four states —
    // `probePath` catches its own opens and turns a throw into `refused`,
    // `absent` or `error`. A catch here could only turn an observation into
    // `internal`, whose diagnostic is withheld, and main's verdict for "the
    // call broke" and "the probe measured nothing" would become one output.
    // That is the exact collapse `unreadable` exists to prevent.
    'engine/probe-containment': async ({ positive, negative, loopbackPort }) => ({
      ok: true,
      value: await probe({ positive, negative, loopbackPort }),
    }),

    'engine/open': async ({ snapshotDirectory, snapshotName, outputDirectory, keys, standing }) => {
      // THE PATH IS USED, NOT VALIDATED, and that is the design rather than an
      // omission. Main composed these directories and wrote their DACLs; this
      // process reaches them because it was GRANTED them, and would reach
      // nothing by being told a name it was not. Re-deriving a policy here
      // would be a second opinion about a question the ACE already answers.
      let image: Uint8Array;
      try {
        image = await files.readSnapshot(snapshotDirectory, snapshotName);
      } catch (error) {
        return failed('open-failed', error);
      }

      let session: MupdfSession;
      try {
        // EVERY KEY, THEN HOW THE DOCUMENT STANDS (ADR-0171 Decision 8), by the one rule `openCopy` spells.
        session = await openCopy(image, { keys, standing }, copyEngine);
      } catch (error) {
        // THE PASSWORD IS A SEPARATE OUTCOME FROM A BROKEN DOCUMENT, and the
        // difference decides what main does next: an encrypted document is one
        // to ask a person about, and an unreadable one is one to poison. Folded
        // into `open-failed` they would both reach the supervisor as a document
        // this engine cannot read.
        //
        // `DocumentLocked` carries a reason and no password, so nothing here
        // has a secret to leak even if the whole error were rendered
        // (ADR-0055).
        if (error instanceof DocumentLocked) return failed(error.reason, error);
        return failed('open-failed', error);
      }
      // ISSUED ONLY AFTER THE OPEN SUCCEEDED. An id handed out for a session
      // that does not exist is one main would run commands against, and every
      // one of those would fail as `no-such-session` — which the supervisor
      // reads as a dead host and answers with a rebuild.
      return {
        ok: true,
        value: {
          session: sessions.issue({ session, outputDirectory, snapshotDirectory }),
          // READ ONCE, HERE, because this is the only moment it is safe to
          // read: every MuPDF call that answers it is an authentication attempt
          // and a failed attempt destroys the session's key (ADR-0055). The
          // adapter recorded it during the open and this is a map lookup.
          access: access(session),
        },
      };
    },

    'engine/serialise': async ({ session, into, outline, marks, certification, append }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      try {
        // `marks: 'engraved'` for a file a person keeps (ADR-0287); absent, the session's bytes as held.
        // `certification: 'removed'` for the copy a certified document's change is made on (ADR-0291).
        // `append`: whether a signed document's append is a save, may be written whole instead, or must be (`engineSeam.ts`).
        const bytes = await writer.serialise(held.session, {
          ...(outline === undefined ? {} : { outline }),
          ...(marks === undefined ? {} : { marks }),
          ...(certification === undefined ? {} : { certification }),
          ...(append === undefined ? {} : { append }),
        });
        const written = await files.writeOutput(held.outputDirectory, into, bytes);
        return { ok: true, value: { bytes: written } };
      } catch (error) {
        // A SAVE REFUSED FOR ITS DEPTH, before it was attempted (`saveDepth.ts`): said as the document's shape, with
        // whether the outline is the cause. By NAME, `exportFormData`'s reason: the error may come from another realm.
        if (error instanceof Error && error.name === 'StructureTooDeep') {
          return failed((error as { readonly throughOutline?: boolean }).throughOutline === true ? 'outline-too-deep' : 'structure-too-deep', error);
        }
        // AN APPENDED SAVE THE FILE COULD NOT TAKE (ADR-0291 question 4), by NAME for the same reason: said as its own
        // outcome, so the person is asked how to save rather than told something went wrong.
        if (error instanceof Error && error.name === 'AppendRefused') return failed('append-refused', error);
        return failed('serialise-failed', error);
      }
    },

    'engine/extract': async ({ session, pages, into, marks }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      try {
        // THE EXTRACT RUNS HERE, which is the whole reason this channel exists:
        // `extractPages` reaches MuPDF, and invariant 20 keeps native engine
        // code out of `main`. The bytes it produces never cross the pipe —
        // they go into the granted output directory, exactly as a serialise's
        // do, and main reads the file.
        const bytes = await extract(held.session, pages, marks === 'engraved' ? 'engraved' : 'as-held');
        const written = await files.writeOutput(held.outputDirectory, into, bytes);
        return { ok: true, value: { bytes: written } };
      } catch (error) {
        // THE DOCUMENT'S FAULT rather than the host's. A page list this
        // document cannot satisfy comes back as a distinguishable code so the
        // supervisor declines to count it as a host death.
        return failed('extract-failed', error);
      }
    },

    'engine/form-pages': async ({ session, page, into }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      try {
        // `engine/extract`'s route: a new document, built where MuPDF is, written into the granted output directory.
        const read = await formPages(held.session, page);
        if (read.paths.length === 0) return { ok: true, value: { bytes: 0, paths: [], left: read.left } };
        const written = await files.writeOutput(held.outputDirectory, into, read.bytes);
        return { ok: true, value: { bytes: written, paths: read.paths, left: read.left } };
      } catch (error) {
        return failed('form-pages-failed', error);
      }
    },

    'engine/applyPdfLib': async ({ session, command, reads, into }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // A PROTECTED DOCUMENT IS READ PLAIN, IN MEMORY, AND ITS RESULT IS WRITTEN PROTECTED AGAIN BEFORE IT LEAVES THIS
      // PROCESS (ADR-0220). pdf-lib refuses an encrypted file and, given its password, writes a revision that is not
      // encrypted into one that is — measured 2026-10-08: the result opened with no password and its streams inflated
      // to nothing. Decided before any work, so a document whose protection cannot be reproduced is refused untouched.
      let protection: ProtectedWriting | undefined;
      try {
        protection = await protectedWriting?.(held.session);
      } catch (error) {
        // A DOCUMENT WHOSE USER PASSWORD IS NOT KNOWN keeps its name across the pipe: it is the person's to act on, not
        // the document's failure, and the sentence tells them what to do (ADR-0220).
        return failed(protectionRefusalCodeOf(error) ?? 'apply-failed', error);
      }
      // THE IMAGE IS THIS SESSION'S OWN SERIALISE, taken here — the bytes `main` used to be sent and parse
      // (ADR-0121 Decision 3). A failure is the session's, reported as a serialise's is.
      let image: ByteImage;
      try {
        image = protection === undefined ? await writer.serialise(held.session) : await protection.plain();
      } catch (error) {
        return failed('serialise-failed', error);
      }
      try {
        const result = await applyPdfLib(image, command, reads);
        const written = await files.writeOutput(
          held.outputDirectory,
          into,
          protection === undefined ? result : await protection.protect(result),
        );
        return {
          ok: true,
          value: { bytes: written, ...(protection?.permissionPasswordReplaced === true ? { permissionPasswordReplaced: true as const } : {}) },
        };
      } catch (error) {
        // A PICTURE PAST THE PIXEL BOUND keeps its name across the pipe, so the person is told so rather than that a
        // valid picture is unreadable; anything else is the document's failure.
        return failed(pdfLibRefusalCodeOf(error) ?? 'apply-failed', error);
      }
    },

    'engine/prepareSignature': async ({ session, request, asset, into }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // THE PICTURE, by `engine/apply`'s door: a name inside this session's own snapshot directory.
      let picture: Uint8Array | undefined;
      if (asset !== undefined) {
        try {
          picture = await files.readSnapshot(held.snapshotDirectory, asset);
        } catch (error) {
          return failed('asset-missing', error);
        }
      }
      const whole = joinPlaceholderAsset(request, picture);
      if (whole === undefined) {
        return failed(
          'asset-missing',
          new Error('the signature request and the picture sent with it disagree about whether it carries one'),
        );
      }
      // A PROTECTED DOCUMENT is signed on the bytes its next save writes, protected, and the placeholder is appended
      // under the file's own key (ADR-0227). The protected bytes are that save's serialise, so a failure to make them is
      // the serialise's.
      let image: ByteImage;
      let protectedBy: { readonly password: string | undefined } | undefined;
      try {
        const protection = await protectedImage?.(held.session);
        image = protection?.image ?? (await writer.serialise(held.session));
        protectedBy = protection === undefined ? undefined : { password: protection.password };
      } catch (error) {
        return failed('serialise-failed', error);
      }
      try {
        const prepared = await prepareSignature(image, whole, protectedBy);
        const written = await files.writeOutput(held.outputDirectory, into, prepared.bytes);
        return { ok: true, value: { bytes: written, byteRange: [...prepared.byteRange] } };
      } catch (error) {
        // A REFUSAL A PERSON CAN ACT ON keeps its name across the pipe; anything else is the document's failure.
        return failed(placeholderRefusalCodeOf(error) ?? 'apply-failed', error);
      }
    },

    'engine/snapshotRegion': async ({ session, page, rect, scale, into }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      try {
        // THE RASTER IS BUILT HERE AND STAYS HERE. `engine/extract`'s reason
        // with a second one on top: rasterising reaches MuPDF, which invariant
        // 20 keeps out of main, and a PNG is a payload that scales with the
        // region a person dragged — so it goes into the granted output
        // directory and main reads the file.
        const raster = await snapshot(held.session, { page, rect, scale });
        const written = await files.writeOutput(held.outputDirectory, into, raster.png);
        // THE FRAME CROSSES AND THE RASTER DOES NOT, which is the same split the
        // byte count already makes: what scales with the drag goes into the
        // granted directory, and what a reader needs to place the answer is nine
        // numbers.
        return {
          ok: true,
          value: {
            bytes: written,
            crop: raster.crop,
            rotation: raster.rotation,
            origin: raster.origin,
          },
        };
      } catch (error) {
        // THE REQUEST'S FAULT rather than the host's, exactly as an extract's
        // is: every refusal a snapshot has is about the page or the rectangle.
        return failed('snapshot-failed', error);
      }
    },

    'engine/close': async ({ session }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // FORGOTTEN BEFORE THE CLOSE, so a second call cannot reach the adapter's
      // own double-close path — `mupdfWriter.close` removes from its map before
      // destroying for the same reason, and two guards at two layers is what
      // stops a freed native document being destroyed twice.
      sessions.forget(session);
      await writer.close(held.session);
      return { ok: true, value: {} };
    },

    'engine/page-geometry': async ({ session, pages }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // NO try/catch, for the reason `engine/apply` has none: a read of a page
      // tree the adapter already parsed either works or is a defect — including
      // an index outside the document, which is a caller that has lost track of
      // the page count rather than a state to report.
      return { ok: true, value: await geometry(held.session, pages) };
    },

    'engine/page-text': async (request) => {
      const { session, page, read } = request;
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // THE TEXT LAYER'S READ: one structured text gives the JSON and the letters, and the letters go into the file main
      // named, through the output directory's one writer; the answer carries the count main takes it held to.
      if ('letters' in request) {
        const layer = await pageTextLetters(held.session, page);
        const bytes = await files.writeOutput(held.outputDirectory, request.letters, layer.letters);
        return { ok: true, value: { ...boundPageText(layer.json), letters: { bytes, walked: layer.walked } } };
      }
      // NO try/catch, for `engine/page-geometry`'s reason: a text read of a
      // document the adapter already parsed either works or is a defect,
      // including a page index outside it.
      //
      // THE JSON IS PASSED THROUGH UNPARSED. Parsing here would put a second
      // reader of MuPDF's format in the hostile process and re-serialise a
      // shape this build invented; `parsePageText` main-side is the one reader
      // (§3.2), and the schema's size bound is what makes the string safe to
      // carry rather than trust.
      //
      // BOUNDED HERE, where the answer is made: a page past one answer's ceiling is answered with the part of it that
      // fits and `truncated`, rather than replaced by `answer-too-large` after it was made (`pageTextBound.ts`).
      return { ok: true, value: boundPageText(await pageText(held.session, page, read)) };
    },

    'engine/ocr-page': async (request) => {
      const held = sessions.lookup(request.session);
      if (held === undefined) return gone;
      // TWO STATES, AND THEY ARE ANSWERED BY DIFFERENT PEOPLE. A model that
      // cannot be read is a grant or a provisioning problem and main's to fix; a
      // page an engine will not read is this feature's. Collapsing them into one
      // `ocr-failed` would send the supervisor after a recognition bug when the
      // file simply is not there — which is `unreadable`'s own argument in
      // `engine/probe-containment`, one noun along.
      try {
        return {
          ok: true,
          value: await ocr(held.session, {
            page: request.page,
            languages: request.languages,
            // SPREAD, for the reason `remoteMupdfOcr` gives at the other end of the
            // wire: an explicit `undefined` is a present key, and *the whole page* is
            // the absence of this one rather than a value of it.
            ...(request.region === undefined ? {} : { region: request.region }),
            modelDirectory: request.modelDirectory,
          }),
        };
      } catch (error) {
        return failed(error instanceof OcrModelUnreadableError ? 'ocr-model-unreadable' : 'ocr-failed', error);
      }
    },

    'engine/page-links': async ({ session, page }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // NO try/catch, for the reader above's reason: a link read of a document
      // the adapter already parsed either works or is a defect, including a
      // page index outside it.
      const listed = await pageLinks(held.session, page);
      // FITTED TO ONE ANSWER (`answerFit.ts`), as every list on this wire is: a count bound is the ceiling over the
      // smallest item, and real items reach the ceiling first.
      const { kept, truncated } = fittedList({ items: listed.links, truncated: listed.truncated });
      return { ok: true, value: { links: kept, truncated } };
    },

    'engine/link-address': async ({ session, page, index }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // NO try/catch, for the link read's reason: the two answers that are not an address are values, not throws.
      const read = await linkAddress(held.session, page, index);
      if (read.kind === 'no-such-link') return { ok: false, error: { code: 'no-such-link' } } as const;
      if (read.kind === 'too-long') return { ok: false, error: { code: 'address-too-long' } } as const;
      return { ok: true, value: { uri: read.uri } };
    },

    'engine/page-fills': async ({ session, page }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // NO try/catch, for the link read's reason.
      return { ok: true, value: { fills: [...(await pageFills(held.session, page))] } };
    },

    'engine/scan-tables': async ({ session, page }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // NO try/catch, for the link read's reason.
      return { ok: true, value: { tables: [...(await scanTables(held.session, page))] } };
    },

    'engine/page-adjustment': async ({ session, page, adjustment }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // NO try/catch, for the link read's reason.
      return { ok: true, value: { outcome: await pageAdjustment(held.session, page, adjustment) } };
    },

    'engine/page-rewrite': async ({ session, page }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // NO try/catch, for the link read's reason.
      return { ok: true, value: { rewrite: await pageRewrite(held.session, page) } };
    },

    'engine/text-faces': async ({ session, page }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // NO try/catch, for the link read's reason.
      const faces = await textFaces(held.session, page);
      return { ok: true, value: { fonts: [...faces.fonts], ranges: [...faces.ranges], truncated: faces.truncated } };
    },

    'engine/text-clips': async ({ session, page }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // NO try/catch, for the link read's reason.
      const clips = await textClips(held.session, page);
      return { ok: true, value: { objects: clips.objects, clips: [...clips.clips], ranges: [...clips.ranges], truncated: clips.truncated } };
    },

    'engine/block-faces': async ({ session, page, form, runs }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // NO try/catch, for the link read's reason.
      const faces = await blockFaces(held.session, { page, ...(form === undefined ? {} : { form }) }, runs);
      return { ok: true, value: { fonts: [...faces.fonts], runs: [...faces.runs] } };
    },

    'engine/word-boxes': async ({ session, page }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // NO try/catch, for the link read's reason.
      const read = await wordBoxes(held.session, page);
      const lines = read.lines.map((line) => ({ text: line.text, box: { ...line.box }, boxes: [...line.boxes] }));
      const fitted = fittedList({ items: lines, truncated: read.truncated });
      return { ok: true, value: { lines: fitted.kept, truncated: fitted.truncated } };
    },

    'engine/destinations': async ({ session }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      const listed = await destinations(held.session);
      const { kept, truncated } = fittedList({ items: listed.destinations, truncated: listed.truncated });
      return { ok: true, value: { destinations: kept, truncated } };
    },

    'engine/layers': async ({ session }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      const listed = await layers(held.session);
      const { kept, truncated } = fittedList({ items: listed.layers, truncated: listed.truncated });
      return { ok: true, value: { layers: kept, truncated } };
    },

    'engine/fonts': async ({ session }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      const listed = await fonts(held.session);
      const { kept, truncated } = fittedList({ items: listed.fonts, truncated: listed.truncated });
      return { ok: true, value: { fonts: kept, truncated } };
    },

    'engine/document-information': async ({ session }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      return { ok: true, value: await documentInformation(held.session) };
    },

    'engine/pageMarks': async ({ session }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      return { ok: true, value: await pageMarks(held.session) };
    },

    'engine/signatures': async ({ session }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // SERIALISED HERE, because a `/ByteRange` indexes into a file and the host
      // is the side that can make one without the document crossing the pipe in
      // the direction §9.17's budget exists to prevent. OUTSIDE the catch below:
      // a session that cannot serialise is the engine failing, not a signature
      // that could not be read, and it must not reach a reader as one (GGGGGG-1).
      // `or-whole`: reading a document's signatures is never refused for what appending to it would do.
      const bytes = await writer.serialise(held.session, { append: 'or-whole' });
      try {
        return { ok: true, value: { signatures: [...(await signatures(held.session, bytes))] } };
      } catch (error) {
        // TWO CODES, because they are two sentences. A PKCS#7 this build cannot
        // parse is `signatures-unreadable`, which the panel says as *a signature
        // could not be read*; anything else went wrong while reading and is not
        // evidence about any signature. Matched by NAME, `exportFormData`'s reason:
        // the error may come from another realm. Both are the document's fault
        // rather than the host's, so neither is counted as a host death.
        if (error instanceof Error && error.name === 'SignaturesUnreadable') {
          return failed('signatures-unreadable', error);
        }
        return failed('signatures-failed', error);
      }
    },

    // WHETHER THE NEXT SAVE KEEPS THE SIGNATURES, from the writer's own decision about that save — nothing serialised.
    'engine/signatures-kept': async ({ session }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      return { ok: true, value: await signaturesKept(held.session) };
    },

    'engine/annotations': async ({ session }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // BOUNDED WHERE THE WALK IS, which is the reader — it stops rather than
      // building the whole list and slicing it, and it is what knows there was
      // more. This handler forwards both halves rather than re-deriving
      // truncation from the array's length, which would answer *you asked for
      // that many* every time (`engine/duplicate-pages`' note).
      const listed = await annotations(held.session);
      const { kept, truncated } = fittedList({ items: listed.annotations, truncated: listed.truncated });
      return { ok: true, value: { annotations: kept, truncated } };
    },

    'engine/annotation-records': async ({ session, page, indices }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      try {
        const copied = await annotationRecords(held.session, page, indices);
        return { ok: true, value: { json: copied.json, copyable: [...copied.copyable] } };
      } catch (thrown) {
        // A HANDLE PAST THE WALK is the caller's stale selection, not a failure of this process:
        // named, so main can say the marks moved rather than reporting an internal error. Every
        // other throw is not this and is left to propagate.
        if (thrown instanceof RangeError) return { ok: false, error: { code: 'no-such-annotation' } } as const;
        throw thrown;
      }
    },

    'engine/annotation-words': async ({ session, page, index }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      try {
        const words = await annotationWords(held.session, page, index);
        return { ok: true, value: { text: words.text, whole: words.whole } };
      } catch (thrown) {
        // A HANDLE PAST THE WALK, by name, for `engine/annotation-records`' reason.
        if (thrown instanceof RangeError) return { ok: false, error: { code: 'no-such-annotation' } } as const;
        throw thrown;
      }
    },

    'engine/form-fields': async ({ session }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // BOUNDED WHERE THE WALK IS, for `engine/annotations`' reason: the reader
      // stops rather than building the whole list and slicing it, and it is
      // what knows there was more. Both halves are forwarded.
      const listed = await formFields(held.session);
      const { kept, truncated } = fittedList({ items: listed.fields, truncated: listed.truncated });
      return { ok: true, value: { fields: kept, truncated } };
    },

    'engine/flat-fields': async ({ session, page }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // NO try/catch, for `engine/page-geometry`'s reason: a page index outside
      // the document is a caller that has lost track of the page count rather
      // than a state to report, and the reader answers an empty list for a page
      // that displays no region.
      const found = await flatFields(held.session, page);
      return {
        ok: true,
        value: { candidates: [...found.candidates], truncated: found.truncated, alreadyFields: found.alreadyFields },
      };
    },

    'engine/field-properties': async ({ session, fields }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      return { ok: true, value: { fields: [...(await fieldProperties(held.session, fields))] } };
    },

    'engine/button-actions': async ({ session, field }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      const steps = await buttonActions(held.session, field);
      return { ok: true, value: { steps: steps === null ? null : [...steps] } };
    },

    'engine/annotation-import-plan': async ({ session, format, asset }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      let bytes: Uint8Array;
      try {
        bytes = await files.readSnapshot(held.snapshotDirectory, asset);
      } catch (error) {
        return failed('asset-missing', error);
      }
      try {
        return { ok: true, value: await annotationImportPlan(held.session, bytes, format) };
      } catch (error) {
        return failed('plan-failed', error);
      }
    },
    'engine/form-import-plan': async ({ session, format, asset }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // THE FILE IS AN ASSET in this session's own snapshot directory, `engine/applyPdfLib`'s door, never a path.
      let bytes: Uint8Array;
      try {
        bytes = await files.readSnapshot(held.snapshotDirectory, asset);
      } catch (error) {
        return failed('asset-missing', error);
      }
      try {
        const report = await formImportPlan(held.session, bytes, format);
        return { ok: true, value: { ...report, skipped: [...report.skipped] } };
      } catch (error) {
        // A FILE THAT IS NOT FORM DATA is the file's fault and the document's is untouched: its own code, so the
        // supervisor does not count it as the host failing.
        return failed('plan-failed', error);
      }
    },

    'engine/exportFormData': async ({ session, format, fields, into }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      try {
        // BUILT HERE AND WRITTEN INTO THE GRANTED DIRECTORY, `engine/extract`'s
        // route and its reason: reading the fields reaches MuPDF, which
        // invariant 20 keeps out of main.
        const bytes = await exportFormData(held.session, format, fields);
        const written = await files.writeOutput(held.outputDirectory, into, bytes);
        return { ok: true, value: { bytes: written } };
      } catch (error) {
        // A FORMAT THAT CANNOT CARRY THE VALUE IS ITS OWN CODE, because it is
        // the one failure with an action attached: XFDF has no escape for a
        // control character and the other two formats carry it unharmed. It is
        // matched by NAME rather than by `instanceof`, because the host body
        // and this module may be different realms — the error crosses a
        // dynamic import boundary, where `instanceof` is the check that agrees
        // most of the time.
        if (error instanceof Error && error.name === 'UnrepresentableFormDataError') {
          return failed('unrepresentable', error);
        }
        // EVERYTHING ELSE IS THE DOCUMENT'S FAULT rather than the host's, which
        // is `engine/extract`'s distinction: the supervisor declines to count a
        // distinguishable code as a host death.
        return failed('export-failed', error);
      }
    },

    'engine/exportAnnotations': async ({ session, format, into }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      try {
        const bytes = await exportAnnotationData(held.session, format);
        const written = await files.writeOutput(held.outputDirectory, into, bytes);
        return { ok: true, value: { bytes: written } };
      } catch (error) {
        // `engine/exportFormData`'s two codes and its reason for matching by name.
        if (error instanceof Error && error.name === 'UnrepresentableAnnotationDataError') {
          return failed('unrepresentable', error);
        }
        return failed('export-failed', error);
      }
    },

    'engine/pageImage': async ({ session, page, format, scale, quality, into }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      try {
        // `engine/snapshotRegion`'s route: the raster is built here and written
        // into the granted directory, and main reads the file.
        const bytes = await pageImage(held.session, { page, format, scale, quality });
        const written = await files.writeOutput(held.outputDirectory, into, bytes);
        return { ok: true, value: { bytes: written } };
      } catch (error) {
        // THE REQUEST'S FAULT rather than the host's, as a snapshot's is: every
        // refusal is about the page, the scale, the quality or the pixel count.
        return failed('page-image-failed', error);
      }
    },

    'engine/word': async ({ session, mode, into, pages }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      try {
        // STREAMED INTO THE GRANTED DIRECTORY, a page at a time, and main moves the file: the package is never
        // whole in this process and never read by main.
        const composed = word(held.session, mode, pages);
        const written = await files.writeOutputStream(held.outputDirectory, into, composed.chunks);
        return { ok: true, value: { bytes: written, pictures: composed.pictures() } };
      } catch (error) {
        return failed('word-failed', error);
      }
    },

    'engine/page-barcodes': async ({ session, page }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      let found: readonly FoundBarcode[];
      try {
        found = await barcodes(held.session, page);
      } catch (error) {
        // THE REQUEST'S FAULT rather than the host's, as a page image's is: a page the document
        // does not have, or one that displays no region.
        return failed('barcode-read-failed', error);
      }
      // A BARCODE IS KEPT WHOLE OR NOT AT ALL: a text past the bound is no symbology's, so it is
      // counted as the bound stopping the list rather than cut to a plausible prefix.
      const kept: FoundBarcode[] = [];
      let truncated = false;
      for (const barcode of found) {
        if (kept.length === ENGINE_BARCODES_MAX || barcode.text.length > ENGINE_BARCODE_TEXT_MAX) {
          truncated = true;
          continue;
        }
        kept.push({ format: barcode.format, text: barcode.text, box: barcode.box });
      }
      return { ok: true, value: { barcodes: kept, truncated } };
    },

    'engine/accessibility-check': async ({ session }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // NO try/catch, for `engine/flat-fields`' reason: every read here answers a verdict for what
      // it finds, including `not-determined`, so a throw is a defect rather than a document.
      const report = await accessibility(held.session);
      return {
        ok: true,
        value: {
          rules: report.rules.map((rule) => ({ ...rule, pages: [...rule.pages] })),
          humanChecks: [...report.humanChecks],
        },
      };
    },

    'engine/duplicate-pages': async ({ session }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      const groups = await duplicates(held.session);

      // BOUNDED BY PAGES, not by groups, and the difference is the document
      // that produces the worst case: one blank page repeated ten thousand
      // times is ONE group of ten thousand entries, which a group count does
      // not see at all. Whole groups are kept or dropped, because half a group
      // is a list of pages that are duplicates of something not in it.
      const kept: { pages: number[] }[] = [];
      let pages = 0;
      let truncated = false;
      for (const group of groups) {
        if (pages + group.pages.length > ENGINE_DUPLICATE_PAGES_MAX) {
          truncated = true;
          break;
        }
        kept.push({ pages: [...group.pages] });
        pages += group.pages.length;
      }
      return { ok: true, value: { groups: kept, truncated } };
    },

    'engine/apply': async ({ session, command, sources, asset }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;

      // THE ASSET IS READ BEFORE THE SOURCE IS RESOLVED and before anything is
      // applied, for the reason stated below about the source: a command that
      // cannot be completed must refuse without having touched the target.
      const completed = await wholeCommand(held, command, asset);
      if (!completed.ok) return completed.failure;
      const whole = completed.command;

      // THE SOURCE IS LOOKED UP THE SAME WAY AND REFUSED THE SAME WAY, which is
      // what makes a closed source document an ordinary `no-such-session` race
      // rather than a crash inside a native call. Both handles are this host's,
      // so ADR-0040 needs no new process shape here (its *what this does not
      // do* says exactly that).
      //
      // Resolved BEFORE the apply, so a miss refuses without having touched the
      // target — a merge that failed halfway would leave the target holding
      // some of the source's pages with no log entry describing it. EVERY ONE
      // of a merge's sources (ADR-0152), so the third closed is refused before
      // the first is read.
      const from: MupdfSession[] = [];
      for (const source of sources) {
        const heldSource = sessions.lookup(source);
        if (heldSource === undefined) return gone;
        from.push(heldSource.session);
      }

      // `reads: undefined` IS WRITTEN RATHER THAN OMITTED, and that is the
      // point of the request (ADR-0069): `engine/apply`'s payload carries no
      // pre-read field, because no MuPDF command declares `reads`. Before this
      // the same fact was expressed by a call that simply stopped at three
      // arguments — indistinguishable from the drop that cost four rows.
      let drawn: DrawnBoxes;
      try {
        drawn = await execution.apply({ session: held.session, command: whole, sources: from, reads: undefined });
      } catch (error) {
        // THE TWO REFUSALS OF THIS CHANNEL a person is told about: an object edit's (ADR-0264 Decision 4), with its step,
        // and a picture's (ADR-0300). Anything else is `internal`, as it always was.
        if (error instanceof EditRefusedError) {
          return { ok: false, error: { code: 'edit-refused', detail: { step: error.step, engineError: error.engineError } } } as const;
        }
        const picture = pictureRefusalCodeOf(error);
        if (picture !== undefined) return { ok: false, error: { code: picture } } as const;
        throw error;
      }
      // NO KIND THIS CHANNEL CARRIES SETS TEXT (`Apply`: only an apply handed a pre-read answers boxes, and every such
      // kind is `engine/apply-file`'s), so its answer has no field for them. One that drew a box is refused by name
      // rather than answered without the characters the person is owed.
      if (drawn.boxed.length > 0 || drawn.more > 0) {
        throw new Error(`"${whole.kind}" drew characters as boxes on engine/apply, whose answer cannot carry them.`);
      }
      return { ok: true, value: {} };
    },

    // `engine/apply`'s body for the kinds that can outgrow a frame, with the pre-read they declare (ADR-0176): no asset
    // (none of them carries one), the sources looked up and refused the same way, and the pre-read handed on. The two
    // refusals a person is told about cross as their codes; anything else is `internal`, as there.
    'engine/apply-file': async ({ session, command, sources, reads }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      const from: MupdfSession[] = [];
      for (const source of sources) {
        const heldSource = sessions.lookup(source);
        if (heldSource === undefined) return gone;
        from.push(heldSource.session);
      }
      let drawn: DrawnBoxes;
      try {
        drawn = await execution.apply({ session: held.session, command, sources: from, reads });
      } catch (error) {
        if (error instanceof TextNotWritableError) {
          return { ok: false, error: { code: 'text-not-writable', detail: { characters: error.characters } } } as const;
        }
        if (error instanceof EditRefusedError) {
          return { ok: false, error: { code: 'edit-refused', detail: { step: error.step, engineError: error.engineError } } } as const;
        }
        if (error instanceof BlockUnchangedError) return { ok: false, error: { code: 'text-unchanged' } } as const;
        throw error;
      }
      // THE ONE CAP (`cappedBoxes`), which the PDFium host's answer takes too: two would cut a list two ways. AND WHAT ITS
      // CHECKS NOTED (ADR-0270), each held to the frame's bound: a note cut short still says what it is.
      return {
        ok: true,
        value: {
          ...cappedBoxes(drawn),
          noted: drawn.noted.slice(0, MAX_WRITER_NOTES).map((note) => note.slice(0, MAX_WRITER_NOTE)),
        },
      };
    },

    'engine/capture': async ({ session, command, asset }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      // NO CAPTURE READS THE ASSET, and the command is still completed here —
      // `CommandExecution.capture` takes the command, and half a command is not
      // one. The channel's own field says why the bytes travel twice.
      const completed = await wholeCommand(held, command, asset);
      if (!completed.ok) return completed.failure;
      const captured = await execution.capture(held.session, completed.command);
      return captured.captured
        ? // The kind is stamped from the COMMAND THIS CALL CARRIED, so the tag
          // and the prior state cannot disagree at the source. What it buys is
          // on the other side: main refuses an answer whose tag is not the one
          // it asked for, and that check needs a tag to check.
          { ok: true, value: { captured: true, value: taggedPrior(command.kind, captured.prior) } }
        : { ok: true, value: { captured: false, reason: captured.reason } };
    },

    'engine/invert': async ({ session, inverse }) => {
      const held = sessions.lookup(session);
      if (held === undefined) return gone;
      await execution.invert(held.session, inverse.kind, inverse.prior);
      return { ok: true, value: {} };
    },
  };
}
