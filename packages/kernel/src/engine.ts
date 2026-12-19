export { accessFor, mupdfWriter, signaturesKeptBySave, withDocument } from './mupdfWriter.js';
// WHAT MAIN'S LANE ASKS before a command and a save (ADR-0291): the writer's answer and the certification, as the host
// binds it, for an in-process proof of the lane.
export { readSignatures, signatureFacts } from './signatureRead.js';
// WHAT THE WRITER'S `open` THROWS for a file that needs a password, beside the writer, so an in-process caller tells it
// apart by its class as the host's caller tells `EngineDocumentLocked`.
export { DocumentLocked } from './engineSeam.js';
// HOW A COPY IS OPENED AS THE DOCUMENT STANDS (ADR-0171 Decision 8): the host's rule, for an in-process proof of it.
export { openCopy } from './openCopy.js';
export {
  applyRotatePages,
  captureRotatePages,
  invertRotatePages,
  snapRotation,
} from './rotatePages.js';
export { commandSpecs, declaredSpecs, localMupdfExecution } from './commandSpecs.js';
export { readPageGeometry } from './pageGeometry.js';
export { readPageText, readPageTextJson, readPageTextWithLetters, type PageTextResult } from './pageText.js';
export { readPageAdjustment } from './pageAdjustment.js';
// THE PAGE STAMPS, the MuPDF writer's since ADR-0235, so they bind the native engine and live here rather than on the barrel.
export {
  applyRestyleWatermarkPicture,
  applyWatermarkPages,
  applyWatermarkPicture,
  captureRestyleWatermarkPicture,
  captureWatermarkPages,
  captureWatermarkPicture,
  invertRestyleWatermarkPicture,
  invertWatermarkPages,
  invertWatermarkPicture,
} from './pageWatermark.js';
export {
  applyBatesNumberPages,
  applyHeaderFooterPages,
  batesIdentifier,
  captureBatesNumberPages,
  captureHeaderFooterPages,
  invertBatesNumberPages,
  invertHeaderFooterPages,
  resolveStampTokens,
} from './pageStamp.js';
// THEIR MARKS, found and removed (ADR-0246), beside them for the same reason.
export {
  applyRemovePageMarks,
  captureRemovePageMarks,
  invertRemovePageMarks,
  readPageMarks,
  readPageMarksOf,
  type PageMarks,
} from './pageMarks.js';
export { readPageFills } from './pageFills.js';
export { readPageRewrite } from './pageRewrite.js';
export { readPageWordBoxes } from './wordBoxes.js';
export {
  applyAddLink,
  captureAddLink,
  invertAddLink,
  applySetLinkOutline,
  captureSetLinkOutline,
  invertSetLinkOutline,
  applyEditLink,
  captureEditLink,
  invertEditLink,
  readLinkAddress,
  readPageLinks,
  type LinkAddress,
  type ListedPageLinks,
  type PageLink,
  type LinkBounds,
} from './pageLinks.js';
export { readDestinations, type Destination, type ListedDestinations } from './destinations.js';
export {
  applyImportPageAsLayer,
  applySetLayerVisibility,
  captureImportPageAsLayer,
  captureSetLayerVisibility,
  invertImportPageAsLayer,
  invertSetLayerVisibility,
  readLayers,
  type Layer,
  type ListedLayers,
} from './layers.js';
export { readDocumentFonts } from './documentFonts.js';
export {
  applySetDocumentInformation,
  captureSetDocumentInformation,
  invertSetDocumentInformation,
  readDocumentInformation,
} from './documentInformation.js';
export {
  applyDeletePages,
  applyDuplicatePage,
  applyMovePage,
  captureDeletePages,
  captureDuplicatePage,
  captureMovePage,
  invertDeletePages,
  invertDuplicatePage,
  invertMovePage,
  applySwapPages,
  captureSwapPages,
  invertSwapPages,
  applyInsertBlankPage,
  captureInsertBlankPage,
  invertInsertBlankPage,
  type PriorPageInsert,
  keptPermutation,
  movePermutation,
  swapPermutation,
  remapPageIndex,
  remapPageIndexAfterDelete,
  type PriorPageCopy,
  type PriorPageOrder,
  type PriorPageSwap,
} from './pageOrder.js';
export {
  applyCropPages,
  captureCropPages,
  invertCropPages,
  type PriorPageCrop,
} from './pageCrop.js';
export {
  applySetPageTransition,
  captureSetPageTransition,
  invertSetPageTransition,
} from './pageTransition.js';
export { applyResizePages, captureResizePages, invertResizePages } from './pageResize.js';
export { applyDeskewPages, captureDeskewPages, invertDeskewPages } from './pageDeskew.js';
// BEHIND THE SUBPATH, and this one must be: `pageEnhance.ts` value-imports `mupdf`
// for `Image`, `Pixmap` and `ColorSpace`, so reaching it from `main` would bind the
// native library (ADR-0026, invariant 20).
export {
  applyEnhancePages,
  captureEnhancePages,
  enhancedPages,
  invertEnhancePages,
} from './pageEnhance.js';
// `pageEnhance.ts`' neighbour and its reason: MuPDF decodes and rewrites the image.
export {
  applyStraightenScans,
  captureStraightenScans,
  invertStraightenScans,
  straightenedPages,
} from './pageScan.js';
// ON THIS SUBPATH RATHER THAN THE BARREL, and the reason is the opposite of the
// one the note below gives for its neighbours: `ocrTextLayer.ts` reaches only
// `@cantoo/pdf-lib`, so nothing about the module binds a native library — but
// nothing in `main` calls these either. The routing table does, and it is here.
export { applyOcrPage, captureOcrPage, invertOcrPage } from './ocrTextLayer.js';
// BEHIND THE SUBPATH, unlike `generateToc`'s three next door on the barrel, and
// the split is ADR-0039's: this routes to MuPDF, so importing it binds the
// native library and it must not be reachable from `main` (ADR-0026,
// invariant 20).
export {
  applyMergeDocument,
  applyReplacePage,
  captureMergeDocument,
  captureReplacePage,
  invertMergeDocument,
  invertReplacePage,
} from './pageMerge.js';
export {
  applyAddAnnotation,
  applyPlaceAnnotation,
  applyPlaceImage,
  capturePlaceImage,
  invertPlaceImage,
  applyPlaceSignatureMark,
  applyPlaceSignaturePicture,
  capturePlaceSignature,
  invertPlaceSignature,
  applyStyleAnnotation,
  captureStyleAnnotation,
  invertStyleAnnotation,
  applyEditAnnotationText,
  captureEditAnnotationText,
  invertEditAnnotationText,
  applySetAnnotationAuthor,
  captureSetAnnotationAuthor,
  invertSetAnnotationAuthor,
  applyReplyToAnnotation,
  captureReplyToAnnotation,
  invertReplyToAnnotation,
  applyRemoveAnnotation,
  captureAddAnnotation,
  capturePlaceAnnotation,
  captureRemoveAnnotation,
  applyReshapeAnnotation,
  captureReshapeAnnotation,
  invertReshapeAnnotation,
  invertAddAnnotation,
  invertPlaceAnnotation,
  invertRemoveAnnotation,
  readAnnotationWords,
  readAnnotations,
} from './pageAnnotations.js';
export {
  applyDeleteFormFields,
  applyFillFormField,
  applyFlattenFormFields,
  applyResetForm,
  applyResetWholeForm,
  captureDeleteFormFields,
  captureFillFormField,
  captureFlattenFormFields,
  captureResetForm,
  captureResetWholeForm,
  invertDeleteFormFields,
  invertFillFormField,
  invertFlattenFormFields,
  invertResetForm,
  invertResetWholeForm,
  applyShowHideFields,
  captureShowHideFields,
  invertShowHideFields,
  readFormFields,
} from './formFields.js';
export {
  applySetDocumentProtection,
  captureSetDocumentProtection,
  invertSetDocumentProtection,
  permissionBits,
  protectionOptions,
} from './documentProtection.js';
export {
  applyApplyRedactionMark,
  applyApplyRedactions,
  applyMarkMatchesForRedaction,
  captureApplyRedactions,
  captureMarkMatchesForRedaction,
  invertApplyRedactions,
  invertMarkMatchesForRedaction,
} from './pageRedact.js';
export {
  activeContentIn,
  applySanitizeDocument,
  captureSanitizeDocument,
  invertSanitizeDocument,
} from './documentSanitize.js';
// SIGNING BINDS NO NATIVE LIBRARY — it is pdf-lib and `@signpdf`, both plain JavaScript. Its spec's apply, capture and
// placeholder are exported here beside their siblings; the execution the composition root registers,
// `signpdfExecutionWith`, is on the main barrel, which is how main reaches it (ADR-0148).
export { captureSignDocument, invertSignDocument } from './documentSign.js';
export { applySignDocument, signDocumentWith } from './signpdfWriter.js';
export { prepareSignature, withSignaturePlaceholder } from './signaturePlaceholder.js';
export {
  applyImportFormData,
  captureImportFormData,
  type ExportedField,
  type ImportedField,
  invertImportFormData,
  NoMatchingFieldsError,
  parseFormData,
  UnreadableFormDataError,
  UnrepresentableFormDataError,
  readFormData,
  serialiseFormData,
} from './formData.js';
export {
  applyImportAnnotations,
  captureImportAnnotations,
  copyAnnotationData,
  invertImportAnnotations,
  type InterchangeAnnotation,
  parseAnnotationData,
  readInterchangeAnnotations,
  serialiseAnnotationData,
} from './annotationInterchange.js';
export {
  detectFlatFields,
  type FlatFieldCandidate,
  MAX_FLAT_CANDIDATES,
} from './flatFields.js';
export { readButtonActions, readFieldProperties } from './formFieldRead.js';
export { type ImportReport, readFormImportPlan } from './formData.js';
export { applyEditTextOperators, captureEditTextOperators, invertEditTextOperators } from './textOperatorEdit.js';
export { applyEditDrawnObject, captureEditDrawnObject, invertEditDrawnObject } from './drawnObjectEdit.js';
export {
  NamelessFieldError,
  readXfdf,
  type XfdfField,
  XfdfDoctypeError,
  XfdfRefusedError,
  XfdfTooDeepError,
} from './xfdfReader.js';
export { findDuplicatePages } from './pageDuplicates.js';
export { readPageBarcodes } from './barcodeReader.js';
export { checkAccessibility } from './accessibilityCheck.js';
export { extractPages } from './pageExtract.js';
export { type PageImageRequest, rasterisePageImage } from './pageImages.js';
export { composeWordDocument, drawPagePictures } from './wordPictures.js';
export {
  MAX_SNAPSHOT_PIXELS,
  MAX_SNAPSHOT_SCALE,
  MIN_SNAPSHOT_SCALE,
  type RegionRequest,
  snapshotRegion,
} from './pageSnapshot.js';
export { localMupdfWriter, localPdfLibWriter, localSignpdfWriter, localSignpdfWriterWith } from './localEngine.js';

/**
 * `@monstera/kernel/engine` — everything whose import binds a native library
 * ([ADR-0026](../../../docs/DECISIONS/0026-a-declaration-is-not-an-implementation.md)).
 *
 * ## What this entry point is for
 *
 * `packages/kernel`'s main surface may not export a value whose module graph
 * binds native code, so that importing `@monstera/kernel` cannot load MuPDF.
 * That is invariant 20 expressed as a property of the module graph rather than
 * as a rule about where people put `import` statements — measured 2026-08-27,
 * the barrel cost **+41.7 MB** over a bare Node process against **+46.0 MB**
 * for the adapter itself, which is the barrel loading it.
 *
 * Everything here is still perfectly legitimate to import. The difference is
 * that importing it is now a **decision with a name on it**: the engine host's
 * entry says `/engine`, and there is no longer a route by which a module that
 * wanted routing metadata ends up with a native library.
 *
 * ## Why a subpath and not a rule
 *
 * The rule already existed and had failed. The same exposure reached `main`'s
 * measured baseline through `import { type X } from './documentCommands.js'`,
 * whose emitted form under `verbatimModuleSyntax` is `import {}` — a
 * side-effect import — **in a file whose own header documents that trap, one
 * commit after it was written**. A rule an author must recall while composing
 * an import is not a mechanism.
 *
 * ## Who may import this
 *
 * The process that runs the engine. Today that is the engine host
 * (`host/hostEntry.ts`, which reaches its modules by relative path from inside
 * this package) and the tests that still exercise a local engine in `main` —
 * the pre-host arrangement. **Those tests naming `/engine` is the point rather
 * than a workaround:** invariant 20 says `main` must not parse, so `main`'s own
 * tests reaching for the adapter is exactly the thing that should have to say
 * so out loud.
 *
 * ## What this file may NOT become
 *
 * A second barrel. It re-exports and declares nothing, so there is no
 * temptation to put a helper here "since it is engine-related" — the moment it
 * holds a definition, it is a module with two jobs and the next reader has to
 * work out which imports are safe.
 */
