import {
  AI_PROVIDER_IDS,
  type AiModelListAnswer,
  type AiProviderId,
  type AnnotationKindName,
  type AnnotationWordsStyle,
  CLOUD_PROVIDER_IDS,
  type ChannelResult,
  type ContractClient,
  type ContractHandlers,
  type DeclaredOf,
  type FileAccess,
  type FieldFormat,
  type PageMarksRead,
  type FieldLook,
  type FormFieldKind,
  type FormFieldRead,
  type ButtonAction,
  type ButtonStep,
  type FieldActionTrigger,
  FIELD_ACTION_TRIGGERS,
  stepRunsAs,
  type ImportSkipped,
  type SaveWriteCause,
  type Incident,
  type OcrLanguage,
  type ReviewQuestion,
  type UpdateStatus,
  type WindowEditAction,
  MAX_ANNOTATION_CONTENTS,
  MAX_ANNOTATION_TEXT,
  MAX_FORM_DATA_BYTES,
  ACCESSIBILITY_HUMAN_CHECKS,
  MAX_IMAGE_BYTES,
  MAX_LIBRARY_ENTRIES,
  keptLookOf,
  LAYERS_PART,
  PAGE_LINKS_PART,
  PAGE_OBJECTS_PART,
  TEXT_BLOCKS_PART,
  type LibraryEntry,
  NATIVE_COMPONENT_IDS,
  type NativeComponentId,
  SECRET_SETTING_IDS,
  channels,
  clientOver,
  isFollowable,
  shownSchemeOf,
  wrapHandlers,
  type BoxedInEditEntry,
  type MeasuredKind,
  type MeasureScale,
  type PageAdjustmentOutcome,
  OPTIMIZE_STEP,
} from '@monstera/contract';
import {
  type DeclaredFailure,
  type DocId,
  type DocVersion,
  type FileHandle,
  asDocId,
  asDocVersion,
  asFileHandle,
  countWords,
  err,
  findInLines,
  ok,
} from '@monstera/shared';

/**
 * The fourth contract surface: a `ContractClient` with no Electron and no kernel.
 *
 * ## What this is for, and the sin it exists to prevent
 *
 * The wired-tools rule requires a **pair** of tests per feature, and neither
 * alone counts: a kernel proof that a command produces the document effect, and
 * a UI test that the control dispatches exactly that command. The UI half needs
 * a client to dispatch into, in a browser, in milliseconds. Without one, the only
 * available UI test proves a button dispatches into the void — the display-only
 * sin wearing a green check.
 *
 * ## It is derived, not written
 *
 * `createClient` builds the surface from the channel registry, so **a shim that
 * does not implement the whole registry fails to compile.** That is the property
 * that stops a test double drifting away from the real thing while its tests
 * stay green, and it is why the handler map below is annotated
 * `ContractHandlers` rather than typed structurally: adding a channel breaks
 * this file until it is answered here too.
 *
 * ## The kernel is stubbed, and `packages/testing` cannot import it anyway
 *
 * The boundary permits `shared` and `contract` only. That is deliberate rather
 * than incidental: a shim that reached the real `DocumentService` would need a
 * filesystem, and the thing it exists to make possible is a test that runs in a
 * browser. What it models is the **contract**, not the engine — versions
 * advance, unknown documents are refused, and the wire shapes are the real ones.
 *
 * ## It goes through `wrapHandlers`, and that is the point of the design
 *
 * The obvious shim returns canned envelopes directly. This one runs the same
 * boundary code the main process runs: params are parsed by the real schemas,
 * results are validated against the real declarations, an undeclared failure
 * code becomes `internal`, and a throw is recorded as an incident rather than
 * rejecting. So a UI test meets the failure shapes it will actually meet — a
 * `Result` to destructure, never an exception to catch.
 *
 * ## Structured-clone in both directions, because the easy shape is the trap
 *
 * An in-process call passes object references. Real IPC serialises, and a value
 * that survives a reference pass and dies in `structuredClone` — a function, a
 * class instance, a `Symbol` — would work in every shim test and fail in the
 * shipped application. Cloning here makes the shim reject what the wire would
 * reject (audit item 2: the harness must not be richer than the real caller).
 *
 * **The two directions are not equally proven, and saying which is which is the
 * point.** The INBOUND clone is load-bearing and has a control: removing it
 * turns the non-serialisable-param case green, measured. The OUTBOUND clone
 * currently provides nothing a test can see, because `wrapHandler` returns
 * `parsedResult.data` — an object zod's parse just built — so results are
 * already fresh whether this clones them or not. Removing it reddens no case.
 *
 * It stays, as wire fidelity rather than as a proven mechanism, and the reason
 * it has no control is an expiry condition rather than an excuse: **the moment
 * any channel declares a result schema that can return its input by reference**
 * — a `z.custom`, a passthrough, an `any` — zod stops supplying the property and
 * this line becomes the only thing supplying it. A control written today would
 * pass for zod's reason and read as though it covered this one.
 */

/** How the shim was configured, and what a test can observe afterwards. */
/**
 * One answer from the shim's picker.
 *
 * The contract's own result type, narrowed to what a shim can produce: it is
 * `ChannelResult<'document.open'>`, so a variant added to the channel makes
 * every construction of one here a compile error rather than a silently
 * unhandled case.
 */
export type OpenAnswer = ChannelResult<'document.open'>;

/** One file of a `document.openSeveral` answer: the name it is reported by, and its outcome. */
export type NamedOpenAnswer = ChannelResult<'document.openSeveral'>['opened'][number];

/**
 * A one-file pick read as a list — what `document.openSeveral` answers when no list was queued: the single answer
 * the one-file picker would have given, an empty list for `cancelled`, and the document's own name for the file.
 */
function singleBatch(answer: OpenAnswer | undefined): readonly NamedOpenAnswer[] {
  if (answer === undefined || answer.kind === 'cancelled') return [];
  return [{ name: answer.kind === 'opened' ? answer.name || 'document.pdf' : 'document.pdf', outcome: answer }];
}

/**
 * What one `document.unlock` answers — {@link OpenAnswer}'s sibling, derived
 * from the channel for the same reason: a variant added there makes every
 * construction of one here a compile error rather than a silently unhandled
 * case.
 */
export type UnlockAnswer = ChannelResult<'document.unlock'>;

/** What one `document.sign` answers — {@link UnlockAnswer}'s sibling. */
export type SignAnswer = ChannelResult<'document.sign'>;

export interface BrowserShim {
  /** The renderer-facing surface. Complete by construction. */
  readonly client: ContractClient;
  /** Seeds an open document. Returns the id the client should use. */
  open: (id?: string) => DocId;
  /** Closes one, so `document-not-open` can be exercised. */
  close: (docId: DocId) => void;
  /** The version the shim believes a document is at, or `undefined`. */
  versionOf: (docId: DocId) => DocVersion | undefined;
  /** Diagnostics withheld from the client, in order. */
  readonly incidents: readonly Incident[];
  /**
   * How many times the renderer asked for the log to be revealed.
   *
   * A COUNT, not a boolean. *It was asked for* and *it was asked for once* are
   * different claims, and a command wired to fire on every render satisfies the
   * boolean perfectly.
   */
  revealedLog: () => number;
  /** Every written file the renderer asked main to show in its folder, in order. */
  revealedFiles: () => readonly FileHandle[];
  /** Every overlay the renderer asked main to paint, in order — the title bar's colours as it computed them. */
  titleBarOverlays: () => readonly { readonly color: string; readonly symbolColor: string; readonly height: number }[];
  /** How many times the renderer told main the window may close — `revealedLog`'s reason for a count. */
  windowCloses: () => number;
  /** How many times the renderer told main it is listening for close requests. */
  closeListenings: () => number;
}

/**
 * One link a test seeds a page with.
 *
 * The contract's own shape, restated here rather than imported, because the
 * contract exports schemas rather than types for this and a `z.infer` in a
 * fixture's signature is a type a test author cannot read. It is checked
 * against the real one where it matters: the shim's answers go through
 * `createClient`, which parses them.
 */
export type ShimPageLink = (
  | {
      readonly kind: 'internal';
      readonly page: number;
      readonly bounds: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };
    }
  | {
      readonly kind: 'external';
      readonly uri: string;
      readonly bounds: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };
    }
) & {
  /** How the document outlines it; a seeded link with none says `thin`, which is what `addLink` writes by default. */
  readonly outline?: 'none' | 'thin' | 'thick' | 'dashed' | 'other';
  readonly colour?: [number, number, number];
};

/** One line of a page's text layer and its box in display space at scale 1, as `document.pageTextLayer` reports it. */
export interface ShimPlacedLine {
  readonly text: string;
  readonly box: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };
  /**
   * Where its letters are, as the engine would read them (ADR-0280, Decision 2). STATED BY THE TEST, for `pageWordBoxes`'
   * reason: the shim has no engine. Absent, the line is answered with none and placed as before.
   */
  readonly letters?: {
    readonly origin: { readonly x: number; readonly y: number };
    readonly direction: { readonly x: number; readonly y: number };
    readonly size: number;
    readonly advances: readonly number[];
  };
  /** Which way it runs, as the kernel says of a line with a right-to-left letter in it; absent for any other. */
  readonly direction?: 'ltr' | 'rtl';
}

/**
 * One outline entry a test seeds a document with.
 *
 * `page` is `null` for an entry that resolves nowhere — an external URI, or a
 * destination the document does not define. Stated here so a test can build
 * that state, because it is the one a panel is most likely to get wrong.
 */
export interface ShimDestination {
  readonly title: string;
  readonly page: number | null;
  readonly depth: number;
}

/**
 * One optional-content group a test seeds a document with.
 *
 * `index` is what a toggle names — the group's position in `/OCProperties/OCGs`
 * — and it is carried rather than derived from the array position so that a
 * test can make the two differ. A panel that sent a row's position where a
 * layer's address was wanted toggles the wrong layer, and a fixture where the
 * two coincide is a fixture the defect handles correctly.
 */
export interface ShimLayer {
  readonly index: number;
  readonly name: string;
  readonly visible: boolean;
}

/**
 * One form field, as `document.formFields` answers it.
 *
 * The channel's shape rather than a convenience subset, so a case cannot set up
 * a field the real channel could not carry — which is the shim inventing a
 * document, and it is what `document.annotations` refuses to do next door.
 */
export interface ShimFormField {
  readonly page: number;
  readonly index: number;
  readonly kind: FormFieldKind;
  readonly name: string;
  readonly values: readonly string[];
  readonly on: boolean | null;
  readonly options: readonly string[];
  readonly readOnly: boolean;
  readonly multiline: boolean;
  readonly rect: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number } | null;
  /** The channel's mark for a value listed as a slice of a longer one. */
  readonly cut?: true;
  /** The channel's mark for a widget the document hides (`/F` bit 2). */
  readonly hidden?: true;
  /** A radio widget's own choice, which the Fields list names the option by; absent names it by the field. */
  readonly option?: string;
  /**
   * What filling it must respect (ADR-0226 Decision 4). OPTIONAL HERE, and the one member that is: a case that is not
   * about these rules names none, and the shim answers {@link PLAIN_RULES} for each it leaves out. A case about them
   * names the ones it means, so what the channel carries is still exactly what the case set up.
   */
  readonly required?: boolean;
  readonly maxLength?: number | null;
  readonly comb?: boolean;
  readonly masked?: boolean;
  readonly multiSelect?: boolean;
  readonly editable?: boolean;
  readonly calculated?: boolean;
  readonly format?: FieldFormat | null;
  /** How a dropdown or a list box is drawn (the owner's F1); absent is the channel's absent. */
  readonly look?: FieldLook;
}

/**
 * The families `app.fontFamilies` answers by default: a few a Windows machine holds, two Monstera bundles, and one whose
 * licence forbids embedding, by a name no real font has, which the one picker must leave out (N12).
 */
const SHIM_FONT_FAMILIES = [
  { name: 'Arial', origin: 'installed', embedding: 'subset' },
  { name: 'Locked Display', origin: 'installed', embedding: 'never' },
  { name: 'Calibri', origin: 'installed', embedding: 'subset' },
  { name: 'Cambria', origin: 'installed', embedding: 'subset' },
  { name: 'Carlito', origin: 'bundled', embedding: 'subset', looksLike: 'Calibri' },
  { name: 'Courier New', origin: 'installed', embedding: 'subset' },
  { name: 'Segoe UI', origin: 'installed', embedding: 'subset' },
  { name: 'Times New Roman', origin: 'installed', embedding: 'subset' },
  { name: 'Tinos', origin: 'bundled', embedding: 'subset', looksLike: 'Times New Roman' },
] as const;

/** The rules of a field that has none: not required, no limit, one value, no format. */
const PLAIN_RULES = {
  required: false,
  maxLength: null,
  comb: false,
  masked: false,
  multiSelect: false,
  editable: false,
  calculated: false,
  format: null,
} as const;

export interface BrowserShimOptions {
  readonly version?: string;
  readonly installChannel?: 'store' | 'web' | 'development';
  /** The cloud providers this shim's build carries client values for. Defaults to both, the Store package's state. */
  readonly cloudProviders?: readonly ('onedrive' | 'google-drive')[];
  /** Whether Media Foundation is on the shim's machine. Defaults to `true`; `false` is a Windows N edition. */
  readonly mediaFoundation?: boolean;
  /** The computer's regional format the shim reports. Defaults to `en-GB`. */
  readonly regionalLocale?: string;
  /** What `app.info` answers as physical memory, for a case about the Memory for pages limit. Absent is 8 GB. */
  readonly physicalMemory?: number;
  /**
   * Which OCR models this shim's machine has. Defaults to `['eng']`.
   *
   * `[]` is the state a machine with nothing provisioned is in, and a case about
   * the unavailable dialog is the one that asks for it.
   */
  readonly ocrLanguages?: readonly OcrLanguage[];
  /**
   * The native components whose files do not match the manifest once *Verify files* hashes them, by id.
   *
   * The Components dialog's tallest state is a changed component with every row beside it, and a browser holds no
   * file that could differ, so a case about that state names the component, as `ocrLanguages` names a machine's models.
   * Answered `changed` only to a verify, as the shell does: the cheap first look reads what is present.
   */
  readonly changedComponents?: readonly NativeComponentId[];
  /**
   * Documents whose lane is saturated, by id.
   *
   * A declared outcome the renderer must handle by backing off. It is a set a
   * test controls rather than a condition the shim simulates, because the shim
   * has no lane — modelling one would be inventing an engine here.
   */
  readonly busy?: ReadonlySet<string>;
  /**
   * Undo steps each document's next command reports as dropped, by id.
   *
   * §4's checkpoint budget, as a value a test supplies rather than behaviour
   * the shim invents: there are no checkpoints here and no ceiling, so any
   * number this side computed would be arithmetic nothing ships.
   */
  readonly trims?: ReadonlyMap<string, number>;
  /**
   * The characters each document's next command reports drawn as boxes, by id (ADR-0174) — a value a test supplies,
   * `trims`' reason: the shim has no fonts to draw with.
   */
  readonly boxes?: ReadonlyMap<string, readonly BoxedInEditEntry[]>;
  /**
   * The older copies each document's next command reports it could not encrypt, by id
   * ([ADR-0178](../../../docs/DECISIONS/0178-a-protect-that-applied-is-not-failed-by-a-copy-it-could-not-seal.md)) —
   * a value a test supplies, `trims`' reason: the shim seals no copies, having no filesystem.
   */
  readonly unsealed?: ReadonlyMap<string, readonly string[]>;
  /**
   * Documents whose save answers something other than `saved`, by id.
   *
   * Same reasoning as {@link BrowserShimOptions.busy} and the same shape: the
   * shim has no filesystem and no open-document index, so modelling a contested
   * target or a held rename would be inventing both. A test says which answer it
   * wants, and the renderer's handling of it becomes assertable — which is the
   * point, since a save UI that only ever meets success is one where the two
   * outcomes invariant 18 exists for have never been rendered.
   */
  readonly saveRefusals?: ReadonlyMap<
    string,
    // `'write-failed'` is a write refused for a cause nothing could tell; the object names the cause (cloud-4 7b).
    'contested' | 'replaced' | 'target-absent' | 'unverifiable' | 'write-failed' | { readonly writeFailed: SaveWriteCause }
  >;
  /**
   * What `document.fileAccess` answers for a document, by its id: `writable` for any not named, which is what a file
   * a person just opened usually is.
   */
  readonly fileAccess?: ReadonlyMap<string, FileAccess>;
  /** Which of two documents' files is the newer, for `document.newerOf`; `neither` when a case does not say. */
  readonly newerOf?: (first: string, second: string) => 'first' | 'second' | 'neither';
  /** What `document.workOnCopy` answers, in turn; `cancelled` once these run out, the dismissed picker. */
  readonly workOnCopies?: readonly ChannelResult<'document.workOnCopy'>[];
  /**
   * What `document.saveCopy` answers, for {@link saveRefusals}' reason.
   *
   * **Not a map by document**, which is the difference from the field above and
   * is the channel's shape rather than a simplification: writing a copy is one
   * dialog the user is in front of, so a case is about *what happened this
   * time* and never about two documents disagreeing.
   *
   * A number is a byte count and means the copy landed; `'write-failed'` is the
   * filesystem refusing; an object carries the count of other open documents
   * reaching the destination. **Absent means the user dismissed the dialog**,
   * which is the default so that the outcome a renderer most often mishandles
   * is the one it meets unless a case says otherwise.
   */
  readonly copyDestination?: number | 'write-failed' | { readonly openElsewhere: number };
  /**
   * The one-based pages the PowerPoint export reports it wrote as Exact look (ADR-0210). Absent is none, which is what an
   * export that read every page editable answers.
   */
  readonly powerPointFellBack?: readonly number[];
  /**
   * What `document.insertImage` answers, in order; `cancelled` once the queue is empty, for `copyDestination`'s reason:
   * the outcome a case gets by saying nothing is the one that changes no document. An `inserted` answer moves the
   * target to its version AND seeds the composed tab, `markdownAppends`' rule, the route being the same.
   */
  readonly imageInserts?: readonly ChannelResult<'document.insertImage'>[];
  /**
   * What `document.pageAdjustment` answers for a page, by its 0-based index; `changes` for any page not named. A browser
   * holds no raster to measure, so a case about a page Straighten or Crop to paper would leave alone names it.
   */
  readonly pageAdjustments?: Readonly<Record<number, PageAdjustmentOutcome>>;
  /**
   * What the image picker answers, for `document.placeImage`.
   *
   * **A separate option from `insertedImage`**, where `document.extract` and
   * `document.saveCopy` deliberately share one: those two run the same
   * destination path in production, and these two do not — an inserted image
   * becomes a page through `@cantoo/pdf-lib` and a placed one becomes a
   * `/Stamp` through MuPDF. A shared switch would let a case configure the
   * insert and exercise the placement.
   */
  readonly placedImage?: 'unreadable' | 'too-large' | { readonly byteLength: number };

  /** Documents whose next save would break this many signatures — `document.save` answers so until agreed. */
  readonly saveBreaksSignatures?: ReadonlyMap<string, number>;

  /**
   * The person's library, as main would hold it: the entries it starts with, their pictures by id, and what the picker
   * answers for `library.addPicture` — a picture's name and bytes, or `null` for a cancelled picker. Held in memory for
   * the page's life, so a case that keeps or removes one sees the next `library.list` change.
   */
  readonly library?: {
    readonly entries?: readonly LibraryEntry[];
    readonly pictures?: ReadonlyMap<string, { readonly mediaType: 'image/png' | 'image/jpeg'; readonly bytes: Uint8Array }>;
    readonly pick?: { readonly name: string; readonly bytes: Uint8Array } | null;
  };

  /**
   * What `document.placeBarcode` answers — its own switch for `placedImage`'s reason: the bytes
   * come from a writer rather than a picker. Absent is a placement of 2,048 bytes, because the
   * interesting refusal is the one a case asks for.
   */
  readonly placedBarcode?: 'refused';

  /** The rules `document.accessibilityCheck` answers. Absent is none. */
  readonly accessibilityRules?: readonly {
    readonly clause: string;
    readonly test: number;
    readonly verdict: 'passed' | 'failed' | 'not-applicable' | 'not-determined';
    readonly count: number;
    readonly pages: readonly number[];
    /** Where the first failures are (ADR-0183); a rule with no place on any page has none. */
    readonly spots: readonly {
      readonly page: number;
      readonly box: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number } | null;
    }[];
  }[];

  /** What `document.pageBarcodes` reads on any page. Absent is none. */
  readonly pageBarcodes?: readonly {
    readonly format: string;
    readonly text: string;
    /** Where it is on the page; absent is a box an inch in from the corner. */
    readonly box?: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };
  }[];

  /**
   * What `document.importFormData` answers — its own switch, not the image's.
   *
   * Separate because a case that configures a picked image and exercises an
   * import would be a case configuring one thing and asserting another, which
   * is the exact hazard the shared `copyDestination` switch is documented as
   * accepting for channels that really do run one path in production. These two
   * do not: the import reads a data file and the placement reads a picture.
   */
  readonly importedFormData?:
    | 'unreadable'
    | 'too-large'
    | { readonly matchedNothing: number }
    | {
        readonly byteLength: number;
        /** How many fields it filled. Absent is one. */
        readonly filled?: number;
        /** The fields it left alone, each with a reason. Absent is none. */
        readonly skipped?: readonly { readonly name: string; readonly reason: ImportSkipped['reason'] }[];
        readonly more?: number;
      };
  /** What `document.importAnnotations` answers — its own switch, for `importedFormData`'s reason. */
  readonly importedAnnotations?: 'unreadable' | { readonly byteLength: number };
  /**
   * The bytes each document is readable as, by id.
   *
   * **Real bytes rather than a generator**, because the one caller that matters
   * is PDF.js: a renderer test drives the shipped transport against the shipped
   * parser, and a parser fed synthetic bytes reports a corrupt document, which
   * is a fixture the defect also produces. A test supplies a fixture PDF and the
   * page it expects.
   *
   * A document with no entry here answers `document-not-open` — not an empty
   * range. Zero bytes is a document PDF.js rejects for a reason that has nothing
   * to do with what a test was asking about.
   */
  readonly documentBytes?: ReadonlyMap<string, Uint8Array>;

  /**
   * The pages every `document.execute`, undo and redo answers as changed (ADR-0262). The shim applies nothing, so a
   * case says what its command changed; absent is `'all'`, what a kind no drawing check covers declares.
   */
  readonly changedPages?: 'all' | readonly number[];

  /**
   * A font's bytes, answered by `app.bundledFace` for any bundled family once `released` settles — the case's to settle,
   * so it sees a list drawn BEFORE a face arrives and again after it. The family a face is given to is the name it is
   * registered under, so any valid font file serves; a case passes a committed one rather than a provisioned bundle,
   * which a runner may not have.
   */
  readonly bundledFace?: { readonly bytes: Uint8Array<ArrayBuffer>; readonly released: Promise<void> };

  /**
   * What `document.viewModel` answers, in order, across the whole shim.
   *
   * ## Scripted, and deliberately NOT simulated
   *
   * The obvious shape is to seed one model per document and have the shim apply
   * a `rotatePages` command to it. That is a second implementation of what
   * rotation means (B3a): MuPDF's snap, inheritance, and the absolute-versus-
   * relative question all live in `pageGeometry.ts`, and a shim that got any of
   * them subtly right would agree with the kernel until the day it did not — in
   * a component whose whole purpose is that tests trust it.
   *
   * A sequence asks the question a renderer test can actually answer: *did the
   * renderer read the model again after the version moved, and draw what it was
   * told?* The arithmetic is the kernel's, and it is proven against a real
   * engine in `pageGeometry.test.ts`.
   *
   * The last entry repeats once the sequence is exhausted, so a test supplying
   * one model gets a stable document and a test supplying two describes a
   * change. A document with no sequence at all answers a single flat page —
   * enough for a renderer to draw, and not enough for a test to accidentally
   * assert about.
   */
  readonly viewModels?: readonly {
    readonly pageCount: number;
    readonly rotations: readonly number[];
    /** The document's reading order; a model that says none answers `L2R`, as a document with no `/Direction` reads. */
    readonly direction?: 'L2R' | 'R2L';
  }[];

  /**
   * What a page holds, for `document.searchPage` to search.
   *
   * **Lines rather than matches**, so the shim searches rather than agreeing
   * with whatever a test expected. A shim answering canned matches would let a
   * UI test pass against a renderer that sent the wrong query, the wrong page,
   * or no query at all — which is the display-only defect wearing a green
   * check, and the exact thing the wired-tools pair exists to catch.
   *
   * Indexed by page, so a test can put its needle on page 2 and assert the
   * renderer asked for page 2. A page with no entry holds no text.
   */
  readonly pageLines?: readonly (readonly string[])[];

  /**
   * One document's lines in place of {@link pageLines}, for a case about two documents whose text differs — Side by
   * Side's comparison (ADR-0131). Every page-text channel reads through the same lookup, so a document's search, word
   * count and text layer cannot describe two different texts.
   */
  readonly documentPageLines?: ReadonlyMap<DocId, readonly (readonly string[])[]>;

  /**
   * The lines WITH THE BOXES the engine reported, in place of {@link pageLines}, for a case about where the text sits —
   * a drag through the gaps between lines is decided by geometry, and `pageLines`' evenly spaced rows of equal width
   * have no paragraph gap, no indent, no column and no overlap. The text is these lines' own, so every page-text
   * channel still reads one text.
   */
  readonly pageLinesPlaced?: readonly (readonly ShimPlacedLine[])[];

  /**
   * Each page's word boxes as the engine would read them (`document.pageWordBoxes`): a line, its box, and `x0, y0,
   * x1, y1` for each token `tokensOf` cuts from it. STATED BY THE TEST, never derived here — the shim has no engine,
   * and boxes it divided out of a line's width would be a metric no engine answers. Absent, every page answers none,
   * as before.
   */
  readonly pageWordBoxes?: readonly (readonly (ShimPlacedLine & { readonly boxes: readonly number[] })[])[];

  /**
   * What `window.edit` runs through — main's attached window, for a shim that has a page. Absent,
   * the channel answers `done: false`, main's own answer with no window attached.
   */
  readonly edit?: (action: WindowEditAction) => Promise<void>;

  /** A crash report left by a previous run, for the start screen's offer (ADR-0109). Absent is none. */
  readonly crashReport?: { readonly id: string; readonly crashedAt: string };

  /**
   * What main's update check found this start (ADR-0110). Absent, `dormant` — this build's own answer, so no screen
   * that is about something else carries the indicator or the security notice.
   */
  readonly updateStatus?: UpdateStatus;

  /**
   * Which pages carry a picture and no text, indexed by page.
   *
   * A shim that derived this from `pageLines` alone could only ever answer
   * `'text'` or `'empty'`, and `'image-only'` is the state D6's first row
   * exists for — so a UI test for it would be untestable against this harness,
   * which is the display-only defect one layer down: the surface would be
   * asserted against a shim that cannot produce the input it renders.
   *
   * A page listed here answers `'image-only'` **when it also has no lines**.
   * The kernel decides by what MuPDF reported and text always wins; a shim that
   * let a test seed both would let a case assert an answer the product cannot
   * give.
   */
  readonly pageImages?: readonly number[];
  /** Which pages carry Monstera's own recognised text, by page: `document.pageTextLayer`'s `ownLayer`. */
  readonly ownLayers?: Readonly<Record<number, 'none' | 'current' | 'earlier'>>;

  /**
   * The links each page carries, indexed by page.
   *
   * Seeded by the test rather than canned here, for `pageLines`' reason: a shim
   * answering the same links whatever it was asked would let a panel pass
   * against a renderer that requested the wrong page.
   *
   * A page with no entry has no links, which is a real state — most pages of
   * most documents have none.
   */
  readonly pageLinks?: readonly (readonly ShimPageLink[])[];

  /**
   * The document's outline, flattened, as a test wants it.
   *
   * A document with no outline is the common case, so the default is none —
   * which is a real state a panel must render rather than an empty fixture.
   */
  readonly destinations?: readonly ShimDestination[];

  /**
   * The outline from a given version on, for a case about what a command did to it (a delete takes the entries that
   * named its pages, ADR-0155): the highest version listed at or below the document's current one answers, and
   * {@link destinations} answers below them all. The kernel decides what an outline holds after a command; this only
   * says what main answered, so the case can ask whether the panel shows THAT rather than what it read before.
   */
  readonly destinationsFrom?: Readonly<Record<number, readonly ShimDestination[]>>;

  /**
   * What `document.layers` answers, in order, across the whole shim.
   *
   * **Scripted, for `viewModels`' reason and not for a weaker one.** The
   * obvious shape is to hold one list and have the shim apply a
   * `setLayerVisibility` command to it, which is a second implementation of
   * what a toggle means (B3a): visibility is `/OCProperties`' default
   * configuration, whose `/BaseState` decides whether hiding a layer ADDS to
   * `/OFF` or REMOVES from `/ON`, and a shim that assigned one boolean would
   * agree with the kernel until it met a document of the second kind. The
   * kernel's answer is proven against a real engine in `layers.test.ts`.
   *
   * A sequence asks what a renderer test can answer: *did the panel read again
   * after the version moved, and draw what it was told?* The last entry
   * repeats, so one list is a stable document and two describe a change.
   *
   * At least one hidden layer is what makes a case about visibility mean
   * anything — a list where everything is visible cannot tell a panel that read
   * the flag from one that assumed it.
   */
  readonly layers?: readonly (readonly ShimLayer[])[];

  /**
   * The document's form fields, as a scripted sequence.
   *
   * `layers`' shape for `layers`' reason, and the argument is sharper here: the
   * obvious alternative is to hold one list and apply a `fillFormField` to it,
   * which would be a second implementation of what filling means — and the
   * kernel's own answer took a measurement to get right. MuPDF's `toggle()` is
   * keyed on `/AS`, a radio group's siblings move together, and a shim
   * assigning one boolean would agree with the kernel until it met a document
   * where those matter.
   *
   * A sequence asks what a renderer case can answer: *did the panel dispatch,
   * and did it read again and draw what it was told when the version moved?*
   * The last entry repeats, so one list is a stable document and two describe a
   * change.
   *
   * Unseeded, the shim answers with none — a document with no form is the
   * common case, and it is the honest empty rather than an invented field.
   */
  readonly formFields?: readonly (readonly ShimFormField[])[];
  /**
   * How long `document.formFields` takes to answer at any version after the first, in milliseconds: the gap a real write
   * leaves between the version moving and its fields being read again, during which the list at the version on show is
   * empty. Absent answers at once, as every other read here does.
   */
  readonly formFieldsLateBy?: number;

  /**
   * What `document.annotations` lists: page, walk index, kind and rect, in PDF user space.
   *
   * A single list, which `annotationsFrom` may hold back until a version, for a case about a mark just written.
   * Absent is an empty document, which is what every case that is not about existing marks
   * wants.
   */
  readonly annotations?: readonly {
    readonly page: number;
    readonly index: number;
    readonly kind: AnnotationKindName;
    readonly rect: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number } | null;
    /** The walk index this mark answers, for a case about a thread. Absent is an ordinary mark. */
    readonly inReplyTo?: number | null;
    /** `/T`, for a case about the author (ADR-0103). Absent names nobody. */
    readonly author?: string;
    /** `/CreationDate` as a UTC instant, for a case about the date. Absent is no date. */
    readonly created?: string | null;
    /** The blend its appearance is drawn in. Absent is `normal`, the format's own. */
    readonly blend?: 'multiply' | 'normal';
    /**
     * The mark's whole comment, for a case about editing one. The walk lists it sliced and says `cut`, as the
     * kernel's does, and `document.annotationWords` answers it whole. Absent is no comment.
     */
    readonly contents?: string;
    /** How a text mark's words are drawn, for a case about reopening them in their own box. Absent is none read. */
    readonly typed?: AnnotationWordsStyle;
    /** A line's ends or a polygon's corners, for a case about moving one (the owner's O8). Absent is a box-shaped mark. */
    readonly points?: { readonly x: number; readonly y: number }[];
    /** What a measurement measures and at which scale, for a case about its live reading (the owner's B1). */
    readonly measured?: { readonly kind: MeasuredKind; readonly scale: MeasureScale };
    /**
     * Its object number in the document the case serves, for a case about drawing the page without it while it is
     * dragged (B1). The case must name the object the served bytes actually hold, or PDF.js leaves nothing out.
     */
    readonly object?: number;
    /**
     * A stamp whose appearance draws a picture, what *Comment › Image* places: for a case about Edit text counting it
     * among what a block would cover. Absent on every other mark, as the kernel's walk answers it.
     */
    readonly pictured?: true;
  }[];
  /**
   * The version from which `annotations` is in the document; before it the list is empty. For a case about a mark a
   * command has just written, where a read taken at the version before the write must not find it. Absent is every
   * version.
   */
  readonly annotationsFrom?: number;

  /**
   * What `document.flatFieldCandidates` proposes.
   *
   * A single list rather than a sequence like `formFields`, because nothing
   * here re-reads it: a proposal is asked for once and reviewed.
   */
  readonly flatFieldCandidates?: readonly {
    readonly rect: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };
    readonly label: string;
    readonly name: string;
    readonly kind?: 'text' | 'checkbox' | 'radio';
    readonly option?: string;
    /** The page it is proposed on; absent proposes it on every page asked about. */
    readonly page?: number;
    /** Where the preview marks it; absent marks it at `rect`'s numbers, since the shim draws no page geometry. */
    readonly shown?: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };
  }[];
  /** How many places `document.flatFieldCandidates` says already hold a field. Absent is none. */
  readonly flatFieldsAlready?: number;
  /**
   * What `app.fontFamilies` lists. Absent is a short list of families a Windows machine holds, so a picker case sees
   * installed names by default; `null` is a build with no host to read them (`listed: false`).
   */
  readonly fontFamilies?:
    | readonly {
        readonly name: string;
        readonly origin: 'installed' | 'bundled';
        readonly embedding: 'subset' | 'whole' | 'never';
        readonly looksLike?: string;
      }[]
    | null;
  /**
   * What `document.formFieldProperties` answers beyond a list's own members, by field name: a tooltip, a format, a
   * calculation. Absent is the defaults of a field that has none of them.
   */
  readonly fieldProperties?: Readonly<Record<string, Partial<FormFieldRead>>>;
  /**
   * What `document.buttonActions` answers for a push button, by field name (ADR-0259). An `editFormFields` this shim is
   * sent that sets a button's `buttonActions` replaces its entry, numbered as the kernel numbers a written list, so a
   * case can set a button's actions in Properties and then press it. The field list's `actions` summary follows it.
   */
  readonly buttonSteps?: Readonly<Record<string, readonly ButtonStep[]>>;
  /**
   * The editable blocks `document.textBlocks` answers, on every page.
   *
   * A list, for `flatFieldCandidates`' reason. **`null` is a third state and
   * not the same as `[]`**: an installation with no PDFium answers
   * `engine-unavailable`, and a page with no text answers an empty list — a
   * shim that could only express the second would leave the branch a user
   * without the engine actually takes untested, which is most of them.
   */
  readonly textBlocks?: ChannelResult<'document.textBlocks'>['blocks'] | null;
  /**
   * The blocks `document.textBlocks` answers once a command has been applied to the document, in place of `textBlocks`:
   * the page as the write left it. Absent is `textBlocks` at every version. A surface that tells a block the document
   * opened with from one a person's write changed (Edit text's past-the-page sentence, Fix 3 of 2026-11-17) can only be
   * driven to the second state by a read that differs after the write, and a shim whose read never moved could reach
   * only the first.
   */
  readonly textBlocksWritten?: ChannelResult<'document.textBlocks'>['blocks'];
  /**
   * Which writer the shim's pages name (ADR-0176 Decision 1): `objects` unless a case says the page shows Type 3 text,
   * which is what a page a case wrote down is unless it says otherwise.
   */
  readonly textRewrite?: ChannelResult<'document.textBlocks'>['rewrite'];
  /**
   * What `document.blockFaces` answers, the read on open (ADR-0271 section 5): the fonts, and each run's place among them
   * by the run's first object. Absent is no font for every run, which is what an installation with no faces answers,
   * and the editor draws each run in the face PDF.js loaded or its kind of face.
   */
  readonly blockFaces?: {
    readonly fonts: ChannelResult<'document.blockFaces'>['fonts'];
    readonly runs: ReadonlyMap<number, number>;
  };
  /**
   * What `ai.translatePage` answers. Absent is a refusal with no key — no provider exists in a
   * browser — so a case that wants the write that follows a translation hands one in.
   */
  readonly translation?: ChannelResult<'ai.translatePage'>;
  /**
   * What `cloud.status` answers. Absent is every provider not configured, what a build without client values is — so
   * a case that draws Cloud storage's signed-in and signed-out sections hands their states in.
   */
  readonly cloudStatus?: ChannelResult<'cloud.status'>;
  /** Milliseconds a channel waits before it answers, by channel: main's time, for a case about what is drawn meanwhile. */
  readonly delays?: Readonly<Partial<Record<keyof ContractHandlers, number>>>;
  /** What `ai.models` answers. Absent is an empty list, what a build with no provider offers. */
  readonly aiModels?: ChannelResult<'ai.models'>;
  /**
   * A refusal `ai.ask` answers by code, for a case about what the panel says of one. Absent is an ask that did not
   * start, since no provider is reached from a browser.
   */
  readonly aiAskRefusal?: DeclaredOf<typeof channels, 'ai.ask'>;
  /**
   * Whether `ai.ask` answers *started*, for a case that then streams the answer in with `pushEvent`. Absent is
   * *not started*: no provider in a browser. Opening a PDF loads no saved conversation (ADR-0279 Decision 8), so this is
   * how a rendered case puts one on screen: asked, and answered, as a person's is.
   */
  readonly aiAskStarts?: boolean;
  /** What a started `ai.ask` answers went with the question, for a case that draws the bubble's *Sent* line. Absent is none. */
  readonly aiAskSent?: ChannelResult<'ai.ask'>['sent'];
  /** Whether `ai.history.note` answers that the note that chat history is on is shown. Absent is not shown. */
  readonly aiHistoryNote?: boolean;
  /** What `ai.history.list` answers: the open PDF's saved conversations, in one page. Absent is none. */
  readonly aiConversations?: ChannelResult<'ai.history.list'>['conversations'];
  /** What `ai.models.held` answers per provider. A provider absent here answers `aiModels`, or the empty list. */
  readonly aiHeldModels?: Partial<Record<AiProviderId, AiModelListAnswer>>;
  /**
   * The objects `document.pageObjects` answers.
   *
   * `textBlocks`' three states, for its reason: `null` and `undefined` are the
   * machine with no PDFium, and `[]` is a page with nothing on it.
   */
  readonly pageObjects?:
    | readonly {
        readonly index: number;
        readonly kind: 'unknown' | 'text' | 'path' | 'image' | 'shading' | 'form';
        readonly left: number;
        readonly bottom: number;
        readonly right: number;
        readonly top: number;
        /** What its clip lets through, where one narrows it (E3), as PDFium's walk answers. */
        readonly shown?: { readonly left: number; readonly bottom: number; readonly right: number; readonly top: number };
        /** Its matrix's turn, where it is turned (E6), as PDFium's walk answers. */
        readonly turn?: number;
        readonly fill: {
          readonly red: number;
          readonly green: number;
          readonly blue: number;
          readonly alpha: number;
        } | null;
      }[]
    | null;

  /**
   * What a previous run stored, as `settings.load` will answer it.
   *
   * A fixture rather than something a test writes first through
   * `settings.save`: *the renderer applies what was stored* and *the renderer
   * stores what was changed* are two claims, and a test that had to make the
   * second true in order to set up the first could not tell them apart.
   *
   * **Deliberately unvalidated**, matching the channel. A stored value the
   * registry refuses is the interesting fixture — it is what an older build
   * wrote — so a shim that rejected one could not be used to test the fallback.
   */
  readonly settings?: Readonly<Record<string, unknown>>;
  /**
   * What the OS credential store already holds, keyed by setting id.
   *
   * Separate from {@link settings} for the reason main keeps two documents: a
   * case asserting that a key never reached the settings object needs the two
   * to be distinguishable in the harness as well.
   */
  readonly secrets?: Readonly<Record<string, string>>;
  /**
   * Documents whose next command throws.
   *
   * Exists so the `internal` path is reachable. A failure shape nothing can
   * produce is one the renderer's handling of is never exercised, which is the
   * display-only sin one level down.
   */
  readonly faulty?: ReadonlySet<string>;
  /**
   * What `document.open` answers, in order, one per call.
   *
   * **A queue rather than a single value**, because the interesting cases are
   * sequences: cancel then open, open then open-again-already-open. A shim that
   * returned one fixed outcome forever could not express either, and a test
   * wanting the second would have to build its own client — which is the second
   * implementation of the boundary this shim exists to be.
   *
   * Unset, or exhausted, answers `cancelled`: the outcome that changes no state
   * and is a user closing a dialog. A default of `opened` would make every test
   * that never mentions opening quietly open a document.
   */
  readonly opens?: readonly OpenAnswer[];
  /**
   * What `document.openSeveral` answers, one list per call — the Open command's multiple selection. Each entry is a
   * file with the name it is reported by and its outcome, exactly the channel's.
   *
   * Unset or exhausted, a call is answered as the real picker without a multiple selection answers it: from `opens`,
   * one file or none (`cancelled` is an empty list), so every case written against a one-file Open is unchanged.
   */
  readonly openBatches?: readonly (readonly NamedOpenAnswer[])[];
  /**
   * What `document.newFromMarkdown` answers, in order — `opens`' queue and its
   * default, for its reason: unset or exhausted is `cancelled`, the outcome that
   * changes nothing. An `opened` answer seeds the document as `document.open`'s does.
   */
  readonly markdownNews?: readonly ChannelResult<'document.newFromMarkdown'>[];
  /**
   * Documents that carry signatures, by id: `document.execute` there answers `breaks-signatures` unless the request
   * says the person agreed (ADR-0149). The shim models no engine, so it cannot tell which commands break one; a case
   * that needs the question names the document, as `busy` names a saturated lane.
   */
  readonly signed?: ReadonlySet<string>;
  /**
   * A refusal `document.execute` answers for a document, by id, whole with any detail its code declares, for a case
   * about what a person reads of one (ADR-0169's `edit-refused`). The shim models no engine, so a case names the
   * document, as `busy` names a saturated lane.
   */
  readonly refusals?: ReadonlyMap<string, DeclaredFailure<DeclaredOf<typeof channels, 'document.execute'>>>;
  /**
   * What `document.editCopy` answers, in order — `markdownNews`' queue and default: unset or exhausted is `cancelled`.
   * An `edited` or `edit-refused` answer seeds the copy, which is open either way.
   */
  readonly editCopies?: readonly ChannelResult<'document.editCopy'>[];
  /** What `document.newFromCsv` answers, in order — `markdownNews`' queue and default. */
  readonly csvNews?: readonly ChannelResult<'document.newFromCsv'>[];
  /** What `document.newFromOffice` answers, in order — `markdownNews`' queue and default. */
  readonly officeNews?: readonly ChannelResult<'document.newFromOffice'>[];
  /** What `document.newFromImages` answers, in order — `markdownNews`' queue and default. */
  readonly imageNews?: readonly ChannelResult<'document.newFromImages'>[];
  /** What `document.openFromUrl` answers, in order — `markdownNews`' queue and default. */
  readonly urlOpens?: readonly ChannelResult<'document.openFromUrl'>[];
  /** What `document.newFromCapture` answers, in order — `markdownNews`' queue and default. */
  readonly captureNews?: readonly ChannelResult<'document.newFromCapture'>[];
  /**
   * What `document.appendMarkdown` answers, in order, with the same default.
   *
   * An `appended` answer moves the target to its version AND seeds the composed
   * document, because the real channel leaves both: the merge changed one, and the
   * other is open as a tab (ADR-0060's correction).
   */
  readonly markdownAppends?: readonly ChannelResult<'document.appendMarkdown'>[];
  /** What `document.editPageExternally` answers, in order; `cancelled` once the queue is empty. */
  readonly externalEditSends?: readonly ChannelResult<'document.editPageExternally'>[];
  /** What `document.awaitExternalEdit` answers, in order; `ended` once the queue is empty. */
  readonly externalEditWaits?: readonly ChannelResult<'document.awaitExternalEdit'>[];
  /**
   * What `document.reimportExternalEdit` answers, in order; `no-edit` once the queue is
   * empty. A `reimported` answer moves the target to its version AND seeds the edited
   * page's tab, for `markdownAppends`' reason.
   */
  readonly externalEditReimports?: readonly ChannelResult<'document.reimportExternalEdit'>[];

  /**
   * What `document.unlock` answers, in order.
   *
   * `opens`' sibling and for its reason: the outcome a surface has to handle is
   * a *sequence* — a wrong password, then a right one — and a shim answering
   * one fixed outcome forever cannot express it.
   *
   * Unset, or exhausted, answers `not-locked`, which is what every document in
   * every other test is. A default of `wrong-password` would fail an unrelated
   * test that happened to unlock, for a reason it never set up.
   */
  readonly unlocks?: readonly UnlockAnswer[];

  /**
   * What `document.sign` answers, in order.
   *
   * {@link BrowserShimOptions.unlocks}' sibling. Unset, or exhausted, answers
   * `cancelled` — the outcome that changes no state.
   */
  readonly signings?: readonly SignAnswer[];

  /**
   * What `document.signatures` answers.
   *
   * **One value rather than a queue**, unlike its two neighbours: reading the
   * signatures is a query and answers the same thing until the document
   * changes, so a sequence would be modelling a state machine this channel does
   * not have.
   */
  readonly signatures?: ChannelResult<'document.signatures'>;

  /** What `document.certification` answers for every open document: uncertified and unsigned unless a case says. */
  readonly certification?: ChannelResult<'document.certification'>;

  /** The fonts `document.fonts` names: none unless a case gives some, which is what a document with no text answers. */
  readonly documentFonts?: readonly { readonly name: string; readonly partial: boolean }[];

  /** Where `document.pageMarks` says the stamps are (ADR-0246): none unless a case gives some. */
  readonly pageMarks?: PageMarksRead;

  /**
   * What `document.recent` answers.
   *
   * Empty by default, because a first launch is the real state a start screen
   * must render — and a default list would make every case that never mentions
   * recent files show one.
   */
  readonly recent?: ChannelResult<'document.recent'>['entries'];

  /**
   * Whether the previous run exited cleanly. Defaults to `true`.
   *
   * The default is the ordinary state and the interesting fixture is `false`,
   * which is what a surface offering to recover has to be driven by. A shim
   * defaulting to `false` would make every case a crash-recovery case.
   */
  readonly lastExitClean?: boolean;

  /** What `app.reviewPrompt` answers, for the screens that show the review note. `nothing` by default. */
  readonly reviewAsks?: ReviewQuestion;

  /**
   * What was open when the previous run ended. Defaults to nothing.
   *
   * SEPARATE from `recent`, and a shim that derived it from the head of that
   * list would be modelling the inference multi-document tabs ended rather
   * than the recording that replaced it. A case about recovery has to be able
   * to name two documents that are not the two most recently opened.
   */
  readonly lastSession?: ChannelResult<'document.recent'>['lastSession'];
}

/**
 * A shallow structured clone, used to model the wire.
 *
 * `structuredClone` is on `globalThis` in Node 17+ and in every browser this
 * targets, so no import is needed and no polyfill is carried.
 *
 * @param value anything crossing the modelled boundary
 */
function acrossTheWire<T>(value: T): T {
  return structuredClone(value);
}

/**
 * One part of a seeded list, cut as `main`'s `listPart` cuts it: at most `size` items from `from`, and where the next
 * part begins. Keyed by the field the channel names its items with, so each handler spreads it into its own answer.
 */
function shimPart<T, K extends string>(
  whole: readonly T[],
  from: number,
  size: number,
  key: K,
): { readonly next: number | null } & Record<K, readonly T[]> {
  const end = from + size;
  return { next: end < whole.length ? end : null, [key]: whole.slice(from, end) } as { readonly next: number | null } & Record<
    K,
    readonly T[]
  >;
}

/**
 * The affix file the shim's dictionary carries.
 *
 * One directive, which is all Hunspell requires: the encoding. Everything else
 * an affix file can express — prefixes, suffixes, compounding, keyboard
 * layout — is a rule for generating word forms, and a three-word vocabulary
 * has none to generate.
 */
/** A document with no page stamps, as `document.pageMarks` answers it (ADR-0246). */
const NO_KIND_MARKS = { pages: null, settings: null, others: 0, inline: 0 } as const;
const NO_PAGE_MARKS: PageMarksRead = { watermark: NO_KIND_MARKS, headerFooter: NO_KIND_MARKS, bates: NO_KIND_MARKS, older: 0 };

const SHIM_AFFIX = 'SET UTF-8\n';

/**
 * The shim's vocabulary, in Hunspell's own format: a count, then the words.
 *
 * Chosen so a case can assert **both directions** without another fixture —
 * `document` is in and `documnet` is not, which is the transposition
 * `nspell`'s own suggester was measured resolving on 2026-09-08.
 *
 * The count line is part of the format rather than decoration. Hunspell reads
 * it as a hint for sizing and tolerates a wrong one, so it is written correctly
 * here rather than left to be discovered as a fixture that disagrees with
 * itself.
 */
const SHIM_WORDS = '3\ndocument\npage\nspelling\n';

/** What the shim's Optimize answers per setting, out of 100,000 bytes — one size each. */
/** What a copy of the shim's 100,000-byte document weighs at each step of `OPTIMIZE_LADDER`, lightest first. */
const SHIM_OPTIMIZED = [90_000, 85_000, 80_000, 65_000, 50_000] as const;

/** How far past its bound a refused file is in the shim: a size a dialog shows apart from the bound's. */
const SHIM_PAST_THE_BOUND = 7 * 1024 * 1024;

/**
 * Builds a browser-side contract client backed by an in-memory stub.
 *
 * @param options see {@link BrowserShimOptions}
 */
export function createBrowserShim(options: BrowserShimOptions = {}): BrowserShim {
  const versions = new Map<string, number>();
  /** The documents a command has been applied to, whose text read is `textBlocksWritten` where a case gives one. */
  const written = new Set<string>();
  /** The person's library, as main would hold it for this page's life (`BrowserShimOptions.library`). */
  let libraryEntries: readonly LibraryEntry[] = options.library?.entries ?? [];
  const libraryPictures = new Map(options.library?.pictures ?? []);
  let libraryMinted = 900;
  /** How many marks main's clipboard would hold — `document.copyAnnotations`' count, nothing more. */
  let clipboardCount = 0;
  /** How many entries each document's log would have to step back through. */
  const undoable = new Map<string, number>();
  /** How many entries each log could step forward over — what undo stepped back, until a command. */
  const redoable = new Map<string, number>();
  const incidents: Incident[] = [];
  let minted = 0;

  // Copied, not aliased: `options` is the caller's, and a handler that shifted
  // entries off it would mutate a value the caller may still be reading.
  const queuedOpens: OpenAnswer[] = [...(options.opens ?? [])];
  const queuedOpenBatches: (readonly NamedOpenAnswer[])[] = [...(options.openBatches ?? [])];
  const queuedMarkdownNews = [...(options.markdownNews ?? [])];
  const queuedEditCopies = [...(options.editCopies ?? [])];
  const queuedWorkOnCopies = [...(options.workOnCopies ?? [])];
  const queuedCsvNews = [...(options.csvNews ?? [])];
  const queuedOfficeNews = [...(options.officeNews ?? [])];
  const queuedImageNews = [...(options.imageNews ?? [])];
  const queuedUrlOpens = [...(options.urlOpens ?? [])];
  const queuedCaptureNews = [...(options.captureNews ?? [])];
  const queuedMarkdownAppends = [...(options.markdownAppends ?? [])];
  const queuedImageInserts = [...(options.imageInserts ?? [])];
  const queuedExternalEditSends = [...(options.externalEditSends ?? [])];
  const queuedExternalEditWaits = [...(options.externalEditWaits ?? [])];
  const queuedExternalEditReimports = [...(options.externalEditReimports ?? [])];
  const queuedUnlocks: UnlockAnswer[] = [...(options.unlocks ?? [])];
  const queuedSignings: SignAnswer[] = [...(options.signings ?? [])];

  // Copied rather than aliased, for the same reason the queue above is: a test
  // holding the object it seeded would otherwise see it change underneath as
  // the renderer saves.
  let stored: Record<string, unknown> = { ...(options.settings ?? {}) };
  // NOT PART OF `stored`, and that separation is the shim mirroring the two
  // documents main keeps: a test asserting that a key never reached the
  // settings object has something to assert against.
  const secrets: Record<string, string> = { ...(options.secrets ?? {}) };
  let revealedLog = 0;
  // A WRITE ANSWERS A HANDLE FOR WHAT IT WROTE, and here nothing was written: each is a fresh name the shim alone
  // minted, so a reveal can be checked against the exact write that answered it.
  let writes = 0;
  const wrote = (): FileHandle => {
    writes += 1;
    return asFileHandle(`shim-written-${String(writes)}`);
  };
  const revealedFiles: FileHandle[] = [];
  /** Whether the seeded crash report was shared or dismissed — then it is offered no more. */
  let crashReportDone = false;
  /** The seeded update status, which an acknowledgement moves as main's record does. */
  let updateStatus: UpdateStatus = options.updateStatus ?? { kind: 'dormant' };
  const titleBarOverlays: { readonly color: string; readonly symbolColor: string; readonly height: number }[] = [];
  let windowCloses = 0;
  let closeListenings = 0;
  /** The version each document was last saved at; absent until its first save. */
  const savedAt = new Map<string, number>();

  /**
   * What a command reports the document's new size as.
   *
   * Real bytes when a test supplied them, so a renderer rebinding its transport
   * gets a length its own ranges agree with. Otherwise a **non-zero constant**,
   * because zero is what an absent document reports and a length nothing can act
   * on is indistinguishable from a length nobody sent.
   *
   * @param docId the document a command was applied to
   */
  const byteLengthOf = (docId: string): number =>
    options.documentBytes?.get(docId)?.byteLength ?? 1024;

  /** One upright page: enough to draw, not enough to assert about. */
  const FLAT = { pageCount: 1, rotations: [0] };

  // Copied for the reason the opens queue is copied: this one is consumed, and
  // a test holding the array it seeded would watch it empty underneath.
  const viewModels = [...(options.viewModels ?? [])];
  const placed = options.pageLinesPlaced;
  const pageLines = placed?.map((lines) => lines.map((line) => line.text)) ?? options.pageLines ?? [];
  /** A document's page lines: its own where the case gave some, the shared fixture's otherwise. */
  const linesOf = (docId: DocId): readonly (readonly string[])[] => options.documentPageLines?.get(docId) ?? pageLines;
  /** A line's box: the one the case placed it at, or the shim's evenly spaced row. */
  const boxOf = (docId: DocId, page: number, index: number): ShimPlacedLine['box'] =>
    (options.documentPageLines?.has(docId) === true ? undefined : placed?.[page]?.[index]?.box) ?? {
      x0: 10,
      y0: 20 + index * 15,
      x1: 110,
      y1: 32 + index * 15,
    };
  const pageImages = options.pageImages ?? [];
  const pageLinks = options.pageLinks ?? [];
  const destinations = options.destinations ?? [];
  /** The outline answered at `version`: the highest `destinationsFrom` entry at or below it, else `destinations`. */
  const destinationsAt = (version: number): readonly ShimDestination[] => {
    const from = Object.keys(options.destinationsFrom ?? {})
      .map(Number)
      .filter((listed) => listed <= version)
      .sort((a, b) => b - a)[0];
    return from === undefined ? destinations : (options.destinationsFrom?.[from] ?? destinations);
  };
  // Copied and consumed, exactly like `viewModels`.
  const layerLists = [...(options.layers ?? [])];
  // The list the read in progress takes its parts from (`document.layers`).
  let layersRead: readonly ShimLayer[] = [];
  const fieldLists = [...(options.formFields ?? [])];
  const buttonSteps = new Map<string, readonly ButtonStep[]>(Object.entries(options.buttonSteps ?? {}));
  /** A written list as the kernel reads it back: trigger by trigger in the contract's order, each numbered from 0. */
  const stepsOf = (actions: readonly ButtonAction[]): readonly ButtonStep[] =>
    FIELD_ACTION_TRIGGERS.flatMap((trigger) =>
      actions.filter((each) => each.trigger === trigger).map((each, step) => ({ trigger, step, action: each.action })),
    );
  /** The field list's summary of a button's steps, as the kernel lists it. */
  const summaryOf = (steps: readonly ButtonStep[]): { runs: FieldActionTrigger[]; kept: FieldActionTrigger[] } => ({
    runs: FIELD_ACTION_TRIGGERS.filter((trigger) => steps.some((each) => each.trigger === trigger && stepRunsAs(each.action) !== null)),
    kept: FIELD_ACTION_TRIGGERS.filter((trigger) => steps.some((each) => each.trigger === trigger && stepRunsAs(each.action) === null)),
  });
  // `let`, because *Clear list* empties it as main's store empties itself.
  let recentEntries = options.recent ?? [];

  // `Promise.resolve`, not `async`. The contract's handler type is asynchronous
  // because the real ones are; nothing here awaits anything, and `async` on a
  // body with no `await` is a lint error rather than a style preference. A
  // synchronous throw inside one of these still reaches `wrapHandler`'s catch,
  // which awaits the call inside its `try`.
  const handlers: ContractHandlers = {
    'app.info': () =>
      Promise.resolve(
        ok({
          version: options.version ?? '0.0.0-shim',
          // `development`, and never `store`. A shim reporting the Store channel
          // would let a test assert update behaviour that only the packaged
          // artifact can have (E4), which is `available: true` for a binary that
          // cannot be spawned, in a new place.
          installChannel: options.installChannel ?? 'development',
          // A FIXED NAME, so what the shim stamps does not depend on who ran it.
          userName: 'Shim User',
          cloudProviders: [...(options.cloudProviders ?? ['onedrive', 'google-drive'])],
          mediaFoundation: options.mediaFoundation ?? true,
          // A FIXED REGION, for the name's reason: a British computer, whose date order differs from the language's.
          regionalLocale: options.regionalLocale ?? 'en-GB',
          // A FIXED 8 GB, so Automatic's limit does not depend on the machine a case runs on.
          physicalMemory: options.physicalMemory ?? 8 * 1024 ** 3,
        }),
      ),

    /**
     * Which OCR models the shim's machine has — **`eng`, and configurable**.
     *
     * One rather than none, because the empty answer is the state a machine with
     * nothing provisioned is in and a shim in it would make every OCR case
     * exercise the unavailable dialog. One rather than fourteen, because a shim
     * claiming every model would let a test pick a language this build's CI never
     * provisions and assert on a recognition nothing can perform.
     *
     * `ocrLanguages` in the options is what a case testing the unavailable state
     * passes `[]` to — the same shape `installChannel` above uses, and for the
     * same reason: a state the shipped build can be in needs a way to be asked
     * about.
     */
    'app.ocrLanguages': () =>
      Promise.resolve(ok({ languages: [...(options.ocrLanguages ?? ['eng'])] })),

    // THE FONT PICKER'S LIST: the case's, or a few a Windows machine holds; `null` is a build with no host to ask.
    'app.fontFamilies': () =>
      Promise.resolve(
        options.fontFamilies === null
          ? ok({ listed: false, families: [], more: 0 })
          : ok({
              listed: true,
              families: (options.fontFamilies ?? SHIM_FONT_FAMILIES).map((family) => ({ ...family, bold: true, italic: true })),
              more: 0,
            }),
      ),
    // A BROWSER HOLDS NO BUNDLED FONT FILE (ADR-0250): refused as a broken install is, so the picker draws a bundled family
    // in the interface font, which is what it does wherever a face cannot be had — unless a case gives a face, answered
    // once the case lets it go (`bundledFace`'s reason).
    'app.bundledFace': () => {
      const face = options.bundledFace;
      if (face === undefined) return Promise.reject(new Error('the browser shim holds no bundled font file'));
      return face.released.then(() => ok({ bytes: face.bytes }));
    },
    // NO ENGINE TO START in a browser: the shim's reads answer from its own fixtures, so preparing is a decided `false`.
    'app.prepareEditing': () => Promise.resolve(ok({ started: false })),
    // A BROWSER HOLDS NO NATIVE COMPONENT (ADR-0122), so each is present by name only, and verified when asked — the
    // dialog's states, with nothing standing for a version the shim does not have.
    'app.components': ({ verify }) =>
      Promise.resolve(
        ok({
          components: NATIVE_COMPONENT_IDS.map((id) => {
            const changed = verify && (options.changedComponents ?? []).includes(id);
            return {
              id,
              name: id,
              version: 'shim',
              state: changed ? ('changed' as const) : verify ? ('verified' as const) : ('present' as const),
              missing: changed ? 1 : 0,
              altered: changed ? 2 : 0,
              extra: 0,
            };
          }),
        }),
      ),

    'document.open': () => {
      const answer = queuedOpens.shift() ?? { kind: 'cancelled' as const };

      // AN `opened` ANSWER SEEDS THE DOCUMENT, so the id it returns is one
      // `document.execute` will accept. A shim that reported a document open
      // and then refused every command against it would hand a test the one
      // state the real boundary cannot produce, and the test written against it
      // would assert on a shape nothing ships.
      if (answer.kind === 'opened') versions.set(answer.docId, answer.version);
      return Promise.resolve(ok(answer));
    },

    // SEVERAL FILES, each seeded as `document.open`'s answer is, so every opened id is one the shim accepts commands for.
    'document.openSeveral': () => {
      const batch = queuedOpenBatches.shift() ?? singleBatch(queuedOpens.shift());
      for (const { outcome } of batch) if (outcome.kind === 'opened') versions.set(outcome.docId, outcome.version);
      return Promise.resolve(ok({ opened: [...batch] }));
    },

    // `document.open`'s seeding, for its reason: a composed document reported open
    // must be one the rest of the shim accepts commands against.
    'document.newFromMarkdown': () => {
      const answer = queuedMarkdownNews.shift() ?? { kind: 'cancelled' as const };
      if (answer.kind === 'opened') versions.set(answer.docId, answer.version);
      return Promise.resolve(ok(answer));
    },

    'document.newFromCsv': () => {
      const answer = queuedCsvNews.shift() ?? { kind: 'cancelled' as const };
      if (answer.kind === 'opened') versions.set(answer.docId, answer.version);
      return Promise.resolve(ok(answer));
    },

    'document.newFromOffice': () => {
      const answer = queuedOfficeNews.shift() ?? { kind: 'cancelled' as const };
      // A WORKBOOK WITH ROWS MISSING OPENED TOO, and its pages are read at this version like any other.
      if (answer.kind === 'opened' || answer.kind === 'opened-incomplete') versions.set(answer.docId, answer.version);
      return Promise.resolve(ok(answer));
    },

    'document.newFromImages': () => {
      const answer = queuedImageNews.shift() ?? { kind: 'cancelled' as const };
      if (answer.kind === 'opened') versions.set(answer.docId, answer.version);
      return Promise.resolve(ok(answer));
    },

    'document.openFromUrl': () => {
      const answer = queuedUrlOpens.shift() ?? { kind: 'cancelled' as const };
      if (answer.kind === 'opened') versions.set(answer.docId, answer.version);
      return Promise.resolve(ok(answer));
    },

    'document.newFromCapture': () => {
      const answer = queuedCaptureNews.shift() ?? { kind: 'cancelled' as const };
      if (answer.kind === 'opened') versions.set(answer.docId, answer.version);
      return Promise.resolve(ok(answer));
    },

    'document.appendMarkdown': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));
      const answer = queuedMarkdownAppends.shift() ?? { kind: 'cancelled' as const };
      if (answer.kind === 'appended') {
        versions.set(docId, answer.version);
        versions.set(answer.opened.docId, answer.opened.version);
      }
      return Promise.resolve(ok(answer));
    },

    'document.editPageExternally': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));
      return Promise.resolve(ok(queuedExternalEditSends.shift() ?? { kind: 'cancelled' as const }));
    },

    'document.awaitExternalEdit': ({ docId }) => {
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));
      return Promise.resolve(ok(queuedExternalEditWaits.shift() ?? { kind: 'ended' as const }));
    },

    'document.reimportExternalEdit': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));
      const answer = queuedExternalEditReimports.shift() ?? { kind: 'no-edit' as const };
      if (answer.kind === 'reimported') {
        versions.set(docId, answer.version);
        versions.set(answer.opened.docId, answer.opened.version);
      }
      return Promise.resolve(ok(answer));
    },

    /**
     * One password attempt, answered from a queue the test seeds.
     *
     * **Queued rather than keyed on the password**, and that is the difference
     * between a shim and a second implementation: a shim that compared the
     * password against a stored one would be this package deciding what a right
     * password is, which is MuPDF's answer and nobody else's (B3a). What a
     * surface test needs is the *sequence* — a wrong attempt, then a right
     * one — and a queue is exactly that and nothing more.
     *
     * The default is `not-locked`, because that is what every document in every
     * other test is: a shim whose default was `wrong-password` would make an
     * unrelated test that happened to unlock fail for a reason it never set up.
     */
    /**
     * Signing, answered from a queue the test seeds.
     *
     * `document.unlock`'s shape and its reason: a shim that decided whether a
     * passphrase was right would be this package holding an opinion about
     * PKCS#12, which is `@signpdf/signer-p12`'s answer and nobody else's. What
     * a surface test needs is the sequence.
     *
     * The default is `cancelled` — the outcome that changes no state and is a
     * person dismissing a picker, exactly as `document.open`'s is.
     */
    /**
     * The document's signatures.
     *
     * **An empty list and `unreadable: false`** unless a test says otherwise,
     * which is what an ordinary document answers. A fixture here would put a
     * signature panel in front of every case that renders one.
     */
    'document.signatures': ({ docId }) => {
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' as const }));
      return Promise.resolve(
        ok(options.signatures ?? { signatures: [], unreadable: false, fileChanged: false }),
      );
    },

    /**
     * Saves a signature's signed version (ADR-0291 Decision 7): `cancelled`, the picker dismissed, which is the answer
     * that writes nothing. The shim holds no file to cut back.
     */
    'document.saveSignedVersion': ({ docId }) => {
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' as const }));
      return Promise.resolve(ok({ kind: 'cancelled' as const }));
    },

    /** Whether a signed version would be found: never, since the shim holds no file to cut back. */
    'document.signedVersionVerifies': ({ docId }) => {
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' as const }));
      return Promise.resolve(ok({ verifies: false }));
    },

    /** The document's certification (ADR-0291's amendment): none, unless a case certifies the shim's documents. */
    'document.certification': ({ docId }) => {
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' as const }));
      return Promise.resolve(ok(options.certification ?? { certification: null, signed: false }));
    },

    'document.fonts': ({ docId }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' as const }));
      return Promise.resolve(
        ok({ version: asDocVersion(current), fonts: options.documentFonts ?? [], truncated: false }),
      );
    },

    // THE DOCUMENT'S OWN INFORMATION (ADR-0283): one fixed reading, so the properties window opens filled in a browser.
    'document.information': ({ docId }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' as const }));
      return Promise.resolve(
        ok({
          version: asDocVersion(current),
          information: {
            fields: {
              title: 'Quarterly report',
              author: 'Lin Wei',
              subject: 'Numbers for the board',
              keywords: 'q3, money',
              created: '2026-10-01T09:30:00+01:00',
              modified: '2026-10-28T16:05:00Z',
            },
            has: { info: true, xmp: true },
            creator: 'A word processor',
            producer: 'A PDF library',
            format: 'PDF-1.7',
            encryption: 'None',
            permissions: { print: true, copy: true, edit: true, annotate: true },
            pageCount: 12,
            firstPage: { width: 595.28, height: 841.89 },
            permanentId: null,
          },
        }),
      );
    },

    // THE STAMPS A CASE SETS UP (ADR-0246), none where it sets none.
    'document.pageMarks': ({ docId }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' as const }));
      return Promise.resolve(ok({ version: asDocVersion(current), marks: options.pageMarks ?? NO_PAGE_MARKS }));
    },

    'document.sign': ({ docId }) => {
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' as const }));
      return Promise.resolve(ok(queuedSignings.shift() ?? { kind: 'cancelled' as const }));
    },

    'document.unlock': ({ docId }) => {
      // REFUSED FOR A DOCUMENT NOTHING OPENED, like every other per-document
      // channel here. Answering `unlocked` for an id the shim has never seen
      // would be the one state the real boundary cannot produce.
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' as const }));
      return Promise.resolve(ok(queuedUnlocks.shift() ?? { kind: 'not-locked' as const }));
    },

    /**
     * Closes a document, and it FORGETS THE VERSION rather than only answering.
     *
     * The version map is what makes `document.execute` accept an id, so a shim
     * that answered `closed: true` and kept the entry would let a surface go on
     * commanding a document it had closed — the one state the real boundary
     * cannot produce, and the state a tab strip's teardown is most likely to
     * get wrong. `closed` is the map's own answer for the same reason: a
     * literal `true` here would report a close for a document nobody opened.
     */
    'document.close': ({ docId }) => Promise.resolve(ok({ closed: versions.delete(docId) })),

    /**
     * Unsaved: saved at a version other than the current one, or never saved with a command
     * still on its log. An APPROXIMATION of main's `savedVersion !== version` — the shim does
     * not track the version a document opened at — and the difference is in the direction
     * main's rule already errs: an undo back to the opening content answers clean here and
     * unsaved there. Fixtures that need *unsaved* apply a command, which both answer the same.
     */
    'document.unsaved': ({ docId }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      const saved = savedAt.get(docId);
      const unsaved = saved === undefined ? (undoable.get(docId) ?? 0) > 0 : saved !== current;
      return Promise.resolve(ok({ unsaved }));
    },

    /**
     * The recent list, from the fixture.
     *
     * **Handles rather than paths, exactly as the real one answers.** A shim
     * that carried paths would let a surface pass here while doing something
     * invariant L2 forbids in the product — and the whole point of a recent
     * entry's handle is that a renderer can name a file it cannot read.
     */
    'document.recent': () =>
      Promise.resolve(
        ok({
          entries: recentEntries,
          lastExitClean: options.lastExitClean ?? true,
          lastSession: options.lastSession ?? [],
        }),
      ),

    /**
     * Opens a recent document, and REFUSES a handle the fixture did not name.
     *
     * The refusal is the half worth having: a shim that opened anything would
     * let a surface pass while sending a stale handle, which is the one thing
     * this channel's `unknown-handle` outcome exists for.
     */
    /**
     * NO PICTURE, for any entry: the shim draws no page, so every card shows its placeholder — the state a
     * first run after this build is in, and the one the start screen must render well.
     */
    'document.recentPreview': () => Promise.resolve(ok({ kind: 'none' as const })),

    /** Empties the fixture's list, as main's store empties itself, and says how many went. */
    'document.clearRecent': () => {
      const cleared = recentEntries.length;
      recentEntries = [];
      return Promise.resolve(ok({ cleared }));
    },

    'document.openRecent': ({ handle }) => {
      if (!recentEntries.some((entry) => entry.handle === handle)) {
        return Promise.resolve(err({ code: 'unknown-handle' }));
      }
      const answer = queuedOpens.shift() ?? { kind: 'cancelled' as const };
      if (answer.kind === 'opened') versions.set(answer.docId, answer.version);
      return Promise.resolve(ok(answer));
    },

    'document.execute': ({ docId, command, breakSignatures }) => {
      // ASKED BEFORE ANYTHING CHANGES, as main asks (ADR-0149): no version moves for the question.
      if (options.signed?.has(docId) === true && breakSignatures !== true) {
        return Promise.resolve(err({ code: 'breaks-signatures' }));
      }
      if (options.faulty?.has(docId) === true) {
        // Thrown, not returned. `wrapHandlers` records it and hands the client
        // `internal` plus an incident id — the same split the real boundary
        // makes, so a test sees the real shape rather than a shim's idea of it.
        throw new Error('shim: injected engine fault');
      }
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      const refusal = options.refusals?.get(docId);
      if (refusal !== undefined) return Promise.resolve(err(refusal));

      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));

      const next = current + 1;
      versions.set(docId, next);
      written.add(docId);
      // A BUTTON'S ACTIONS WRITTEN (ADR-0259) are what the next `document.buttonActions` reads, as the document's would be.
      if (command.kind === 'editFormFields') {
        for (const edit of command.edits) {
          if ('buttonActions' in edit.set && edit.set.buttonActions !== undefined) buttonSteps.set(edit.field.name, stepsOf(edit.set.buttonActions));
        }
      }
      undoable.set(docId, (undoable.get(docId) ?? 0) + 1);
      // A COMMAND TRUNCATES THE REDO TAIL, as the real log's cursor does.
      redoable.set(docId, 0);
      // THE BYTE LENGTH CHANGES, and it changes by a different amount than the
      // renderer would guess. A command rewrites the document, and a shim that
      // answered with the length it already had would let a transport bound to
      // the OLD size pass every test here — the fixture the defect handles
      // correctly. `documentBytes` is what a range is served from, so a test
      // that supplies real bytes gets a length consistent with them; one that
      // does not gets a number that moves.
      // A SET A TEST CONTROLS, not a condition the shim models. The shim keeps
      // no checkpoints and has no ceiling, so simulating a trim would be
      // inventing §4's budget here — and a shim that answered a plausible
      // number would let a renderer test pass against arithmetic nothing ships.
      // Zero is the honest default and `trims` is how a case asks for the other
      // branch.
      return Promise.resolve(
        ok({
          version: asDocVersion(next),
          byteLength: byteLengthOf(docId),
          historyDropped: options.trims?.get(docId) ?? 0,
          // NONE BY DEFAULT and a set a test controls, `trims`' reasons: the shim draws nothing (ADR-0174).
          boxed: [...(options.boxes?.get(docId) ?? [])],
          more: 0,
          // NONE BY DEFAULT and a set a test controls (ADR-0178): the shim seals no copies, so a protect names none.
          unsealedCopies: [...(options.unsealed?.get(docId) ?? [])],
          unsealedUndoCopies: 0,
          // NONE: the shim's pages all display something (ADR-0254).
          skippedPages: [],
          // EVERY PAGE BY DEFAULT, what a kind no drawing check covers declares (ADR-0262); a case about redrawing one
          // page names its own.
          changedPages: options.changedPages ?? 'all',
        }),
      );
    },

    'document.undo': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));

      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));

      // A DEPTH, not a boolean, because the real log is a cursor. A shim that
      // answered `nothing-to-undo` after one undo would let a test assert a
      // single level and pass, which is the one behaviour §4 is explicit is
      // wrong — undo steps back and never pops.
      const depth = undoable.get(docId) ?? 0;
      if (depth === 0) return Promise.resolve(ok({ kind: 'nothing-to-undo' as const }));

      undoable.set(docId, depth - 1);
      redoable.set(docId, (redoable.get(docId) ?? 0) + 1);
      // THE VERSION GOES UP, and that is not a mistake for an operation that
      // moves a document backwards. §4: the counter is bumped by every applied
      // mutation *"including undo and redo"* — it identifies a state, not a
      // position in the history, and a shim that decremented would teach a test
      // the opposite.
      const next = current + 1;
      versions.set(docId, next);
      return Promise.resolve(
        ok({ kind: 'undone' as const, version: asDocVersion(next), byteLength: byteLengthOf(docId), changedPages: options.changedPages ?? 'all' }),
      );
    },

    /** Undo's mirror: a depth, stepped over what undo stepped back, and the version still goes up. */
    'document.redo': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));

      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));

      const depth = redoable.get(docId) ?? 0;
      if (depth === 0) return Promise.resolve(ok({ kind: 'nothing-to-redo' as const }));

      redoable.set(docId, depth - 1);
      undoable.set(docId, (undoable.get(docId) ?? 0) + 1);
      const next = current + 1;
      versions.set(docId, next);
      return Promise.resolve(
        // NO UNSEALED COPIES: the shim seals none, as its `document.execute` says.
        ok({
          kind: 'redone' as const,
          version: asDocVersion(next),
          byteLength: byteLengthOf(docId),
          unsealedCopies: [],
          unsealedUndoCopies: 0,
          changedPages: options.changedPages ?? 'all',
        }),
      );
    },
    /**
     * Save, and the shim's job here is to make the two non-success outcomes
     * REACHABLE.
     *
     * A shim that only ever answered `saved` would let a UI test assert a save
     * control and pass while the renderer had no path for a refusal or a failed
     * write — and those are the two invariant 18 says the user must be told
     * about rather than shown a dialog that discards their work. So both are
     * driven by the caller, the same way `busy` already drives one.
     *
     * **The version does NOT move.** §4 bumps for every applied mutation; a
     * save applies none — it records that the file now holds the version the
     * document is already at. A shim that incremented would teach a test that
     * saving dirties the document it just cleaned.
     */
    'document.save': ({ docId, breakSignatures }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));

      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));

      // A SAVE THAT WOULD BREAK SIGNATURES, as main answers it: held back until the page says the person agreed.
      const breaking = options.saveBreaksSignatures?.get(docId);
      if (breaking !== undefined && !breakSignatures) {
        return Promise.resolve(ok({ kind: 'breaks-signatures' as const, signatures: breaking }));
      }

      const refusal = options.saveRefusals?.get(docId);
      if (refusal !== undefined) {
        return Promise.resolve(
          refusal === 'write-failed'
            ? ok({ kind: 'write-failed' as const, cause: 'unknown' as const })
            : typeof refusal === 'object'
              ? ok({ kind: 'write-failed' as const, cause: refusal.writeFailed })
              : ok({ kind: 'refused' as const, reason: refusal }),
        );
      }

      savedAt.set(docId, current);
      return Promise.resolve(
        // THE SHIM RUNS NO REMOVAL, so no save of it deletes anything (ADR-0139), and no copy is owed a deletion.
        ok({ kind: 'saved' as const, version: asDocVersion(current), cleared: null, held: [] }),
      );
    },
    'document.deleteHeldCopies': ({ docId }) =>
      Promise.resolve(versions.has(docId) ? ok({ held: [] }) : err({ code: 'document-not-open' as const })),

    /**
     * Writing a copy, which in the shim is **the picker's outcome and nothing
     * else**.
     *
     * There is no filesystem here and no dialog, so the only part of this
     * channel a browser-side case can be about is what the renderer does with
     * each answer. `copyDestination` is what a case sets to choose one:
     * `undefined` — the default — is the user dismissing the dialog, which is
     * also the state a renderer most often gets wrong by treating it as a
     * failure.
     *
     * **Cancelled is the DEFAULT deliberately**, for the recent-files fixture's
     * reason: a shim that copied by default would let a case asserting *the
     * status bar says copied* pass without ever choosing that outcome.
     */
    /** The image insert, `document.appendMarkdown`'s discipline below, the route being the same (O3). */
    'document.insertImage': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));
      const answer = queuedImageInserts.shift() ?? { kind: 'cancelled' as const };
      if (answer.kind === 'inserted') {
        versions.set(docId, answer.version);
        versions.set(answer.opened.docId, answer.opened.version);
      }
      return Promise.resolve(ok(answer));
    },
    /**
     * The image placement, with `document.insertImage`'s outcome discipline.
     *
     * The pages and the rectangle are ignored here, for the reason the extract
     * below states about its pages: what a browser-shim case can assert is
     * which channel the control reached and with what arguments, and whether a
     * `/Stamp` appears on those pages is the kernel's case.
     */
    'document.placeImage': ({ docId, picture }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));

      // A KEPT PICTURE is placed from the library, as main would: absent when it is not kept.
      if (picture !== undefined) {
        const kept = libraryPictures.get(picture);
        if (kept === undefined) return Promise.resolve(ok({ kind: 'absent' as const }));
        const version = asDocVersion(current + 1);
        versions.set(docId, version);
        return Promise.resolve(ok({ kind: 'placed' as const, version, byteLength: kept.bytes.byteLength, historyDropped: 0 }));
      }

      const chosen = options.placedImage;
      if (chosen === undefined) return Promise.resolve(ok({ kind: 'cancelled' as const }));
      if (chosen === 'unreadable') return Promise.resolve(ok({ kind: 'unreadable' as const }));
      if (chosen === 'too-large') {
        return Promise.resolve(ok({ kind: 'too-large' as const, limitBytes: MAX_IMAGE_BYTES, fileBytes: SHIM_PAST_THE_BOUND + MAX_IMAGE_BYTES }));
      }
      const version = asDocVersion(current + 1);
      versions.set(docId, version);
      return Promise.resolve(
        ok({
          kind: 'placed' as const,
          version,
          byteLength: chosen.byteLength,
          historyDropped: 0,
        }),
      );
    },
    /**
     * A placed signature (ADR-0133); whether a `/Stamp` lands on the page is the kernel's case
     * (`placedSignature.test.ts`), and what the control sends is `signatureCommands.test.ts`'. A kept look is resolved
     * and a typed or drawn one kept as main does, so a reuse after a keep reaches the same entry. **A picture is never
     * kept here**, where main keeps it or answers `not-keepable`: the shim holds no picked bytes to keep.
     */
    'document.placeSignature': ({ docId, mark, keep }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      if (mark.kind === 'saved' && !libraryEntries.some((entry) => entry.id === mark.id)) {
        return Promise.resolve(ok({ kind: 'absent' as const }));
      }
      if (mark.kind === 'image') {
        const chosen = options.placedImage;
        if (chosen === undefined) return Promise.resolve(ok({ kind: 'cancelled' as const }));
        if (chosen === 'unreadable') return Promise.resolve(ok({ kind: 'unreadable' as const }));
        if (chosen === 'too-large') return Promise.resolve(ok({ kind: 'too-large' as const, limitBytes: MAX_IMAGE_BYTES, fileBytes: SHIM_PAST_THE_BOUND + MAX_IMAGE_BYTES }));
      }
      const version = asDocVersion(current + 1);
      versions.set(docId, version);
      let kept: 'kept' | 'not-asked' | 'library-full' = 'not-asked';
      if (keep && (mark.kind === 'outlined' || mark.kind === 'drawn')) {
        if (libraryEntries.filter((entry) => entry.kind === 'signature').length >= MAX_LIBRARY_ENTRIES) {
          kept = 'library-full';
        } else {
          libraryMinted += 1;
          libraryEntries = [
            ...libraryEntries,
            // KEPT AS MAIN KEEPS IT: a typed name's name and face, its outline being derived (ADR-0150).
            { id: `00000000-0000-4000-8000-${String(libraryMinted).padStart(12, '0')}`, kind: 'signature', look: keptLookOf(mark) },
          ];
          kept = 'kept';
        }
      }
      return Promise.resolve(ok({ kind: 'placed' as const, version, byteLength: 1, historyDropped: 0, kept }));
    },
    'library.list': ({ kind }) =>
      Promise.resolve(ok({ entries: libraryEntries.filter((entry) => entry.kind === kind) })),
    'library.picture': ({ id }) => {
      const kept = libraryPictures.get(id);
      return Promise.resolve(
        ok(kept === undefined ? { kind: 'absent' as const } : { kind: 'found' as const, mediaType: kept.mediaType, bytes: kept.bytes }),
      );
    },
    'library.addPicture': ({ kind }) => {
      const picked = options.library?.pick ?? null;
      if (picked === null) return Promise.resolve(ok({ kind: 'cancelled' as const }));
      if (libraryEntries.filter((entry) => entry.kind === kind).length >= MAX_LIBRARY_ENTRIES) {
        return Promise.resolve(ok({ kind: 'full' as const, limit: MAX_LIBRARY_ENTRIES }));
      }
      libraryMinted += 1;
      const id = `00000000-0000-4000-8000-${String(libraryMinted).padStart(12, '0')}`;
      const look = { kind: 'picture' as const, name: picked.name };
      const entry: LibraryEntry = kind === 'stamp' ? { id, kind, look } : { id, kind, look };
      libraryEntries = [...libraryEntries, entry];
      libraryPictures.set(id, { mediaType: 'image/png', bytes: picked.bytes });
      return Promise.resolve(ok({ kind: 'added' as const, entry }));
    },
    // THE LIBRARY'S PICKED PICTURE serves the signature's preview too: the same option names what the picker returns.
    'signature.pickPicture': () => {
      const picked = options.library?.pick ?? null;
      if (picked === null) return Promise.resolve(ok({ kind: 'cancelled' as const }));
      libraryMinted += 1;
      return Promise.resolve(
        ok({
          kind: 'picked' as const,
          handle: asFileHandle(`held-picture-${String(libraryMinted)}`),
          name: picked.name,
          mediaType: 'image/png' as const,
          bytes: picked.bytes,
        }),
      );
    },
    // THE SAME PICKED FILE, answered as main answers it for a watermark: a handle and a name, and no picture (ADR-0300).
    'watermark.pickPicture': () => {
      const picked = options.library?.pick ?? null;
      if (picked === null) return Promise.resolve(ok({ kind: 'cancelled' as const }));
      libraryMinted += 1;
      return Promise.resolve(
        ok({ kind: 'picked' as const, handle: asFileHandle(`watermark-picture-${String(libraryMinted)}`), name: picked.name }),
      );
    },
    'library.keepSignature': ({ mark }) => {
      libraryMinted += 1;
      const entry: LibraryEntry = {
        id: `00000000-0000-4000-8000-${String(libraryMinted).padStart(12, '0')}`,
        kind: 'signature',
        look: mark,
      };
      libraryEntries = [...libraryEntries, entry];
      return Promise.resolve(ok({ kind: 'added' as const, entry }));
    },
    'library.remove': ({ id }) => {
      const before = libraryEntries.length;
      libraryEntries = libraryEntries.filter((entry) => entry.id !== id);
      libraryPictures.delete(id);
      return Promise.resolve(ok({ removed: libraryEntries.length < before }));
    },
    'document.placeBarcode': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      if (options.placedBarcode === 'refused') return Promise.resolve(ok({ kind: 'refused' as const }));
      const version = asDocVersion(current + 1);
      versions.set(docId, version);
      return Promise.resolve(ok({ kind: 'placed' as const, version, byteLength: 2048, historyDropped: 0 }));
    },
    // SEEDED FROM THE OPTION, or an empty report — a shim cannot read objects, and inventing
    // verdicts here would be this file claiming a document's conformance.
    'document.accessibilityCheck': ({ docId }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      return Promise.resolve(
        ok({
          version: asDocVersion(current),
          rules: options.accessibilityRules ?? [],
          humanChecks: [...ACCESSIBILITY_HUMAN_CHECKS],
        }),
      );
    },
    'document.pageBarcodes': ({ docId }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      return Promise.resolve(
        ok({
          version: asDocVersion(current),
          barcodes: (options.pageBarcodes ?? []).map((barcode) => ({
            ...barcode,
            box: barcode.box ?? { x0: 72, y0: 72, x1: 144, y1: 144 },
          })),
          truncated: false,
        }),
      );
    },
    // ITS OWN SWITCH, for the reason `importedFormData` carries: this reads a
    // data file where the placement above reads a picture, and the format is
    // ignored here because what a browser-shim case can assert is which channel
    // the control reached and with which format — whether those bytes parse is
    // `formData.test.ts`' case.
    'document.importFormData': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));

      const chosen = options.importedFormData;
      if (chosen === undefined) return Promise.resolve(ok({ kind: 'cancelled' as const }));
      if (chosen === 'unreadable') return Promise.resolve(ok({ kind: 'unreadable' as const }));
      if (chosen === 'too-large') {
        return Promise.resolve(ok({ kind: 'too-large' as const, limitBytes: MAX_FORM_DATA_BYTES, fileBytes: SHIM_PAST_THE_BOUND + MAX_FORM_DATA_BYTES }));
      }
      if ('matchedNothing' in chosen) {
        return Promise.resolve(ok({ kind: 'matched-nothing' as const, named: chosen.matchedNothing }));
      }
      const version = asDocVersion(current + 1);
      versions.set(docId, version);
      return Promise.resolve(
        ok({
          kind: 'imported' as const,
          version,
          byteLength: chosen.byteLength,
          historyDropped: 0,
          filled: chosen.filled ?? 1,
          skipped: chosen.skipped ?? [],
          more: chosen.more ?? 0,
        }),
      );
    },
    // THE SAME `copyDestination` OPTION as the copy below, deliberately: both
    // channels run the same destination path in production, so a shim that gave
    // them separate switches would let a case configure one and exercise the
    // other. The pages are ignored here — what a browser-shim case can assert
    // about an extract is which channel the control reached, and with what
    // arguments; whether those pages become a document is the kernel's case.
    'document.extract': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));

      const chosen = options.copyDestination;
      if (chosen === undefined) return Promise.resolve(ok({ kind: 'cancelled' as const }));
      if (chosen === 'write-failed') return Promise.resolve(ok({ kind: 'write-failed' as const }));
      if (typeof chosen === 'object') {
        return Promise.resolve(ok({ kind: 'refused' as const, openElsewhere: chosen.openElsewhere }));
      }
      return Promise.resolve(ok({ kind: 'copied' as const, bytes: chosen, written: wrote() }));
    },
    // DOCUSIGN, answered as the case needs to see a control REACH it. What a
    // browser-shim case can assert about sending is which channel the command called
    // and with what subject and signers; whether DocuSign accepts them is
    // `docusign.test.ts`' and `docusignSession.test.ts`' case, and whether it accepts
    // them for the owner's key is the row's live trigger.
    'docusign.send': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));
      return Promise.resolve(ok({ kind: 'sent' as const, envelopeId: 'shim-envelope' }));
    },
    'docusign.retrieve': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));
      return Promise.resolve(ok({ kind: 'nothing-sent' as const }));
    },
    // THE SAME OPTION A THIRD TIME, and the region is ignored for the reason the
    // pages are: what a browser-shim case can assert about a snapshot is which
    // channel the tool reached and with what rectangle, and whether those
    // numbers become an image is `pageSnapshot.test.ts`' case. A shim that
    // rasterised would be a second renderer.
    'document.snapshotRegion': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));

      const chosen = options.copyDestination;
      if (chosen === undefined) return Promise.resolve(ok({ kind: 'cancelled' as const }));
      if (chosen === 'write-failed') return Promise.resolve(ok({ kind: 'write-failed' as const }));
      if (typeof chosen === 'object') {
        return Promise.resolve(ok({ kind: 'refused' as const, openElsewhere: chosen.openElsewhere }));
      }
      return Promise.resolve(ok({ kind: 'copied' as const, bytes: chosen, written: wrote() }));
    },
    // THE SAME OPTION A FOURTH TIME, and the format is ignored for the region's
    // reason: what a browser-shim case can assert about an export is which
    // channel the control reached and in which format, and whether those bytes
    // are valid FDF is `formData.test.ts`' case. A shim that encoded would be a
    // second serialiser.
    //
    // `unrepresentable` IS NOT REACHABLE HERE and that is deliberate: it is a
    // fact about a document's values, which this shim holds none of, so
    // offering a switch for it would let a case assert a message against a
    // condition nothing produced.
    // THE COPY ROUTE'S OPTION, for `document.exportFormData`'s reason below: the same write.
    'document.exportAnnotations': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));
      const chosen = options.copyDestination;
      if (chosen === undefined) return Promise.resolve(ok({ kind: 'cancelled' as const }));
      if (chosen === 'write-failed') return Promise.resolve(ok({ kind: 'write-failed' as const }));
      if (typeof chosen === 'object') {
        return Promise.resolve(ok({ kind: 'refused' as const, openElsewhere: chosen.openElsewhere }));
      }
      return Promise.resolve(ok({ kind: 'copied' as const, bytes: chosen, written: wrote() }));
    },
    'document.importAnnotations': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      const chosen = options.importedAnnotations;
      if (chosen === undefined) return Promise.resolve(ok({ kind: 'cancelled' as const }));
      if (chosen === 'unreadable') return Promise.resolve(ok({ kind: 'unreadable' as const }));
      const version = asDocVersion(current + 1);
      versions.set(docId, version);
      return Promise.resolve(
        ok({ kind: 'imported' as const, version, byteLength: chosen.byteLength, historyDropped: 0,
          report: { imported: 1, total: 1, pages: 1, skipped: [], more: 0 } }),
      );
    },
    /**
     * The annotation clipboard, as main holds it: a count across calls and nothing a case can read
     * back as marks, because the renderer never receives any. A copy at a version the shim has
     * moved past answers `stale`, which is the one refusal a renderer case can provoke.
     */
    'document.copyAnnotations': ({ docId, indices, version }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      if (version !== current) return Promise.resolve(ok({ kind: 'stale' as const }));
      clipboardCount = indices.length;
      return Promise.resolve(ok({ kind: 'copied' as const, copied: indices.length, skipped: 0 }));
    },
    /** One seeded mark's whole comment, at the version the walk was read at, `copyAnnotations`' stale rule. */
    'document.annotationWords': ({ docId, page, index, version }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      const mark = options.annotations?.find((seeded) => seeded.page === page && seeded.index === index);
      if (version !== current || mark === undefined) return Promise.resolve(ok({ kind: 'stale' as const }));
      const words = mark.contents ?? '';
      return Promise.resolve(
        ok({
          kind: 'words' as const,
          text: words.slice(0, MAX_ANNOTATION_TEXT),
          whole: words.length <= MAX_ANNOTATION_TEXT,
        }),
      );
    },
    'document.pasteAnnotations': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      if (clipboardCount === 0) return Promise.resolve(ok({ kind: 'empty' as const }));
      const version = asDocVersion(current + 1);
      versions.set(docId, version);
      return Promise.resolve(ok({ kind: 'pasted' as const, version, byteLength: 1, historyDropped: 0 }));
    },
    'document.exportFormData': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));

      const chosen = options.copyDestination;
      if (chosen === undefined) return Promise.resolve(ok({ kind: 'cancelled' as const }));
      if (chosen === 'write-failed') return Promise.resolve(ok({ kind: 'write-failed' as const }));
      if (typeof chosen === 'object') {
        return Promise.resolve(ok({ kind: 'refused' as const, openElsewhere: chosen.openElsewhere }));
      }
      return Promise.resolve(ok({ kind: 'copied' as const, bytes: chosen, written: wrote() }));
    },
    // THE SAME `copyDestination` OPTION AGAIN, for the extract's reason. The
    // success answers `files` from the group count, which is the one thing a
    // shim CAN answer honestly here: it is a function of the request rather
    // than of any document.
    'document.split': ({ docId, split }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));

      const chosen = options.copyDestination;
      if (chosen === undefined) return Promise.resolve(ok({ kind: 'cancelled' as const }));
      if (chosen === 'write-failed') return Promise.resolve(ok({ kind: 'write-failed' as const }));
      if (typeof chosen === 'object') {
        return Promise.resolve(ok({ kind: 'refused' as const, openElsewhere: chosen.openElsewhere }));
      }
      // ONE FILE PER GROUP, or per page `each` names: a run counts its pages.
      const files =
        'each' in split
          ? split.each.reduce<number>((sum, entry) => sum + (typeof entry === 'number' ? 1 : entry[1] - entry[0] + 1), 0)
          : split.groups.length;
      return Promise.resolve(ok({ kind: 'split' as const, files, written: wrote() }));
    },
    // THE SPLIT'S SHIM, one file per page: `files` is the page count asked for,
    // which is again a function of the request rather than of any document.
    'document.exportPageImages': ({ docId, pages }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));

      const chosen = options.copyDestination;
      if (chosen === undefined) return Promise.resolve(ok({ kind: 'cancelled' as const }));
      if (chosen === 'write-failed') return Promise.resolve(ok({ kind: 'write-failed' as const }));
      if (typeof chosen === 'object') {
        return Promise.resolve(ok({ kind: 'refused' as const, openElsewhere: chosen.openElsewhere }));
      }
      return Promise.resolve(ok({ kind: 'split' as const, files: pages.length, written: wrote() }));
    },
    // THE COPY'S SHIM, for the same option: a text export is one file at a
    // destination, and the byte count is the option's own number.
    'document.exportText': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));

      const chosen = options.copyDestination;
      if (chosen === undefined) return Promise.resolve(ok({ kind: 'cancelled' as const }));
      if (chosen === 'write-failed') return Promise.resolve(ok({ kind: 'write-failed' as const }));
      if (typeof chosen === 'object') {
        return Promise.resolve(ok({ kind: 'refused' as const, openElsewhere: chosen.openElsewhere }));
      }
      return Promise.resolve(ok({ kind: 'copied' as const, bytes: chosen, written: wrote() }));
    },
    // THE PDF/A EXPORT'S SHIM: a browser has no contained converter, which is main's
    // `unavailable` for a machine where none is provisioned.
    'document.exportPdfa': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));
      return Promise.resolve(ok({ kind: 'unavailable' as const }));
    },
    // TEXT TO CURVES' SHIM (ADR-0282): PDF/A's reason, no Ghostscript and no census in a browser.
    'document.curvesNotice': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));
      return Promise.resolve(ok({ kind: 'unavailable' as const }));
    },
    'document.convertTextToCurves': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));
      return Promise.resolve(ok({ kind: 'unavailable' as const }));
    },
    // OPTIMIZE'S SHIM (ADR-0087): no rewriter runs in a browser, so the sizes are fixed per
    // setting — distinct, so a case can tell which setting reached the channel — at the version
    // the shim holds, and a save at any other version answers `changed`, as main's does.
    'document.optimizeMeasure': ({ docId, target }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      const version = versions.get(docId);
      if (version === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      // A SIZE IS MET AS MAIN MEETS IT (ADR-0298): the lightest step that fits, else the last, which is the smallest here.
      const fitting = target.kind === 'size' ? SHIM_OPTIMIZED.findIndex((size) => size <= target.bytes) : OPTIMIZE_STEP[target.setting];
      const step = fitting === -1 ? SHIM_OPTIMIZED.length - 1 : fitting;
      return Promise.resolve(
        ok({ kind: 'measured' as const, version: asDocVersion(version), before: 100_000, after: SHIM_OPTIMIZED[step] ?? 0, step, fits: fitting !== -1 }),
      );
    },
    'document.optimize': ({ docId, step, version }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      const held = versions.get(docId);
      if (held === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      if (held !== version) return Promise.resolve(ok({ kind: 'changed' as const }));
      return Promise.resolve(ok({ kind: 'copied' as const, bytes: SHIM_OPTIMIZED[step] ?? 0, before: 100_000, written: wrote() }));
    },
    // THE PRINT'S SHIM: a browser has no system print dialog to show, which is main's
    // `unavailable` answer for a platform without one.
    'document.print': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));
      return Promise.resolve(ok({ kind: 'unavailable' as const }));
    },
    // EMAILING'S SHIM, for the print's reason: a browser has no Share sheet.
    'document.email': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));
      return Promise.resolve(ok({ kind: 'unavailable' as const }));
    },
    // THE EXCEL EXPORT'S SHIM, the copy's option and outcomes. Its `no-tables` answer
    // is main's reading of a real document, which a shim has none of.
    'document.exportExcel': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));

      const chosen = options.copyDestination;
      if (chosen === undefined) return Promise.resolve(ok({ kind: 'cancelled' as const }));
      if (chosen === 'write-failed') return Promise.resolve(ok({ kind: 'write-failed' as const }));
      if (typeof chosen === 'object') {
        return Promise.resolve(ok({ kind: 'refused' as const, openElsewhere: chosen.openElsewhere }));
      }
      return Promise.resolve(ok({ kind: 'copied' as const, bytes: chosen, written: wrote(), tablesLeftOut: 0 }));
    },
    // THE POWERPOINT EXPORT'S SHIM, the same option and the same single-file outcomes.
    'document.exportPowerPoint': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));

      const chosen = options.copyDestination;
      if (chosen === undefined) return Promise.resolve(ok({ kind: 'cancelled' as const }));
      if (chosen === 'write-failed') return Promise.resolve(ok({ kind: 'write-failed' as const }));
      if (typeof chosen === 'object') {
        return Promise.resolve(ok({ kind: 'refused' as const, openElsewhere: chosen.openElsewhere }));
      }
      // NO PAGE FELL BACK in the shim: it has no engine to fail, and a test of the message sets `powerPointFellBack`.
      const fellBack = [...(options.powerPointFellBack ?? [])];
      return Promise.resolve(
        ok({ kind: 'copied' as const, bytes: chosen, fellBack, fellBackCount: fellBack.length, written: wrote() }),
      );
    },
    // THE WORD EXPORT'S SHIM, the text export's option: one file at a destination.
    'document.exportWord': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));

      const chosen = options.copyDestination;
      if (chosen === undefined) return Promise.resolve(ok({ kind: 'cancelled' as const }));
      if (chosen === 'write-failed') return Promise.resolve(ok({ kind: 'write-failed' as const }));
      if (typeof chosen === 'object') {
        return Promise.resolve(ok({ kind: 'refused' as const, openElsewhere: chosen.openElsewhere }));
      }
      return Promise.resolve(ok({ kind: 'copied' as const, bytes: chosen, written: wrote() }));
    },
    'document.saveCopy': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));

      const chosen = options.copyDestination;
      if (chosen === undefined) return Promise.resolve(ok({ kind: 'cancelled' as const }));
      if (chosen === 'write-failed') return Promise.resolve(ok({ kind: 'write-failed' as const }));
      if (typeof chosen === 'object') {
        return Promise.resolve(ok({ kind: 'refused' as const, openElsewhere: chosen.openElsewhere }));
      }
      return Promise.resolve(ok({ kind: 'copied' as const, bytes: chosen, written: wrote() }));
    },

    // `document.open`'s seeding, for its reason: a copy reported open must be one the rest of the shim accepts.
    'document.editCopy': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));
      const answer = queuedEditCopies.shift() ?? { kind: 'cancelled' as const };
      if (answer.kind === 'edited' || answer.kind === 'edit-refused') versions.set(answer.docId, answer.version);
      return Promise.resolve(ok(answer));
    },
    // `document.open`'s seeding, for its reason.
    'document.workOnCopy': ({ docId }) => {
      if (options.busy?.has(docId) === true) return Promise.resolve(err({ code: 'document-busy' }));
      if (!versions.has(docId)) return Promise.resolve(err({ code: 'document-not-open' }));
      const answer = queuedWorkOnCopies.shift() ?? { kind: 'cancelled' as const };
      if (answer.kind === 'opened') versions.set(answer.docId, answer.version);
      return Promise.resolve(ok(answer));
    },
    // THE SHIM HOLDS NO FILES, so no file is newer: `neither`, and Compare keeps the document in front on the left.
    'document.newerOf': ({ first, second }) =>
      Promise.resolve(
        versions.has(first) && versions.has(second)
          ? ok({ newer: options.newerOf?.(first, second) ?? ('neither' as const) })
          : err({ code: 'document-not-open' as const }),
      ),
    'document.fileAccess': ({ docId }) =>
      Promise.resolve(
        versions.has(docId)
          ? ok({ access: options.fileAccess?.get(docId) ?? ('writable' as const) })
          : err({ code: 'document-not-open' as const }),
      ),

    // THE STALE RULE IS MODELLED, and it is the one behaviour here that is not
    // bookkeeping. A transport bound to a version that has moved must be told
    // so rather than served, because serving it is how a document gets built out
    // of two versions — and the renderer's handling of that is precisely what a
    // shim test can reach and a kernel test cannot.
    'document.readRange': ({ docId, version, begin, end }) => {
      const current = versions.get(docId);
      const bytes = options.documentBytes?.get(docId);
      if (current === undefined || bytes === undefined) {
        return Promise.resolve(err({ code: 'document-not-open' }));
      }

      if (current !== version) {
        return Promise.resolve(
          ok({
            kind: 'stale' as const,
            version: asDocVersion(current),
            byteLength: bytes.byteLength,
          }),
        );
      }

      // Refused rather than clamped, exactly as the service does. A shim that
      // answered a short read where main throws would let a transport bug pass
      // every UI test and fail in the product.
      if (end > bytes.byteLength) {
        throw new RangeError(
          `Range [${String(begin)}, ${String(end)}) falls outside a ` +
            `${String(bytes.byteLength)}-byte document.`,
        );
      }

      const copy = new Uint8Array(end - begin);
      copy.set(bytes.subarray(begin, end));
      return Promise.resolve(ok({ kind: 'bytes' as const, bytes: copy }));
    },

    'document.viewModel': ({ docId }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));

      // THE LAST ENTRY REPEATS rather than the queue emptying into a default.
      // A sequence that ran out and started answering a flat page would make a
      // renderer appear to un-rotate a document on its third read, which is a
      // shim behaviour no product code could produce and a test would then be
      // written around.
      const model = viewModels.length > 1 ? (viewModels.shift() ?? FLAT) : (viewModels[0] ?? FLAT);
      return Promise.resolve(ok({ version: asDocVersion(current), direction: 'L2R' as const, ...model }));
    },

    /**
     * SEARCHES, rather than answering canned matches.
     *
     * A shim that returned a fixed list would agree with a renderer that sent
     * the wrong page, the wrong query, or a query it never built — and the UI
     * half of the wired pair would go green over a control dispatching into the
     * void. So the needle is actually looked for, in lines the test supplied.
     *
     * The matching rule is `@monstera/shared`'s `findInLines`, which is what
     * the kernel's search calls too. This was a lower-case `indexOf` loop with
     * a comment claiming it followed the kernel's rule — true while that rule
     * was one line, and a claim the moment case, whole-word, regex and
     * normalisation joined it (B3a).
     */
    'document.searchPage': ({ docId, page, query, limit, ...options }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));

      // `findInLines`, NOT a rule written here. This handler had its own
      // lower-case `indexOf` loop and a comment saying it followed the kernel's
      // rule; that was true while the rule was one line and became a claim the
      // moment case, whole-word, regex and normalisation landed. The matcher
      // moved to `@monstera/shared` — which both this package and the kernel
      // may import — so there is one answer rather than two that agree for a
      // while (B3a).
      const found = findInLines(linesOf(docId)[page] ?? [], query, { ...options, limit: limit + 1 });
      if (!found.ok) {
        // The same refusal the real handler makes, and it is reachable here:
        // the channel accepts any non-empty string, so an unparseable pattern
        // reaches a handler rather than the schema.
        return Promise.resolve(err({ code: 'search-pattern-invalid' }));
      }

      return Promise.resolve(
        ok({
          version: asDocVersion(current),
          matches: found.value.slice(0, limit),
          // The same one-past-the-limit rule the kernel uses, so a shim answer
          // and a real one disagree about nothing a test could come to rely on.
          truncated: found.value.length > limit,
        }),
      );
    },

    /**
     * One page's text layer, from the same lines the search reads.
     *
     * **The same seed as `document.searchPage`**, deliberately. The two channels
     * describe one page, and a shim that answered them from separate fixtures
     * would let a UI test pass where searching finds a line the layer cannot
     * select — which is the two-extraction-paths defect this channel exists to
     * avoid, reproduced inside the harness written to catch it.
     *
     * The boxes are placed from the line's index rather than seeded: what a UI
     * test can assert about them is that each line got its own, in order, and a
     * fixture carrying real geometry would invite a case to assert numbers the
     * shim invented.
     */
    'document.pageTextLayer': ({ docId, page, limit }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));

      const all = linesOf(docId)[page] ?? [];
      const kept = all.slice(0, limit);
      return Promise.resolve(
        ok({
          version: asDocVersion(current),
          lines: kept.map((text, index) => {
            const { letters, direction } = (options.documentPageLines?.has(docId) === true ? undefined : placed?.[page]?.[index]) ?? {};
            return { text, box: boxOf(docId, page, index), ...(letters === undefined ? {} : { letters }), ...(direction === undefined ? {} : { direction }) };
          }),
          // The same one-past-the-limit honesty the kernel has, so a shim answer
          // and a real one disagree about nothing a test could come to rely on.
          truncated: all.length > limit,
          // THE SAME RULE THE KERNEL APPLIES, spelt here because this shim
          // holds no `PageText` to hand `pageKindOf`: text wins, then a
          // picture, then nothing. A shim that answered `'image-only'` for a
          // seeded page WITH lines would let a case assert a state the product
          // cannot produce.
          kind:
            all.length > 0
              ? ('text' as const)
              : (pageImages[page] ?? 0) > 0
                ? ('image-only' as const)
                : ('empty' as const),
          // NO RECOGNITION RUNS HERE, so no page carries its layer unless a test says one does.
          ownLayer: options.ownLayers?.[page] ?? ('none' as const),
        }),
      );
    },

    /**
     * One page's counts, from the same lines the search and the layer read.
     *
     * **Counted rather than canned**, which is `document.searchPage`'s rule
     * here: a shim answering a fixed number would agree with a renderer that
     * asked about the wrong page, or that never added the pages up — and the UI
     * half of the wired pair would go green over a total nobody computed.
     *
     * `countWords` is `@monstera/shared`'s — which both this package and the
     * kernel may import — so there is one answer rather than two that agree for
     * a while (B3a). The kernel's `countPageWords` is the same call with the
     * substrate's lines pulled out first.
     */
    'document.pageWordCount': ({ docId, page }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));

      return Promise.resolve(
        ok({ version: asDocVersion(current), ...countWords(linesOf(docId)[page] ?? []) }),
      );
    },

    /**
     * One page's tagged structure: NONE, and the page's lines counted as untagged.
     *
     * The shim's pages are plain fixture lines with no structure tree, so an honest
     * answer is an untagged page — and its line count is the fixture's, so a surface
     * that reads `untaggedLines` sees the page it drew rather than a zero that means
     * nothing was asked.
     */
    // NO TABLES: the shim's pages are lines of text, and a table is the engine's
    // reading of ruling lines the shim does not draw.
    'document.pageTables': ({ docId }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      return Promise.resolve(
        ok({ version: asDocVersion(current), pageCount: linesOf(docId).length, tables: [], truncated: false }),
      );
    },

    'document.pageAdjustment': ({ docId, page }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      return Promise.resolve(ok({ version: asDocVersion(current), outcome: options.pageAdjustments?.[page] ?? 'changes' }));
    },

    'document.pageStructure': ({ docId, page }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));

      return Promise.resolve(
        ok({
          version: asDocVersion(current),
          nodes: [],
          truncated: false,
          untaggedLines: (linesOf(docId)[page] ?? []).length,
          images: 0,
        }),
      );
    },

    /**
     * One page's links, from the fixture the shim was built with.
     *
     * **One of each kind on the first page**, because the split is what a
     * surface acts on: an internal link offers a jump and an external one has
     * to be asked about (invariant 24). A shim that answered only internals
     * would let a panel that ignored the distinction pass every case.
     */
    /**
     * The document's outline, from the fixture the shim was built with.
     *
     * Seeded rather than canned, for `pageLinks`' reason. A document with no
     * outline is the common case, so an unseeded shim answers with none.
     */
    'document.destinations': ({ docId, from }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));

      // ONE PART, the LAST, for all three lists here: a seeded list is a handful of entries, and what a case about
      // reading in parts asserts is `readWholeList`'s, against a client that answers several.
      return Promise.resolve(
        ok({ version: asDocVersion(current), destinations: destinationsAt(current).slice(from), next: null, truncated: false }),
      );
    },

    /**
     * The document's layers, from the scripted sequence — see `layers` in the
     * options for why a toggle is not applied here.
     */
    'document.layers': ({ docId, from }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));

      // The last entry repeats rather than the queue emptying into none, for
      // the reason `document.viewModel` states: a panel that appeared to lose
      // its layers on the third read would be reacting to a shim behaviour no
      // product code can produce.
      //
      // ONE READ TAKES ONE SCRIPTED LIST, so only its first part moves the queue, and the list is cut in parts as main
      // cuts it: a scripted CAD export's thousands are past one part, which the contract refuses.
      if (from === 0) layersRead = layerLists.length > 1 ? (layerLists.shift() ?? []) : (layerLists[0] ?? []);
      return Promise.resolve(
        ok({ version: asDocVersion(current), ...shimPart(layersRead, from, LAYERS_PART, 'layers'), truncated: false }),
      );
    },

    /**
     * No duplicates, and the shim says so rather than being unable to answer.
     *
     * The renderer's surface for this is a dialog a person opens deliberately,
     * so the shim's job is to let it open and report the empty case honestly.
     * A queue of scripted answers is what the layer and view-model handlers
     * above have, and it exists for surfaces that read on their own; nothing
     * here reads without being asked.
     */
    /**
     * EMPTY, for the duplicate report's reason: the shim's kernel is stubbed
     * and has no document to walk. What a case about the panel asserts is that
     * the panel renders what it is handed, and a shim inventing annotations
     * would be the shim under test.
     */
    'document.annotations': ({ docId, from }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      // SEEDED WHEN A CASE ASKS, empty otherwise: a page layer that draws existing marks is
      // proven by what it draws for a mark it was handed, which needs a mark. The fields no page
      // layer reads are filled with a plain value rather than made a case's business.
      return Promise.resolve(
        ok({
          version: asDocVersion(current),
          annotations: (current < (options.annotationsFrom ?? 0) ? [] : (options.annotations ?? [])).slice(from).map(({ contents = '', ...annotation }) => ({
            ...annotation,
            style: { colour: [1, 0, 0], opacity: 1, borderWidth: null },
            contents: contents.slice(0, MAX_ANNOTATION_CONTENTS),
            ...(contents.length > MAX_ANNOTATION_CONTENTS ? { cut: true as const } : {}),
            authored: true,
            // SEEDABLE, unlike the three above it, because a thread is a
            // relationship BETWEEN two seeded marks — a case about a reply row
            // has to be able to say which mark the reply answers, and no plain
            // value expresses that.
            inReplyTo: annotation.inReplyTo ?? null,
            author: annotation.author ?? '',
            created: annotation.created ?? null,
            blend: annotation.blend ?? 'normal',
          })),
          next: null,
          truncated: false,
        }),
      );
    },

    /**
     * The document's form fields, from the scripted sequence.
     *
     * SEEDED RATHER THAN EMPTY, unlike the annotation list beside it, and the
     * difference is what a case has to be able to ask. A panel that only lists
     * is proven by rendering what it is handed, so an empty answer costs
     * nothing. Every control on the forms panel WRITES, and the claim owed is
     * *this control dispatches exactly that command with the handle from the row
     * it sits on* — which needs a row, and a row needs a field.
     *
     * The last entry repeats, for `document.layers`' reason.
     */
    'document.formFields': ({ docId, from }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      const fields = fieldLists.length > 1 ? (fieldLists.shift() ?? []) : (fieldLists[0] ?? []);
      const late = current > 1 ? (options.formFieldsLateBy ?? 0) : 0;
      const after = <T,>(value: T): Promise<T> => (late === 0 ? Promise.resolve(value) : new Promise((resolve) => setTimeout(() => { resolve(value); }, late)));
      return after(
        ok({
          version: asDocVersion(current),
          fields: fields.slice(from).map((field) => {
            const steps = field.kind === 'button' ? buttonSteps.get(field.name) : undefined;
            return { ...PLAIN_RULES, ...field, ...(steps === undefined || steps.length === 0 ? {} : { actions: summaryOf(steps) }) };
          }),
          next: null,
          truncated: false,
        }),
      );
    },

    /**
     * The page's field candidates, from the scripted answer.
     *
     * SEEDED RATHER THAN EMPTY, for `document.formFields`' reason and one of
     * its own: what this feeds is a review surface, and a review of nothing is
     * a dialog with no rows — which cannot say whether the accept sends what
     * was ticked.
     */
    'document.flatFieldCandidates': ({ docId, page }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      return Promise.resolve(
        ok({
          version: asDocVersion(current),
          candidates: (options.flatFieldCandidates ?? [])
            .filter((candidate) => candidate.page === undefined || candidate.page === page)
            .map(({ page: _page, ...candidate }) => ({
              ...candidate,
              kind: candidate.kind ?? 'text',
              shown: candidate.shown ?? candidate.rect,
            })),
          truncated: false,
          alreadyFields: options.flatFieldsAlready ?? 0,
        }),
      );
    },

    /**
     * The named fields' properties, built from the field list the case seeded (the channel's own shape, defaults for
     * what a list does not say) and overridden by name from `fieldProperties`, so a case can start a field with a
     * tooltip, a format or a calculation without a document behind it.
     */
    'document.formFieldProperties': ({ docId, fields: handles }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      const listed = fieldLists[0] ?? [];
      return Promise.resolve(
        ok({
          version: asDocVersion(current),
          fields: handles.map((handle) => {
            const found = listed.find((field) => field.page === handle.page && field.index === handle.index);
            if (found?.name !== handle.name) return null;
            return {
              page: found.page,
              index: found.index,
              kind: found.kind,
              name: found.name,
              tooltip: null,
              required: false,
              readOnly: found.readOnly,
              defaultValue: null,
              font: 'helvetica' as const,
              family: null,
              fontSize: 0,
              borderColour: [0.2, 0.2, 0.2] as [number, number, number],
              fillColour: null,
              borderWidth: 1,
              borderStyle: 'solid' as const,
              checkStyle: found.kind === 'radio' ? ('circle' as const) : ('check' as const),
              validation: null,
              customValidation: false,
              options: found.options,
              multiline: found.multiline,
              rect: found.rect,
              format: null,
              customFormat: false,
              calculation: null,
              customCalculation: false,
              calculationPosition: null,
              alignment: 'left' as const,
              maxLength: null,
              comb: false,
              masked: false,
              visibility: 'visible' as const,
              buttonLabel: null,
              buttonActionsKept:
                found.kind === 'button' ? (buttonSteps.get(found.name) ?? []).some((each) => each.action.kind === 'kept') : null,
              textColour: null,
              editable: false,
              multiSelect: false,
              spellCheck: found.kind === 'text' || found.kind === 'dropdown',
              ...(options.fieldProperties?.[found.name] ?? {}),
            };
          }),
        }),
      );
    },

    /** One push button's steps (ADR-0259), from {@link BrowserShimOptions.buttonSteps} and the edits sent since. */
    'document.buttonActions': ({ docId, field }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      const listed = (fieldLists[0] ?? []).find((each) => each.page === field.page && each.index === field.index);
      const button = listed?.name === field.name && listed.kind === 'button';
      return Promise.resolve(ok({ version: asDocVersion(current), steps: button ? [...(buttonSteps.get(field.name) ?? [])] : null }));
    },

    'document.textBlocks': ({ docId, from }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      // THE ENGINE'S ABSENCE IS THE DEFAULT HERE, and that is deliberate rather
      // than lazy. `undefined` means *this case said nothing about PDFium*, and
      // the honest answer for a shim with no engine behind it is the refusal a
      // machine without one gives — so a surface that assumed the read succeeds
      // fails in the browser shim first, which is where it is cheap.
      const opened = options.textBlocks;
      if (opened === undefined || opened === null) {
        return Promise.resolve(err({ code: 'engine-unavailable' }));
      }
      const blocks = written.has(docId) ? (options.textBlocksWritten ?? opened) : opened;
      return Promise.resolve(
        // `unaddressable: 0` and `rotated: 0`, and they are claims rather than
        // placeholders: a shim's fixture is text a case wrote down, upright and
        // addressable by construction. A shim that could report otherwise would
        // be inventing a Form XObject nobody built.
        // CUT INTO REAL PARTS, so a case can seed a page past one part and watch the surface read it whole.
        ok({
          version: asDocVersion(current),
          ...shimPart(blocks, from, TEXT_BLOCKS_PART, 'blocks'),
          truncated: false,
          formsLeft: { deeper: false, more: false, unnamed: false },
          unaddressable: 0,
          rewrite: options.textRewrite ?? 'objects',
        }),
      );
    },

    'document.blockFaces': ({ docId, indices }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      const given = options.blockFaces;
      return Promise.resolve(
        ok({
          version: asDocVersion(current),
          fonts: given?.fonts ?? [],
          runs: indices.map((index) => given?.runs.get(index) ?? null),
        }),
      );
    },
    'document.renderPage': ({ docId }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      // ALWAYS UNAVAILABLE, and unlike its two neighbours there is no option to
      // make it otherwise. Those answer a list a case can supply; this answers
      // an IMAGE, and a shim that invented one would be handing a surface a
      // picture of a document that does not exist — the browser shim's kernel is
      // stubbed and there is nothing here to draw. A surface that assumed the
      // render succeeds therefore fails in the shim first, which is where it is
      // cheap.
      return Promise.resolve(err({ code: 'engine-unavailable' }));
    },

    'document.pageObjects': ({ docId, from }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      // THE ENGINE'S ABSENCE IS THE DEFAULT, `document.textBlocks`' reason.
      const objects = options.pageObjects;
      if (objects === undefined || objects === null) {
        return Promise.resolve(err({ code: 'engine-unavailable' }));
      }
      return Promise.resolve(
        ok({ version: asDocVersion(current), ...shimPart(objects, from, PAGE_OBJECTS_PART, 'objects'), truncated: false }),
      );
    },

    'document.duplicatePages': ({ docId }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      return Promise.resolve(ok({ version: asDocVersion(current), groups: [], truncated: false }));
    },

    'document.pageLinks': ({ docId, page, from }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));

      // CUT IN PARTS as main cuts them, so a scripted page past one part is answered rather than refused.
      return Promise.resolve(
        ok({
          version: asDocVersion(current),
          ...shimPart(
            (pageLinks[page] ?? []).map((link) => ({ ...link, outline: link.outline ?? ('thin' as const) })),
            from,
            PAGE_LINKS_PART,
            'links',
          ),
          truncated: false,
        }),
      );
    },

    // A LINK FOLLOWED AS MAIN FOLLOWS ONE (ADR-0167), from the seeded links: by its place, at the version, through the
    // contract's one scheme rule. No browser opens; a case reads what was asked through `bridge`'s observer.
    'document.openLink': ({ docId, version, page, index }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      if (version !== current) return Promise.resolve(ok({ kind: 'stale' as const }));
      const link = pageLinks[page]?.[index];
      if (link?.kind !== 'external') return Promise.resolve(ok({ kind: 'no-such-link' as const }));
      if (!isFollowable(link.uri)) return Promise.resolve(ok({ kind: 'scheme-refused' as const, scheme: shownSchemeOf(link.uri) }));
      return Promise.resolve(ok({ kind: 'opened' as const }));
    },

    // NO ENGINE, SO NO WORD BOXES unless a case states them: every line keeps the estimate, which is what a read that
    // boxed nothing means.
    'document.pageWordBoxes': ({ docId, page }) => {
      const current = versions.get(docId);
      if (current === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      const lines = (options.pageWordBoxes?.[page] ?? []).map((line) => ({ ...line, boxes: [...line.boxes] }));
      return Promise.resolve(ok({ version: asDocVersion(current), lines, truncated: false }));
    },

    // SETTINGS SURVIVE WITHIN ONE SHIM, and do not survive constructing another.
    //
    // That is the real boundary's behaviour with the process boundary removed:
    // `settings.save` then `settings.load` answers with what was saved, which is
    // what a test of *the renderer persists what it changed* needs, and a fresh
    // shim is a fresh install. A shim that forgot immediately would make the
    // round trip untestable; one that reached a module-level map would make two
    // tests in one file share a user's preferences, which is the cross-test
    // leakage a per-instance store makes unrepresentable.
    //
    // `options.settings` seeds it, so *what a previous run stored* is a fixture
    // rather than something a test has to write first through the very channel
    // it is about to assert on.
    'settings.load': () => Promise.resolve(ok({ stored: { ...stored } })),
    'settings.save': ({ values }) => {
      stored = { ...values };
      return Promise.resolve(ok({ stored: true as const }));
    },
    // A SEPARATE MAP, because that is the property under test one layer up: a
    // secret that reached `stored` would be a secret in the settings document,
    // and a shim sharing one object could not tell the two apart. `available`
    // is `true` here so a UI case can exercise the path that stores; the
    // refusing machine is `secretStore.test.ts`' subject, against the real one.
    // THE ASSISTANT'S SHIM: a browser has no provider key and no `main` to ask, so the
    // model list is this build's own and an ask starts nothing. `started: false` is what a
    // surface must already handle — it is the answer a real `main` gives when the
    // subscription is in use or the provider has no key.
    'ai.models': () => Promise.resolve(ok(options.aiModels ?? { source: 'fallback' as const, models: [] })),
    'ai.models.held': () =>
      Promise.resolve(
        ok(
          Object.fromEntries(
            AI_PROVIDER_IDS.map((provider) => [
              provider,
              options.aiHeldModels?.[provider] ?? options.aiModels ?? { source: 'fallback' as const, models: [] },
            ]),
          ) as Record<AiProviderId, AiModelListAnswer>,
        ),
      ),
    // REFUSED, because the shim has no provider to ask and a key it cannot check is not one it may keep.
    'ai.checkKey': () => Promise.resolve(ok({ accepted: false as const, problem: 'unreachable' as const })),
    // NOTHING SAVED: the shim keeps no conversation between pages.
    'ai.history.save': () => Promise.resolve(ok({ saved: false, conversation: null })),
    'ai.history.clear': () => Promise.resolve(ok({ cleared: 0 })),
    // NO NOTE unless a case asks for it: every other rendered case keeps the panel it photographs.
    'ai.history.note': () => Promise.resolve(ok({ show: options.aiHistoryNote ?? false })),
    'ai.history.clearFile': () => Promise.resolve(ok({})),
    // NOTHING KEPT unless a case seeds a list: History lists that, in one page, and nothing named reads or removes.
    'ai.history.list': () => Promise.resolve(ok({ conversations: [...(options.aiConversations ?? [])], next: null })),
    'ai.history.read': () => Promise.resolve(ok({ conversation: null })),
    'ai.history.remove': () => Promise.resolve(ok({ removed: false })),
    // THE SHIM HAS NO CLIPBOARD, so nothing is claimed copied.
    'window.copyText': () => Promise.resolve(ok({ copied: false })),
    // NO BROWSER TO OPEN A BROWSER IN: a shim page opens nothing outside itself, which is the same
    // answer a build with no address for the page gives.
    'app.openWebPage': () => Promise.resolve(ok({ opened: false })),
    // AND NO STORE APPLICATION, for the same reason.
    'app.openStore': () => Promise.resolve(ok({ opened: false })),
    // THE UPDATE CHECK'S ANSWER IS WHAT THE CASE SEEDS (ADR-0110), and an acknowledgement is recorded as main
    // records it: only for a security release, after which the status says so.
    'app.updateStatus': () => Promise.resolve(ok({ status: updateStatus })),
    // NO COMMAND LINE IN A BROWSER: a shim page was launched with no documents named, which is also what a second
    // ask answers after the first took them.
    'document.openWaiting': () => Promise.resolve(ok({ opened: [] })),
    'app.acknowledgeSecurityUpdate': () => {
      if (updateStatus.kind !== 'security') return Promise.resolve(ok({ acknowledged: false }));
      updateStatus = { ...updateStatus, acknowledged: true };
      return Promise.resolve(ok({ acknowledged: true }));
    },
    // THE RATING PROMPT (E3): never due unless a fixture says so, so no screen that is about something else
    // carries the banner; and nothing opens, since the shim has no Store.
    // NOTHING TO RELEASE: the shim's page is not a window main can reload (ADR-0252).
    'app.releaseMemory': () => Promise.resolve(ok({ kind: 'nothing-to-release' as const })),
    // NO ENDING AND NOTHING HELD: the shim's page has no renderer that ended and no main holding documents for it.
    'app.rendererEnded': () => Promise.resolve(ok({ kind: 'none' as const })),
    'document.held': () => Promise.resolve(ok({ documents: [] })),
    'app.reviewPrompt': () => Promise.resolve(ok({ asks: options.reviewAsks ?? 'nothing' })),
    'app.review': () => Promise.resolve(ok({ opened: false })),
    // NO PICKER IN A BROWSER: the export is cancelled, which is what main answers with no path.
    'settings.export': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
    // A BROWSER HAS NO FILE TO IMPORT, which is main's answer for a picker dismissed.
    'settings.import': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
    'ai.ask': () =>
      Promise.resolve(
        options.aiAskRefusal === undefined
          ? ok({ started: options.aiAskStarts === true, sent: options.aiAskStarts === true ? (options.aiAskSent ?? null) : null })
          : err({ code: options.aiAskRefusal }),
      ),
    // NO FILE PICKER IN A BROWSER: what `main` answers a picker the person cancelled.
    'ai.attach': () => Promise.resolve(ok({ files: [], dropped: 0 })),
    'ai.stop': () => Promise.resolve(ok({ stopped: false })),
    // NO ANSWER HERE HOLDS A SOURCE, because no answer here streams (`ai.ask` answers not-started).
    'ai.openSource': () => Promise.resolve(ok({ opened: false })),
    // NO PROVIDER IN A BROWSER, so no key: what `main` answers a translation with none stored —
    // unless a case hands one in to drive the write that follows.
    'ai.translatePage': () =>
      Promise.resolve(ok(options.translation ?? { kind: 'refused' as const, problem: 'no-key' as const })),
    'ai.translateText': () => Promise.resolve(ok({ kind: 'refused' as const, problem: 'no-key' as const })),
    // NO BROWSER TO OPEN: what `main` answers when the system opened nothing.
    'document.openBarcodeLink': () => Promise.resolve(ok({ kind: 'not-opened' as const })),
    // A BUTTON'S LINK as main answers it (ADR-0259): another version is stale, a step that is not a link opens nothing,
    // and a link is `opened` with no browser behind it, so a case reads the request a press made rather than a window.
    'document.openButtonLink': ({ docId, version, field, trigger, step }) => {
      if (versions.get(docId) !== version) return Promise.resolve(ok({ kind: 'stale' as const }));
      const action = buttonSteps.get(field.name)?.find((each) => each.trigger === trigger && each.step === step)?.action;
      return Promise.resolve(ok({ kind: action?.kind === 'link' ? ('opened' as const) : ('no-such-link' as const) }));
    },
    // A BUTTON'S SUBMIT as main answers it, the link's shape: an `https:` address is `sent` with no server behind it, a
    // `mailto:` one `mail-opened` with no mail app or `shared` with no sheet behind it, by the route the press named, so a
    // case reads the request a press made rather than a delivery.
    'document.submitButtonForm': ({ docId, version, field, trigger, step, route }) => {
      if (versions.get(docId) !== version) return Promise.resolve(ok({ kind: 'stale' as const }));
      const action = buttonSteps.get(field.name)?.find((each) => each.trigger === trigger && each.step === step)?.action;
      if (action?.kind !== 'submit') return Promise.resolve(ok({ kind: 'no-such-submit' as const }));
      if (route === 'share') return Promise.resolve(ok({ kind: 'shared' as const }));
      return Promise.resolve(ok({ kind: action.address.startsWith('mailto:') ? ('mail-opened' as const) : ('sent' as const) }));
    },
    // A BUTTON'S FILE as main answers it, the link's shape: there is no folder beside a document in a browser, so an
    // open-file step is `absent`, which the page says as a moved file, and a case reads the request a press made.
    'document.openButtonFile': ({ docId, version, field, trigger, step }) => {
      if (versions.get(docId) !== version) return Promise.resolve(ok({ kind: 'stale' as const }));
      const action = buttonSteps.get(field.name)?.find((each) => each.trigger === trigger && each.step === step)?.action;
      return Promise.resolve(ok({ kind: action?.kind === 'openFile' ? ('absent' as const) : ('no-such-file' as const) }));
    },
    'document.saveBarcodeContact': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
    // NO WORK RUNS IN THE SHIM: every name is idle and nothing can be stopped.
    'work.progress': () => Promise.resolve(ok({ kind: 'idle' as const })),
    'work.cancel': () => Promise.resolve(ok({ cancelled: false })),
    // NO DATA FOLDER IN A BROWSER: no version was kept, so none is listed and nothing is old to move.
    'document.listBackups': () => Promise.resolve(ok({ kind: 'listed' as const, versions: [] })),
    'document.restoreBackup': () => Promise.resolve(ok({ kind: 'gone' as const })),
    'document.adoptOldBackups': () => Promise.resolve(ok({ kind: 'adopted' as const, moved: 0 })),
    'app.clearBackups': () => Promise.resolve(ok({ kind: 'cleared' as const, removed: 0 })),
    // NO CLOUD IN A BROWSER: no client values and no `main` to sign in through, so every provider
    // is what a build without its values is — not configured (ADR-0091 Decision 2).
    'cloud.status': () =>
      Promise.resolve(
        ok(
          options.cloudStatus ?? {
            providers: CLOUD_PROVIDER_IDS.map((provider) => ({ provider, state: 'not-configured' as const })),
          },
        ),
      ),
    'cloud.signIn': () => Promise.resolve(ok({ kind: 'refused' as const, reason: 'not-configured' as const })),
    'cloud.signOut': () => Promise.resolve(ok({ state: 'not-configured' as const })),
    'cloud.list': () => Promise.resolve(ok({ kind: 'refused' as const, reason: 'not-configured' as const })),
    'cloud.open': () => Promise.resolve(ok({ kind: 'refused' as const, reason: 'not-configured' as const })),
    'cloud.pick': () => Promise.resolve(ok({ kind: 'refused' as const, reason: 'not-configured' as const })),
    'cloud.saveBack': () => Promise.resolve(ok({ kind: 'not-from-cloud' as const })),
    'cloud.access': () => Promise.resolve(ok({ kind: 'not-from-cloud' as const })),
    'cloud.uploadCopy': () => Promise.resolve(ok({ kind: 'refused' as const, reason: 'not-configured' as const })),
    'settings.loadSecrets': () =>
      Promise.resolve(
        ok({
          stored: SECRET_SETTING_IDS.filter((id) => (secrets[id] ?? '') !== ''),
          available: true,
        }),
      ),
    'settings.saveSecret': ({ id, value }) => {
      if (value === '') Reflect.deleteProperty(secrets, id);
      else secrets[id] = value;
      return Promise.resolve(ok({ stored: true as const }));
    },
    // RECORDED, NOT PERFORMED, and `revealed` is the shim's answer rather than a
    // guess about the machine: a browser has no file manager and there is no log
    // directory in a shim, so `true` here would be the one thing this surface
    // must never do — agree with a call it did not make. The count is what a UI
    // test asserts against; whether an OS opened a window is main's business and
    // `proof:shell`'s.
    'log.reveal': () => {
      revealedLog += 1;
      return Promise.resolve(ok({ revealed: false }));
    },
    // RECORDED, NOT PERFORMED, for `log.reveal`'s reason: no file manager here, so the answer is false.
    'file.reveal': ({ handle }) => {
      revealedFiles.push(handle);
      return Promise.resolve(ok({ revealed: false }));
    },
    // A CRASH REPORT IS WHAT THE CASE SEEDS (ADR-0109): none unless `crashReport` is given, and once shared or
    // dismissed it is offered no more — main's rule, stated as data rather than simulated with files.
    'crashReport.pending': () =>
      Promise.resolve(ok({ report: options.crashReport !== undefined && !crashReportDone ? options.crashReport : null })),
    'crashReport.share': ({ id }) => {
      if (options.crashReport?.id !== id || crashReportDone) return Promise.resolve(ok({ outcome: 'gone' as const }));
      crashReportDone = true;
      return Promise.resolve(ok({ outcome: 'offered' as const }));
    },
    'crashReport.dismiss': ({ id }) => {
      if (options.crashReport?.id === id) crashReportDone = true;
      return Promise.resolve(ok({ dismissed: true }));
    },
    // RECORDED, and answered `applied: true` as a window would: a browser has no window controls to paint, and
    // what a UI test can assert is what the renderer SENT — its computed colours — which is the half this side owns.
    'window.titleBarOverlay': (overlay) => {
      titleBarOverlays.push(overlay);
      return Promise.resolve(ok({ applied: true }));
    },
    // COUNTED, and answered as a window would: a browser has no window to close, and what a case
    // can assert is that the renderer said so — and how often.
    'window.close': () => {
      windowCloses += 1;
      return Promise.resolve(ok({ closing: true }));
    },
    // MAIN'S SHAPE: main copies through the window it was attached to and answers `false` with
    // none, and this shim — which runs beside the page, not in it — copies through the one its
    // caller hands it. `pageBridge.ts` hands one that copies the page's selection AT THE MOMENT OF
    // THE CALL, so a renderer that lost the selection before asking copies an empty string.
    // COUNTED, as `window.close` is: a browser has no gate to tell, and what a case can assert is
    // that the renderer said it was listening — which is the half this side owns.
    'window.closeListening': () => {
      closeListenings += 1;
      return Promise.resolve(ok({ acknowledged: true }));
    },
    'window.edit': async ({ action }) => {
      if (options.edit === undefined) return ok({ done: false });
      await options.edit(action);
      return ok({ done: true });
    },
    // A REAL DICTIONARY, three words long. The shim runs in a browser and
    // cannot read `dictionary-en` off disk, and the two obvious answers are
    // both worse than a fixture: `unknown-dictionary` would make every spelling
    // case assert the refusal path, and a stub checker that agrees with
    // everything is the display-only defect wearing a green check.
    //
    // Hunspell's format needs almost nothing to be valid — an encoding line in
    // the affix file and a count followed by words — so this exercises the same
    // `nspell` the product builds, on a vocabulary a case can state in full.
    'spelling.dictionary': ({ language }) =>
      Promise.resolve(
        ok({
          kind: 'dictionary' as const,
          language,
          affix: new TextEncoder().encode(SHIM_AFFIX),
          words: new TextEncoder().encode(SHIM_WORDS),
        }),
      ),
  };

  const wrapped = wrapHandlers(channels, handlers, (incident) => {
    incidents.push(incident);
  });

  // THE DOCUMENT'S LANE, as main's `DocumentCommands` runs a command and an annotation listing in it: a listing asked for
  // while a command is held answers after that command, never with the document from before it. Only matters where a
  // case holds a command with `delays`; with none, each call settles before the next is asked.
  const lanes = new Map<string, Promise<unknown>>();
  const laned = (id: string, params: unknown): string | undefined =>
    (id === 'document.execute' || id === 'document.annotations') && typeof params === 'object' && params !== null && 'docId' in params
      ? String(params.docId)
      : undefined;

  // THROUGH `clientOver`, as the application's client is (ADR-0294), so a case sees what the window does.
  const client = clientOver(async (id, params) => {
    const answer = async () => {
      // A CHANNEL MAIN TAKES TIME OVER, where a case says so: the first-open case holds the view model back the way the
      // engine host does on a large scan, so the frames between the click and the first page are long enough to read.
      const wait = options.delays?.[id];
      if (wait !== undefined) await new Promise((resolve) => setTimeout(resolve, wait));
      return acrossTheWire(await wrapped[id](acrossTheWire(params)));
    };
    const lane = laned(id, params);
    if (lane === undefined) return answer();
    const turn = (lanes.get(lane) ?? Promise.resolve()).then(answer, answer);
    lanes.set(lane, turn.catch(() => undefined));
    return turn;
  });

  return {
    client,
    open: (id?: string) => {
      minted += 1;
      const docId = asDocId(id ?? `shim-doc-${String(minted)}`);
      // Version 1, not 0. ADR-0009 §5: `DocVersion` is monotonic from 1, and an
      // open document has always had one applied state.
      versions.set(docId, 1);
      return docId;
    },
    close: (docId: DocId) => {
      versions.delete(docId);
    },
    versionOf: (docId: DocId) => {
      const found = versions.get(docId);
      return found === undefined ? undefined : asDocVersion(found);
    },
    incidents,
    revealedLog: () => revealedLog,
    revealedFiles: () => [...revealedFiles],
    titleBarOverlays: () => [...titleBarOverlays],
    windowCloses: () => windowCloses,
    closeListenings: () => closeListenings,
  };
}
