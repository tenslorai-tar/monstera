import { ABOUT_DIALOG } from '../dialogs/about.js';
import { AI_SETUP_DIALOG } from '../dialogs/aiSetup.js';
import { APPLY_REDACTIONS_DIALOG } from '../dialogs/applyRedactions.js';
import { BATES_NUMBER_DIALOG } from '../dialogs/batesNumber.js';
import { CAMERA_CAPTURE_DIALOG } from '../dialogs/cameraCapture.js';
import { CLOSE_UNSAVED_DIALOG } from '../dialogs/closeUnsaved.js';
import { WORDS_NOT_WRITTEN_DIALOG } from '../dialogs/wordsNotWritten.js';
import { CLOUD_OUTCOME_DIALOG } from '../dialogs/cloudOutcome.js';
import { CLOUD_DIALOG } from '../dialogs/cloudStorage.js';
import { CLOUD_VIEW_ONLY_DIALOG } from '../dialogs/cloudViewOnly.js';
import { OUT_OF_MEMORY_DIALOG } from '../dialogs/outOfMemory.js';
import { COMMAND_PROBLEM_DIALOG } from '../dialogs/commandProblem.js';
import { COMPONENTS_DIALOG } from '../dialogs/components.js';
import { CROP_PAGES_DIALOG } from '../dialogs/cropPages.js';
import { DELETE_PAGES_DIALOG } from '../dialogs/deletePages.js';
import { DELETE_FIELDS_DIALOG } from '../dialogs/deleteFields.js';
import { DOCUMENT_PASSWORD_DIALOG } from '../dialogs/documentPassword.js';
import { DOCUSIGN_NOTICE_DIALOG } from '../dialogs/docusignNotice.js';
import { DOCUSIGN_SEND_DIALOG } from '../dialogs/docusignSend.js';
import { DONATE_DIALOG } from '../dialogs/donate.js';
import { RATE_US_DIALOG } from '../dialogs/rateUs.js';
import { DUPLICATE_PAGES_DIALOG } from '../dialogs/duplicatePages.js';
import { ENHANCE_OUTCOME_DIALOG } from '../dialogs/enhanceOutcome.js';
import { EXPORT_EXCEL_DIALOG } from '../dialogs/exportExcel.js';
import { EXPORT_PAGE_IMAGES_DIALOG } from '../dialogs/exportPageImages.js';
import { EXPORT_LAYOUT_TEXT_DIALOG, EXPORT_TEXT_DIALOG } from '../dialogs/exportPages.js';
import { EXPORT_POWERPOINT_DIALOG, POWERPOINT_OUTCOME_DIALOG } from '../dialogs/exportPowerPoint.js';
import { EXPORT_WORD_DIALOG } from '../dialogs/exportWord.js';
import { EXTERNAL_EDIT_PROBLEM_DIALOG } from '../dialogs/externalEditProblem.js';
import { EXTRACT_PAGES_DIALOG } from '../dialogs/extractPages.js';
import { FIELD_COPY_DIALOG } from '../dialogs/fieldCopy.js';
import { IMPORT_FORM_DATA_RESULT_DIALOG } from '../dialogs/importFormDataResult.js';
import { IMPORT_SETTINGS_RESULT_DIALOG } from '../dialogs/importSettingsResult.js';
import { IMPORT_SKIPPED_DIALOG } from '../dialogs/importSkipped.js';
import { TAB_ORDER_DIALOG } from '../dialogs/tabOrder.js';
import { FLAT_FIELDS_DIALOG } from '../dialogs/flatFields.js';
import { FLATTEN_FORM_DIALOG } from '../dialogs/flattenForm.js';
import { RESET_FORM_DIALOG } from '../dialogs/resetForm.js';
import { FOLLOW_LINK_DIALOG } from '../dialogs/followLink.js';
import { SUBMIT_FORM_DIALOG } from '../dialogs/submitForm.js';
import { OPEN_BUTTON_FILE_DIALOG } from '../dialogs/openButtonFile.js';
import { GENERATE_TOC_DIALOG } from '../dialogs/generateToc.js';
import { HEADER_FOOTER_DIALOG } from '../dialogs/headerFooter.js';
import { HELP_DIALOG } from '../dialogs/help.js';
import { HISTORY_TRIMMED_DIALOG } from '../dialogs/historyTrimmed.js';
import { COMPONENT_CANNOT_START_DIALOG } from '../dialogs/componentCannotStart.js';
import { PERMISSION_PASSWORD_REPLACED_DIALOG } from '../dialogs/permissionPasswordReplaced.js';
import { IMPORT_ANNOTATIONS_PROBLEM_DIALOG } from '../dialogs/importAnnotationsProblem.js';
import { IMPORT_ANNOTATIONS_RESULT_DIALOG } from '../dialogs/importAnnotationsResult.js';
import { IMPORT_FORM_DATA_PROBLEM_DIALOG } from '../dialogs/importFormDataProblem.js';
import { IMPORT_PAGE_AS_LAYER_DIALOG } from '../dialogs/importPageAsLayer.js';
import { INSERT_FROM_PDF_DIALOG } from '../dialogs/insertFromPdf.js';
import { INSERT_IMAGE_PROBLEM_DIALOG } from '../dialogs/insertImageProblem.js';
import { CONVERT_SCAN_DIALOG } from '../dialogs/convertScan.js';
import { INSERT_MARKDOWN_DIALOG } from '../dialogs/insertMarkdown.js';
import { NEW_FROM_TEXT_DIALOG } from '../dialogs/newFromText.js';
import { INSERT_BLANK_PAGE_DIALOG } from '../dialogs/insertBlankPage.js';
import { INSERT_IMAGES_DIALOG } from '../dialogs/insertImages.js';
import { RESTORE_VERSION_DIALOG } from '../dialogs/restoreVersion.js';
import { HELD_COPIES_DIALOG } from '../dialogs/heldCopies.js';
import { KEPT_BACKUPS_DIALOG } from '../dialogs/keptBackups.js';
import { KEYBOARD_SHORTCUTS_DIALOG } from '../dialogs/keyboardShortcuts.js';
import { MARKDOWN_IMPORT_PROBLEM_DIALOG } from '../dialogs/markdownImportProblem.js';
import { MERGE_DOCUMENT_DIALOG } from '../dialogs/mergeDocument.js';
import { OCR_DIALOG } from '../dialogs/ocr.js';
import { OCR_OUTCOME_DIALOG } from '../dialogs/ocrOutcome.js';
import { OPEN_FROM_URL_DIALOG } from '../dialogs/openFromUrl.js';
import { OPTIMIZE_DIALOG } from '../dialogs/optimize.js';
import { PAGE_BARCODES_DIALOG } from '../dialogs/pageBarcodes.js';
import { FORM_SCRIPTS_NOTICE_DIALOG } from '../dialogs/formScriptsNotice.js';
import { PAGE_MARKS_NOTICE_DIALOG } from '../dialogs/pageMarksNotice.js';
import { PAGE_TRANSITION_DIALOG } from '../dialogs/pageTransition.js';
import { PDFA_LEVEL_DIALOG } from '../dialogs/pdfaLevel.js';
import { PDFA_REMOVALS_DIALOG } from '../dialogs/pdfaRemovals.js';
import { CURVES_RESULT_DIALOG, TEXT_TO_CURVES_DIALOG } from '../dialogs/textToCurves.js';
import { PENDING_REDACTIONS_DIALOG } from '../dialogs/pendingRedactions.js';
import { PLACE_BARCODE_DIALOG } from '../dialogs/placeBarcode.js';
import { PRINT_DIALOG } from '../dialogs/print.js';
import { REGION_READ_DIALOG } from '../dialogs/regionRead.js';
import { PROTECT_DOCUMENT_DIALOG } from '../dialogs/protectDocument.js';
import { REDACT_MATCHES_DIALOG } from '../dialogs/redactMatches.js';
import { REIMPORT_EXTERNAL_EDIT_DIALOG } from '../dialogs/reimportExternalEdit.js';
import { REPLACE_PAGE_DIALOG } from '../dialogs/replacePage.js';
import { RESIZE_PAGES_DIALOG } from '../dialogs/resizePages.js';
import { SANITIZE_DOCUMENT_DIALOG } from '../dialogs/sanitizeDocument.js';
import { DOCUMENT_PROPERTIES_DIALOG } from '../dialogs/documentProperties.js';
import { SAVE_PROBLEM_DIALOG } from '../dialogs/saveProblem.js';
import { SCAN_OUTCOME_DIALOG } from '../dialogs/scanOutcome.js';
import { SECURITY_UPDATE_DIALOG } from '../dialogs/securityUpdate.js';
import { STRAIGHTEN_OUTCOME_DIALOG } from '../dialogs/straightenOutcome.js';
import { SERVICE_REFUSED_DIALOG } from '../dialogs/serviceRefused.js';
import { SETTINGS_DIALOG } from '../dialogs/settings.js';
import { SETTINGS_PROBLEM_DIALOG } from '../dialogs/settingsProblem.js';
import { SIGN_DOCUMENT_DIALOG } from '../dialogs/signDocument.js';
import { SIGN_PROBLEM_DIALOG } from '../dialogs/signProblem.js';
import { SIGNATURE_DIALOG } from '../dialogs/signature.js';
import { SIGNATURE_BREAK_DIALOG } from '../dialogs/signatureBreak.js';
import { OCR_AGAIN_DIALOG } from '../dialogs/ocrAgain.js';
import { SIGN_AGAIN_DIALOG } from '../dialogs/signAgain.js';
import { SIGNED_EDIT_DIALOG } from '../dialogs/signedEdit.js';
import { APPEND_REFUSED_DIALOG } from '../dialogs/appendRefused.js';
import { CERTIFIED_EDIT_DIALOG } from '../dialogs/certifiedEdit.js';
import { SAVE_TOO_DEEP_DIALOG } from '../dialogs/saveTooDeep.js';
import { SIGNATURE_PROBLEM_DIALOG } from '../dialogs/signatureProblem.js';
import { SIGNATURES_DIALOG } from '../dialogs/signatures.js';
import { SPLIT_DOCUMENT_DIALOG } from '../dialogs/splitDocument.js';
import { STAMP_DIALOG } from '../dialogs/stamp.js';
import { TRANSLATE_PAGE_DIALOG } from '../dialogs/translatePage.js';
import { URL_OPEN_PROBLEM_DIALOG } from '../dialogs/urlOpenProblem.js';
import { OPEN_PROBLEM_DIALOG } from '../dialogs/openProblem.js';
import { READ_ONLY_FILE_DIALOG } from '../dialogs/readOnlyFile.js';
import { WATERMARK_PAGES_DIALOG } from '../dialogs/watermarkPages.js';
import { PAGE_BACKGROUND_DIALOG } from '../dialogs/pageBackground.js';
import { WORD_COUNT_DIALOG } from '../dialogs/wordCount.js';
import { WORKBOOK_INCOMPLETE_DIALOG } from '../dialogs/workbookIncomplete.js';
import { BOXED_CHARACTERS_DIALOG } from '../dialogs/boxedCharacters.js';
import { PAGES_LEFT_DIALOG } from '../dialogs/pagesLeft.js';
import { UNSEALED_COPIES_DIALOG } from '../dialogs/unsealedCopies.js';
import type { RegisteredDialog } from './dialogs.js';

/**
 * Every dialog the application registers, in one list.
 *
 * The shell builds its `DialogRegistry` from this and nothing else, and the dialog gallery
 * (`gallery/dialogGallery.tsx`), which opens each one for review by eye, takes the same list. It
 * was written inline in `App.tsx`, where nothing outside the shell could read it, so any other
 * reader would have had to keep a second copy, which is the defect B3 forbids.
 */
export const APPLICATION_DIALOGS: readonly RegisteredDialog[] = [
  ABOUT_DIALOG,
  COMPONENTS_DIALOG,
  AI_SETUP_DIALOG,
  DONATE_DIALOG,
  RATE_US_DIALOG,
  SECURITY_UPDATE_DIALOG,
  CLOUD_DIALOG,
  CLOUD_OUTCOME_DIALOG,
  CLOUD_VIEW_ONLY_DIALOG,
  OUT_OF_MEMORY_DIALOG,
  KEYBOARD_SHORTCUTS_DIALOG,
  HELP_DIALOG,
  WORD_COUNT_DIALOG,
  OCR_DIALOG,
  TRANSLATE_PAGE_DIALOG,
  OCR_OUTCOME_DIALOG,
  ENHANCE_OUTCOME_DIALOG,
  SCAN_OUTCOME_DIALOG,
  STRAIGHTEN_OUTCOME_DIALOG,
  SAVE_PROBLEM_DIALOG,
  CLOSE_UNSAVED_DIALOG,
  WORDS_NOT_WRITTEN_DIALOG,
  COMMAND_PROBLEM_DIALOG,
  HISTORY_TRIMMED_DIALOG,
  PERMISSION_PASSWORD_REPLACED_DIALOG,
  COMPONENT_CANNOT_START_DIALOG,
  DELETE_PAGES_DIALOG,
  DELETE_FIELDS_DIALOG,
  STAMP_DIALOG,
  SIGNATURE_BREAK_DIALOG,
  SIGN_AGAIN_DIALOG,
  OCR_AGAIN_DIALOG,
  SIGNED_EDIT_DIALOG,
  APPEND_REFUSED_DIALOG,
  CERTIFIED_EDIT_DIALOG,
  SAVE_TOO_DEEP_DIALOG,
  PENDING_REDACTIONS_DIALOG,
  KEPT_BACKUPS_DIALOG,
  HELD_COPIES_DIALOG,
  DOCUMENT_PASSWORD_DIALOG,
  PROTECT_DOCUMENT_DIALOG,
  APPLY_REDACTIONS_DIALOG,
  REDACT_MATCHES_DIALOG,
  SANITIZE_DOCUMENT_DIALOG,
  DOCUMENT_PROPERTIES_DIALOG,
  SIGN_DOCUMENT_DIALOG,
  SIGNATURE_DIALOG,
  SIGNATURE_PROBLEM_DIALOG,
  SIGN_PROBLEM_DIALOG,
  SIGNATURES_DIALOG,
  DOCUSIGN_SEND_DIALOG,
  DOCUSIGN_NOTICE_DIALOG,
  CROP_PAGES_DIALOG,
  WATERMARK_PAGES_DIALOG,
  PAGE_BACKGROUND_DIALOG,
  HEADER_FOOTER_DIALOG,
  BATES_NUMBER_DIALOG,
  FORM_SCRIPTS_NOTICE_DIALOG,
  PAGE_MARKS_NOTICE_DIALOG,
  PAGE_TRANSITION_DIALOG,
  RESIZE_PAGES_DIALOG,
  FLAT_FIELDS_DIALOG,
  FLATTEN_FORM_DIALOG,
  RESET_FORM_DIALOG,
  FOLLOW_LINK_DIALOG,
  SUBMIT_FORM_DIALOG,
  OPEN_BUTTON_FILE_DIALOG,
  IMPORT_FORM_DATA_PROBLEM_DIALOG,
  IMPORT_ANNOTATIONS_PROBLEM_DIALOG,
  IMPORT_ANNOTATIONS_RESULT_DIALOG,
  INSERT_IMAGE_PROBLEM_DIALOG,
  MARKDOWN_IMPORT_PROBLEM_DIALOG,
  WORKBOOK_INCOMPLETE_DIALOG,
  BOXED_CHARACTERS_DIALOG,
  PAGES_LEFT_DIALOG,
  UNSEALED_COPIES_DIALOG,
  OPEN_FROM_URL_DIALOG,
  URL_OPEN_PROBLEM_DIALOG,
  OPEN_PROBLEM_DIALOG,
  READ_ONLY_FILE_DIALOG,
  CAMERA_CAPTURE_DIALOG,
  GENERATE_TOC_DIALOG,
  MERGE_DOCUMENT_DIALOG,
  INSERT_FROM_PDF_DIALOG,
  INSERT_MARKDOWN_DIALOG,
  NEW_FROM_TEXT_DIALOG,
  INSERT_BLANK_PAGE_DIALOG,
  INSERT_IMAGES_DIALOG,
  CONVERT_SCAN_DIALOG,
  RESTORE_VERSION_DIALOG,
  REPLACE_PAGE_DIALOG,
  IMPORT_PAGE_AS_LAYER_DIALOG,
  REIMPORT_EXTERNAL_EDIT_DIALOG,
  EXTERNAL_EDIT_PROBLEM_DIALOG,
  EXTRACT_PAGES_DIALOG,
  FIELD_COPY_DIALOG,
  IMPORT_FORM_DATA_RESULT_DIALOG,
  IMPORT_SETTINGS_RESULT_DIALOG,
  IMPORT_SKIPPED_DIALOG,
  TAB_ORDER_DIALOG,
  SPLIT_DOCUMENT_DIALOG,
  EXPORT_PAGE_IMAGES_DIALOG,
  EXPORT_WORD_DIALOG,
  EXPORT_POWERPOINT_DIALOG,
  POWERPOINT_OUTCOME_DIALOG,
  EXPORT_TEXT_DIALOG,
  EXPORT_LAYOUT_TEXT_DIALOG,
  EXPORT_EXCEL_DIALOG,
  SERVICE_REFUSED_DIALOG,
  PRINT_DIALOG,
  PDFA_LEVEL_DIALOG,
  PDFA_REMOVALS_DIALOG,
  TEXT_TO_CURVES_DIALOG,
  CURVES_RESULT_DIALOG,
  OPTIMIZE_DIALOG,
  PAGE_BARCODES_DIALOG,
  REGION_READ_DIALOG,
  PLACE_BARCODE_DIALOG,
  DUPLICATE_PAGES_DIALOG,
  SETTINGS_PROBLEM_DIALOG,
  SETTINGS_DIALOG,
];
