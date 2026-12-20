export { CapabilityRegistry, type HandleBytesSource, handlesEqual } from './capabilityRegistry.js';
export { liesOffPage } from './offPage.js';
// `export type { … }` rather than `export { type … }`, and the difference is the
// whole of ADR-0026 said in one statement: the second form elides the SPECIFIERS
// and keeps the STATEMENT, emitting `export {} from './engineSeam.js'`, which
// loads that module at runtime in every importer of this barrel. No lint rule
// catches it — `no-import-type-side-effects` visits `ImportDeclaration` only,
// and `consistent-type-exports` treats an inline `type` specifier as already
// satisfying it (finding MMMM-1, measured against the pinned plugin 8.67.0 and
// then executed with a positive control).
export type {
  Apply,
  ByteImage,
  DocumentAccess,
  EngineWriter,
  ImageSession,
  Invert,
  LockedReason,
  MupdfSession,
  PdfiumSession,
  // FROM HERE SINCE 2026-09-11, and it was `commandBus.ts`' until then: a
  // pre-read's members may now take an argument, so the declarations table
  // declares the expression that calls one, and the seam cannot import the
  // declarations back (ADR-0051).
  PreReadAccess,
  WriterSession,
  WriterShape,
  WriterShapeOf,
} from './engineSeam.js';
// `mupdfWriter` and `withDocument` are NOT here. Every value whose module graph
// binds a native library lives behind `@monstera/kernel/engine` — see
// `engine.ts` and ADR-0026. Re-adding one to this file re-creates the defect in
// full: an export from a barrel is loaded by everything that imports the
// barrel, and `composition.ts` imports the barrel.
// The prior-state TYPES stay — they are erased, and the log's shape is part of
// this surface. The four implementations moved to `@monstera/kernel/engine`:
// `rotatePages.ts` imports `mupdfWriter.ts`, so exporting a function from it
// here binds the native library in every importer of this barrel. That was the
// LAST remaining edge after the declaration split, and it was a plain value
// export rather than a spelling problem (ADR-0026).
export type { PriorPageRotation, PriorRotation } from './rotatePages.js';
export type { CopyOpening, CopyStanding } from './openCopy.js';
// HOW A PROTECT SEALS A COPY (ADR-0171 Decision 8): a rule over injected engine calls, binding nothing native.
export { type SealEngine, sealCopy } from './sealCopy.js';
// THE TYPE ONLY, for `rotatePages`' reason: `pageTransition.ts` imports
// `mupdfWriter.ts`, so a value export here would bind the native library in
// every importer of this barrel. The prior-state shape is erased.
export type { PriorPageTransition, PriorTransition } from './pageTransition.js';
// The TYPES only, for the same reason: `pageResize.ts` imports `mupdfWriter.ts`.
export type { PriorContents } from './pageContentWrap.js';
export type { PriorBox, PriorPageResize } from './pageResize.js';
// The TYPE only, for the same reason and by the same spelling: `readPageGeometry`
// reaches `mupdfWriter.ts`, so it is on `@monstera/kernel/engine`. The shape is
// what main, the host and the contract all name, and it is erased.
export type { PageGeometry, PageGeometryReader, PageSize } from './pageGeometry.js';
export {
  type CaptureResult,
  type Checkpoint,
  CommandLog,
  type CommandPrior,
  type LogEntry,
  type LogEntryFor,
  type ReadonlyCommandLog,
} from './commandLog.js';
export {
  type ByteImageAccess,
  type CheckpointRestore,
  CommandBus,
  type CommandInputs,
  type Executed,
  type SnapshotWrite,
  type Undone,
  MissingWriterSessionError,
  StaleTargetError,
  UnregisteredWriterError,
  type WriterRegistry,
} from './commandBus.js';
// TYPES ONLY from the spec table. Its values — `commandSpecs`, `declaredSpecs`
// and `localMupdfExecution` — all reach `rotatePages.ts` → `mupdfWriter.ts`,
// so exporting any of them here would bind the native library in every importer
// of this barrel. They are on `@monstera/kernel/engine` (ADR-0026).
// `export type { … } from`, NOT `export { type … } from`. The second spelling
// elides the BINDINGS and keeps the STATEMENT — `tsc` emits
// `export {} from './commandSpecs.js'`, a side-effect re-export that loads the
// module and everything under it. Measured 2026-08-27: written the wrong way,
// this line alone kept the barrel at +41.4 MB after the whole split, because
// the native edge was in the re-export rather than in anything exported.
//
// The same mechanism as the `import { type X }` trap this repository has paid
// for twice, in a third spelling. `export type { … }` is erased entirely.
export type {
  CommandExecution,
  CommandSpec,
  CommandSpecs,
  DeclaredSpecs,
  KindsRoutedTo,
  RegisteredWriter,
  WriterBinding,
} from './commandSpecs.js';
export {
  type CommandDeclaration,
  type CommandDeclarations,
  type DeclaredCommands,
  type Invertibility,
  type Reproducibility,
  type WriterOf,
  type WriterOfRecord,
  type WriterRouting,
  declaredCommands,
  // THE PAGES A COMMAND CHANGES (ADR-0262), read once for execute, undo and redo.
  type PagesChanged,
  pagesChangedBy,
  pagesChangedByRecorded,
} from './commandDeclarations.js';
export {
  ENGINE_BARCODE_TEXT_MAX,
  ENGINE_BARCODES_MAX,
  ENGINE_GEOMETRY_MAX_PAGES,
  ENGINE_OPEN_KEYS_MAX,
  ENGINE_PATH_MAX_CHARS,
  ENGINE_SESSION_ID_MAX_CHARS,
  type EngineChannels,
  type EngineFailureCode,
  engineChannels,
} from './host/engineChannels.js';
export {
  type EngineHandlerParts,
  type HostAnnotationsReader,
  type HostAnnotationRecordsReader,
  type HostAnnotationWordsReader,
  type HostBarcodesReader,
  type HostContainmentProbe,
  type HostFilesystem,
  type HostDestinationsReader,
  type HostDuplicatesReader,
  type HostExtract,
  type HostFormPages,
  type HostButtonActionsReader,
  type HostFieldPropertiesReader,
  type HostFormImportPlanner,
  type HostFlatFieldsReader,
  type HostFormDataExport,
  type HostAnnotationDataExport,
  type HostAccessibilityCheck,
  type HostFontsReader,
  type HostDocumentInformationReader,
  type HostFormFieldsReader,
  type HostLayersReader,
  type HostPageMarksReader,
  type HostLinkAddressReader,
  type HostOcrReader,
  type HostPageImage,
  type HostPageFillsReader,
  type HostScanTablesReader,
  type HostPageAdjustmentReader,
  type HostPageRewriteReader,
  type HostTextClipsReader,
  type HostTextFacesReader,
  type HostBlockFacesReader,
  type HostPageLinksReader,
  type HostPageTextReader,
  type HostWordBoxesReader,
  type HostSession,
  type HostSessions,
  type HostSnapshot,
  createEngineHandlers,
} from './host/engineHandlers.js';
export {
  EngineDocumentLocked,
  EngineFormDataExportFailed,
  EngineAnnotationDataExportFailed,
  EngineOpenFailed,
  EnginePageImageFailed,
  EngineWordFailed,
  EngineSerialiseFailed,
  EngineSerialiseMismatch,
  type RemoteMupdfLifecycle,
  type SessionAreaSurface,
  AS_HELD,
  KEPT_FILE,
  KEPT_FILE_WHOLE,
  SAVED_FILE,
  type StagedAppend,
  type StagedCertification,
  type StagedMarks,
  type StagedOutline,
  type Staging,
  remoteMupdfLifecycle,
  takeAnnounced,
} from './host/remoteLifecycle.js';
// A SAVE REFUSED FOR ITS DEPTH, before it was attempted, whichever side of the pipe measured it (the owner's item 20).
export { SAVE_DEPTH_MAX, StructureTooDeep } from './saveDepth.js';
export { AppendRefused } from './appendRefused.js';
// THE ONE READ OF A HOST'S OUTPUT, held to its announced count before anything is read (CR-SEC-08): main's session
// areas are this, and the kernel's adapters take it through `takeAnnounced`.
export { copyAnnounced, readAnnounced, type WorkingFile } from './host/announcedOutput.js';
// A TYPE ONLY, for `FlatFieldCandidate`'s reason below: `pageImages.ts` binds the
// native library, and main names the request without ever rasterising.
export type { PageImageRequest } from './pageImages.js';
// A TYPE ONLY, which is what keeps it on this barrel: `flatFields.ts` binds the
// native library, and main reads its answers without ever calling it.
export type { FlatFieldCandidate } from './flatFields.js';
// A TYPE ONLY, for the reason above: `barcodeReader.ts` loads zxing-cpp's reader, which runs in
// the engine host and never in main (ADR-0076).
export type { FoundBarcode } from './barcodeReader.js';
export { contactCardFileText } from './contactCard.js';
// WHAT A CURVES COPY LOST (ADR-0282 Decision 4): the comparison main makes of two censuses. The module takes MuPDF's
// object model as a TYPE only, so nothing native is bound by this line; the census itself runs in the compose host.
export { type KeptLoss, lostBetween } from './keptCensus.js';
// VALUES AND TYPES WITH NO ENGINE: the check itself is on `@monstera/kernel/engine` (ADR-0078).
export {
  type AccessibilityRuleResult,
  type AccessibilityVerdict,
  HUMAN_CHECKS,
  MAX_REPORTED_PAGES,
} from './accessibilityRules.js';
// A VALUE, and pure geometry: the writer it serves stays behind `@monstera/kernel/barcode`.
export { barcodeRect } from './barcodePlacement.js';
// A TYPE ONLY, and for a sharper version of the reason above: `signatureRead.ts`
// imports `node-forge` at module scope, so a VALUE export from this barrel would
// put an ASN.1 parser into `main` — the one process invariant 25 keeps document
// parsing out of.
export type { Certification, ReadSignature, SignatureFacts } from './signatureRead.js';
// TYPES ONLY, and the rule is sharper here than for the line above:
// `ocrRecognise.ts` instantiates 2.8 MB of Tesseract on its first call, and the
// recognition itself runs in the engine host. Main composes the reader and passes
// the answers through, so it needs the shapes and nothing else.
export type {
  OcrRequest,
  RecognisedLine,
  RecognisedPage,
  RecognisedWord,
  RecognitionRequest,
} from './ocrRecognise.js';
// ON THE BARREL AS A VALUE, unlike the other two recognisers, and that IS the
// decision: this one executes in `main`, so main imports and calls it. It binds
// no engine — `fetch`, and `pageTransform` from shared — so `proof:kernelload`'s
// property is untouched (ADR-0052's 2026-09-12 addition).
export {
  AZURE_API_VERSION,
  AZURE_MAX_DOCUMENT_BYTES,
  AZURE_RASTER_SCALE,
  AzureRecognitionRefused,
  azureAcceptsBytes,
  type AzureCredentials,
  type AzureRefusal,
  type AzureRequest,
  readTablesThroughAzure,
  recogniseThroughAzure,
} from './ocrAzure.js';
// THE SECOND NETWORK RECOGNISER, on main's barrel for the first one's reason: it
// runs in `main`, imports no engine, and main's composition root calls it
// (ADR-0057).
export {
  CLAUDE_HIGH_RESOLUTION,
  CLAUDE_MAX_IMAGE_ENCODED_BYTES,
  CLAUDE_MAX_IMAGE_SIDE,
  CLAUDE_STANDARD_RESOLUTION,
  claudeImageLimits,
  encodedLength,
  type ClaudeCredentials,
  type ClaudeImageLimits,
  ClaudeRecognitionRefused,
  type ClaudeRefusal,
  type ClaudeRequest,
  claudeAcceptsBytes,
  claudeRasterScale,
  fitsClaudeImage,
  pngSize,
  readBandTablesThroughClaude,
  readTablesThroughClaude,
  recogniseThroughClaude,
} from './ocrClaude.js';
// A REGION TOO LARGE FOR CLAUDE, read in tiles and joined (ADR-0255): pure geometry and joins, no engine.
export {
  type BandTable,
  type Tile,
  joinBandTables,
  joinRecognised,
  squareTiles,
  tableBands,
  toDisplayed,
  toUserSpace,
} from './claudeTiles.js';
// A SERVICE'S TABLE (ADR-0086): the type main passes to the sheet writer, and the refusal a grid
// that contradicts itself raises.
export { type PlacedTables, type RecognisedTable, RecognisedTableRefused, placedTables } from './recognisedTables.js';
export {
  type ChatAnswer,
  type ChatImage,
  type ChatMessage,
  type ChatRefusal,
  type ChatRequest,
  streamChat,
  type WebSource,
} from './aiChat.js';
// A PAGE'S TRANSLATION (ADR-0097): the instruction, the request and the one reading of the answer.
export { readTranslation, translationInstruction, translationRequest } from './translation.js';
export {
  type AskFileListed,
  type AskManyDocument,
  type AskWindow,
  type ReadPageText,
  askFilesInstruction,
  askInstruction,
  askManyInstruction,
  askPairInstruction,
  askPictureInstruction,
  carriedWindow,
  pictureSent,
  type CommentLine,
  commentsWindow,
  readAskWindow,
} from './askWindow.js';
export {
  PROVIDERS_WITHOUT_A_LIST,
  type AiModelList,
  type AiModelRequest,
  type AiModelSource,
  listModels,
  unaskedList,
} from './aiModels.js';
export type { HostNotices, SessionAssets } from './host/remoteEngine.js';
export type { SessionsByWriter } from './engineSeam.js';
export { remoteMupdfWriter } from './host/remoteWriter.js';
// A TYPE, erased: what the next save of a session does, as the writer answers it (item 6 of the 29 September list).
export type { NextSave } from './mupdfWriter.js';
export type { RemoteMupdfWriter } from './host/remoteWriter.js';
// MAIN'S SIDE OF THE SECOND HOST, and it is on THIS barrel rather than behind
// `@monstera/kernel/pdfium` — which is the split ADR-0026 clause 2 is about, so
// the reason is worth stating. `remotePdfium.ts` and `pdfiumChannels.ts` name
// `pdfiumFfi.ts` in neither their imports nor their types: one builds messages
// and the other declares schemas, and the engine is at the far end of a pipe.
// The subpath exists to keep `koffi` out of main's graph, and nothing here loads
// it — `proof:kernelload` is what says so rather than this comment.
export {
  ENGINE_TEXT_OBJECTS_MAX,
  type PdfiumChannels,
  pdfiumChannels,
} from './host/pdfiumChannels.js';
// MAIN'S SIDE OF THE THIRD HOST, on this barrel for `pdfiumChannels`' reason:
// `composeChannels.ts` imports the contract and the shared host channels and
// nothing else, so it declares schemas and loads no parser. The composer itself
// is behind `@monstera/kernel/compose`, and `proof:kernelload` asserts this barrel
// never reaches it (ADR-0060).
export { type ComposeChannels, composeChannels } from './host/composeChannels.js';
// THE CATALOGUE HOST'S CHANNELS (ADR-0293), for the same reason: schemas and the shared host channels, no font read.
export { type CatalogueChannels, catalogueChannels } from './host/catalogueChannels.js';
// THE NAME ALONE, from a module that reaches no parser: `main` copies the file by it and never reads it.
export { isKeptCatalogueName, keptCatalogueName, unmadeCatalogueName } from './keptCatalogueName.js';
export {
  type PdfiumArea,
  type PdfiumInputKeeper,
  type PdfiumReadImage,
  type PdfiumTransfer,
  type WrittenImage,
  regeneratedBy,
  remotePdfiumPageContent,
  remotePdfiumPageObjects,
  remotePdfiumPageRuns,
  remotePdfiumRenderPage,
  remotePdfiumTextRuns,
  remotePdfiumTextRunsOfPages,
  remotePdfiumWriter,
} from './host/remotePdfium.js';
// A TYPE ONLY: the shape of `editTextOperators`' pre-read, which `main` resolves through the PDFium host (ADR-0176).
export type { PageRuns } from './operatorEdit.js';
// A TYPE ONLY, and spelt `export type` so nothing of `pageRewrite.ts`, which binds MuPDF, is emitted here.
export type { PageRewrite } from './pageRewrite.js';
// THE GROUPING, and it is on the BARREL rather than behind `pdfium.ts` because
// it binds no engine: it takes runs and answers blocks, and `proof:kernelload`'s
// rule is about what a specifier LOADS. Main is its one caller — the
// composition point that feeds `document.textBlocks` — which is what ADR-0049's
// *does its output reach any consumer other than the in-place editor?* is asked
// of (ADR-0096).
export {
  type BlockBox,
  type BlockableRun,
  type EditableBlock,
  type EditableLine,
  type GroupableRun,
  type RisenBlock,
  type FramedPlace,
  blockableOf,
  groupInFrames,
  groupIntoBlocks,
  groupIntoLines,
  inItsFrame,
  isUpright,
  settingOf,
  softEnds,
  withRises,
} from './textLines.js';
// THE REFUSAL, from a module that imports nothing, so main can name it without
// loading the engine that throws it (`signingRefusals.ts`' shape).
export {
  BlockUnchangedError,
  EditRefusedError,
  NothingToReplaceError,
  ReplaceMovesLineError,
  TextNotInPlaceError,
  TextNotWritableError,
} from './textEditRefusals.js';
export type { RegionRequest } from './pageSnapshot.js';
export {
  DuplicateRemoteSession,
  EngineCallFailed,
  EngineSessionGone,
  type RemoteSessions,
  type SessionArea,
  UnknownRemoteSession,
  createRemoteSessions,
  type BarcodeReport,
  type AccessibilityReportOnWire,
  remoteMupdfAccessibility,
  remoteMupdfAnnotations,
  remoteMupdfAnnotationRecords,
  remoteMupdfAnnotationWords,
  remoteMupdfBarcodes,
  remoteMupdfExecution,
  remoteMupdfGeometry,
  remoteMupdfDestinations,
  remoteMupdfDuplicateReport,
  remoteMupdfButtonActions,
  remoteMupdfFieldProperties,
  remoteMupdfFormImportPlan,
  remoteMupdfAnnotationImportPlan,
  type RemoteAnnotationImportPlanner,
  type RemoteFormImportPlanner,
  type RemoteImportPlan,
  remoteMupdfFlatFields,
  remoteMupdfFormFields,
  remoteMupdfFonts,
  remoteMupdfDocumentInformation,
  remoteMupdfPageMarks,
  remoteMupdfLayers,
  remoteMupdfLinkAddress,
  remoteMupdfSignatures,
  remoteMupdfSignaturesKept,
  remoteMupdfOcr,
  remoteMupdfPageFills,
  remoteMupdfScanTables,
  remoteMupdfPageAdjustment,
  remoteMupdfPageRewrite,
  remoteMupdfTextClips,
  remoteMupdfTextFaces,
  remoteMupdfBlockFaces,
  remoteMupdfPageLinks,
  remoteMupdfPageText,
  type RemotePageTextReader,
  remoteMupdfPageTextLayer,
  type RemotePageTextLayerReader,
  remoteMupdfWordBoxes,
} from './host/remoteEngine.js';
export type { PageWordBoxes } from './wordBoxes.js';
// PURE, and apart from `textFaces.ts`, which binds MuPDF (ADR-0256): `main` reads the answer without loading the engine.
export { type TextFaces, namedByDescriptor } from './textFaceRanges.js';
// PURE, and apart from `textClips.ts`, which binds MuPDF (ADR-0281): `main` hands the answer on without loading the engine.
export type { TextClipRanges } from './textClipRanges.js';
// PURE, and apart from `blockFaces.ts`, which binds MuPDF (ADR-0271 section 5): the read on open's shape and its runs.
export { type BlockFaceRun, type BlockFaces, type FaceChoice, blockFaceRunsOf, facesInOrder } from './blockFaceAnswer.js';
export { type CellFill, type PageFill, cellFillOf, withCellFills } from './cellFills.js';
export {
  type CanonicalPath,
  type FileIdentity,
  isSameDocument,
  readFileIdentity,
} from './documentIdentity.js';
// A protected document whose protection a pdf-lib command cannot write again (ADR-0220), from a module that imports
// nothing for the same reason.
export { ProtectionNotReproducible } from './protectionRefusal.js';
export {
  type SignatureAppearanceRefusal,
  SignatureAppearanceRefusedError,
  SignatureCredentialRefusedError,
  SignatureTooLargeError,
  type TimestampRefusal,
  TimestampRefusedError,
  TimestampUnreachableError,
} from './signingRefusals.js';
export {
  DocumentBusyError,
  StaleReadError,
  type DocumentContext,
  type BytesWriter,
  DocumentNotOpenError,
  type EngineSupervisor,
  DocumentService,
  type HeldDocument,
  documentNameOf,
  type DocumentTeardown,
  type IdentityReader,
  type OpenOutcome,
  type CommandWriter,
  type RangeOutcome,
  type RangeReader,
  type SaveWriter,
  type Versioned,
  type WriteTargetVerdict,
  type CopyTargetVerdict,
  type FileAccessProbe,
  saveWriteCause,
  sweepCheckpointDirectories,
} from './documentService.js';
export { readDocumentRange } from './documentRanges.js';
export {
  type AtomicWriteDone,
  type AtomicWriteFailure,
  type AtomicWriteSurface,
  RENAME_BACKOFF_MS,
  climbHeld,
  atomicWrite,
  isTransient,
} from './atomicWrite.js';
export { nodeFileSurface, siblingNames } from './fileSurface.js';
export {
  type BackupNote,
  type StoredBackup,
  backupFolderKey,
  backupFolderOf,
  clearBackups,
  copyStoredBackup,
  dataFolderNames,
  findByIdentityHint,
  listStoredBackups,
  storedBackupPath,
  writeBackupNote,
} from './backupFolder.js';
export {
  type DocumentFlush as StagedFlush,
  type StagedImage,
  placeStaged,
  stagedBytes,
  type SaveBackups,
  type SaveDependencies,
  type SaveFileNames,
  copyNames,
  type CopyOutcome,
  type CopyRefusal,
  copyRefusalOf,
  type DocumentCopyOutcome,
  type TooDeepToSave,
  type AppendNotTaken,
  type SaveOutcome,
  type WriteTargetCheck,
  type SplitOutcome,
  type SplitPart,
  saveDocument,
  writeDocumentCopy,
  writeDocumentSplit,
  writeStreamedDocument,
} from './savePipeline.js';
export { TOKEN_BYTES, type TokenBytesSource, cryptoBytes, mintToken } from './token.js';
export {
  PROBE_CODE_MAX_CHARS,
  PROBE_CODE_PATTERN,
  type ContainmentProbePaths,
  type ContainmentProbeRequest,
  type ContainmentReport,
  type ContainmentVerdict,
  type IntegrityReading,
  type JobLimitsReading,
  type NegativeTarget,
  type ProbeOutcome,
  type ProbeTarget,
  type ProcessContainmentVerdict,
  INTEGRITY_LOW,
  JOB_LIMIT_ACTIVE_PROCESS,
  JOB_LIMIT_KILL_ON_JOB_CLOSE,
  JOB_LIMIT_PROCESS_MEMORY,
  JOB_UI_RESTRICTIONS,
  JOB_UI_RESTRICTIONS_ALL,
  classifyContainment,
  classifyProcessContainment,
  outcomeForErrorCode,
  probeCode,
  probeContainment,
  probePath,
} from './host/containment.js';
export { ENGINE_UNLOADABLE_EXIT, LOADER_FAILURES, couldNotStart } from './engineStart.js';
export {
  type HostRuntime,
  type HostRuntimeOptions,
  type HostRuntimeTransport,
  type HostTermination,
  createHostRuntime,
} from './host/runtime.js';
export {
  type ClientFileAnswers,
  type HostCallDeadline,
  type HostClient,
  type HostClientOptions,
  HostConnectionLost,
  type HostEnding,
  RequestTooLarge,
  createHostClient,
} from './host/client.js';
// THE TEXT SUBSTRATE'S PURE HALF, on the main surface rather than `/engine`:
// parsing, searching and scoring import no engine and bind no native library,
// so a consumer that holds a `PageText` needs no reason to reach for `/engine`
// (ADR-0026). Reading one from a document does, and `readPageText` is there.
export { type TextLayer, type TextLayerLetters, type TextLayerLine, textLayerOf, withLetters } from './textLayer.js';
export { type OwnLayer, type PageKind, ownLayerOf, pageKindOf } from './pageKind.js';
export { countPageWords } from './wordCount.js';
export {
  type CellBorders,
  type DisplayedRect,
  type PageStructure,
  type PageTable,
  type PageTables,
  type PageText,
  type PageTextRead,
  type TableCell,
  type StructureNode,
  type TextBlock,
  type TextLine,
  PAGE_TEXT_READS,
  SEGMENTATION_RAW_ROLE,
  STEXT_OPTIONS,
  STEXT_OPTION_STRING,
  PAGE_TEXT_SCALE,
  linesOf,
  pageTextJsonOf,
  parsePageStructure,
  parsePageTables,
  parsePageText,
  plainTextOf,
  stextOptionsFor,
} from './textStructure.js';
// A SCANNED TABLE'S SHAPE (ADR-0233), apart from its reader, which loads the engine.
export { type ScanTable, type ScanTableLine, pageTablesOfScan, sawColumnRulings, withRuledTables } from './scanTableShape.js';
export { stepThatFits } from './optimizeFit.js';
export { type StructureOutline, structureOutlineOf } from './structureOutline.js';
// OFFICE EXPORTS (ADR-0072). Pure: strings in, zip chunks out, no engine.
export { type OoxmlPart, ooxmlPackage, xmlText } from './ooxmlPackage.js';
export { type WordMode, type WordPage, type WordPictureDrawer, baseFontName, wordDocumentParts } from './wordDocument.js';
export {
  type EditablePage,
  type ExactPage,
  type PresentationPage,
  fittedPicture,
  pictureScale,
  presentationParts,
  slideSize,
} from './presentationDocument.js';
// THE EDITABLE POWERPOINT EXPORT (ADR-0210). Pure: a page's content in, slide objects and PresentationML out.
export type { ContentBounds, ContentRun, PageContent } from './presentationContent.js';
export type { EmbeddedSource, ResolvedSlide } from './editableSlide.js';
export {
  type EditableSlide,
  type FallbackReason,
  type PictureSource,
  type SlideBuild,
  type SlidePicture,
  buildSlide,
  isRecognisedScan,
  regionOfFrame,
} from './slideModel.js';
export { type PictureResolvers, type Raster, cutFromRaster, resolveSlide } from './slideResolve.js';
export { rasterScale } from './rasterScale.js';
export {
  type CellValue,
  type ReviewCell,
  type ReviewGrid,
  type SheetLayout,
  type SpreadsheetPage,
  type TableEdit,
  MAX_CELL_STYLES,
  MAX_SHEET_ROWS,
  NoTablesToWrite,
  SHEET_LAYOUTS,
  cellText,
  cellValue,
  columnName,
  editsFit,
  reviewGridOf,
  spreadsheetParts,
} from './spreadsheetDocument.js';
export { type TextAccuracy, scoreAgainstTruth } from './textAccuracy.js';
// THE TYPES ONLY, for the reason above: a shape a consumer holds needs no
// engine, and `readPageLinks` — which does — stays behind `/engine`.
export type { LinkAddress, LinkBounds, ListedPageLinks, PageLink } from './pageLinks.js';
export type { Destination, ListedDestinations } from './destinations.js';
// TYPE ONLY, for the reason above. `readAnnotations` reaches MuPDF and is on
// `@monstera/kernel/engine`; the listed shape is a plain object.
export type { AnnotationKindName, ListedAnnotation } from './pageAnnotations.js';
// TYPE ONLY, for `ListedAnnotation`'s reason: `readFormFields` reaches MuPDF
// and is on `@monstera/kernel/engine`; the listed shape is a plain object.
export type { ListedField } from './formFields.js';
export type { Layer, ListedLayers, PriorLayerVisibility } from './layers.js';
export type { DocumentFontName, ListedDocumentFonts } from './documentFonts.js';
// TYPE ONLY. `findDuplicatePages` itself is on `@monstera/kernel/engine` with
// every other value that binds the native library (ADR-0026); the group shape
// is a plain object and a consumer naming it must not pull MuPDF in.
export type { DuplicatePageGroup } from './pageDuplicates.js';
export { type SearchOptions, type TextMatch, findInPages, lineOf } from './textSearch.js';
// A VALUE, from this barrel, and it is the first adapter that may be
// ([ADR-0039](../../../docs/DECISIONS/0039-a-byte-image-writer-round-trips-the-live-session.md)).
// The rule this file states about `mupdfWriter` — *every value whose module
// graph binds a native library lives behind `@monstera/kernel/engine`* — is
// satisfied rather than excepted: `pdfLibWriter.ts` imports `@cantoo/pdf-lib`,
// which is pure JavaScript, and nothing on its path reaches MuPDF or PDFium.
//
// So the check to run before adding anything beside this is the same one:
// follow the new module's imports and confirm none of them binds native code.
export {
  type PdfLibCommand,
  type PdfLibHost,
  applyPdfLibImage,
  hostedPdfLibExecution,
  pdfLibWriter,
} from './pdfLibWriter.js';
// ON THE MAIN BARREL, because the composition root registers it: the signing writer's execution, whose placeholder is
// prepared in the MuPDF host and whose signature is made in `main` (ADR-0148). Until 2026-09-13 the signer was exported
// nowhere a composition could reach, and the root registered none — so signing, certifying and visible signatures were
// refused as an unregistered writer in the running application while every test that built its own bus passed.
export { NO_TIMESTAMPS, signpdfExecutionWith } from './documentSign.js';
export { allowedByCertification, breaksSignatures } from './signatureKeeping.js';
export type { RequestTimestamp, SignatureHost } from './documentSign.js';
export type { PlaceholderRequest, PreparedSignature } from './signatureHole.js';
export { serialiseIntoFile } from './checkpointFile.js';
// ON THE BARREL because it is a pdf-lib command and binds nothing native (the page stamps were the first such, until
// ADR-0235 moved them to the MuPDF writer and behind `@monstera/kernel/engine`). The other three form commands route to
// MuPDF and live behind
// `@monstera/kernel/engine`. The import check this file states holds —
// `formFieldCreate.ts` reaches `@cantoo/pdf-lib`, the contract, `@monstera/shared`
// and `pdfLibSession.ts`, and none of those binds native code.
export {
  applyCreateFormField,
  captureCreateFormField,
  invertCreateFormField,
} from './formFieldCreate.js';
// THE THREE THAT CHANGE A FIELD THAT EXISTS (ADR-0193), on the barrel for the same check: `formFieldEdit.ts` reaches
// `@cantoo/pdf-lib`, `formFieldCreate.ts`, the pure grammar in `fieldActions.ts` and `pageScope.ts`, and none of them
// binds native code. Its reader, `formFieldRead.ts`, does and is behind `@monstera/kernel/engine`.
export { FieldEditRefusedError, type FieldEditRefusal } from './fieldEditRefusal.js';
export {
  applyDuplicateFormField,
  applyEditFormFields,
  applySetTabOrder,
  captureFieldEdit,
  invertFieldEdit,
} from './formFieldEdit.js';
// ON THE BARREL for the same check: `ocrTextLayer.ts` reaches `@cantoo/pdf-lib` and `pdfLibSession.ts`, and its
// recognition input is a TYPE import, erased — the engine that recognises is not loaded by writing the layer. The
// byte-image cost measurement is its reader here (`scripts/perf/byteImageCost.mjs`).
export { applyOcrPage } from './ocrTextLayer.js';
export {
  BACKGROUND_MARKER,
  applySetPageBackground,
  captureSetPageBackground,
  invertSetPageBackground,
} from './pageBackground.js';
// THE PIXEL RULE AND THE DECODER'S REFUSAL ON THE BARREL, so `main` can answer Insert
// image's refusals by their class. `imageDimensions.ts` imports only the contract.
export { ImageDecodeRefused, PngPixelsRefused, checkPngPixels } from './imageDimensions.js';
// ON THE BARREL and not the `/engine` subpath, for `watermarkPages`' reason:
// this routes to pdf-lib, and nothing routed to pdf-lib may sit behind the subpath
// that binds the native library (ADR-0039). The import check that names holds:
// `pageToc.ts` imports `@cantoo/pdf-lib` and the contract,
// and nothing on that path reaches MuPDF or PDFium.
export {
  applyGenerateToc,
  captureGenerateToc,
  fit,
  invertGenerateToc,
  rowsPerPage,
  shownPageNumber,
  tocPageCount,
} from './pageToc.js';
export { type PageScope, pagesOf } from './pageScope.js';
// ON THE BARREL, and it binds no engine: `node:crypto`, `node:fs`,
// `node:stream` and `fetch`. Its caller is `main`, which imports this file, and
// `proof:kernelload` measures what that import loads rather than trusting this
// comment.
export {
  DownloadRefused,
  type DownloadRefusal,
  type VerifiedDownload,
  downloadVerified,
  readWithin,
  receivedByteMeter,
} from './verifiedDownload.js';
// ON THE MAIN BARREL for `verifiedDownload.ts`' reason: `node:https`, `node:dns`,
// `node:net` and the received-byte meter are all it reaches (ADR-0061).
export {
  type GuardedFetchParts,
  type HopResponse,
  type HopTransport,
  MAX_URL_REDIRECTS,
  PDF_PREFIX_BYTES,
  type Resolve,
  URL_IDLE_MS,
  UrlFetchRefused,
  type UrlRefusal,
  addressBlocked,
  checkedUrl,
  fetchGuardedPdf,
  guardedLookup,
  pdfBody,
  type PostBody,
  POST_CHUNK_BYTES,
  type PostTransport,
  postBodyOf,
  postGuarded,
  writeInParts,
} from './guardedFetch.js';
export {
  CLOUD_PROVIDERS,
  type CloudClient,
  type CloudFileVersion,
  type CloudProviderSpec,
  CloudStorageRefused,
  type CloudStorageRefusalReason,
  type CloudTokens,
  MAX_SIMPLE_UPLOAD_BYTES,
  type PdfSource,
  pdfSourceOf,
  cloudAuthorizationUrl,
  createCloudPdf,
  describeCloudFile,
  downloadHostDeclared,
  exchangeCloudCode,
  fetchCloudPdf,
  listCloudPdfs,
  pickedFileId,
  refreshCloudTokens,
  replaceCloudPdf,
} from './cloudStorage.js';
// ON THE MAIN BARREL: `node:crypto`, the contract's types and `readWithin` are all
// it reaches, so nothing native enters the graph of the composition root that
// imports this (ADR-0059).
export {
  authorizationUrl,
  completedDocument,
  sendingAccount,
  DOCUSIGN_ACCOUNT_HOSTS,
  DOCUSIGN_REST_DOMAIN,
  DOCUSIGN_SCOPE,
  DOCUSIGN_REDIRECT_PORTS,
  type DocusignAccount,
  type DocusignRefusal,
  DocusignRefused,
  type DocusignSigner,
  type DocusignTokens,
  envelopeStatus,
  exchangeCode,
  oauthState,
  pkcePair,
  type PkcePair,
  refreshTokens,
  sendEnvelope,
  ENVELOPE_READ_BYTES,
  envelopeBody,
  type EnvelopeTerms,
} from './docusign.js';
