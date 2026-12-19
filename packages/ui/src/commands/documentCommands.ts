import {
  type AnnotationRect,
  type AnnotationStamp,
  type BlockFormatting,
  type ChannelResult,
  type Channels,
  type ContractClient,
  DOCUMENT_CLOSED_HERE,
  type DispatchableCommand,
  type DocumentClosedHere,
  type FailureOf,
  type FormDataFormat,
  type FormDataImportFormat,
  type FormFieldHandle,
  type OptimizeTarget,
  type PageInsert,
  type PageMarkKind,
  type PageMarksRead,
  type PageSet,
  type SaveWriteCause,
  type RenderableCommand,
  type RequestedSignatureMark,
  type SignaturePlacement,
  MAX_TOC_ENTRIES,
  MAX_TOC_TITLE_CHARACTERS,
  type OutlineEntry,
  MAX_BLOCK_FACE_RUNS,
  blockEditOf,
  pageSetOf,
  type CommandWalk,
  targetVersionOf,
  walkKeptBy,
  walkNamedBy,
  withPageRuns,
  withStamp,
  withTargetVersion,
  type FormPath,
} from '@monstera/contract';
import {
  type DocId,
  type DocVersion,
  type Failure,
  type FileHandle,
  type MessageKey,
  lineText,
  paragraphsOfLines,
} from '@monstera/shared';

import type { z } from 'zod';

import { isFormatted } from '../textFormatting.js';
import { type PagePlans, inverseOf, pageOpOf } from '../pagePlan.js';
import { findFocus } from '../findFocus.js';
import { BATES_NUMBER_DIALOG_ID } from '../dialogs/batesNumber.js';
import type { AnnotationSelection } from '../annotations/selectTool.js';
import { BATES_NUMBER_RESULT, BATES_NUMBER_SETTINGS, type BatesNumberAnswer } from '../dialogs/batesNumberResult.js';
import { COMMAND_PROBLEM_DIALOG, COMMAND_PROBLEM_DIALOG_ID } from '../dialogs/commandProblem.js';
import { fileTooLargeProblem } from '../dialogs/fileTooLarge.js';
import { editorHoldsWords, leaveOpenEditor } from '../editorKit/openEditor.js';
import type { CommandProblem } from '../dialogs/problemMessages.js';
import { CROP_PAGES_DIALOG_ID } from '../dialogs/cropPages.js';
import { PROTECT_DOCUMENT_DIALOG_ID } from '../dialogs/protectDocument.js';
import type { ProtectDocumentAnswer } from '../dialogs/protectDocument.js';
import type { DocumentKeys } from '../documentKeys.js';
import {
  APPLY_REDACTIONS_DIALOG_ID,
  type ApplyRedactionsAnswer,
  applyRedactionsDefaults,
} from '../dialogs/applyRedactions.js';
import { REDACT_MATCHES_DIALOG_ID } from '../dialogs/redactMatches.js';
import type { RedactMatchesAnswer } from '../dialogs/redactMatches.js';
import { SANITIZE_DOCUMENT_DIALOG_ID } from '../dialogs/sanitizeDocument.js';
import type { SanitizeDocumentAnswer } from '../dialogs/sanitizeDocument.js';
import { SIGN_DOCUMENT_DIALOG_ID } from '../dialogs/signDocument.js';
import type { KeptSignature, SignDocumentAnswer, SignDocumentAnswers } from '../dialogs/signDocument.js';
import { SIGNATURE_PROBLEM_DIALOG_ID } from '../dialogs/signatureProblem.js';
import { chosenOfKept, requestedMarkOf } from './signatureMarks.js';
import { BLOB_URLS, type LibraryPageDeps, keepPicture, keptEntries } from './stampLibrary.js';
import { SIGN_PROBLEM_DIALOG_ID } from '../dialogs/signProblem.js';
import { DOCUSIGN_NOTICE_DIALOG_ID } from '../dialogs/docusignNotice.js';
import { DOCUSIGN_SEND_DIALOG_ID } from '../dialogs/docusignSend.js';
import type { DocusignSendAnswer } from '../dialogs/docusignSend.js';
import { SIGNATURES_DIALOG_ID, SIGNATURES_RESULT, SIGNATURES_SHOWN } from '../dialogs/signatures.js';
import type { CropPagesAnswer } from '../dialogs/cropPagesResult.js';
import { DELETE_PAGES_DIALOG_ID } from '../dialogs/deletePages.js';
import type { DeletePagesAnswer } from '../dialogs/deletePagesResult.js';
import { DUPLICATE_PAGES_DIALOG_ID } from '../dialogs/duplicatePages.js';
import { GENERATE_TOC_DIALOG_ID, GENERATE_TOC_RESULT } from '../dialogs/generateToc.js';
import { HEADER_FOOTER_DIALOG_ID } from '../dialogs/headerFooter.js';
import { HEADER_FOOTER_RESULT, HEADER_FOOTER_SETTINGS, type HeaderFooterAnswer } from '../dialogs/headerFooterResult.js';
import { PAGE_MARKS_NOTICE_DIALOG_ID } from '../dialogs/pageMarksNotice.js';
import type { DuplicatePagesAnswer } from '../dialogs/duplicatePagesResult.js';
import type { Spot } from '../accessibility/view.js';
import { FLAT_FIELDS_DIALOG_ID } from '../dialogs/flatFields.js';
import { FLAT_FIELDS_RESULT, type FlatFieldsAnswer } from '../dialogs/flatFieldsResult.js';
import type { DialogReports } from '../registries/dialogs.js';
import { BOXED_CHARACTERS_DIALOG_ID } from '../dialogs/boxedCharacters.js';
import { PAGES_LEFT_DIALOG_ID } from '../dialogs/pagesLeft.js';
import { UNSEALED_COPIES_DIALOG_ID } from '../dialogs/unsealedCopies.js';
import { OUT_OF_MEMORY_DIALOG, OUT_OF_MEMORY_DIALOG_ID, OUT_OF_MEMORY_RESULT } from '../dialogs/outOfMemory.js';
import { HISTORY_TRIMMED_DIALOG_ID } from '../dialogs/historyTrimmed.js';
import { IMPORT_FORM_DATA_PROBLEM_DIALOG_ID } from '../dialogs/importFormDataProblem.js';
import { IMPORT_FORM_DATA_RESULT_DIALOG_ID } from '../dialogs/importFormDataResult.js';
import { INSERT_IMAGE_PROBLEM_DIALOG_ID } from '../dialogs/insertImageProblem.js';
import { INSERT_BLANK_PAGE_DIALOG_ID } from '../dialogs/insertBlankPage.js';
import type { InsertBlankPageAnswer } from '../dialogs/insertBlankPageResult.js';
import { EXTRACT_PAGES_DIALOG_ID } from '../dialogs/extractPages.js';
import type { ExtractPagesAnswer } from '../dialogs/extractPagesResult.js';
import { INSERT_FROM_PDF_DIALOG_ID } from '../dialogs/insertFromPdf.js';
import { INSERT_FROM_PDF_RESULT } from '../dialogs/insertFromPdfResult.js';
import { MERGE_DOCUMENT_DIALOG_ID } from '../dialogs/mergeDocument.js';
import { MERGE_DOCUMENT_RESULT } from '../dialogs/mergeDocumentResult.js';
import { REPLACE_PAGE_DIALOG_ID } from '../dialogs/replacePage.js';
import { IMPORT_PAGE_AS_LAYER_DIALOG_ID } from '../dialogs/importPageAsLayer.js';
import { IMPORT_PAGE_AS_LAYER_RESULT } from '../dialogs/importPageAsLayerResult.js';
import { SPLIT_DOCUMENT_DIALOG_ID } from '../dialogs/splitDocument.js';
import type { SplitDocumentAnswer } from '../dialogs/splitDocumentResult.js';
import { EXPORT_PAGE_IMAGES_DIALOG_ID } from '../dialogs/exportPageImages.js';
import type { ExportPageImagesAnswer } from '../dialogs/exportPageImagesResult.js';
import { EXPORT_EXCEL_DIALOG_ID, type ExportExcelAnswer } from '../dialogs/exportExcel.js';
import { SERVICE_REFUSED_DIALOG_ID } from '../dialogs/serviceRefused.js';
import { OPTIMIZE_DIALOG_ID, type OptimizeAnswer } from '../dialogs/optimize.js';
import type { TrackTask } from '../runningTask.js';
import { withWorkProgress } from './workProgress.js';
import { PDFA_LEVEL_DIALOG_ID, PDFA_LEVEL_OF, PDFA_LEVEL_RESULT } from '../dialogs/pdfaLevel.js';
import { fontListOf } from '../fontList.js';
import { PDFA_REMOVALS_DIALOG_ID } from '../dialogs/pdfaRemovals.js';
import {
  CURVES_RESULT_DIALOG_ID,
  CURVES_RESULT_RESULT,
  TEXT_TO_CURVES_DIALOG_ID,
  TEXT_TO_CURVES_RESULT,
} from '../dialogs/textToCurves.js';
import { DOCUMENT_PROPERTIES_DIALOG_ID, DOCUMENT_PROPERTIES_RESULT } from '../dialogs/documentProperties.js';
import { OCR_OUTCOME_DIALOG_ID, type RecognisedWalk } from '../dialogs/ocrOutcome.js';
import type { ScanReader } from '../dialogs/scanReader.js';
import { PRINT_DIALOG_ID, type PrintAnswer } from '../dialogs/print.js';
import { PRINT_QUALITY_DPI, PRINT_QUALITY_SETTING } from '../settings/rendering.js';
import { SMALLER_COPY_SIZE_SETTING } from '../settings/saving.js';
import { pdfjsPageOf } from '../pageNumbering.js';
import { EXPORT_WORD_DIALOG_ID, type ExportWordAnswer } from '../dialogs/exportWord.js';
import {
  EXPORT_POWERPOINT_DIALOG_ID,
  type ExportPowerPointAnswer,
  POWERPOINT_OUTCOME_DIALOG_ID,
} from '../dialogs/exportPowerPoint.js';
import {
  EXPORT_LAYOUT_TEXT_DIALOG_ID,
  EXPORT_TEXT_DIALOG_ID,
  type ExportPagesAnswer,
} from '../dialogs/exportPages.js';
import type { PageRangeStart } from '../dialogs/PageRangeChoice.js';
import { REPLACE_PAGE_RESULT } from '../dialogs/replacePageResult.js';
import { type SourceCommandDeps, askAboutSource } from './sourceDocuments.js';
import { PAGE_TRANSITION_DIALOG_ID } from '../dialogs/pageTransition.js';
import type { PageTransitionAnswer } from '../dialogs/pageTransitionResult.js';
import { RESIZE_PAGES_DIALOG_ID } from '../dialogs/resizePages.js';
import type { ResizePagesAnswer } from '../dialogs/resizePagesResult.js';
import { HELD_COPIES_DIALOG_ID, HELD_COPIES_RESULT } from '../dialogs/heldCopies.js';
import { KEPT_BACKUPS_DIALOG_ID } from '../dialogs/keptBackups.js';
import { SAVE_PROBLEM_DIALOG_ID } from '../dialogs/saveProblem.js';
import { SAVE_TOO_DEEP_DIALOG_ID, SAVE_TOO_DEEP_RESULT } from '../dialogs/saveTooDeep.js';
import { APPEND_REFUSED_DIALOG_ID, APPEND_REFUSED_RESULT, type AppendRefusedAnswer } from '../dialogs/appendRefused.js';
import { SIGNATURE_BREAK_DIALOG_ID, SIGNATURE_BREAK_RESULT } from '../dialogs/signatureBreak.js';
import { FLATTEN_FORM_DIALOG_ID, FLATTEN_FORM_RESULT } from '../dialogs/flattenForm.js';
import { RESET_FORM_DIALOG_ID, RESET_FORM_RESULT } from '../dialogs/resetForm.js';
import { TAB_ORDER_DIALOG_ID, TAB_ORDER_RESULT } from '../dialogs/tabOrder.js';
import { PAGE_BACKGROUND_DIALOG_ID, PAGE_BACKGROUND_RESULT } from '../dialogs/pageBackground.js';
import { SIGN_AGAIN_DIALOG_ID, SIGN_AGAIN_RESULT } from '../dialogs/signAgain.js';
import { SIGNED_EDIT_DIALOG_ID, SIGNED_EDIT_RESULT } from '../dialogs/signedEdit.js';
import { CERTIFIED_EDIT_DIALOG_ID, CERTIFIED_EDIT_RESULT } from '../dialogs/certifiedEdit.js';
import type { OpenedDocument } from './importMarkdown.js';
import type { PendingRedactionOccasion } from '../dialogs/pendingRedactions.js';
import { WATERMARK_PAGES_DIALOG_ID } from '../dialogs/watermarkPages.js';
import {
  type PickedWatermark,
  WATERMARK_ANSWERS,
  WATERMARK_RECORD,
  type WatermarkDraft,
  type WatermarkPagesAnswer,
  type WatermarkPictureAnswer,
} from '../dialogs/watermarkPagesResult.js';
import {
  FIND_TITLE,
  FIT_PAGE_TITLE,
  ACTUAL_SIZE_TITLE,
  MENU_GROUP_ZOOM,
  FIT_WIDTH_TITLE,
  GROUP_ADJUST,
  GROUP_DISPLAY,
  GROUP_ENCRYPTION,
  GROUP_REDACT,
  GROUP_SIGNATURES,
  GROUP_DATA,
  GROUP_FIELDS,
  GROUP_MANAGE,
  GROUP_CONVERT,
  GROUP_EXPORT,
  GROUP_FILE,
  GROUP_FIND,
  RIBBON_SHARE,
  GROUP_COMBINE,
  GROUP_MARKS,
  EDIT_BATES_COMMAND_TITLE,
  EDIT_HEADER_FOOTER_COMMAND_TITLE,
  EDIT_WATERMARK_COMMAND_TITLE,
  REMOVE_BATES_COMMAND_TITLE,
  REMOVE_HEADER_FOOTER_COMMAND_TITLE,
  REMOVE_WATERMARK_COMMAND_TITLE,
  RIBBON_EDIT_MARKS,
  GROUP_PAGES,
  GROUP_ROTATE,
  GROUP_TEXT,
  ADD_TEXT_COMMAND_TITLE,
  ADD_TEXT_TIP,
  EDIT_TEXT_COMMAND_TITLE,
  EDIT_TEXT_TIP,
  GROUP_MARKUP,
  SHOW_BOOKMARKS_TITLE,
  SHOW_COMMENTS_TITLE,
  SHOW_FIELDS_TITLE,
  SHOW_LAYERS_TITLE,
  SHOW_PAGES_TITLE,
  SHOW_SEARCH_TITLE,
  SHOW_ACCESSIBILITY_TITLE,
  MENU_GROUP_PANELS,
  MOVE_PAGE_EARLIER_TITLE,
  MOVE_PAGE_LATER_TITLE,
  PROTECT_DOCUMENT_COMMAND_TITLE,
  APPLY_REDACTION_MARK_COMMAND_TITLE,
  APPLY_REDACTIONS_COMMAND_TITLE,
  REDACT_MATCHES_COMMAND_TITLE,
  SANITIZE_DOCUMENT_COMMAND_TITLE,
  SIGN_DOCUMENT_COMMAND_TITLE,
  SIGN_DOCUMENT_TIP,
  SIGNATURES_COMMAND_TITLE,
  DOCUSIGN_RETRIEVE_COMMAND_TITLE,
  DOCUSIGN_SEND_COMMAND_TITLE,
  ROTATE_PAGE_180_TITLE,
  ROTATE_PAGE_270_TITLE,
  DELETE_PAGE_TITLE,
  BATES_NUMBER_COMMAND_TITLE,
  CROP_PAGES_COMMAND_TITLE,
  DELETE_PAGES_COMMAND_TITLE,
  DUPLICATE_PAGE_TITLE,
  FIND_DUPLICATES_COMMAND_TITLE,
  GENERATE_TOC_COMMAND_TITLE,
  HEADER_FOOTER_COMMAND_TITLE,
  INSERT_BLANK_PAGE_TITLE,
  EXPORT_FORM_DATA_FDF_TITLE,
  EXPORT_FORM_DATA_JSON_TITLE,
  EXPORT_FORM_DATA_XFDF_TITLE,
  EXTRACT_PAGES_COMMAND_TITLE,
  FLAT_FIELDS_COMMAND_TITLE,
  IMPORT_FORM_DATA_FDF_TITLE,
  IMPORT_FORM_DATA_JSON_TITLE,
  IMPORT_FORM_DATA_XFDF_TITLE,
  INSERT_FROM_PDF_COMMAND_TITLE,
  MERGE_DOCUMENT_COMMAND_TITLE,
  PAGE_BACKGROUND_COMMAND_TITLE,
  REPLACE_PAGE_COMMAND_TITLE,
  IMPORT_PAGE_AS_LAYER_COMMAND_TITLE,
  RESIZE_PAGES_COMMAND_TITLE,
  PAGE_TRANSITION_COMMAND_TITLE,
  ROTATE_PAGE_TITLE,
  SAVE_COPY_TITLE,
  SPLIT_DOCUMENT_COMMAND_TITLE,
  EXPORT_PAGE_IMAGES_COMMAND_TITLE,
  EXPORT_LAYOUT_TEXT_COMMAND_TITLE,
  EXPORT_POWERPOINT_COMMAND_TITLE,
  EXPORT_EXCEL_COMMAND_TITLE,
  PRINT_COMMAND_TITLE,
  EMAIL_COMMAND_TITLE,
  EXPORT_PDFA_COMMAND_TITLE,
  OPTIMIZE_CHECKING,
  OPTIMIZE_COMMAND_TITLE,
  RIBBON_OPTIMIZE,
  RIBBON_EXPORT_LAYOUT_TEXT,
  RIBBON_EXPORT_WORD,
  RIBBON_EXPORT_POWERPOINT,
  RIBBON_EXPORT_EXCEL,
  RIBBON_EXPORT_PDFA,
  RIBBON_ROTATE_90,
  RIBBON_ROTATE_180,
  RIBBON_ROTATE_270,
  RIBBON_PAGE_TRANSITION,
  RIBBON_INSERT_BLANK,
  RIBBON_INSERT_FROM_PDF,
  RIBBON_GENERATE_TOC,
  RIBBON_PAGE_BACKGROUND,
  RIBBON_HEADER_FOOTER,
  RIBBON_EXPORT_PAGE_IMAGES,
  RIBBON_MERGE,
  RIBBON_IMPORT_LAYER,
  RIBBON_FIND_DUPLICATES,
  RIBBON_EDIT_TEXT,
  RIBBON_DETECT_FIELDS,
  HAND_TOOL_TITLE,
  RIBBON_HAND,
  SELECT_TEXT_TITLE,
  RIBBON_TEXT,
  GROUP_QUICK_TOOLS,
  RIBBON_FLATTEN_FORM,
  RIBBON_TAB_ORDER,
  DETECT_FIELDS_TIP,
  FLATTEN_FORM_TIP,
  RESET_FORM_TIP,
  RESET_FORM_TITLE,
  TOAST_FORM_RESET,
  TAB_ORDER_TIP,
  TAB_ORDER_COMMAND_TITLE,
  TOAST_TAB_ORDER_SET,
  RIBBON_FORM_DATA_EXPORT,
  RIBBON_EXPORT_OFFICE,
  RIBBON_FORM_DATA_IMPORT,
  FORMS_FLATTEN,
  RIBBON_FORM_EXPORT_JSON,
  RIBBON_FORM_EXPORT_XFDF,
  RIBBON_FORM_EXPORT_FDF,
  RIBBON_FORM_IMPORT_JSON,
  RIBBON_FORM_IMPORT_XFDF,
  RIBBON_FORM_IMPORT_FDF,
  RIBBON_REDACT_MATCHES,
  RIBBON_SAVE_COPY,
  RIBBON_PROTECT_DOCUMENT,
  EXPORT_TEXT_COMMAND_TITLE,
  EXPORT_WORD_COMMAND_TITLE,
  SAVE_TITLE,
  CLOSE_OTHERS_TITLE,
  OPEN_SIDE_BY_SIDE_TITLE,
  CLOSE_TAB_TITLE,
  TOAST_COPY_SAVED,
  TOAST_TOC_STALE,
  TOAST_EXCEL_SAVED,
  TOAST_EXCEL_SAVED_TABLES_LEFT_OUT,
  TOAST_FILES_SAVED,
  TOAST_FORM_DATA_SAVED,
  TOAST_IMAGES_SAVED,
  TOAST_PAGES_SAVED,
  TOAST_PDFA_SAVED,
  TOAST_PDFA_1B_SAVED,
  TOAST_PDFA_3B_SAVED,
  TOAST_POWERPOINT_SAVED,
  TOAST_SIGNED_COPY_SAVED,
  TOAST_SNAPSHOT_SAVED,
  TOAST_ACTIVE_CONTENT_REMOVED,
  TOAST_FIELDS_FLATTENED,
  TOAST_FORM_FLATTENED,
  TOAST_DOCUMENT_SIGNED,
  TOAST_SENT_TO_PRINTER,
  TOAST_TRANSITION_SET,
  TOAST_FORM_DATA_IMPORTED,
  TOAST_PROTECTION_SET,
  TOAST_TEXT_SAVED,
  TOAST_WORD_SAVED,
  EXPORT_EXCEL_READING,
  EXPORTING_EXCEL,
  EXPORTING_FORM_DATA,
  EXPORTING_PAGE_IMAGES,
  EXPORTING_PDFA,
  CONVERTING_TO_CURVES,
  TEXT_TO_CURVES_COMMAND_TITLE,
  RIBBON_TEXT_TO_CURVES,
  TOAST_CURVES_SAVED,
  DOCUMENT_PROPERTIES_COMMAND_TITLE,
  TOAST_DOCUMENT_PROPERTIES_SET,
  EXPORTING_POWERPOINT,
  EXPORTING_TEXT,
  EXPORTING_WORD,
  SCAN_READERS_NONE,
  TOAST_SAVED,
  TOAST_SAVED_CLEARED,
  TOAST_SAVED_CLEARED_BACKUPS,
  TOAST_HELD_COPIES_DELETED,
  TOAST_SIGNED_VERSION_NOT_FOUND,
  TOAST_SIGNED_VERSION_SAVED,
  TOAST_NOTHING_MARKED,
  TOAST_SMALLER_COPY_SAVED,
  UNDO_TITLE,
  REDO_TITLE,
  WATERMARK_PAGES_COMMAND_TITLE,
  ZOOM_IN_TITLE,
  ZOOM_OUT_TITLE,
} from '../messages/en.js';
import type { IconName } from '../primitives/icons.js';
import { type CommandContext, RESULT_DIALOG, targetPages, TOASTS, type UiCommand, VISIBLE } from '../registries/commands.js';
import type { Placement } from '../registries/placement.js';
import type { PanelPresence } from '../panelPresence.js';
import { DOCUMENT_PANEL_SETTING } from '../settings/layout.js';
import type { SettingsStore } from '../settingsStore.js';
import type { ShowToast } from '../toasts.js';
import { tallyPendingRedactions } from './redactionMarks.js';
import { readWholeList } from '../readWholeList.js';
import { confirmDone, confirmWritten, type ConfirmWrittenDeps } from './confirmWritten.js';
import { countedAs } from '../inFlight.js';
import type { ZoomDirection, ZoomMode } from '../zoom.js';
import type { TextBlock } from '../textBlock.js';
import { shownOf } from '../objectRead.js';
import { copyProblemOf } from './copyProblem.js';
import type { CertificationLine } from '../documentStores.js';

/**
 * The three commands that act on the open document.
 *
 * ## Why they are one module and one factory
 *
 * They share exactly one thing and it is the thing that matters: each produces a
 * document the renderer's view no longer describes, so each has to hand back the
 * version and byte length that replace it. Splitting them into three files would
 * put three copies of that sentence in three headers, and the fourth command
 * would get a fourth. `openDocumentCommand` is separate because it produces a
 * document rather than replacing one.
 *
 * ## `when` is what keeps them off the start screen
 *
 * All three require a focused document, so each declares `when: hasDocument`.
 * The registry applies it before any projection, so a surface never has to ask —
 * which is the difference between a control that is absent and a control that is
 * present and does nothing (§10.4).
 *
 * ## THE VIEW IS REBUILT FROM WHAT THE COMMAND RETURNS, not re-derived
 *
 * `document.execute` and `document.undo` answer with the version **and** the
 * byte length, and these commands pass both to `onApplied` rather than bumping a
 * version and hoping. Rebinding on the version alone binds to whatever length
 * the caller last knew — a range past the end is an `internal` failure, and one
 * short of it is a parse of a truncated document.
 *
 * ## AND THE REBUILD SHOWS NOTHING NEW YET, which the row says and this does too
 *
 * Finding OOOOO-1, measured 2026-08-30: a command's effect lands in the engine
 * session, and main's canonical image is `readonly` and never replaced. So
 * `document.readRange` serves the document as it was opened, and reopening the
 * view after a rotate reparses the same bytes. The dispatch is real, the
 * document effect is real — it is in the file after a save — and the live view
 * does not reflect it.
 *
 * That is an architecture question rather than a bug in this file: refreshing
 * the image means asking the engine to serialise on every command, against
 * ADR-0021's budget. Nothing here should be repaired in anticipation of the
 * answer.
 */

/**
 * What the zoom commands need.
 *
 * The updater takes the SHOWN scale and returns a mode: the ladder steps from
 * what a reader can see, and a fit is a mode with no number, so neither
 * direction of that signature can be simplified to a number.
 */
interface ZoomDeps {
  readonly onZoom: (next: (shown: number) => ZoomMode) => void;
}

/**
 * What `+` and `−` need: a DIRECTION, which the shell turns into a mode by the reader's *Zoom step*. The command holds
 * no step of its own, so it cannot step by one the reader did not choose; Ctrl+wheel asks the same function.
 */
interface StepDeps {
  readonly onZoomStep: (direction: ZoomDirection) => void;
}

/** What replaced the view, as the renderer needs to rebuild it. */
export interface Applied {
  readonly version: DocVersion;
  readonly byteLength: number;
  /**
   * The pages it changed (ADR-0262), what the page surfaces redraw. ABSENT IS EVERY PAGE: the channels besides execute,
   * undo and redo that move a document (an import, a merge from a file, a signature) do not name them, and the side an
   * absence falls on is the one that redraws too much rather than leaving an old page.
   */
  readonly changedPages?: 'all' | readonly number[];
}

/**
 * Everything the three share.
 *
 * **Exported since 2026-09-10**, for `applyDocumentCommand`'s own reason: that
 * helper exists because a SURFACE dispatches commands too, and a surface taking
 * it needs to be able to name its parameter. The find bar's replace-all is the
 * second such caller after the thumbnail strip's drag-reorder.
 */
export interface DocumentCommandDeps {
  readonly client: ContractClient;
  /**
   * Called when the document moved, with what replaced it.
   *
   * Never called for an outcome that changed nothing — a refused save, an
   * exhausted undo, a failure. A caller told about those would reopen a view
   * that is already correct, and the reopen is visible.
   */
  readonly onApplied: (applied: Applied) => void;
  /** Opens a registered dialog. See {@link reportProblem}. */
  /**
   * Opens a registered dialog and awaits its answer (ADR-0038).
   *
   * `unknown`, because a dependency bag cannot know which dialog a command will
   * open. The caller narrows with the dialog's own result schema at the point
   * it knows the id — which is the same place `openWith` validates the props.
   */
  readonly ask: (id: string, props: unknown) => Promise<unknown>;
  /**
   * Who is making a mark, and when: the person's name for comments and the moment, asked at the
   * instant a creation command is sent (ADR-0103). A function rather than a value, so the time is
   * the send's and not the moment this bag was built.
   */
  readonly stamp: () => AnnotationStamp;
  /**
   * What an edit that would break the document's signatures needs
   * ([ADR-0149](../../../../docs/DECISIONS/0149-a-signature-is-appended-and-an-edit-that-breaks-one-is-asked-first.md)).
   * REQUIRED, because every command goes through {@link applyDocumentCommand} and any of them may be the one: a bag
   * built without it would turn *Work on a copy* into a choice that opens nothing.
   */
  readonly signatures: SignedEditing;
  /**
   * Where a page command is shown ahead of its drawing
   * ([ADR-0261](../../../../docs/DECISIONS/0261-a-page-command-is-shown-at-once-from-the-pages-already-drawn.md)):
   * the document's plan holder, its version now, and the view on screen. Absent plans nothing, which is the shape a
   * command had before the plan — every command still drawn when its page draws it — so a bag built without it (a
   * case about something else) loses no correctness, only the head start. The application's bag carries it; the
   * rendered cases of ADR-0261 are what hold it to that.
   */
  readonly pagePlanning?: (docId: DocId) => PagePlanning | undefined;
}

/** See {@link DocumentCommandDeps.pagePlanning}. */
export interface PagePlanning {
  readonly plans: PagePlans;
  readonly storeVersion: DocVersion;
  /** The view on screen, or `undefined` before one is: then nothing is planned. */
  readonly view: { readonly version: DocVersion; readonly pageCount: number } | undefined;
}

/** See {@link DocumentCommandDeps.signatures}. */
export interface SignedEditing {
  /** Whether a change that would break a signature asks first: the save's switch, `saving.warn-signature-break`. */
  readonly warn: () => boolean;
  /**
   * Adds the copy an edit was made on as a tab, as an open does; `line` is what its certification line says, where the
   * copy was made from a certified document (ADR-0291's amendment): the copy is the one that knows it is one.
   */
  readonly onOpened: (document: OpenedDocument, line: CertificationLine | undefined, savedVersion: DocVersion) => void;
  /** Reads a document's certification line again, after a signing that may have certified it. */
  readonly reread: (docId: DocId) => void;
}

/**
 * What an export whose output is the page's TEXT needs: recognising the scanned pages first, where the person has
 * turned that on ([ADR-0118](../../../../docs/DECISIONS/0118-recognition-on-export-is-a-setting-applied-as-the-searchable-export-applies-it.md)).
 *
 * **A dependency, composed where the commands are registered**, because the walk is `recogniseText.ts`' and that
 * module imports this one. It answers what the walk did, or `undefined` where nothing ran. A named type rather than a
 * field per command, so an export that should recognise first cannot be assembled without it — plain text, text with
 * its layout, Word and PDF/A take it, and the picture exports do not.
 */
export interface RecognisesFirst {
  readonly recogniseFirst: (docId: DocId, pageCount: number) => Promise<RecognisedWalk | undefined>;
}

/**
 * What an export of a HANDWRITTEN OR SCANNED document needs (ADR-0202): which readers this machine has, and the walk that
 * reads the chosen pages with one of them — `recogniseText.ts`' walk, composed where the commands are registered for
 * {@link RecognisesFirst}'s reason. The walk is one undo step, has progress and a Cancel, and reads whole pages with a
 * service only because the person chose these pages and the dialog said they are sent.
 *
 * `readScans` answers what the walk did, or `undefined` where the reader cannot run (no models on this computer).
 */
export interface ReadsScans {
  readonly scanReaders: () => Promise<readonly ScanReader[]>;
  readonly readScans: (
    docId: DocId,
    pages: readonly number[],
    reader: ScanReader,
  ) => Promise<RecognisedWalk | undefined>;
}

/**
 * What the editable PowerPoint export needs: recognising the scanned pages among the CHOSEN ones first
 * ([ADR-0210](../../../../docs/DECISIONS/0210-the-editable-powerpoint-export-is-built-from-two-host-reads-and-a-slide-model.md)).
 *
 * {@link RecognisesFirst}'s reason for being a dependency (the walk is `recogniseText.ts`' and that module imports this one),
 * and not that interface: this is over the pages chosen, not the document, and not conditional on the setting, because
 * choosing Editable is the consent. `'no-model'` is a computer with no recognition language.
 */
export interface RecognisesPages {
  readonly recognisePages: (docId: DocId, pages: readonly number[]) => Promise<RecognisedWalk | 'no-model'>;
}

/**
 * What a command that carries the document OUT needs: the question about redaction marks nobody has applied, asked
 * first (the owner's item N1). Saving, exporting, printing and sending take it; `pendingRedactions.ts` owns the
 * question and `App.tsx` composes it, for {@link RecognisesFirst}'s reason — that module imports this one.
 *
 * Answers whether the command may go ahead: `false` after Cancel, or after an *Apply* main refused, and the command
 * then writes nothing. Asked BEFORE the command's own dialog, so a person who stops here has chosen nothing they lose.
 */
export interface SettlesMarksFirst {
  readonly settleMarks: (docId: DocId, occasion: PendingRedactionOccasion) => Promise<boolean>;
}

/**
 * Runs the recognition an export asks for first, and answers what it did — or `false` where the person stopped it,
 * and nothing is to be written: half a document's scanned pages recognised in a file meant to carry the text is the
 * searchable export's refused pair, and the pages already done are in the open document, which the outcome says.
 */
async function recognisedBeforeExport(
  deps: DocumentCommandDeps & RecognisesFirst,
  context: CommandContext,
): Promise<RecognisedWalk | undefined | false> {
  if (context.docId === undefined || context.pageCount === undefined) return undefined;
  const walked = await deps.recogniseFirst(context.docId, context.pageCount);
  if (walked?.stopped === true) {
    void deps.ask(OCR_OUTCOME_DIALOG_ID, walked);
    return false;
  }
  return walked;
}

/**
 * Says the open document gained text, when recognising first recognised anything — whatever became of the export,
 * since the pages changed either way. AWAITED, and before the export's own report, because a second dialog asked
 * while this one is open would close it unread.
 */
async function reportRecognisedBeforeExport(
  deps: DocumentCommandDeps,
  walked: RecognisedWalk | undefined,
): Promise<void> {
  if (walked !== undefined && walked.recognised > 0) await deps.ask(OCR_OUTCOME_DIALOG_ID, walked);
}

/**
 * What a command that WRITES A FILE, or FINISHES OUT OF SIGHT, needs on top of the bag, and only those commands.
 *
 * *Out of sight* is a change nothing on screen shows: a job handed to the printer, a signature with no appearance,
 * active content removed, a transition that plays only in a presentation. Those confirm through `confirmDone`, the
 * file writers through `confirmWritten`, both in `confirmWritten.ts`.
 *
 * ## Why a confirmation is a dependency and not a return value
 *
 * The owner's report was that Ctrl+S changes nothing on screen. A `run` answers `void` by
 * design — the registry's shape — so a command with something to *say* about an outcome
 * nobody asked about has nowhere to put it unless the saying is a dependency. Only `show`
 * crosses, never the queue, so one command cannot take another's toast off ({@link ShowToast}).
 *
 * ## Why it is an intersection rather than a field on {@link DocumentCommandDeps}
 *
 * Most commands in this file change what the page shows, which is their confirmation, and putting `toast` on the bag
 * would hand all of them a capability they have no use for, which is the same argument
 * `track` and `servicesReady` are already intersections for. It also keeps the type honest
 * about who reports: a reader of `rotatePageCommand` can see it cannot toast.
 */
export interface WritesAFile {
  readonly toast: ShowToast;
}

/**
 * A command whose work is a conversion in main (ADR-0234): it runs through `withWorkProgress`, which needs the one notice
 * to show the work on.
 */
export interface ConvertsInMain {
  readonly track: TrackTask;
}

/**
 * What a command that writes THE DOCUMENT'S OWN FILE needs: a confirmation, and the record that
 * the version main answered now reaches the file.
 *
 * ## A named type, because the obligation is the class's and not one command's
 *
 * Two commands write the file a document came from — Save, and Save back to cloud — and the
 * second was written without `onSaved`: its answer named no version, so after a save-back that
 * main recorded as clean the tab's dot stayed and the bar kept saying *Unsaved changes*. A copy,
 * an extract or a smaller copy writes ANOTHER file and leaves the document as unsaved as it was,
 * which is why those take {@link WritesAFile} and not this. The next writer of the document's own
 * file — autosave — takes this type and cannot be assembled without the callback.
 */
export interface WritesItsOwnFile extends WritesAFile {
  /**
   * Records that this version now reaches the file.
   *
   * The version comes back from main and the clock is read in the window, so what the status bar
   * and the tab's dot read is two numbers main minted and one moment this window observed — never
   * a guess about either.
   */
  readonly onSaved: (docId: DocId, version: DocVersion) => void;
}

/**
 * Tells the user a command was refused, and hands the code to the one place
 * that knows what it means.
 *
 * ## This is ADR-0009 §9's other half
 *
 * §9's design is that a failure crossing to the renderer carries a **code** and
 * never a diagnostic. That is only half a mechanism: a code nothing renders is a
 * refusal the user meets as a control that did nothing, and until 2026-08-30
 * every one of these was swallowed by a bare `if (!answer.ok) return`.
 *
 * The mapping from a code to a sentence is the dialog's, in one place, for the
 * reason the message catalogue exists at all — three commands each writing their
 * own wording is three catalogues (B3).
 *
 * `internal` is passed through **with its incident id**, which is the only part
 * of a diagnostic that exists on this side. Rendering it is what makes minting
 * it worth anything.
 *
 * ## The parameter is the DIALOG's own props type, and that is not decoration
 *
 * `ask` takes `unknown` and the registry validates at the open call, so a code
 * the dialog cannot render is refused there — by throwing `DialogPropsRejected`,
 * inside a `run` nothing awaits. A refusal would become an unhandled rejection,
 * which is worse than the silence this function exists to end.
 *
 * Typing the parameter as `z.infer` of the dialog's schema moves that to compile
 * time: a channel gaining a code nobody added to the dialog stops building here,
 * at the call site, rather than throwing on the day a user meets it. The runtime
 * validation stays — it guards every other caller of `ask` — and this path can
 * no longer reach it (B5).
 *
 * @param failure exactly what the client answered — narrowed by the boundary, so
 *   an `incident` exists precisely when the code is `internal`.
 */
/**
 * The memory window for a failure proven to be memory running out (ADR-0253): `true` where the person asked to try
 * again, `false` for a dismissal. Its own window, never *Something went wrong*, which stays for every other failure.
 */
export async function triedAgainAfterMemory(
  deps: Pick<DocumentCommandDeps, 'ask'>,
  detail: z.infer<typeof OUT_OF_MEMORY_DIALOG.props>,
): Promise<boolean> {
  return OUT_OF_MEMORY_RESULT.safeParse(await deps.ask(OUT_OF_MEMORY_DIALOG_ID, detail)).success;
}

export function reportProblem(
  deps: Pick<DocumentCommandDeps, 'ask'>,
  failure: z.infer<typeof COMMAND_PROBLEM_DIALOG.props> | { readonly code: DocumentClosedHere },
): void {
  // A REFUSAL FOR A DOCUMENT THIS WINDOW CLOSED IS SAID BY NOTHING (ADR-0294): the person closed it, and the answer is
  // their own close. The dialog's props do not take the code, so this is the one place it can be handed and not shown.
  if (failure.code === DOCUMENT_CLOSED_HERE) return;
  // VOIDED, and the promise is genuinely nothing: this dialog declares no
  // result, so it can only ever settle `undefined` on dismissal. Awaiting it
  // would hold the command open until the user closed a message.
  void deps.ask(COMMAND_PROBLEM_DIALOG_ID, failure);
}

/**
 * Whether a document is focused.
 *
 * A named predicate rather than three inline arrows, because it is the same
 * question three times and a fourth command asking it slightly differently is
 * how a control appears on the start screen.
 */
export function hasDocument(context: CommandContext): boolean {
  return context.docId !== undefined;
}

/**
 * Whether a document is focused AND its page count is known: the predicate of every command whose `run` needs the count.
 *
 * Right after an open the page count arrives after the document does, and such a command offered under
 * {@link hasDocument} ran and returned at its own `pageCount === undefined` guard: the palette's Insert blank pages
 * opened nothing for the 30 and 60 s the comments walk waited (2026-10-13, GGGGGGGG-2) — a control dispatching into
 * nothing. Hidden until it can act is the registry's rule for that.
 */
export function hasPages(context: CommandContext): boolean {
  return context.docId !== undefined && context.pageCount !== undefined;
}

/**
 * One document's commands as this renderer sends them: in turn, and with the moves its own commands made.
 *
 * ## Why a lane here, when main already runs a document's commands in turn
 *
 * Main's lane orders them, and each keeps the version it was composed against, so a command composed before the previous
 * one landed is refused as out of date (`commandBus.ts`' stale check). A surface composes from what it last read, and what
 * it read is refreshed only after the answer and a re-read: a colour picker dragged, a nudge straight after a drag, a
 * held arrow key, all composed at a version their own previous command had already moved (the owner's O6 and W6). The
 * refusal was right — the target was named at an old version — but the move was this renderer's own.
 *
 * ## The move is followed only where it KEPT THE WALK the command names
 *
 * A command whose target was named at version N, sent after this renderer's own command moved the document from N to
 * N+1, is sent at N+1 only when that move kept the walk the target is an index into (`walkKeptBy` against `walkNamedBy`:
 * ADR-0102's sets, and the field walk's). Then the index names the same item at N+1, which is the whole of what the stale
 * check protects. A move that added or removed an item, any walk but the target's, or anything this renderer did not
 * send — another window's command, an undo — is not followed, and the command is refused as before.
 */
interface Lane {
  tail: Promise<void>;
  /** Commands sent into the lane and not yet ended: a page plan is made only when each of them is planned (ADR-0261). */
  inFlight: number;
  /** Each move this renderer's own walk-keeping commands made: from the version a command was sent at, to the one it produced. */
  readonly moved: Map<DocVersion, { readonly to: DocVersion; readonly walk: CommandWalk }>;
}

/** The moves a lane remembers; a command composed further back than this many of its own moves is refused as out of date. */
const LANE_MOVES = 64;

const LANES = new WeakMap<ContractClient, Map<DocId, Lane>>();

function laneOf(client: ContractClient, docId: DocId): Lane {
  let byDocument = LANES.get(client);
  if (byDocument === undefined) {
    byDocument = new Map();
    LANES.set(client, byDocument);
  }
  let lane = byDocument.get(docId);
  if (lane === undefined) {
    lane = { tail: Promise.resolve(), inFlight: 0, moved: new Map() };
    byDocument.set(docId, lane);
  }
  return lane;
}

/**
 * Settles once every command this window has already sent for `docId` through `client` has been answered, applied or
 * refused: what a read of the document that writes it out waits for (`orderedClient.ts`). Never rejects.
 */
export function afterSentCommands(client: ContractClient, docId: DocId): Promise<void> {
  return laneOf(client, docId).tail;
}

/** `version` followed through every move of `lane` that kept `walk`: the version a target named at `version` is current at. */
function followed(lane: Lane, version: DocVersion, walk: CommandWalk): DocVersion {
  let at = version;
  for (let steps = 0; steps < LANE_MOVES; steps += 1) {
    const move = lane.moved.get(at);
    if (move?.walk !== walk) break;
    at = move.to;
  }
  return at;
}

/**
 * Whether a target named at `a` and one named at `b` name the same items of `walk` in `docId`: the same version, or one
 * reached from the other through this renderer's own moves that kept that walk. For a surface carrying a selection across
 * its own commands, which may land in either order relative to the read it holds.
 */
export function sameWalk(client: ContractClient, docId: DocId, walk: CommandWalk, a: DocVersion, b: DocVersion): boolean {
  const lane = laneOf(client, docId);
  return reaches(lane, a, b, walk) || reaches(lane, b, a, walk);
}

/** Whether `to` is `from` or one of the versions `from` is followed through by {@link followed}. */
function reaches(lane: Lane, from: DocVersion, to: DocVersion, walk: CommandWalk): boolean {
  let at = from;
  for (let steps = 0; steps <= LANE_MOVES; steps += 1) {
    if (at === to) return true;
    const move = lane.moved.get(at);
    if (move?.walk !== walk) return false;
    at = move.to;
  }
  return false;
}

/**
 * Sends one command and handles every way it can end.
 *
 * ## In this document's lane
 *
 * After every command this renderer sent to the same document before it, and at the version a walk-keeping move of its own
 * left its target at ({@link Lane}). What `settle` does runs in the lane too, so a caller's read after its command lands
 * before the next command is sent.
 *
 * ## Extracted for a SECOND caller, which is a surface rather than a command
 *
 * Drag-reorder dispatches `movePage` from the thumbnail strip — not from the
 * command registry, because a drag carries two indices and a registered `run`
 * takes the application's state and no arguments (see `goToCommand`, which
 * sends the caret to a field for exactly that reason).
 *
 * So there is a dispatcher outside the registry, and it must do the same four
 * things `rotatePageCommand` does or they drift: report a declared failure
 * rather than swallowing it, tell the caller the version moved ONLY when it
 * did, and raise invariant 18's dialog when history was shed. A copy would be
 * correct on the day it was written and wrong the first time one of the four
 * changed (B3a).
 *
 * @returns whether the document moved, for a caller that wants to know
 */
export async function applyDocumentCommand(
  deps: DocumentCommandDeps,
  docId: DocId,
  // THE RENDERABLE SUBSET AND NOT `Command`, which is the narrower of the two and
  // the one this side may hold: `placeImage` and the kinds beside it carry a
  // picked file's bytes or a key that main reads, and they are absent from this
  // union so a UI command cannot be written that sends one. The type is the mechanism — no runtime check
  // here refuses it, because none can be reached.
  //
  // AND UNSTAMPED (ADR-0103): a surface says what to make, and the stamp is
  // attached below, from `deps.stamp`, at the moment it is sent.
  command: DispatchableCommand,
  options: {
    /**
     * A refusal the CALLER says in its own place, answering `true` for the ones
     * it keeps. The in-place editor keeps `text-not-writable`, which it says
     * beside the words that caused it; every other refusal is reported here as
     * always. A hook rather than a second dispatcher, so the other three things
     * this function does stay done once.
     */
    readonly keep?: (error: Failure<FailureOf<Channels, 'document.execute'>>) => boolean;
    /**
     * THE STEP THIS COMMAND BELONGS TO (ADR-0200): the version the previous command of the same gesture produced, so
     * a run of commands the person made once is one undo. Wrong or stale is the safe direction — a step of its own.
     */
    readonly joinsStep?: DocVersion;
    /** Told the version this command produced, for the next command of the gesture to join. Only when it applied. */
    readonly produced?: (version: DocVersion) => void;
    /**
     * Told the version the command's target was SENT at, which is later than the one it was composed at where the lane
     * followed this renderer's own move ({@link Lane}): what a caller carrying a selection compares with. Only for a
     * command that names a target at a version, and before it is sent.
     */
    readonly sentAt?: (version: DocVersion) => void;
    /** Run in the lane once the command applied, after `onApplied`: a caller's read of what it produced. */
    readonly settle?: (applied: Applied) => Promise<void>;
  } = {},
): Promise<boolean> {
  // A COMMAND THAT MOVES THE VERSION reads the page again, which ends an editor, so refused words held in one are asked
  // about first (ADR-0278). The editor's own write is never asked: a change to its words clears the refusal it held. ASKED
  // ONLY WHERE WORDS ARE HELD, so nothing yields before the lane takes the command: a save copy sent straight after it
  // would otherwise be sent first (`orderedClient.test.ts`).
  if (editorHoldsWords() && !(await leaveOpenEditor())) return false;
  const lane = laneOf(deps.client, docId);
  // SHOWN AT ONCE (ADR-0261): a page command is planned here, at dispatch, before the lane, so the surfaces draw it in
  // the update it is sent in. The plan follows the command's answer: produced, or dropped on a refusal.
  const planning = deps.pagePlanning?.(docId);
  const op = planning?.view === undefined || !onlyPlannedInFlight(lane, planning.plans) ? null : pageOpOf(command, planning.view.pageCount);
  const planned = op === null || planning?.view === undefined ? null : planning.plans.propose(op, planning.storeVersion, planning.view.version);
  const plannedOptions: typeof options =
    planned === null || planning === undefined
      ? options
      : {
          ...options,
          produced: (version) => {
            planning.plans.answered(planned, version);
            options.produced?.(version);
          },
        };
  // COUNTED AS A WRITE (`inFlight.ts`), the condition a walk waits on instead of a sleep.
  lane.inFlight += 1;
  const run = countedAs('writes', () =>
    lane.tail.then(() => sendInLane(lane, deps, docId, command, plannedOptions)).finally(() => {
      lane.inFlight -= 1;
    }),
  );
  if (planned !== null && planning !== undefined) {
    void run.then(
      (moved) => {
        if (!moved) planning.plans.refused();
      },
      () => {
        planning.plans.refused();
      },
    );
  }
  lane.tail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}


/**
 * Whether every command in `lane` not yet ended is a planned one: a plan drawn over an UNPLANNED command in flight —
 * an insert sent a moment before a rotate — would turn the page that insert is about to push along (ADR-0261 Decision 2).
 */
function onlyPlannedInFlight(lane: Lane, plans: PagePlans): boolean {
  return lane.inFlight === plans.getSnapshot().filter((each) => each.produced === undefined).length;
}

async function sendInLane(
  lane: Lane,
  deps: DocumentCommandDeps,
  docId: DocId,
  command: DispatchableCommand,
  options: Parameters<typeof applyDocumentCommand>[3] & object,
): Promise<boolean> {
  // PAGES AS RUNS (decision D), here where every command leaves the renderer, so no surface has to remember: a
  // selection of ten thousand pages in one stretch crosses as one entry, and every command fits a host's frame.
  const stamped = withPageRuns(withStamp(command, deps.stamp()));
  // THIS RENDERER'S OWN MOVES FOLLOWED where they kept the walk the target is in (the lane's header).
  const composedAt = targetVersionOf(stamped);
  const walk = walkNamedBy(stamped);
  const sent = composedAt === undefined || walk === undefined ? stamped : withTargetVersion(stamped, followed(lane, composedAt, walk));
  const sentAt = targetVersionOf(sent);
  if (sentAt !== undefined) options.sentAt?.(sentAt);
  const joins = options.joinsStep === undefined ? {} : { joinsStep: options.joinsStep };
  let answer = await deps.client['document.execute']({ docId, command: sent, ...joins });
  let agreed = false;

  // A CERTIFIED DOCUMENT'S CERTIFIER DOES NOT ALLOW THIS CHANGE (ADR-0291): main answered without touching it. The one
  // way forward is a copy, which is no longer certified; there is no agreeing past it, so the setting that turns the
  // signature warning off does not reach here. Cancel, or a dismissed picker, keeps what was typed (ADR-0149's addition).
  if (!answer.ok && answer.error.code === 'certified') {
    const asked = CERTIFIED_EDIT_RESULT.safeParse(await deps.ask(CERTIFIED_EDIT_DIALOG_ID, answer.error.detail));
    const copyLine = { kind: 'uncertified-copy', signer: answer.error.detail.signer } as const;
    if (!asked.success || !(await editOnCopy(deps, docId, sent, copyLine))) options.keep?.(answer.error);
    return false;
  }

  // A SIGNED DOCUMENT IS ASKED ABOUT BEFORE IT CHANGES (ADR-0149): main answered without touching it. *Change this
  // document* sends the same command again, stamp and all, agreed; *Work on a copy* sends it to a copy; Cancel, or a
  // dismissed picker on the way to a copy, leaves the document as it was and lets the caller keep what was typed.
  if (!answer.ok && answer.error.code === 'breaks-signatures') {
    // HELD NARROWED, since `answer` is sent again below and the branch that keeps the words must hand on this refusal.
    const refused = answer.error;
    const asked = deps.signatures.warn()
      ? SIGNED_EDIT_RESULT.safeParse(await deps.ask(SIGNED_EDIT_DIALOG_ID, {}))
      : ({ success: true, data: 'this' } as const);
    if (asked.success && asked.data === 'this') {
      agreed = true;
      answer = await deps.client['document.execute']({ docId, command: sent, breakSignatures: true, ...joins });
    } else {
      if (!asked.success || !(await editOnCopy(deps, docId, sent))) options.keep?.(refused);
      return false;
    }
  }

  // MEMORY RAN OUT, PROVEN (ADR-0253): the memory window says so with the computer's figure, and *Try again* sends the
  // same command again, as agreed as it was; a dismissal leaves the document as it was. The window is the report.
  while (!answer.ok && answer.error.code === 'out-of-memory') {
    if (!(await triedAgainAfterMemory(deps, answer.error.detail))) {
      options.keep?.(answer.error);
      return false;
    }
    answer = await deps.client['document.execute']({ docId, command: sent, ...(agreed ? { breakSignatures: true } : {}), ...joins });
  }

  // A DECLARED FAILURE IS AN OUTCOME AND CHANGES NOTHING — see
  // `rotatePageCommand`, whose comment this behaviour was extracted from. It is
  // still REPORTED: a refusal nobody renders is a control that did nothing.
  if (!answer.ok) {
    // AGREED, main applies rather than asking (`DocumentCommands.execute`), so a second question is a defect of main's
    // and not a refusal a person could act on.
    const failure = answer.error;
    // THE DOCUMENT THIS WINDOW CLOSED (ADR-0294) goes to the door, which shows nothing, and never to `keep`: the editor
    // that would hold the words left with the document.
    if (failure.code === DOCUMENT_CLOSED_HERE) {
      reportProblem(deps, failure);
      return false;
    }
    if (failure.code === 'breaks-signatures') throw new Error('main asked again about an edit sent agreed');
    // NEVER HERE: the loop above answers every `out-of-memory` with its own window. Named so the type says so.
    if (failure.code === 'out-of-memory') return false;
    // REBUILT ONLY TO DROP THAT CODE FROM THE TYPE, and a failure that carries something passes whole so it reaches the
    // dialog: `internal` its incident, a code with a declared detail its detail (ADR-0169). Asked of the failure rather
    // than by naming the codes, so a code that gains a detail needs no edit here.
    if (options.keep?.(failure) !== true) {
      reportProblem(deps, 'detail' in failure || failure.code === 'internal' ? failure : { code: failure.code });
    }
    return false;
  }
  // A MOVE THAT KEPT A WALK is remembered, from the version the command was sent at, so a command composed before it
  // landed is sent where its target now is.
  const kept = walkKeptBy(sent);
  if (kept !== undefined && sentAt !== undefined) {
    lane.moved.set(sentAt, { to: answer.value.version, walk: kept });
    const oldest = lane.moved.keys().next();
    if (lane.moved.size > LANE_MOVES && oldest.done !== true) lane.moved.delete(oldest.value);
  }
  deps.onApplied(answer.value);
  options.produced?.(answer.value.version);
  await options.settle?.(answer.value);

  // INVARIANT 18, AFTER `onApplied` and not instead of it, and guarded on a
  // positive count because the dialog's schema refuses zero.
  if (answer.value.historyDropped > 0) {
    void deps.ask(HISTORY_TRIMMED_DIALOG_ID, { dropped: answer.value.historyDropped });
  }
  // THE CHARACTERS IT DREW AS BOXES (ADR-0174), told once, here where every command's answer arrives, and guarded on a
  // list that names one for the same reason: the dialog's schema refuses an empty one.
  if (answer.value.boxed.length > 0) {
    void deps.ask(BOXED_CHARACTERS_DIALOG_ID, { from: 'edit', boxed: answer.value.boxed, more: answer.value.more });
  }
  // THE PAGES A STAMP LEFT because they display nothing (ADR-0254), named here for the same reason, and guarded on a
  // list that names one: the dialog's schema refuses an empty one.
  if (answer.value.skippedPages.length > 0) {
    void deps.ask(PAGES_LEFT_DIALOG_ID, { pages: [...answer.value.skippedPages] });
  }
  // THE COPIES A PROTECT COULD NOT ENCRYPT (ADR-0178), named here for the same reason — every command's answer passes
  // through — and empty for all but a protect that left one unsealed. The protect's own *Protection set* toast is
  // true and stands; this is its caveat, so the person learns the older copies may still hold the document as it was.
  tellUnsealed(deps, answer.value);
  return true;
}

/**
 * The copies a protect could not encrypt, told once (ADR-0178): by an applied command's answer and by a redo's, since
 * a redone protect runs the seal pass again. Nothing when there is none, which is every answer but a protect's.
 */
function tellUnsealed(
  deps: Pick<DocumentCommandDeps, 'ask'>,
  answer: { readonly unsealedCopies: readonly string[]; readonly unsealedUndoCopies: number },
): void {
  if (answer.unsealedCopies.length === 0 && answer.unsealedUndoCopies === 0) return;
  void deps.ask(UNSEALED_COPIES_DIALOG_ID, { copies: [...answer.unsealedCopies], undoCopies: answer.unsealedUndoCopies });
}

/**
 * *Work on a copy*: main writes a copy where the person chooses, opens it and makes the edit there, and the signed
 * document is not touched (ADR-0149 Decision 5).
 *
 * @returns whether a copy is open for the edit. `false` is none — the picker dismissed, or the write or the open
 * refused, each said here but the dismissal — so the caller may keep what the person typed, which went nowhere.
 */
async function editOnCopy(
  deps: DocumentCommandDeps,
  docId: DocId,
  command: RenderableCommand,
  /** The copy's certification line, where the copy is made because the original is certified. */
  line?: CertificationLine,
): Promise<boolean> {
  const answer = await deps.client['document.editCopy']({ docId, command });
  if (!answer.ok) {
    reportProblem(deps, answer.error);
    return false;
  }
  const outcome = answer.value;
  switch (outcome.kind) {
    case 'edited':
    case 'edit-refused': {
      deps.signatures.onOpened(
        {
          docId: outcome.docId,
          version: outcome.version,
          byteLength: outcome.byteLength,
          name: outcome.name,
        },
        line,
        // WHAT ITS FILE HOLDS: the version before the edit where one was made, so the copy opens with an unsaved change,
        // and the version it opened at where the edit was refused.
        outcome.kind === 'edited' ? outcome.savedVersion : outcome.version,
      );
      // THE COPY IS OPEN EITHER WAY, and a refusal of the edit there is said over it: the file is where the person
      // put it, unchanged, and closing its tab is theirs.
      if (outcome.kind === 'edit-refused') {
        reportProblem(deps, outcome.problem);
        return true;
      }
      if (outcome.historyDropped > 0) void deps.ask(HISTORY_TRIMMED_DIALOG_ID, { dropped: outcome.historyDropped });
      // THE BOXES ON THE COPY, told as the direct route tells them (ADR-0174).
      if (outcome.boxed.length > 0) {
        void deps.ask(BOXED_CHARACTERS_DIALOG_ID, { from: 'edit', boxed: outcome.boxed, more: outcome.more });
      }
      return true;
    }
    case 'cancelled':
      return false;
    case 'destination-contested':
    case 'onto-source':
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: copyProblemOf(outcome.kind) });
      return false;
    case 'write-failed':
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: 'write-failed' });
      return false;
    case 'too-deep':
      // SAID WITHOUT THE OFFER: a copy without bookmarks would not carry the edit this route exists to make, and this
      // bag confirms no file. *Save a copy* makes the offer, from the same dialog.
      void deps.ask(SAVE_TOO_DEEP_DIALOG_ID, { bookmarks: false });
      return false;
    case 'absent':
      reportProblem(deps, { code: 'copy-absent' });
      return false;
    case 'at-capacity':
      reportProblem(deps, { code: 'copy-at-capacity' });
      return false;
    case 'busy':
      reportProblem(deps, { code: 'copy-busy' });
      return false;
    case 'denied':
      reportProblem(deps, { code: 'copy-denied' });
      return false;
  }
}

/**
 * Writes a dragged region to a PNG the user names.
 *
 * ## Here rather than in the component, for {@link applyDocumentCommand}'s reason
 *
 * It is not a command — a snapshot changes no document, so there is no version,
 * no `onApplied` and nothing an undo could reverse — and it still has to report
 * a refusal, a contested destination and a failed write in the same three ways
 * every other write does. Putting that in `App.tsx` would be a second opinion
 * about how a save outcome is shown (B3a), and the sequence is short enough
 * that the second one would look right.
 *
 * `extractPagesCommand`'s tail exactly: report a channel refusal where every
 * other one is reported, raise the save dialog for the two outcomes a person
 * can act on. A command that writes a file confirms its success through
 * `confirmWritten`; this sentence used to say a file appearing where the user
 * asked was its own confirmation, and the owner retired that for the class.
 */
export async function snapshotRegion(
  deps: Pick<DocumentCommandDeps, 'ask' | 'client'> & WritesAFile,
  docId: DocId,
  page: number,
  rect: AnnotationRect,
  scale: number,
): Promise<void> {
  const answer = await deps.client['document.snapshotRegion']({ docId, page, rect, scale });
  if (!answer.ok) {
    reportProblem(deps, answer.error);
    return;
  }
  if (answer.value.kind === 'copied') {
    confirmWritten(deps, TOAST_SNAPSHOT_SAVED, answer.value.written);
    return;
  }
  if (answer.value.kind === 'cancelled') return;
  void deps.ask(SAVE_PROBLEM_DIALOG_ID, {
    outcome: copyProblemOf(answer.value.kind),
  });
}

/**
 * Places a picked image in a dragged box, as a stamp.
 *
 * ## Here rather than in the component, for {@link snapshotRegion}'s reason
 *
 * It IS a command and it still cannot be sent as one: `placeImage` carries an
 * image, so `renderableCommandSchema` has it removed and main mints it
 * ([ADR-0044](../../../../docs/DECISIONS/0044-an-image-reaches-the-engine-the-way-the-document-does.md)).
 * That makes this the same shape as the snapshot above — a channel with its own
 * outcome union — and it differs in the tail, because a placement DOES change
 * the document: `onApplied` runs, and invariant 18's dropped-history dialog
 * with it, exactly as {@link applyDocumentCommand} does them.
 *
 * The two failures a person can act on are the picker's:
 * `insertImageCommand`'s dialog says what happened to a file that could not be
 * read or was too large, and it is reused rather than copied — the outcomes are
 * the same two and a second dialog would be a second wording for them.
 *
 * ## It takes a page LIST, which is the stamps row
 *
 * The caller decides which pages, because that is a person's setting rather
 * than a fact about the drag. One call either way: stamping ten pages is one
 * decision, so it is one command, one log entry and one undo — where a loop in
 * a surface would be ten versions of which nine are stale before the second
 * call is sent.
 */
/**
 * Which pages a placement covers — the stamps row's multi-page apply, as a
 * decision with a name.
 *
 * ## It is here rather than inline in `App.tsx`, and that is the whole reason
 *
 * Written at the call site it would be three lines inside a `useCallback`: a
 * conditional, a `Array.from`, and a fallback. Nothing tests a component's
 * closure, so *the decision that turns one drag into forty stamps* would sit
 * inside a feeling of coverage — `placeImage` below is well covered and takes
 * whatever it is given, which is exactly the helper-hides-the-caller shape.
 *
 * **An unknown page count answers with the one page we know exists.** The drag
 * happened and something must be placed; `'all'` with no count is not *no
 * pages*, and it is certainly not a guess at how many there are.
 */
export function imagePagesFor(choice: 'this' | 'all', page: number, pageCount: number | undefined): PageSet {
  if (choice === 'this' || pageCount === undefined) return [page];
  // EVERY PAGE AS ONE RUN, never a list of every index: a list met the 4,096 cap (JOURNAL, *No document-size
  // refusals*), and a run is one entry at any length.
  return pageCount === 1 ? [0] : [[0, pageCount - 1]];
}

export async function placeImage(
  deps: Pick<DocumentCommandDeps, 'ask' | 'client' | 'onApplied' | 'stamp'>,
  docId: DocId,
  pages: PageSet,
  rect: AnnotationRect,
  /**
   * A kept stamp picture's library id, or `undefined` for the file picker. REQUIRED and `| undefined`, so a caller
   * says which on purpose rather than a stamp placement falling through to the picker by omission.
   */
  picture: string | undefined,
): Promise<boolean> {
  // THE STAMP TRAVELS WITH THE REQUEST: main builds the `placeImage` command from the picked file,
  // and who placed it and when are this side's to say (ADR-0103).
  const answer = await deps.client['document.placeImage']({
    docId,
    pages,
    rect,
    stamp: deps.stamp(),
    ...(picture === undefined ? {} : { picture }),
  });
  if (!answer.ok) {
    reportProblem(deps, answer.error);
    return false;
  }
  if (answer.value.kind === 'cancelled') return false;
  if (answer.value.kind === 'absent') {
    void deps.ask(INSERT_IMAGE_PROBLEM_DIALOG_ID, { reason: 'absent' as const });
    return false;
  }
  if (answer.value.kind === 'unreadable') {
    void deps.ask(INSERT_IMAGE_PROBLEM_DIALOG_ID, { reason: 'unreadable' as const });
    return false;
  }
  if (answer.value.kind === 'too-large') {
    void deps.ask(INSERT_IMAGE_PROBLEM_DIALOG_ID, fileTooLargeProblem(answer.value));
    return false;
  }
  // THE TWO SCALARS, not the whole answer: `Applied` is a version and a byte
  // length, and handing the outcome object over would put `kind` and
  // `historyDropped` into the view's rebuild for whoever reads it next.
  deps.onApplied({ version: answer.value.version, byteLength: answer.value.byteLength });

  // INVARIANT 18, after `onApplied` and guarded on a positive count for
  // `applyDocumentCommand`'s reason: the dialog's schema refuses zero.
  if (answer.value.historyDropped > 0) {
    void deps.ask(HISTORY_TRIMMED_DIALOG_ID, { dropped: answer.value.historyDropped });
  }
  return true;
}

/**
 * Rotates the page on screen a quarter turn clockwise.
 *
 * ## The current page, which stopped being a constant on 2026-09-02
 *
 * This read `SHOWN_PAGE.kernel`, because the renderer drew one page and *the
 * page on screen* had one answer. Continuous scroll ends that: the context now
 * carries the page the reader is looking at, and this command means that one.
 * `SHOWN_PAGE`'s own header predicted the change — *"the day there are several,
 * every caller of this is the list of places that have to learn which one"* —
 * and the list turned out to be two entries, because the context every command
 * already receives is where the answer belongs.
 *
 * **It said `pages: [1]` until 2026-08-30, and that is the page after the one on
 * screen.** The reasoning in that comment was right and the literal was wrong:
 * PDF.js numbers pages from 1, the document model indexes them from 0, and a
 * build with no navigation and no view model had nothing that could disagree —
 * the rotation landed on page 2 of every document and the canvas showed page 1
 * unchanged. The correspondence now lives in `pageNumbering.ts` and the value
 * comes from the scroller, so neither half is a literal at a call site.
 *
 * A rotation of every page would be a different command with a different name,
 * and giving this one a `pages` array the surface cannot populate would be a
 * parameter with no way to set it.
 *
 * ## One quarter turn, clockwise
 *
 * `quarterTurns: 1`. Four presses return the page to where it started, which is
 * the property that makes a single control sufficient — a rotate-left beside it
 * would be a second registration and is one, when somebody wants it.
 */
/**
 * Sends the user to the find bar.
 *
 * ## Why this command does not search
 *
 * A search needs a query, and a registered command's `run(context)` takes the
 * application's state and no arguments — which is right: a command is invoked by
 * a toolbar, a chord and a palette alike, and none of them can supply a string.
 * So the string belongs to a surface and this command's whole job is to put the
 * caret in it. `FindBar` is what searches, and its own dispatch is asserted
 * separately.
 *
 * **That makes this a control with a real effect rather than a stub**: focus
 * moves, observably, which is what `Ctrl+F` means in every application this one
 * replaces. A command that opened a search panel that then did nothing would be
 * the display-only sin; this one hands off to a surface that works.
 *
 * ## Focus by a request the field takes, not by a ref through the registry
 *
 * A command reaching into a component's internals would be the second wiring
 * place the registry exists to forbid — the registry would then carry both a
 * command and a handle to the thing it acts on. So the command leaves a request
 * (`findFocus.ts`) and the field takes it when it renders. It was a selector run
 * one animation frame later, which under load ran before the panel was committed,
 * found nothing, and lost the words typed next (`pagesInUse.pw.ts` on the board).
 */
/**
 * The magnifications the ± controls step through.
 *
 * **A list rather than a multiplier**, and the difference shows up immediately:
 * repeated multiplication lands on 1.0000000000000002 and a control that reads
 * *100%* would then be a rounding artefact away from *fit*. A list has exact
 * members, and a reader stepping out and back arrives at the value they left.
 *
 * **The ladder and the fits MOVED to `zoom.ts` on 2026-09-02**, when fit-width
 * and fit-page arrived. A fit is not a number this module can produce — it is a
 * relationship between the scroller's box and the page's — so what a zoom *is*
 * stopped being expressible here, and leaving half of it behind would be two
 * places deciding it.
 */

/**
 * Zooming in and out, as two registrations rather than one parameterised.
 *
 * A command is invoked by a toolbar, a chord and a palette alike, and none of
 * them can pass a direction — the same reason `findCommand` sends the caret to
 * a surface rather than taking a query. Two commands is what the registry can
 * actually project.
 *
 * **At the ends they are still registered and still run**, holding the zoom
 * where it is. `when` decides *existence*, not enablement (ADR-0029), so hiding
 * the control at 400% would make it vanish from the toolbar and the palette
 * mid-session — which reads as a bug rather than a limit.
 */
export function zoomCommand(direction: 'in' | 'out', deps: StepDeps): UiCommand {
  return {
    id: direction === 'in' ? 'view.zoom-in' : 'view.zoom-out',
    feedback: VISIBLE,
    icon: direction === 'in' ? 'ZoomIn' : 'ZoomOut',
    title: direction === 'in' ? ZOOM_IN_TITLE : ZOOM_OUT_TITLE,
    shortcut: direction === 'in' ? 'Ctrl+=' : 'Ctrl+-',
    // THE PLUS KEY TOO (ADR-0111): Ctrl+plus sign on a US keyboard is Ctrl+Shift+=, and on a German or Nordic one the
    // plus key is its own key, as the numpad's is. Zoom out needs no second chord — minus is minus on every layout.
    ...(direction === 'in' ? { alsoShortcuts: ['Ctrl+Plus', 'Ctrl+Shift+Plus'] } : {}),
    // A STEP, so a held key zooms on.
    repeats: true,
    placements: [
      // ON BOTH, and this is one of the six §10.3 names for the floating pill —
      // "the always-needed tools (select, hand, text selection, zoom in/out,
      // crop, snapshot, bookmark, comment)". A tool on the pill AND in a ribbon
      // section is the same button twice on screen, so the overlap is exactly
      // that list and nothing else.
      { surface: 'quick-toolbar', order: direction === 'in' ? 50 : 60 },
      // SECONDARY IN TOOLS › DISPLAY since the menu bar (ADR-0107): v5's Tools › Display draws the rulers, the grid and
      // the loupe, and zoom is on the status bar, the floating toolbar and View › Zoom.
      {
        surface: 'ribbon',
        section: 'tools',
        group: GROUP_DISPLAY,
        order: direction === 'in' ? 10 : 20,
        prominence: 'secondary',
        size: 'small',
      },
      // §10.3's zoom cluster, "zoom-out button · slider · zoom-in button · current percentage": out
      // sits before the slider, and in BETWEEN the slider and the percentage (ADR-0067's
      // 2026-09-15 correction).
      { surface: 'status-bar', cluster: 'zoom', side: direction === 'in' ? 'between' : 'before', order: 10 },
      { surface: 'menu-bar', menu: 'view', group: 2, order: direction === 'in' ? 10 : 20, caption: MENU_GROUP_ZOOM },
    ],
    when: hasDocument,
    run: (): void => {
      // A DIRECTION ONLY: the shell steps from the scale shown, by the reader's
      // *Zoom step* (`stepZoom`), the same function Ctrl+wheel reaches.
      deps.onZoomStep(direction);
    },
  };
}

/**
 * Fit-width and fit-page, as two registrations for `zoomCommand`'s reason.
 *
 * **These set a MODE, and that is the whole feature.** A command that resolved
 * the fit to a number would have to know the scroller's box, which it does not
 * and must not — and the number would be stale the next time the window moved.
 * The scroller resolves it on every layout, so *fit* stays fitted.
 */
export function fitCommand(fit: 'width' | 'page', deps: ZoomDeps): UiCommand {
  const mode: ZoomMode = fit === 'width' ? { kind: 'fit-width' } : { kind: 'fit-page' };
  return {
    id: fit === 'width' ? 'view.fit-width' : 'view.fit-page',
    feedback: VISIBLE,
    icon: fit === 'width' ? 'MoveHorizontal' : 'Maximize',
    title: fit === 'width' ? FIT_WIDTH_TITLE : FIT_PAGE_TITLE,
    shortcut: fit === 'width' ? 'Ctrl+1' : 'Ctrl+0',
    placements: [
      // SECONDARY IN TOOLS › DISPLAY, the zoom commands' reason (ADR-0107).
      {
        surface: 'ribbon',
        section: 'tools',
        group: GROUP_DISPLAY,
        order: fit === 'width' ? 30 : 40,
        prominence: 'secondary',
        size: 'small',
      },
      // AND HOME › DISPLAY, Fit width first as v5-02 draws it and Fit page right after it (the owner's decision of
      // 2 October, ADR-0107's dated correction): the two fits are one pair a reader reaches for together.
      { surface: 'ribbon', section: 'home', group: GROUP_DISPLAY, order: fit === 'width' ? 200 : 202 },
      { surface: 'menu-bar', menu: 'view', group: 2, order: fit === 'width' ? 40 : 50, caption: MENU_GROUP_ZOOM },
      // §10.3's "fit mode", at the end of the zoom cluster after the percentage.
      { surface: 'status-bar', cluster: 'zoom', side: 'after', order: fit === 'width' ? 20 : 30 },
    ],
    when: hasDocument,
    run: (): void => {
      deps.onZoom(() => mode);
    },
  };
}

/**
 * *View › Zoom › Actual size*: the page at 100 %, a point drawn as a point (ADR-0107). No chord: Ctrl+0 is Fit page's
 * here, and moving it would change a key people already use for a menu item they have not.
 */
export function actualSizeCommand(deps: ZoomDeps): UiCommand {
  const mode: ZoomMode = { kind: 'scale', scale: 1 };
  return {
    id: 'view.actual-size',
    feedback: VISIBLE,
    title: ACTUAL_SIZE_TITLE,
    icon: 'Scan',
    placements: [{ surface: 'menu-bar', menu: 'view', group: 2, order: 30, caption: MENU_GROUP_ZOOM }],
    when: hasDocument,
    run: (): void => {
      deps.onZoom(() => mode);
    },
  };
}

/**
 * Shows §10.3's Search panel — the one route to it, taken by *Find* and by the selected-text menu's
 * *Search*. The panel settings are the one owner of which panel shows, so a second spelling of
 * these two lines would be a second opinion about how the Search panel is opened. The panel is
 * SHOWN rather than its setting written, so a narrow row draws it as a sheet (ADR-0146).
 */
export function showSearchPanel(settings: SettingsStore, presence: PanelPresence): void {
  settings.set(DOCUMENT_PANEL_SETTING.id, 'search');
  presence.show('start');
}

/**
 * Shows one of the document panel's lists from its own ribbon section — the comments list from
 * Comment, the fields list from Forms.
 *
 * ## A placement defect the audit of 2026-09-23 found
 *
 * The comments list (D3), the fields list with its delete and flatten (D5) were done and reached
 * only from the panel's own tabs: a person on the Comment or Forms ribbon had no control there
 * that led to them. The setting is the one owner of which panel shows, as `showSearchPanel`'s is.
 */
export function showPanelCommand(deps: PanelDeps, panel: DocumentPanelTab): UiCommand {
  const shown = SHOWN_PANELS[panel];
  return {
    id: shown.id,
    feedback: VISIBLE,
    icon: shown.icon,
    title: shown.title,
    placements: [
      ...shown.ribbon,
      // WINDOW › PANELS, every tab of the left panel in its own order (ADR-0107): the one place each is found by name.
      { surface: 'menu-bar', menu: 'window', group: 0, order: shown.order, caption: MENU_GROUP_PANELS },
    ],
    when: hasDocument,
    // ON while the panel is ON SCREEN on this tab — in the row or as its sheet (ADR-0146), with this tab chosen.
    checked: () => deps.presence.shown('start') && deps.settings.get(DOCUMENT_PANEL_SETTING.id) === panel,
    run: (): void => {
      showDocumentPanel(deps, panel);
    },
  };
}

/** What showing a document-panel tab needs: the setting naming the tab, and the panel's presence. */
export interface PanelDeps {
  readonly settings: SettingsStore;
  readonly presence: PanelPresence;
}

/**
 * Shows one tab of the document panel: chosen, and the panel on screen. The one way it is done, for the tab commands and
 * for a command whose result is read in a tab — Import page as layer opens Layers.
 */
export function showDocumentPanel(deps: PanelDeps, panel: DocumentPanelTab): void {
  deps.settings.set(DOCUMENT_PANEL_SETTING.id, panel);
  deps.presence.show('start');
}

/** Which tab of the document panel a command shows — the setting's own values. */
type DocumentPanelTab = z.infer<(typeof DOCUMENT_PANEL_SETTING)['schema']>;

/**
 * Each tab's command. Keyed by the setting's own union, so a seventh tab arrives owing a command here. The comments and
 * fields lists keep the ribbon places the audit of 2026-09-23 gave them; the others were reached only from their tab.
 */
const SHOWN_PANELS: Readonly<
  Record<
    DocumentPanelTab,
    {
      readonly id: string;
      readonly icon: IconName;
      readonly title: MessageKey;
      readonly order: number;
      readonly ribbon: readonly Placement[];
    }
  >
> = {
  pages: { id: 'view.show-pages', icon: 'Files', title: SHOW_PAGES_TITLE, order: 10, ribbon: [] },
  bookmarks: { id: 'view.show-bookmarks', icon: 'Bookmark', title: SHOW_BOOKMARKS_TITLE, order: 20, ribbon: [] },
  comments: {
    id: 'view.show-comments',
    icon: 'MessageSquare',
    title: SHOW_COMMENTS_TITLE,
    order: 30,
    // LAST IN MARKUP: the group folds from its end, and the list is also a tab on the left panel, where the marks are
    // not.
    ribbon: [{ surface: 'ribbon', section: 'comment', group: GROUP_MARKUP, order: 59, size: 'small' }],
  },
  forms: {
    id: 'view.show-fields',
    icon: 'ClipboardList',
    title: SHOW_FIELDS_TITLE,
    order: 40,
    // A SECONDARY in Fields since the owner's v5-08, whose Fields group draws the five field tools; the list is the
    // left panel's Forms tab, which the design shows open.
    ribbon: [{ surface: 'ribbon', section: 'forms', group: GROUP_FIELDS, order: 76, prominence: 'secondary' }],
  },
  layers: { id: 'view.show-layers', icon: 'Layers', title: SHOW_LAYERS_TITLE, order: 50, ribbon: [] },
  search: { id: 'view.show-search', icon: 'Search', title: SHOW_SEARCH_TITLE, order: 60, ribbon: [] },
  // REACHED FROM ITS TAB AND FROM REVIEW'S TWO COMMANDS, which open it at their view (ADR-0265); here it is the panel.
  accessibility: { id: 'view.show-accessibility', icon: 'ShieldCheck', title: SHOW_ACCESSIBILITY_TITLE, order: 70, ribbon: [] },
};

/**
 * Moves the page on show one place earlier or later — `movePage`, from Organize › Arrange.
 *
 * ## A placement defect the audit of 2026-09-23 found
 *
 * D2's reorder was done and reachable only by dragging a thumbnail (and Alt+Arrow on one): nothing
 * on the Organize ribbon moved a page. The command is the drag's own, so a move from here and a
 * move by dragging are one command and one undo. Hidden at the end it cannot move past, rather
 * than offered and refused.
 */
export function movePageCommand(deps: DocumentCommandDeps, direction: 'earlier' | 'later'): UiCommand {
  const earlier = direction === 'earlier';
  return {
    id: earlier ? 'document.move-page-earlier' : 'document.move-page-later',
    feedback: VISIBLE,
    icon: earlier ? 'MoveUp' : 'MoveDown',
    title: earlier ? MOVE_PAGE_EARLIER_TITLE : MOVE_PAGE_LATER_TITLE,
    // LAST IN THE GROUP, because these two come and go as the page on show reaches an end: at the
    // end of a group, appearing and hiding moves no other button under the pointer.
    placements: [
      { surface: 'ribbon', section: 'organize', group: GROUP_PAGES, order: earlier ? 26 : 27, prominence: 'secondary', size: 'small' },
    ],
    when: (context) =>
      hasDocument(context) &&
      context.page !== undefined &&
      context.pageCount !== undefined &&
      (earlier ? context.page > 0 : context.page < context.pageCount - 1),
    run: async (context): Promise<void> => {
      const { docId, page } = context;
      if (docId === undefined || page === undefined) return;
      await applyDocumentCommand(deps, docId, { kind: 'movePage', from: page, to: earlier ? page - 1 : page + 1 });
    },
  };
}

export function findCommand(deps: { readonly settings: SettingsStore; readonly presence: PanelPresence }): UiCommand {
  return {
    id: 'document.find',
    feedback: VISIBLE,
    icon: 'Search',
    title: FIND_TITLE,
    shortcut: 'Ctrl+F',
    placements: [
      // EDIT › FIND: the find bar is where D4's find-and-replace and replace-all live. 110 puts the
      // group after Text (from 10) and before Proofing (210): the owner's Text · Find · Proofing ·
      // Language. The v5 Home draws no Find group, so Home's placement went with the design; Ctrl+F
      // reaches it from every section.
      { surface: 'ribbon', section: 'edit', group: GROUP_FIND, order: 110 },
    ],
    when: hasDocument,
    run: (): void => {
      // THE SEARCH PANEL FIRST. Since design pass C the find field lives in §10.3's
      // Search panel, one panel at a time, so with another panel showing there is no
      // field to focus. The setting is the one owner of which panel shows.
      showSearchPanel(deps.settings, deps.presence);
      // A REQUEST THE FIELD TAKES when it renders (`findFocus.ts`), not a focus one frame later: under load the panel
      // was committed after that frame, the lookup found nothing, and the words typed next were lost.
      findFocus.request();
    },
  };
}

/**
 * How the three rotations differ, as data.
 *
 * A factory parameterised by quarter turns rather than three near-identical
 * functions, which is the shape `zoomCommand` and `fitCommand` already take —
 * three copies of a dispatch is three places to get the page index wrong, and
 * this build has shipped that index wrong once.
 *
 * **90° keeps the id and the label it has had since Stage 1.** Renaming it to
 * *Rotate page 90°* for symmetry would rename a control three test cases and a
 * toolbar already name, with no reader asking for it. The other two carry their
 * angle because without it they are three controls nobody can tell apart.
 *
 * The order values continue the toolbar's existing spacing, so the three sit
 * together where the single one was.
 */
const ROTATIONS = {
  // THE THREE TURNS SIDE BY SIDE, each named by its angle on the ribbon (the owner's item 13f: *Rotate 90°, 180°,
  // 270°*). The quarter turn keeps *Rotate page* everywhere else — the page menu, the palette, the menu row — where it
  // stands alone and the angle would be a detail.
  1: { id: 'document.rotate-page', title: ROTATE_PAGE_TITLE, ribbonTitle: RIBBON_ROTATE_90, icon: 'RotateCw', order: 10 },
  2: {
    id: 'document.rotate-page-180',
    title: ROTATE_PAGE_180_TITLE,
    ribbonTitle: RIBBON_ROTATE_180,
    icon: 'RefreshCw',
    order: 11,
  },
  3: {
    id: 'document.rotate-page-270',
    title: ROTATE_PAGE_270_TITLE,
    ribbonTitle: RIBBON_ROTATE_270,
    icon: 'RotateCcw',
    order: 12,
  },
} as const satisfies Record<
  1 | 2 | 3,
  { id: string; title: MessageKey; ribbonTitle?: MessageKey; icon: IconName; order: number }
>;

export function rotatePageCommand(
  deps: DocumentCommandDeps,
  quarterTurns: 1 | 2 | 3 = 1,
): UiCommand {
  const spec = ROTATIONS[quarterTurns];
  const { id, title, icon, order } = spec;
  return {
    id,
    feedback: VISIBLE,
    title,
    // READ OFF THE TABLE rather than spelt here — `in` narrows where a property access on the union does
    // not, and `exactOptionalPropertyTypes` refuses a bare `undefined`.
    ...('ribbonTitle' in spec ? { ribbonTitle: spec.ribbonTitle } : {}),
    icon,
    // THE TABLE'S OWN `order`, so the three rotations sit in the ribbon in the
    // sequence it already fixed. A second number here would be a second opinion
    // about how the three relate. The PAGE MENU carries the quarter turn only
    // (the owner's list, 2026-09-19: *rotate*), and the page it rotates is the
    // one right-clicked, because the menu hands that page in as `context.page`.
    //
    // ORGANIZE › ROTATE, a group of its own after Pages (the owner's item 13f): the three turns side by side, all
    // primary, where they were one primary and two in Pages' More. 24 puts the group after Pages and before Combine at
    // 30, since a group sits where its earliest member does.
    placements: [
      {
        surface: 'ribbon',
        section: 'organize',
        group: GROUP_ROTATE,
        order: 24 + (order - ROTATIONS[1].order),
        size: 'small',
      },
      ...(quarterTurns === 1 ? [{ surface: 'context-menu', context: 'page', order: 10 } as const] : []),
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      // BOTH, and neither is redundant. A document with no current page is a
      // state the type allows and the scroller has not produced — rotating page
      // 0 by default would be the plausible wrong action `SHOWN_PAGE`'s own
      // history is about.
      // THE PAGES ARE `targetPages`' (ADR-0104): the ticked ones in the Organize grid, else the page on show.
      const pages = targetPages(context);
      if (context.docId === undefined || pages.length === 0) return;
      // THE FOUR STEPS ARE IN `applyDocumentCommand`, not here — the refusal
      // report, the version, invariant 18's dialog and their order. They were
      // written inline in this function and moved out when drag-reorder needed
      // the same four from a surface rather than a command.
      await applyDocumentCommand(deps, context.docId, {
        kind: 'rotatePages',
        pages: [...pages],
        quarterTurns,
      });
    },
  };
}

/**
 * Asks how many blank pages and where, then inserts them as ONE command (the owner's O3), so they are one undo step.
 *
 * **The dialog opens on one page after the page on show**, which is what this command did before it asked: a reader
 * on page 7 who asks for a blank page is adding to what they have just read, and an insertion *before* moves the page
 * they are looking at out from under them. `at` is in the DESTINATION frame — `at: pageCount` appends — converted
 * once by the placement row.
 */
export function insertBlankPageCommand(deps: DocumentCommandDeps): UiCommand {
  return {
    id: 'document.insert-blank-page',
    feedback: VISIBLE,
    icon: 'FilePlus',
    title: INSERT_BLANK_PAGE_TITLE,
    ribbonTitle: RIBBON_INSERT_BLANK,
    placements: [
      { surface: 'ribbon', section: 'organize', group: GROUP_PAGES, order: 14, size: 'small' },
      { surface: 'context-menu', context: 'page', order: 20 },
    ],
    when: hasPages,
    run: async (context): Promise<void> => {
      // AFTER THE LAST OF `targetPages` (ADR-0104) is where the dialog opens: the page on show when nothing is ticked,
      // and after a ticked set when one is.
      const last = targetPages(context).at(-1);
      if (context.docId === undefined || context.pageCount === undefined || last === undefined) return;
      const target = context.docId;
      // Closed unanswered is a change of mind, and nothing is inserted.
      const answer = (await deps.ask(INSERT_BLANK_PAGE_DIALOG_ID, { pageCount: context.pageCount, page: last })) as
        | InsertBlankPageAnswer
        | undefined;
      if (answer === undefined) return;
      await applyDocumentCommand(deps, target, {
        kind: 'insertBlankPage',
        at: answer.at,
        count: answer.count,
      });
    },
  };
}

/**
 * Copies the page on screen, placing the copy immediately after it.
 *
 * The same three lines `deletePageCommand` is, and that is the whole shape of a
 * page command once the registry exists — which is what *registered, not wired*
 * means. It sits before delete in the toolbar because a person reaches for it
 * far more often, and because putting the destructive control last is one fewer
 * neighbour for a misclick.
 */
export function duplicatePageCommand(deps: DocumentCommandDeps): UiCommand {
  return {
    id: 'document.duplicate-page',
    feedback: VISIBLE,
    icon: 'CopyPlus',
    title: DUPLICATE_PAGE_TITLE,
    placements: [
      { surface: 'ribbon', section: 'organize', group: GROUP_PAGES, order: 22, size: 'small' },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      // `targetPages`' pages (ADR-0104): the ticked ones in the grid, each copied after itself, in one undo step.
      const pages = targetPages(context);
      if (context.docId === undefined || pages.length === 0) return;
      await applyDocumentCommand(deps, context.docId, {
        kind: 'duplicatePage',
        pages: [...pages],
      });
    },
  };
}

/**
 * Removes the page on screen.
 *
 * ## The page comes from the context, exactly as a rotation's does
 *
 * `context.page` is what the scroller reports as current, and both guards below
 * are load-bearing for `rotatePageCommand`'s reason: deleting page 0 because no
 * page was current is the plausible wrong action, and it is worse here than for
 * a rotation, since a rotation can be undone by looking at the screen and a
 * delete cannot.
 *
 * ## No shortcut, deliberately
 *
 * `Delete` is the obvious chord and it is wrong: the same key removes an
 * annotation, a selection and text, and a command registered on it here would
 * fire while the user's attention is on any of them. The first destructive
 * command in the build does not get the key that is about to be contested — D3
 * decides that, with a focus rule rather than a first-come registration.
 *
 * ## It ASKS FIRST, through the same dialog the Delete key opens
 *
 * This command, the page grid's Delete key, and the ribbon's *Delete…* are now
 * the one way a page is removed: all three open **Delete pages** filled with the
 * target pages, and nothing is deleted until the person confirms (owner,
 * 2026-10-06, CR-COR-06 — the key already asked since 2026-10-05, and a menu or
 * secondary button that still deleted on the first click was the half of the
 * ruling left standing). A right-click *Delete page* and a mis-aimed secondary
 * button now cost a **Cancel**, never a page. `askToDeletePages` is that one
 * path, so this run collects no answer of its own.
 *
 * ## It is undone by a CHECKPOINT
 *
 * `deletePages` is the first command declaring `invertible: false`, so its log
 * entry is terminal and undoing it restores the bytes the bus snapshotted
 * ([ADR-0037](../../../../docs/DECISIONS/0037-checkpoint-restore-and-the-replay-that-is-not-needed.md)).
 */
export function deletePageCommand(deps: DocumentCommandDeps): UiCommand {
  return {
    id: 'document.delete-page',
    feedback: VISIBLE,
    icon: 'FileMinus',
    title: DELETE_PAGE_TITLE,
    placements: [
      // SECONDARY: v5-09's *Delete* is the range dialog, which deletes this page too.
      { surface: 'ribbon', section: 'organize', group: GROUP_PAGES, order: 24, prominence: 'secondary', size: 'small' },
      { surface: 'context-menu', context: 'page', order: 40 },
    ],
    when: hasPages,
    run: async (context): Promise<void> => {
      // `targetPages`' pages (ADR-0104): the ticked ones in the grid, else the page on show. The dialog needs the
      // bound, and `askToDeletePages` holds the one `undefined`-is-a-dismissal gate — so a Cancel here deletes nothing.
      const pages = targetPages(context);
      if (context.docId === undefined || context.pageCount === undefined || pages.length === 0) return;
      await askToDeletePages(deps, context.docId, context.pageCount, pages);
    },
  };
}

/**
 * Asks which pages to delete, then deletes them.
 *
 * ## The FIRST command whose arguments come from a dialog
 *
 * `deletePages` has always taken an array; nothing could send one. This is the
 * surface that can, and it is the mutation-dialog gate's own subject
 * ([ADR-0038](../../../../docs/DECISIONS/0038-a-dialog-answers-the-command-that-opened-it.md)).
 *
 * **The gate is the `undefined`, and it is not a rule.** A dismissed dialog
 * settles with no value, so there is nothing to build a command from — the
 * early return below is the shape rather than a check somebody could forget.
 * A confirmation flag on the props would have been the version that can be
 * forgotten.
 *
 * ## The answer is already zero-based and already validated
 *
 * `parsePageRanges` converts through `pageNumbering.ts` and the dialog's result
 * schema checks what comes back, so this performs no arithmetic on the pages it
 * receives. That is deliberate: the one place the 1-based and 0-based frames
 * meet is that module, and a `- 1` here would be the second.
 *
 * The cast is the narrowing `ask`'s `unknown` leaves — the value has been
 * through `DELETE_PAGES_DIALOG`'s own result schema in `answerOf`, which is the
 * only thing that can produce it.
 */
export function deletePagesCommand(deps: DocumentCommandDeps): UiCommand {
  return {
    id: 'document.delete-pages',
    feedback: VISIBLE,
    icon: 'Trash2',
    title: DELETE_PAGES_COMMAND_TITLE,
    placements: [
      // v5-09's *Delete*, first in Pages.
      { surface: 'ribbon', section: 'organize', group: GROUP_PAGES, order: 10, size: 'small' },
    ],
    when: hasPages,
    run: async (context): Promise<void> => {
      // THE FIELD STARTS WITH `targetPages` (ADR-0104): the ticked ones in the grid, else the page on show.
      const pages = targetPages(context);
      if (context.docId === undefined || context.pageCount === undefined || pages.length === 0) return;
      await askToDeletePages(deps, context.docId, context.pageCount, pages);
    },
  };
}

/**
 * Opens the Delete pages dialog with `pages` in its field, and deletes what it answers — or nothing, when it is
 * dismissed. The one way a page is deleted after asking, shared by every surface that removes a page: the ribbon's
 * *Delete…* (`deletePagesCommand`), the *Delete page* button and right-click item (`deletePageCommand`), and the page
 * grid's Delete key — all ask first by the owner's ruling (CR-COR-06, 2026-10-05 for the key, 2026-10-06 for the rest),
 * so a key pressed or a button clicked by mistake costs a Cancel and never a page.
 */
export async function askToDeletePages(
  deps: DocumentCommandDeps,
  docId: DocId,
  pageCount: number,
  pages: readonly number[],
): Promise<void> {
  const answer = (await deps.ask(DELETE_PAGES_DIALOG_ID, { pageCount, pages: [...pages] })) as
    | DeletePagesAnswer
    | undefined;

  // DISMISSED. Nothing was collected, so nothing is dispatched — and the
  // document has not been touched, which is why the case that holds this
  // asserts the CALL that was not made rather than the state.
  if (answer === undefined) return;

  await applyDocumentCommand(deps, docId, {
    kind: 'deletePages',
    pages: [...answer.pages],
  });
}

/**
 * Asks for margins and a scope, then crops.
 *
 * `deletePagesCommand`'s shape one command along, which is what the dialog seam
 * being a registry entry buys: the second argument-collecting command is three
 * lines and a cast, not a second mechanism.
 *
 * **The scope is not expanded here.** The dialog answers `'all'` or a list and
 * the command passes it through, because expanding it would put one integer per
 * page back on the wire — invariant L11 — and give the kernel a second opinion
 * about what *all* means.
 */
export function cropPagesCommand(deps: DocumentCommandDeps): UiCommand {
  return {
    id: 'document.crop-pages',
    feedback: VISIBLE,
    icon: 'Crop',
    title: CROP_PAGES_COMMAND_TITLE,
    placements: [
      // On the pill too — §10.3 names crop in its list. See `zoomCommand`.
      // ON THE STRIP after zoom, as v5-02 draws it: select · hand · text · zoom in · zoom out · crop ·
      // snapshot · comment.
      { surface: 'quick-toolbar', order: 70 },
      { surface: 'ribbon', section: 'organize', group: GROUP_ADJUST, order: 40, size: 'small' },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      // `targetPages`' pages (ADR-0104): the ticked ones in the grid, else the page on show.
      const pages = targetPages(context);
      if (context.docId === undefined || pages.length === 0) return;
      const answer = (await deps.ask(CROP_PAGES_DIALOG_ID, { pages: [...pages] })) as
        | CropPagesAnswer
        | undefined;
      if (answer === undefined) return;

      await applyDocumentCommand(deps, context.docId, {
        kind: 'cropPages',
        pages: answer.pages === 'all' ? 'all' : [...answer.pages],
        margins: answer.margins,
      });
    },
  };
}

/**
 * Draws a text watermark across pages — **the first command in this file whose
 * writer of record is not MuPDF**
 * ([ADR-0039](../../../../docs/DECISIONS/0039-a-byte-image-writer-round-trips-the-live-session.md)).
 *
 * ## Nothing here knows that, and that is the registry working
 *
 * This function is `cropPagesCommand` with a different dialog id and a
 * different command kind. Which engine draws, where its session comes from, and
 * what becomes of the bytes it produces are all decided by the command's
 * declaration and the bus — so a byte-image writer arriving cost the UI layer
 * one entry, which is what *a feature is finished when it is registered* means
 * when it is true rather than aspirational.
 *
 * ## The scope is passed through, not expanded
 *
 * `cropPagesCommand`'s rule and its reason: the dialog answers `'all'` or a
 * list, and expanding it here would put one integer per page on the wire
 * (invariant L11) and give the kernel a second opinion about what *all* means.
 */
/**
 * Draws headers and footers.
 *
 * `watermarkPagesCommand`'s shape with a different dialog id and command kind,
 * and that is the whole of what a second byte-image command costs the UI layer.
 */
export function headerFooterCommand(deps: DocumentCommandDeps): UiCommand {
  return {
    id: 'document.header-footer',
    feedback: VISIBLE,
    icon: 'PanelTop',
    title: HEADER_FOOTER_COMMAND_TITLE,
    ribbonTitle: RIBBON_HEADER_FOOTER,
    placements: [
      { surface: 'ribbon', section: 'organize', group: GROUP_MARKS, order: 52, size: 'small' },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      const pages = targetPages(context);
      if (context.docId === undefined || pages.length === 0) return;
      // THE COMPUTER'S FONTS, the session's one held list (ADR-0235): a stamp is set in the text boxes' faces.
      const fonts = await fontListOf(deps.client);
      const answer = (await deps.ask(HEADER_FOOTER_DIALOG_ID, { pages: [...pages], fonts })) as
        | HeaderFooterAnswer
        | undefined;
      if (answer === undefined) return;

      await applyDocumentCommand(deps, context.docId, {
        kind: 'headerFooterPages',
        pages: answer.pages === 'all' ? 'all' : [...answer.pages],
        header: answer.header,
        footer: answer.footer,
        family: answer.family,
        fontSize: answer.fontSize,
        marginPoints: answer.marginPoints,
        ...(answer.colour === undefined ? {} : { colour: answer.colour }),
      });
    },
  };
}

/**
 * Stamps a Bates sequence.
 *
 * The third byte-image command, and the third time this file's answer to one is
 * a dialog id and a command kind. That is the registry doing its job: adding a
 * writer of record cost the UI layer nothing, and adding commands to it costs
 * an entry each.
 */
export function batesNumberCommand(deps: DocumentCommandDeps): UiCommand {
  return {
    id: 'document.bates-number',
    feedback: VISIBLE,
    icon: 'Hash',
    title: BATES_NUMBER_COMMAND_TITLE,
    placements: [
      { surface: 'ribbon', section: 'organize', group: GROUP_MARKS, order: 50, size: 'small' },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      const pages = targetPages(context);
      if (context.docId === undefined || pages.length === 0) return;
      const fonts = await fontListOf(deps.client);
      const answer = (await deps.ask(BATES_NUMBER_DIALOG_ID, { pages: [...pages], fonts })) as
        | BatesNumberAnswer
        | undefined;
      if (answer === undefined) return;

      await applyDocumentCommand(deps, context.docId, {
        kind: 'batesNumberPages',
        pages: answer.pages === 'all' ? 'all' : [...answer.pages],
        prefix: answer.prefix,
        suffix: answer.suffix,
        start: answer.start,
        digits: answer.digits,
        edge: answer.edge,
        slot: answer.slot,
        family: answer.family,
        fontSize: answer.fontSize,
        marginPoints: answer.marginPoints,
      });
    },
  };
}

/**
 * Sets a presentation transition on pages.
 *
 * The fourth argument-collecting command in this file and the first routed to
 * **MuPDF** rather than to pdf-lib — which this function cannot tell and does
 * not need to. Which engine writes a command is its declaration's business, and
 * the registry is what makes that true rather than a convention.
 */
export function pageTransitionCommand(deps: DocumentCommandDeps & WritesAFile): UiCommand {
  return {
    id: 'document.page-transition',
    // A TRANSITION PLAYS ONLY WHEN THE DOCUMENT IS PRESENTED, so nothing on the page shows it was set.
    feedback: TOASTS,
    icon: 'Presentation',
    title: PAGE_TRANSITION_COMMAND_TITLE,
    ribbonTitle: RIBBON_PAGE_TRANSITION,
    placements: [
      { surface: 'ribbon', section: 'organize', group: GROUP_ADJUST, order: 46, prominence: 'secondary', size: 'small' },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      const pages = targetPages(context);
      if (context.docId === undefined || pages.length === 0) return;
      const answer = (await deps.ask(PAGE_TRANSITION_DIALOG_ID, { pages: [...pages] })) as
        | PageTransitionAnswer
        | undefined;
      if (answer === undefined) return;

      // OUT OF SIGHT: a transition plays only when the document is presented, so the page shows nothing new.
      const applied = await applyDocumentCommand(deps, context.docId, {
        kind: 'setPageTransition',
        pages: answer.pages === 'all' ? 'all' : [...answer.pages],
        style: answer.style,
        durationSeconds: answer.durationSeconds,
      });
      if (applied) confirmDone(deps, TOAST_TRANSITION_SET);
    },
  };
}

/**
 * Resizes pages to a target size, scaling their content to fit.
 *
 * **The dialog answers the command** (ADR-0038): its result is the two numbers
 * and the scope the command carries, and nothing here recomputes a size from
 * something the dialog also had.
 */
export function resizePagesCommand(deps: DocumentCommandDeps): UiCommand {
  return {
    id: 'document.resize-pages',
    feedback: VISIBLE,
    icon: 'Scaling',
    title: RESIZE_PAGES_COMMAND_TITLE,
    placements: [
      { surface: 'ribbon', section: 'organize', group: GROUP_ADJUST, order: 42, size: 'small' },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      const pages = targetPages(context);
      if (context.docId === undefined || pages.length === 0) return;
      const answer = (await deps.ask(RESIZE_PAGES_DIALOG_ID, { pages: [...pages] })) as
        | ResizePagesAnswer
        | undefined;
      if (answer === undefined) return;

      await applyDocumentCommand(deps, context.docId, {
        kind: 'resizePages',
        pages: answer.pages === 'all' ? 'all' : [...answer.pages],
        widthPoints: answer.widthPoints,
        heightPoints: answer.heightPoints,
      });
    },
  };
}

/**
 * Builds a table of contents from the document's bookmarks, at the front.
 *
 * ## IT SHOWS THE ENTRIES FIRST, and what the person leaves is what is written
 *
 * The outline is read (every part, to a contents page's bound) and opened in a dialog where each entry can be renamed,
 * moved, nested, deleted and added to; *Insert* sends the rows as they were left, in ONE `generateToc` (ADR-0197). A
 * document with no bookmarks opens the review empty rather than being refused — a document is never refused for lacking
 * them. The rows' pages are against the version they were read at, and a write is refused if the document's version is
 * another by then.
 *
 * ## At the FRONT, and that is where it goes until a dialog says otherwise
 *
 * `at: 0`, which is where a table of contents is in every document that has
 * one. `insertBlankPageCommand`'s *after the page being read* is the right rule
 * for a page a person is adding to what they are reading, and the wrong one
 * here: a table of contents in the middle of a document is not a placement
 * anybody chose.
 */
export function generateTocCommand(deps: DocumentCommandDeps & { readonly toast: ShowToast }): UiCommand {
  return {
    id: 'document.generate-toc',
    feedback: VISIBLE,
    icon: 'ListOrdered',
    title: GENERATE_TOC_COMMAND_TITLE,
    ribbonTitle: RIBBON_GENERATE_TOC,
    placements: [
      { surface: 'ribbon', section: 'organize', group: GROUP_MARKS, order: 58, size: 'small' },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      if (context.docId === undefined) return;

      const { docId } = context;
      // THE OUTLINE, every part of it up to a contents page's bound: these are the entries the person reviews (ADR-0197),
      // and the version they were read at is what the write is checked against.
      const entries: OutlineEntry[] = [];
      let version: DocVersion | undefined;
      let tooLong = false;
      let from: number | null = 0;
      while (from !== null && !tooLong) {
        const part = await deps.client['document.destinations']({ docId, from });
        if (!part.ok) {
          reportProblem(deps, part.error);
          return;
        }
        version = part.value.version;
        entries.push(...part.value.destinations);
        // PAST WHAT A WRITER'S CHANNEL CARRIES (`MAX_TOC_ENTRIES`, `MAX_TOC_TITLE_CHARACTERS`): not refused, and not read any
        // further. The review says so and Insert writes the document's own bookmarks as they are.
        tooLong =
          entries.length > MAX_TOC_ENTRIES ||
          part.value.truncated ||
          entries.some((entry) => entry.title.length > MAX_TOC_TITLE_CHARACTERS);
        from = part.value.next;
      }
      if (version === undefined) return;

      // A DOCUMENT WITH NO BOOKMARKS IS NOT REFUSED: the review opens with no rows and the person adds their own.
      const answer = GENERATE_TOC_RESULT.safeParse(
        await deps.ask(GENERATE_TOC_DIALOG_ID, {
          entries: tooLong ? [] : entries,
          pageCount: context.pageCount ?? 1,
          tooLong,
        }),
      );
      if (!answer.success) return;

      // THE DOCUMENT AS IT STANDS NOW, read again: the rows' page numbers are against `version`, and a page moved or deleted
      // since would make a typed number wrong while it looked right. The dialog is modal, so this is the guard for what
      // should not happen rather than a case that does (ADR-0197 Decision 3).
      const now = await deps.client['document.destinations']({ docId, from: 0 });
      if (!now.ok) {
        reportProblem(deps, now.error);
        return;
      }
      if (now.value.version !== version) {
        deps.toast('problem', TOAST_TOC_STALE);
        return;
      }

      // NO ROWS ANSWERED is the document's own outline as it stands, which the bus reads in the lane; rows answered are
      // the person's, written in place of it.
      await applyDocumentCommand(deps, docId, {
        kind: 'generateToc',
        at: 0,
        ...(answer.data.entries === undefined ? {} : { entries: answer.data.entries }),
      });
    },
  };
}

/**
 * Copies every page of another document — open, or a file picked from the dialog — into this one, at the start, at
 * the end, or after a page.
 *
 * ## Every page, and that is what separates this row from *insert from PDF*
 *
 * *Combine these documents* takes each whole; *put these pages here* is the
 * row that chooses pages. Both are `mergeDocument`. The position the owner asked
 * for (item 13d) is the three places a whole document goes, *at the end* first.
 *
 * ## The choices come from the CONTEXT, filtered by `askAboutSource`
 *
 * `context.openDocuments` is `App.tsx`'s `tabs`, the list the compare picker
 * already takes. It includes the focused document by design, so the filter is
 * the command's — the dialog receives a list that never contains the target,
 * which is what makes *merge a document into itself* unrepresentable rather
 * than refused.
 *
 * ## No other document open is a SENTENCE, not an absent control
 *
 * `when` is `hasDocument` rather than *has a second document*. Hiding merge
 * whenever one document is open makes it undiscoverable in exactly the state a
 * reader is in when they want it; the dialog opens and says so beside
 * *Choose file…*.
 */
export function mergeDocumentCommand(deps: SourceCommandDeps): UiCommand {
  return {
    id: 'document.merge',
    feedback: VISIBLE,
    icon: 'Merge',
    title: MERGE_DOCUMENT_COMMAND_TITLE,
    ribbonTitle: RIBBON_MERGE,
    placements: [
      { surface: 'ribbon', section: 'organize', group: GROUP_COMBINE, order: 30, size: 'small' },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      const target = context.docId;
      const { pageCount } = context;
      if (target === undefined || pageCount === undefined) return;

      // NO CAST ON THE WAY OUT. `DocId` is a branded string, so it satisfies
      // the dialog's `z.string()` props without one — the brand is only in
      // the way coming back, where `mergeDocumentSchema` re-applies it.
      const asked = await askAboutSource(
        deps,
        context,
        target,
        (choices, source, draft) => deps.ask(MERGE_DOCUMENT_DIALOG_ID, { choices, source, pageCount, draft }),
        (answered) => MERGE_DOCUMENT_RESULT.safeParse(answered).data,
      );
      if (asked === undefined) return;

      await applyDocumentCommand(deps, target, {
        kind: 'mergeDocument',
        // ONE COMMAND FOR EVERY DOCUMENT, in the person's order (ADR-0152), and EVERY PAGE of each: choosing some is
        // Insert from PDF's question. THE SCHEMA BRANDS EACH ID. The dialog answers plain strings because a dialog
        // result is renderer-side text until a command builds a payload, and `mergeDocumentSchema`'s `docIdSchema` is
        // the one place that transform happens (B3a).
        // THE PAGES EACH ROW CHOSE (ADR-0195), or every page: a row nobody typed in is the merge it always was.
        documents: asked.answer.documents.map((part) => ({ source: part.docId as DocId, sourcePages: part.pages })),
        // ALREADY ZERO-BASED, converted once in the dialog.
        at: asked.answer.at,
      });
    },
  };
}

/**
 * Inserts chosen pages of another document — open, or a file picked from the dialog — before or after a page.
 *
 * ## The SAME command as merge, and that is the point
 *
 * `mergeDocument` with a position the reader picks. A second command kind would
 * be one operation declared twice, with two grafts to keep in step;
 * `openDocument.ts` states the shape — *"one implementation with two triggers,
 * which is not a second wiring place."* The source's pages are the same field
 * on both (`sourcePagesSchema`).
 *
 * The two surfaces exist because the intents differ: *combine these* and *put
 * these pages here* are different things to ask for.
 */
export function insertFromPdfCommand(deps: SourceCommandDeps): UiCommand {
  return {
    id: 'document.insert-from-pdf',
    feedback: VISIBLE,
    icon: 'FileInput',
    title: INSERT_FROM_PDF_COMMAND_TITLE,
    ribbonTitle: RIBBON_INSERT_FROM_PDF,
    placements: [
      // v5-09's *Insert*: pages from another PDF. A blank page and an image are its secondaries.
      { surface: 'ribbon', section: 'organize', group: GROUP_PAGES, order: 12, size: 'small' },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      const target = context.docId;
      const { pageCount, page } = context;
      if (target === undefined || pageCount === undefined || page === undefined) return;

      const asked = await askAboutSource(
        deps,
        context,
        target,
        (choices, source, draft) => deps.ask(INSERT_FROM_PDF_DIALOG_ID, { choices, source, pageCount, page, draft }),
        (answered) => INSERT_FROM_PDF_RESULT.safeParse(answered).data,
      );
      if (asked === undefined) return;

      await applyDocumentCommand(deps, target, {
        kind: 'mergeDocument',
        documents: [{ source: asked.answer.source as DocId, sourcePages: asked.answer.sourcePages }],
        // ALREADY ZERO-BASED. The dialog performed the one conversion, which is
        // `pageNumbering.ts`' rule — a command that subtracted one here would be
        // the second place that arithmetic lives.
        at: asked.answer.at,
      });
    },
  };
}

/**
 * Replaces the pages it acts on with chosen pages of another document — open, or a file picked from the dialog.
 *
 * ## Its OWN command kind, where insert-from-PDF is a second surface
 *
 * The distinction is what the operation does rather than what it is called: a
 * replace **destroys pages**, and merge does not. Composing it from
 * `deletePages` plus `mergeDocument` would put two entries in the log, so one
 * action would take two undos and the document could rest between them with a
 * page gone and nothing in its place.
 *
 * ## The pages are `targetPages`', not a field
 *
 * The ticked pages, else the page on show (ADR-0104). The dialog states which
 * rather than asking, because a control that destroys pages must let the reader
 * check they are the right ones.
 */
export function replacePageCommand(deps: SourceCommandDeps): UiCommand {
  return {
    id: 'document.replace-page',
    feedback: VISIBLE,
    icon: 'Replace',
    title: REPLACE_PAGE_COMMAND_TITLE,
    placements: [
      { surface: 'ribbon', section: 'organize', group: GROUP_PAGES, order: 20, size: 'small' },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      const target = context.docId;
      const pages = targetPages(context);
      // THE VERSION THE PAGES WERE READ AT, so a page inserted or moved while the
      // dialog was up is refused by the bus rather than replacing the page that took
      // its index. Present exactly when `docId` is.
      if (target === undefined || context.version === undefined || pages.length === 0) return;

      const asked = await askAboutSource(
        deps,
        context,
        target,
        (choices, source, draft) => deps.ask(REPLACE_PAGE_DIALOG_ID, { choices, source, pages: [...pages], draft }),
        (answered) => REPLACE_PAGE_RESULT.safeParse(answered).data,
      );
      if (asked === undefined) return;

      await applyDocumentCommand(deps, target, {
        kind: 'replacePage',
        // THE SCHEMA BRANDS IT, `mergeDocumentCommand`'s note.
        source: asked.answer.source as DocId,
        pages: [...pages],
        sourcePages: asked.answer.sourcePages,
        version: context.version,
      });
    },
  };
}

/**
 * Lays a chosen page of another document — open, or a file picked from the dialog — over a page of this one, as a
 * layer ([ADR-0064](../../../../docs/DECISIONS/0064-a-page-imported-as-a-layer-is-mupdfs-because-the-layer-is.md)),
 * then shows the Layers tab, where the new layer is the row a person hides it by.
 *
 * ## The layer's NAME is the chosen tab's, read from the choice offered
 *
 * The Layers panel shows a group's `/Name` as its row, and this side is the one holding
 * tab names. It is looked up from `choices` by the id the dialog answered, never taken
 * from the dialog, so a name that was not a tab's cannot reach the payload.
 *
 * ## The page is `targetPages`' first, and its version travels with it
 *
 * The selected page, else the page on show (ADR-0104); a layer goes on one page, so of
 * several ticked the first is the one, and the dialog's sentence names it.
 * `replacePageCommand`'s reason for the version: a page inserted or moved while the dialog
 * is up would put the layer on another page, so the bus refuses a stale version.
 */
export function importPageAsLayerCommand(deps: SourceCommandDeps & PanelDeps): UiCommand {
  return {
    id: 'document.import-page-as-layer',
    feedback: VISIBLE,
    icon: 'Layers',
    title: IMPORT_PAGE_AS_LAYER_COMMAND_TITLE,
    ribbonTitle: RIBBON_IMPORT_LAYER,
    placements: [
      { surface: 'ribbon', section: 'organize', group: GROUP_PAGES, order: 28, prominence: 'secondary', size: 'small' },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      const target = context.docId;
      const [page] = [...targetPages(context)].sort((a, b) => a - b);
      if (target === undefined || page === undefined || context.version === undefined) return;

      const asked = await askAboutSource(
        deps,
        context,
        target,
        (choices, source, draft) => deps.ask(IMPORT_PAGE_AS_LAYER_DIALOG_ID, { choices, source, page, draft }),
        (answered) => IMPORT_PAGE_AS_LAYER_RESULT.safeParse(answered).data,
      );
      if (asked === undefined) return;

      const chosen = asked.choices.find((choice) => choice.docId === asked.answer.source);
      if (chosen === undefined) return;
      const applied = await applyDocumentCommand(deps, target, {
        kind: 'importPageAsLayer',
        source: chosen.docId as DocId,
        sourcePage: asked.answer.sourcePage,
        name: chosen.name,
        at: page,
        version: context.version,
      });
      // THE LAYER IS READ IN ITS TAB: shown once it exists, and not for a refusal, which says itself.
      if (applied) showDocumentPanel(deps, 'layers');
    },
  };
}

/**
 * Fills pages with a background colour the person chose.
 *
 * The dialog offers paper tints through the application's one colour control (`ColourChoice.tsx`, the Properties
 * tab's too) and the shared page scope. It starts on a cream strong enough to see on a white page, because a default
 * nobody can see on screen reads as a command that did nothing. A dismissal sends nothing.
 */
export function pageBackgroundCommand(deps: DocumentCommandDeps): UiCommand {
  return {
    id: 'document.page-background',
    feedback: VISIBLE,
    icon: 'PaintBucket',
    title: PAGE_BACKGROUND_COMMAND_TITLE,
    ribbonTitle: RIBBON_PAGE_BACKGROUND,
    placements: [
      { surface: 'ribbon', section: 'organize', group: GROUP_MARKS, order: 56, size: 'small' },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      // THE PAGES ARE `targetPages`' (ADR-0104), for the scope's first choice: the ticked ones, else the page on show.
      const pages = targetPages(context);
      if (context.docId === undefined || pages.length === 0) return;
      const answer = PAGE_BACKGROUND_RESULT.safeParse(await deps.ask(PAGE_BACKGROUND_DIALOG_ID, { pages: [...pages] }));
      if (!answer.success) return;
      const { pages: chosen, red, green, blue } = answer.data;
      await applyDocumentCommand(deps, context.docId, {
        kind: 'setPageBackground',
        pages: chosen === 'all' ? 'all' : [...chosen],
        red,
        green,
        blue,
      });
    },
  };
}

export function watermarkPagesCommand(deps: DocumentCommandDeps): UiCommand {
  return {
    id: 'document.watermark-pages',
    feedback: VISIBLE,
    icon: 'Droplet',
    title: WATERMARK_PAGES_COMMAND_TITLE,
    placements: [
      { surface: 'ribbon', section: 'organize', group: GROUP_MARKS, order: 54, size: 'small' },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      const pages = targetPages(context);
      if (context.docId === undefined || pages.length === 0) return;
      const fonts = await fontListOf(deps.client);
      const answer = await askWatermark(deps, { pages: [...pages], fonts });
      if (answer === undefined) return;
      await applyDocumentCommand(deps, context.docId, watermarkCommandOf(answer, answer.pages === 'all' ? 'all' : [...answer.pages], false));
    },
  };
}

/**
 * Opens the Watermark window and answers what it settled on, asking main for a picture each time *Choose a picture…* is
 * pressed (ADR-0300 Decision 4): the window answers with everything it holds, main's picker runs, and the window is
 * asked again with that and the picture's name. A cancelled picker brings the window back as it was. `undefined` is a
 * window the person closed.
 */
async function askWatermark(
  deps: Pick<DocumentCommandDeps, 'ask' | 'client'>,
  props: Readonly<Record<string, unknown>>,
): Promise<WatermarkPagesAnswer | WatermarkPictureAnswer | undefined> {
  let picked: PickedWatermark | undefined;
  let draft: WatermarkDraft | undefined;
  for (;;) {
    const answered = WATERMARK_ANSWERS.safeParse(
      await deps.ask(WATERMARK_PAGES_DIALOG_ID, {
        ...props,
        ...(picked === undefined ? {} : { picked }),
        ...(draft === undefined ? {} : { draft }),
      }),
    );
    if (!answered.success) return undefined;
    if (!('pick' in answered.data)) return answered.data;
    draft = answered.data.pick;
    const answer = await deps.client['watermark.pickPicture']({});
    if (!answer.ok) {
      reportProblem(deps, answer.error);
      return undefined;
    }
    if (answer.value.kind === 'picked') {
      picked = { handle: answer.value.handle, name: answer.value.name };
    } else if (answer.value.kind !== 'cancelled') {
      // REFUSED BY ITS BYTES OR ITS SIZE: said before the window is asked again, with the picture chosen before it, if any.
      await deps.ask(
        INSERT_IMAGE_PROBLEM_DIALOG_ID,
        answer.value.kind === 'too-large' ? fileTooLargeProblem(answer.value) : { reason: 'unreadable' as const },
      );
    }
  }
}

/**
 * The command a Watermark window's answer means: words, a picture by its handle, or on Edit the picture already there with
 * another look. `replace` is Edit's (ADR-0246 Decision 3), and the last of the three is always one.
 */
function watermarkCommandOf(
  answer: WatermarkPagesAnswer | WatermarkPictureAnswer,
  pages: PageSet | 'all',
  replace: boolean,
): DispatchableCommand {
  const replaces = replace ? { replace: true as const } : {};
  if ('text' in answer) {
    const { pages: _scope, colour, ...settings } = answer;
    return { kind: 'watermarkPages', ...settings, ...(colour === undefined ? {} : { colour }), pages, ...replaces };
  }
  const { pages: _scope, picked, ...look } = answer;
  if (picked === undefined) return { kind: 'restyleWatermarkPicture', ...look, pages };
  return { kind: 'watermarkPicture', ...look, picked, pages, ...replaces };
}

/**
 * How Edit and Remove of one kind of page stamp are told apart from the other two (ADR-0246): the window Edit reopens,
 * the shape its recorded settings are read with, the command Edit sends, and the six commands' ids, names and places.
 *
 * A TABLE, so the three kinds are one rule with three rows: Edit reads, fills the window and replaces in one command;
 * Remove reads and removes in one command; both say in words what they left. A kind written as its own pair of functions
 * would be the place a fourth step lands in two of the three.
 */
interface MarkKindRow<TSettings> {
  readonly dialog: string;
  readonly settings: z.ZodType<TSettings>;
  /** How the window is asked, where one asking is not the whole of it; absent, {@link dialog} is asked once. */
  readonly open?: (deps: Pick<DocumentCommandDeps, 'ask' | 'client'>, props: Readonly<Record<string, unknown>>) => Promise<unknown>;
  /** The dialog's answer, as Edit's command: the add command with the read's pages and `replace` (Decision 3). */
  readonly edit: (answer: unknown, pages: PageSet) => DispatchableCommand | undefined;
  readonly editId: string;
  readonly editTitle: MessageKey;
  readonly removeId: string;
  readonly removeTitle: MessageKey;
  readonly icon: IconName;
  /** Where Edit sits in Organize › Marks' *Edit marks* menu; Remove sits after it. */
  readonly order: number;
}

const MARK_KINDS: Readonly<Record<PageMarkKind, MarkKindRow<unknown>>> = {
  watermark: {
    dialog: WATERMARK_PAGES_DIALOG_ID,
    settings: WATERMARK_RECORD,
    // THE WATERMARK'S WINDOW may ask for a picture on the way to its answer (ADR-0300).
    open: askWatermark,
    edit: (answer, pages) => {
      const read = WATERMARK_ANSWERS.safeParse(answer);
      if (!read.success || 'pick' in read.data) return undefined;
      return watermarkCommandOf(read.data, pages, true);
    },
    editId: 'document.edit-watermark',
    editTitle: EDIT_WATERMARK_COMMAND_TITLE,
    removeId: 'document.remove-watermark',
    removeTitle: REMOVE_WATERMARK_COMMAND_TITLE,
    icon: 'Droplet',
    order: 10,
  },
  headerFooter: {
    dialog: HEADER_FOOTER_DIALOG_ID,
    settings: HEADER_FOOTER_SETTINGS,
    edit: (answer, pages) => {
      const read = HEADER_FOOTER_RESULT.safeParse(answer);
      if (!read.success) return undefined;
      const { pages: _scope, ...settings } = read.data;
      return { kind: 'headerFooterPages', ...settings, pages, replace: true };
    },
    editId: 'document.edit-header-footer',
    editTitle: EDIT_HEADER_FOOTER_COMMAND_TITLE,
    removeId: 'document.remove-header-footer',
    removeTitle: REMOVE_HEADER_FOOTER_COMMAND_TITLE,
    icon: 'PanelTop',
    order: 20,
  },
  bates: {
    dialog: BATES_NUMBER_DIALOG_ID,
    settings: BATES_NUMBER_SETTINGS,
    edit: (answer, pages) => {
      const read = BATES_NUMBER_RESULT.safeParse(answer);
      if (!read.success) return undefined;
      const { pages: _scope, ...settings } = read.data;
      return { kind: 'batesNumberPages', ...settings, pages, replace: true };
    },
    editId: 'document.edit-bates',
    editTitle: EDIT_BATES_COMMAND_TITLE,
    removeId: 'document.remove-bates',
    removeTitle: REMOVE_BATES_COMMAND_TITLE,
    icon: 'Hash',
    order: 30,
  },
};

/**
 * Where each kind of page stamp is, or `undefined` once a refusal has been said: `document.pageMarks` (ADR-0246
 * Decision 2).
 */
async function readPageMarks(deps: DocumentCommandDeps, docId: DocId): Promise<PageMarksRead | undefined> {
  const answer = await deps.client['document.pageMarks']({ docId });
  if (!answer.ok) {
    reportProblem(deps, answer.error);
    return undefined;
  }
  return answer.value.marks;
}

/**
 * The settings Monstera recorded on a kind's stamps, read with the window's own shape, or `undefined` where none were
 * recorded or the record is not one this version can read: the window then opens on its defaults, and the redraw still
 * replaces every stamp of the kind. A record is the document's content, so one that does not parse is an answer, not
 * a fault.
 */
function recordedSettingsOf<TSettings>(row: MarkKindRow<TSettings>, recorded: string | null): TSettings | undefined {
  if (recorded === null) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(recorded);
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
  const read = row.settings.safeParse(value);
  return read.success ? read.data : undefined;
}

/**
 * Says what a kind's Edit or Remove did not reach (ADR-0246 Decisions 5 and 6): none of the kind at all, another
 * program's mark inside a page's own content, or an older Monstera's stamp. Silent when there is nothing to say.
 */
function tellLeftMarks(deps: DocumentCommandDeps, kind: PageMarkKind, marks: PageMarksRead): void {
  const none = marks[kind].pages === null;
  const { inline } = marks[kind];
  if (!none && inline === 0 && marks.older === 0) return;
  void deps.ask(PAGE_MARKS_NOTICE_DIALOG_ID, { kind, none, older: marks.older, inline });
}

/**
 * Organize › Marks › *Edit marks* › Edit watermark…, and its siblings for headers and footers and Bates numbers
 * (ADR-0246 Decision 3): the add window reopened on the settings the stamp recorded, and its answer sent as the add
 * command with `replace`, on every page the stamp is on, so the change is one undo step.
 */
export function editPageMarksCommand(kind: PageMarkKind): (deps: DocumentCommandDeps) => UiCommand {
  const row = MARK_KINDS[kind];
  return (deps) => ({
    id: row.editId,
    feedback: VISIBLE,
    icon: row.icon,
    title: row.editTitle,
    placements: [
      { surface: 'ribbon', section: 'organize', group: GROUP_MARKS, order: 60 + row.order, menu: RIBBON_EDIT_MARKS },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      const pages = targetPages(context);
      if (context.docId === undefined || pages.length === 0) return;
      const docId = context.docId;
      const marks = await readPageMarks(deps, docId);
      if (marks === undefined) return;
      const found = marks[kind].pages;
      if (found === null) {
        tellLeftMarks(deps, kind, marks);
        return;
      }
      const editing = recordedSettingsOf(row, marks[kind].settings);
      const fonts = await fontListOf(deps.client);
      const props = { pages: [...pages], fonts, ...(editing === undefined ? {} : { editing }) };
      const answer = await (row.open === undefined ? deps.ask(row.dialog, props) : row.open(deps, props));
      if (answer === undefined) return;
      const command = row.edit(answer, found);
      if (command === undefined) return;
      if (await applyDocumentCommand(deps, docId, command)) tellLeftMarks(deps, kind, marks);
    },
  });
}

/**
 * Organize › Marks › *Edit marks* › Remove watermark, and its siblings (ADR-0246 Decision 4): every stamp of the kind
 * that can be removed, off every page, in one command and so one undo step. Nothing is asked first: Undo takes it back.
 */
export function removePageMarksCommand(kind: PageMarkKind): (deps: DocumentCommandDeps) => UiCommand {
  const row = MARK_KINDS[kind];
  return (deps) => ({
    id: row.removeId,
    feedback: VISIBLE,
    icon: 'Eraser',
    title: row.removeTitle,
    placements: [
      { surface: 'ribbon', section: 'organize', group: GROUP_MARKS, order: 61 + row.order, menu: RIBBON_EDIT_MARKS },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      if (context.docId === undefined) return;
      const docId = context.docId;
      const marks = await readPageMarks(deps, docId);
      if (marks === undefined) return;
      if (marks[kind].pages === null) {
        tellLeftMarks(deps, kind, marks);
        return;
      }
      if (await applyDocumentCommand(deps, docId, { kind: 'removePageMarks', marks: kind })) tellLeftMarks(deps, kind, marks);
    },
  });
}

/**
 * Asks the engine which pages are the same page, then offers to remove the
 * extra copies.
 *
 * ## TWO ROUND TRIPS, and the first one is a read
 *
 * The report is a query and removing the copies is a command, which is why
 * there is no single channel that does both: a mutating read would be the
 * second wiring place, and its changes would be ones no undo could reach.
 *
 * ## The dialog opens even when nothing was found
 *
 * A command that silently did nothing is one a person presses twice. *Found
 * nothing* said out loud is the difference between a measurement and a control
 * that appears broken — the same reason `nothing-to-undo` is an outcome rather
 * than a silence.
 *
 * A failed read is reported and the dialog is not opened: a dialog headed
 * *duplicate pages* over a document that could not be walked is a list of none
 * that means *could not look*.
 */
export function findDuplicatePagesCommand(deps: DocumentCommandDeps): UiCommand {
  return {
    id: 'document.find-duplicate-pages',
    feedback: RESULT_DIALOG,
    icon: 'CopyCheck',
    title: FIND_DUPLICATES_COMMAND_TITLE,
    ribbonTitle: RIBBON_FIND_DUPLICATES,
    placements: [
      { surface: 'ribbon', section: 'organize', group: GROUP_PAGES, order: 29, prominence: 'secondary', size: 'small' },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      if (context.docId === undefined) return;
      const found = await deps.client['document.duplicatePages']({ docId: context.docId });
      if (!found.ok) {
        reportProblem(deps, found.error);
        return;
      }

      const answer = (await deps.ask(DUPLICATE_PAGES_DIALOG_ID, {
        groups: found.value.groups.map((group) => ({ pages: [...group.pages] })),
        truncated: found.value.truncated,
      })) as DuplicatePagesAnswer | undefined;
      if (answer === undefined) return;

      await applyDocumentCommand(deps, context.docId, {
        kind: 'deletePages',
        pages: [...answer.pages],
      });
    },
  };
}

/**
 * Steps one entry back in the document's command log.
 *
 * `Ctrl+Z` because that is what every application this one replaces uses, and
 * because a chord is a property of the command rather than an entry in a keymap
 * — declaring it here is the whole of registering it.
 *
 * **`nothing-to-undo` is a success that changed nothing**, which is why the
 * callback is not made for it. The log being empty is where every document
 * starts; treating it as a failure would put a message in front of a user who
 * pressed a key one time too many.
 */
/**
 * An undo or a redo planned ahead of its drawing (ADR-0261 Decision 4): from the inverse of the planned op that produced
 * the version now, or the op an undo put back. `null` where nothing planned produced it — a delete's undo among them,
 * whose pages no view holds — and the step is then drawn when the page draws it.
 */
function planHistoryStep(
  deps: DocumentCommandDeps,
  docId: DocId,
  direction: 'undo' | 'redo',
): { readonly answered: (version: DocVersion) => void; readonly refused: () => void } | null {
  const planning = deps.pagePlanning?.(docId);
  if (planning?.view === undefined) return null;
  const { plans, storeVersion, view } = planning;
  // NOTHING ELSE UNANSWERED: an undo is not in the lane, so a command still in flight would land on either side of it.
  if (laneOf(deps.client, docId).inFlight !== 0 || plans.getSnapshot().some((each) => each.produced === undefined)) return null;
  const op = direction === 'undo' ? plans.undoOf(storeVersion) : plans.redoOf(storeVersion);
  if (op === null) return null;
  const handle = plans.propose(op, storeVersion, view.version);
  if (handle === null) return null;
  return {
    answered: (version) => {
      plans.answered(handle, version);
      // AN UNDO'S REDO repeats the op the undo put back, which is the inverse of the inverse it was planned with.
      const forward = direction === 'undo' ? inverseOf(op) : null;
      if (forward !== null) plans.undone(forward, version);
    },
    refused: () => {
      plans.refused();
    },
  };
}

export function undoCommand(deps: DocumentCommandDeps): UiCommand {
  return {
    id: 'document.undo',
    feedback: VISIBLE,
    icon: 'Undo2',
    title: UNDO_TITLE,
    shortcut: 'Ctrl+Z',
    // ONE STEP BACK per repeat, as every editor's held Ctrl+Z.
    repeats: true,
    placements: [
      // IN FILE, as v5-02 draws Open · Save · Print · Undo · Redo in one group. AN ICON, with Redo a column of two, so
      // Home holds every tool at 1280 (the owner, 2026-11-06; ADR-0284's correction of that date).
      { surface: 'ribbon', section: 'home', group: GROUP_FILE, order: 24, size: 'icon' },
      // EDIT's FIRST, as every Windows application draws it (ADR-0107).
      { surface: 'menu-bar', menu: 'edit', group: 0, order: 10 },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      const docId = context.docId;
      if (docId === undefined) return;
      // THE VERSION MOVES and the page is read again (ADR-0278): asked first where an editor holds refused words.
      if (editorHoldsWords() && !(await leaveOpenEditor())) return;
      const step = planHistoryStep(deps, docId, 'undo');
      let answer = await countedAs('writes', () => deps.client['document.undo']({ docId }));
      // MEMORY RAN OUT, PROVEN (ADR-0253): the memory window, and *Try again* asks for the same undo again.
      while (!answer.ok && answer.error.code === 'out-of-memory') {
        if (!(await triedAgainAfterMemory(deps, answer.error.detail))) {
          step?.refused();
          return;
        }
        answer = await countedAs('writes', () => deps.client['document.undo']({ docId }));
      }
      if (!answer.ok) {
        step?.refused();
        if (answer.error.code !== 'out-of-memory') reportProblem(deps, answer.error);
        return;
      }
      if (answer.value.kind !== 'undone') {
        step?.refused();
        return;
      }
      deps.onApplied({
        version: answer.value.version,
        byteLength: answer.value.byteLength,
        changedPages: answer.value.changedPages,
      });
      step?.answered(answer.value.version);
    },
  };
}

/**
 * Steps one entry forward over what undo stepped back — Home › History beside Undo, where the
 * owner's design draws it.
 *
 * **`Ctrl+Y`**, the Windows chord for it. `nothing-to-redo` changed nothing, so the view is not
 * rebuilt — undo's reasoning, one direction along.
 */
export function redoCommand(deps: DocumentCommandDeps): UiCommand {
  return {
    id: 'document.redo',
    feedback: VISIBLE,
    icon: 'Redo2',
    title: REDO_TITLE,
    shortcut: 'Ctrl+Y',
    // THE OTHER REDO a person's hands know (ADR-0111), from nearly every editor that is not Windows' own.
    alsoShortcuts: ['Ctrl+Shift+Z'],
    repeats: true,
    placements: [
      { surface: 'ribbon', section: 'home', group: GROUP_FILE, order: 26, size: 'icon' },
      { surface: 'menu-bar', menu: 'edit', group: 0, order: 20 },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      const docId = context.docId;
      if (docId === undefined) return;
      // THE VERSION MOVES and the page is read again (ADR-0278): asked first where an editor holds refused words.
      if (editorHoldsWords() && !(await leaveOpenEditor())) return;
      const step = planHistoryStep(deps, docId, 'redo');
      let answer = await countedAs('writes', () => deps.client['document.redo']({ docId }));
      // MEMORY RAN OUT, PROVEN (ADR-0253): the memory window, and *Try again* asks for the same redo again.
      while (!answer.ok && answer.error.code === 'out-of-memory') {
        if (!(await triedAgainAfterMemory(deps, answer.error.detail))) {
          step?.refused();
          return;
        }
        answer = await countedAs('writes', () => deps.client['document.redo']({ docId }));
      }
      if (!answer.ok) {
        step?.refused();
        if (answer.error.code !== 'out-of-memory') reportProblem(deps, answer.error);
        return;
      }
      if (answer.value.kind !== 'redone') {
        step?.refused();
        return;
      }
      deps.onApplied({ version: answer.value.version, byteLength: answer.value.byteLength, changedPages: answer.value.changedPages });
      step?.answered(answer.value.version);
      tellUnsealed(deps, answer.value);
    },
  };
}

/**
 * Writes the document back to the file it came from.
 *
 * ## The view is NOT rebuilt, and that is the whole difference from the other two
 *
 * A save changes the file, not the document. `document.save` bumps the version —
 * §4 bumps it for every applied mutation — but the canonical image main holds is
 * the same bytes the renderer is already showing, so reopening the view would
 * reparse a document that has not changed. `onApplied` is therefore not called.
 *
 * ## `refused` and `write-failed` are outcomes, and invariant 18 is why
 *
 * Both leave the document intact, still dirty, with its command log untouched —
 * *"a failed save never loses work"*. Neither is a failure code and neither is
 * an error here.
 *
 * **They were SILENT until 2026-08-30**, which is worse than an error: the
 * command received the answer and returned, so a user pressed Save and saw
 * exactly what a successful save looks like. Both now open
 * {@link SAVE_PROBLEM_DIALOG}, whose first sentence is that the work is still
 * there — invariant 18's *"never by a dialog whose only option discards their
 * edits"* read as an obligation to say so rather than only as a prohibition.
 *
 * ## A declared FAILURE gets a DIFFERENT dialog, and that is the whole point
 *
 * `document-not-open`, `document-busy` and `document-poisoned` are refusals of a
 * different kind: the first two are transient states a retry resolves, and the
 * third is one the supervisor has decided. Sending them through the save-problem
 * dialog would put *the file was not written* in front of somebody whose
 * document was never attempted — so they go to {@link COMMAND_PROBLEM_DIALOG_ID}
 * with every other command's refusals, where `document-poisoned` gets the
 * sentence invariant 18 clause (i) actually owes.
 *
 * Two dialogs rather than one with a mode: the save-problem dialog's subject is a
 * write that was attempted and did not land, and its first sentence exists to say
 * the work survived it. That is not the same news.
 */
export function saveCommand(deps: {
  readonly client: ContractClient;
  /** Whether a save that would break signatures asks first. `saveDocument`'s. */
  readonly warnSignatureBreak: () => boolean;
  /**
   * Opens a registered dialog and awaits its answer (ADR-0038).
   *
   * `unknown`, because a dependency bag cannot know which dialog a command will
   * open. The caller narrows with the dialog's own result schema at the point
   * it knows the id — which is the same place `openWith` validates the props.
   */
  readonly ask: (id: string, props: unknown) => Promise<unknown>;
} & WritesItsOwnFile &
  SettlesMarksFirst): UiCommand {
  return {
    id: 'document.save',
    feedback: TOASTS,
    icon: 'Save',
    title: SAVE_TITLE,
    shortcut: 'Ctrl+S',
    placements: [
      { surface: 'ribbon', section: 'home', group: GROUP_FILE, order: 20 },
      { surface: 'menu-bar', menu: 'file', group: 1, order: 10 },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      if (context.docId === undefined) return;
      await saveAttended(deps, context.docId);
    },
  };
}

/**
 * A save a PERSON asked for: the unapplied-marks question first, then the one save.
 *
 * The Save command and the close path's *Save* answer, and only those — autosave is unattended and saves marks as the
 * marks they are, since a timer has nobody to ask and a mark is preserved, never dropped. Outside `saveDocument`
 * because that is autosave's save too, and its parameter list would otherwise carry a question it can never ask.
 *
 * @returns `true` only when the file now holds the document; `false` after Cancel, as after any save that did not land.
 */
export async function saveAttended(
  deps: Parameters<typeof saveDocument>[0] & SettlesMarksFirst,
  docId: DocId,
): Promise<boolean> {
  if (!(await deps.settleMarks(docId, 'save'))) return false;
  return saveDocument(deps, docId, 'attended');
}

/**
 * Closes the focused document's tab — Ctrl+W, and the palette's *Close tab*.
 *
 * ## Through the ONE close path, which is passed in
 *
 * Until 2026-09-19 Ctrl+W belonged to Electron's default menu, whose *Close* closed the whole
 * window with no question about unsaved work. The shell now sets no menu and the chord is this
 * registered command, whose `run` is `App.tsx`' `requestClose` — the same path the tab's × and
 * the window's close take, so asking *Save / Don't save / Cancel* happens in one place.
 */
export function closeTabCommand(deps: {
  readonly close: (docId: DocId) => Promise<unknown>;
}): UiCommand {
  return {
    id: 'document.close-tab',
    feedback: VISIBLE,
    icon: 'X',
    title: CLOSE_TAB_TITLE,
    shortcut: 'Ctrl+W',
    // THE TAB MENU, where the context is the right-clicked tab's document — so *Close* closes that
    // tab, not the one on show.
    placements: [
      { surface: 'context-menu', context: 'tab', order: 10 },
      { surface: 'menu-bar', menu: 'file', group: 3, order: 20 },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      if (context.docId === undefined) return;
      await deps.close(context.docId);
    },
  };
}

/**
 * Opens Side by Side with the document on show on the left and the right-clicked tab's on the
 * right — the owner's *open side by side* (ADR-0131).
 *
 * It writes exactly the value Review › Compare writes, through the same `show`, and owns nothing:
 * a command that opened a surface of its own would be the second wiring place.
 *
 * ## The focused document is a DEP, not something read from the context
 *
 * Inside the tab menu `context.docId` is **the tab that was right-clicked**, which is the whole
 * point of that menu — so nothing in the context names the document on show, and the two meanings
 * would otherwise be told apart by `version === undefined`, which is true of a background tab only
 * by how `App.tsx` happens to build the object. `SHOWN_PAGE`'s lesson is to name both rather than
 * leave one derivable: `focused()` is the shell's `activeId`, passed in as `selection()` is.
 *
 * Hidden on the tab already on show: that document beside itself is what split view is, and Review
 * › Compare offers it there.
 */
export function openSideBySideCommand(deps: {
  readonly focused: () => DocId | undefined;
  /** Opens Side by Side on these two documents; `App.tsx`'s one writer of that state. */
  readonly show: (left: DocId, right: DocId) => void;
}): UiCommand {
  return {
    id: 'document.open-side-by-side',
    feedback: VISIBLE,
    title: OPEN_SIDE_BY_SIDE_TITLE,
    icon: 'Columns2',
    placements: [{ surface: 'context-menu', context: 'tab', order: 30 }],
    when: (context) => context.docId !== undefined && context.docId !== deps.focused(),
    run: (context): void => {
      const focused = deps.focused();
      if (context.docId === undefined || focused === undefined || context.docId === focused) return;
      deps.show(focused, context.docId);
    },
  };
}

/**
 * Closes every open document but the one the tab menu was opened on — the owner's *close others*.
 *
 * Through the one close path (`requestClose` in `App.tsx`), handed the whole list: each document
 * with unsaved changes asks Save / Don't save / Cancel as it would alone, and a Cancel stops there
 * with that document and the rest still open. The list is `openDocuments`, the shell's own — never
 * a second list of what is open.
 *
 * Hidden where there is nothing else to close, rather than present and inert.
 */
export function closeOthersCommand(deps: {
  readonly close: (docIds: readonly DocId[]) => Promise<unknown>;
}): UiCommand {
  return {
    id: 'document.close-others',
    feedback: VISIBLE,
    icon: 'X',
    title: CLOSE_OTHERS_TITLE,
    placements: [
      { surface: 'context-menu', context: 'tab', order: 20 },
      { surface: 'menu-bar', menu: 'file', group: 3, order: 30 },
    ],
    when: (context) => context.docId !== undefined && context.openDocuments.some((tab) => tab.docId !== context.docId),
    run: async (context): Promise<void> => {
      const kept = context.docId;
      if (kept === undefined) return;
      await deps.close(context.openDocuments.filter((tab) => tab.docId !== kept).map((tab) => tab.docId));
    },
  };
}

/**
 * Saves one document and reports what went wrong, answering whether the file now holds it.
 *
 * ## ONE SAVE, with two callers
 *
 * The Save command above, and the close path's *Save* answer (`App.tsx`' `requestClose`). The
 * second must not close a document whose save did not land — invariant 18's *a failed save
 * never loses work* — so it needs the outcome, and a copy of this body there would be a second
 * opinion about which outcomes are problems and which dialog each gets (B3a).
 *
 * @returns `true` only for `saved`.
 */
export async function saveDocument(
  deps: {
    readonly client: ContractClient;
    readonly ask: (id: string, props: unknown) => Promise<unknown>;
    /** Whether a save that would break signatures asks first (`saving.warn-signature-break`), read at each save. */
    readonly warnSignatureBreak: () => boolean;
  } & WritesItsOwnFile,
  docId: DocId,
  /**
   * Whether a person is there to be asked. REQUIRED, so each caller says: *Save* and the close path's *Save* are
   * `attended`; autosave is `unattended`, and a timer never breaks a signature — the save waits for a person.
   */
  attendance: 'attended' | 'unattended',
): Promise<boolean> {
  // A SIGNATURE IS NEVER BROKEN UNASKED: main answers `breaks-signatures` rather than writing, and only a person who
  // agreed — or who turned the warning off — sends the save again saying so.
  let answer = await deps.client['document.save']({ docId, breakSignatures: false });
  if (answer.ok && answer.value.kind === 'breaks-signatures') {
    if (attendance === 'unattended') return false;
    if (deps.warnSignatureBreak()) {
      const agreed = SIGNATURE_BREAK_RESULT.safeParse(
        await deps.ask(SIGNATURE_BREAK_DIALOG_ID, { signatures: answer.value.signatures }),
      );
      if (!agreed.success) return false;
    }
    answer = await deps.client['document.save']({ docId, breakSignatures: true });
  }
  // A SIGNED DOCUMENT'S FILE COULD NOT TAKE THE APPEND (ADR-0291 question 4): nothing was written. Asked of a person only,
  // as the signature question is; *Save anyway* writes it whole through this same save, and a copy is written whole.
  if (answer.ok && answer.value.kind === 'append-refused') {
    if (attendance === 'unattended') return false;
    const chosen = await askAppendRefused(deps, docId, false);
    if (chosen === 'copy') await saveWholeCopy(deps, docId);
    if (chosen !== 'anyway') return false;
    answer = await deps.client['document.save']({ docId, breakSignatures: true, whole: true });
  }
  if (!answer.ok) {
    reportProblem(deps, answer.error);
    return false;
  }
  if (answer.value.kind === 'saved') {
    // THE STATE FIRST, THEN THE ANNOUNCEMENT. The dot clearing and the bar's words are the
    // durable report; the toast is the one that leaves. If only one of them could land, the
    // person must be left with the one still on screen a minute later.
    deps.onSaved(docId, answer.value.version);
    // A REMOVAL'S SAVE deleted, unasked, the older copies Monstera made that held what was removed (ADR-0139), and the
    // confirmation says so. A file named like a backup that Monstera did not make was kept: named to a person, never
    // from a timer, whose save has nobody to tell.
    const cleared = answer.value.cleared;
    deps.toast(
      'done',
      cleared === null || cleared.backups + cleared.undoCopies === 0
        ? TOAST_SAVED
        : cleared.undoCopies > 0
          ? TOAST_SAVED_CLEARED
          : TOAST_SAVED_CLEARED_BACKUPS,
    );
    if (attendance === 'attended' && cleared !== null && cleared.kept.length > 0) {
      await deps.ask(KEPT_BACKUPS_DIALOG_ID, { kept: cleared.kept });
    }
    // A COPY ANOTHER PROGRAM HELD still holds what was removed (CR-DOC-10). Asked of a person only: an autosave says
    // nothing, and the next save tries the copy again on its own.
    if (attendance === 'attended' && answer.value.held.length > 0) await askAboutHeldCopies(deps, docId, answer.value.held);
    return true;
  }
  // NOT REACHABLE from a save that said `breakSignatures: true`, and narrowed rather than cast: an answer this
  // function did not expect saves nothing and reports nothing it cannot name.
  if (answer.value.kind === 'breaks-signatures') return false;
  // TOO DEEP TO SAVE is said to a person only; an autosave tries again at the next one and says nothing.
  if (answer.value.kind === 'too-deep') {
    if (attendance === 'attended') await sayTooDeep(deps, docId, answer.value.bookmarks);
    return false;
  }
  // NOT REACHABLE after *Save anyway*, which is offered only where main writes the file whole: main answers it again only
  // for a certified document, where the window never offered it. Narrowed rather than cast.
  if (answer.value.kind === 'append-refused') return false;
  // FLATTENED HERE, where both fields exist, rather than in the dialog. The
  // channel answers two shapes describing one thing; the dialog's schema
  // takes one enum, so its body switches once and a sixth outcome is a
  // compile error rather than a branch that renders nothing.
  void deps.ask(SAVE_PROBLEM_DIALOG_ID, {
    outcome: answer.value.kind === 'write-failed' ? SAVE_WRITE_OUTCOME[answer.value.cause] : answer.value.reason,
  });
  return false;
}

/**
 * Says a document nests too deep to save and, where its bookmarks are the cause, offers a copy without them — THE ONE
 * WAY every write of a document says it (B3a): Save, Save a copy, and the copies a signed edit and a read-only file are
 * worked on.
 *
 * Nothing was written when this is asked: main measures the depth before MuPDF's save walks it, because that walk past
 * the thread's stack ends the engine host (`saveDepth.ts`). The document stays open and keeps its bookmarks; only the
 * copy leaves them out.
 */
export async function sayTooDeep(
  deps: Pick<DocumentCommandDeps, 'ask'> & ConfirmWrittenDeps,
  docId: DocId,
  bookmarks: boolean,
): Promise<void> {
  const chosen = SAVE_TOO_DEEP_RESULT.safeParse(await deps.ask(SAVE_TOO_DEEP_DIALOG_ID, { bookmarks }));
  if (!chosen.success) return;
  const answer = await deps.client['document.saveCopy']({ docId, withoutBookmarks: true });
  if (!answer.ok) {
    reportProblem(deps, answer.error);
    return;
  }
  switch (answer.value.kind) {
    case 'copied':
      confirmWritten(deps, TOAST_COPY_SAVED, answer.value.written);
      return;
    case 'cancelled':
      return;
    case 'too-deep':
      void deps.ask(SAVE_TOO_DEEP_DIALOG_ID, { bookmarks: false, still: true });
      return;
    case 'write-failed':
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: 'write-failed' });
      return;
    case 'refused':
    case 'onto-source':
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: copyProblemOf(answer.value.kind) });
      return;
    case 'append-refused':
      // THE COPY WITHOUT BOOKMARKS COULD NOT TAKE THE APPEND EITHER (ADR-0291 question 4): asked as any copy is.
      if ((await askAppendRefused(deps, docId, true)) === 'copy') await saveWholeCopy(deps, docId);
      return;
  }
}

/**
 * Asks how to save a signed document whose file could not take an appended save (ADR-0291 question 4) — THE ONE WAY
 * every write of a document asks it (B3a): Save, Save a copy and a read-only file's copy. `copying` where a copy was
 * refused, which offers only a whole copy. *Save anyway* is offered only on a document main reads as uncertified, and a
 * read that fails offers it nowhere: the copy is always offered, so nobody is refused.
 */
export async function askAppendRefused(
  deps: Pick<DocumentCommandDeps, 'ask' | 'client'>,
  docId: DocId,
  copying: boolean,
): Promise<AppendRefusedAnswer | undefined> {
  const read = await deps.client['document.certification']({ docId });
  const certified = !read.ok || read.value.certification !== null;
  const chosen = APPEND_REFUSED_RESULT.safeParse(await deps.ask(APPEND_REFUSED_DIALOG_ID, { certified, copying }));
  return chosen.success ? chosen.data : undefined;
}

/**
 * Writes a copy WHOLE where the person picks, past an append the file could not take (ADR-0291 question 4), and says
 * the outcome as Save a copy does. Its signatures do not verify in it, and a certified document's copy is uncertified.
 */
export async function saveWholeCopy(deps: Pick<DocumentCommandDeps, 'ask'> & ConfirmWrittenDeps, docId: DocId): Promise<void> {
  const answer = await deps.client['document.saveCopy']({ docId, whole: true });
  if (!answer.ok) {
    reportProblem(deps, answer.error);
    return;
  }
  switch (answer.value.kind) {
    case 'copied':
      confirmWritten(deps, TOAST_COPY_SAVED, answer.value.written);
      return;
    case 'cancelled':
      return;
    case 'too-deep':
      await sayTooDeep(deps, docId, answer.value.bookmarks);
      return;
    case 'write-failed':
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: 'write-failed' });
      return;
    case 'refused':
    case 'onto-source':
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: copyProblemOf(answer.value.kind) });
      return;
    case 'append-refused':
      // NOT REACHABLE: a whole copy appends nothing. Narrowed rather than cast, and says nothing it cannot name.
      return;
  }
}

/**
 * The save-problem outcome for each cause a save to the document's own file was not written (cloud-4 7b). A `Record`,
 * so a cause the contract gains is a compile error here until it has a sentence.
 */
const SAVE_WRITE_OUTCOME = {
  'read-only': 'write-read-only',
  held: 'write-held',
  'folder-read-only': 'write-folder-read-only',
  'disk-full': 'write-disk-full',
  unknown: 'write-failed',
} as const satisfies Readonly<Record<SaveWriteCause, string>>;

/**
 * Names the older copies a save could not delete and offers to try again (CR-DOC-10): `main` deletes, on
 * `document.deleteHeldCopies`, only the copies it owes, so the dialog sends nothing but the document. A copy still held
 * opens the same dialog saying so; none left ends in a toast. Closing keeps them, and the next save tries again.
 */
async function askAboutHeldCopies(
  deps: Pick<DocumentCommandDeps, 'ask' | 'client'> & { readonly toast: ShowToast },
  docId: DocId,
  first: readonly string[],
): Promise<void> {
  let held = first;
  let still = false;
  for (;;) {
    const asked = HELD_COPIES_RESULT.safeParse(await deps.ask(HELD_COPIES_DIALOG_ID, { held, still }));
    if (!asked.success) return;
    const retried = await deps.client['document.deleteHeldCopies']({ docId });
    if (!retried.ok) {
      reportProblem(deps, retried.error);
      return;
    }
    if (retried.value.held.length === 0) {
      deps.toast('done', TOAST_HELD_COPIES_DELETED);
      return;
    }
    held = retried.value.held;
    still = true;
  }
}

/**
 * Writes a copy of the document to a destination the user picks.
 *
 * ## It takes NO dialog of its own, which is the whole shape of the feature
 *
 * Every other argument-collecting command in this file opens a `<Dialog>` and
 * waits. This one does not: the destination comes from the **platform's** save
 * dialog, which main runs, so the renderer has nothing to collect and nothing
 * to validate. `document.saveCopy` carries a `DocId` and answers with what
 * happened.
 *
 * That also means the mutation-dialog gate does not apply here and is not being
 * evaded. The gate exists because a dismissed dialog must dispatch nothing; here
 * the dismissal happens on main's side of the boundary and comes back as
 * `cancelled`, so the renderer's job is to render nothing for it rather than to
 * guard against dispatching.
 *
 * ## Cancelled renders NOTHING, and that is a decision
 *
 * A person who dismisses a save dialog knows what they did. A toast saying
 * *cancelled* tells them something they just decided, and the one thing worse
 * than no feedback is feedback for an action nobody took.
 *
 * ## `refused` is the one outcome with something to say
 *
 * Another open tab is that file, and writing would lose its unsaved edits. The
 * user can act on it — close the other tab, or pick elsewhere — which is why it
 * reaches the problem dialog and a byte count does not.
 */
/**
 * Writes chosen pages to a new PDF at a destination the user picks.
 *
 * ## `saveCopyCommand`'s shape with a range collected first
 *
 * The channel is the same destination path — main picks, builds and writes, and
 * nothing crosses — so the outcomes are `saveCopy`'s and are handled the same
 * way: `copied` confirms (`confirmWritten`), `cancelled` says nothing, and the
 * two failures open the save problem dialog.
 *
 * The dialog runs BEFORE the channel call, which puts two dialogs in sequence
 * for one action — a range, then main's file picker. That is the honest
 * ordering: main cannot offer a destination for a set of pages nobody has named
 * yet, and asking for the file first would mean a dismissal of the second
 * dialog discarded a choice the user had already made.
 */
export function extractPagesCommand(deps: DocumentCommandDeps & WritesAFile & SettlesMarksFirst): UiCommand {
  return {
    id: 'document.extract-pages',
    feedback: TOASTS,
    icon: 'FileOutput',
    title: EXTRACT_PAGES_COMMAND_TITLE,
    placements: [
      { surface: 'ribbon', section: 'organize', group: GROUP_PAGES, order: 18, size: 'small' },
      { surface: 'context-menu', context: 'page', order: 30 },
    ],
    when: hasPages,
    run: async (context): Promise<void> => {
      // The field starts with `targetPages`, the delete dialog's rule (ADR-0104).
      const pages = targetPages(context);
      if (context.docId === undefined || context.pageCount === undefined || pages.length === 0) return;
      if (!(await deps.settleMarks(context.docId, 'export'))) return;

      const chosen = (await deps.ask(EXTRACT_PAGES_DIALOG_ID, {
        pageCount: context.pageCount,
        pages: [...pages],
      })) as ExtractPagesAnswer | undefined;
      if (chosen === undefined) return;

      const answer = await deps.client['document.extract']({
        docId: context.docId,
        // AS RUNS: a range of any length is one entry (JOURNAL, *No document-size refusals*).
        pages: pageSetOf(chosen.pages),
      });
      if (!answer.ok) {
        reportProblem(deps, answer.error);
        return;
      }
      if (answer.value.kind === 'copied') {
        confirmWritten(deps, TOAST_PAGES_SAVED, answer.value.written);
        return;
      }
      if (answer.value.kind === 'cancelled') return;
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, {
        outcome: copyProblemOf(answer.value.kind),
      });
    },
  };
}

/**
 * Writes each group of pages to its own PDF in a folder the user picks.
 *
 * `extractPagesCommand`'s shape with a grouping instead of a set, and the same
 * two-dialog ordering for the same reason: main cannot offer a folder for a
 * split nobody has described yet.
 *
 * The outcomes are the destination path's, so `split` confirms with the folder
 * to show, `cancelled` says nothing and the two failures open the save problem
 * dialog — the same treatment a copy gets, because it is the same write.
 */
/**
 * The split's request from the dialog's groups: ONE FILE PER PAGE as `each`, a page set whose run covers any length,
 * and anything else as `groups`, each written as runs. One page per group is exactly what `each` means, so nothing is
 * lost; as one group per page it met the contract's 4,096 files at 4,096 pages (JOURNAL, *No document-size refusals*).
 */
export function splitRequestOf(
  groups: readonly (readonly number[])[],
): { readonly groups: PageSet[] } | { readonly each: PageSet } {
  const singles = groups.map((group) => (group.length === 1 ? group[0] : undefined));
  if (singles.every((page): page is number => page !== undefined)) return { each: pageSetOf(singles) };
  return { groups: groups.map((group) => pageSetOf(group)) };
}

export function splitDocumentCommand(deps: DocumentCommandDeps & WritesAFile & SettlesMarksFirst): UiCommand {
  return {
    id: 'document.split',
    feedback: TOASTS,
    icon: 'Scissors',
    title: SPLIT_DOCUMENT_COMMAND_TITLE,
    placements: [
      { surface: 'ribbon', section: 'organize', group: GROUP_COMBINE, order: 32, size: 'small' },
    ],
    when: hasPages,
    run: async (context): Promise<void> => {
      if (context.docId === undefined || context.pageCount === undefined) return;
      if (!(await deps.settleMarks(context.docId, 'export'))) return;

      const chosen = (await deps.ask(SPLIT_DOCUMENT_DIALOG_ID, {
        pageCount: context.pageCount,
      })) as SplitDocumentAnswer | undefined;
      if (chosen === undefined) return;

      const answer = await deps.client['document.split']({
        docId: context.docId,
        split: splitRequestOf(chosen.groups),
      });
      if (!answer.ok) {
        reportProblem(deps, answer.error);
        return;
      }
      if (answer.value.kind === 'split') {
        confirmWritten(deps, TOAST_FILES_SAVED, answer.value.written);
        return;
      }
      if (answer.value.kind === 'cancelled') return;
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, {
        outcome: copyProblemOf(answer.value.kind),
      });
    },
  };
}

/**
 * Writes the chosen pages' text to a plain-text file the user picks: the pages dialog (ADR-0161), then the save
 * dialog, which main runs. `saveCopyCommand`'s outcomes, because it is the same
 * single-file destination path — `copied` confirms, `cancelled` says nothing,
 * and the two failures reach the save problem dialog.
 */
export function exportTextCommand(
  deps: DocumentCommandDeps & RecognisesFirst & WritesAFile & SettlesMarksFirst & ConvertsInMain,
): UiCommand {
  return {
    id: 'document.export-text',
    feedback: TOASTS,
    icon: 'FileText',
    title: EXPORT_TEXT_COMMAND_TITLE,
    // HOME › FILE, beside Save a copy: `docs/FEATURES.md` places D10 under Home ›
    // Export, and File is the Home group that writes a file out today.
    // TOOLS › CONVERT, with the other formats a document is written out in (ADR-0107 moved Home's secondaries).
    placements: [{ surface: 'ribbon', section: 'tools', group: GROUP_CONVERT, order: 170, prominence: 'secondary', size: 'small' }],
    when: hasPages,
    run: (context) => runTextExport(deps, context, 'plain'),
  };
}

/**
 * Writes the document's text with its layout kept — columns and spacing as the
 * page shows them — to a file the user picks (ADR-0071).
 *
 * {@link exportTextCommand}'s path with the other MODE, never a second channel:
 * the two exports differ in which engine reads the page and in nothing a person
 * does, so one outcome handler serves both.
 */
export function exportLayoutTextCommand(
  deps: DocumentCommandDeps & RecognisesFirst & WritesAFile & SettlesMarksFirst & ConvertsInMain,
): UiCommand {
  return {
    id: 'document.export-layout-text',
    feedback: TOASTS,
    icon: 'FileText',
    title: EXPORT_LAYOUT_TEXT_COMMAND_TITLE,
    ribbonTitle: RIBBON_EXPORT_LAYOUT_TEXT,
    placements: [{ surface: 'ribbon', section: 'tools', group: GROUP_CONVERT, order: 180, prominence: 'secondary', size: 'small' }],
    when: hasPages,
    run: (context) => runTextExport(deps, context, 'layout'),
  };
}

/**
 * Writes the document as a Word file (ADR-0072): the mode dialog, then main's
 * save dialog and write.
 *
 * A dismissed mode dialog dispatches nothing. The outcomes are a copy's, reported
 * the way {@link exportTextCommand}'s are.
 */
export function exportWordCommand(
  deps: DocumentCommandDeps & RecognisesFirst & ReadsScans & WritesAFile & SettlesMarksFirst & ConvertsInMain,
): UiCommand {
  return {
    id: 'document.export-word',
    feedback: TOASTS,
    icon: 'FileText',
    title: EXPORT_WORD_COMMAND_TITLE,
    ribbonTitle: RIBBON_EXPORT_WORD,
    placements: [
      // ONE "EXPORT" BUTTON ON HOME for the three Office formats (the owner's answer, cloud-4 item 9c), so at 1280 the
      // Quick tools keep Comment and Signature on show; Tools › Convert keeps a button each.
      { surface: 'ribbon', section: 'home', group: GROUP_EXPORT, order: 302, menu: RIBBON_EXPORT_OFFICE },
      { surface: 'ribbon', section: 'tools', group: GROUP_CONVERT, order: 110, size: 'small' },
    ],
    when: hasPages,
    run: async (context): Promise<void> => {
      if (context.docId === undefined || context.pageCount === undefined) return;
      if (!(await deps.settleMarks(context.docId, 'export'))) return;

      const chosen = (await deps.ask(EXPORT_WORD_DIALOG_ID, {
        pageCount: context.pageCount,
        // THE READERS THIS MACHINE HAS (ADR-0202), asked when the command runs so a key stored a moment ago is offered.
        readers: await deps.scanReaders(),
      })) as ExportWordAnswer | undefined;
      if (chosen === undefined) return;

      // A HANDWRITTEN OR SCANNED DOCUMENT is READ FIRST, by the reader the person chose, over the pages they chose (ADR-0202):
      // the walk writes the words into the document, and the export is then the ordinary one of what it now holds. A walk
      // the person stopped writes no file — half the pages read in a file meant to carry all of them is the searchable
      // export's refused pair — and the pages already read are in the open document, which the outcome says.
      // AFTER THE DIALOG either way, so a dismissed dialog reads nothing.
      let walked: RecognisedWalk | undefined | false;
      if (chosen.reading === 'typed') {
        walked = await recognisedBeforeExport(deps, context);
      } else {
        walked = await deps.readScans(context.docId, chosen.pages, chosen.reading);
        if (walked === undefined) {
          // THE READER CHOSEN CANNOT RUN NOW (its models or its key went away since the dialog opened): said, and nothing read.
          deps.toast('problem', SCAN_READERS_NONE);
          return;
        }
        if (walked.stopped) {
          void deps.ask(OCR_OUTCOME_DIALOG_ID, walked);
          return;
        }
      }
      if (walked === false) return;
      const docId = context.docId;
      const answer = await withWorkProgress(deps, EXPORTING_WORD, (work) =>
        deps.client['document.exportWord']({ docId, mode: chosen.mode, pages: pageSetOf(chosen.pages), work }),
      );
      await reportRecognisedBeforeExport(deps, walked);
      if (!answer.ok) {
        reportProblem(deps, answer.error);
        return;
      }
      if (answer.value.kind === 'copied') {
        confirmWritten(deps, TOAST_WORD_SAVED, answer.value.written);
        return;
      }
      if (answer.value.kind === 'cancelled') return;
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, {
        outcome: copyProblemOf(answer.value.kind),
      });
    },
  };
}

/**
 * Writes the chosen pages as a PowerPoint deck, a slide per page (ADR-0072): the pages dialog (ADR-0161), then main's
 * save dialog and write. A dismissed pages dialog dispatches nothing.
 */
export function exportPowerPointCommand(
  deps: DocumentCommandDeps & WritesAFile & SettlesMarksFirst & RecognisesPages & ConvertsInMain,
): UiCommand {
  return {
    id: 'document.export-powerpoint',
    feedback: TOASTS,
    // A SLIDE, not the page-picture glyph *Export page images* already draws: two exports sharing one icon read as one.
    icon: 'Presentation',
    title: EXPORT_POWERPOINT_COMMAND_TITLE,
    ribbonTitle: RIBBON_EXPORT_POWERPOINT,
    // BESIDE WORD AND EXCEL, as the owner's review of 0.1.9.0 asked: Home › Export straight after Excel, and Tools ›
    // Convert straight after Excel at the same prominence, which is also its place in the Tools menu.
    placements: [
      { surface: 'ribbon', section: 'home', group: GROUP_EXPORT, order: 305, menu: RIBBON_EXPORT_OFFICE },
      { surface: 'ribbon', section: 'tools', group: GROUP_CONVERT, order: 125, size: 'small' },
    ],
    when: hasPages,
    run: async (context): Promise<void> => {
      if (context.docId === undefined || context.pageCount === undefined) return;
      if (!(await deps.settleMarks(context.docId, 'export'))) return;

      const chosen = (await deps.ask(EXPORT_POWERPOINT_DIALOG_ID, { pageCount: context.pageCount })) as
        | ExportPowerPointAnswer
        | undefined;
      if (chosen === undefined) return;

      // EDITABLE READS A SCAN'S WORDS FIRST (ADR-0210 Decision 7), over the chosen pages only, AFTER the dialog so a dismissal
      // recognises nothing. A stop is the person's: the pages already done keep their words in the open document, and no
      // file is written from half a walk.
      const recognised = chosen.mode === 'editable' ? await deps.recognisePages(context.docId, chosen.pages) : undefined;
      if (recognised !== undefined && recognised !== 'no-model' && recognised.stopped) {
        void deps.ask(POWERPOINT_OUTCOME_DIALOG_ID, {
          fellBack: [],
          fellBackCount: 0,
          recognised: recognised.recognised,
          noModel: false,
        });
        return;
      }

      const docId = context.docId;
      const answer = await withWorkProgress(deps, EXPORTING_POWERPOINT, (work) =>
        deps.client['document.exportPowerPoint']({ docId, mode: chosen.mode, pages: pageSetOf(chosen.pages), work }),
      );
      if (!answer.ok) {
        reportProblem(deps, answer.error);
        return;
      }
      if (answer.value.kind === 'copied') {
        confirmWritten(deps, TOAST_POWERPOINT_SAVED, answer.value.written);
        // SAID ONLY WHERE THERE IS A SENTENCE TO READ: pages that became pictures, and words added to the open document.
        const added = recognised === undefined || recognised === 'no-model' ? 0 : recognised.recognised;
        if (answer.value.fellBackCount > 0 || added > 0) {
          void deps.ask(POWERPOINT_OUTCOME_DIALOG_ID, {
            fellBack: answer.value.fellBack,
            fellBackCount: answer.value.fellBackCount,
            recognised: added,
            noModel: recognised === 'no-model',
          });
        }
        return;
      }
      if (answer.value.kind === 'cancelled') return;
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, {
        outcome: copyProblemOf(answer.value.kind),
      });
    },
  };
}

/**
 * Writes the tables MuPDF finds as an Excel workbook (ADR-0072, ADR-0073): the
 * review grid on the page on show, then main's check, save dialog and write.
 *
 * ## The grid is opened once per page a person visits, and the edits stay here
 *
 * `document.pageTables` answers one page, and the dialog answers `page` to move —
 * so this loop reads the page asked for and opens the grid again, carrying the
 * layout and that page's edits back in. Every page's edits are held in one map
 * and sent together, with the version the FIRST page was read at: a later read at
 * another version means the document moved during the review, and the edits made
 * before it no longer name the same cells.
 *
 * A dismissed grid dispatches nothing. A document with no table answers before any
 * save dialog, naming recognition as the remedy where some pages are pictures with
 * no text.
 */
export function exportExcelCommand(
  // THE READERS THIS MACHINE HAS (ADR-0086, ADR-0202): `automatic` — the PDF's own text — is always there, and a handwritten
  // or scanned document is read by this computer's recogniser where its models are provisioned, or by a service where its
  // key is stored. Asked when the command runs, so a key stored after the ribbon was drawn is offered.
  deps: DocumentCommandDeps & ReadsScans & WritesAFile & SettlesMarksFirst & {
    /** The status bar's running task, for a service's read of the pages (ADR-0202 Decision 5): its count, and a Cancel that stops it. */
    readonly track: TrackTask;
  },
): UiCommand {
  return {
    id: 'document.export-excel',
    feedback: TOASTS,
    icon: 'FileSpreadsheet',
    title: EXPORT_EXCEL_COMMAND_TITLE,
    ribbonTitle: RIBBON_EXPORT_EXCEL,
    placements: [
      { surface: 'ribbon', section: 'home', group: GROUP_EXPORT, order: 304, menu: RIBBON_EXPORT_OFFICE },
      { surface: 'ribbon', section: 'tools', group: GROUP_CONVERT, order: 120, size: 'small' },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      const { docId } = context;
      if (docId === undefined) return;
      // BEFORE THE TABLE REVIEW, which reads the document at one version and refuses a moved one: an *Apply* after it
      // would turn a person's reviewed tables into *the document changed*.
      if (!(await deps.settleMarks(docId, 'export'))) return;

      const edits = new Map<number, ExportExcelAnswer['edits']>();
      let index = context.page ?? 0;
      let layout: ExportExcelAnswer['layout'] = 'sheet-per-page';
      let engine: ExportExcelAnswer['engine'] = 'automatic';
      let range: PageRangeStart = { every: true, text: '' };
      // ASSIGNED ONLY BY THE EXPORT ANSWER, the one way out of the loop that reaches the request.
      let pages: readonly number[];
      // `automatic` FIRST, then the readers in their own order: a reader's name IS its dialog value (`built-in`, `claude`,
      // `azure`), so the list needs no translation between the two.
      const engines: ExportExcelAnswer['engine'][] = ['automatic', ...(await deps.scanReaders())];
      let reviewed: DocVersion | undefined;
      for (;;) {
        const read = await deps.client['document.pageTables']({ docId, page: index });
        if (!read.ok) {
          reportProblem(deps, read.error);
          return;
        }
        if (reviewed !== undefined && read.value.version !== reviewed) {
          void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: 'review-changed' });
          return;
        }
        reviewed = read.value.version;

        const chosen = (await deps.ask(EXPORT_EXCEL_DIALOG_ID, {
          index,
          page: pdfjsPageOf(index),
          pageCount: read.value.pageCount,
          tables: read.value.tables,
          truncated: read.value.truncated,
          layout,
          engines,
          engine,
          edits: edits.get(index) ?? [],
          range,
        })) as ExportExcelAnswer | undefined;
        if (chosen === undefined) return;

        edits.set(index, chosen.edits);
        layout = chosen.layout;
        engine = chosen.engine;
        if (chosen.kind === 'export') {
          pages = chosen.pages;
          break;
        }
        range = chosen.range;
        index = chosen.to;
      }

      // A PRINTED SCAN IS READ ON THIS COMPUTER FIRST (ADR-0202), over the pages the person chose, and the tables are then
      // found in what was read by the PDF's own engine. A walk the person stopped writes no file, and the pages already read
      // are in the open document, which the outcome says. The walk moved the document's version, so the export names the
      // one it holds NOW: the chosen pages' first page answers it.
      let walked: RecognisedWalk | undefined;
      if (engine === 'built-in') {
        walked = await deps.readScans(docId, pages, 'built-in');
        if (walked === undefined) {
          deps.toast('problem', SCAN_READERS_NONE);
          return;
        }
        if (walked.stopped) {
          void deps.ask(OCR_OUTCOME_DIALOG_ID, walked);
          return;
        }
        const now = await deps.client['document.pageTables']({ docId, page: pages[0] ?? 0 });
        if (!now.ok) {
          reportProblem(deps, now.error);
          return;
        }
        reviewed = now.value.version;
      }
      const request = {
        docId,
        layout,
        engine: engine === 'built-in' ? ('automatic' as const) : engine,
        version: reviewed,
        pages: pageSetOf(pages),
        // THE GRID'S EDITS ARE MUPDF'S TABLES', and only the automatic engine writes them.
        edits:
          engine === 'automatic'
            ? [...edits].flatMap(([page, made]) => made.map((edit) => ({ page, ...edit })))
            : [],
      };
      // SHOWN FROM THE CHOSEN FILE ON (ADR-0234): a service reads each page while the workbook streams, with a count and a
      // Cancel main honours between pages; the PDF's own tables show the label alone.
      const answer = await withWorkProgress(
        deps,
        engine === 'claude' || engine === 'azure' ? EXPORT_EXCEL_READING : EXPORTING_EXCEL,
        (work) => deps.client['document.exportExcel']({ ...request, work }),
      );
      // WHAT THE READING DID is said whatever became of the export, since the pages changed either way.
      if (walked !== undefined && walked.recognised > 0) await deps.ask(OCR_OUTCOME_DIALOG_ID, walked);
      if (!answer.ok) {
        reportProblem(deps, answer.error);
        return;
      }
      const outcome = answer.value;
      if (outcome.kind === 'copied') {
        // A TABLE THE SERVICE READ AND THIS BUILD COULD NOT PLACE is said with the confirmation (ADR-0222 D4, corrected).
        confirmWritten(deps, outcome.tablesLeftOut > 0 ? TOAST_EXCEL_SAVED_TABLES_LEFT_OUT : TOAST_EXCEL_SAVED, outcome.written);
        return;
      }
      if (outcome.kind === 'cancelled') return;
      if (outcome.kind === 'no-tables') {
        void deps.ask(SAVE_PROBLEM_DIALOG_ID, {
          outcome: outcome.picturePages > 0 ? 'no-tables-no-text' : 'no-tables',
        });
        return;
      }
      if (outcome.kind === 'changed') {
        void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: 'review-changed' });
        return;
      }
      if (outcome.kind === 'service-refused') {
        void deps.ask(SERVICE_REFUSED_DIALOG_ID, {
          page: pdfjsPageOf(outcome.page),
          reason: outcome.reason,
          detail: outcome.detail,
        });
        return;
      }
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, {
        outcome: copyProblemOf(outcome.kind),
      });
    },
  };
}

/**
 * Writes the document as PDF/A (ADR-0075): the level, then main's save dialog and conversion, then — when something
 * was left out — the notice, in Monstera's words, by kind and page (its 2026-10-13 correction, the owner's N7).
 *
 * **The level is the one thing asked before the file**, PDF/A-2b selected: PDF/A is the whole document in an archival
 * form, and the level is what a receiving system may require. A file that kept everything is said in the toast, with
 * its level; the converter's own words are never shown.
 */
/** The toast each level is confirmed with: a toast carries no values, so the level is in the key. */
const PDFA_SAVED: Readonly<Record<1 | 2 | 3, MessageKey>> = { 1: TOAST_PDFA_1B_SAVED, 2: TOAST_PDFA_SAVED, 3: TOAST_PDFA_3B_SAVED };

export function exportPdfaCommand(
  deps: DocumentCommandDeps & RecognisesFirst & WritesAFile & SettlesMarksFirst & ConvertsInMain,
): UiCommand {
  return {
    id: 'document.export-pdfa',
    feedback: TOASTS,
    icon: 'FileCheck',
    title: EXPORT_PDFA_COMMAND_TITLE,
    ribbonTitle: RIBBON_EXPORT_PDFA,
    placements: [{ surface: 'ribbon', section: 'tools', group: GROUP_CONVERT, order: 130, size: 'small' }],
    when: hasPages,
    run: async (context): Promise<void> => {
      if (context.docId === undefined) return;
      if (!(await deps.settleMarks(context.docId, 'export'))) return;

      // THE LEVEL FIRST, before recognition walks any page: a dismissed choice changes nothing.
      const chosen = PDFA_LEVEL_RESULT.safeParse(await deps.ask(PDFA_LEVEL_DIALOG_ID, {}));
      if (!chosen.success) return;
      const level = PDFA_LEVEL_OF[chosen.data.level];

      const walked = await recognisedBeforeExport(deps, context);
      if (walked === false) return;
      const docId = context.docId;
      const answer = await withWorkProgress(deps, EXPORTING_PDFA, (work) => deps.client['document.exportPdfa']({ docId, level, work }));
      await reportRecognisedBeforeExport(deps, walked);
      if (!answer.ok) {
        reportProblem(deps, answer.error);
        return;
      }
      const outcome = answer.value;
      switch (outcome.kind) {
        case 'cancelled':
          return;
        case 'copied':
          // THE FILE IS WRITTEN EITHER WAY, so it is confirmed either way; what the conversion removed is the
          // dialog's to say, over the toast, when there is anything to say.
          confirmWritten(deps, PDFA_SAVED[level], outcome.written);
          if (outcome.leftOut.length > 0 || outcome.leftOutMore > 0 || outcome.otherLeftOut > 0 || outcome.tagsDropped) {
            void deps.ask(PDFA_REMOVALS_DIALOG_ID, {
              level,
              leftOut: outcome.leftOut,
              leftOutMore: outcome.leftOutMore,
              otherLeftOut: outcome.otherLeftOut,
              tagsDropped: outcome.tagsDropped,
            });
          }
          return;
        case 'unavailable':
        case 'failed':
          void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: outcome.kind === 'unavailable' ? 'pdfa-unavailable' : 'pdfa-failed' });
          return;
        case 'write-failed':
        case 'refused':
        case 'onto-source':
          void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: copyProblemOf(outcome.kind) });
      }
    },
  };
}

/** What a curves command needs beyond an export's: how the written copy is opened in a tab, by its handle. */
export interface OpensTheCopy {
  readonly openCopy: (written: FileHandle) => Promise<unknown>;
}

/**
 * Saves a copy whose every letter is a shape — *Convert text to curves*
 * ([ADR-0282](../../../../docs/DECISIONS/0282-text-to-curves-saves-a-new-copy-whose-letters-are-shapes.md)).
 *
 * The count first, so the question says what becomes of fields and tags only where there are any (Decision 3); then the
 * question; then main's save dialog and conversion, the document never written; then the toast, and the report with
 * both sizes and anything lost, from which the copy opens in a tab. Each wait past half a second shows as running.
 */
export function convertTextToCurvesCommand(
  deps: DocumentCommandDeps & WritesAFile & SettlesMarksFirst & ConvertsInMain & OpensTheCopy,
): UiCommand {
  return {
    id: 'document.convert-text-to-curves',
    feedback: TOASTS,
    icon: 'PenTool',
    title: TEXT_TO_CURVES_COMMAND_TITLE,
    ribbonTitle: RIBBON_TEXT_TO_CURVES,
    placements: [{ surface: 'ribbon', section: 'tools', group: GROUP_CONVERT, order: 131, size: 'small' }],
    when: hasPages,
    run: async (context): Promise<void> => {
      if (context.docId === undefined) return;
      const docId = context.docId;
      if (!(await deps.settleMarks(docId, 'export'))) return;

      const notice = await withWorkProgress(deps, CONVERTING_TO_CURVES, (work) => deps.client['document.curvesNotice']({ docId, work }));
      if (!notice.ok) {
        reportProblem(deps, notice.error);
        return;
      }
      if (notice.value.kind === 'unavailable') {
        void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: 'curves-unavailable' });
        return;
      }
      const confirmed = TEXT_TO_CURVES_RESULT.safeParse(
        await deps.ask(TEXT_TO_CURVES_DIALOG_ID, { fields: notice.value.fields, tags: notice.value.tags }),
      );
      if (!confirmed.success) return;

      const answer = await withWorkProgress(deps, CONVERTING_TO_CURVES, (work) => deps.client['document.convertTextToCurves']({ docId, work }));
      if (!answer.ok) {
        reportProblem(deps, answer.error);
        return;
      }
      const outcome = answer.value;
      switch (outcome.kind) {
        case 'cancelled':
          return;
        case 'copied': {
          confirmWritten(deps, TOAST_CURVES_SAVED, outcome.written);
          const report = CURVES_RESULT_RESULT.safeParse(
            await deps.ask(CURVES_RESULT_DIALOG_ID, {
              bytes: outcome.bytes,
              before: outcome.before,
              lost: outcome.lost,
              compared: outcome.compared,
              fontsLeft: outcome.fontsLeft,
            }),
          );
          if (report.success) await deps.openCopy(outcome.written);
          return;
        }
        case 'unavailable':
        case 'failed':
          void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: outcome.kind === 'unavailable' ? 'curves-unavailable' : 'curves-failed' });
          return;
        case 'write-failed':
        case 'refused':
        case 'onto-source':
          void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: copyProblemOf(outcome.kind) });
      }
    },
  };
}

/**
 * Saves a smaller copy — D10's *Optimize*, MuPDF's own image rewriter in the compose host
 * ([ADR-0087](../../../../docs/DECISIONS/0087-optimize-is-mupdfs-native-image-rewriter-in-the-compose-host.md)).
 *
 * ## Measure, show, then save — and nothing is held between
 *
 * The dialog answers *check the size* or *save*. Checking asks main for the two sizes and the
 * version they were measured at, and the dialog opens again showing them; saving sends that
 * version back, so a document edited in between answers *changed* rather than writing a copy of
 * something nobody was shown. *Save* is offered only where the copy would be smaller, and main
 * refuses a larger one again on its side.
 *
 * A dismissed dialog dispatches nothing more; a dismissed save dialog is main's `cancelled`.
 */
export function optimizeCommand(
  deps: DocumentCommandDeps &
    WritesAFile &
    SettlesMarksFirst & {
    /**
     * The status bar's running task, while a size is checked. MEASURED 2026-09-19 in the running
     * application: the first check starts the compose host and took over six seconds, during
     * which the dialog was closed and nothing said work was under way — read, by the person
     * running it, as a failure. The cancel is real: a measurement keeps nothing, so cancelling
     * stops the wait and the dialog is not opened again.
     */
    readonly track: TrackTask;
    /** Where the size last typed is kept (ADR-0298 Decision 5). */
    readonly settings: SettingsStore;
  },
): UiCommand {
  return {
    id: 'document.optimize',
    feedback: TOASTS,
    icon: 'Shrink',
    title: OPTIMIZE_COMMAND_TITLE,
    ribbonTitle: RIBBON_OPTIMIZE,
    // SECONDARY in File: the owner's v5 Home draws Open · Save · Print · Undo · Redo (ADR-0098).
    placements: [{ surface: 'ribbon', section: 'tools', group: GROUP_CONVERT, order: 140, size: 'small' }],
    when: hasDocument,
    run: async (context): Promise<void> => {
      const { docId } = context;
      if (docId === undefined) return;
      // BEFORE THE MEASUREMENT, which names the version it measured: an *Apply* after it would make the copy *changed*.
      if (!(await deps.settleMarks(docId, 'export'))) return;

      let target: OptimizeTarget = { kind: 'setting', setting: 'high' };
      let measured: { before: number; after: number; fits: boolean; step: number; version: DocVersion } | null = null;
      for (;;) {
        const size = SMALLER_COPY_SIZE_SETTING.schema.safeParse(deps.settings.get(SMALLER_COPY_SIZE_SETTING.id));
        const chosen = (await deps.ask(OPTIMIZE_DIALOG_ID, {
          target,
          size: size.success ? size.data : SMALLER_COPY_SIZE_SETTING.fallback,
          measured: measured === null ? null : { before: measured.before, after: measured.after, fits: measured.fits },
        })) as OptimizeAnswer | undefined;
        if (chosen === undefined) return;

        // A SAVE IS OF THE MEASUREMENT ON SCREEN, whose step it writes (ADR-0298 Decision 4); with none, nothing is saved.
        if (chosen.kind === 'measure' || measured === null) {
          if (chosen.kind !== 'measure') continue;
          // THE SIZE TYPED IS KEPT for the next time (ADR-0298 Decision 5), whether or not it can be met.
          if (chosen.target.kind === 'size') deps.settings.set(SMALLER_COPY_SIZE_SETTING.id, chosen.target.bytes);
          const task = deps.track(OPTIMIZE_CHECKING, 1);
          let answer: Awaited<ReturnType<ContractClient['document.optimizeMeasure']>>;
          try {
            answer = await deps.client['document.optimizeMeasure']({ docId, target: chosen.target });
            task.step(1);
          } finally {
            task.end();
          }
          if (task.signal.aborted) return;
          if (!answer.ok) {
            reportProblem(deps, answer.error);
            return;
          }
          if (answer.value.kind !== 'measured') {
            void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: `optimize-${answer.value.kind}` });
            return;
          }
          target = chosen.target;
          const { before, after, fits, step, version } = answer.value;
          measured = { before, after, fits, step, version };
          continue;
        }

        const saved = await deps.client['document.optimize']({ docId, step: measured.step, version: measured.version });
        if (!saved.ok) {
          reportProblem(deps, saved.error);
          return;
        }
        const outcome = saved.value;
        switch (outcome.kind) {
          case 'copied':
            confirmWritten(deps, TOAST_SMALLER_COPY_SAVED, outcome.written);
            return;
          case 'cancelled':
            return;
          case 'not-smaller':
            // THE SIZES MOVED from the ones shown, which a deterministic rewrite of the same
            // version should not do — shown again, from main's own reading, and nothing written.
            measured = { before: outcome.before, after: outcome.after, fits: measured.fits, step: measured.step, version: measured.version };
            continue;
          case 'changed':
          case 'unreadable':
          case 'unavailable':
            void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: `optimize-${outcome.kind}` });
            return;
          case 'write-failed':
          case 'refused':
          case 'onto-source':
            void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: copyProblemOf(outcome.kind) });
            return;
        }
      }
    },
  };
}

/**
 * Prints the document (ADR-0074): the resolution dialog, then the operating
 * system's print dialog and the printing, both main's.
 *
 * A dismissed resolution dialog dispatches nothing; a dismissed system dialog is
 * main's `cancelled` and says nothing. A platform with no print dialog and a
 * printer that refused a step each say so through the save problem dialog.
 *
 * The dialog starts on Settings › Rendering › *Print quality*, read when the command runs, so a change there applies
 * to the next print without a restart.
 */
export function printCommand(
  deps: DocumentCommandDeps & WritesAFile & SettlesMarksFirst & { readonly settings: SettingsStore },
): UiCommand {
  return {
    id: 'document.print',
    feedback: TOASTS,
    icon: 'Printer',
    title: PRINT_COMMAND_TITLE,
    placements: [
      { surface: 'ribbon', section: 'home', group: GROUP_FILE, order: 22 },
      { surface: 'menu-bar', menu: 'file', group: 2, order: 10 },
    ],
    shortcut: 'Ctrl+P',
    when: hasPages,
    run: async (context): Promise<void> => {
      if (context.docId === undefined || context.pageCount === undefined) return;
      if (!(await deps.settleMarks(context.docId, 'print'))) return;

      const quality = PRINT_QUALITY_SETTING.schema.parse(deps.settings.get(PRINT_QUALITY_SETTING.id));
      const chosen = (await deps.ask(PRINT_DIALOG_ID, {
        dpi: PRINT_QUALITY_DPI[quality],
        pageCount: context.pageCount,
      })) as PrintAnswer | undefined;
      if (chosen === undefined) return;

      const answer = await deps.client['document.print']({
        docId: context.docId,
        dpi: chosen.dpi,
        pages: pageSetOf(chosen.pages),
      });
      if (!answer.ok) {
        reportProblem(deps, answer.error);
        return;
      }
      if (answer.value.kind === 'cancelled') return;
      // THE JOB LEAVES FOR THE PRINTER, out of sight: without this a printed document and a dismissed dialog look alike.
      if (answer.value.kind === 'printed') {
        confirmDone(deps, TOAST_SENT_TO_PRINTER);
        return;
      }
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, {
        outcome:
          answer.value.kind === 'unavailable'
            ? 'print-unavailable'
            : answer.value.kind === 'no-printer'
              ? 'print-no-printer'
              : 'print-failed',
      });
    },
  };
}

/**
 * Emails the document (ADR-0080): main offers its current bytes to the Windows Share
 * sheet, where the person picks the mail application.
 *
 * No dialog of this build's comes first — the sheet is the choice. `offered` says
 * nothing more; a platform with no sheet and a step that refused each say so through
 * the save problem dialog.
 */
export function emailCommand(deps: DocumentCommandDeps & SettlesMarksFirst): UiCommand {
  return {
    id: 'document.email',
    feedback: TOASTS,
    icon: 'Mail',
    title: EMAIL_COMMAND_TITLE,
    // v5-02's Home › Export › *Share*, the owner's own mapping: sharing a document is emailing it.
    ribbonTitle: RIBBON_SHARE,
    placements: [
      { surface: 'ribbon', section: 'home', group: GROUP_EXPORT, order: 306 },
      { surface: 'menu-bar', menu: 'file', group: 2, order: 20 },
    ],
    when: hasPages,
    run: async (context): Promise<void> => {
      if (context.docId === undefined) return;
      if (!(await deps.settleMarks(context.docId, 'send'))) return;

      const answer = await deps.client['document.email']({ docId: context.docId });
      if (!answer.ok) {
        reportProblem(deps, answer.error);
        return;
      }
      if (answer.value.kind === 'offered') return;
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, {
        outcome: answer.value.kind === 'unavailable' ? 'email-unavailable' : 'email-failed',
      });
    },
  };
}

async function runTextExport(
  deps: DocumentCommandDeps & RecognisesFirst & WritesAFile & SettlesMarksFirst & ConvertsInMain,
  context: CommandContext,
  mode: 'plain' | 'layout',
): Promise<void> {
  if (context.docId === undefined || context.pageCount === undefined) return;
  if (!(await deps.settleMarks(context.docId, 'export'))) return;

  const chosen = (await deps.ask(mode === 'plain' ? EXPORT_TEXT_DIALOG_ID : EXPORT_LAYOUT_TEXT_DIALOG_ID, {
    pageCount: context.pageCount,
  })) as ExportPagesAnswer | undefined;
  if (chosen === undefined) return;

  // AFTER THE PAGES, so a dismissed pages dialog recognises nothing (ADR-0118).
  const walked = await recognisedBeforeExport(deps, context);
  if (walked === false) return;
  const docId = context.docId;
  const answer = await withWorkProgress(deps, EXPORTING_TEXT, (work) =>
    deps.client['document.exportText']({ docId, mode, pages: pageSetOf(chosen.pages), work }),
  );
  await reportRecognisedBeforeExport(deps, walked);
  if (!answer.ok) {
    reportProblem(deps, answer.error);
    return;
  }
  switch (answer.value.kind) {
    case 'copied':
      confirmWritten(deps, TOAST_TEXT_SAVED, answer.value.written);
      return;
    case 'cancelled':
      return;
    case 'write-failed':
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: 'write-failed' });
      return;
    case 'refused':
    case 'onto-source':
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: copyProblemOf(answer.value.kind) });
      return;
    case 'unavailable':
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: 'layout-unavailable' });
      return;
    case 'failed':
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: 'layout-failed' });
      return;
  }
}

/**
 * Writes the chosen pages as PNG or JPEG images in a folder the user picks.
 *
 * {@link splitDocumentCommand}'s shape and outcomes, because main runs the same
 * folder write with an image where a document was: `split` confirms with the
 * folder to show, `cancelled` says nothing, and the two failures reach the save
 * problem dialog.
 */
export function exportPageImagesCommand(deps: DocumentCommandDeps & WritesAFile & SettlesMarksFirst & ConvertsInMain): UiCommand {
  return {
    id: 'document.export-page-images',
    feedback: TOASTS,
    icon: 'FileImage',
    title: EXPORT_PAGE_IMAGES_COMMAND_TITLE,
    ribbonTitle: RIBBON_EXPORT_PAGE_IMAGES,
    placements: [
      // v5-02's Home › Export › *Image*, the first of the group.
      { surface: 'ribbon', section: 'home', group: GROUP_EXPORT, order: 300 },
      { surface: 'ribbon', section: 'tools', group: GROUP_CONVERT, order: 150, prominence: 'secondary', size: 'small' },
    ],
    when: hasPages,
    run: async (context): Promise<void> => {
      if (context.docId === undefined || context.pageCount === undefined) return;
      if (!(await deps.settleMarks(context.docId, 'export'))) return;

      const chosen = (await deps.ask(EXPORT_PAGE_IMAGES_DIALOG_ID, {
        pageCount: context.pageCount,
      })) as ExportPageImagesAnswer | undefined;
      if (chosen === undefined) return;

      const docId = context.docId;
      const answer = await withWorkProgress(deps, EXPORTING_PAGE_IMAGES, (work) =>
        deps.client['document.exportPageImages']({
          docId,
          // AS RUNS, `extract`'s reason: *every page* is one entry at any length.
          pages: pageSetOf(chosen.pages),
          format: chosen.format,
          dpi: chosen.dpi,
          quality: chosen.quality,
          work,
        }),
      );
      if (!answer.ok) {
        reportProblem(deps, answer.error);
        return;
      }
      if (answer.value.kind === 'split') {
        confirmWritten(deps, TOAST_IMAGES_SAVED, answer.value.written);
        return;
      }
      if (answer.value.kind === 'cancelled') return;
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, {
        outcome: copyProblemOf(answer.value.kind),
      });
    },
  };
}

/**
 * The three form-data exports, from one factory.
 *
 * ## THREE COMMANDS AND NOT ONE WITH A DIALOG
 *
 * The format is the entire decision, and every other collecting command in this
 * file opens a dialog because it needs a page range or a name. A dialog whose
 * only control is a three-way choice spends a click on something the menu can
 * say — and the registry is the surface, so three entries is three entries in
 * the palette, the ribbon and the shortcut map at once.
 *
 * `formFieldTools.ts` is the precedent one row along: five tools from one
 * factory, differing in the shape they draw. These differ in one field.
 *
 * ## `saveCopyCommand`'s outcomes with a fifth
 *
 * The destination path is the same, so `copied` and `cancelled` say nothing and
 * the two write failures reach the save-problem dialog. `unrepresentable` joins
 * them and is the one that names a different **format** rather than a different
 * destination: XFDF cannot store a control character and the other two can, so
 * the action is to pick another entry from this same menu.
 */
function exportFormDataCommand(
  format: FormDataFormat,
  id: string,
  title: MessageKey,
  /** The ribbon's own caption, two words; the full title becomes its tooltip. */
  ribbonTitle: MessageKey,
  order: number,
  icon: IconName,
): (deps: DocumentCommandDeps & WritesAFile & ConvertsInMain) => UiCommand {
  return (deps) => ({
    id,
    feedback: TOASTS,
    title,
    ribbonTitle,
    icon,
    // FORMS › DATA, under v5-08's *Export* menu (ADR-0101): the three formats are three commands
    // and the menu is what states the choice. The `order` is the caller's.
    placements: [{ surface: 'ribbon', section: 'forms', group: GROUP_DATA, order, menu: RIBBON_FORM_DATA_EXPORT }],
    when: hasDocument,
    run: async (context): Promise<void> => {
      if (context.docId === undefined) return;
      const docId = context.docId;
      const answer = await withWorkProgress(deps, EXPORTING_FORM_DATA, (work) =>
        deps.client['document.exportFormData']({ docId, format, work }),
      );
      if (!answer.ok) {
        reportProblem(deps, answer.error);
        return;
      }
      if (answer.value.kind === 'copied') {
        confirmWritten(deps, TOAST_FORM_DATA_SAVED, answer.value.written);
        return;
      }
      if (answer.value.kind === 'cancelled') return;
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, {
        outcome: answer.value.kind === 'unrepresentable' ? 'unrepresentable' : copyProblemOf(answer.value.kind),
      });
    },
  });
}

export const exportFormDataJsonCommand = exportFormDataCommand(
  'json',
  'document.export-form-data-json',
  EXPORT_FORM_DATA_JSON_TITLE,
  RIBBON_FORM_EXPORT_JSON,
  90,
  // THE DOWNLOAD GLYPH, because this is the first of the *Export* menu and a menu draws its first
  // member's glyph (ADR-0101) — v5-08 draws Export with a download arrow.
  'FileDown',
);
export const exportFormDataXfdfCommand = exportFormDataCommand(
  'xfdf',
  'document.export-form-data-xfdf',
  EXPORT_FORM_DATA_XFDF_TITLE,
  RIBBON_FORM_EXPORT_XFDF,
  91,
  'FileCode',
);
export const exportFormDataFdfCommand = exportFormDataCommand(
  'fdf',
  'document.export-form-data-fdf',
  EXPORT_FORM_DATA_FDF_TITLE,
  RIBBON_FORM_EXPORT_FDF,
  92,
  'FileOutput',
);

/**
 * The two form-data imports, from one factory.
 *
 * ## TWO where the export has three, and the gap is the honest part
 *
 * Reading XFDF needs an XML reader this build does not have, so there is no
 * entry for it — rather than an entry whose command refuses, which is the
 * display-only defect the wired rule is about. The menu says what works.
 *
 * ## No dialog, and no `onApplied` on the success path either
 *
 * `document.importFormData` answers a version and a byte length exactly as a
 * mutation does, because it is one: main mints the command. So the success
 * feeds `onApplied` like every other mutation here, and only the two file
 * problems open anything.
 */
function importFormDataCommand(
  format: FormDataImportFormat,
  id: string,
  title: MessageKey,
  /** The ribbon's own caption, two words; the full title becomes its tooltip. */
  ribbonTitle: MessageKey,
  order: number,
  icon: IconName,
): (deps: DocumentCommandDeps & WritesAFile) => UiCommand {
  return (deps) => ({
    id,
    // THE VALUES LAND IN FIELDS ON ANY PAGE, often not the one on show, so the import says it ran (ADR-0141).
    feedback: TOASTS,
    title,
    ribbonTitle,
    icon,
    // FORMS › DATA, under v5-08's *Import* menu (ADR-0101): the three formats are three commands
    // and the menu is what states the choice. The `order` is the caller's.
    placements: [{ surface: 'ribbon', section: 'forms', group: GROUP_DATA, order, menu: RIBBON_FORM_DATA_IMPORT }],
    when: hasDocument,
    run: async (context): Promise<void> => {
      if (context.docId === undefined) return;
      const answer = await deps.client['document.importFormData']({
        docId: context.docId,
        format,
      });
      if (!answer.ok) {
        reportProblem(deps, answer.error);
        return;
      }
      // A DISMISSAL SAYS NOTHING, for the save dialog's reason: the user is the
      // one who cancelled.
      if (answer.value.kind === 'cancelled') return;
      if (answer.value.kind === 'unreadable') {
        void deps.ask(IMPORT_FORM_DATA_PROBLEM_DIALOG_ID, { reason: 'unreadable' });
        return;
      }
      if (answer.value.kind === 'too-large') {
        void deps.ask(IMPORT_FORM_DATA_PROBLEM_DIALOG_ID, fileTooLargeProblem(answer.value));
        return;
      }
      // THE WRONG FILE: form data, and none of its fields is in this form. Nothing was changed.
      if (answer.value.kind === 'matched-nothing') {
        void deps.ask(IMPORT_FORM_DATA_PROBLEM_DIALOG_ID, { reason: 'matched-nothing', named: answer.value.named });
        return;
      }
      deps.onApplied({ version: answer.value.version, byteLength: answer.value.byteLength });
      confirmDone(deps, TOAST_FORM_DATA_IMPORTED);
      // WHAT IT LEFT ALONE, said with its reasons whenever there is something: the application's own export leaves
      // nothing, so this opens only for a file that did not fit the form field for field.
      if (answer.value.skipped.length > 0 || answer.value.more > 0) {
        void deps.ask(IMPORT_FORM_DATA_RESULT_DIALOG_ID, {
          filled: answer.value.filled,
          skipped: [...answer.value.skipped],
          more: answer.value.more,
        });
      }
      // INVARIANT 18, after `onApplied` and guarded on a positive count, which
      // is `applyDocumentCommand`'s ordering — this command takes the same
      // route through the bus and can trim the same history.
      if (answer.value.historyDropped > 0) {
        void deps.ask(HISTORY_TRIMMED_DIALOG_ID, { dropped: answer.value.historyDropped });
      }
    },
  });
}

export const importFormDataJsonCommand = importFormDataCommand(
  'json',
  'document.import-form-data-json',
  IMPORT_FORM_DATA_JSON_TITLE,
  RIBBON_FORM_IMPORT_JSON,
  95,
  'FileUp',
);
export const importFormDataXfdfCommand = importFormDataCommand(
  'xfdf',
  'document.import-form-data-xfdf',
  IMPORT_FORM_DATA_XFDF_TITLE,
  RIBBON_FORM_IMPORT_XFDF,
  96,
  'FileUp',
);
export const importFormDataFdfCommand = importFormDataCommand(
  'fdf',
  'document.import-form-data-fdf',
  IMPORT_FORM_DATA_FDF_TITLE,
  RIBBON_FORM_IMPORT_FDF,
  97,
  'FileUp',
);

/**
 * Proposes fields on the page in view, and creates the ones a person keeps.
 *
 * ## THE ORDER IS ASK, REVIEW, THEN ONE COMMAND
 *
 * The detection is a read, the review is a dialog, and the accept is a single
 * `createFormField` carrying everything ticked. That last part is the payload's
 * whole reason for being a list: accepting twenty candidates is one decision,
 * so it is one version bump and one undo — a loop here would be twenty, of
 * which nineteen would be stale.
 *
 * ## The rectangles never make the round trip through the dialog
 *
 * The dialog answers the NAMES that were ticked, and this rejoins them with the
 * candidates the channel returned. A result carrying geometry would give the
 * command two sources for one rectangle, and the one that came out of a form
 * control is the one that can be wrong.
 *
 * ## Every accepted candidate becomes a TEXT field
 *
 * The detector proposes places, not kinds — it measured nothing about what
 * separates a tick box from a rule. The dialog says so, and the five drawing
 * tools are the answer for the rest.
 */
/**
 * Flattening the form: the whole of it, or the fields selected (ADR-0226 Decision 16), each field's value burnt into the
 * page and the field gone.
 *
 * **One function with two triggers** — v5-08's Forms › Manage › *Flatten*, and the Forms panel's own
 * button, which calls this rather than a second dispatch beside it.
 *
 * **The version is the one the selection was read at**, which the caller passes with it: the selected fields are named
 * by their places in the widget walk, so a flatten composed against an older walk is refused rather than flattening
 * another field. It is one command and one undo.
 *
 * **Asked first and confirmed after** (the owner's F-F1). The undo is a checkpoint, which closing the document drops,
 * and a flatten changes nothing the page shows: each field's appearance is what gets drawn. So the dialog is the only
 * place a person learns what the control removes, and the toast is the only sign that it ran. Dismissing dispatches
 * nothing, and a refused flatten says its own problem through {@link applyDocumentCommand} rather than the toast. The
 * dialog offers *only the selected fields* when some are selected.
 */
export async function flattenForm(
  deps: DocumentCommandDeps & WritesAFile,
  docId: DocId,
  version: DocVersion,
  selected: readonly FormFieldHandle[],
): Promise<void> {
  const answer = FLATTEN_FORM_RESULT.safeParse(await deps.ask(FLATTEN_FORM_DIALOG_ID, { selected: selected.length }));
  if (!answer.success) return;
  // A SELECTION THAT EMPTIED while the question was open is the whole form's question no longer: nothing is flattened.
  if (answer.data.scope === 'selected' && selected.length === 0) return;
  // THE PLACES, NOT THE NAMES: the version refuses a walk that moved (`flattenFormFieldsSchema`).
  const fields = answer.data.scope === 'selected' ? selected.map(({ page, index }) => ({ page, index })) : 'all';
  if (await applyDocumentCommand(deps, docId, { kind: 'flattenFormFields', fields, version })) {
    confirmDone(deps, answer.data.scope === 'selected' ? TOAST_FIELDS_FLATTENED : TOAST_FORM_FLATTENED);
  }
}

export function flattenFormCommand(
  deps: DocumentCommandDeps &
    WritesAFile & {
      /**
       * The fields selected in the open document, read when the command runs, WITH the version of the list they were
       * joined to: their indices name widgets at that version, which the command is composed at so the stale check judges
       * it there (`useFormFieldList`' `held`). `undefined` where no list has been read.
       */
      readonly selectedFields: () => { readonly fields: readonly FormFieldHandle[]; readonly version: DocVersion | undefined };
    },
): UiCommand {
  return {
    id: 'document.flatten-form',
    // OUT OF SIGHT: a flattened field is drawn from its own appearance, so the page shows nothing new.
    feedback: TOASTS,
    icon: 'Layers',
    title: FORMS_FLATTEN,
    ribbonTitle: RIBBON_FLATTEN_FORM,
    // THE FIRST THING A PERSON ASKS OF *FLATTEN*, answered before they press it.
    tip: FLATTEN_FORM_TIP,
    placements: [{ surface: 'ribbon', section: 'forms', group: GROUP_MANAGE, order: 82 }],
    when: hasDocument,
    run: async (context): Promise<void> => {
      if (context.docId === undefined || context.version === undefined) return;
      const selected = deps.selectedFields();
      // THE WHOLE FORM at the version on show; SELECTED FIELDS at the version their list was read at.
      const version = selected.fields.length === 0 ? context.version : (selected.version ?? context.version);
      await flattenForm(deps, context.docId, version, selected.fields);
    },
  };
}

/**
 * *Reset form* (the owner's R23: *"some forms might not even have a reset button"*): every field back to its default,
 * as one `resetWholeForm`, one undo. The kernel's `resetFields` does the clearing, the same function a form's own Reset
 * button runs, and leaves a signature as it is.
 *
 * **Asked first**, since one press takes away everything typed; dismissing sends nothing. The toast says it ran.
 *
 * **Offered only while the document has a field to clear**, read from the fields list App holds as a value it renders
 * from, so the projections follow it when the list arrives.
 */
export function resetFormCommand(deps: DocumentCommandDeps & WritesAFile & { readonly hasFields: boolean }): UiCommand {
  return {
    id: 'document.reset-form',
    // OUT OF SIGHT where the cleared fields are off the page on show, so the toast is the sign that it ran.
    feedback: TOASTS,
    icon: 'Eraser',
    title: RESET_FORM_TITLE,
    tip: RESET_FORM_TIP,
    placements: [{ surface: 'ribbon', section: 'forms', group: GROUP_DATA, order: 99 }],
    when: (context) => hasDocument(context) && deps.hasFields,
    run: async (context): Promise<void> => {
      if (context.docId === undefined) return;
      if (!RESET_FORM_RESULT.safeParse(await deps.ask(RESET_FORM_DIALOG_ID, {})).success) return;
      if (await applyDocumentCommand(deps, context.docId, { kind: 'resetWholeForm' })) confirmDone(deps, TOAST_FORM_RESET);
    },
  };
}

/**
 * *Tab order…* (ADR-0193): how the Tab key walks the form's fields, set on every page by one `setTabOrder`.
 *
 * Asked first, for the flatten's reason in the other direction: a person has to say which of three orders, and dismissing
 * the question sets nothing. The toast says it ran, since a tab order changes nothing the page shows.
 */
export function tabOrderCommand(
  deps: DocumentCommandDeps &
    WritesAFile & {
      /** Puts the page into numbering the fields as they are clicked, for this document at this version. */
      readonly orderByClicking: (docId: DocId, version: DocVersion) => void;
    },
): UiCommand {
  return {
    id: 'document.tab-order',
    // OUT OF SIGHT: the order shows only when Tab is pressed, so the toast is the sign that it ran.
    feedback: TOASTS,
    icon: 'ListOrdered',
    title: TAB_ORDER_COMMAND_TITLE,
    ribbonTitle: RIBBON_TAB_ORDER,
    tip: TAB_ORDER_TIP,
    // AND IN *EDIT FIELDS*' MENU, after arranging (ADR-0226 Decision 7).
    placements: [
      { surface: 'ribbon', section: 'forms', group: GROUP_MANAGE, order: 84 },
      { surface: 'context-menu', context: 'field', order: 45 },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      if (context.docId === undefined || context.version === undefined) return;
      const answer = TAB_ORDER_RESULT.safeParse(await deps.ask(TAB_ORDER_DIALOG_ID, {}));
      if (!answer.success) return;
      // CLICKING SETS NOTHING YET: the order is the fields a person clicks next, sent when they say it is done.
      if (answer.data.order === 'click') {
        deps.orderByClicking(context.docId, context.version);
        return;
      }
      if (
        await applyDocumentCommand(deps, context.docId, {
          kind: 'setTabOrder',
          pages: 'all',
          order: answer.data.order,
          version: context.version,
        })
      ) {
        confirmDone(deps, TOAST_TAB_ORDER_SET);
      }
    },
  };
}

/**
 * What Detect needs beyond the document commands: an `ask` that hears the review's reports (its *Find on all pages*),
 * and `markPlaces`, which marks the proposals on their pages while the review is open (`undefined` takes them away).
 */
export interface DetectFieldsDeps extends DocumentCommandDeps {
  readonly ask: (id: string, props: unknown, onUpdate?: DialogReports) => Promise<unknown>;
  readonly markPlaces: (spots: readonly Spot[] | undefined) => void;
}

/** One proposal as the command holds it: the kernel's answer for one page, and the page it was read on. */
type Proposal = ChannelResult<'document.flatFieldCandidates'>['candidates'][number] & {
  readonly page: number;
  readonly key: string;
};

export function detectFlatFieldsCommand(deps: DetectFieldsDeps): UiCommand {
  return {
    id: 'document.find-flat-fields',
    feedback: RESULT_DIALOG,
    icon: 'SquareDashedMousePointer',
    title: FLAT_FIELDS_COMMAND_TITLE,
    // v5-08's Forms › Manage › *Detect*: this proposes fields where a page has only drawn boxes.
    ribbonTitle: RIBBON_DETECT_FIELDS,
    // WHAT IT DOES IN ONE SENTENCE, because *Detect* alone says nothing to a person who has not met it.
    tip: DETECT_FIELDS_TIP,
    placements: [
      { surface: 'ribbon', section: 'forms', group: GROUP_MANAGE, order: 80 },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      const { docId, page } = context;
      if (docId === undefined || page === undefined) return;

      // ONE PAGE'S PROPOSALS, keyed by page and place so a radio group's options, which share a name, stay apart.
      const readPage = async (at: number): Promise<{ proposals: Proposal[]; truncated: boolean; already: number } | undefined> => {
        const found = await deps.client['document.flatFieldCandidates']({ docId, page: at });
        if (!found.ok) {
          reportProblem(deps, found.error);
          return undefined;
        }
        return {
          proposals: found.value.candidates.map((candidate, index) => ({ ...candidate, page: at, key: `${String(at)}:${String(index)}` })),
          truncated: found.value.truncated,
          already: found.value.alreadyFields,
        };
      };
      const first = await readPage(page);
      if (first === undefined) return;
      let proposals = first.proposals;
      let truncated = first.truncated;
      let already = first.already;
      let all = false;

      // HOW MANY FIELDS THE DOCUMENT HAS, said first when it has any (F3). A radio group is one field over several
      // widgets, so fields are counted by name. Unread is said as none rather than refusing the review.
      const listed = await readWholeList(
        (from) => deps.client['document.formFields']({ docId, from }),
        (part) => part.fields,
      ).catch(() => undefined);
      const fields = listed?.ok === true ? new Set(listed.value.items.map((field) => field.name)).size : 0;

      const propsOf = (): unknown => ({
        candidates: proposals.map((proposal) => ({
          key: proposal.key,
          page: pdfjsPageOf(proposal.page),
          name: proposal.name,
          label: proposal.label,
          kind: proposal.kind,
          ...(proposal.option === undefined ? {} : { option: proposal.option }),
        })),
        all,
        pageCount: context.pageCount ?? 1,
        fields,
        truncated,
        alreadyFields: already,
      });
      const mark = (): void => {
        deps.markPlaces(proposals.map((proposal) => ({ page: proposal.page, box: proposal.shown })));
      };

      mark();
      let chosen: FlatFieldsAnswer | undefined;
      try {
        const answer = FLAT_FIELDS_RESULT.safeParse(
          await deps.ask(FLAT_FIELDS_DIALOG_ID, propsOf(), (report, reply) => {
            const parsed = FLAT_FIELDS_RESULT.safeParse(report);
            if (!parsed.success || parsed.data.kind !== 'all-pages' || all) return;
            void (async () => {
              // EVERY PAGE, read one at a time in page order, the current page's answer kept rather than read twice.
              const pages = context.pageCount ?? 1;
              const gathered: Proposal[] = [];
              let clipped = false;
              let left = 0;
              for (let at = 0; at < pages; at += 1) {
                const read = at === page ? first : await readPage(at);
                if (read === undefined) return;
                gathered.push(...read.proposals);
                clipped ||= read.truncated;
                left += read.already;
              }
              proposals = gathered;
              truncated = clipped;
              already = left;
              all = true;
              mark();
              reply(propsOf());
            })();
          }),
        );
        // A DISMISSAL DISPATCHES NOTHING, which is the mutation-dialog gate: the
        // absence of a value is the guard rather than a flag beside it.
        chosen = answer.success ? answer.data : undefined;
      } finally {
        // THE MARKS GO WITH THE WINDOW, however it closed.
        deps.markPlaces(undefined);
      }
      if (chosen?.kind !== 'accept') return;
      const accepted = chosen.accepted;

      const fieldsToMake = proposals
        .filter((proposal) => accepted.includes(proposal.key))
        .map((proposal) => ({
          rect: proposal.rect,
          name: proposal.name,
          // EACH ON ITS OWN PAGE (ADR-0226 Decision 14): every page's proposals accepted at once are one create.
          page: proposal.page,
          field:
            proposal.kind === 'radio'
              ? ({ type: 'radio', option: proposal.option ?? proposal.name } as const)
              : proposal.kind === 'checkbox'
                ? ({ type: 'checkbox' } as const)
                : ({ type: 'text' } as const),
        }));
      // NOTHING TICKED CANNOT REACH HERE — the result schema refuses an empty
      // list and the button is disabled — but the command refuses one too, so
      // the check is here rather than trusting two layers above it.
      if (fieldsToMake.length === 0) return;

      await applyDocumentCommand(deps, docId, {
        kind: 'createFormField',
        page,
        fields: fieldsToMake,
      });
    },
  };
}

export function saveCopyCommand(deps: DocumentCommandDeps & WritesAFile & SettlesMarksFirst): UiCommand {
  return {
    id: 'document.save-copy',
    feedback: TOASTS,
    icon: 'SaveAll',
    title: SAVE_COPY_TITLE,
    ribbonTitle: RIBBON_SAVE_COPY,
    // FILE › SAVE A COPY, beside Save: the design's Home › File draws no More, and a menu is where a person looks for
    // the second way of saving (ADR-0107).
    placements: [{ surface: 'menu-bar', menu: 'file', group: 1, order: 20 }],
    when: hasDocument,
    run: async (context): Promise<void> => {
      if (context.docId === undefined) return;
      if (!(await deps.settleMarks(context.docId, 'export'))) return;
      const answer = await deps.client['document.saveCopy']({ docId: context.docId });
      if (!answer.ok) {
        reportProblem(deps, answer.error);
        return;
      }
      // CANCELLED STAYS SILENT — the person is the one who cancelled, and telling them so is
      // feedback for an action nobody took. `copied` no longer is: this paragraph used to say
      // the file being where the user put it was enough, and the owner's report that a save
      // changing nothing on screen reads as a save that did not happen retires that reasoning
      // for the whole class. The destination dialog closing is the platform's, not ours.
      if (answer.value.kind === 'copied') {
        confirmWritten(deps, TOAST_COPY_SAVED, answer.value.written);
        return;
      }
      if (answer.value.kind === 'cancelled') return;
      if (answer.value.kind === 'too-deep') {
        await sayTooDeep(deps, context.docId, answer.value.bookmarks);
        return;
      }
      // AN APPEND THE FILE COULD NOT TAKE (ADR-0291 question 4): only a whole copy is offered.
      if (answer.value.kind === 'append-refused') {
        if ((await askAppendRefused(deps, context.docId, true)) === 'copy') await saveWholeCopy(deps, context.docId);
        return;
      }
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, {
        outcome: copyProblemOf(answer.value.kind),
      });
    },
  };
}

/**
 * The mode id Edit text sets, in the one slot a document has for "what the
 * pointer does on the page" — the drawing tools' slot.
 *
 * **The same slot, deliberately.** Editing text in place and drawing a
 * rectangle both decide what a press on the page means, and two slots would let
 * both be on at once, with a press going to whichever surface happened to be
 * on top. One slot makes *choosing one leaves the other* structural.
 */
export const EDIT_TEXT_TOOL_ID = 'text.edit';

/**
 * Edit text in its ADD flavour (ADR-0180 Decision 6): the same mode with a press on the empty page opening a new box,
 * and the slot's own value rather than a flag beside it, so leaving the mode, or choosing another tool, ends it by the
 * slot's own rule and nothing can be left over for the next entry.
 */
export const EDIT_TEXT_ADD_TOOL_ID = 'text.add';

/** Whether a tool id is Edit text, in either flavour: the ONE answer every surface of the mode asks (B3a). */
export const isEditTextTool = (id: string | undefined): boolean => id === EDIT_TEXT_TOOL_ID || id === EDIT_TEXT_ADD_TOOL_ID;

/**
 * Add text: a box of new words where the person clicks on the page. One box, then back to Edit text, since a person who
 * has typed a box wants to look at it.
 */
export function addTextCommand(deps: {
  readonly activeTool: () => string | undefined;
  readonly onSelect: (id: string | undefined) => void;
}): UiCommand {
  return {
    id: EDIT_TEXT_ADD_TOOL_ID,
    feedback: VISIBLE,
    icon: 'Plus',
    title: ADD_TEXT_COMMAND_TITLE,
    tip: ADD_TEXT_TIP,
    placements: [{ surface: 'ribbon', section: 'edit', group: GROUP_TEXT, order: 11 }],
    when: hasDocument,
    checked: () => deps.activeTool() === EDIT_TEXT_ADD_TOOL_ID,
    run: (): void => {
      deps.onSelect(deps.activeTool() === EDIT_TEXT_ADD_TOOL_ID ? EDIT_TEXT_TOOL_ID : EDIT_TEXT_ADD_TOOL_ID);
    },
  };
}

/**
 * Edit text: every editable block on the page outlined in place, and edited
 * where it is ([ADR-0096](../../../../docs/DECISIONS/0096-text-is-edited-in-place-on-the-page-in-blocks-that-reflow.md)).
 *
 * ## A MODE, not a dialog
 *
 * The owner rejected the line-picking dialog this replaced — *"what if the page
 * is full of text, how do you rightly list that on a dialog box?"* — and the
 * standard is a person clicking the words they are looking at. So this command
 * does what a drawing tool's command does: it turns a mode on, or off again.
 * `EditTextLayer` is what the mode draws on each page, and {@link commitTextBlock}
 * is the one way an edit leaves it.
 *
 * ## A machine with no editing engine meets a SENTENCE
 *
 * The blocks read answers `engine-unavailable` where PDFium was never
 * provisioned, and the layer reports it through `reportProblem` once, then
 * leaves the mode. The command is still registered there, deliberately: `when`
 * hides what does not exist *yet*, and this exists — what is absent is an
 * engine on this installation.
 */
export function editTextCommand(deps: {
  readonly activeTool: () => string | undefined;
  readonly onSelect: (id: string | undefined) => void;
}): UiCommand {
  return {
    id: EDIT_TEXT_TOOL_ID,
    feedback: VISIBLE,
    icon: 'Type',
    title: EDIT_TEXT_COMMAND_TITLE,
    tip: EDIT_TEXT_TIP,
    ribbonTitle: RIBBON_EDIT_TEXT,
    placements: [{ surface: 'ribbon', section: 'edit', group: GROUP_TEXT, order: 10 }],
    // THE KEY FOR THE MODE: T for text, with Shift because Ctrl+T is the browser's own and every bare Ctrl letter here is
    // a file or an editing verb. Derived into the palette, the tooltip and the shortcut map from this one field.
    shortcut: 'Ctrl+Shift+T',
    when: hasDocument,
    checked: () => isEditTextTool(deps.activeTool()),
    run: (): void => {
      // READ THROUGH THE FUNCTION, `toolCommand`'s rule: the command is built
      // once, and a captured id would toggle against whatever was active then.
      deps.onSelect(isEditTextTool(deps.activeTool()) ? undefined : EDIT_TEXT_TOOL_ID);
    },
  };
}

/** The hand tool's id, in the one slot the drawing tools and Edit text share. */
export const HAND_TOOL_ID = 'view.hand';

/**
 * The HAND: §10.3 lists it first among the floating toolbar's *"always-needed tools (select, hand,
 * text selection, …)"*, and v5-02 draws it in Home › Quick tools and on the strip. While it is on, a
 * drag moves the pages (`PageList`'s `panning`). A mode like Edit text, turned on and off again.
 */
export function handToolCommand(deps: {
  readonly activeTool: () => string | undefined;
  readonly onSelect: (id: string | undefined) => void;
}): UiCommand {
  return {
    id: HAND_TOOL_ID,
    feedback: VISIBLE,
    icon: 'Hand',
    title: HAND_TOOL_TITLE,
    ribbonTitle: RIBBON_HAND,
    placements: [
      // SMALL, in one column with Select and Text: the ways a press reads the page, beside the large marks.
      { surface: 'ribbon', section: 'home', group: GROUP_QUICK_TOOLS, order: 102, size: 'small' },
      { surface: 'quick-toolbar', order: 40 },
      // VIEW, with Select text: the two ways a press on the page reads — move it, or select its words (ADR-0107).
      { surface: 'menu-bar', menu: 'view', group: 4, order: 10 },
    ],
    when: hasDocument,
    checked: () => deps.activeTool() === HAND_TOOL_ID,
    run: (): void => {
      deps.onSelect(deps.activeTool() === HAND_TOOL_ID ? undefined : HAND_TOOL_ID);
    },
  };
}

/**
 * TEXT SELECTION, §10.3's third always-needed tool: back to selecting the page's text, which is what
 * a press on a page does when no tool is on. So it turns off whatever tool is on rather than being
 * a mode of its own — a *text* tool that was a second way of having no tool would be two states that
 * behave the same.
 */
export function selectTextCommand(deps: {
  readonly onSelect: (id: string | undefined) => void;
  /** The tool that is on: this command is pressed exactly when none is, which is what it makes true. */
  readonly activeTool: () => string | undefined;
}): UiCommand {
  return {
    id: 'view.select-text',
    feedback: VISIBLE,
    icon: 'TextCursor',
    title: SELECT_TEXT_TITLE,
    ribbonTitle: RIBBON_TEXT,
    placements: [
      { surface: 'ribbon', section: 'home', group: GROUP_QUICK_TOOLS, order: 103, size: 'small' },
      { surface: 'quick-toolbar', order: 41 },
      { surface: 'menu-bar', menu: 'view', group: 4, order: 20 },
    ],
    when: hasDocument,
    checked: () => deps.activeTool() === undefined,
    run: (): void => {
      deps.onSelect(undefined);
    },
  };
}

/** One block as `document.textBlocks` answers it: `textBlock.ts`' one definition. */
export type { TextBlock } from '../textBlock.js';

/**
 * What a block's edit is sent BY, from the read its blocks came from: the version they were read at, and the writer the
 * page named (ADR-0176 Decision 1). One pair, so an edit cannot carry the version of one read and the writer of another.
 */
export type BlocksRead = Pick<ChannelResult<'document.textBlocks'>, 'version' | 'rewrite' | 'unpacked'>;

/** {@link BlocksRead} with the page's blocks. */
export type PageBlocksRead = BlocksRead & { readonly blocks: readonly TextBlock[] };

/** `blocks` with no `reach` on any place: what only the operator writer reads (`OperatorPlace.reach`). */
function withoutReach(blocks: Parameters<typeof blockEditOf>[0]): Parameters<typeof blockEditOf>[0] {
  return blocks.map((block) => {
    if (block.place?.reach === undefined) return block;
    const { reach: _reach, ...place } = block.place;
    const { place: _place, ...rest } = block;
    return Object.keys(place).length === 0 ? rest : { ...rest, place };
  });
}

/** The command each writer the page names is rewritten by, with the same block wire (ADR-0176 Decision 1). */
const BLOCK_EDIT_KIND = { objects: 'editTextBlock', operators: 'editTextOperators' } as const satisfies Record<
  BlocksRead['rewrite'],
  'editTextBlock' | 'editTextOperators'
>;

/** One font of a block as the read on open answers it (`document.blockFaces`, ADR-0271 section 5). */
export type BlockFontRead = ChannelResult<'document.blockFaces'>['fonts'][number];

/** A block's faces: each of its fonts once, and each run's font by the run's first object. */
export interface BlockFaces {
  readonly fonts: readonly BlockFontRead[];
  /** A run's place in `fonts`, by its first object. A run absent here is drawn in the face PDF.js loaded, or its kind. */
  readonly runs: ReadonlyMap<number, number>;
}

/** No font answered: every run is drawn in the face PDF.js loaded for it, or its kind of face. */
export const NO_BLOCK_FACES: BlockFaces = { fonts: [], runs: new Map() };

/**
 * The read on open for `block` (ADR-0271 section 5): what the writer does with a new word in each of its fonts, in as
 * few reads as `MAX_BLOCK_FACE_RUNS` allows, asked once when the block is selected and never while it is typed in.
 *
 * ## Anything but an answer at `version` is NO FACES, and the words typed are untouched by it
 *
 * Without the answer a new word is drawn in the face PDF.js loaded for its run, or the run's kind of face, and is
 * written as the writer writes it either way. An answer at another version describes objects the open block no longer
 * names; a refusal is a document not open or poisoned, which the edit the person makes next says in its own words.
 */
export function readBlockFaces(
  client: ContractClient,
  docId: DocId,
  page: number,
  block: TextBlock,
  /** The read that named the block: its version. */
  read: BlocksRead,
): Promise<BlockFaces> {
  // ONCE PER BLOCK AND READ (ADR-0274's measurement: a read at every first press on a block, 0.9 s each in the lane ahead
  // of the finish). Held on the read, so a new version asks again and the answers go with the read they describe.
  const byRead = facesAsked.get(client) ?? new WeakMap<BlocksRead, Map<string, Promise<BlockFaces>>>();
  facesAsked.set(client, byRead);
  const held = byRead.get(read) ?? new Map<string, Promise<BlockFaces>>();
  byRead.set(read, held);
  const key = JSON.stringify([docId, page, block.form ?? null, block.lines.map((line) => line.runs.map((run) => run.index))]);
  const known = held.get(key);
  if (known !== undefined) return known;
  const asking = askBlockFaces(client, docId, page, block, read);
  held.set(key, asking);
  return asking;
}

/** The answers {@link readBlockFaces} has asked for, by the client asked and the read that named their blocks. */
const facesAsked = new WeakMap<ContractClient, WeakMap<BlocksRead, Map<string, Promise<BlockFaces>>>>();

async function askBlockFaces(client: ContractClient, docId: DocId, page: number, block: TextBlock, read: BlocksRead): Promise<BlockFaces> {
  const indices = [...new Set(block.lines.flatMap((line) => line.runs.map((run) => run.index)))];
  const fonts: BlockFontRead[] = [];
  const runs = new Map<number, number>();
  for (let from = 0; from < indices.length; from += MAX_BLOCK_FACE_RUNS) {
    const asked = indices.slice(from, from + MAX_BLOCK_FACE_RUNS);
    const answer = await client['document.blockFaces']({
      docId,
      page,
      indices: asked,
      ...(block.form === undefined ? {} : { form: block.form }),
      // FOR THIS READ'S VERSION: a write that replaced it first makes main run nothing (`stale-target`, ADR-0274).
      version: read.version,
    });
    if (!answer.ok || answer.value.version !== read.version) return NO_BLOCK_FACES;
    const base = fonts.length;
    fonts.push(...answer.value.fonts);
    asked.forEach((index, at) => {
      const place = answer.value.runs[at];
      if (place !== null && place !== undefined) runs.set(index, base + place);
    });
  }
  return { fonts, runs };
}

/**
 * How writing one block ended, as far as the editor over it has to act: written, nothing to write, a signed document
 * the person chose to leave as it is, or refused with the problem the editor says beside the words.
 */
export type BlockCommit = 'written' | 'unchanged' | 'held' | { readonly refused: CommandProblem };

/**
 * Writes one block's new words: `editTextBlock`, through the one dispatcher.
 *
 * ## The block AS READ, and the version it was read at
 *
 * The lines are the indices `document.textBlocks` answered, unchanged — PDFium's
 * own numbering, which the page's structured text does not share, so an index
 * derived here would edit text nobody chose. The version is the read's, so
 * `#refuseIfStale` asks *is this the page the outline described*.
 *
 * ## An edit that changed nothing sends nothing
 *
 * Regenerating a page's content stream for no change is the whole cost of an
 * edit paid for nothing, and the kernel refuses it. The words are compared with
 * `lineText` — the rule the kernel diffs with — so *unchanged* here and there
 * are one opinion.
 *
 * ## EVERY refusal is the EDITOR's to say (ADR-0169 Decision 5)
 *
 * The words were typed into the editor, and a dialog over it, closing it as it
 * went, threw them away: the owner's *preserve, never drop* broken by the one
 * surface built for typing. So no refusal opens a dialog here. The editor stays
 * open with the words and says the problem beside them, its characters or its
 * reference with it; the person changes the words, or Escape puts the page's
 * text back.
 *
 * ## `held`: a signed document the person chose to leave as it is
 *
 * The words went nowhere — Cancel on the signatures question, or no copy made
 * (ADR-0149) — so the editor keeps them rather than closing over what was typed.
 */
export async function commitTextBlock(
  deps: DocumentCommandDeps,
  docId: DocId,
  page: number,
  block: TextBlock,
  text: string,
  /** The read that named the block, with the page's blocks. */
  read: PageBlocksRead,
  /** What spans of the words are, and how paragraphs are set, where the person chose (ADR-0180). */
  formatting: BlockFormatting = {},
): Promise<BlockCommit> {
  const before = wordsOfBlock(block);
  // UNCHANGED ONLY WHEN THE WORDS AND THEIR FORMATTING both are: a bold word is an edit with the same words (ADR-0180).
  if (text === before && !isFormatted(formatting)) return 'unchanged';
  // A BLOCK ONLY PLACED — moved, scaled or turned, its words, marks, paragraphs and measure unchanged — is placed by the
  // operator writer on every page (ADR-0240's correction of 2026-10-19): it carries the lines' operators as they were,
  // where PDFium's writer would generate the whole page again and refuse a font it cannot write back. Not on a page read
  // unpacked, whose text the operator writer has not got (ADR-0232).
  const onlyPlaced =
    text === before &&
    formatting.place !== undefined &&
    formatting.place.width === undefined &&
    (formatting.marks?.length ?? 0) === 0 &&
    (formatting.paragraphs?.length ?? 0) === 0 &&
    read.unpacked !== true;
  // THE BLOCK ALONE: one that grows overlaps what is below it, and nothing else on the page moves (ADR-0271 section 11.1).
  return sendBlockEdit(deps, docId, page, onlyPlaced ? { ...read, rewrite: 'operators' } : read, block.form ?? null, [
    {
      lines: block.lines.map((line) => line.runs.map((run) => run.index)),
      soft: block.lines.map((line) => line.soft),
      text,
      ...formatting,
    },
  ]);
}

/** A block's words as it shows them, by the one join the kernel diffs against (ADR-0179): soft wraps are spaces. */
function wordsOfBlock(block: TextBlock): string {
  return paragraphsOfLines(block.lines.map((line) => ({ text: lineText(line.runs), soft: line.soft })));
}

/**
 * The ONE way a block edit leaves the renderer, an edit of blocks and an added box alike (B3a): the wire form through the
 * contract's encoder (ADR-0142), the writer the page's read named (ADR-0176 Decision 1: a page showing Type 3 text is
 * rewritten in its own content stream), reflow (a person typing sees the block grow and it stays that way), and the
 * outcome the editor says: written, held for the signatures question, or the refusal.
 */
async function sendBlockEdit(
  deps: DocumentCommandDeps,
  docId: DocId,
  page: number,
  read: BlocksRead,
  /** The form whose own content holds the blocks, or `null` for the page's (ADR-0269): one stream per command. */
  form: FormPath | null,
  blocks: Parameters<typeof blockEditOf>[0],
  inserts: PageInsert[] = [],
  /** The undo step a gesture's earlier command produced, joined and moved on (ADR-0200); absent, a step of its own. */
  step?: UndoStep,
): Promise<BlockCommit> {
  /** Set by the hook below to what the editor says: the signatures question left unanswered, or the refusal. */
  const kept: { outcome: Exclude<BlockCommit, 'written'> | undefined } = { outcome: undefined };
  const applied = await applyDocumentCommand(
    deps,
    docId,
    read.rewrite === 'objects'
      ? {
          kind: BLOCK_EDIT_KIND.objects,
          page,
          // NO REACH FOR PDFium's WRITER, whose place has none: the operator writer's alone wraps a one-line block there.
          ...blockEditOf(withoutReach(blocks), inserts),
          fit: 'reflow',
          version: read.version,
          // THE INDICES NAME THE PAGE AS THE READ SAW IT: unpacked, so the writer unpacks it first (ADR-0232).
          ...(read.unpacked === true ? { unpack: true } : {}),
        }
      : {
          kind: BLOCK_EDIT_KIND.operators,
          page,
          ...blockEditOf(blocks, inserts),
          fit: 'reflow',
          version: read.version,
          ...(form === null ? {} : { form }),
        },
    {
      keep: (error) => {
        // A FAILURE THAT CARRIES SOMETHING passes whole, so the editor can name the characters or show the reference.
        // HELD, too, for memory that ran out (ADR-0253): the person was told in its own window and chose not to try again.
        // AND UNCHANGED where the writer found its blocks already say the words, and nothing else was asked (ADR-0260): the
        // editor closes as on its own judgement, with no sentence and no new version.
        kept.outcome =
          error.code === 'text-unchanged'
            ? 'unchanged'
            : error.code === 'breaks-signatures' || error.code === 'out-of-memory'
              ? 'held'
              : { refused: 'detail' in error || error.code === 'internal' ? error : { code: error.code } };
        return true;
      },
      ...(step?.version === undefined ? {} : { joinsStep: step.version }),
      ...(step === undefined
        ? {}
        : {
            produced: (version: DocVersion) => {
              step.version = version;
            },
          }),
    },
  );
  if (applied) return 'written';
  // UNREACHABLE BY `applyDocumentCommand`'s OWN RULE: a command not applied answered a failure, and the hook kept it.
  if (kept.outcome === undefined) throw new Error('a block edit was neither applied nor refused');
  return kept.outcome;
}

/** The version a gesture's last command produced, which its next one names to join the same undo step (ADR-0200). */
export interface UndoStep {
  version: DocVersion | undefined;
}

/**
 * Writes one page's replacement (ADR-0267): the block entries `blocksReplaced` made from the page's read, in one command
 * of the block writer, joining `step`. The outcome is {@link commitTextBlock}'s.
 */
export function commitReplacement(
  deps: DocumentCommandDeps,
  docId: DocId,
  page: number,
  read: BlocksRead,
  /** The stream the entries' blocks are in (`commandsOf`): the page's own, `null`, or a form's. */
  form: FormPath | null,
  blocks: Parameters<typeof blockEditOf>[0],
  step: UndoStep,
): Promise<BlockCommit> {
  return sendBlockEdit(deps, docId, page, read, form, blocks, [], step);
}

/**
 * Writes several blocks of one page in ONE command: a join (the upper block's words with the lower's, the lower
 * emptied) and a split (each half, the second moved down) are each such a write (ADR-0180 Decision 7), and one command is
 * one undo step. The outcome is {@link commitTextBlock}'s.
 */
export function commitBlocks(
  deps: DocumentCommandDeps,
  docId: DocId,
  page: number,
  blocks: Parameters<typeof blockEditOf>[0],
  read: BlocksRead,
  /** The stream the blocks are in, which a join or split never leaves (`oneCommand`). */
  form: FormPath | null,
): Promise<BlockCommit> {
  return sendBlockEdit(deps, docId, page, read, form, blocks);
}

/**
 * Adds a box of new text to a page (ADR-0180 Decision 6, corrected 2026-10-06): the words and where they go, sent as
 * `inserts` on the same block wire an edit uses, by the writer the page's read named. The outcome is
 * {@link commitTextBlock}'s, so the editor over a new box says a refusal as the editor over a block does.
 *
 * `unchanged` for words that are only white space: a box nobody typed in adds nothing, and the kernel would refuse it.
 */
export async function commitPageInsert(
  deps: DocumentCommandDeps,
  docId: DocId,
  page: number,
  insert: PageInsert,
  read: BlocksRead,
): Promise<BlockCommit> {
  if (insert.text.trim() === '') return 'unchanged';
  // NO BLOCK, ONLY A BOX: the encoder's second argument, added to the page's own content.
  return sendBlockEdit(deps, docId, page, read, null, [], [insert]);
}

/**
 * The boxes on one page that are not text — the content walk's other objects, where a clip narrows one what shows of it,
 * and the pictures a person placed with Comment › Image — at the ONE version both reads answered: what Edit text's note
 * on a grown block counts as newly covered (B1.6). `undefined` when either read was refused, or when the two answered at
 * different versions, so boxes of one document are never laid over another's blocks.
 *
 * Edit text's own read, made when Edit object was withdrawn (R20, 2026-10-21): that tool's page read also grouped text
 * into blocks and described every object for picking, and the note reads none of that.
 */
export async function readPageContentBoxes(
  client: DocumentCommandDeps['client'],
  docId: DocId,
  page: number,
  /** Only what meets this area of the page, where given (`document.pageObjects`' `within`). */
  within?: AnnotationRect,
): Promise<{ readonly version: DocVersion; readonly boxes: readonly AnnotationRect[] } | undefined> {
  // EVERY PART, read whole at one version (ADR-0130): a page drawn one glyph per object is thousands of objects.
  const [content, marks] = await Promise.all([
    readWholeList(
      (from) => client['document.pageObjects']({ docId, page, from, ...(within === undefined ? {} : { within }) }),
      (part) => part.objects,
    ),
    readWholeList(
      (from) => client['document.annotations']({ docId, from }),
      (part) => part.annotations,
    ),
  ]);
  if (!content.ok || !marks.ok || content.value.version !== marks.value.version) return undefined;
  const boxes: AnnotationRect[] = [];
  for (const object of content.value.items) {
    if (object.kind === 'text') continue;
    boxes.push(shownOf(object));
  }
  for (const mark of marks.value.items) {
    // A PICTURE A PERSON PLACED, on this page and drawn in a region: what the content walk cannot see.
    if (mark.page === page && mark.pictured === true && mark.rect !== null) boxes.push(mark.rect);
  }
  return { version: content.value.version, boxes };
}

/**
 * PROTECT › Signatures — what the document's signatures say.
 *
 * A READ, so the panel it opens answers nothing: what a person does with the
 * answer is decide whether to trust the document, which is a judgement rather
 * than a command.
 */
/** *Check signatures*' id. The certification line draws it by its placement, never by this (ADR-0295). */
export const CHECK_SIGNATURES_COMMAND_ID = 'document.check-signatures';

export function signaturesCommand(
  deps: DocumentCommandDeps & {
    readonly toast: ShowToast;
    /** An `ask` that hears the window's report that it is shown, which starts the signed-version checks. */
    readonly ask: (id: string, props: unknown, onUpdate?: DialogReports) => Promise<unknown>;
  },
): UiCommand {
  return {
    id: CHECK_SIGNATURES_COMMAND_ID,
    feedback: RESULT_DIALOG,
    icon: 'BadgeCheck',
    title: SIGNATURES_COMMAND_TITLE,
    placements: [
      { surface: 'ribbon', section: 'protect', group: GROUP_SIGNATURES, order: 20 },
      // AND ON A CERTIFIED DOCUMENT'S LINE (ADR-0295), which draws what is placed on it and names no command.
      { surface: 'certification-line', order: 10 },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      if (context.docId === undefined) return;
      const read = await deps.client['document.signatures']({ docId: context.docId });
      if (!read.ok) {
        reportProblem(deps, read.error);
        return;
      }
      // SHOWN EVEN WHEN THE LIST IS EMPTY. *This document is not signed* is the
      // answer a person asked for, and a command that opened nothing would be
      // one that appears not to have run.
      const docId = context.docId;
      const signatures = read.value.signatures.map((signature) => ({ ...signature }));
      const shown = { signatures, unreadable: read.value.unreadable, fileChanged: read.value.fileChanged };
      // THE SIGNED VERSIONS ARE CHECKED AFTER THE WINDOW OPENS (ADR-0291 Decision 7, built as written by the owner's
      // decision of 2026-11-13): one at a time, each signature that does not cover the whole file, and each button
      // offered as its check passes. Main keeps each answer for the document's version, so opening it again is instant.
      let open = true;
      const onReport: DialogReports = (report, reply) => {
        if (!SIGNATURES_SHOWN.safeParse(report).success) return;
        void (async () => {
          const verified: number[] = [];
          const checkedAt: number[] = [];
          for (const signature of signatures) {
            if (!open) return;
            if (signature.coversDocument && signature.coversWholeFile) continue;
            const checked = await deps.client['document.signedVersionVerifies']({ docId, signedThrough: signature.signedThrough });
            // A CHECK THAT COULD NOT BE MADE offers nothing: the button is for a version known to be there.
            if (checked.ok && checked.value.verifies) verified.push(signature.signedThrough);
            // ANSWERED EITHER WAY: a signature that does not verify over the open document waits on this to be called
            // changed, and one whose check failed is said by what the open document shows.
            checkedAt.push(signature.signedThrough);
            reply({ ...shown, verified: [...verified], checked: [...checkedAt] });
          }
        })();
      };
      const chosen = SIGNATURES_RESULT.safeParse(
        await deps.ask(SIGNATURES_DIALOG_ID, { ...shown, verified: [], checked: [] }, onReport).finally(() => {
          open = false;
        }),
      );
      // CLOSED, which is reading it: nothing more to do.
      if (!chosen.success) return;
      // SAVE THIS SIGNED VERSION (ADR-0291 Decision 7): main cuts the saved file back to where the signature ends.
      const saved = await deps.client['document.saveSignedVersion']({ docId, signedThrough: chosen.data.signedThrough });
      if (!saved.ok) {
        reportProblem(deps, saved.error);
        return;
      }
      switch (saved.value.kind) {
        case 'saved':
          deps.toast('done', TOAST_SIGNED_VERSION_SAVED);
          return;
        case 'cancelled':
          return;
        case 'not-found':
          deps.toast('problem', TOAST_SIGNED_VERSION_NOT_FOUND);
          return;
        case 'refused':
        case 'onto-source':
        case 'write-failed':
          void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: copyProblemOf(saved.value.kind) });
          return;
      }
    },
  };
}

/**
 * PROTECT › Signatures — sign the document with a certificate the user picks.
 *
 * ## It calls `document.sign`, not `document.execute`
 *
 * The certificate is a private key and main picks it, so the command that
 * carries the bytes is minted main-side and is removed from
 * `renderableCommandSchema` — this side has no way to express it
 * ([ADR-0055](../../../docs/DECISIONS/0055-a-password-crosses-into-the-host-and-unlocking-is-an-open.md),
 * `document.placeImage`'s shape).
 *
 * ## The two refusals are SHOWN
 *
 * A person chose a certificate and got no signature. Returning quietly would be
 * the display-only failure — a control that ran and appeared to do nothing —
 * and a dismissal is the third outcome, which opens nothing because they did it
 * on purpose.
 */
export function signDocumentCommand(deps: DocumentCommandDeps & WritesAFile): UiCommand {
  return {
    id: 'document.sign-document',
    // UNSEEN FROM HERE: the ribbon's signature has no rectangle, so nothing on the page changes (`signDocument`).
    feedback: TOASTS,
    icon: 'Signature',
    title: SIGN_DOCUMENT_COMMAND_TITLE,
    tip: SIGN_DOCUMENT_TIP,
    placements: [{ surface: 'ribbon', section: 'protect', group: GROUP_SIGNATURES, order: 10 }],
    when: hasDocument,
    run: async (context): Promise<void> => {
      if (context.docId === undefined) return;
      await signDocument(deps, context.docId);
      // A SIGNING MAY HAVE CERTIFIED IT, so its line is read again once the attempt ends (ADR-0291's amendment); a read
      // after one that changed nothing answers what the line already says.
      deps.signatures.reread(context.docId);
    },
  };
}

/**
 * Signs a document — invisibly, or visibly where a rectangle was drawn.
 *
 * **One function for both entry points**, `placeImage`'s shape: the ribbon's
 * *Sign document* has no rectangle and the place-signature tool has one, and
 * everything after the dialog is the same call with one field more. Two copies
 * of this body would be two places the outcome handling could diverge — and the
 * outcome handling is where a refusal either reaches a person or does not.
 *
 * **A placement the dialog answered without a mark signs nothing.** The body
 * cannot produce that answer — it disables *Sign* until a look is chosen — and
 * signing invisibly instead would put an unseen signature where somebody drew a
 * visible one, which is the display-only defect with a credential attached.
 */
export async function signDocument(
  deps: Pick<DocumentCommandDeps, 'ask' | 'client' | 'onApplied'> & WritesAFile,
  docId: DocId,
  placement?: SignaturePlacement,
  /** `blob:` addresses for kept pictures — the browser's own unless a case counts them. */
  urls: LibraryPageDeps['urls'] = BLOB_URLS,
): Promise<void> {
  // A DOCUMENT THAT IS ALREADY SIGNED gets a plain notice first (the owner, 2026-10-08): the earlier signatures stay valid
  // and this one is added after them (ADR-0149), and Continue or Cancel. A read that fails or finds none asks nothing —
  // not knowing is not a reason to refuse a signing, and the signing's own refusals still apply.
  const already = await deps.client['document.signatures']({ docId });
  if (already.ok && (already.value.signatures.length > 0 || already.value.unreadable)) {
    const go = SIGN_AGAIN_RESULT.safeParse(
      await deps.ask(SIGN_AGAIN_DIALOG_ID, { count: already.value.signatures.length, unreadable: already.value.unreadable }),
    );
    if (!go.success) return;
  }
  // WHETHER IT MAY BE CERTIFIED (ADR-0291, question 3), from the lane's own read, so the dialog offers exactly what the
  // lane allows. A read that fails offers it: the lane still refuses a signed document, and not knowing refuses no one.
  const certificationRead = await deps.client['document.certification']({ docId });
  const holdsSignature = certificationRead.ok && certificationRead.value.signed;
  const library: LibraryPageDeps = { client: deps.client, ask: deps.ask, urls };
  // THE SIGNATURE LIBRARY, offered only where a signature is SEEN — a placement. Adding or removing a kept one is an
  // answer, after which the library is read again and the dialog asked again (`SIGN_DOCUMENT_ANSWERS`).
  let answer: SignDocumentAnswer | undefined;
  let offered: readonly KeptSignature[];
  for (;;) {
    const { kept, release } =
      placement === undefined ? { kept: [], release: (): void => undefined } : await keptEntries(library, 'signature');
    offered = kept;
    let answered: SignDocumentAnswers | undefined;
    try {
      answered = (await deps.ask(SIGN_DOCUMENT_DIALOG_ID, { placed: placement !== undefined, kept, signed: holdsSignature })) as
        | SignDocumentAnswers
        | undefined;
    } finally {
      release();
    }
    if (answered === undefined) return;
    if (!('library' in answered)) {
      answer = answered;
      break;
    }
    if (answered.library === 'add') await keepPicture(library, 'signature');
    else await deps.client['library.remove']({ id: answered.id });
  }
  if (placement !== undefined && answer.mark === undefined) return;
  // THE LOOK AS IT IS SENT: a kept typed one by its name and face, and a typed name as its outline (ADR-0150). Refused
  // here, before the certificate is asked for, so a name its face cannot write never costs a passphrase.
  const chosen = answer.mark === undefined ? undefined : chosenOfKept(answer.mark, offered);
  let mark: RequestedSignatureMark | undefined;
  if (chosen !== undefined) {
    const requested = await requestedMarkOf(chosen);
    if (requested.kind === 'problem') {
      void deps.ask(SIGNATURE_PROBLEM_DIALOG_ID, requested.problem);
      return;
    }
    mark = requested.mark;
  }

  const signed = await deps.client['document.sign']({
    docId,
    passphrase: answer.passphrase,
    ...(answer.name === undefined ? {} : { name: answer.name }),
    ...(answer.reason === undefined ? {} : { reason: answer.reason }),
    ...(answer.location === undefined ? {} : { location: answer.location }),
    ...(answer.contactInfo === undefined ? {} : { contactInfo: answer.contactInfo }),
    ...(answer.certify === undefined ? {} : { certify: answer.certify }),
    ...(answer.timestamp === undefined ? {} : { timestamp: answer.timestamp }),
    ...(placement === undefined || mark === undefined
      ? {}
      : { appearance: { ...placement, mark } }),
  });
  if (!signed.ok) {
    reportProblem(deps, signed.error);
    return;
  }
  if (signed.value.kind === 'cancelled') return;
  if (signed.value.kind === 'signed') {
    deps.onApplied({ version: signed.value.version, byteLength: signed.value.byteLength });
    // KEPT ONCE IT HAS SIGNED, so a look that failed to sign is not kept as though it had worked. Only a typed or drawn
    // look is kept here; a picture is kept through the library's own picker, and a kept one already is.
    if (answer.keep === true && (chosen?.kind === 'typed' || chosen?.kind === 'drawn')) {
      await deps.client['library.keepSignature']({ mark: chosen });
    }
    // THE TRIM IS TOLD, exactly as `applyDocumentCommand` tells it: the log
    // has a ceiling, and a person whose earliest undo went away finds out
    // here or not at all.
    if (signed.value.historyDropped > 0) {
      void deps.ask(HISTORY_TRIMMED_DIALOG_ID, { dropped: signed.value.historyDropped });
    }
    // AN UNSEEN SIGNATURE IS SAID: with no rectangle nothing on the page changes. A placed one is its own confirmation.
    if (placement === undefined) confirmDone(deps, TOAST_DOCUMENT_SIGNED);
    return;
  }
  // VOIDED for `reportProblem`'s reason: this dialog declares no result, so
  // awaiting it would hold the command open until a person closed a message.
  void deps.ask(SIGN_PROBLEM_DIALOG_ID, { reason: signed.value.kind });
}

/**
 * Whether a DocuSign integration key is stored — the one input DocuSign's
 * commands cannot run without (ADR-0059).
 *
 * **Required, not optional with a default.** A default of *ready* would mount two
 * controls that can only refuse on every machine that has no key, which is the
 * wired-tools rule's defect with a sign-in page behind it.
 */
export interface DocusignReadiness {
  readonly docusignReady: () => boolean;
}

/**
 * PROTECT › Signatures — send the document to DocuSign for signature.
 *
 * ## The outcome is TOLD, including success
 *
 * Sending uploads the document to a third party and emails people. A command
 * that returned quietly after that would leave a person unsure whether it
 * happened, so `sent` opens the notice as every refusal does. A dismissed dialog
 * sends nothing and says nothing, because the person did that on purpose.
 */
export function docusignSendCommand(deps: DocumentCommandDeps & DocusignReadiness & SettlesMarksFirst): UiCommand {
  return {
    id: 'document.docusign-send',
    feedback: RESULT_DIALOG,
    icon: 'Send',
    title: DOCUSIGN_SEND_COMMAND_TITLE,
    placements: [{ surface: 'ribbon', section: 'protect', group: GROUP_SIGNATURES, order: 30 }],
    when: (context) => hasDocument(context) && deps.docusignReady(),
    run: async (context): Promise<void> => {
      if (context.docId === undefined) return;
      if (!(await deps.settleMarks(context.docId, 'send'))) return;
      const answer = (await deps.ask(DOCUSIGN_SEND_DIALOG_ID, {})) as DocusignSendAnswer | undefined;
      if (answer === undefined) return;
      const sent = await deps.client['docusign.send']({
        docId: context.docId,
        emailSubject: answer.emailSubject,
        signers: answer.signers,
      });
      if (!sent.ok) {
        reportProblem(deps, sent.error);
        return;
      }
      void deps.ask(DOCUSIGN_NOTICE_DIALOG_ID, { reason: sent.value.kind });
    },
  };
}

/**
 * PROTECT › Signatures — save the signed copy DocuSign holds, as a new file.
 *
 * ## A COPY, and its write outcomes are a copy's
 *
 * `main` picks the destination and writes it, so a failed write and a contested
 * destination reach the save-problem dialog exactly as `snapshotRegion`'s do —
 * two sentences for the same outcome would be a second opinion about it (B3a).
 * A written copy confirms through `confirmWritten`, as every file write does.
 */
export function docusignRetrieveCommand(
  deps: DocumentCommandDeps & DocusignReadiness & WritesAFile,
): UiCommand {
  return {
    id: 'document.docusign-retrieve',
    feedback: TOASTS,
    icon: 'Inbox',
    title: DOCUSIGN_RETRIEVE_COMMAND_TITLE,
    placements: [{ surface: 'ribbon', section: 'protect', group: GROUP_SIGNATURES, order: 31 }],
    when: (context) => hasDocument(context) && deps.docusignReady(),
    run: async (context): Promise<void> => {
      if (context.docId === undefined) return;
      const answer = await deps.client['docusign.retrieve']({ docId: context.docId });
      if (!answer.ok) {
        reportProblem(deps, answer.error);
        return;
      }
      const outcome = answer.value;
      switch (outcome.kind) {
        case 'copied':
          confirmWritten(deps, TOAST_SIGNED_COPY_SAVED, outcome.written);
          return;
        case 'cancelled':
          return;
        case 'write-failed':
        case 'refused':
        case 'onto-source':
          void deps.ask(SAVE_PROBLEM_DIALOG_ID, {
            outcome: copyProblemOf(outcome.kind),
          });
          return;
        case 'not-completed':
          void deps.ask(DOCUSIGN_NOTICE_DIALOG_ID, { reason: outcome.kind, status: outcome.status });
          return;
        case 'nothing-sent':
        case 'no-integration-key':
        case 'secrets-unavailable':
        case 'sign-in-cancelled':
        case 'sign-in-timed-out':
        case 'sign-in-denied':
        case 'sign-in-unavailable':
        case 'unauthorised':
        case 'rejected':
        case 'unreachable':
        case 'unexpected-answer':
        case 'no-account':
          void deps.ask(DOCUSIGN_NOTICE_DIALOG_ID, { reason: outcome.kind });
      }
    },
  };
}

/**
 * PROTECT › Document — strip active content, and optionally flatten.
 *
 * Invariant 24 says this build runs none of what this removes. The command is
 * about the document a person hands to **somebody else**, whose reader makes
 * its own choices.
 */
export function sanitizeDocumentCommand(deps: DocumentCommandDeps & WritesAFile): UiCommand {
  return {
    id: 'document.sanitize',
    feedback: TOASTS,
    icon: 'ShieldCheck',
    title: SANITIZE_DOCUMENT_COMMAND_TITLE,
    placements: [{ surface: 'ribbon', section: 'protect', group: GROUP_ENCRYPTION, order: 20 }],
    when: hasDocument,
    run: async (context): Promise<void> => {
      if (context.docId === undefined) return;
      const answer = (await deps.ask(SANITIZE_DOCUMENT_DIALOG_ID, {})) as
        | SanitizeDocumentAnswer
        | undefined;
      if (answer === undefined) return;

      // OUT OF SIGHT: scripts, actions and embedded files are not drawn, so removing them changes nothing on the page.
      const applied = await applyDocumentCommand(deps, context.docId, {
        kind: 'sanitizeDocument',
        parts: [...answer.parts],
      });
      if (applied) confirmDone(deps, TOAST_ACTIVE_CONTENT_REMOVED);
    },
  };
}

/**
 * File › Document properties
 * ([ADR-0283](../../../../docs/DECISIONS/0283-document-properties-edits-the-info-dictionary-and-the-xmp-packet-together.md)):
 * main's reading and the fonts, the window, and — only where a value changed — `setDocumentInformation`, which writes
 * the Info dictionary and the XMP packet together. A read that is refused is said, as any command's refusal is.
 */
export function documentPropertiesCommand(deps: DocumentCommandDeps & WritesAFile): UiCommand {
  return {
    id: 'document.properties',
    feedback: TOASTS,
    icon: 'Info',
    title: DOCUMENT_PROPERTIES_COMMAND_TITLE,
    placements: [{ surface: 'menu-bar', menu: 'file', group: 2, order: 30 }],
    when: hasDocument,
    run: async (context): Promise<void> => {
      if (context.docId === undefined) return;
      const docId = context.docId;
      const [read, fonts] = await Promise.all([deps.client['document.information']({ docId }), deps.client['document.fonts']({ docId })]);
      if (!read.ok) {
        reportProblem(deps, read.error);
        return;
      }
      const information = read.value.information;
      const answer = DOCUMENT_PROPERTIES_RESULT.safeParse(
        await deps.ask(DOCUMENT_PROPERTIES_DIALOG_ID, {
          information,
          // THE FONTS ARE A SECOND READ, `document.fonts` (B3a): where it is refused the window still opens, saying none.
          fonts: fonts.ok ? fonts.value.fonts : [],
          fontsTruncated: fonts.ok && fonts.value.truncated,
          bytes: context.openDocuments.find((open) => open.docId === docId)?.byteLength ?? 0,
        }),
      );
      if (!answer.success) return;
      const fields = answer.data.fields;
      const before = information.fields;
      // NOTHING CHANGED, NOTHING SENT: a command that writes what was there would take a checkpoint and move the version.
      if ((Object.keys(fields) as (keyof typeof fields)[]).every((key) => fields[key] === before[key])) return;
      if (await applyDocumentCommand(deps, docId, { kind: 'setDocumentInformation', fields })) confirmDone(deps, TOAST_DOCUMENT_PROPERTIES_SET);
    },
  };
}

/**
 * PROTECT › Redact — mark every occurrence of a term.
 *
 * **It marks and does not remove**, which is the row's own design rather than
 * an incomplete half: a search that redacts in one irreversible step removes
 * content on a guess, and what a person cannot check beforehand is what else
 * matched. The marks are visible and erasable; `applyRedactions` is the
 * irreversible command, behind its own confirm.
 */
export function redactMatchesCommand(deps: DocumentCommandDeps): UiCommand {
  return {
    id: 'document.redact-matches',
    feedback: VISIBLE,
    icon: 'TextSearch',
    title: REDACT_MATCHES_COMMAND_TITLE,
    ribbonTitle: RIBBON_REDACT_MATCHES,
    placements: [{ surface: 'ribbon', section: 'protect', group: GROUP_REDACT, order: 20 }],
    when: hasDocument,
    run: async (context): Promise<void> => {
      if (context.docId === undefined || context.page === undefined) return;
      const answer = (await deps.ask(REDACT_MATCHES_DIALOG_ID, { page: context.page })) as
        | RedactMatchesAnswer
        | undefined;
      if (answer === undefined) return;

      await applyDocumentCommand(deps, context.docId, {
        kind: 'markMatchesForRedaction',
        query: answer.query,
        pages: answer.pages === 'all' ? 'all' : [...answer.pages],
      });
    },
  };
}

/**
 * PROTECT › Redact — burn every mark on the scoped pages into the document.
 *
 * The other half of D3 row 131's mark, which has said since 2026-09-06 that
 * applying is *a different command with a different save mode*. This is it.
 *
 * **The dialog is the confirm**, and the command dispatches nothing on a
 * dismissal — the mutation-dialog gate, which matters more here than anywhere
 * else in this file: the undo is a checkpoint, and a checkpoint is dropped when
 * the document closes.
 */
export function applyRedactionsCommand(
  deps: DocumentCommandDeps & {
    /**
     * Whether to ask first — *Confirm before redacting*, read when the command RUNS so a changed setting applies to
     * the next burn-in. Required: a burn-in that skipped the dialog by default would be the unsafe side.
     */
    readonly confirm: () => boolean;
    /** Where *Nothing is marked for redaction* is said. */
    readonly toast: ShowToast;
  },
): UiCommand {
  return {
    id: 'document.apply-redactions',
    feedback: VISIBLE,
    icon: 'ShieldAlert',
    title: APPLY_REDACTIONS_COMMAND_TITLE,
    placements: [
      { surface: 'ribbon', section: 'protect', group: GROUP_REDACT, order: 10 },
      // AND COMMENT › REDACT, beside the two marks, so a person who marks there need not go to Protect to burn them in
      // (the owner's review of 0.1.12.0). The same command, a second placement: one `run`, one dialog, one confirm.
      { surface: 'ribbon', section: 'comment', group: GROUP_REDACT, order: 64, size: 'small' },
    ],
    when: hasDocument,
    run: async (context): Promise<void> => {
      if (context.docId === undefined || context.page === undefined) return;
      // NOTHING MARKED IS SAID, never offered (F-P1): an Apply with no marks to burn in is a control that does nothing.
      // Counted from main's own list of the document's annotations, which is what the marks on the pages are drawn
      // from. A refused read counts nothing and goes on: the burn-in meets the same refusal and reports it.
      const tally = await tallyPendingRedactions(deps.client, context.docId);
      if (tally?.marks === 0) {
        deps.toast('problem', TOAST_NOTHING_MARKED);
        return;
      }
      // UNASKED ONLY WHEN THE PERSON TURNED THE CONFIRMATION OFF, and then with exactly what the dialog would have
      // started on (`applyRedactionsDefaults`). A REFUSED COUNT still asks, and the dialog then says no number it does
      // not have: a refusal must never be the route past the confirmation.
      const answer = deps.confirm()
        ? ((await deps.ask(APPLY_REDACTIONS_DIALOG_ID, tally === undefined ? {} : { counted: tally })) as
            | ApplyRedactionsAnswer
            | undefined)
        : applyRedactionsDefaults();
      if (answer === undefined) return;

      await applyDocumentCommand(deps, context.docId, {
        kind: 'applyRedactions',
        // EVERY MARK IN THE DOCUMENT (the owner, 2026-11-10): a page scope could remove nothing while marks stood on
        // other pages. `'all'`, never expanded, so the payload is the same size for two pages and two thousand (L11).
        pages: 'all',
        cover: answer.cover,
        images: answer.images,
        // THE DIALOG'S ANSWER, never a default chosen here. A `?? false` at this
        // call site would be a second place deciding what happens to the title,
        // and it would go on compiling the day the dialog stopped sending it.
        keepTitle: answer.keepTitle,
        // AND THE BOOKMARKS, for the same reason (ADR-0163's correction of 2026-11-06).
        keepBookmarks: answer.keepBookmarks,
      });
    },
  };
}

/**
 * A redaction mark's own menu › Apply this mark — burn that one in and leave every other a mark (the owner, 2026-12-19).
 *
 * {@link applyRedactionsCommand}'s window, choices and confirmation, over one mark: THE ONE THE RIGHT PRESS LANDED ON,
 * whatever is selected and whichever tool is on (`CommandContext.pressedMark`), or from the palette the one redaction
 * mark selected. Two selected and nothing pressed is no *this*, and it is not offered. It names the mark by its place and
 * the version that was read at, so a document that has moved refuses it rather than burning in whichever mark now sits
 * there.
 *
 * The count of the others is main's, read as the burn-in of them all reads it. A refused read says no number and still
 * asks, for that command's reason: a refusal is never the route past the confirmation.
 */
export function applyRedactionMarkCommand(
  deps: DocumentCommandDeps & {
    /** {@link applyRedactionsCommand}'s `confirm`: *Confirm before redacting*. */
    readonly confirm: () => boolean;
    /** What is selected now, read through a function for the annotation commands' reason. */
    readonly selection: () => AnnotationSelection | undefined;
  },
): UiCommand {
  const chosen = (context: CommandContext): CommandContext['pressedMark'] => {
    if (context.pressedMark !== undefined) return context.pressedMark;
    const selection = deps.selection();
    const [only, ...others] = selection?.items ?? [];
    if (selection === undefined || only?.kind !== 'redact' || others.length > 0) return undefined;
    return { page: selection.page, index: only.index, version: selection.version };
  };
  return {
    id: 'document.apply-redaction-mark',
    feedback: VISIBLE,
    icon: 'ShieldAlert',
    title: APPLY_REDACTION_MARK_COMMAND_TITLE,
    // FIRST on the mark's menu: it is what a redaction mark is for.
    placements: [{ surface: 'context-menu', context: 'mark', order: 10 }],
    when: (context) => chosen(context) !== undefined,
    run: async (context): Promise<void> => {
      const mark = chosen(context);
      if (mark === undefined || context.docId === undefined) return;
      const tally = await tallyPendingRedactions(deps.client, context.docId);
      const one = { page: mark.page + 1, ...(tally === undefined ? {} : { others: Math.max(tally.marks - 1, 0) }) };
      const answer = deps.confirm()
        ? ((await deps.ask(APPLY_REDACTIONS_DIALOG_ID, { one })) as ApplyRedactionsAnswer | undefined)
        : applyRedactionsDefaults();
      if (answer === undefined) return;
      const { cover, images, keepTitle, keepBookmarks } = answer;
      await applyDocumentCommand(deps, context.docId, { kind: 'applyRedactionMark', ...mark, cover, images, keepTitle, keepBookmarks });
    },
  };
}

/**
 * PROTECT › Encryption — set, change or remove a document's password.
 *
 * ## ONE COMMAND FOR THREE ROWS
 *
 * D7 lists *set user/owner password*, *permission flags* and *remove password*
 * separately, and the format writes all three as one thing: `/Encrypt` present
 * with these terms, or absent. Three commands would be three writers of one
 * concern (B3), and the first of them to learn a term the others did not would
 * be the one that quietly disagreed.
 *
 * ## The effect is on the SAVE, and the surface says so
 *
 * Measured 2026-09-12: MuPDF keeps a document's encryption through an ordinary
 * save and there is no in-session call that sets one, so the command records
 * the terms and the next save writes them. The dialog's own sentence tells a
 * person that — a protection command that appeared to have done something to
 * the file on screen would be claiming an effect that has not happened yet.
 */
export function protectDocumentCommand(
  deps: DocumentCommandDeps &
    WritesAFile & {
      /**
       * The renderer's keys for each document (ADR-0171 Decision 7): a user password this command sets is one the person
       * typed, and the document's view needs it once the protect has drawn.
       */
      readonly documentKeys: DocumentKeys;
    },
): UiCommand {
  return {
    id: 'document.protect',
    // NOTHING ON THE PAGE SHOWS A PASSWORD, and it takes effect at the next save (ADR-0141).
    feedback: TOASTS,
    icon: 'Lock',
    title: PROTECT_DOCUMENT_COMMAND_TITLE,
    ribbonTitle: RIBBON_PROTECT_DOCUMENT,
    placements: [{ surface: 'ribbon', section: 'protect', group: GROUP_ENCRYPTION, order: 10 }],
    when: hasDocument,
    run: async (context): Promise<void> => {
      if (context.docId === undefined) return;
      const answer = (await deps.ask(PROTECT_DOCUMENT_DIALOG_ID, {})) as
        | ProtectDocumentAnswer
        | undefined;
      // A DISMISSAL DISPATCHES NOTHING, which is the mutation-dialog gate.
      if (answer === undefined) return;

      const applied = await applyDocumentCommand(deps, context.docId, {
        kind: 'setDocumentProtection',
        encryption: answer.encryption,
        ...(answer.userPassword === undefined ? {} : { userPassword: answer.userPassword }),
        ...(answer.ownerPassword === undefined ? {} : { ownerPassword: answer.ownerPassword }),
        // SENT EVEN WHEN EVERYTHING IS GRANTED, and not omitted as a
        // "default". The payload's optional `permissions` means *this caller
        // has no opinion*; this caller has one, it is on screen, and a person
        // who unticked nothing chose to withhold nothing.
        permissions: [...answer.permissions],
      });
      // KEPT ONLY ONCE MAIN APPLIED IT, so a key held is one this document stands with or stood with.
      if (applied && answer.userPassword !== undefined) deps.documentKeys.hold(context.docId, answer.userPassword);
      if (applied) confirmDone(deps, TOAST_PROTECTION_SET);
    },
  };
}
