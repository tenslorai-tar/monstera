import {
  AI_PROVIDER_KEY_SETTING_IDS,
  pageMarkKindSchema,
  type AnnotationRect,
  type AnnotationStamp,
  ANTHROPIC_KEY_SETTING_ID,
  AZURE_KEY_SETTING_ID,
  annotationFontOf,
  CHAT_HISTORY_SETTING_ID,
  type ContractClient,
  DOCUMENT_CLOSED_HERE,
  DOCUSIGN_INTEGRATION_KEY_SETTING_ID,
  type SecretSettingId,
  type CommandOfKind,
  type ButtonStep,
  pageSetOf,
  type FormFieldHandle,
  type FormFieldKind,
  type FormFieldProperties,
  type FormFieldRead,
  MAX_READ_FIELDS,
  type MeasureScale,
  type DispatchableCommand,
  type UpdateStatus,
  type WindowEditAction,
  type CloudProviderId,
  pagesOfSet,
  walkKeptBy,
} from '@monstera/contract';
import type { DocId, DocVersion, FileHandle, MessageKey } from '@monstera/shared';
import { useLingui } from '@lingui/react';
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from 'react';

import {
  applyDocumentCommand,
  sameWalk,
  askToDeletePages,
  imagePagesFor,
  placeImage,
  signDocument,
  type SignedEditing,
  snapshotRegion,
  findCommand,
  movePageCommand,
  showPanelCommand,
  showSearchPanel,
  fitCommand,
  deletePageCommand,
  cropPagesCommand,
  protectDocumentCommand,
  applyRedactionMarkCommand,
  applyRedactionsCommand,
  redactMatchesCommand,
  sanitizeDocumentCommand,
  documentPropertiesCommand,
  signDocumentCommand,
  signaturesCommand,
  docusignRetrieveCommand,
  docusignSendCommand,
  watermarkPagesCommand,
  headerFooterCommand,
  batesNumberCommand,
  editPageMarksCommand,
  removePageMarksCommand,
  saveCopyCommand,
  exportFormDataFdfCommand,
  exportFormDataJsonCommand,
  exportFormDataXfdfCommand,
  importFormDataFdfCommand,
  importFormDataJsonCommand,
  importFormDataXfdfCommand,
  detectFlatFieldsCommand,
  tabOrderCommand,
  flattenForm,
  flattenFormCommand,
  resetFormCommand,
  EDIT_TEXT_TOOL_ID,
  EDIT_TEXT_ADD_TOOL_ID,
  addTextCommand,
  commitBlocks,
  commitPageInsert,
  commitTextBlock,
  isEditTextTool,
  readBlockFaces,
  editTextCommand,
  handToolCommand,
  HAND_TOOL_ID,
  selectTextCommand,
  reportProblem,
  readPageContentBoxes,
  pageTransitionCommand,
  pageBackgroundCommand,
  resizePagesCommand,
  generateTocCommand,
  extractPagesCommand,
  insertFromPdfCommand,
  mergeDocumentCommand,
  replacePageCommand,
  importPageAsLayerCommand,
  splitDocumentCommand,
  exportPageImagesCommand,
  exportLayoutTextCommand,
  exportExcelCommand,
  printCommand,
  emailCommand,
  exportPdfaCommand,
  convertTextToCurvesCommand,
  optimizeCommand,
  exportPowerPointCommand,
  exportTextCommand,
  exportWordCommand,
  deletePagesCommand,
  duplicatePageCommand,
  findDuplicatePagesCommand,
  insertBlankPageCommand,
  rotatePageCommand,
  closeTabCommand,
  closeOthersCommand,
  openSideBySideCommand,
  saveAttended,
  saveCommand,
  saveDocument,
  undoCommand,
  redoCommand,
  zoomCommand,
  actualSizeCommand,
  showDocumentPanel,
  type PagePlanning,
} from './commands/documentCommands.js';
import { inWriteOrder } from './commands/orderedClient.js';
import { textFormatCommands } from './commands/textFormatCommands.js';
import { answerLeavingWith, editorHoldsWords, editorIsOpen, leaveOpenEditor, onEditorChange } from './editorKit/openEditor.js';
import { proceeds, settlePendingRedactions } from './commands/pendingRedactions.js';
import type { PendingRedactionOccasion } from './dialogs/pendingRedactions.js';
import { confirmCopied, confirmDone } from './commands/confirmWritten.js';
import { editCommands } from './commands/editCommands.js';
import { exitCommand, startScreenCommand } from './commands/windowCommands.js';
import { checkForUpdatesCommand } from './commands/checkForUpdates.js';
import { createTypingFocus, type TypingFocus } from './typingFocus.js';
import { MenuBar } from './surfaces/MenuBar.js';
import { redactionMarkAt } from './annotations/markPressed.js';
import { usePageAnnotations } from './usePageAnnotations.js';
import { annotationReadsFor } from './annotationReads.js';
import { DEFAULT_ZOOM, startingZoomMode, stepZoom, type ZoomDirection, type ZoomMode } from './zoom.js';
import {
  autoscrollCommand,
  commandPaletteCommand,
  pageLayoutCommands,
  toggleDarkPageCommand,
  toggleFieldHighlightCommand,
  toggleGridCommand,
  toggleLoupeCommand,
  toggleSplitViewCommand,
  toggleRulersCommand,
} from './commands/viewCommands.js';
import {
  layoutModeCommands,
  resetFloatBarCommand,
  showPropertiesCommand,
  themeCommands,
  toggleContextPanelCommand,
  togglePanelCommand,
  toggleQuickToolbarCommand,
} from './commands/chromeCommands.js';
import { paneCommands } from './commands/paneCommands.js';
import {
  CONTEXT_PANEL_TAB_SETTING,
  DOCUMENT_PANEL_OPEN_SETTING,
  DOCUMENT_PANEL_SETTING,
  LAYOUT_MODE_SETTING,
  RIBBON_SECTION_SETTING,
} from './settings/layout.js';
import type { AskAssistant, AssistantRequest } from './assistantRequest.js';
import {
  assistantSelectionCommands,
  draftReplyCommand,
  summariseCommentsCommand,
  openAssistantCommand,
} from './commands/assistantCommands.js';
import { CommandPalette } from './CommandPalette.js';
import { goToCommand, historyCommand, pageMoveCommand } from './commands/navigationCommands.js';
import { syncConversation } from './chatHistorySync.js';
import { type DocumentStore, DocumentStores } from './documentStores.js';
import { afterNextPaint, sendHeld } from './heldLooks.js';
import { type MarkLook, pictureLook } from './markLook.js';
import { Thumbnails } from './Thumbnails.js';
import { StatusBar } from './surfaces/StatusBar.js';
import { LinksPanel } from './LinksPanel.js';
import type { FollowedLink } from './LinkLayer.js';
import { followLink } from './commands/followLink.js';
import { DestinationsPanel } from './DestinationsPanel.js';
import { LayersPanel } from './LayersPanel.js';
import { AnnotationsPanel } from './AnnotationsPanel.js';
import { FormsPanel } from './FormsPanel.js';
import { ErrorBoundary } from './ErrorBoundary.js';
import { FindBar } from './FindBar.js';
import { readerOf } from './readerOf.js';
import type { SearchHighlight } from './searchHighlight.js';
import { type RunningTask, trackerOver } from './runningTask.js';
import { offerSecurityNotice } from './updateStatus.js';
import { type BusyNote, busyOver } from './busyNote.js';
import { keepStartScroll, shouldAskRelease, takeStartScroll } from './idleRelease.js';
import { inFlightNow } from './inFlight.js';
import { layerArrival } from './layerArrival.js';
import { toPark } from './layerParking.js';
import { checkSpellingCommand } from './commands/checkSpelling.js';
import { recognisePagesForExport } from './commands/recognisePages.js';
import {
  enhanceScansCommand,
  exportSearchableCommand,
  straightenScansCommand,
  availableScanReaders,
  readScannedPages,
  recogniseBeforeExport,
  recogniseTextCommand,
} from './commands/recogniseText.js';
import { featureShortcutCommands } from './commands/featureShortcuts.js';
import {
  type OpenProblemReport,
  openDocument,
  openDocumentCommand,
  openDroppedFiles,
  openRecentDocument,
  settleButtonFileOpen,
  openWaitingDocuments,
  restoreLastSession,
} from './commands/openDocument.js';
import type { SourceOpen } from './commands/sourceDocuments.js';
import { clearRecentCommand } from './commands/recentCommands.js';
import { revealLogCommand } from './commands/revealLog.js';
import { donateCommand } from './commands/donate.js';
import { rateUsCommand } from './commands/rateUs.js';
import { updateAvailableCommand } from './commands/updateAvailable.js';
import { showAboutCommand } from './commands/showAbout.js';
import { showComponentsCommand } from './commands/showComponents.js';
import { showSettingsCommand } from './commands/showSettings.js';
import { showWordCountCommand } from './commands/showWordCount.js';
import { inspectPageStructureCommand } from './commands/inspectPageStructure.js';
import { accessibilityCheckCommand } from './commands/accessibilityCheck.js';
import { placeBarcode, readBarcodesCommand } from './commands/barcodes.js';
import { cloudStorageCommand, saveBackCommand } from './commands/cloudStorage.js';
import { aiSetupCommand } from './commands/aiSetup.js';
import { AI_MODELS_SETTING, AI_SETUP_AT_START_SETTING } from './settings/ai.js';
import { compareDocumentsCommand } from './commands/compareDocuments.js';
import { translatePageCommand } from './commands/translatePage.js';
import { COMMAND_PROBLEM_DIALOG_ID } from './dialogs/commandProblem.js';
import { OUT_OF_MEMORY_DIALOG_ID } from './dialogs/outOfMemory.js';
import { OPEN_PROBLEM_DIALOG_ID } from './dialogs/openProblem.js';
import { COMPONENT_CANNOT_START_DIALOG_ID } from './dialogs/componentCannotStart.js';
import { PERMISSION_PASSWORD_REPLACED_DIALOG_ID } from './dialogs/permissionPasswordReplaced.js';
import { sayWhenUnwritable } from './commands/readOnlyFile.js';
import { readCertificationLine } from './commands/certificationLine.js';
import { convertScanCommand } from './commands/convertScan.js';
import { adoptOldBackups, restoreVersionCommand } from './commands/restoreVersion.js';
import {
  exportAnnotationsFdfCommand,
  exportAnnotationsJsonCommand,
  exportAnnotationsXfdfCommand,
  importAnnotationsFdfCommand,
  importAnnotationsJsonCommand,
  importAnnotationsXfdfCommand,
  pasteAnnotationsCommand,
} from './commands/annotationData.js';
import { openFromUrlCommand } from './commands/openFromUrl.js';
import { editPageExternallyCommand } from './commands/editPageExternally.js';
import {
  type OpenedDocument,
  appendMarkdownCommand,
  insertImageCommand,
  newFromCaptureCommand,
  newFromCsvCommand,
  newFromImagesCommand,
  newFromOfficeCommand,
  newFromMarkdownCommand,
} from './commands/importMarkdown.js';
import {
  DOCUMENT_PASSWORD_DIALOG_ID,
  DOCUMENT_PASSWORD_RESULT,
} from './dialogs/documentPassword.js';
import { BLOB_URLS, stampLibrary } from './commands/stampLibrary.js';
import { persistSettings } from './settingsSync.js';
import {
  CLOSE_UNSAVED_DIALOG_ID,
  CLOSE_UNSAVED_RESULT,
} from './dialogs/closeUnsaved.js';
import { type DocumentKeys, viewKeysOf } from './documentKeys.js';
import { useDocumentView } from './useDocumentView.js';
import { useLongHidden } from './useLongHidden.js';
import {
  CLOSE_LABEL,
  HINT_EDIT_FIELDS,
  HINT_ADD_TEXT,
  HINT_EDIT_TEXT,
  HINT_EDIT_OBJECTS,
  HINT_HAND,
  FORM_FIELD_REQUIRED_EMPTY,
  FORM_FIELD_REQUIRED_LEFT,
  LINK_ADDED,
  OBJECT_EDIT_READ_FAILED,
  TEXT_JOIN_FAMILY_KEPT,
  SPLIT_SECOND_LABEL,
  TOAST_DISMISS,
  TOAST_EARLIER_LAYER,
  TOAST_EARLIER_LAYER_READ,
  TOAST_TAB_ORDER_GIVEN,
} from './messages/en.js';
import type { OverlayPage } from './annotations/annotationSpace.js';
import { annotationTools } from './annotations/annotationTools.js';
import type { KnownField } from './annotations/fieldNameCheck.js';
import { isFormFieldTool } from './annotations/formFieldTools.js';
import {
  type FieldKey,
  type FieldSelection,
  type SelectMode,
  fieldKey,
  carry as carryFieldSelection,
  liveKeys,
  select as chooseField,
} from './forms/fieldSelection.js';
import { nextFillable } from './forms/fieldOrder.js';
import { type FieldProblem, emptyRequired } from './forms/fieldCheck.js';
import { FieldPropertiesPanel } from './forms/FieldPropertiesPanel.js';
import { FormSettingsPanel } from './forms/FormSettingsPanel.js';
import type { PageFill } from './forms/FormLayer.js';
import { type ButtonCommandId, type ButtonStepCommand, pressButton } from './forms/buttonPress.js';
import { TabOrderBar } from './forms/TabOrderLayer.js';
import type { PlacedField } from './forms/arrange.js';
import { EDIT_OBJECTS_TOOL_ID, editObjectsCommands, objectArrangeCommands } from './commands/objectCommands.js';
import {
  type ObjectColour,
  type ObjectFilter,
  type ObjectPick,
  type PageObjects,
  carryPick,
  createReadQueue,
  recolourCommand,
  refreshPick,
  removeCommand,
  settled,
  shownBy,
  showsText,
} from './objectEditing.js';
import { readPageObjects } from './objectRead.js';
import type { HeldEdit } from './ObjectEditLayer.js';
import { besideRect } from './forms/fieldDesign.js';
import { DELETE_FIELDS_DIALOG_ID, DELETE_FIELDS_RESULT } from './dialogs/deleteFields.js';
import { type FieldToCopy, copyFieldToPagesCommand, fieldArrangeCommands } from './commands/fieldArrangeCommands.js';
import { EDIT_FIELDS_TOOL_ID, editFieldsCommand, fieldDesignCommands } from './commands/fieldDesignCommands.js';
import { type HeldFields, useFormFieldList } from './forms/useFormFieldList.js';
import { useFormScriptsNotice } from './forms/useFormScriptsNotice.js';
import type { AnnotationStyle } from './annotations/annotationStyle.js';
import { styleFrom } from './annotations/annotationStyle.js';
import { isRegionRead, readRegionInPanel } from './commands/readRegion.js';
import { LINK_ADDRESS_TOOL_ID, LINK_PAGE_TOOL_ID } from './annotations/linkTools.js';
import { MEASURE_TOOL_IDS } from './annotations/measureTools.js';
import { stickyNoteCommand } from './annotations/pointTools.js';
import { type WordsMark, type WordsToEdit, wordsToEdit } from './annotations/markWords.js';
import type { AnnotationSelection, LinkSelection } from './annotations/selectTool.js';
import { SELECT_TOOL_ID, selectionOfNewest, selectionOfPage } from './annotations/selectTool.js';
import { SIGNATURE_TOOL_ID } from './annotations/signatureTool.js';
import {
  type ChosenSignature,
  type PreparingSignature,
  chooseSignature,
  letGoOfChosen,
  placePlainSignature,
  signatureCommand,
} from './commands/signatureCommands.js';
import { type PageWritings, usePageWriting, useWritingOn } from './usePageWriting.js';
import { applyCarrying } from './commands/applyCarrying.js';
import {
  deleteSelectionCommand,
  editSelectionCommand,
  replySelectionCommand,
  copyAnnotationsCommand,
  copySelectedAnnotations,
  selectAllMarksCommand,
  nudgeSelectionCommands,
  selectionPropertiesCommand,
  shapeToolCommands,
} from './commands/annotationCommands.js';
import { CommandRegistry, type CommandContext, type UiCommand } from './registries/commands.js';
import { useOnScreen } from './registries/useRunCommand.js';
import { SHORTCUTS_SETTING } from './settings/keyboard.js';
import { type LiveReading, ToolRegistry, readingAfter } from './registries/tools.js';
import { APPLICATION_DIALOGS } from './registries/applicationDialogs.js';
import { DialogRegistry } from './registries/dialogs.js';
import { PageSourcesContext, type PageSources } from './dialogs/pageSources.js';
import type { ScanReader } from './dialogs/scanReader.js';
import { DialogHost, useDialogHost } from './surfaces/DialogHost.js';
import {
  HIGH_CONTRAST_QUERIES,
  REDUCED_MOTION_QUERY,
  REDUCE_MOTION_SETTING,
  THEME_SETTING,
  THUMBNAIL_SIZE_SETTING,
  type Theme,
  applyAppearance,
  applyMotion,
  highContrastWanted,
} from './settings/appearance.js';
import { ACCENT_SETTING, applyAccent } from './settings/accent.js';
import {
  PAGE_MEMORY_SETTING,
  RENDER_QUALITY_FACTOR,
  RENDER_QUALITY_SETTING,
  TILE_THRESHOLD_SETTING,
  TILE_THRESHOLD_ZOOM,
  pageMemoryLimit,
} from './settings/rendering.js';
import { setPixelLimit } from './pixelLedger.js';
import { placesAhead } from './placesAhead.js';
import {
  DARK_PAGE_SETTING,
  FIELD_HIGHLIGHT_SETTING,
  GRID_DIVISIONS_SETTING,
  GRID_SETTING,
  GRID_SIZE_SETTING,
  LOUPE_SETTING,
  PAGE_BADGES_SETTING,
  PAGE_LAYOUT_SETTING,
  COVER_PAGE_SETTING,
  type PageLayout,
  AUTOSCROLL_PIXELS_PER_SECOND,
  AUTOSCROLL_SPEED_SETTING,
  RESTORE_SESSION_SETTING,
  RULERS_SETTING,
  SMOOTH_SCROLL_SETTING,
  RULER_UNIT_SETTING,
  SECOND_RENDERER_SETTING,
  SPLIT_VIEW_SETTING,
  STARTING_ZOOM_SETTING,
  ZOOM_STEP_SETTING,
  applyDarkPage,
} from './settings/viewing.js';
import {
  ANNOTATION_COLOUR_SETTING,
  ANNOTATION_FONT_SIZE_SETTING,
  ANNOTATION_FONT_SETTING,
  ANNOTATION_LINE_WIDTH_SETTING,
  ANNOTATION_OPACITY_SETTING,
  TEXT_DIRECTION_SETTING,
  TEXT_BOX_LOOK_SETTING,
  CARET_SIZE_SETTING,
  IMAGE_PAGES_SETTING,
  FALLBACK_FACE_SETTING,
  MEASURE_RATIO_SETTING,
  MEASURE_UNIT_SETTING,
  measureScaleOf,
  AZURE_DI_ENDPOINT_SETTING,
  OCR_LANGUAGE_SETTING,
  RECOGNISE_ON_EXPORT_SETTING,
  AUTHOR_NAME_SETTING,
  authorFor,
} from './settings/editing.js';
import { AssistantPanel } from './AssistantPanel.js';
import type { DropOpener, EventSubscriber } from './bridge.js';
import { PropertiesPanel, type StyleChange, caretRectAt } from './PropertiesPanel.js';
import { TextFormatPanel } from './TextFormatPanel.js';
import { useEditingEnginesStarted } from './editingEngines.js';
import { fontListOf, readFontListWhenIdle, useDocumentFonts, useFontList } from './fontList.js';
import { listedFamiliesFor } from './familyFaces.js';
import { readOnePageLinks } from './usePageLinks.js';
import { LinkProperties } from './LinkProperties.js';
import { GRID_DIVISION_COUNTS, type GridLook, type RulerUnit } from './rulerGeometry.js';
import { CommandAnswers, CommandAnswersProvider } from './commandAnswers.js';
import { useSetting } from './useSetting.js';
import type { SettingsStore } from './settingsStore.js';
import { type ShowToast, TOAST_LIFETIME, createToastStore } from './toasts.js';
import { useUnhandledRejectionReport } from './unhandledRejections.js';
import { ToastStrip } from './primitives/Toast.js';
import { TaskNotice } from './surfaces/TaskNotice.js';
import { ReviewPrompt } from './surfaces/ReviewPrompt.js';
import { PageGrid } from './surfaces/PageGrid.js';
import { FocusHint } from './surfaces/FocusHint.js';
import { isDirty, savedState, savedTick, windowTitle } from './savedState.js';
import { autosaveEvery, createAutosave } from './autosave.js';
import { AUTOSAVE_SETTING, CONFIRM_REDACTION_SETTING, WARN_SIGNATURE_BREAK_SETTING } from './settings/saving.js';
import { FIRST_PAGE, kernelPageOf } from './pageNumbering.js';
import { OpeningState, PageList, type PageListProps, type ViewDrawn } from './PageList.js';
import type { TextEditing } from './editText/editing.js';
import { keepWord, lookUp } from './spelling/personalWords.js';
import { type Side, SideBySide, type SidePreferences, drawForComparison } from './SideBySide.js';
import { SplitView } from './SplitView.js';
import { SpellingPanel, useSpellingReview } from './SpellingPanel.js';
import { AccessibilityPanel, useAccessibilityView } from './AccessibilityPanel.js';
import { openTool as openAccessibilityTool, runCheck as runAccessibilityCheck } from './accessibility/run.js';
import type { Spot } from './accessibility/view.js';
import { type SpellingDeps, startReview } from './spelling/reviewRun.js';
import { QuickToolbar } from './surfaces/QuickToolbar.js';
import { ContextMenuArea, type MenuAt, NO_MENU, menuGroups } from './surfaces/ContextMenu.js';
import type { MenuContext } from './registries/placement.js';
import { TextSelectionStore } from './textSelectionStore.js';
import {
  type TextSelectionDeps,
  copySelectionCommand,
  markupSelectionCommands,
  commentSelectionCommand,
  redactSelectionCommand,
  searchSelectionCommand,
} from './commands/textSelectionCommands.js';
import { Ribbon } from './surfaces/Ribbon.js';
import { ContextPanel } from './surfaces/ContextPanel.js';
import { DocumentBody } from './surfaces/DocumentBody.js';
import { PanelPresence } from './panelPresence.js';
import { DocumentPanel, type DocumentPanelProps } from './surfaces/DocumentPanel.js';
import { CertificationLine, type LineCommands } from './surfaces/CertificationLine.js';
import { composing, controlOwnsChord, dispatchChord, fieldOwnsChord, shortcutsFor } from './surfaces/shortcuts.js';
import { RecentFiles } from './RecentFiles.js';
import { CrashReportOffer } from './CrashReportOffer.js';
import { AiSetupOffer } from './AiSetupOffer.js';
import { DocumentTabs } from './surfaces/DocumentTabs.js';
import { keyboardShortcutsCommand } from './commands/keyboardShortcuts.js';
import { helpCommand } from './commands/help.js';
import { deskewPagesCommand } from './commands/pageAdjustments.js';
import { showMeModel } from './surfaces/projections.js';
import { shortcutRows, withChosenShortcuts } from './surfaces/shortcutChoice.js';
import { StartFooter } from './surfaces/StartFooter.js';
import { TitleBar } from './surfaces/TitleBar.js';
import { useWindowControlsOverlay } from './windowControlsOverlay.js';
import { readWholeList } from './readWholeList.js';
import { DropTarget } from './surfaces/DropTarget.js';
import { StartScreen } from './surfaces/StartScreen.js';
import { LockedDocument } from './surfaces/LockedDocument.js';
import { ViewProblem } from './surfaces/ViewProblem.js';

/**
 * The renderer's root component.
 *
 * ## What it is, and what it deliberately is not
 *
 * A start screen that is a **projection of the command registry**, and a canvas
 * that shows page 1 of whatever is open. No ribbon, no toolbar, no palette:
 * those are projections too, and each lands with the commands that populate it
 * rather than as an empty container that looks like a surface under
 * construction (§10.4's wired-tools rule).
 *
 * ## The client is a prop
 *
 * It is built from the preload bridge in `main.tsx` and handed in, so this
 * component is renderable against a client built from the contract in a test.
 * A component that reached for the bridge itself would be untestable and would
 * make the bridge's absence a render-time crash rather than a composition
 * decision.
 */

/** What the renderer knows about one open document. */
interface OpenDocument {
  readonly docId: DocId;
  readonly version: DocVersion;
  /**
   * The newest version watched to reach the FILE, and when.
   *
   * ## Beside `version` and NOT in the document store, which was the first attempt
   *
   * `documentStores.ts` also holds a `version`, and it looked like the place for this. It is
   * not: `observed` has no production caller, so that number never leaves the version the
   * document opened at. A `savedVersion` compared against it would read CLEAN for ever — the
   * dot would vanish on the first save and never come back, which is the display-only sin in
   * the direction that costs a person work. The number that actually moves is this one, which
   * `applied` advances on every command, so both halves of the comparison live here.
   *
   * ## Two numbers MAIN minted, compared here — not a second opinion about dirtiness
   *
   * `document.unsaved` is main's own answer and stays the authority `requestClose` asks (B3a).
   * This is the pair the coordinate-systems remedy asks for: `document.open` states the version
   * the file holds, `document.save` states the version it wrote, both from main, and the
   * renderer compares them and invents neither.
   *
   * It agrees with `isDirty`'s conservatism for free: an undo mints a NEW version, so undoing
   * back to the saved content still reads dirty — the same trade `document.unsaved` records. It
   * fails towards a dot nobody needed, never towards a silent loss.
   *
   * Seeded with the opening version, because a document arrives from a file and so opens clean.
   */
  readonly savedVersion: DocVersion;
  /**
   * The version it opened at, kept: a layer behind parks only while its document is still at it, since a moved version
   * means a command applied and so an undo history and perhaps an unsaved change (ADR-0129, `layerParking.ts`).
   */
  readonly openedVersion: DocVersion | undefined;
  /**
   * When a save last landed IN THIS WINDOW, or `undefined` before the first.
   *
   * **A renderer fact, not a document one.** It is not *when the file was written* — the file
   * may be far older than this window — it is when this person watched their save complete,
   * which is the only thing "Saved 2 min ago" can honestly mean here. A modification time read
   * off the filesystem would be a different claim wearing the same words, and would need a path.
   */
  readonly savedAt: number | undefined;
  readonly byteLength: number;
  /**
   * What to call it on screen — the file's name, stated by main.
   *
   * The renderer holds no path (invariant L2), so this is not something it
   * could derive; a renderer that could produce a name would be a renderer
   * holding the thing L2 keeps out.
   */
  readonly name: string;
}

export interface AppProps {
  readonly client: ContractClient;
  /**
   * The live settings values.
   *
   * A prop for the same reason the client is: composition builds it, so a test
   * can hand one with a different value and watch the application follow.
   */
  readonly settings: SettingsStore;
  /**
   * Listens for `main`'s pushed events
   * ([ADR-0082](../../../docs/DECISIONS/0082-main-may-push-on-declared-event-channels.md)).
   *
   * A prop for the client's reason: composition builds the real one over the bridge, and a
   * case hands one it drives itself. **Defaulted to a subscriber that receives nothing**,
   * so every existing case — and the browser shim, where `main` pushes nothing — keeps
   * working without knowing this exists.
   */
  readonly subscribe?: EventSubscriber;
  /**
   * Opens a dropped file through the preload
   * ([ADR-0099](../../../docs/DECISIONS/0099-a-dropped-file-is-opened-by-the-preload-and-its-path-never-reaches-the-page.md)).
   *
   * A prop for the client's reason. **Absent, the window is not a drop target at all** — a surface with no
   * preload behind it has nothing to resolve a dropped file's path, and a drop that did nothing would be a
   * control that renders and does nothing.
   */
  readonly dropOpener?: DropOpener;
  /**
   * Told the registries each time they are built. **Composition passes nothing**; a case passes a function, so the
   * Help centre's articles can be held to the commands and dialogs the application actually registers (ADR-0112
   * Decision 2) — a list assembled in the test would be a second copy of the registration, which is B3's defect.
   */
  readonly onRegistries?: (registries: { readonly commands: CommandRegistry; readonly dialogs: DialogRegistry }) => void;
}

/** A subscriber that never delivers: the state a surface with no `main` behind it is in. */
const NO_EVENTS: EventSubscriber = () => () => undefined;

/**
 * The subscription for *no document is open*.
 *
 * Module-level so its identity is stable: `useSyncExternalStore` re-subscribes
 * whenever this changes, and a fresh arrow per render would tear down and
 * rebuild the subscription on every one.
 */
const NO_DOCUMENT_SUBSCRIBE = (): (() => void) => (): void => undefined;

/** No layer parked: the starting set, one instance so an unchanged set is not a new state. */
const NONE_PARKED: ReadonlySet<DocId> = new Set();

/**
 * How often the layers behind are checked against `layerParking.ts`' minute. A check, not the minute: a layer parks
 * between 60 and 65 s behind, and nothing about parking needs it sooner.
 */
const PARKING_CHECK_MS = 5_000;

/** How often an idle window with no document checks `idleRelease.ts`' minute (ADR-0252): a check, not the minute. */
const RELEASE_CHECK_MS = 5_000;

/** How long the start area waits for its content to hold the offset a release kept, before it stops trying. */
const START_SCROLL_WAIT_MS = 5_000;

/**
 * The window's `sessionStorage`, or `undefined` where reaching it throws (a private window, blocked site data): the kept
 * offset is a convenience, and a start screen without it opens at its top, as on any other start.
 */
function sessionStorageOrNone(): Storage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

/** No pages ticked — one stable empty list, so a context memo does not rebuild for a new `[]` each render. */
const NO_PAGES: readonly number[] = [];

/** The Fields list's right-click menu: the field commands' own context. */
const FIELD_MENU: readonly MenuContext[] = ['field'];

/** No field selected for the field commands, one identity so a memo over it does not rebuild. */
const NO_PLACED: readonly (PlacedField & { readonly kind: FormFieldKind })[] = [];
/** No field list read yet for the document on show: the selection joins to nothing. */
const NO_SELECTION_LIST: HeldFields['fields'] = [];

/**
 * How far in from the page's top-right corner an answer's note is placed, in PDF points: half an
 * inch, which clears a note icon of either anchoring — its corner or its centre — inside the page.
 */
const NOTE_MARGIN = 36;

/** A count that work ending later reads, and nothing draws from: a change to it renders nothing. */
function choiceCounter(): { readonly chosen: () => void; readonly count: () => number } {
  let count = 0;
  return {
    chosen: () => {
      count += 1;
    },
    count: () => count,
  };
}

/** What the modes that share the tool slot wait for, the drawing tools' `hint` for the status line. */
const MODE_HINTS: ReadonlyMap<string, MessageKey> = new Map([
  [HAND_TOOL_ID, HINT_HAND],
  [EDIT_TEXT_TOOL_ID, HINT_EDIT_TEXT],
  [EDIT_TEXT_ADD_TOOL_ID, HINT_ADD_TEXT],
  [EDIT_OBJECTS_TOOL_ID, HINT_EDIT_OBJECTS],
  [EDIT_FIELDS_TOOL_ID, HINT_EDIT_FIELDS],
]);

export function App({ client: given, settings, subscribe = NO_EVENTS, dropOpener, onRegistries }: AppProps): ReactElement {
  // THE WINDOW'S ONE CLIENT, through which every command and every read that writes a document out is sent, so a save
  // follows the commands already sent for its document (`orderedClient.ts`). Never `given` past this line.
  const client = useMemo(() => inWriteOrder(given), [given]);
  // THE ONE READER OF A DOCUMENT'S ANNOTATION WALK, per version, for the page layers and every tool's press alike.
  const annotationReads = useMemo(() => annotationReadsFor(client), [client]);
  /**
   * Every open document, in the order they were opened.
   *
   * ## A LIST AND A SEPARATE ACTIVE ID, not a list with a flag on one entry
   *
   * *Two documents both marked active* and *none marked* are both
   * representable in a list of flagged entries, and every reader would have to
   * rule them out. One id beside the list makes the first unrepresentable; the
   * second is a real state — no documents open — and `undefined` says it (B5).
   *
   * ## An id and not an index
   *
   * Closing a tab renumbers every index after it. An id that no longer names a
   * tab is a state something has to notice; an index that quietly means a
   * *different* document is not.
   */
  const [tabs, setTabs] = useState<readonly OpenDocument[]>([]);
  const [activeId, setActiveId] = useState<DocId | undefined>(undefined);
  /** The document asked for and not yet on show, whose layer is drawing behind the one that is (`arrived`). */
  const [arriving, setArriving] = useState<DocId | undefined>(undefined);
  /** The layers behind that mount nothing (ADR-0129's correction of 2026-10-17); see the parking effects below. */
  const [parked, setParked] = useState<ReadonlySet<DocId>>(NONE_PARKED);
  /** A layer on show is not parked: taken out by the two events that put a layer on show, `activate` and `arrived`. */
  const unpark = useCallback((docId: DocId): void => {
    setParked((current) => (current.has(docId) ? new Set([...current].filter((each) => each !== docId)) : current));
  }, []);
  /**
   * Side by Side's two documents, or `undefined` while it is closed (ADR-0131).
   *
   * App-shell state and not a setting: which two documents a reader is comparing is about this
   * moment, and a comparison that survived a restart would name documents that are not open. Split
   * view IS a setting — that one is *how I like to read* — and the two live in different places for
   * that reason rather than by oversight. Held by `DocId`, and resolved against the open tabs at
   * each render, so a half whose document was closed shows another rather than a closed one.
   */
  const [sideBySide, setSideBySide] = useState<{ readonly left: DocId; readonly right: DocId } | undefined>(undefined);
  /** Opens Side by Side on two documents — Review › Compare's and the tab menu's one route in. */
  const showSideBySide = useCallback((left: DocId, right: DocId): void => {
    setSideBySide({ left, right });
  }, []);
  /**
   * What the find bar last answered, for the text layers to paint.
   *
   * **Here rather than inside `FindBar`**, because the two components that need
   * it are siblings: the bar knows what was searched and the scroller owns the
   * pages. App-shell state for `sideBySide`'s reason — it is about this moment,
   * and a highlight that survived a restart would be painted for a search
   * nobody ran.
   *
   * Not per document: only the focused document's pages are mounted, and the
   * bar clears this when the document closes.
   */
  const [search, setSearch] = useState<SearchHighlight | null>(null);
  /**
   * What the find field is asked to search for by the selected-text menu's *Search* (§7) — a text
   * and a counter, so the same text asked twice searches twice.
   */
  const [findSeed, setFindSeed] = useState<{ readonly text: string; readonly nonce: number } | undefined>(undefined);
  /**
   * The text selected in the focused document's text layer, as `readTextSelection` answers it on
   * every `selectionchange`: in a store the commands read when asked, never in this component's
   * state, so a selection renders no part of the shell (`textSelectionStore.ts`). The menu over it is
   * decided at the right-click (`menuAt`), which reads the store then.
   */
  const [selectionStore] = useState(() => new TextSelectionStore());
  useEffect(() => {
    // ONCE A FRAME, the selection as it stands when the frame is drawn: a drag's move changes it twice, the browser's own
    // change and the text layer's correction of it to the engine's letter (ADR-0280), and each read of the store makes the
    // command answers recompute from it, so reading on every change did that twice a move (cloud queue item A3,
    // `textLayerSmoothness.measure.ts`).
    let frame: number | undefined;
    const soon = (): void => {
      frame ??= requestAnimationFrame(() => {
        frame = undefined;
        selectionStore.read();
      });
    };
    // AND AT ONCE BEFORE AN INPUT IS HANDLED, where a read is still owed: a menu or a command an input opens reads the
    // store, and a right-click less than a frame after a drag's last move found the selection of the frame before.
    const now = (): void => {
      if (frame === undefined) return;
      cancelAnimationFrame(frame);
      frame = undefined;
      selectionStore.read();
    };
    const inputs = ['pointerdown', 'keydown', 'contextmenu'] as const;
    document.addEventListener('selectionchange', soon);
    for (const input of inputs) document.addEventListener(input, now, true);
    return (): void => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      document.removeEventListener('selectionchange', soon);
      for (const input of inputs) document.removeEventListener(input, now, true);
    };
  }, [selectionStore]);
  /**
   * The long command currently running, for the status bar.
   *
   * One at a time, and that is what the state shape says rather than something
   * enforced: two walks at once would be two four-hundred-page reads competing
   * in one document lane, and the second's report would replace the first's
   * with nothing saying so. A queue is the answer if that ever becomes
   * reachable; today every long command is started from a surface that is
   * blocked by the dialog the previous one opened.
   */
  const [task, setTask] = useState<RunningTask | undefined>(undefined);
  /**
   * `useMemo` rather than a fresh tracker per render: it goes into the command
   * registry's own memo, and a new identity every render would rebuild every
   * command on every keystroke. `setTask` is stable, so this never recomputes.
   */
  const track = useMemo(() => trackerOver(setTask), []);
  // WHAT THE WINDOW IS WAITING ON, where there is no progress to show and nothing to cancel (`busyNote.ts`).
  const [busyNote, setBusyNote] = useState<BusyNote | undefined>(undefined);
  const busy = useMemo(() => busyOver(setBusyNote), []);
  const open = tabs.find((tab) => tab.docId === activeId);
  /**
   * The clock the saved-state text is read against, and the timer that moves it.
   *
   * ## A TICK, because "2 min ago" goes stale on its own
   *
   * Every other value on screen changes when something happens. This one changes when nothing
   * happens, so the only thing that can move it is a timer — and a status bar that said *Saved
   * just now* for twenty minutes would be the same defect this whole change is about, one step
   * further along.
   *
   * **The interval is derived from the age** (`savedTick`): a half-minute while the words are
   * counting minutes, a half-hour once they are counting hours, and no timer at all before the
   * first save, when the text cannot change by itself. A fixed interval has to be the fastest
   * the worst case needs and then pays it for ever.
   */
  const [now, setNow] = useState(() => Date.now());
  const savedAt = open?.savedAt;
  // THE BAND, not the clock, is what the effect depends on. `savedTick` answers the same number
  // for every moment inside a band, so this changes only when the text starts counting a coarser
  // unit — which is exactly when the timer should be rebuilt, and never on a tick. Depending on
  // `now` instead would tear the timer down and start it again every time it fired, and a timer
  // that restarts its own countdown never fires at the interval it claims.
  const every = savedTick(savedAt, now);
  useEffect(() => {
    if (every === undefined) return undefined;
    const timer = setInterval(() => {
      setNow(Date.now());
    }, every);
    return () => {
      clearInterval(timer);
    };
  }, [every]);
  // REFUSED WORDS HELD IN AN EDITOR are unsaved work no version records (ADR-0278 Decision 4).
  const heldWords = useSyncExternalStore(onEditorChange, editorHoldsWords);
  const saved = savedState(open?.version ?? 0, open?.savedVersion ?? 0, savedAt, now, heldWords);
  // THE DOT PER TAB, from the same rule the bar's words come from. It takes no clock — a dot is
  // not a duration — so this is rebuilt when a version moves and never on the tick above.
  const tabStrip = useMemo(
    () => tabs.map((tab) => ({ ...tab, dirty: isDirty(tab.version, tab.savedVersion) })),
    [tabs],
  );
  // THE WINDOW'S TITLE, which Electron copies from the page's: what the taskbar, Alt+Tab and a
  // screen reader call this window. The same rule as the tab's dot, and a string rather than an
  // object in the dependency, so the title is written when its words change and not on a tick.
  const { _ } = useLingui();
  const titleParts = windowTitle(open);
  const title = _(titleParts.message, titleParts.values);
  useEffect(() => {
    document.title = title;
  }, [title]);

  /**
   * One store per open document, minted with its tab and dropped with it.
   *
   * Declared here rather than beside the state it serves, because the callback
   * that adds a tab is the one that mints a store and the compiler is right
   * that the order has to say so.
   */
  const [stores] = useState(() => new DocumentStores());
  /**
   * The window's toast queue, and the two callbacks a file-writing command takes.
   *
   * **`toast` is stable and `onSaved` is stable**, which is why both are `useCallback` over the
   * store rather than values read during render: the command registry is rebuilt when its
   * dependencies change, and a callback minted fresh each render would rebuild every command on
   * every keystroke — the shape that put the ribbon behind the error boundary on 2026-09-23.
   */
  const [toastStore] = useState(() => createToastStore());
  const toasts = useSyncExternalStore(toastStore.subscribe, () => toastStore.getState().toasts);
  // WHETHER THE IN-PLACE TEXT EDITOR IS OPEN, from the one place it registers (ADR-0180).
  const textEditorOpen = useSyncExternalStore(onEditorChange, editorIsOpen);
  const fontList = useFontList(client, textEditorOpen);
  // THE FONT LIST READ AT THE FIRST IDLE MOMENT after the window mounts (ADR-0268), so the first person to open Edit text
  // never waits for a first start's build of it; the picker's request is then this one.
  useEffect(() => readFontListWhenIdle(client), [client]);
  // THE PROPERTIES TAB COMES FORWARD when an editor opens, since the formatting is there (K11); a closed panel stays
  // closed, and the ribbon's Format group and the keys still reach the same formatting.
  useEffect(() => {
    if (textEditorOpen) settings.set(CONTEXT_PANEL_TAB_SETTING.id, 'properties');
  }, [settings, textEditorOpen]);
  const toast = useCallback<ShowToast>(
    (kind, message, action) => {
      toastStore.getState().show(kind, message, action);
    },
    [toastStore],
  );
  const dismissToast = useCallback(
    (id: number) => {
      toastStore.getState().dismiss(id);
    },
    [toastStore],
  );
  // A REJECTION NOBODY WAS WAITING FOR REACHES THE PERSON (CR-COR-12), once, and the console still gets the cause.
  useUnhandledRejectionReport(toast);
  // THE CLOCK IS READ HERE, at the moment the save landed, and nowhere downstream: `savedState`
  // is a function of its arguments so that its boundaries are testable (59 seconds against 60).
  //
  // NAMED, not the focused tab: the close path saves each document in turn and activates it to
  // ask, so "the active one" would be right by accident there and wrong the moment it is not.
  const onSaved = useCallback((docId: DocId, version: DocVersion) => {
    const at = Date.now();
    setTabs((current) =>
      current.map((tab) =>
        // MONOTONIC, for `observed`'s reason: two saves can be in flight — the Save command and
        // the close path's — and replies are not ordered. An older one landing late would mark
        // a document dirty again over content that is on disk.
        tab.docId === docId && version >= tab.savedVersion
          ? { ...tab, savedVersion: version, savedAt: at }
          : tab,
      ),
    );
  }, []);
  // SAVED CONVERSATIONS (ADR-0093) start with a document's store and stop with it — before the close
  // reaches `main`, so a save still settling is finished while the document is open there. The
  // setting is read at each save, so turning it off stops the next one with nothing restarted.
  useEffect(() => {
    const syncs = new Map<DocId, () => void>();
    const stop = stores.watch({
      opened: (docId, store) => {
        syncs.set(docId, syncConversation(client, docId, store, () => settings.get(CHAT_HISTORY_SETTING_ID) === true));
      },
      closed: (docId) => {
        syncs.get(docId)?.();
        syncs.delete(docId);
      },
    });
    return () => {
      stop();
      for (const end of syncs.values()) end();
    };
  }, [client, settings, stores]);
  /**
   * The last open that produced no document and something to say.
   *
   * Held here rather than inside the start screen because the COMMAND produces
   * it and the command is registered here — a surface that owned this would
   * have to be reachable from the registry, which is the second wiring place.
   */
  const [openProblem, setOpenProblem] = useState<readonly OpenProblemReport[] | undefined>(undefined);
  /**
   * WHERE that problem is said (cloud-4 7a), decided in the first render after it arrives from what is on screen
   * then: the start screen's line with no document in front, and a dialog with the same sentence over one, because
   * the line is not on screen and an open that ends in nothing seen is the control that appears to do nothing.
   *
   * Decided here rather than in the open's callback, which would have to read what is on screen through a ref or be
   * rebuilt whenever it changes. Each arrival is a new object, so the same problem twice is said twice.
   */
  const [placedProblem, setPlacedProblem] = useState<
    { readonly problem: readonly OpenProblemReport[]; readonly onStart: boolean } | undefined
  >(undefined);
  if (openProblem !== placedProblem?.problem) {
    setPlacedProblem(openProblem === undefined ? undefined : { problem: openProblem, onStart: open === undefined });
  }

  // ONE registry instance, and the dialog host's state feeds the command that
  // opens it. `useDialogHost` owns `ask`, so the command captures it the same
  // way it captures the client — composition, not a global.
  const dialogs = useMemo(() => new DialogRegistry(APPLICATION_DIALOGS), []);
  const { open: openDialog, ask, close, resolve: resolveDialog, report: reportDialog } = useDialogHost(dialogs);
  // THE LEAVING QUESTION IS ASKED THROUGH THIS HOST (ADR-0278), by every route that would end an editor.
  useEffect(() => answerLeavingWith((id, props) => ask(id, props)), [ask]);

  /**
   * AN IDLE WINDOW WITH NO DOCUMENT GIVES ITS MEMORY BACK (ADR-0252): after a quiet minute with no document, no dialog,
   * nothing in flight and no input, this asks `main`, which reloads the window if a document was opened since it last
   * loaded. The minute starts again on any input and whenever a condition stops holding; the window asks once until it
   * holds a document again. Before asking, the start area's offset is kept for the page that loads next.
   */
  const startArea = useRef<HTMLDivElement | null>(null);
  /**
   * The start area, as it mounts: held for the offset kept before a release, and given back the offset the last page
   * kept, if any. PUT BACK AS ITS CONTENT ARRIVES, since the recent list is `main`'s answer and a scroller shorter than
   * the offset clamps it: each change below it tries again, until the offset holds or `START_SCROLL_WAIT_MS` passes.
   */
  const placeStartArea = useCallback((element: HTMLDivElement | null): void => {
    startArea.current = element;
    if (element === null) return;
    const kept = takeStartScroll(sessionStorageOrNone());
    if (kept === undefined) return;
    const place = (): boolean => {
      element.scrollTop = kept;
      return Math.abs(element.scrollTop - kept) < 1;
    };
    if (place()) return;
    const watch = new MutationObserver(() => {
      if (place()) watch.disconnect();
    });
    watch.observe(element, { childList: true, subtree: true });
    setTimeout(() => {
      watch.disconnect();
    }, START_SCROLL_WAIT_MS);
  }, []);
  // SET ON MOUNT by the effect below, which runs then: a render reads no clock.
  const quietSince = useRef(0);
  const releaseAsked = useRef(false);
  const dialogShown = openDialog !== undefined;
  useEffect(() => {
    quietSince.current = Date.now();
    if (tabs.length > 0) releaseAsked.current = false;
  }, [dialogShown, tabs.length]);
  useEffect(() => {
    const heard = (): void => {
      quietSince.current = Date.now();
    };
    const kinds = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const;
    for (const kind of kinds) window.addEventListener(kind, heard, { passive: true, capture: true });
    return (): void => {
      for (const kind of kinds) window.removeEventListener(kind, heard, { capture: true });
    };
  }, []);
  useEffect(() => {
    if (tabs.length > 0) return;
    const timer = setInterval(() => {
      const ask = shouldAskRelease({
        documents: tabs.length,
        dialogOpen: dialogShown,
        inFlight: inFlightNow(),
        quietSince: quietSince.current,
        asked: releaseAsked.current,
        now: Date.now(),
      });
      if (!ask) return;
      releaseAsked.current = true;
      keepStartScroll(sessionStorageOrNone(), startArea.current?.scrollTop ?? 0);
      void client['app.releaseMemory']({});
    }, RELEASE_CHECK_MS);
    return (): void => {
      clearInterval(timer);
    };
  }, [client, dialogShown, tabs.length]);
  // ONE PER WINDOW, as the side panels are the window's (ADR-0146): whether each is on screen, and the one writer of
  // both open settings. Every control that shows or shuts a panel takes it.
  const presence = useMemo(() => new PanelPresence(settings), [settings]);
  // WHETHER A SAVE THAT BREAKS SIGNATURES ASKS FIRST, read through the store at each save rather than captured, so a
  // change on the Saving page applies to the next save.
  const warnSignatureBreak = useCallback(() => settings.get(WARN_SIGNATURE_BREAK_SETTING.id) !== false, [settings]);

  /**
   * Brings a document to the front.
   *
   * ## Why activation is one callback rather than `setActiveId` in four places
   *
   * Every route that changes the active document comes through here rather than
   * calling `setActiveId`, so there is one name for it.
   *
   * ## Every open document's view is mounted, and the active one is shown (ADR-0129)
   *
   * Until 2026-10-01 only the active document's view was mounted, as a budget
   * decision: one set of page bitmaps rather than one per open document. Each
   * switch then mounted a scroller from nothing, which re-parsed the document
   * (against §6's *nothing is snapshotted, restored, or re-parsed*) and showed
   * it building up in three stages. Each document now has a layer of its own,
   * kept behind the active one (`DocumentLayer`), so activating changes which
   * layer is shown and its scroll offset, zoom and drawn pages are already
   * there. `startAt` and the scroller's own reveal (`PageList`'s
   * `revealedStart`) still serve the mounts that remain: a document opening,
   * and the error boundary's retry.
   *
   * The budget question did not go away; it moved. §9.17's renderer budget is
   * still provisional, and ADR-0129 states the expected cost per kept tab and
   * what to do if a measurement breaks it.
   */
  const activate = useCallback(
    (docId: DocId): void => {
      // NOTHING ON SHOW TO HOLD — the start screen, whose layers are not mounted — or the document already on show:
      // the switch is immediate, and a layer mounting fresh shows its loading state, which is a finished screen.
      if (activeId === undefined || activeId === docId) {
        setArriving(undefined);
        setActiveId(docId);
        unpark(docId);
        return;
      }
      // THE DOCUMENT ON SHOW GOES BEHIND, and its editor with it, so refused words held there are asked about first
      // (ADR-0278): a tab, an opened file and a close's own switch all come through here.
      if (editorHoldsWords()) {
        void leaveOpenEditor().then((go) => {
          if (go) setArriving(docId);
        });
        return;
      }
      setArriving(docId);
    },
    [activeId, unpark],
  );
  /**
   * The layer coming forward is drawn: it is now the one on show.
   *
   * ## Why activation waits for this (ADR-0129, corrected 2026-10-14)
   *
   * A layer behind gives back its page canvases, and they are drawn again when it is shown — the owner's item 13c. A
   * layer brought straight to the front therefore showed its pages blank for the frames a redraw takes, against the
   * owner's *never show an unfinished screen*. So `activate` names the document ARRIVING: its layer stays hidden and
   * draws (`DocumentLayer`'s `arriving`), the one on show stays on show, and the switch happens here, when the arriving
   * layer's viewport is drawn (`PageList.onViewDrawn`). A later activation supersedes it, and a report from a superseded
   * arrival is told from the current one by the document it names. Handed to the arriving layer alone, so a new
   * arrival re-renders that layer and no other.
   */
  const arrived = useCallback(
    (docId: DocId): void => {
      if (arriving !== docId) return;
      setArriving(undefined);
      setActiveId(docId);
      unpark(docId);
    },
    [arriving, unpark],
  );
  /**
   * *File › Start screen* (ADR-0107): no document in front, every tab kept — `activate`'s one other route, named beside
   * it for the reason above. The start screen draws whenever nothing is active, so this is all it takes.
   */
  const showStart = useCallback((): void => {
    const show = (): void => {
      setArriving(undefined);
      setActiveId(undefined);
    };
    // THE START SCREEN TAKES THE DOCUMENT'S PLACE, and its editor's, so refused words are asked about first (ADR-0278).
    if (editorHoldsWords()) {
      void leaveOpenEditor().then((go) => {
        if (go) show();
      });
      return;
    }
    show();
  }, []);

  /**
   * The layers behind that are PARKED: they mount nothing, so their parse, worker and layout are given back (ADR-0129's
   * correction of 2026-10-17, the owner's addendum 2 item 4). Which ones is `layerParking.ts`' rule; when each went
   * behind is kept here, by the document on show changing. A parked layer stops being parked when it is on show, and
   * comes forward the way any layer does: hidden until its viewport is drawn (`DocumentLayer`).
   */
  const behindSince = useRef(new Map<DocId, number>());
  useEffect(() => {
    const since = behindSince.current;
    const now = Date.now();
    for (const tab of tabs) {
      if (tab.docId === activeId) since.delete(tab.docId);
      else if (!since.has(tab.docId)) since.set(tab.docId, now);
    }
    for (const docId of [...since.keys()]) if (!tabs.some((tab) => tab.docId === docId)) since.delete(docId);
  }, [activeId, tabs]);
  useEffect(() => {
    if (tabs.length < 2) return;
    const timer = setInterval(() => {
      const more = toPark(tabs, {
        shown: activeId,
        arriving,
        behindSince: behindSince.current,
        parked,
        inFlight: inFlightNow(),
        now: Date.now(),
      });
      if (more.length > 0) setParked((current) => new Set([...current, ...more]));
    }, PARKING_CHECK_MS);
    return (): void => {
      clearInterval(timer);
    };
  }, [activeId, arriving, parked, tabs]);

  // THE ZOOM A NEW DOCUMENT OPENS AT (Settings › Viewing › *Starting zoom*), read by the opener below.
  const startingZoom = useSetting(settings, STARTING_ZOOM_SETTING);

  /**
   * A document main has opened, added as a tab and brought to the front.
   *
   * **Deduped by `docId`**, which is not defensiveness: `document.openRecent`
   * can answer with a document that is already open, and appending would put a
   * second tab in front of the reader for the file they asked to look at. The
   * dedupe and the activation together are what make *open the thing I already
   * have* mean *show it to me*.
   *
   * **Declared here, ahead of the document commands**, because the copy an edit of a signed document is made on
   * opens through it (`signatures` below), and a callback's dependency list is read when it is declared.
   */
  const opened = useCallback(
    // TAKES WHAT A COMMAND CAN REPORT — `OpenedDocument`, which is `main`'s answer — and seeds
    // the saved state here. A command has nothing to say about it: opening a document is the one
    // moment its content and its file are the same by construction, so the seed is a fact about
    // the event and not a field anyone could get wrong at a call site.
    (document: OpenedDocument, held?: { readonly savedVersion: DocVersion }): void => {
      // THE STORE IS MINTED HERE, beside the tab, because the two have the same
      // lifetime and `stores.open` refuses a second one for a document that
      // already has it. Guarded by the same `get`-misses read the render uses,
      // so re-opening an open document activates its tab rather than throwing.
      if (stores.get(document.docId) === undefined) {
        // AT THE ZOOM THE PERSON CHOSE TO START AT (Settings › Viewing); from here on the zoom is this document's.
        const minted = stores.open(document.docId, document.version, startingZoomMode(startingZoom));
        // ITS CERTIFICATION LINE, read as it is shown (ADR-0291's amendment): every open passes here, a copy too.
        void readCertificationLine(client, document.docId, minted);
      }
      setTabs((current) =>
        current.some((tab) => tab.docId === document.docId)
          ? current
          : // THE FILE HOLDS THIS VERSION, and `savedAt` stays undefined: this window has not
            // watched a save, so the bar reads "Saved" with no time rather than claiming one. A document `main` HELD
            // across a reload of this window says the version its file holds instead (`document.held`, ADR-0253), and
            // its history before the reload is not this window's to know, so it is never parked (`layerParking.ts`).
            [
              ...current,
              {
                ...document,
                savedVersion: held?.savedVersion ?? document.version,
                openedVersion: held === undefined ? document.version : undefined,
                savedAt: undefined,
              },
            ],
      );
      activate(document.docId);
    },
    [activate, client, startingZoom, stores],
  );

  /**
   * A WINDOW THAT HAS JUST LOADED asks why the last one ended and takes back what `main` holds (ADR-0253). Once, on mount:
   * a renderer that ended out of memory is said to have, with the computer's figure, and its documents come back when
   * the person carries on; any other ending is *Something went wrong* with the reference `main` recorded, and the
   * documents come back at once. A window that loaded for any other reason hears `none`, and `main` holds no document
   * for it unless one was open across a reload, which comes back the same way.
   */
  const tookBack = useRef(false);
  // THE CALLBACKS AS THEY ARE WHEN THE ANSWERS ARRIVE, not as they were when asked: the work below outlives renders.
  const takeBackWith = useRef({ ask, opened });
  useEffect(() => {
    takeBackWith.current = { ask, opened };
  }, [ask, opened]);
  useEffect(() => {
    // ONCE, as the window loads, and NOT CANCELLED by a later render: it is the window's work, and a cancelled take-back
    // would never run again under this guard, leaving the documents main holds with no tab.
    if (tookBack.current) return;
    tookBack.current = true;
    void (async (): Promise<void> => {
      const ended = await client['app.rendererEnded']({});
      if (!ended.ok) void takeBackWith.current.ask(COMMAND_PROBLEM_DIALOG_ID, ended.error);
      else if (ended.value.kind === 'out-of-memory') {
        await takeBackWith.current.ask(OUT_OF_MEMORY_DIALOG_ID, {
          totalBytes: ended.value.totalBytes,
          availableBytes: ended.value.availableBytes,
          othersUsingMost: ended.value.othersUsingMost,
        });
      }
      const held = await client['document.held']({});
      if (!held.ok) return;
      for (const document of held.value.documents) {
        const { savedVersion, ...openedDocument } = document;
        takeBackWith.current.opened(openedDocument, { savedVersion });
      }
    })();
  }, [client]);

  // AN EDIT THAT WOULD BREAK A SIGNATURE (ADR-0149): whether to ask, by the save's switch, and how the copy it can be
  // made on opens. One object, stable while the store and the opener are, so every command bag takes the same one.
  // A COPY MADE BECAUSE ITS ORIGINAL IS CERTIFIED carries that original's line onto its own store (ADR-0291's amendment),
  // and a signing reads its document's line again.
  const signatures = useMemo<SignedEditing>(
    () => ({
      warn: warnSignatureBreak,
      onOpened: (document, line, savedVersion) => {
        // THE VERSION ITS FILE HOLDS, which is not the one on show when the edit was made in the copy: as a held
        // document's, so the bar, the dot and the title say unsaved, as the close's question does, and it never parks.
        opened(document, { savedVersion });
        if (line !== undefined) stores.get(document.docId)?.getState().certificationShown(line);
      },
      reread: (docId) => {
        const store = stores.get(docId);
        if (store !== undefined) void readCertificationLine(client, docId, store);
      },
    }),
    [client, opened, stores, warnSignatureBreak],
  );

  // AUTOSAVE (`autosave.ts`), off unless the Saving page turns it on. The pass reads the tabs through a ref, so a
  // version moving does not restart the timer; the ref is written in an effect, never during render.
  const autosaveInterval = useSetting(settings, AUTOSAVE_SETTING);
  const tabsNow = useRef(tabs);
  useEffect(() => {
    tabsNow.current = tabs;
  }, [tabs]);
  useEffect(() => {
    const every = autosaveEvery(autosaveInterval);
    if (every === null) return undefined;
    // BUILT HERE, in the effect, because its `dirty` reads the ref — which an effect may and a render may not.
    const autosave = createAutosave({
      dirty: () => tabsNow.current.filter((tab) => isDirty(tab.version, tab.savedVersion)).map((tab) => tab.docId),
      // SAVE'S OWN PATH, with no toast: the status bar says *Saved just now*, and a toast every few minutes is noise.
      // UNATTENDED: a timer never breaks a signature; such a save waits for a person to press Save.
      save: (docId) => saveDocument({ client, ask, toast: () => undefined, onSaved, warnSignatureBreak }, docId, 'unattended'),
    });
    const timer = setInterval(() => {
      void autosave.tick();
    }, every);
    return (): void => {
      clearInterval(timer);
    };
  }, [ask, autosaveInterval, client, onSaved, warnSignatureBreak]);

  // A FAILED WRITE NEEDS A DIALOG, so the subscription lives where `ask` does.
  //
  // It subscribed in `main.tsx` until 2026-09-02, before the hydrate, so a
  // change during startup could not be lost. Nothing is lost by moving it: the
  // only callers of `set` are registered commands, which do not exist until
  // this component has built the registry above.
  useEffect(() => persistSettings(client, settings, ask), [client, settings, ask]);

  /**
   * Asks for an encrypted document's password
   * ([ADR-0055](../../../docs/DECISIONS/0055-a-password-crosses-into-the-host-and-unlocking-is-an-open.md)).
   *
   * Here because `ask` is here. It answers `undefined` for a dismissal — the
   * schema refuses an empty string, so a parse failure and a closed dialog are
   * one outcome, which is the honest reading: neither produced a password.
   *
   * **What this function must not do is remember one.** The value goes to its
   * caller and nowhere else; nothing here stores it, and the settings store two
   * lines up is exactly where it must never go.
   */
  const requestPassword = useCallback(
    async (name: string, retry: boolean): Promise<string | undefined> => {
      const answered = DOCUMENT_PASSWORD_RESULT.safeParse(
        await ask(DOCUMENT_PASSWORD_DIALOG_ID, { name, retry }),
      );
      return answered.success ? answered.data.password : undefined;
    },
    [ask],
  );

  // WHAT A COMMAND LEFT BEHIND, applied to the open document.
  //
  // A command rewrites the canonical image, so both halves move: the version
  // says the view is stale and the byte length is what the replacement transport
  // is built around. Merging rather than replacing, because `docId` is not the
  // command's to change — a rotate that returned a document identity would be a
  // different operation.
  //
  // Guarded on `previous`, and not because it might be undefined in practice: a
  // command can only run with a focused document. It is the type saying that a
  // result arriving after a close belongs to nothing, which is the same
  // late-answer hazard `DocumentRangeTransport` drops bytes for.
  //
  // NAMED BY DOCUMENT underneath, because one caller is not about the document in front: the close path asks about
  // each document in turn, and *Apply* on its redaction question moves THAT document — `activate` has been called,
  // but the `activeId` this closure holds is the one from before the close began.
  const appliedTo = useCallback(
    (
      docId: DocId | undefined,
      next: { readonly version: DocVersion; readonly byteLength: number; readonly changedPages?: 'all' | readonly number[] },
    ) => {
      // THE PAGES IT CHANGED (ADR-0262), heard once here where every answer arrives, so the surfaces redraw only those.
      // An answer from a channel that names none changed every page, the side that redraws too much.
      if (docId !== undefined) stores.plans(docId)?.changed(next.version, next.changedPages ?? 'all');
      const { version, byteLength } = next;
      setTabs((current) =>
        current.map((tab) => (tab.docId === docId ? { ...tab, version, byteLength } : tab)),
      );
      // THE DOCUMENT'S STORE HEARS OF IT TOO — `observed`'s first production caller. It had none, so the store's
      // version never left the opening one; nothing read it, and the Organize grid's selection (ADR-0104), which
      // must go when the version moves, is the first thing that needs it to move.
      if (docId !== undefined) stores.get(docId)?.getState().observed(next.version);
    },
    [stores],
  );
  const applied = useCallback(
    (next: { readonly version: DocVersion; readonly byteLength: number; readonly changedPages?: 'all' | readonly number[] }) => {
      appliedTo(activeId, next);
    },
    [activeId, appliedTo],
  );
  // WHERE A PAGE COMMAND IS PLANNED at its dispatch (ADR-0261): the document's plan, which the page pane tells the view
  // on screen, and the document's version now.
  const pagePlanning = useCallback(
    (docId: DocId): PagePlanning | undefined => {
      const plans = stores.plans(docId);
      const store = stores.get(docId);
      if (plans === undefined || store === undefined) return undefined;
      return { plans, storeVersion: store.getState().version, view: plans.view() };
    },
    [stores],
  );

  /**
   * The Windows user name `main` answers on `app.info` — what an empty *Your name for comments*
   * stands for (ADR-0103). Empty until that answer arrives, and a mark made in that instant names
   * nobody rather than waiting.
   */
  const [userName, setUserName] = useState('');
  // WHAT THIS BUILD AND THIS COMPUTER CAN DO, from `app.info`: the cloud providers the package carries values for
  // (ADR-0091, corrected 2026-10-14) and whether Media Foundation is here for the camera. `undefined` until it answers.
  const [cloudProviders, setCloudProviders] = useState<readonly CloudProviderId[] | undefined>(undefined);
  const readCloudProviders = useMemo(() => readerOf(cloudProviders), [cloudProviders]);
  const [mediaFoundation, setMediaFoundation] = useState<boolean | undefined>(undefined);
  // THE COMPUTER'S REGIONAL FORMAT from main, until it answers the renderer's own default (the owner's F10).
  const [regionalLocale, setRegionalLocale] = useState<string | undefined>(undefined);
  const readMediaFoundation = useMemo(() => readerOf(mediaFoundation), [mediaFoundation]);
  const typedAuthor = useSetting(settings, AUTHOR_NAME_SETTING);
  /**
   * Who is making a mark and when, asked at the moment a creation command is sent (ADR-0103): the
   * dispatcher attaches it, so no tool, menu command or panel can write either.
   */
  const stamp = useCallback(
    (): AnnotationStamp => ({ author: authorFor(typedAuthor, userName), created: new Date().toISOString() }),
    [typedAuthor, userName],
  );

  /**
   * The unapplied-redactions question (`pendingRedactions.ts`, the owner's item N1), composed once: the save, the
   * close path and every export, print and send take this. `onApplied` names the document asked about, never the one
   * in front — see `appliedTo`.
   */
  const settleMarksOf = useCallback(
    (docId: DocId, occasion: PendingRedactionOccasion, beforeAsking?: () => void) =>
      settlePendingRedactions(
        {
          client,
          ask,
          stamp,
          signatures,
          onApplied: (next) => {
            appliedTo(docId, next);
          },
        },
        docId,
        occasion,
        beforeAsking,
      ),
    [appliedTo, ask, client, signatures, stamp],
  );
  const settleMarks = useCallback(
    async (docId: DocId, occasion: PendingRedactionOccasion) => proceeds(await settleMarksOf(docId, occasion)),
    [settleMarksOf],
  );

  /**
   * Reorders the document, from the thumbnail strip.
   *
   * ## Dispatched from a SURFACE rather than the registry, and why that is right
   *
   * A registered command's `run` takes the application's state and no
   * arguments, because a menu, a chord and the palette all invoke it and none
   * can supply a pair of page indices — the same constraint that makes
   * `goToCommand` send the caret to a field instead of carrying a number. A
   * drag carries two indices, so it dispatches directly.
   *
   * What it must NOT do is dispatch differently. `applyDocumentCommand` is the
   * four steps `rotatePageCommand` had inline — report a declared refusal, move
   * the version only when it moved, raise invariant 18's dialog — and both
   * callers take them from there rather than each having a copy (B3a).
   */
  const movePage = useCallback(
    (from: number, to: number): void => {
      if (activeId === undefined) return;
      void applyDocumentCommand(
        { client, onApplied: applied, ask, stamp, signatures, pagePlanning },
        activeId,
        { kind: 'movePage', from, to },
      ).then((moved) => {
        // THE REMAP CONTRACT'S CALLER, and it runs only when the document
        // actually moved — `applyDocumentCommand` answers `false` for a refused
        // command, and remapping a history across a move that did not happen
        // would send the reader to a page the document never reordered.
        //
        // The back-stack is the ONE renderer-side consumer that needs this:
        // destinations and the outline are re-queried after a version bump and
        // resolve fresh, where a history is a record of where the reader has
        // been and nothing re-reads it.
        if (!moved) return;
        const count = stores.get(activeId)?.getState().pageCount;
        if (count === undefined) return;
        stores.get(activeId)?.getState().movedPages(count, { from, to });
      });
    },
    [activeId, applied, ask, client, pagePlanning, signatures, stamp, stores],
  );

  /**
   * Removing one annotation, from a row of the annotations panel.
   *
   * `movePage`'s dispatcher on a different surface and for its stated reason: a
   * registered command's `run` takes the application's state and no arguments,
   * because a menu, a chord and the palette all invoke it and none of them can
   * supply a handle naming one annotation. A row can.
   *
   * **The handle arrives whole and nothing here rebuilds it.** In particular the
   * version is the panel's — the one the list it drew was read at — and not
   * `open?.version`, which is this component's current one. They are equal
   * whenever the panel is showing a fresh list, and using the current one would
   * make them equal *always*: the refusal in the kernel would be unreachable and
   * would read exactly like a guard that works.
   *
   * So this spreads the handle into the payload and adds nothing. The one thing
   * it must not do is be clever about a stale one, because being refused is the
   * correct outcome and the panel re-reads on the version it is told about.
   */
  const removeAnnotation = useCallback(
    (handle: { page: number; index: number; version: DocVersion }): void => {
      if (activeId === undefined) return;
      void applyDocumentCommand({ client, onApplied: applied, ask, stamp, signatures }, activeId, {
        kind: 'removeAnnotation',
        page: handle.page,
        // A ROW NAMES ONE. The payload is plural because a selection can be
        // several, and this surface is a list of rows with a control each — the
        // one place where *these* would have to be invented rather than
        // collected.
        indices: [handle.index],
        version: handle.version,
      });
    },
    [activeId, applied, ask, client, signatures, stamp],
  );

  /**
   * Showing or hiding one layer, from the Layers panel's row: `removeAnnotation`'s shape, through the one dispatch
   * every surface takes. The panel sent `document.execute` itself until 2026-09-27 and dropped the answer, so the
   * version main moved to never reached the shell — the checkbox did not change, and every range read after it asked
   * for a version main had left.
   */
  const setLayerVisibility = useCallback(
    (layer: number, visible: boolean): void => {
      if (activeId === undefined) return;
      void applyDocumentCommand({ client, onApplied: applied, ask, stamp, signatures }, activeId, {
        kind: 'setLayerVisibility',
        layer,
        visible,
      });
    },
    [activeId, applied, ask, client, signatures, stamp],
  );

  /**
   * Filling one form field, from the row that names it.
   *
   * `removeAnnotation`'s shape on the other walk, and the same reasons: the
   * handle is spread into the payload and nothing here is clever about a stale
   * one — being refused is the correct outcome, and the panel re-reads on the
   * version it is told about.
   *
   * **Singular where its neighbour is plural**, and that is the payload rather
   * than this call site: nobody fills two fields with one gesture, which is
   * also what makes the command invertible.
   */
  /**
   * THE SELECTED FORM FIELDS (`forms/fieldSelection.ts`): one writer, taken by the Fields list and by a press on the page.
   * Valid for the version it was made at, DERIVED on read, so a command that moves the version leaves nothing selected
   * rather than a position naming another field.
   */
  const [fieldSelection, setFieldSelection] = useState<FieldSelection | undefined>(undefined);
  const [fieldReveal, setFieldReveal] = useState<{ page: number; index: number; stamp: number } | undefined>(undefined);
  const openVersion = open?.version;
  const documentFonts = useDocumentFonts(client, activeId, openVersion, textEditorOpen);
  const selectedFieldKeys = useMemo(
    () => new Set(liveKeys(fieldSelection, openVersion)),
    [fieldSelection, openVersion],
  );
  const selectField = useCallback(
    (page: number, index: number, mode: SelectMode, ordered: readonly FieldKey[] = [], reveal = false): void => {
      if (openVersion === undefined) return;
      setFieldSelection((current) => chooseField(current, openVersion, fieldKey(page, index), mode, ordered));
      if (reveal) setFieldReveal((previous) => ({ page, index, stamp: (previous?.stamp ?? 0) + 1 }));
    },
    [openVersion],
  );
  /**
   * THE FIELD TAB SENT THE FOCUS TO (ADR-0226 Decision 3), held here because it may be on another page, whose layer is
   * drawn after the fill that Tab made has moved the version. Spent by the layer that takes it.
   */
  const [fieldFocus, setFieldFocus] = useState<
    { page: number; index: number; stamp: number; after: DocVersion | undefined; say?: FieldProblem } | undefined
  >(undefined);
  const focusStamps = useRef(0);
  /**
   * THE SELECTED FIELDS, NAMED (ADR-0193): the keys of the selection joined to the list the document has at this version,
   * in the order they were chosen. A key the list does not hold is dropped, never named by guesswork.
   */
  const formFieldList = useFormFieldList(client, activeId, openVersion);
  const fieldsInOrder = formFieldList.fields;
  // WHETHER *RESET FORM* IS OFFERED: from the latest list whatever its version, which a fill does not empty, so the button
  // does not leave the ribbon while each write is read again.
  const formHasFields = (formFieldList.held?.fields.length ?? 0) > 0;
  // THE FIELDS WHOSE SCRIPTS ARE NEVER RUN, said once per document (the owner's decision of 2026-10-18).
  useFormScriptsNotice(activeId, formFieldList.fields, ask);
  /**
   * A SAVE THE PERSON PRESSED, and the form's required fields still empty (A1.7): the document is saved as it is, never
   * refused, the first empty field takes the focus with its sentence beside it, outlined and announced, the person is
   * told in a toast once that focus is taken, and every one keeps its red outline. An autosave says nothing: it is not a
   * moment the person chose. The save only RECORDS the request; which field it names is worked out from the list on show,
   * so the command registry holds a callback that never changes with the list.
   */
  const [requiredReminder, setRequiredReminder] = useState<{ readonly docId: DocId; readonly stamp: number } | undefined>(undefined);
  const onSavedByPerson = useCallback(
    (docId: DocId, version: DocVersion): void => {
      onSaved(docId, version);
      // A STAMP FROM THE CLOCK, NEGATED: never one Tab's rising count has given, so the layer never takes it as spent.
      setRequiredReminder({ docId, stamp: -Date.now() });
    },
    [onSaved],
  );
  const firstEmptyRequired = requiredReminder !== undefined && requiredReminder.docId === activeId ? emptyRequired(fieldsInOrder)[0] : undefined;
  // NOTHING TO REMIND OF, or another document on show: the request is dropped, so a field emptied later never wakes it.
  if (requiredReminder !== undefined && firstEmptyRequired === undefined && formFieldList.fields.length > 0) setRequiredReminder(undefined);
  const reminderFocus = useMemo(
    () =>
      requiredReminder === undefined || firstEmptyRequired === undefined
        ? undefined
        : {
            page: firstEmptyRequired.page,
            index: firstEmptyRequired.index,
            stamp: requiredReminder.stamp,
            after: undefined,
            say: { message: FORM_FIELD_REQUIRED_EMPTY, values: { name: firstEmptyRequired.name } },
          },
    [firstEmptyRequired, requiredReminder],
  );
  const fieldSelectionForPages = useMemo(
    () => ({
      selected: selectedFieldKeys,
      reveal: fieldReveal,
      // HELD UNTIL THE FILL TAB SENT HAS LANDED: the fill moves the version, the page's list is read again and its layer
      // drawn anew, so a focus given before that would be given to a control about to be replaced.
      focus: fieldFocus !== undefined && fieldFocus.after !== openVersion ? fieldFocus : reminderFocus,
      onFocused: (stamp: number): void => {
        setFieldFocus((current) => (current?.stamp === stamp ? undefined : current));
        if (requiredReminder?.stamp === stamp) {
          // TOLD ONCE THE FIELD HAS THE FOCUS, so the toast and the sentence beside the field arrive together.
          toast('problem', FORM_FIELD_REQUIRED_LEFT);
          setRequiredReminder(undefined);
        }
      },
      onTab: (page: number, index: number, backwards: boolean, filled: boolean): void => {
        // THE FORM'S ORDER FROM THE LAST LIST READ (`useFormFieldList`' `held`), the selection's reason below: the list at the
        // version on show is empty from the moment a fill lands until it is read again, and a Tab pressed in that gap
        // found no next field and went nowhere (measured 2026-11-07 on a 30-page form: 0 fields on show, 91 held). A fill
        // changes a field's value, never which fields there are or their order.
        const next = nextFillable(formFieldList.held?.fields ?? fieldsInOrder, { page, index }, backwards);
        if (next === undefined) return;
        // A STAMP THAT ONLY RISES: a spent request is cleared, and one counted from it would repeat a stamp the layer
        // has already taken, so the second Tab would go nowhere.
        focusStamps.current += 1;
        setFieldFocus({ page: next.page, index: next.index, stamp: focusStamps.current, after: filled ? openVersion : undefined });
      },
    }),
    [fieldFocus, fieldReveal, fieldsInOrder, formFieldList.held, openVersion, reminderFocus, requiredReminder, selectedFieldKeys, toast],
  );
  /**
   * THE LIST THE SELECTION IS JOINED TO: the last one read for this document, with its version, until the next replaces
   * it (`useFormFieldList`' `held`) — never the list at the version on show, which is empty from the moment a write lands
   * until it has been read again. Joined to that, a selected field resolved to nothing in that gap while its box stayed
   * selected: an arrow pressed there sent nothing, the Properties tab showed the form, and Flatten offered no selection
   * (measured 2026-10-19, the forms walk's gate-launched runs, and `fieldDesign.pw.ts`' held read). Every command composed
   * from this join names `selectionVersion`, the version its indices were read at, so the stale check judges it there:
   * the lane follows this renderer's own key-keeping write, and anything else is refused as out of date, said.
   */
  const selectionFields = formFieldList.held?.fields ?? NO_SELECTION_LIST;
  const selectionVersion = formFieldList.held?.version;
  const selectedHandles = useMemo((): readonly FormFieldHandle[] => {
    const byKey = new Map(selectionFields.map((field) => [fieldKey(field.page, field.index), field]));
    const handles: FormFieldHandle[] = [];
    for (const key of liveKeys(fieldSelection, openVersion)) {
      const field = byKey.get(key);
      if (field !== undefined) handles.push({ page: field.page, index: field.index, name: field.name });
    }
    return handles;
  }, [fieldSelection, selectionFields, openVersion]);
  // A FIELD'S FONT PICKER offers this computer's fonts and the document's for the kinds Monstera draws in a real family
  // (ADR-0229): read once a field is selected, as the text editor's are once it opens.
  const fieldFontList = useFontList(client, selectedHandles.length > 0);
  const fieldDocumentFonts = useDocumentFonts(client, activeId, openVersion, selectedHandles.length > 0);
  const readFieldProperties = useCallback(
    async (handles: readonly FormFieldHandle[]): Promise<readonly (FormFieldRead | null)[]> => {
      if (activeId === undefined) return handles.map(() => null);
      const answer = await client['document.formFieldProperties']({ docId: activeId, fields: handles.slice(0, MAX_READ_FIELDS) });
      return answer.ok ? answer.value.fields : handles.map(() => null);
    },
    [activeId, client],
  );
  /** One push button's actions for the Properties list (ADR-0259), through the one channel a press reads too. */
  const readButtonActions = useCallback(
    async (handle: FormFieldHandle): Promise<readonly ButtonStep[] | null> => {
      if (activeId === undefined) return null;
      const answer = await client['document.buttonActions']({ docId: activeId, field: handle });
      return answer.ok ? answer.value.steps : null;
    },
    [activeId, client],
  );
  /**
   * One change to every selected field: ONE command and one undo step. The name, the choices and the calculation belong to
   * one field and ride in the single-edit shape (`editFormFieldsSchema`); everything else is the shared shape.
   * The selection is carried across it, since a change to a field's dictionary moves no widget.
   */
  /**
   * THE ONE WAY a command that keeps every field's key is sent: it carries the field selection across the version it
   * produces, as `applyCarrying` carries the marks' (ADR-0102). The keys survive the commands that keep the field walk
   * (`walkKeptBy`, the contract's `KEEPS_THE_FIELD_WALK`: a change to a field's dictionary, a fill, a form reset, none of
   * which moves a widget) and a copy, which appends to its page's walk, so every key there still names the same field.
   * Carried by one path only, a fill landing after a field was selected — the forms walk's fourth step's last tick,
   * measured 2026-10-18 — moved the version under the selection, and the selection was never live again: the arrows that
   * followed sent nothing and the Properties tab showed the form.
   *
   * Any other command goes through unchanged.
   */
  const applyCarryingFields = useCallback(
    (
      docId: DocId,
      command: DispatchableCommand & { readonly version: DocVersion },
      /** Told the version the command produced, where it landed. */
      produced?: (version: DocVersion) => void,
    ): Promise<boolean> => {
      const keepsKeys = walkKeptBy(command) === 'field' || command.kind === 'duplicateFormField';
      if (!keepsKeys) {
        return applyDocumentCommand(
          {
            client,
            onApplied: (answer) => {
              applied(answer);
              produced?.(answer.version);
            },
            ask,
            stamp,
            signatures,
          },
          docId,
          command,
        );
      }
      // THE VERSION IT WAS SENT AT is what the selection is carried from: the command lane may have followed this renderer's
      // own previous edit, so a nudge composed before that edit landed is sent, and carried, at the version it left.
      let sentAt = command.version;
      return applyDocumentCommand(
        {
          client,
          onApplied: (answer) => {
            applied(answer);
            produced?.(answer.version);
            setFieldSelection((current) =>
              current !== undefined && sameWalk(client, docId, 'field', current.version, sentAt)
                ? carryFieldSelection({ ...current, version: sentAt }, sentAt, answer.version)
                : current,
            );
          },
          ask,
          stamp,
          signatures,
        },
        docId,
        command,
        {
          sentAt: (version) => {
            sentAt = version;
          },
        },
      );
    },
    [applied, ask, client, signatures, stamp],
  );
  const sendFieldCommand = useCallback(
    /**
     * Settles when the command has landed or been refused, with the version it produced or `undefined` (`placesAhead`
     * waits on it, and keeps a landed place until the selection's list has been read at that version).
     */
    (build: (version: DocVersion) => DispatchableCommand & { readonly version: DocVersion }): Promise<DocVersion | undefined> => {
      if (activeId === undefined || openVersion === undefined) return Promise.resolve(undefined);
      let landed: DocVersion | undefined;
      // AT THE VERSION THE SELECTION'S LIST WAS READ AT (`selectionVersion`), whose indices the command names.
      return applyCarryingFields(activeId, build(selectionVersion ?? openVersion), (version) => {
        landed = version;
      }).then(() => landed);
    },
    [activeId, applyCarryingFields, openVersion, selectionVersion],
  );
  const sendFieldEdits = useCallback(
    (edits: CommandOfKind<'editFormFields'>['edits']): Promise<DocVersion | undefined> =>
      sendFieldCommand((version) => ({ kind: 'editFormFields', edits, version })),
    [sendFieldCommand],
  );
  /** Where each field was last sent while its moves are being written (`placesAhead`), by document and field. */
  const fieldPlaces = useMemo(() => placesAhead<PlacedField['rect']>(), []);
  /**
   * THE ONE WAY A FIELD IS MOVED, by a nudge, a drag or an arrangement alike: its new place is sent and recorded as the
   * place ahead until the send settles, so the next move starts from it rather than from a read that has not caught up.
   */
  const placeFields = useCallback(
    (moved: readonly PlacedField[]): void => {
      if (moved.length === 0) return;
      const settled = sendFieldEdits(moved.map((each) => ({ field: each.field, set: { rect: each.rect } })));
      if (activeId === undefined) return;
      for (const each of moved) fieldPlaces.sent(`${activeId}:${fieldKey(each.field.page, each.field.index)}`, each.rect, settled);
    },
    [activeId, fieldPlaces, sendFieldEdits],
  );
  /** A placed field at the place it was last sent to, where a send of it is unsettled; as read otherwise. */
  const aheadOfRead = useCallback(
    <Placed extends PlacedField>(placed: Placed): Placed => {
      // AGAINST THE VERSION THE SELECTION'S LIST WAS READ AT: a landed move is the place until that list has caught up.
      const ahead =
        activeId === undefined ? undefined : fieldPlaces.ahead(`${activeId}:${fieldKey(placed.field.page, placed.field.index)}`, selectionVersion);
      return ahead === undefined ? placed : { ...placed, rect: ahead };
    },
    [activeId, fieldPlaces, selectionVersion],
  );
  /** Copies the one selected field onto the pages named (ADR-0193): one command, and the selection stays on the field. */
  const copyFieldToPages = useCallback(
    (field: FormFieldHandle, pages: readonly number[]): void => {
      void sendFieldCommand((version) => ({ kind: 'duplicateFormField', field, to: { kind: 'pages', pages: pageSetOf(pages) }, version }));
    },
    [sendFieldCommand],
  );
  /** The one selected field, with its kind, for *Copy to other pages*; none for several or for none. */
  const singleField = useMemo((): FieldToCopy | undefined => {
    const [only, ...rest] = selectedHandles;
    if (only === undefined || rest.length > 0) return undefined;
    const kind = selectionFields.find((field) => field.page === only.page && field.index === only.index)?.kind;
    return kind === undefined ? undefined : { field: only, kind };
  }, [selectionFields, selectedHandles]);
  const editSelectedFields = useCallback(
    (set: FormFieldProperties): void => {
      const first = selectedHandles[0];
      if (first === undefined) return;
      const { options, calculation, ...shared } = set;
      const lists = options !== undefined || calculation !== undefined;
      void sendFieldEdits(lists ? ([{ field: first, set }] as const) : selectedHandles.map((field) => ({ field, set: shared })));
    },
    [selectedHandles, sendFieldEdits],
  );
  /** The selected fields and where each is, for *align* and *same size* (`forms/arrange.ts`). A field with no place is left out. */
  const placedFields = useMemo((): readonly PlacedField[] => {
    const byKey = new Map(selectionFields.map((field) => [fieldKey(field.page, field.index), field]));
    return selectedHandles.flatMap((field) => {
      const rect = byKey.get(fieldKey(field.page, field.index))?.rect;
      return rect === null || rect === undefined ? [] : [{ field, rect }];
    });
  }, [selectionFields, selectedHandles]);
  const arrangeSelectedFields = placeFields;
  // ESCAPE AND A PRESS ON EMPTY PAGE DESELECT, only while something is selected: a press on a field's own control is the
  // selection's and a press on the page's paper is not.
  /** Whether *Edit fields* is on, for the window listener below, which is registered once (written in an effect). */
  const fieldDesignOn = useRef(false);
  useEffect(() => {
    // REGISTERED WHETHER OR NOT ANYTHING IS SELECTED: clearing nothing is no re-render, and a listener that waited for
    // the selection's render was one a press in the same moment could beat.
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      // NOT `defaultPrevented`: the shortcut handler claims Escape for the command that holds it before this window
      // listener runs, so that test would never be true. A key typed in a field or inside a dialog is theirs.
      const inDialog = target instanceof Element && target.closest('[role="dialog"]') !== null;
      // NOT WHILE *EDIT FIELDS* IS ON: there the first Escape puts the selection down and the second the mode, which
      // `stopTool` decides from one reading; clearing here first would re-render before it asks, and it would see none.
      if (event.key === 'Escape' && !typing && !inDialog && !fieldDesignOn.current) setFieldSelection(undefined);
    };
    const onDown = (event: PointerEvent): void => {
      const target = event.target;
      // NOT IN *EDIT FIELDS*' LAYER, which decides a press on its own paper itself: a marquee starts there.
      if (
        target instanceof Element &&
        target.closest('.m-page-slot') !== null &&
        target.closest('[data-form-field]') === null &&
        target.closest('[data-field-design-layer]') === null
      ) {
        setFieldSelection(undefined);
      }
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    return (): void => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onDown, true);
    };
  }, []);

  const fillFormField = useCallback(
    (handle: Exclude<PageFill, { readonly press: unknown }> & { readonly version: DocVersion }): void => {
      if (activeId === undefined) return;
      // AN EMPTY SIGNATURE FIELD PRESSED (the owner's F8) is signed by the application's own two routes, at the field: a
      // typed, drawn or picture mark the signature dialog answers, or a certificate written into the field itself.
      if ('sign' in handle) {
        const at = { page: handle.page, rect: handle.rect };
        if (handle.sign === 'certificate') {
          void signDocument({ client, ask, onApplied: applied, toast }, activeId, { ...at, field: handle.name }).then(() => {
            signatures.reread(activeId);
          });
          return;
        }
        void (async (): Promise<void> => {
          const look = await chooseSignature({ client, ask });
          if (look !== undefined) {
            await placePlainSignature({ client, ask, onApplied: applied, stamp, toast, held: stores.held(activeId) }, activeId, at.page, at.rect, look);
          }
        })();
        return;
      }
      // CARRYING THE FIELD SELECTION, which a fill keeps (`applyCarryingFields`).
      void applyCarryingFields(activeId, {
        kind: 'fillFormField',
        page: handle.page,
        index: handle.index,
        value: handle.value,
        version: handle.version,
      });
    },
    [activeId, applied, applyCarryingFields, ask, client, signatures, stamp, stores, toast],
  );

  /**
   * The Forms panel's Flatten, which runs the same function as the ribbon's *Flatten* command
   * (`flattenForm` in `documentCommands.ts`, where the reason it takes no handle is written).
   */
  const flattenActiveForm = useCallback((): void => {
    if (activeId === undefined || openVersion === undefined) return;
    // AT THE VERSION THE SELECTION'S LIST WAS READ AT, where any field is selected (`selectionVersion`).
    const version = selectedHandles.length === 0 ? openVersion : (selectionVersion ?? openVersion);
    void flattenForm({ client, onApplied: applied, ask, stamp, signatures, toast }, activeId, version, selectedHandles);
  }, [activeId, applied, ask, client, openVersion, selectedHandles, selectionVersion, signatures, stamp, toast]);

  /**
   * Removing everything the select tool has picked.
   *
   * ONE COMMAND FOR THE WHOLE SELECTION, which is why `removeAnnotation`'s
   * payload is plural. A loop here would be one version bump per mark — five
   * undo steps for one decision, and four handles stale after the first.
   *
   * The version comes from the selection, exactly as the panel's row hands over
   * the version its list was read at: the selection was built from one walk and
   * carries that walk's version, so a document that has moved refuses rather
   * than deleting by arithmetic.
   */
  const removeSelection = useCallback(
    (chosen: AnnotationSelection): void => {
      if (activeId === undefined) return;
      void applyDocumentCommand({ client, onApplied: applied, ask, stamp, signatures }, activeId, {
        kind: 'removeAnnotation',
        page: chosen.page,
        indices: chosen.items.map((item) => item.index),
        version: chosen.version,
      });
    },
    [activeId, applied, ask, client, signatures, stamp],
  );

  /**
   * What the select tool has picked, or `undefined` for nothing.
   *
   * **Held here rather than in the tool**, which is what let the select tool
   * land as a registration: a selection outlives every gesture and a controller
   * is a value (ADR-0029 Decision 1). `SelectionLayer` draws it and
   * `deleteSelectionCommand` acts on it, so the two surfaces read one state.
   * Declared above `send`, which carries it across a command that keeps the walk.
   */
  const [picked, setPicked] = useState<AnnotationSelection | undefined>(undefined);
  /** The link the select tool picked (the owner's O6(c)), held beside `picked` for its reasons; one or the other is set. */
  const [linkPicked, setLinkPicked] = useState<LinkSelection | undefined>(undefined);

  /** A command sent to one document, carrying the selection across it where it keeps the walk (ADR-0102). */
  const send = useCallback(
    // WHETHER THE VERSION MOVED, handed back: the drawing overlay holds a committed shape until the
    // page redraws with it, and drops it at once when the command was refused.
    async (docId: DocId, command: DispatchableCommand): Promise<boolean> => {
      const moved = await applyCarrying({ client, onApplied: applied, ask, stamp, signatures, carry: setPicked }, docId, command);
      // A LINK MOVED OR SENT ELSEWHERE STAYS SELECTED, read again by its place: `editLink` changes a link and keeps every
      // place on the page, so the place names the same link at the version the read answers. Only the selection the
      // command was composed from is carried; any other is left as it is.
      if (moved && command.kind === 'editLink') {
        const read = await readOnePageLinks(client, docId, command.page);
        const link = read?.links[command.index];
        setLinkPicked((current) =>
          read !== undefined && link !== undefined && current?.page === command.page && current.index === command.index && current.version === command.version
            ? { page: command.page, index: command.index, version: read.version, link }
            : current,
        );
      }
      return moved;
    },
    [applied, ask, client, signatures, stamp],
  );

  /**
   * Sending a command the surface built, through the one dispatcher.
   *
   * `onCommand`'s body without the overlay around it: the nudge commands build a
   * `placeAnnotation` from the selection they can read, and a second route to
   * `document.execute` is the thing `applyDocumentCommand` exists to prevent.
   */
  const dispatch = useCallback(
    (command: DispatchableCommand): void => {
      if (activeId === undefined) return;
      void send(activeId, command);
    },
    [activeId, send],
  );

  /**
   * Exchanging two pages, from the thumbnail strip's Shift+click.
   *
   * `movePage`'s dispatcher one command along, and it goes through
   * `applyDocumentCommand` for that function's own reason: the refusal report,
   * the version move and invariant 18's dialog are four steps this must not
   * have its own copy of.
   */
  const swapPages = useCallback(
    (a: number, b: number): void => {
      if (activeId === undefined) return;
      void applyDocumentCommand(
        { client, onApplied: applied, ask, stamp, signatures, pagePlanning },
        activeId,
        { kind: 'swapPages', a, b },
      );
    },
    [activeId, applied, ask, client, pagePlanning, signatures, stamp],
  );

  /**
   * A page the reader asked to be taken to, cleared once the scroller has.
   *
   * ## Why a REQUEST and not just the current page
   *
   * The scroller reports which page is visible and the commands say which page
   * to go to, and collapsing those into one number makes a loop: the observer
   * sets it, which the scroller reads as an instruction, which moves the
   * observer. Two names, one flowing each way, is the shape that has no loop.
   *
   * Cleared by the scroller rather than by a timer, so a jump to a page that is
   * already visible is still consumed — otherwise the next unrelated render
   * would scroll again.
   */
  const [goTo, setGoTo] = useState<number | undefined>(undefined);

  // THE KEYS A PERSON CHOSE in the shortcuts dialog (ADR-0111), applied when the command registry is built below.
  const chosenShortcuts = useSetting(settings, SHORTCUTS_SETTING);

  // HOW MANY TIMES THE RECENT LIST HAS BEEN EMPTIED FROM SETTINGS — its key, so each empty is a fresh read.
  const [recentReads, setRecentReads] = useState(0);

  /**
   * The open document's own store, which is where the back-stack lives.
   *
   * ## THE FIRST REAL CALLER of `documentStores.ts`, and that is deliberate
   *
   * That module has been correct and unused since it landed: its own header
   * says a page or a selection would be *"state nothing reads — the display-only
   * sin, in a store"*. Navigation reads it, so it stops being an invention, and
   * a per-document lifetime is exactly what a back-stack needs: one that
   * outlived its document would offer to return a reader to page 40 of a file
   * they closed.
   *
   * Keyed on the document rather than kept in a ref, so closing and reopening
   * the same file starts a fresh history — which is what a reader expects and
   * what §6 makes automatic.
   */
  /**
   * The active document's store, read rather than held.
   *
   * ## THE LIFETIME MOVED WITH TABS, and that is the finding this row exists to
   * produce
   *
   * A store used to be opened by an effect keyed on the focused `docId` and
   * dropped by that effect's cleanup — correct while focus and existence were
   * the same event. With tabs they are two: switching away from a document does
   * not close it, and an effect written that way would drop the store of every
   * tab the reader looked away from, taking its history and its zoom with it
   * and re-minting them empty on the way back. The reader would see a
   * back-stack that forgets and a magnification that resets, with nothing in
   * the code saying *close*.
   *
   * So a store's lifetime is now the TAB's, and it is opened and closed by the
   * two callbacks that add and remove one. `get` misses rather than creates —
   * `documentStores.ts` insists on that — so reading here can never mint a
   * store for a document that is gone.
   */
  const store = activeId === undefined ? undefined : stores.get(activeId);

  /**
   * The active document's view state, live.
   *
   * ## WHY THESE THREE MOVED OUT OF `useState` AND INTO THE STORE
   *
   * The page, the magnification and the page count were `useState` here while
   * there was one document, where *the application's page* and *this
   * document's page* are the same sentence. Tabs separate them, and the
   * separation is not cosmetic: a reader on page 40 of one file who looks at
   * another and comes back expects page 40, and a status bar reading
   * "Page 1 of 10" over a two-page document is a wrong statement rather than a
   * stale one.
   *
   * The alternative — keep them here and copy them in and out on every switch —
   * is a restore, and a restore is a mechanism that can be wrong where a
   * position cannot. This is §10.5a's own lesson applied a second time in the
   * same day: put the state where its lifetime is, rather than moving it about
   * correctly.
   *
   * `useSyncExternalStore` rather than a subscription effect, because the
   * subscribe function is the store's own and re-subscribing when the active
   * store changes is exactly what switching tabs must do. With no document the
   * subscribe is a no-op whose unsubscribe is a no-op, and the snapshot is a
   * stable `undefined` — returning a fresh object there would spin React.
   */
  const view = useSyncExternalStore(
    store?.subscribe ?? NO_DOCUMENT_SUBSCRIBE,
    () => store?.getState(),
  );
  const currentPage = view?.page ?? FIRST_PAGE.kernel;
  const pageCount = view?.pageCount;
  // THE ACTIVE DOCUMENT'S HOLDER of released marks in their final look (ADR-0257): handed to its pages, which alone
  // subscribe to it, so a hold never renders the shell (`heldLooks.ts`).
  const heldLooks = activeId === undefined ? undefined : stores.held(activeId);
  // AND ITS PAGE PLAN (ADR-0261), the same way: the surfaces that draw pages alone subscribe.
  const pagePlans = activeId === undefined ? undefined : stores.plans(activeId);
  // A MARK FROM THE SELECTED-TEXT MENU, held in its final look on its page from the click until the page draws it
  // (ADR-0257) — the overlay's own route, `sendHeld`, so the menu and the tool hold one way.
  const placeHeld = useCallback(
    (command: DispatchableCommand, look?: MarkLook): void => {
      if (activeId === undefined) return;
      const page = command.kind === 'addAnnotation' ? command.page : undefined;
      void sendHeld(page === undefined ? undefined : heldLooks, page ?? 0, look, () => send(activeId, command));
    },
    [activeId, heldLooks, send],
  );
  const zoomMode = view?.zoom ?? DEFAULT_ZOOM;
  // THE ORGANIZE GRID (ADR-0104): the canvas shows it while Organize is the rail's section, and the selection
  // counts only then — a page ticked there and left must not redirect a rotate given in the reading view.
  const organizing = useSetting(settings, RIBBON_SECTION_SETTING) === 'organize';
  const selectedPages = organizing ? (view?.selectedPages ?? NO_PAGES) : NO_PAGES;

  /**
   * Releases documents: each tab, its store, and what main holds for it.
   *
   * ## It RELEASES and never asks, and only `requestClose` below calls it
   *
   * Called directly it was the defect of 2026-09-18: a tab's × dropped a document holding
   * unsaved changes with no question. So the asking lives in one place and every route — the
   * ×, Ctrl+W, the window's close, quitting — goes through that place.
   *
   * ## All three, and the third is the one a renderer-only close would miss
   *
   * Dropping the tab and the store leaves `main` holding the canonical image
   * against the capacity ceiling that `at-capacity` reports — so a reader who
   * opened and closed several large files would be refused the next one by a
   * budget spent on documents nothing can reach. `document.close` exists for
   * that, and this is its only caller.
   *
   * ## The neighbour to the LEFT, and it is decided before the list changes
   *
   * Closing the focused tab has to leave the reader somewhere. The nearest surviving
   * tab to its left is what every editor does and what a reader reaches for next; the
   * first tab would send someone closing the fifth of six back to the start.
   * Reading the index from the order before the filter is what makes that
   * expressible: after the filter, the position is gone. The active tab is updated
   * from its CURRENT value, since the close path may have activated another since;
   * the ORDER is the one the close began with, which a modal question keeps still.
   *
   * ## The failure is REPORTED rather than swallowed
   *
   * The channel declares no codes, so the only way this ends badly is
   * `internal` — a defect with an incident id. The tab still goes, because the
   * reader asked for it and leaving it would put a document on screen that
   * this build has already stopped tracking; what must not happen is that the
   * incident goes nowhere.
   */
  const releaseTabs = useCallback(
    async (docIds: readonly DocId[]): Promise<void> => {
      const released = new Set(docIds);
      const order = tabs;
      setTabs((current) => current.filter((tab) => !released.has(tab.docId)));
      // A DOCUMENT CLOSED ON ITS WAY FORWARD is no longer arriving; the one on show stays.
      setArriving((current) => (current !== undefined && released.has(current) ? undefined : current));
      const neighbour = (current: DocId | undefined): DocId | undefined => {
        if (current === undefined || !released.has(current)) return current;
        const at = order.findIndex((tab) => tab.docId === current);
        const left = order
          .slice(0, Math.max(0, at))
          .reverse()
          .find((tab) => !released.has(tab.docId));
        // `undefined` for the LAST tab: there is no document to arrive at.
        return (left ?? order.find((tab) => !released.has(tab.docId)))?.docId;
      };
      setActiveId(neighbour);
      // THE NEIGHBOUR COMES ON SHOW, so it is not parked (ADR-0129's correction of 2026-10-17): read from the same order.
      // Should this render's `activeId` be behind the updater's, the one unparked is kept mounted, which costs memory
      // and never a frame.
      const shownNext = neighbour(activeId);
      if (shownNext !== undefined) unpark(shownNext);

      for (const docId of docIds) {
        stores.close(docId);
        annotationReads.forget(docId);
        const answer = await client['document.close']({ docId });
        if (!answer.ok) void ask(COMMAND_PROBLEM_DIALOG_ID, answer.error);
      }
    },
    [activeId, annotationReads, ask, client, stores, tabs, unpark],
  );

  /**
   * THE ONE CLOSE PATH: every way a document closes goes through here (owner, 2026-09-19).
   *
   * ## Save / Don't save / Cancel, for each document with unsaved changes
   *
   * Each document is asked about in turn, with its tab brought to the front so the question
   * is about something on screen. **Nothing is released until every answer is in**: a Cancel
   * at the third of four documents leaves all four open, which is *Cancel leaves everything
   * open* read for the several-document case. *Save* runs the one save (`saveDocument`) and a
   * save that does not land stops the close — invariant 18's *a failed save never loses work*
   * — with the save's own problem dialog saying why. *Don't save* discards that document only.
   *
   * **One question per document rather than one list**, for quitting with several: each
   * answer can fail on its own (a save refused because another tab holds the file), and a
   * refusal has to be reported against the document it belongs to, on screen, before the next
   * question — a list would need a result per row and a second dialog to explain it.
   *
   * *Save As* for a document with no file is not a branch here because the state does not
   * exist: every document `DocumentService` opens comes from a file, and every import saves
   * before it opens (`document.newFromMarkdown`' shape).
   *
   * ## Main answers "unsaved", inside the document's lane
   *
   * The renderer tracks no dirty flag of its own — that would be a second opinion about what
   * main holds (B3a), and the stale answer is *clean*, which closes without asking.
   * `document-not-open` and `document-closed-here` mean nothing is there to lose; any other failure is read as unsaved,
   * which fails towards a question rather than towards a loss.
   *
   * @returns whether every document named was released — `false` after a Cancel, a dismissed
   *   question or a save that did not land.
   */
  const [closing, setClosing] = useState(false);
  const requestClose = useCallback(
    async (docIds: readonly DocId[]): Promise<boolean> => {
      // ONE AT A TIME: a second close while a question is on screen — the caption's × pressed
      // twice — would ask about the same document twice. State rather than a ref, because this
      // function is handed to a command built during render; the question is asynchronous, so
      // the re-render that carries `true` lands before anyone can press again.
      if (closing) return false;
      setClosing(true);
      try {
        // THE DOCUMENT ON SHOW CLOSING takes its editor, and refused words held there are not in the document, so its
        // unsaved question cannot see them: they are asked about first (ADR-0278), and Keep editing is a Cancel.
        if (activeId !== undefined && docIds.includes(activeId) && editorHoldsWords() && !(await leaveOpenEditor())) return false;
        for (const docId of docIds) {
          const tab = tabs.find((candidate) => candidate.docId === docId);
          if (tab === undefined) continue;
          const answer = await client['document.unsaved']({ docId });
          // NOTHING TO LOSE where no document is there: `main` lost it, or this window already sent its close
          // (`document-closed-here`, ADR-0294), which must read the same, or a document this window closed would be
          // asked about as unsaved.
          let unsaved = answer.ok
            ? answer.value.unsaved
            : answer.error.code !== 'document-not-open' && answer.error.code !== DOCUMENT_CLOSED_HERE;
          // A SAVED DOCUMENT STILL CARRYING MARKS asks about them here (the owner's item N1): the file on disk is the
          // session, so the count is the file's, and closing is the last moment anyone is asked. *Apply* leaves the
          // document unsaved, and the question below then asks whether to keep that. A document with unsaved changes
          // is asked on its *Save* answer instead (`saveAttended`): *Don't save* writes nothing, and the session's count
          // would not be the file's, so no count is claimed for it.
          if (!unsaved) {
            const settled = await settleMarksOf(docId, 'close', () => {
              activate(docId);
            });
            if (!proceeds(settled)) return false;
            unsaved = settled === 'applied';
          }
          if (!unsaved) continue;

          activate(docId);
          const choice = CLOSE_UNSAVED_RESULT.safeParse(
            await ask(CLOSE_UNSAVED_DIALOG_ID, { name: tab.name }),
          );
          // DISMISSED IS CANCEL: the platform's × or Escape must never be the destructive answer.
          if (!choice.success || choice.data === 'cancel') return false;
          // THE SAME TWO CALLBACKS the Save command passes, because this is the same save
          // (B3a): the document is about to close, so the dot and the bar go with it, but a
          // save that landed is still worth confirming — and the toast outlives the tab.
          if (
            choice.data === 'save' &&
            !(await saveAttended({ client, ask, toast, onSaved, warnSignatureBreak, settleMarks }, docId))
          ) {
            return false;
          }
        }
        await releaseTabs(docIds);
        return true;
      } finally {
        setClosing(false);
      }
    },
    [activate, activeId, ask, client, closing, onSaved, releaseTabs, settleMarks, settleMarksOf, tabs, toast, warnSignatureBreak],
  );

  // THE WINDOW'S CLOSE, held by main until this answers (`windowClose.ts`): every open
  // document through the one path, then `window.close`. A Cancel answers nothing and the
  // window stays. ONE FUNCTION for the caption's × and *File › Exit* (ADR-0107), so Exit asks
  // exactly what the × asks and cannot quit past an unsaved document.
  const closeWindow = useCallback(async (): Promise<void> => {
    if (await requestClose(tabs.map((tab) => tab.docId))) {
      await client['window.close']({});
    }
  }, [client, requestClose, tabs]);
  useEffect(() => {
    const stop = subscribe('window.close-requested', () => {
      void closeWindow();
    });
    // AND MAIN IS TOLD THERE IS NOW SOMEBODY TO ASK. A pushed request reaches whoever is
    // listening when it is sent, so until this arrives the gate lets a close through rather than
    // holding the window for an answer that was delivered to nobody (`windowClose.ts`).
    void client['window.closeListening']({});
    return stop;
  }, [client, closeWindow, subscribe]);

  /**
   * The magnification the reader asked for, as a MODE.
   *
   * Held here for the current page's reason: the commands that change it are
   * registered here, and the surface that draws at it is a child. It is
   * deliberately **not** a setting — a zoom that survived a restart would be a
   * preference, and §10.4's settings registry is where a preference goes.
   *
   * **A mode and not a number, because this component cannot resolve a fit** —
   * it has no idea how wide the scroller is, and giving it one would move
   * layout measurement up here to serve two commands. `PageList` resolves it
   * and reports what it resolved to.
   */
  /**
   * The scale actually on screen, which is the mode's number or a fit's answer.
   *
   * The ± commands step from THIS, not from the mode: a reader at fit-width has
   * no number in their mode, and stepping from the last explicit scale would
   * jump to somewhere they cannot see. In the document's store, beside its mode (`DocumentState.shownZoom`).
   */
  const shownZoom = view?.shownZoom ?? 1;
  const showedZoom = useCallback(
    (scale: number): void => {
      store?.getState().showedZoom(scale);
    },
    [store],
  );

  // The three reading aids, live. Read here rather than in the scroller because
  // the scroller takes a `SettingsStore` from nobody — it is handed what it
  // needs, which keeps it testable without a store.
  /**
   * What the navigation commands act through.
   *
   * **The store decides, and this only carries the answer to the scroller.**
   * `back` returns the page it moved to or `undefined` at the start, so the
   * decision of whether there is anywhere to go is made once, in the store,
   * rather than by a caller re-reading the history and reaching its own
   * conclusion (B3a).
   *
   * Stable across renders where the store is, so the registry below is not
   * rebuilt on every page change.
   */
  const navigator = useMemo(
    () => ({
      jumpTo: (page: number): void => {
        store?.getState().jumpTo(page);
        // IN ORGANIZE A ONE-PAGE SELECTION IS THE CURRENT PAGE (item 13a), so the status bar's buttons, the page keys
        // and the side strip move the ticked card with the page they go to. Read at the call, so the navigator stays
        // stable across a section change and the registry is not rebuilt.
        if (settings.get(RIBBON_SECTION_SETTING.id) === 'organize') store?.getState().selectionFollows(page);
        setGoTo(page);
      },
      back: (): void => {
        const target = store?.getState().back();
        if (target !== undefined) setGoTo(target);
      },
      forward: (): void => {
        const target = store?.getState().forward();
        if (target !== undefined) setGoTo(target);
      },
    }),
    [settings, store],
  );

  /**
   * Goes to a page of ANOTHER open document — an *All Open Docs* answer's citation (ADR-0134). That document's own
   * store takes the jump, so its Back returns from it as any jump's does, then it comes to the front and the scroller
   * is asked for the page, exactly as `navigator.jumpTo` asks for one in the document already in front.
   */
  const goToDocument = useCallback(
    (docId: DocId, page: number): void => {
      stores.get(docId)?.getState().jumpTo(page);
      activate(docId);
      setGoTo(page);
    },
    [activate, stores],
  );

  /** The tabs as the assistant needs them: each document's id and the name its tab shows (ADR-0134). */
  const assistantDocuments = useMemo(() => tabs.map(({ docId, name }) => ({ docId, name })), [tabs]);
  // THE OPEN DOCUMENTS' PAGES FOR A DIALOG that shows another document's pages (Merge's page picker): the client and the
  // tabs, by the id the dialog holds as a string, so the body never casts one into a `DocId`.
  const pageSources = useMemo<PageSources>(
    () => ({
      client,
      find: (docId) => {
        const tab = tabs.find((candidate) => candidate.docId === docId);
        return tab === undefined ? undefined : { docId: tab.docId, version: tab.version, byteLength: tab.byteLength };
      },
    }),
    [client, tabs],
  );

  // Stable, so the scroller's consume-the-request effect does not re-run on
  // every parent render and scroll again to a page it has already reached.
  // Declared before `organize`, which hands it to the Organize grid as well.
  const wentTo = useCallback(() => {
    setGoTo(undefined);
  }, []);

  /**
   * The Organize grid's gestures (ADR-0104), `undefined` outside Organize — which is what keeps the reading
   * view on every other section. The selection is the document store's; Delete ASKS FIRST, in the Delete pages
   * dialog with the pages it names, and a Cancel deletes nothing (the owner, 2026-10-05, CR-COR-06). What it
   * confirms is `deletePages` through the one dispatcher, undone like any command.
   */
  const organize = useMemo(() => {
    if (!organizing || store === undefined || activeId === undefined) return undefined;
    return {
      selected: selectedPages,
      onSelect: (pages: readonly number[]) => {
        store.getState().selectPages(pages);
      },
      // THE CARD A PERSON CLICKED IS THE CURRENT PAGE, so the status bar names it and a page command acts on it (item
      // 13a). The store's own page, the one Home reads: there is one current page, not one per view.
      onCurrent: (page: number) => {
        store.getState().viewing(page);
      },
      // FULL PAGE'S SCROLLING moves the current page as Home's does, and a one-page selection with it.
      onViewing: (page: number) => {
        store.getState().viewing(page);
        store.getState().selectionFollows(page);
      },
      // THE NAVIGATOR'S REQUEST, taken by the grid while Organize is the section: Home's scroller is not mounted then,
      // so the request used to wait for it and the grid did not move.
      goTo,
      onWentTo: wentTo,
      onOpen: (page: number) => {
        // TO READ A PAGE IS TO CHOOSE A SECTION THAT READS: the section is the one value the canvas follows.
        navigator.jumpTo(page);
        settings.set(RIBBON_SECTION_SETTING.id, 'home');
      },
      // THE VIEW MODEL'S COUNT, the one the grid draws its cards from: the store's is reported by the reading view's
      // scroller, which a document opened straight into Organize has never mounted.
      onDelete: (pages: readonly number[]) => {
        if (pageCount === undefined) return;
        void askToDeletePages({ client, onApplied: applied, ask, stamp, signatures, pagePlanning }, activeId, pageCount, pages);
      },
    };
  }, [
    activeId,
    applied,
    ask,
    client,
    goTo,
    navigator,
    organizing,
    pageCount,
    pagePlanning,
    selectedPages,
    settings,
    signatures,
    stamp,
    store,
    wentTo,
  ]);

  /**
   * What a command last asked of the assistant (ADR-0088), and the one way to ask it.
   *
   * It opens the right panel on the Assistant tab through the same two settings the style
   * command uses to reveal Properties, so a person who shut the panel sees the answer arrive.
   */
  const [assistantRequest, setAssistantRequest] = useState<AssistantRequest | undefined>(undefined);
  // WHICH REQUEST WAS ACTED ON, here rather than in the panel: the panel unmounts with no document
  // open, and a marker it held reset on remount and replayed the last request.
  const [assistantHandled, setAssistantHandled] = useState<number | undefined>(undefined);
  const askAssistant = useCallback<AskAssistant>(
    (about, next, replyTo) => {
      settings.set(CONTEXT_PANEL_TAB_SETTING.id, 'assistant');
      presence.show('end');
      setAssistantRequest((last) => ({
        serial: (last?.serial ?? 0) + 1,
        about,
        ...(next === undefined ? {} : typeof next === 'string' ? { prompt: next } : { quote: next.quote }),
        ...(replyTo === undefined ? {} : { replyTo }),
      }));
    },
    [presence, settings],
  );

  /**
   * Reveals the assistant and puts the cursor in its composer. The composer mounts with the panel,
   * so focus is taken on the next frame rather than now.
   */
  const openAssistant = useCallback(() => {
    settings.set(CONTEXT_PANEL_TAB_SETTING.id, 'assistant');
    presence.show('end');
    requestAnimationFrame(() => {
      document.querySelector<HTMLTextAreaElement>('[data-assistant-draft]')?.focus();
    });
  }, [presence, settings]);

  // THE READER'S OWN SCROLLING, told to the store so the history has a place to
  // return to. It does NOT push — see `DocumentState.history`.
  const viewed = useCallback(
    (page: number): void => {
      store?.getState().viewing(page);
    },
    [store],
  );

  // The parser's answer, told to the document it is about. Idempotent by value
  // in the store, because the scroller reports on every mount.
  const counted = useCallback(
    (pages: number): void => {
      store?.getState().counted(pages);
    },
    [store],
  );

  /**
   * Whether the command palette is open.
   *
   * App-shell state, so it lives here rather than in a document's store — §6 is
   * explicit that the two do not mix, and a palette that closed when a document
   * did would be a surface with a lifetime it has no reason to have.
   */
  const [palette, setPalette] = useState(false);
  /** How many times *Rate Us* has opened the Store, which answers a review note on screen (ADR-0299). */
  const [storeOpens, setStoreOpens] = useState(0);
  const storeOpened = useCallback(() => {
    setStoreOpens((count) => count + 1);
  }, []);
  const togglePalette = useCallback(() => {
    setPalette((shown) => !shown);
  }, []);
  /**
   * The document AUTOSCROLL was started on, or `undefined` while it is not running (`view.autoscroll`). A document and
   * not a flag, so bringing another tab forward does not start that one moving; it is passed only to the pane of the
   * document it names.
   */
  const [autoscrollOn, setAutoscrollOn] = useState<DocId | undefined>(undefined);
  const toggleAutoscroll = useCallback(() => {
    setAutoscrollOn((running) => (running === undefined ? activeId : undefined));
  }, [activeId]);
  const stopAutoscroll = useCallback(() => {
    setAutoscrollOn(undefined);
  }, []);
  const closePalette = useCallback(() => {
    setPalette(false);
  }, []);

  /**
   * The drawing tool selected, by id, or `undefined` for none.
   *
   * ## App-shell state, and NOT a setting
   *
   * `palette`'s argument on the placement: §6 keeps shell state out of a
   * document's store, and a tool that switched off when a tab did would be a
   * mode with a lifetime it has no reason to have — a reader annotating two
   * documents is annotating, not annotating one of them.
   *
   * It is not a **setting** either, and that is the sharper half. A setting
   * survives a restart, which is right for *show rulers* and wrong here: the
   * application would open in drawing mode, where the first click on a page
   * leaves a rectangle nobody asked for. A tool is a mode a person is in for as
   * long as they are drawing, which is exactly what React state expresses.
   *
   * ## An id, resolved once, rather than the tool
   *
   * The command registry can only carry a string — its `run(context)` takes the
   * application's state and no arguments — so an id is what a command can set.
   * The registry resolves it to the tool here, once, and the scroller is handed
   * the tool itself so nothing below this point knows a registry exists.
   */
  const [toolId, setToolSlot] = useState<string | undefined>(undefined);
  /** How many times a tool has been armed or put down: what lets work that ends later tell a person has chosen since. */
  const [toolChoices] = useState(choiceCounter);
  /**
   * Arms a tool, or puts it down. EVERY WRITER COMES THROUGH HERE, because arming one decides the centre view as well.
   *
   * The section is the one value the centre follows (ADR-0104): Organize shows its grid, every other section the pages.
   * A tool draws on the pages, so a tool armed IN ORGANIZE takes the reader to Home in the same write — the rail and
   * the view change together, where they used to part (the owner's 14a: the grid gave way to the pages under an armed
   * tool while the rail still said Organize, and only the rail brought the grid back). The other half is the section
   * watcher below: choosing Organize puts the tool down.
   */
  const setToolId = useCallback(
    (id: string | undefined): void => {
      const arm = (): void => {
        toolChoices.chosen();
        setToolSlot(id);
        if (id !== undefined && settings.get(RIBBON_SECTION_SETTING.id) === 'organize') settings.set(RIBBON_SECTION_SETTING.id, 'home');
      };
      // A TOOL OUTSIDE EDIT TEXT ENDS ITS EDITOR, so refused words held there are asked about first (ADR-0278). Add text
      // and Edit text keep the editor, and arm at once.
      if (editorHoldsWords() && !isEditTextTool(id)) {
        void leaveOpenEditor().then((go) => {
          if (go) arm();
        });
        return;
      }
      arm();
    },
    [settings, toolChoices],
  );
  const readTool = useMemo(() => readerOf(toolId), [toolId]);
  /**
   * Edit object's filter (ADR-0264 Decision 8): a value BESIDE the tool slot, since the slot answers what a press on the
   * page does — the same for all four filters — and this answers which objects are outlined.
   */
  const [objectFilter, setObjectFilter] = useState<ObjectFilter>('all');
  const readObjectFilter = useMemo(() => readerOf(objectFilter), [objectFilter]);
  const enterObjects = useCallback(
    (filter: ObjectFilter | undefined): void => {
      if (filter === undefined) {
        setToolId(undefined);
        return;
      }
      setObjectFilter(filter);
      setToolId(EDIT_OBJECTS_TOOL_ID);
    },
    [setToolId],
  );
  /** The object Edit object has selected, with the document it is in: a version alone is a number every tab has. */
  const [objectPicked, setObjectPicked] = useState<{ readonly docId: DocId; readonly pick: ObjectPick } | undefined>();
  /**
   * The tool a double click kept on past its one thing drawn (`UiCommand.hold`). It is the tool's id and not a flag, so
   * choosing a different tool is not a kept one, and it is forgotten whenever no tool is on.
   */
  const [keptTool, setKeptTool] = useState<string | undefined>(undefined);
  /** Chooses a tool by one press: not kept, whatever an earlier double click on the same button did. */
  const chooseTool = useCallback(
    (id: string | undefined): void => {
      setKeptTool(undefined);
      setToolId(id);
    },
    [setToolId],
  );
  const holdTool = useCallback(
    (id: string): void => {
      setToolId(id);
      setKeptTool(id);
    },
    [setToolId],
  );
  // CHOOSING ORGANIZE returns to its grid, putting down an earlier tool (including a kept one). Watch the setting's
  // writes rather than only its rendered value: rechoosing the active section must also end a drawing started inside
  // Organize. A tool chosen AFTER that section choice still gets the reader in which to draw. All section projections
  // write this setting, so the rail, menu, palette and Help centre follow one rule. A field tool also ends on leaving
  // Forms, as before; field tools started through the palette elsewhere are kept until another choice ends them.
  useEffect(() => {
    let previous = settings.get(RIBBON_SECTION_SETTING.id);
    return settings.watch([RIBBON_SECTION_SETTING.id], () => {
      const next = settings.get(RIBBON_SECTION_SETTING.id);
      // ORGANIZE'S GRID TAKES THE PANES, and the editor in them, so refused words held there are asked about first
      // (ADR-0278): the section goes back at once, in this write, before anything draws the grid, and is chosen again on
      // Discard. Asked here because every section projection writes this setting.
      if (next === 'organize' && previous !== 'organize' && editorHoldsWords()) {
        const back = previous;
        settings.set(RIBBON_SECTION_SETTING.id, back);
        void leaveOpenEditor().then((go) => {
          if (go) settings.set(RIBBON_SECTION_SETTING.id, 'organize');
        });
        return;
      }
      if (next === 'organize') chooseTool(undefined);
      else if (previous === 'forms' && next !== 'forms') {
        setToolSlot((current) => current !== undefined && isFormFieldTool(current) ? undefined : current);
        setKeptTool((current) => current !== undefined && isFormFieldTool(current) ? undefined : current);
      }
      previous = next;
    });
  }, [chooseTool, settings]);
  // SPLIT VIEW MOVES THE PANE into or out of its halves, which mounts its editor again, so refused words held there are
  // asked about first (ADR-0278), the same way: put back in this write, chosen again on Discard.
  useEffect(() => {
    let previous = settings.get(SPLIT_VIEW_SETTING.id);
    return settings.watch([SPLIT_VIEW_SETTING.id], () => {
      const next = settings.get(SPLIT_VIEW_SETTING.id);
      if (next !== previous && editorHoldsWords()) {
        settings.set(SPLIT_VIEW_SETTING.id, previous);
        void leaveOpenEditor().then((go) => {
          if (go) settings.set(SPLIT_VIEW_SETTING.id, next);
        });
        return;
      }
      previous = next;
    });
  }, [settings]);
  // THE CONTROL THE HELP CENTRE'S *SHOW ME* ASKED THE RIBBON TO RING (ADR-0112), stamped so asking twice rings twice.
  const [showing, setShowing] = useState<{ readonly id: string; readonly stamp: number } | undefined>(undefined);
  /**
   * Reading every annotation in the open document, for the eraser.
   *
   * **A read, not a dispatch**, which is why it is here rather than a second
   * path through `applyDocumentCommand`: the tool has to find out what is under
   * the pointer before it can name it, and the answer carries the version its
   * own handle needs. `AnnotationsPanel` asks the same channel for its own
   * reasons — many readers of one authority is what B3a permits, and neither
   * derives anything the other does.
   *
   * `undefined` covers *no document* and *the read was refused* together,
   * because the tool has nothing different to do with them: both mean there is
   * nothing to erase, and a refusal is reported where every other one is.
   */
  const listAnnotations = useCallback(async () => {
    if (activeId === undefined) return undefined;
    // ALWAYS FROM MAIN, never the layers' read at the version on show: a press made while a write is still in flight
    // is a press on the document that write produced, and main answers this read after it. Taken from the version on
    // show, the Select tool pressed a measurement or a link drawn a moment before and found nothing (the measure and
    // comments walks, 2026-10-22). The answer still refreshes the one reader, so the layers gain from it.
    const answer = await annotationReads.read(activeId, undefined);
    return answer.ok ? { version: answer.value.version, annotations: answer.value.items } : undefined;
  }, [activeId, annotationReads]);
  /**
   * The fields the open document has, for a field tool to ask a name against (`fieldNameCheck.ts`): the whole list, read
   * when a name is about to be asked for. `undefined` when it cannot be read, which is no check and never a refusal.
   */
  const listFields = useCallback(async (): Promise<readonly KnownField[] | undefined> => {
    if (activeId === undefined) return undefined;
    const answer = await readWholeList(
      (from) => client['document.formFields']({ docId: activeId, from }),
      (part) => part.fields,
    );
    return answer.ok ? answer.value.items.map((field) => ({ name: field.name, kind: field.kind, options: field.options })) : undefined;
  }, [activeId, client]);
  /**
   * The selection, if it still describes the document on screen.
   *
   * ## DERIVED rather than cleared, which is `AnnotationsPanel`'s own rule
   *
   * A selection's indices are positions in one walk at one version
   * ([ADR-0041](../../../docs/DECISIONS/0041-an-annotation-is-named-by-its-place-in-a-walk-and-a-version.md)),
   * so a version bump turns them into arithmetic pointing at whatever is now
   * there. Kept, they would draw boxes in the right places over the wrong
   * annotations, and `Delete` would name the wrong ones. The kernel refuses a
   * stale handle so nothing corrupt lands; what it produces is a refusal a
   * person cannot act on, over marks that look selected.
   *
   * An effect that cleared the state on a version change would be a render
   * behind — for one frame the boxes are drawn against the new document — and
   * the panel already rejects that shape for exactly this reason. Comparing the
   * two versions here means a stale selection is never read at all.
   *
   * **And it is scoped to the tool.** Leaving boxes on the page while somebody
   * draws a rectangle shows a selection nothing on screen belongs to; the delete
   * command's shortcut is not tool-scoped, so *nothing is selected* has to be
   * true rather than merely invisible.
   */
  const selection = useMemo(
    () =>
      picked !== undefined && picked.version === open?.version && toolId === SELECT_TOOL_ID
        ? picked
        : undefined,
    [open?.version, picked, toolId],
  );
  /** Where each selected mark was last sent while a move of it is being written (`placesAhead`), by document, page and mark. */
  const marksAhead = useMemo(() => placesAhead<NonNullable<typeof selection>['items'][number]['rect']>(), []);
  // EACH MARK WHERE IT WAS LAST SENT while a move of it is being written: what a nudge starts from, as for fields.
  const readSelection = useCallback(
    () =>
      selection === undefined || activeId === undefined
        ? selection
        : {
            ...selection,
            items: selection.items.map((item) => {
              const ahead = marksAhead.ahead(`${activeId}:${String(selection.page)}:${String(item.index)}`);
              return ahead === undefined ? item : { ...item, rect: ahead };
            }),
          },
    [activeId, marksAhead, selection],
  );
  /** A selection command's dispatch, a mark's move recorded as its place ahead until the send settles. */
  const placeMarks = useCallback(
    (command: DispatchableCommand): void => {
      if (activeId === undefined) return;
      const settled = send(activeId, command);
      if (command.kind !== 'placeAnnotation') return;
      // NO VERSION: a mark's selection is carried with its walk read (`applyCarrying`), so the first rule alone holds.
      const unversioned = settled.then(() => undefined);
      for (const placement of command.placements) {
        marksAhead.sent(`${activeId}:${String(command.page)}:${String(placement.index)}`, placement.rect, unversioned);
      }
    },
    [activeId, marksAhead, send],
  );
  /** The picked link while it names this version and the select tool is on: `selection`'s rule, for its reasons. */
  const linkSelection = useMemo(
    () =>
      linkPicked !== undefined && linkPicked.version === open?.version && toolId === SELECT_TOOL_ID ? linkPicked : undefined,
    [linkPicked, open?.version, toolId],
  );
  const readLinkSelection = useMemo(() => readerOf(linkSelection), [linkSelection]);
  const openDocId = open?.docId;

  /**
   * Edit object's selected object as the page shows it (ADR-0264 Decision 8): in the document on show, at its version,
   * while the mode is on, and only once the page's read describes it as it is now (`settled`) — a pick carried across an
   * edit still holds the box it had before it, and a command built from that box names a place the object has left.
   *
   * AND ONLY WHILE THE FILTER OUTLINES IT: a shape picked under Edit all objects is not on screen under Edit images.
   * Derived here rather than cleared when the filter changes, so no path that changes the filter can leave it standing.
   */
  const objectSelection = useMemo(
    () =>
      objectPicked !== undefined &&
      objectPicked.docId === openDocId &&
      objectPicked.pick.version === openVersion &&
      settled(objectPicked.pick) &&
      toolId === EDIT_OBJECTS_TOOL_ID &&
      shownBy(objectFilter, objectPicked.pick.object)
        ? objectPicked.pick
        : undefined,
    [objectFilter, objectPicked, openDocId, openVersion, toolId],
  );
  const readObjectSelection = useMemo(() => readerOf(objectSelection), [objectSelection]);

  /**
   * Sends a command built from the selected object, and carries the selection across it where it keeps the object's
   * place in its walk (`carryPick`). Where the object was lifted, its final look is held on its page from the release
   * until the page draws the result (ADR-0257, `sendHeld`), and let go at once if the command is refused. A refused
   * command leaves the selection as it was, since the document did not move.
   */
  const sendObject = useCallback(
    async (docId: DocId, command: DispatchableCommand, held?: HeldEdit): Promise<void> => {
      const answer: { produced?: DocVersion; sentAt?: DocVersion } = {};
      const page = 'page' in command ? command.page : 0;
      const moved = await sendHeld(
        held === undefined ? undefined : heldLooks,
        page,
        held?.look,
        () =>
          applyDocumentCommand(
            {
              client,
              onApplied: (outcome) => {
                answer.produced = outcome.version;
                applied(outcome);
              },
              ask,
              stamp,
              signatures,
            },
            docId,
            command,
            {
              // CARRIED FROM WHERE IT WAS SENT, which the command lane may have moved on from where it was composed.
              sentAt: (version) => {
                answer.sentAt = version;
              },
            },
          ),
        afterNextPaint,
        held?.dropped,
      );
      const { produced, sentAt } = answer;
      if (!moved || produced === undefined) return;
      setObjectPicked((current) => {
        if (current?.docId !== docId) return current;
        const pick = carryPick(current.pick, command, produced, sentAt);
        return pick === undefined ? undefined : { docId, pick };
      });
    },
    [applied, ask, client, heldLooks, signatures, stamp],
  );

  /** Recolours the selected object from the Properties tab: a shape's fill, or every word of a text block. */
  const recolourObject = useCallback(
    (colour: ObjectColour): void => {
      if (activeId === undefined || objectSelection === undefined) return;
      const command = recolourCommand(objectSelection, colour);
      if (command !== undefined) void sendObject(activeId, command);
    },
    [activeId, objectSelection, sendObject],
  );

  /** What Delete, Properties and Arrange read of the selected object, and how they send what they build. */
  const objectDeps = useMemo(
    () => ({
      picked: readObjectSelection,
      onRemove: (pick: ObjectPick): void => {
        if (activeId !== undefined) void sendObject(activeId, removeCommand(pick));
      },
      onArrange: (command: DispatchableCommand): void => {
        if (activeId !== undefined) void sendObject(activeId, command);
      },
    }),
    [activeId, readObjectSelection, sendObject],
  );
  const readLinks = useCallback(
    (page: number) => (openDocId === undefined ? Promise.resolve(undefined) : readOnePageLinks(client, openDocId, page)),
    [client, openDocId],
  );
  // THE FONTS A SELECTED TEXT BOX'S PICKER OFFERS (K2), the same held list the editor's picker reads, asked the first
  // time a mark with words is selected.
  const markFontList = useFontList(client, selection?.items.some((item) => item.typed !== undefined) ?? false);

  /**
   * *EDIT FIELDS* (ADR-0226 Decision 7): the selected fields with their places and kinds, only while the mode is on, so
   * Delete, the arrows and the clipboard verbs never take a key for a selection the Fields list made while filling.
   */
  const inFieldDesign = toolId === EDIT_FIELDS_TOOL_ID;
  useEffect(() => {
    fieldDesignOn.current = inFieldDesign;
  }, [inFieldDesign]);
  const selectedPlaced = useMemo((): readonly (PlacedField & { readonly kind: FormFieldKind })[] => {
    const byKey = new Map(selectionFields.map((field) => [fieldKey(field.page, field.index), field]));
    return selectedHandles.flatMap((field) => {
      const listed = byKey.get(fieldKey(field.page, field.index));
      return listed?.rect === null || listed?.rect === undefined ? [] : [{ field, rect: listed.rect, kind: listed.kind }];
    });
  }, [selectionFields, selectedHandles]);
  const designedFields = inFieldDesign ? selectedPlaced : NO_PLACED;
  /**
   * What the field commands act on: the selection while *Edit fields* is on, AND while the Fields list has the focus
   * (the owner's D2: Delete and the right-click menu there). Read from the focus when a command asks, as the Edit
   * menu reads a focused text field, so a selection the list made is never deleted by a Delete pressed on the page.
   */
  const readDesignedFields = useCallback(
    // EACH WHERE IT WAS LAST SENT while a move of it is being written (`placesAhead`): what a nudge starts from.
    () => (inFieldDesign || document.activeElement?.closest('.m-forms-panel') != null ? selectedPlaced.map(aheadOfRead) : NO_PLACED),
    [aheadOfRead, inFieldDesign, selectedPlaced],
  );
  /** A field's properties, in the Properties tab, shown even where the panel is a sheet. */
  const showFieldProperties = useCallback((): void => {
    settings.set(CONTEXT_PANEL_TAB_SETTING.id, 'properties');
    presence.show('end');
  }, [presence, settings]);
  /**
   * THE FIELDS A GESTURE IS ABOUT TO ADD, selected once the list read at the version it produced holds them: the keys the
   * form had before, so what is new is what was not there. A copy and a new widget are appended to their page's walk, so
   * every key that was there still names the same field.
   */
  const [newFieldsFrom, setNewFieldsFrom] = useState<{ readonly docId: DocId; readonly before: ReadonlySet<string> } | undefined>();
  // TAKEN WHILE RENDERING, React's form for state that follows another: the list at the new version holds them.
  const freshFields =
    newFieldsFrom === undefined || newFieldsFrom.docId !== activeId || openVersion === undefined
      ? []
      : formFieldList.fields.filter((field) => !newFieldsFrom.before.has(fieldKey(field.page, field.index)));
  if (freshFields.length > 0 && openVersion !== undefined) {
    const keys = freshFields.map((field) => fieldKey(field.page, field.index));
    setFieldSelection({ version: openVersion, keys, anchor: keys[0] });
    setNewFieldsFrom(undefined);
  }
  const expectNewFields = useCallback((): void => {
    if (activeId === undefined) return;
    setNewFieldsFrom({ docId: activeId, before: new Set(formFieldList.fields.map((field) => fieldKey(field.page, field.index))) });
  }, [activeId, formFieldList.fields]);
  /**
   * Several field commands IN TURN, each at the version the one before produced: a copy and a delete name a field by its
   * place in a walk at a version, so they cannot share one. Stops at the first that does not land.
   */
  const sendFieldCommandsInTurn = useCallback(
    async (builds: readonly ((version: DocVersion) => DispatchableCommand)[]): Promise<void> => {
      if (activeId === undefined || openVersion === undefined) return;
      let version = openVersion;
      for (const build of builds) {
        const held: { produced?: DocVersion } = {};
        const landed = await applyDocumentCommand(
          {
            client,
            onApplied: (answer) => {
              held.produced = answer.version;
              applied(answer);
            },
            ask,
            stamp,
            signatures,
          },
          activeId,
          build(version),
        );
        if (!landed || held.produced === undefined) return;
        version = held.produced;
      }
    },
    [activeId, applied, ask, client, openVersion, signatures, stamp],
  );
  /** Copies of the given fields a little below and to the right of each (ADR-0226 Decision 8), the copies selected. */
  const copyFieldsBeside = useCallback(
    (fields: readonly PlacedField[]): void => {
      expectNewFields();
      void sendFieldCommandsInTurn(
        fields.map((each) => (version: DocVersion): DispatchableCommand => ({
          kind: 'duplicateFormField',
          field: each.field,
          to: { kind: 'place', page: each.field.page, rect: besideRect(each.rect) },
          version,
        })),
      );
    },
    [expectNewFields, sendFieldCommandsInTurn],
  );
  /** The fields *Copy* holds, in the document they were copied from: a copy is a new field of that form, never another's. */
  const [fieldClipboard, setFieldClipboard] = useState<{ readonly docId: DocId; readonly fields: readonly PlacedField[] } | undefined>();
  const fieldSelectionDeps = useMemo(
    () => ({
      selected: readDesignedFields,
      onDelete: async (fields: readonly PlacedField[]): Promise<void> => {
        // SEVERAL ARE ASKED ABOUT FIRST (the owner's D2); one goes at once, and Undo brings it back.
        if (fields.length > 1 && !DELETE_FIELDS_RESULT.safeParse(await ask(DELETE_FIELDS_DIALOG_ID, { count: fields.length })).success) {
          return;
        }
        // ONE COMMAND PER PAGE, the writer's shape (`deleteFormFields` names one page's walk), sent in turn.
        const pages = [...new Set(fields.map((each) => each.field.page))];
        await sendFieldCommandsInTurn(
          pages.map((page) => (version: DocVersion): DispatchableCommand => ({
            kind: 'deleteFormFields',
            page,
            indices: fields.filter((each) => each.field.page === page).map((each) => each.field.index),
            version,
          })),
        );
      },
      onPlace: placeFields,
    }),
    [ask, placeFields, readDesignedFields, sendFieldCommandsInTurn],
  );
  const fieldDesign = useMemo(
    () =>
      fieldDesignCommands({
        selected: readDesignedFields,
        copy: (fields) => {
          if (activeId !== undefined) setFieldClipboard({ docId: activeId, fields });
        },
        canPaste: () => inFieldDesign && fieldClipboard !== undefined && fieldClipboard.docId === activeId,
        paste: () => {
          if (fieldClipboard !== undefined && fieldClipboard.docId === activeId) copyFieldsBeside(fieldClipboard.fields);
        },
        duplicate: copyFieldsBeside,
        settings,
        presence,
      }),
    [activeId, copyFieldsBeside, fieldClipboard, inFieldDesign, presence, readDesignedFields, settings],
  );
  /**
   * *Tab order* by clicking (ADR-0226 Decision 15): the fields clicked so far, for one document at one version. A version
   * that moves under it ends it, since the clicks name places in a walk that has changed.
   */
  const [tabOrdering, setTabOrdering] = useState<
    { readonly docId: DocId; readonly version: DocVersion; readonly picked: readonly string[] } | undefined
  >(undefined);
  const orderByClicking = useCallback((docId: DocId, version: DocVersion): void => {
    setToolId(undefined);
    setTabOrdering({ docId, version, picked: [] });
  }, [setToolId]);
  const tabOrderLive = tabOrdering !== undefined && tabOrdering.docId === activeId && tabOrdering.version === openVersion;
  const tabOrderEditing = useMemo<PageListProps['editing']>(() => {
    if (!tabOrderLive) return undefined;
    return {
      mode: 'tab-order',
      picked: tabOrdering.picked,
      onPick: (page, index) => {
        const key = fieldKey(page, index);
        // A SECOND CLICK TAKES IT OUT, so a wrong click is undone where it was made.
        setTabOrdering((held) =>
          held === undefined
            ? undefined
            : { ...held, picked: held.picked.includes(key) ? held.picked.filter((each) => each !== key) : [...held.picked, key] },
        );
      },
    };
  }, [tabOrderLive, tabOrdering]);
  // ESCAPE PUTS IT DOWN, setting nothing, as Escape leaves every mode; only while it is on, so it takes no key from others.
  useEffect(() => {
    if (!tabOrderLive) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || (event.target instanceof Element && event.target.closest('[role="dialog"]') !== null)) return;
      setTabOrdering(undefined);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [tabOrderLive]);
  /** Sends the clicked order as one `setTabOrder`, its handles read from the list the numbers were drawn from. */
  const setClickedOrder = useCallback((): void => {
    if (!tabOrderLive) return;
    const given = tabOrdering.picked.flatMap((key) => {
      const field = fieldsInOrder.find((each) => fieldKey(each.page, each.index) === key);
      return field === undefined ? [] : [{ page: field.page, index: field.index, name: field.name }];
    });
    setTabOrdering(undefined);
    if (given.length === 0) return;
    const command = { kind: 'setTabOrder', pages: 'all', order: { given }, version: tabOrdering.version } as const;
    void (async () => {
      // SAID ONLY ONCE IT LANDED: a refusal says its own sentence, and a toast before it would say both.
      if (await applyDocumentCommand({ client, onApplied: applied, ask, stamp, signatures }, tabOrdering.docId, command)) {
        confirmDone({ toast }, TOAST_TAB_ORDER_GIVEN);
      }
    })();
  }, [applied, ask, client, fieldsInOrder, signatures, stamp, tabOrderLive, tabOrdering, toast]);
  /** *Edit fields* as the page list draws it, or `undefined` while the mode is off: the slot's third value. */
  const fieldEditing = useMemo<PageListProps['editing']>(() => {
    if (!inFieldDesign || openVersion === undefined) return undefined;
    const version = openVersion;
    const ordered = fieldsInOrder.map((field) => fieldKey(field.page, field.index));
    const handleOf = (page: number, index: number): FormFieldHandle | undefined => {
      const listed = fieldsInOrder.find((field) => field.page === page && field.index === index);
      return listed === undefined ? undefined : { page, index, name: listed.name };
    };
    return {
      mode: 'fields',
      onSelect: (page, index, mode) => {
        selectField(page, index, mode, ordered);
      },
      onMarquee: (page, indices, adding) => {
        const swept = indices.map((index) => fieldKey(page, index));
        setFieldSelection((current) => {
          const held = adding ? liveKeys(current, version) : [];
          const keys = [...held, ...swept.filter((key) => !held.includes(key))];
          return keys.length === 0 ? undefined : { version, keys, anchor: swept[0] ?? current?.anchor };
        });
      },
      onClear: () => {
        setFieldSelection(undefined);
      },
      onPlace: (page, placements) => {
        placeFields(
          placements.flatMap((placement) => {
            const field = handleOf(page, placement.index);
            return field === undefined ? [] : [{ field, rect: placement.rect }];
          }),
        );
      },
    };
  }, [fieldsInOrder, inFieldDesign, openVersion, placeFields, selectField]);

  /**
   * *Edit › Select all* on the page (ADR-0107): how many marks each page draws, from the layers' own read, so the item
   * is disabled on a page with none rather than a control that selects nothing — a THIRD reader of
   * `document.annotations`, which `usePageAnnotations`' header allows: one answer, several surfaces.
   */
  //
  // NOT BEFORE THE DOCUMENT'S FIRST FRAME: every read of a document waits in main's one lane, and asked at open this
  // one was queued ahead of the rotation the first page cannot draw without (the first-open case, `firstOpen.pw.ts`).
  // Until then the item is disabled, which is true: the page area is still opening.
  const [framed, setFramed] = useState<ReadonlySet<DocId>>(new Set());
  const markFramed = useCallback((docId: DocId): void => {
    setFramed((current) => (current.has(docId) ? current : new Set(current).add(docId)));
  }, []);
  const pageMarks = usePageAnnotations(open !== undefined && framed.has(open.docId) ? client : undefined, open?.docId, open?.version);
  const marksOn = useCallback(
    (page: number): number => (pageMarks.get(page) ?? []).filter((mark) => mark.rect !== null).length,
    [pageMarks],
  );
  const selectAllOn = useCallback(
    async (page: number): Promise<void> => {
      const walk = await listAnnotations();
      const all = walk === undefined ? undefined : selectionOfPage(walk, page);
      if (all === undefined) return;
      // A SELECTION EXISTS ONLY WHILE THE SELECT TOOL IS ON, so it comes on with it.
      setToolId(SELECT_TOOL_ID);
      setPicked(all);
    },
    [listAnnotations, setToolId],
  );
  /**
   * The text field that has the focus, or had it when the menu bar took it — what the Edit menu's verbs act on first
   * (`typingFocus.ts`). ONE tracker per mount, created once; the effect only starts and stops its listening, so nothing
   * the shell holds is reassigned, and a menu drawn during render asks it a question rather than reading a ref.
   */
  const [typingFocus] = useState<TypingFocus>(() =>
    createTypingFocus((element) => element.closest('.m-menu-bar, [role="menu"]') !== null),
  );
  useEffect(() => {
    typingFocus.start(document);
    return (): void => {
      typingFocus.stop();
    };
  }, [typingFocus]);
  const focusedField = typingFocus.field;
  /**
   * Which document is ON SHOW, for a command that also receives a different one.
   *
   * `readSelection`'s shape and its reason. Inside the tab menu a command's
   * `context.docId` is the tab that was right-clicked, so *the document on show*
   * is a second fact the context cannot carry — and a closure over `activeId`
   * built inside the registry's `useMemo` would answer with whichever tab was
   * focused when that memo last ran.
   */
  const readActiveId = useMemo(() => readerOf(activeId), [activeId]);

  // THE ONE REQUEST FOR WORDS TYPED ON A PAGE (ADR-0154), and the means to make one: `usePageWriting` has the rules —
  // a request belongs to its document, and only a second request finishes the first.
  const { write, writings } = usePageWriting(activeId, tabs);
  /**
   * How many marks main's clipboard holds, as the last copy reported it — the COUNT and never the
   * marks, which stay in main because a paste is a command the renderer may not send.
   *
   * App state and not a setting, for `sideBySide`'s reason: main's clipboard is empty at every
   * start, so a count that survived a restart would show *Paste* over nothing. Application-wide
   * rather than per document, which is what lets a copy in one tab be pasted into another.
   */
  const [copiedCount, setCopiedCount] = useState(0);
  const readHasCopied = useCallback(() => copiedCount > 0, [copiedCount]);

  /**
   * What a new annotation is drawn in — the four editing settings, resolved.
   *
   * ## Resolved HERE and not in each tool
   *
   * Twelve tools reading four settings would be twelve implementations of *what
   * colour is a new mark*, agreeing today. This is the one answer, and the tool
   * registry is rebuilt when it moves — fourteen entries in a `Map`, which is
   * what the memo below already costs when the selection changes.
   *
   * `'auto'` is unpacked here for the same reason: the tri-state has one reader,
   * and a tool asks for a colour by handing over the one it would use itself.
   */
  const styleColour = useSetting(settings, ANNOTATION_COLOUR_SETTING);
  // §10.3'S CHROME MODE, read here because the surface is marked with it.
  const layoutMode = useSetting(settings, LAYOUT_MODE_SETTING);

  // THE LIMIT ON PAGE PIXELS (ADR-0247), from the Memory for pages setting and, for Automatic, the computer's physical
  // memory, which `app.info` answers below. Set on the ledger as it changes; until memory is known Automatic sets none.
  const [physicalMemory, setPhysicalMemory] = useState<number | undefined>(undefined);
  const pageMemory = useSetting(settings, PAGE_MEMORY_SETTING);
  useEffect(() => {
    setPixelLimit(pageMemoryLimit(pageMemory, physicalMemory));
  }, [pageMemory, physicalMemory]);

  // THE RUNNING BUILD'S VERSION, for the start screen's footer (§10.3). Asked once per client.
  const [appVersion, setAppVersion] = useState<string | undefined>(undefined);
  useEffect(() => {
    // `RecentFiles`' shape: a flag read inside the answer's callback, and a rejection handled rather than thrown —
    // `createClient`'s methods are `async`, so even a transport that throws arrives here as a rejection.
    let cancelled = false;
    client['app.info']({}).then(
      (answer) => {
        if (cancelled || !answer.ok) return;
        setAppVersion(answer.value.version);
        setUserName(answer.value.userName);
        setCloudProviders(answer.value.cloudProviders);
        setMediaFoundation(answer.value.mediaFoundation);
        if (answer.value.regionalLocale !== '') setRegionalLocale(answer.value.regionalLocale);
        if (answer.value.physicalMemory > 0) setPhysicalMemory(answer.value.physicalMemory);
      },
      () => {
        // SWALLOWED ON PURPOSE: a version that cannot be read leaves the footer without its version line, which
        // `StartFooter` draws as no line at all. Nothing else reads it, and an error on the first screen a reader sees
        // over a courtesy line would be worse than the line's absence.
      },
    );
    return (): void => {
      cancelled = true;
    };
  }, [client]);

  // WHAT THIS START'S UPDATE CHECK FOUND (ADR-0110), asked once per client after the first paint — so the check main
  // runs on this ask is never on the startup path. The title bar's indicator reads it through its command's `when`.
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | undefined>(undefined);
  const readUpdateStatus = useMemo(() => readerOf(updateStatus), [updateStatus]);
  useEffect(() => {
    let cancelled = false;
    client['app.updateStatus']({}).then(
      (answer) => {
        if (cancelled || !answer.ok) return;
        setUpdateStatus(answer.value.status);
      },
      () => {
        // NO ANSWER IS NO INDICATOR: the check is a courtesy, and main has already logged why it found nothing.
      },
    );
    return (): void => {
      cancelled = true;
    };
  }, [client]);
  // THE SECURITY NOTICE, offered once per mount when main found an unacknowledged security release. A notice whose
  // acknowledgement main did not record simply returns at the next start — its own outcome for a dismissal — so a
  // failed call has nothing further to do here.
  const securityNoticeOffered = useRef(false);
  useEffect(() => {
    if (updateStatus === undefined || securityNoticeOffered.current) return;
    securityNoticeOffered.current = true;
    offerSecurityNotice({ client, ask }, updateStatus).catch(() => undefined);
  }, [ask, client, updateStatus]);
  const styleOpacity = useSetting(settings, ANNOTATION_OPACITY_SETTING);
  const styleLineWidth = useSetting(settings, ANNOTATION_LINE_WIDTH_SETTING);
  const styleFontSize = useSetting(settings, ANNOTATION_FONT_SIZE_SETTING);
  const styleFont = useSetting(settings, ANNOTATION_FONT_SETTING);
  const styleDirection = useSetting(settings, TEXT_DIRECTION_SETTING);
  const styleLook = useSetting(settings, TEXT_BOX_LOOK_SETTING);
  const styleCaretSize = useSetting(settings, CARET_SIZE_SETTING);
  // THE RESOLUTION IS `styleFrom`'s, where its cases are — a stored value it cannot
  // read, `'auto'` among them, hands each tool its own colour.
  const style = useMemo<AnnotationStyle>(
    () =>
      styleFrom({
        colour: styleColour,
        opacity: styleOpacity,
        lineWidth: styleLineWidth,
        fontSize: styleFontSize,
        // THE STORED FAMILY'S FACE, by the contract's one table (K4), for a standard family. Any other is sent by name
        // and the kernel takes its `/DA` class from the face itself (K2), so this class is only the typing box's fallback.
        font: annotationFontOf(styleFont) ?? 'sans',
        family: styleFont,
        direction: styleDirection,
        look: styleLook,
        caretSize: styleCaretSize,
      }),
    [styleCaretSize, styleColour, styleDirection, styleFont, styleFontSize, styleLineWidth, styleLook, styleOpacity],
  );

  /**
   * Each drawn page's visible box in PDF user space, for the document on screen — what the page
   * list reported. Replaced per document, because a box belongs to one document's page.
   */
  const pageBoxes = useRef<{ docId: DocId | undefined; boxes: Map<number, readonly [number, number, number, number]> }>({
    docId: undefined,
    boxes: new Map(),
  });
  const pageBoxed = useCallback(
    (page: number, crop: readonly [number, number, number, number]): void => {
      if (pageBoxes.current.docId !== activeId) pageBoxes.current = { docId: activeId, boxes: new Map() };
      pageBoxes.current.boxes.set(page, crop);
    },
    [activeId],
  );

  /**
   * What a spelling review needs (ADR-0156): the bag every document command is sent with, and the drawn pages' boxes
   * the page list reported, through which a word's point is converted. A box is answered only for the document it was
   * reported for.
   */
  const spellingDeps = useMemo<SpellingDeps>(
    () => ({
      client,
      settings,
      commands: { client, onApplied: applied, ask, stamp, signatures },
      cropOf: (docId, page) => (pageBoxes.current.docId === docId ? pageBoxes.current.boxes.get(page) : undefined),
    }),
    [applied, ask, client, settings, signatures, stamp],
  );

  /** Spell check: the Spelling tab, shown, and a review of the document started (ADR-0156 Decision 1). */
  const startSpelling = useCallback(
    (docId: DocId, pages: number): void => {
      settings.set(CONTEXT_PANEL_TAB_SETTING.id, 'spelling');
      presence.show('end');
      const held = stores.get(docId);
      if (held !== undefined) void startReview(spellingDeps, held, pages);
    },
    [presence, settings, spellingDeps, stores],
  );

  /** What the accessibility tools' reads need: the client, and nothing the document's own commands do. */
  const accessibilityDeps = useMemo(() => ({ client }), [client]);
  /**
   * Accessibility check: the document panel's Accessibility tab, shown at its check view, and the check run (ADR-0265).
   * Through the panel setting, the one writer of which panel shows, so no other tab is displaced.
   */
  const showAccessibilityCheck = useCallback(
    (docId: DocId): void => {
      showDocumentPanel({ settings, presence }, 'accessibility');
      const held = stores.get(docId);
      if (held === undefined) return;
      openAccessibilityTool(held, 'check');
      void runAccessibilityCheck(accessibilityDeps, held);
    },
    [accessibilityDeps, presence, settings, stores],
  );
  /** Reading order: the Accessibility tab at its reading-order view, which reads the page the person is on. */
  const showReadingOrder = useCallback(
    (docId: DocId): void => {
      showDocumentPanel({ settings, presence }, 'accessibility');
      const held = stores.get(docId);
      if (held !== undefined) openAccessibilityTool(held, 'order');
    },
    [presence, settings, stores],
  );
  /**
   * The place a view marked, drawn on its page and shown (ADR-0183). Only while the Accessibility tab is the panel on
   * show (ADR-0265, ADR-0189 Decision 3), so the page carries no mark for a surface nobody can see — Spelling's rule for
   * its word. The page is taken to the mark on each choice, keyed on the choice's own `arrival`: choosing the same place
   * again, after scrolling away, takes the reader back to it.
   */
  const accessibilityView = useAccessibilityView(store);
  const panelOnShow = useSetting(settings, DOCUMENT_PANEL_SETTING);
  const panelOpen = useSetting(settings, DOCUMENT_PANEL_OPEN_SETTING);
  const marked = panelOpen && panelOnShow === 'accessibility' ? accessibilityView?.marked : undefined;
  // THE BARCODE LIST'S MARK (item 5.2): the place of the barcode a row was pressed for, drawn through the same spotlight as
  // the accessibility tools' places and taken away when the list closes (`readBarcodesCommand`). `arrival` changes on every
  // press, so pressing the same row again after scrolling away takes the reader back to it.
  const [barcodeMark, setBarcodeMark] = useState<{ readonly spot: Spot; readonly arrival: number } | undefined>(undefined);
  const markBarcode = useCallback((spot: Spot | undefined) => {
    setBarcodeMark((held) => (spot === undefined ? undefined : { spot, arrival: (held?.arrival ?? 0) + 1 }));
  }, []);
  // DETECT'S PROPOSALS (the owner's F2): every place the review lists, marked on its page through the same spotlight while
  // the review is open, and taken away when it closes (`detectFlatFieldsCommand`).
  const [proposalMarks, setProposalMarks] = useState<readonly Spot[] | undefined>(undefined);
  const markPlaces = useCallback((spots: readonly Spot[] | undefined) => {
    setProposalMarks(spots);
  }, []);
  const spotlights = useMemo<ReadonlyMap<number, readonly Spot[]> | undefined>(() => {
    const spots = [marked?.spot, barcodeMark?.spot, ...(proposalMarks ?? [])].filter(
      (spot): spot is Spot => spot !== undefined,
    );
    if (spots.length === 0) return undefined;
    const byPage = new Map<number, Spot[]>();
    for (const spot of spots) byPage.set(spot.page, [...(byPage.get(spot.page) ?? []), spot]);
    return byPage;
  }, [barcodeMark, marked, proposalMarks]);
  const markedArrival = marked?.arrival;
  const markedPage = marked?.spot.page;
  useEffect(() => {
    if (markedArrival !== undefined && markedPage !== undefined) navigator.jumpTo(markedPage);
  }, [markedArrival, markedPage, navigator]);
  const barcodeArrival = barcodeMark?.arrival;
  const barcodePage = barcodeMark?.spot.page;
  useEffect(() => {
    if (barcodeArrival !== undefined && barcodePage !== undefined) navigator.jumpTo(barcodePage);
  }, [barcodeArrival, barcodePage, navigator]);

  /**
   * The review's word, painted on the page through the find highlight (ADR-0156's 2026-10-04 correction): the word as
   * the query, exactly as written and whole, and the occurrence as the active match, by the text layer line and
   * offset the review read it at. Only while the Spelling tab is the one shown, so the find bar's own matches come back
   * when a person goes elsewhere.
   */
  const spellingReview = useSpellingReview(store);
  const contextTab = useSetting(settings, CONTEXT_PANEL_TAB_SETTING);
  const spellingWord =
    contextTab === 'spelling' && spellingReview?.phase === 'reviewing' ? spellingReview.current : undefined;
  const spellingHighlight = useMemo<SearchHighlight | undefined>(() => {
    if (spellingWord?.place.kind !== 'text') return undefined;
    const { page, line, offset } = spellingWord.place;
    return {
      query: spellingWord.word,
      options: { caseSensitive: true, wholeWord: true, normalise: 'none' },
      active: { page, line, offset },
    };
  }, [spellingWord]);
  // THE PAGE THE WORD IS ON, shown when the review reaches a word on another page. Keyed on the page alone, so a word
  // further down the same page does not pull the view back to its top, and a reader who scrolled away is not followed.
  const spellingPage = spellingWord?.place.page;
  useEffect(() => {
    if (spellingPage !== undefined) navigator.jumpTo(spellingPage);
  }, [navigator, spellingPage]);

  /**
   * The assistant's *Add as note*: the answer as a sticky note on the page the reader is on, in the
   * page's top-right corner — the margin a note icon is looked for in, and inside the visible box
   * the page list drew, so it is never off the page. The note is an ordinary command: undoable, and
   * saved with the document.
   */
  const noteFromAnswer = useCallback(
    (text: string): boolean => {
      if (activeId === undefined || pageBoxes.current.docId !== activeId) return false;
      const crop = pageBoxes.current.boxes.get(currentPage);
      if (crop === undefined) return false;
      const [, , x1, y1] = crop;
      dispatch(stickyNoteCommand(currentPage, { x: x1 - NOTE_MARGIN, y: y1 - NOTE_MARGIN }, text, style));
      return true;
    },
    [activeId, currentPage, dispatch, style],
  );

  /**
   * What one PDF point measures on this drawing.
   *
   * Two settings and one payload field, joined here rather than in the tool: the
   * measurement tools take a calibration the way every other tool takes a style,
   * and a tool reading the settings store itself would be the second reader of a
   * value this component already owns.
   */
  const scaleRatio = useSetting(settings, MEASURE_RATIO_SETTING);
  const scaleUnit = useSetting(settings, MEASURE_UNIT_SETTING);
  const imagePages = useSetting(settings, IMAGE_PAGES_SETTING);
  // THE KIND OF FACE EDIT TEXT DRAWS A LETTER IN where the document's own font has none (ADR-0271 section 3).
  const fallbackFace = useSetting(settings, FALLBACK_FACE_SETTING);
  // THE REGION TOOL'S LANGUAGES, read here because this is where settings are read
  // and handed to the registries. The OCR dialog opens on this value and offers the
  // provisioned list; the tool has no dialog and reads it.
  const ocrLanguages = useSetting(settings, OCR_LANGUAGE_SETTING);
  // THE SAME VALUE for the two OCR commands, read from the store when one runs, as `warnSignatureBreak` is: the
  // command registry is not rebuilt for a setting it reads only at run time.
  const storedOcrLanguages = useCallback(
    () => OCR_LANGUAGE_SETTING.schema.parse(settings.get(OCR_LANGUAGE_SETTING.id)),
    [settings],
  );
  /**
   * Whether the cloud engine can be OFFERED: an endpoint in the settings, and a
   * key stored in the credential store.
   *
   * **The key is not read here, and until 2026-09-12 it was read from the wrong
   * place.** This took the key from the renderer's settings store, which is
   * hydrated from `settings.load` and so can never hold a secret — the tool could
   * not appear whatever was stored. What is asked now is main's answer to *which
   * secrets are stored*, an id list with no value in it
   * ([ADR-0056](../../../docs/DECISIONS/0056-the-settings-dialog-derives-a-control-from-a-schema-and-a-secret-is-write-only.md)),
   * and main reads the key itself when it makes the call.
   */
  const azureEndpoint = useSetting(settings, AZURE_DI_ENDPOINT_SETTING);
  // THE IDS OF STORED SECRETS, from which each network engine's readiness is
  // derived — never a key (ADR-0056). One state rather than a boolean per engine,
  // so a second provider's key is a derived line rather than a second setter.
  const [storedSecrets, setStoredSecrets] = useState<readonly SecretSettingId[]>([]);
  const [secretsKnown, setSecretsKnown] = useState(false);
  const azureKeyStored = storedSecrets.includes(AZURE_KEY_SETTING_ID);
  const claudeKeyStored = storedSecrets.includes(ANTHROPIC_KEY_SETTING_ID);
  const docusignKeyStored = storedSecrets.includes(DOCUSIGN_INTEGRATION_KEY_SETTING_ID);
  /**
   * Azure Document Intelligence is usable only with its endpoint AND its key: an endpoint with no
   * key reaches the service and comes back unauthorised, which a reader reads as a wrong key
   * rather than a missing one. ONE NAME for the pair, which the region tool, the Excel engines and
   * the OCR dialog's handwriting sentence all ask.
   */
  const azureReady = azureEndpoint !== '' && azureKeyStored;

  /**
   * Asks main which secrets are stored, and answers in a CALLBACK rather than by
   * awaiting.
   *
   * `react-hooks/set-state-in-effect` traces a named async function called from
   * an effect body and rejects it — correctly, and the rule's own second clause
   * says what the legal shape is: *subscribe for updates from some external
   * system, calling setState in a callback*. Main is that external system and
   * this is the subscription's one-shot form. The `live` flag keeps a slow
   * answer from overwriting a newer one, and a refusal is not a stored key.
   */
  const refreshSecrets = useCallback((): (() => void) => {
    let live = true;
    void client['settings.loadSecrets']({}).then(
      (answer) => {
        if (!live) return;
        setStoredSecrets(answer.ok ? answer.value.stored : []);
        // KNOWN only from an answer: a refusal is not *no key stored*, and the first-run setup
        // must not be offered to a person whose keys main simply could not list.
        setSecretsKnown(answer.ok);
      },
      () => {
        if (live) setStoredSecrets([]);
      },
    );
    return (): void => {
      live = false;
    };
  }, [client]);
  useEffect(() => refreshSecrets(), [refreshSecrets]);
  const scale = useMemo<MeasureScale>(() => measureScaleOf(scaleUnit, scaleRatio), [scaleRatio, scaleUnit]);

  /**
   * Where a dragged region goes.
   *
   * **A CHANNEL CALL AND NOT A COMMAND**, because a snapshot does not change the
   * document — there is nothing for the log to hold and nothing an undo could
   * reverse, a file having already been written. So this reaches
   * `snapshotRegion` rather than `applyDocumentCommand`, and the reporting lives
   * there beside every other write's for the same reason that one does.
   *
   * The region is dropped if no document is focused, which cannot happen — the
   * tool is only reachable while one is — and is written as a return rather
   * than an assertion for the reason `listAnnotations` is.
   */
  const onSnapshot = useCallback(
    (page: number, rect: AnnotationRect, snapshotScale: number): void => {
      if (activeId === undefined) return;
      void snapshotRegion({ client, ask, toast }, activeId, page, rect, snapshotScale);
    },
    [activeId, ask, client, toast],
  );

  /**
   * Where a dragged box for an image goes.
   *
   * {@link onSnapshot}'s shape and the opposite reason: this DOES change the
   * document, and it is still a channel call rather than a command, because the
   * command carries an image the renderer may not hold and main mints it
   * ([ADR-0044](../../../docs/DECISIONS/0044-an-image-reaches-the-engine-the-way-the-document-does.md)).
   * `placeImage` is where the version and the dropped-history dialog are
   * handled, beside every other write's.
   *
   * **WHICH PAGES IS A SETTING, and it is read here rather than in the tool.**
   * The tool knows where the box is; *this page or every page* is a mode the
   * person is in, and reading it here is what keeps the tool a description of a
   * gesture. `pageCount` comes from the view model, so *every page* means every
   * page of the document as it is now — the command is one call whatever the
   * answer, which is the stamps row's multi-page apply.
   */
  const onPlaceImage = useCallback(
    (page: number, rect: AnnotationRect): void => {
      if (activeId === undefined) return;
      void placeImage(
        { client, ask, onApplied: applied, stamp },
        activeId,
        imagePagesFor(imagePages, page, pageCount),
        rect,
        // THE FILE PICKER: this is the Image tool.
        undefined,
      );
    },
    [activeId, applied, ask, client, imagePages, pageCount, stamp],
  );
  /**
   * A kept stamp picture placed from the stamp chooser — `onPlaceImage`'s route with the library's id, so main reads
   * the kept file instead of opening a picker, and the pages follow the same *this page or every page* setting.
   */
  const onPlaceStampPicture = useCallback(
    (page: number, rect: AnnotationRect, picture: string, src: string | undefined): void => {
      if (activeId === undefined) {
        if (src !== undefined) BLOB_URLS.revoke(src);
        return;
      }
      const pages = imagePagesFor(imagePages, page, pageCount);
      // HELD IN ITS FINAL LOOK ON EVERY PAGE IT GOES ON (ADR-0257), by the one expander of a page set; the picture's
      // address, kept past the chooser for this, is let go once the look has left the last of them.
      const shown = pagesOfSet(pages, pageCount ?? page + 1, (refused) => {
        throw new RangeError(`page ${String(refused)} is not in the document`);
      });
      void sendHeld(
        stores.held(activeId),
        shown,
        src === undefined ? undefined : pictureLook(rect, src),
        () => placeImage({ client, ask, onApplied: applied, stamp }, activeId, pages, rect, picture),
        afterNextPaint,
        () => {
          if (src !== undefined) BLOB_URLS.revoke(src);
        },
      );
    },
    [activeId, applied, ask, client, imagePages, pageCount, stamp, stores],
  );

  /**
   * Where a visible signature goes.
   *
   * `onPlaceImage`'s shape with one page and no setting: a signature is one
   * widget on the page the box was drawn on, so there is no *every page* mode
   * to read. The dialog, the certificate and the outcome are `signDocument`'s,
   * which the ribbon's invisible signing calls too.
   */
  const onPlaceSignature = useCallback(
    (page: number, rect: AnnotationRect): void => {
      if (activeId === undefined) return;
      void signDocument({ client, ask, onApplied: applied, toast }, activeId, { page, rect }).then(() => {
        signatures.reread(activeId);
      });
    },
    [activeId, applied, ask, client, signatures, toast],
  );

  /**
   * THE PLAIN SIGNATURE'S LOOK, held between the dialog and the click (ADR-0133). The click that consumes it clears it,
   * so a second click never places the same look twice. State, so the tool registry rebuilt on it reads the look the
   * dialog answered rather than one captured before.
   */
  //
  // OR THE LOOK STILL BEING PREPARED (N5): the dialog chose a mark and its picture is being decoded. The tool is armed
  // at the answer, so a press in that time reaches the signature tool, and the press waits for this look rather than
  // asking again.
  const [signatureLook, setSignatureLook] = useState<ChosenSignature | PreparingSignature | undefined>(undefined);
  /** The Signature command: the dialog first, then the click armed with the look it answered — the owner's order. */
  const startSignature = useCallback((): void => {
    void (async (): Promise<void> => {
      const preparing: PreparingSignature = {
        preparing: chooseSignature({ client, ask }, undefined, undefined, () => {
          // ARMED IN THE ANSWER'S TASK, before the picture is prepared: a press on the next frame is the signature's.
          setSignatureLook(preparing);
          setToolId(SIGNATURE_TOOL_ID);
        }),
      };
      // A LOOK ARMED AND NEVER PLACED is replaced here, and lets go of what it kept for its held look.
      if (signatureLook !== undefined && !('preparing' in signatureLook)) letGoOfChosen(signatureLook);
      const look = await preparing.preparing;
      // STILL THIS ONE'S: a press that took it while it was prepared cleared it, and places it itself, so arming it again
      // would let a second click place the same look twice.
      setSignatureLook((current) => (current === preparing ? look : current));
    })();
  }, [ask, client, setToolId, signatureLook]);
  /**
   * Where the click puts it. A tool armed without a look — chosen from the palette, or pressed again after a placement
   * — asks first, so a click never places nothing. Once it lands, the select tool holds the new mark, so a drag moves
   * it and a corner resizes it, and a further click is a selection rather than a second signature.
   */
  const onPlacePlainSignature = useCallback(
    (page: number, rect: AnnotationRect): void => {
      if (activeId === undefined) return;
      const held = signatureLook;
      setSignatureLook(undefined);
      const choiceAtPress = toolChoices.count();
      void (async (): Promise<void> => {
        // A PRESS WHILE THE CHOSEN LOOK IS STILL BEING PREPARED takes that look when it is ready (N5), not a second dialog.
        const look = held === undefined ? await chooseSignature({ client, ask }) : 'preparing' in held ? await held.preparing : held;
        if (look === undefined) return;
        const version = await placePlainSignature({ client, ask, onApplied: applied, stamp, toast, held: stores.held(activeId) }, activeId, page, rect, look);
        if (version === undefined) return;
        const walk = await listAnnotations();
        // THE WALK MUST BE THE PLACEMENT'S: a read at any other version could name a mark that landed in between.
        const placed = walk?.version === version ? selectionOfNewest(walk, page) : undefined;
        // A TOOL CHOSEN SINCE THE PRESS STANDS: the placement and this read take a second or more, and the person has
        // moved on. A selection exists only while Select is on, so the mark is not selected either.
        if (toolChoices.count() !== choiceAtPress) return;
        setToolId(SELECT_TOOL_ID);
        if (placed !== undefined) setPicked(placed);
      })();
    },
    [activeId, applied, ask, client, listAnnotations, setToolId, signatureLook, stamp, stores, toast, toolChoices],
  );

  /**
   * Where a barcode goes: `onPlaceSignature`'s shape — one page, the one the box was drawn on —
   * ending in the barcode dialog (ADR-0076).
   */
  const onPlaceBarcode = useCallback(
    (page: number, rect: AnnotationRect): void => {
      if (activeId === undefined) return;
      void placeBarcode({ client, ask, onApplied: applied, stamp }, activeId, page, rect);
    },
    [activeId, applied, ask, client, stamp],
  );

  /**
   * Restyling everything the select tool has picked, one property at a time — the Properties tab's
   * controls (ADR-0102).
   *
   * `removeSelection`'s shape with an appearance instead of a deletion, and the
   * same two rules: ONE command for the whole selection, because five marks
   * restyled is one decision; and the version comes from the selection rather
   * than from this component's, so a document that has moved refuses instead of
   * restyling by arithmetic. Through `dispatch`, so the selection is carried to
   * the version the restyle produces and the next control acts on the same marks.
   */
  const restyleSelection = useCallback(
    (chosen: AnnotationSelection, change: StyleChange): void => {
      dispatch({
        kind: 'styleAnnotation',
        page: chosen.page,
        indices: chosen.items.map((item) => item.index),
        ...change,
        version: chosen.version,
      });
    },
    [dispatch],
  );

  /**
   * Rewriting the one selected mark's comment, from the Properties tab — `editSelectionCommand`'s
   * payload, typed in the tab rather than a dialog, and carried the same way as a restyle.
   */
  const commentSelection = useCallback(
    (chosen: AnnotationSelection, text: string): void => {
      const item = chosen.items[0];
      if (chosen.items.length !== 1 || item === undefined) return;
      dispatch({ kind: 'editAnnotationText', page: chosen.page, index: item.index, text, version: chosen.version });
    },
    [dispatch],
  );

  /**
   * The words every editor of a mark's words starts from, read whole where the walk cut them (`wordsToEdit`): Edit
   * comment, the Properties field and a reopen on the page take this one function.
   */
  const wordsOf = useCallback(
    (mark: WordsMark): Promise<WordsToEdit> =>
      activeId === undefined
        ? Promise.resolve({ kind: 'problem', problem: { code: 'document-not-open' } })
        : wordsToEdit(client, activeId, mark),
    [activeId, client],
  );

  /** Rewriting the one selected mark's author, from the Properties tab (ADR-0103) — carried like a comment. */
  const authorSelection = useCallback(
    (chosen: AnnotationSelection, author: string): void => {
      const item = chosen.items[0];
      if (chosen.items.length !== 1 || item === undefined) return;
      dispatch({ kind: 'setAnnotationAuthor', page: chosen.page, index: item.index, author, version: chosen.version });
    },
    [dispatch],
  );
  /** The selected insertion marks at a size, each about its own centre: one placement, which keeps the walk (O5). */
  const resizeSelection = useCallback(
    (chosen: AnnotationSelection, size: number): void => {
      dispatch({
        kind: 'placeAnnotation',
        page: chosen.page,
        placements: chosen.items.map((item) => ({ index: item.index, rect: caretRectAt(item.rect, size) })),
        version: chosen.version,
      });
    },
    [dispatch],
  );

  /** What the selection commands need, composed once so nine entries share it. */
  const selectionDeps = useMemo(
    () => ({ selection: readSelection, onDelete: removeSelection, onPlace: placeMarks }),
    [placeMarks, readSelection, removeSelection],
  );

  // THE TEXT TOOL IS CONSTRUCTED WITH `ask`, which is what makes it different
  // from the six beside it and the only thing about it this line knows. A tool
  // whose intent is not complete until a person supplies part of it holds the
  // means to ask, exactly as `deletePagesCommand(deps)` does — see
  // `textTools.ts` for why that is not a fourth parameter on `commit`.
  //
  // THE REGISTRY IS REBUILT WHEN THE SELECTION MOVES, and that is cheap and
  // deliberate: the select tool needs to know what is already selected to tell a
  // drag on it from a marquee, and a ref read during render would be the same
  // coupling with a rule about React attached. Fourteen entries in a `Map`.
  const tools = useMemo(
    () =>
      new ToolRegistry(
        annotationTools({
          ask,
          write,
          annotations: listAnnotations,
          fields: listFields,
          // A REOPEN'S WORDS, whole where the walk cut them: the function Edit comment and the Properties field take.
          wordsOf,
          onSelect: setPicked,
          selected: readSelection,
          links: readLinks,
          onSelectLink: setLinkPicked,
          selectedLink: readLinkSelection,
          style,
          scale,
          onSnapshot,
          // THE SETTING IS A DEPENDENCY, and the callback shape alone is not
          // enough — which `react-hooks/exhaustive-deps` is what said so. A
          // thunk closing over a render value reads that render's value for
          // ever if the memo does not re-run, so `() => ocrLanguages` without
          // the dependency below would have recognised in whatever language was
          // stored when the document opened while the tool's own case proved it
          // reads at commit. The tool keeps the thunk because that is what makes
          // a stale capture unrepresentable on its side; this list is what keeps
          // the value it reads current.
          languages: () => ocrLanguages,
          onPlaceImage,
          onPlaceSignature,
          onPlacePlainSignature,
          onPlaceBarcode,
          // THE STAMP LIBRARY: the kept pictures for the chooser, keeping and removing one, and placing one.
          ...stampLibrary({ client, ask, urls: BLOB_URLS }),
          onPlaceStampPicture,
          // HOW THIS COMPUTER WRITES A DATE, which a new date field is given (the owner's F10).
          dateLocale: regionalLocale,
        }),
      ),
    [
      ask,
      regionalLocale,
      // THE STAMP LIBRARY'S CHANNELS go through it.
      client,
      listAnnotations,
      listFields,
      ocrLanguages,
      onPlaceBarcode,
      onPlaceImage,
      onPlaceSignature,
      onPlacePlainSignature,
      onPlaceStampPicture,
      onSnapshot,
      readLinkSelection,
      readLinks,
      readSelection,
      scale,
      style,
      wordsOf,
      write,
    ],
  );

  // A TOOL PUT DOWN SAYS SO, whichever way it was put down (Escape, another tool, leaving the tab, a field drawn):
  // what it held for a run of drags, a radio group's name, is dropped with it.
  const lastTool = useRef<string | undefined>(undefined);
  useEffect(() => {
    const previous = lastTool.current;
    lastTool.current = toolId;
    if (previous !== undefined && previous !== toolId) tools.get(previous)?.ended?.();
  }, [toolId, tools]);

  const rulers = useSetting(settings, RULERS_SETTING);
  // THE GRID AS CHOSEN: `false` when it is off, else how big a major square is and how many faint ones it holds. Pure
  // display, read here and drawn by the page list; nothing of it reaches a document.
  const gridOn = useSetting(settings, GRID_SETTING);
  const gridSize = useSetting(settings, GRID_SIZE_SETTING);
  const gridDivisions = useSetting(settings, GRID_DIVISIONS_SETTING);
  const showGrid = useMemo<GridLook | false>(
    () => (gridOn ? { size: gridSize, divisions: GRID_DIVISION_COUNTS[gridDivisions] } : false),
    [gridOn, gridSize, gridDivisions],
  );
  const unit = useSetting(settings, RULER_UNIT_SETTING);
  const loupe = useSetting(settings, LOUPE_SETTING);
  // THE WINDOW HIDDEN FOR HALF A MINUTE (item 13d): the page on show gives its pixels back too, and draws again when the
  // window is shown, from the parse it kept.
  const longHidden = useLongHidden();
  const split = useSetting(settings, SPLIT_VIEW_SETTING);
  const secondRenderer = useSetting(settings, SECOND_RENDERER_SETTING);
  // E1's TILE THRESHOLD, as the scale a page list compares its settled zoom against.
  const tileAbove = TILE_THRESHOLD_ZOOM[useSetting(settings, TILE_THRESHOLD_SETTING)];
  // E1's EXPLICIT `renderQuality`, as a factor on the drawing scale — 1 unless the reader chose otherwise.
  const quality = RENDER_QUALITY_FACTOR[useSetting(settings, RENDER_QUALITY_SETTING)];
  const pageBadges = useSetting(settings, PAGE_BADGES_SETTING);
  const smoothScroll = useSetting(settings, SMOOTH_SCROLL_SETTING);
  const layout = useSetting(settings, PAGE_LAYOUT_SETTING);
  const coverPage = useSetting(settings, COVER_PAGE_SETTING);
  const autoscrollSpeed = useSetting(settings, AUTOSCROLL_SPEED_SETTING);

  /**
   * The updater the zoom commands are given.
   *
   * It reads the shown scale from the document's store when it runs rather than
   * taking it as an argument at the call, because a command's `run(context)`
   * cannot carry one — the same constraint that makes `findCommand` send the
   * caret to a surface instead of taking a query. READ WHEN IT RUNS, not closed
   * over: the scale moves on every step of a pinch, and an updater rebuilt with it
   * rebuilt the command registry the zoom commands are made over, and every
   * projection of it, on each step.
   */
  const changeZoom = useCallback(
    (next: (shown: number) => ZoomMode): void => {
      const state = store?.getState();
      state?.zoomed(next(state.shownZoom));
    },
    [store],
  );
  // ONE STEP IN OR OUT BY THE READER'S *ZOOM STEP*, read here once: `+`, `−` and Ctrl+wheel all ask this with a
  // direction, so none of them holds a step of its own to disagree with the setting.
  const zoomStep = useSetting(settings, ZOOM_STEP_SETTING);
  const stepZoomBy = useCallback(
    (direction: ZoomDirection): void => {
      changeZoom(stepZoom(direction, zoomStep));
    },
    [changeZoom, zoomStep],
  );
  // THE READER'S DRAWING PREFERENCES, which Side by Side's halves take as the document pane does.
  const sidePreferences = useMemo<SidePreferences>(
    () => ({ unit, tileAbove, quality, pageBadges, smoothScroll, zoomStep }),
    [pageBadges, quality, smoothScroll, tileAbove, unit, zoomStep],
  );
  // SIDE BY SIDE'S TWO DOCUMENTS, resolved against the tabs: a half whose document was closed shows the one in front,
  // and with no document open there is nothing to show.
  const sideDocuments =
    sideBySide === undefined || open === undefined
      ? undefined
      : {
          left: tabs.find((tab) => tab.docId === sideBySide.left) ?? open,
          right: tabs.find((tab) => tab.docId === sideBySide.right) ?? open,
        };
  if (sideBySide !== undefined && tabs.length === 0) setSideBySide(undefined);

  /**
   * The open command, built once and read by two things.
   *
   * The registry projects it onto the start screen; the tab strip triggers the
   * same `run` for *open another*. Hoisting it here rather than placing it on
   * a second surface is what keeps that from being a second wiring place —
   * there is one implementation, and the strip holds no opinion about how a
   * document is opened.
   */
  // ONE SET OF OPEN DEPENDENCIES, for the Open command and the start screen's feature shortcuts, which run the same open.
  const openDeps = useMemo(() => {
    const shown = (document: OpenedDocument): void => {
      // A DOCUMENT SHOWN ANSWERS THE LAST PROBLEM, so returning to the start screen later never shows a sentence
      // about an open the person has since made.
      setOpenProblem(undefined);
      opened(document);
      // AND ITS FILE IS ASKED ABOUT as it appears (cloud-4 7b): one that cannot be saved over is said before any edit,
      // with a copy to work on — which opens through here, so the copy is asked about too.
      void sayWhenUnwritable({ client, ask, onOpened: shown, toast }, document.docId);
      // AND THE OLD `.BAK` FILES BESIDE IT that Monstera made are moved into its own folder, with no question and no
      // notice (ADR-0198, corrected 2026-10-09).
      void adoptOldBackups({ client }, document.docId);
    };
    return {
      client,
      onOpened: shown,
      // SAID WHERE THE PERSON IS LOOKING, which `placedProblem` decides.
      // EACH ARRIVAL IS A NEW ARRAY, so the same problem twice is said twice (`placedProblem`'s reason).
      onProblem: (problems: readonly OpenProblemReport[]): void => {
        setOpenProblem([...problems]);
      },
      onAlreadyOpen: (docId: DocId): void => {
        setOpenProblem(undefined);
        activate(docId);
      },
    };
  }, [activate, ask, client, opened, toast]);
  // THE DIALOG, once per problem placed over a document.
  useEffect(() => {
    if (placedProblem === undefined || placedProblem.onStart) return;
    void ask(OPEN_PROBLEM_DIALOG_ID, { problems: [...placedProblem.problem] });
  }, [ask, placedProblem]);
  // A NOTICE MAIN PUSHES ABOUT A DOCUMENT (ADR-0220): a change that succeeded and replaced a password the person never gave
  // Monstera. Said once per document by main, so each arrival is shown.
  useEffect(
    () =>
      subscribe('document.notice', () => {
        void ask(PERMISSION_PASSWORD_REPLACED_DIALOG_ID, {});
      }),
    [ask, subscribe],
  );
  // A PART OF MONSTERA THAT COULD NOT START (Part 0.1): pushed by main, once per part per run, so each arrival is shown.
  useEffect(
    () =>
      subscribe('app.component-cannot-start', () => {
        void ask(COMPONENT_CANNOT_START_DIALOG_ID, {});
      }),
    [ask, subscribe],
  );
  const openCommand = useMemo(() => openDocumentCommand(openDeps), [openDeps]);
  // THE ONE RECENT-OPEN ROUTE (ADR-0143), for the start screen's cards and File › Recent alike.
  const openRecent = useCallback((handle: FileHandle) => openRecentDocument(openDeps, handle), [openDeps]);
  // *Clear list*, one command for the submenu's item and the start screen's button: on main's answer, every view of
  // the list reads it again — the start screen remounts on `recentReads`, and File › Recent reads it when it opens.
  const clearRecent = useMemo(
    () =>
      clearRecentCommand({
        client,
        onCleared: () => {
          setRecentReads((reads) => reads + 1);
        },
      }),
    [client],
  );
  // FILE › RECENT'S VALUES (ADR-0143): main's list, read when the File menu opens. A read that fails or is refused is
  // `undefined`, which the row draws as no values — never as an empty list.
  const recentMenu = useMemo(
    () => ({
      read: () =>
        client['document.recent']({}).then(
          (answer) => (answer.ok ? answer.value.entries : undefined),
          () => undefined,
        ),
      open: (handle: FileHandle) => {
        void openRecent(handle);
      },
    }),
    [client, openRecent],
  );
  // A DROP OPENS THROUGH THE SAME DEPENDENCIES as the Open command, so its outcomes land where a pick's do.
  const onDroppedFiles = useCallback(
    (files: readonly File[]): void => {
      if (dropOpener !== undefined) void openDroppedFiles(openDeps, files, dropOpener);
    },
    [dropOpener, openDeps],
  );
  // SIDE BY SIDE'S *OPEN ANOTHER PDF…* opens through the same dependencies as well, so the file arrives as a tab like
  // any other (main's picker, a `FileHandle`, no path or bytes here) — and is then put in the half that asked. A file
  // already open is put there too, without bringing its tab forward behind the surface.
  const openBeside = useCallback(
    (side: Side): void => {
      const put = (docId: DocId): void => {
        setSideBySide((current) => (current === undefined ? current : { ...current, [side]: docId }));
      };
      void openDocument({
        ...openDeps,
        onOpened: (document) => {
          opened(document);
          put(document.docId);
        },
        onAlreadyOpen: put,
      });
    },
    [openDeps, opened],
  );
  // *CHOOSE FILE…* IN THE FOUR SECOND-DOCUMENT DIALOGS (`sourceDocuments.ts`) opens through the same dependencies once
  // more, so the file arrives as a tab like any other — and the document being changed stays the one on show, since the
  // person is changing it and not the file they picked. Not `shown`: a file only read from has no save to warn about.
  // An open that failed comes back to the command, which says so before it asks again.
  const openSource = useCallback(
    async (keep: DocId): Promise<SourceOpen> => {
      let outcome: SourceOpen = { kind: 'none' };
      await openDocument({
        client,
        onOpened: (document) => {
          opened(document);
          activate(keep);
          outcome = { kind: 'opened', docId: document.docId, name: document.name };
        },
        onAlreadyOpen: (docId) => {
          const tab = tabsNow.current.find((each) => each.docId === docId);
          if (tab !== undefined) outcome = { kind: 'opened', docId, name: tab.name };
        },
        // ONE FILE WAS ASKED FOR, so there is one problem to say.
        onProblem: ([problem]) => {
          outcome = { kind: 'problem', reason: problem?.reason ?? 'failed' };
        },
      });
      return outcome;
    },
    [activate, client, opened],
  );
  const pickBeside = useCallback((side: Side, docId: DocId): void => {
    setSideBySide((current) => (current === undefined ? current : { ...current, [side]: docId }));
  }, []);
  const closeSideBySide = useCallback((): void => {
    setSideBySide(undefined);
  }, []);
  // THE COMMAND LINE'S DOCUMENTS open through the same dependencies too: asked for ONCE when the window starts (the
  // first launch's), and again each time main says a later launch named more. Main hands each path over once, so an
  // extra ask opens nothing twice — but the first is guarded all the same, since these dependencies change identity.
  const launchAsked = useRef(false);
  useEffect(() => {
    const ask = (): void => {
      openWaitingDocuments(openDeps).catch(() => {
        // NO ANSWER OPENS NOTHING, and main keeps nothing it did not hand over: a rejected ask is the channel
        // failing, recorded main-side, and the window it starts is still the start screen a person can open from.
      });
    };
    if (!launchAsked.current) {
      launchAsked.current = true;
      // THE LAST SESSION FIRST, when the reader asked for it, and then the command line's documents: a file opened
      // by double-click lands as the newest tab, over the documents the reader left open.
      const restore = settings.get(RESTORE_SESSION_SETTING.id) === true ? restoreLastSession(openDeps) : Promise.resolve();
      // A REJECTED ASK is the channel failing, which main records; what it may not do is keep the command line's
      // documents from opening, so the second ask follows either way.
      void restore.catch(() => undefined).finally(ask);
    }
    return subscribe('document.opens-waiting', ask);
  }, [openDeps, settings, subscribe]);

  /**
   * *Set up AI…*, held here as well as registered, because the start screen's first-run offer starts it —
   * `openCommand`'s shape: the registered command's own `run`, never a second route to the dialog.
   */
  const aiSetup = useMemo(
    () =>
      aiSetupCommand({
        client,
        settings,
        ask,
        onSecretsChanged: () => {
          refreshSecrets();
        },
        toast,
      }),
    [ask, client, refreshSecrets, settings, toast],
  );

  /**
   * THE FIRST RUN offers the AI setup — BUILD-PROMPT E5's onboarding step — on the start screen (`AiSetupOffer`), and
   * only when all three are known: the stored settings have loaded (a Skip is a stored `false`, and the fallback
   * before the load is `true`), main has answered which keys are stored, and none of the ten providers has one.
   * Read through the store's own subscription, so a Skip or a stored key takes the offer away in the same render.
   */
  const setupAtStart = useSyncExternalStore(
    (listener) => settings.subscribe(listener),
    () => settings.hydrated && settings.get(AI_SETUP_AT_START_SETTING.id) === true,
  );
  const setupOffered =
    setupAtStart && secretsKnown && !AI_PROVIDER_KEY_SETTING_IDS.some((id) => storedSecrets.includes(id));

  // THE BROWSER'S OWN VERB, run by main on this window — the one call the page's text copy, a field's verbs and the
  // in-place editor's right-click menu all make (B3a). A COPY CONFIRMS on main's answer that it ran (`done`), through
  // every copy's one confirmation.
  const windowEdit = useCallback(
    (action: WindowEditAction): void => {
      void client['window.edit']({ action }).then((answer) => {
        if (action === 'copy' && answer.ok && answer.value.done) confirmCopied({ toast });
      });
    },
    [client, toast],
  );

  const registry = useMemo(() => {
    // THE SHORTCUTS COMMAND LISTS THE REGISTRY THAT CONTAINS IT. The holder is LOCAL to this memo, filled before the
    // memo returns, and read only when the command runs — never during render (the refs rule that refused G1's first
    // layout memory) and never from module state two mounted shells would share.
    const holder: {
      registry?: CommandRegistry;
      defaults?: readonly UiCommand[];
      dropped?: readonly string[];
    } = {};
    const textDeps: TextSelectionDeps = {
      selection: () => selectionStore.current(),
      place: placeHeld,
      style: () => style,
      // THE BROWSER'S OWN COPY, run by main on this window: the selection is still the
      // page's (the menu keeps it), and what it copies as is what the chord would copy.
      copy: () => {
        windowEdit('copy');
      },
      search: (text) => {
        showSearchPanel(settings, presence);
        setFindSeed((previous) => ({ text, nonce: (previous?.nonce ?? 0) + 1 }));
      },
    };
    // THE PAGE'S HALVES OF THE EDIT MENU, held by name so *Cut*, *Copy*, *Paste* and *Select all* run these very
    // commands rather than a second copy of them (`editCommands.ts`).
    const textCopy = copySelectionCommand(textDeps);
    const marksCopyDeps = { ...selectionDeps, client, ask, onCopied: setCopiedCount, toast };
    const marksCopy = copyAnnotationsCommand(marksCopyDeps);
    const marksDelete = deleteSelectionCommand(selectionDeps, objectDeps, fieldSelectionDeps);
    const marksPaste = pasteAnnotationsCommand({ client, onApplied: applied, ask, stamp, signatures, hasCopied: readHasCopied });
    const marksSelectAll = selectAllMarksCommand({ marksOn, selectAll: selectAllOn });
    // RECOGNISING FIRST, for the exports whose output is the text (ADR-0118): the searchable export's walk, composed
    // here because `recogniseText.ts` imports the module the exports live in. Both settings are read when an export
    // RUNS, from the store — the registry is not rebuilt for them.
    const exportDeps = {
      client,
      onApplied: applied,
      ask,
      stamp,
      signatures,
      // EVERY WRITE CONFIRMS through `confirmWritten`, which needs where the toast goes.
      toast,
      // THE UNAPPLIED-MARKS QUESTION, asked before any export writes (the owner's item N1).
      settleMarks,
      // EVERY EXPORT IS SHOWN from the chosen file until it is written (ADR-0234).
      track,
      recogniseFirst: (docId: DocId, pageCount: number) =>
        recogniseBeforeExport(
          {
            client,
            onApplied: applied,
            ask,
            stamp,
            signatures,
            track,
            recogniseOnExport: () => settings.get(RECOGNISE_ON_EXPORT_SETTING.id) === true,
            ocrLanguages: storedOcrLanguages,
          },
          docId,
          pageCount,
        ),
      // A HANDWRITTEN OR SCANNED DOCUMENT'S EXPORT (ADR-0202): the readers this machine has, and the walk that reads the
      // chosen pages with one — the same two facts the OCR tools are offered on (`azureReady`, `claudeKeyStored`).
      scanReaders: () => availableScanReaders(client, { claude: claudeKeyStored, azure: azureReady }),
      readScans: (docId: DocId, pages: readonly number[], reader: ScanReader) =>
        readScannedPages(
          { client, onApplied: applied, ask, stamp, signatures, track, ocrLanguages: storedOcrLanguages },
          docId,
          pages,
          reader,
        ),
    };
    const registered: UiCommand[] = [
        // THE MENU BAR'S OWN (ADR-0107): the clipboard verbs on what has focus, the start screen, the window's one
        // close, and the Store's updates page.
        ...editCommands({
          field: focusedField,
          native: windowEdit,
          copyText: textCopy,
          copyMarks: marksCopy,
          copyMarksFor: (context) => copySelectedAnnotations(marksCopyDeps, context),
          deleteMarks: marksDelete,
          pasteMarks: marksPaste,
          selectAllMarks: marksSelectAll,
          copyFields: fieldDesign.copy,
          pasteFields: fieldDesign.paste,
        }),
        marksSelectAll,
        // *EDIT FIELDS* (ADR-0226 Decision 7): the mode, and what its right-click menu and Ctrl+D offer on a field.
        editFieldsCommand({ activeTool: readTool, onSelect: chooseTool }),
        fieldDesign.properties,
        fieldDesign.copy,
        fieldDesign.paste,
        fieldDesign.duplicate,
        startScreenCommand({ showStart }),
        // FILE › RECENT › CLEAR LIST (ADR-0143), built above because the start screen's button runs it too.
        clearRecent,
        exitCommand({ closeWindow }),
        checkForUpdatesCommand({ client }),
        ...themeCommands({ settings }),
        showPropertiesCommand({ settings, presence }),
        actualSizeCommand({ onZoom: changeZoom }),
        showPanelCommand({ settings, presence },'pages'),
        showPanelCommand({ settings, presence },'bookmarks'),
        showPanelCommand({ settings, presence },'layers'),
        showPanelCommand({ settings, presence },'search'),
        keyboardShortcutsCommand({
          ask,
          rows: () =>
            holder.registry === undefined ? [] : shortcutRows(holder.defaults ?? [], holder.registry),
          dropped: () => holder.dropped ?? [],
        }),
        // THE HELP CENTRE ON F1 (ADR-0112): where the person is, read when it runs; *Show me* only where the ribbon is
        // drawn — Focus draws none — and only for a command it holds, brought to the front before it is rung.
        helpCommand({
          ask,
          tool: readTool,
          section: () => String(settings.get(RIBBON_SECTION_SETTING.id)),
          shown: (at) =>
            holder.registry === undefined || settings.get(LAYOUT_MODE_SETTING.id) === 'focus'
              ? []
              : [...showMeModel(holder.registry, at)].map(([id, where]) => ({ id, title: where.command.title })),
          showMe: (id, at) => {
            const where = holder.registry === undefined ? undefined : showMeModel(holder.registry, at).get(id);
            if (where === undefined) return;
            if (where.section !== 'rail') settings.set(RIBBON_SECTION_SETTING.id, where.section);
            setShowing((previous) => ({ id, stamp: (previous?.stamp ?? 0) + 1 }));
          },
        }),
        openCommand,
        // §10.3's six start-screen shortcuts: the same open, then the feature's section.
        ...featureShortcutCommands({ open: () => openDocument(openDeps), settings }),
        showAboutCommand({ client, ask }),
        showComponentsCommand({ client, ask }),
        donateCommand({ client, ask }),
        rateUsCommand({ client, toast, ask, onOpened: storeOpened }),
        // ADR-0018's INDICATOR, present only while main has offered an update (ADR-0110).
        updateAvailableCommand({ client, status: readUpdateStatus }),
        // RE-ASKS MAIN WHICH SECRETS ARE STORED when a key moved, so the cloud
        // tool appears the moment its key lands rather than on the next launch.
        showSettingsCommand({
          client,
          settings,
          ask,
          onSecretsChanged: () => {
            refreshSecrets();
          },
          // A START SCREEN BEHIND THE DIALOG READS ITS LIST AGAIN, rather than showing entries main just emptied.
          onRecentCleared: () => {
            setRecentReads((reads) => reads + 1);
          },
          toast,
          // THE KEYBOARD PAGE'S ROWS, the registry's, read when Settings opens (ADR-0191) — the same ones Help's list reads.
          shortcuts: {
            rows: () => (holder.registry === undefined ? [] : shortcutRows(holder.defaults ?? [], holder.registry)),
            dropped: () => holder.dropped ?? [],
          },
        }),
        aiSetup,
        showWordCountCommand({ client, ask, track }),
        compareDocumentsCommand({ client, show: showSideBySide }),
        translatePageCommand({
          client,
          onApplied: applied,
          ask,
          stamp,
          signatures,
          toast,
          track,
          storedSecrets: () => storedSecrets,
          selectedText: () => selectionStore.current()?.text ?? '',
          // THE SETTING'S OWN SCHEMA, so the type is the declaration's and not a cast of `get`'s `unknown`.
          chosenModels: () => AI_MODELS_SETTING.schema.safeParse(settings.get(AI_MODELS_SETTING.id)).data ?? {},
        }),
        // THE TWO REPORTS ARE ONE TOOL'S (ADR-0183, ADR-0189): each command opens it in the document panel at its own section.
        inspectPageStructureCommand({ show: showReadingOrder }),
        accessibilityCheckCommand({ show: showAccessibilityCheck }),
        readBarcodesCommand({ client, ask, toast, track, mark: markBarcode }),
        // THE REVIEW IS THE PANEL'S (ADR-0156): the command opens the Spelling tab and starts it.
        checkSpellingCommand({ start: startSpelling }),
        revealLogCommand({ client }),
        // THREE ROTATIONS, one factory. D2's row is a surface over the command
        // Stage 0 already declared — `rotatePages` takes the quarter turns, so
        // 180 and 270 needed no new command and no new contract entry.
        rotatePageCommand({ client, onApplied: applied, ask, stamp, signatures, pagePlanning }, 1),
        rotatePageCommand({ client, onApplied: applied, ask, stamp, signatures, pagePlanning }, 2),
        rotatePageCommand({ client, onApplied: applied, ask, stamp, signatures, pagePlanning }, 3),
        // THE FIRST DESTRUCTIVE COMMAND, and it registers exactly like the
        // three above it. What is different is invisible here and deliberately
        // so: its log entry is terminal, and undoing it restores the checkpoint
        // the bus took rather than an inverse (ADR-0037).
        insertBlankPageCommand({ client, onApplied: applied, ask, stamp, signatures }),
        duplicatePageCommand({ client, onApplied: applied, ask, stamp, signatures }),
        deletePageCommand({ client, onApplied: applied, ask, stamp, signatures, pagePlanning }),
        // THE FIRST COMMAND WHOSE ARGUMENTS COME FROM A DIALOG. Its `run`
        // awaits an answer and dispatches only if there was one, which is the
        // whole of the mutation-dialog gate (ADR-0038).
        deletePagesCommand({ client, onApplied: applied, ask, stamp, signatures, pagePlanning }),
        cropPagesCommand({ client, onApplied: applied, ask, stamp, signatures }),
        protectDocumentCommand({ client, onApplied: applied, ask, stamp, signatures, toast, documentKeys: stores.keys }),
        sanitizeDocumentCommand({ client, onApplied: applied, ask, stamp, signatures, toast }),
        documentPropertiesCommand({ client, onApplied: applied, ask, stamp, signatures, toast }),
        signDocumentCommand({ client, onApplied: applied, ask, stamp, signatures, toast }),
        signaturesCommand({ client, onApplied: applied, ask, stamp, signatures, toast }),
        docusignSendCommand({
          client,
          onApplied: applied,
          ask,
          stamp,
          signatures,
          settleMarks,
          docusignReady: () => docusignKeyStored,
        }),
        docusignRetrieveCommand({
          client,
          onApplied: applied,
          ask,
          stamp,
          signatures,
          toast,
          docusignReady: () => docusignKeyStored,
        }),
        redactMatchesCommand({ client, onApplied: applied, ask, stamp, signatures }),
        applyRedactionsCommand({
          client,
          onApplied: applied,
          ask,
          stamp,
          signatures,
          toast,
          // ANYTHING BUT AN EXPLICIT OFF ASKS: an unread or unexpected value lands on the safe side.
          confirm: () => settings.get(CONFIRM_REDACTION_SETTING.id) !== false,
        }),
        watermarkPagesCommand({ client, onApplied: applied, ask, stamp, signatures }),
        headerFooterCommand({ client, onApplied: applied, ask, stamp, signatures }),
        batesNumberCommand({ client, onApplied: applied, ask, stamp, signatures }),
        // EDIT AND REMOVE OF EACH KIND OF STAMP (ADR-0246), Organize › Marks' *Edit marks* menu.
        ...pageMarkKindSchema.options.flatMap((kind) => [
          editPageMarksCommand(kind)({ client, onApplied: applied, ask, stamp, signatures }),
          removePageMarksCommand(kind)({ client, onApplied: applied, ask, stamp, signatures }),
        ]),
        pageTransitionCommand({ client, onApplied: applied, ask, stamp, signatures, toast }),
        pageBackgroundCommand({ client, onApplied: applied, ask, stamp, signatures }),
        resizePagesCommand({ client, onApplied: applied, ask, stamp, signatures }),
        deskewPagesCommand({ client, onApplied: applied, ask, stamp, signatures, track }),
        // TAKES `track` AS WELL AS THE THREE ABOVE, and it is the first mutating
        // command to: recognition is 3.8–4.4 s per page and this one dispatches
        // once per page, so the status bar is where a reader watches it and where
        // the cancel lives.
        // THE SAME TWO FACTS the region tools are offered on (`cloudReady`, `claudeReady`
        // below), so the dialog's handwriting sentence names a tool that is there.
        recogniseTextCommand({
          client,
          onApplied: applied,
          ask,
          stamp,
          signatures,
          track,
          servicesReady: () => azureReady || claudeKeyStored,
          ocrLanguages: storedOcrLanguages,
        }),
        // THE SAME WALK AND ONE MORE CHANNEL. D6 row 5 is *export searchable PDF*,
        // and once rows 2 and 3 landed there was nothing left but the sequence —
        // which is why it registers beside the command it shares a walk with
        // rather than growing a pipeline of its own.
        exportSearchableCommand({
          client,
          onApplied: applied,
          ask,
          stamp,
          signatures,
          toast,
          settleMarks,
          track,
          servicesReady: () => azureReady || claudeKeyStored,
          ocrLanguages: storedOcrLanguages,
        }),
        // D2's ENHANCE-SCANS ROW, whose trigger fires in this stage. It needs no
        // dialog — the levels come from each image's own histogram — and it reads the
        // page kinds for the same reason the OCR commands do: levelling is only
        // meaningful where the page's content is a raster.
        enhanceScansCommand({ client, onApplied: applied, ask, stamp, signatures, track }),
        // D9's DOCUMENT SCAN ROW, enhance's shape and its walk: the image-only pages,
        // one command, one undo.
        straightenScansCommand({ client, onApplied: applied, ask, stamp, signatures, track }),
        // O3: the pictures arrive as a tab, and their pages go into this document in one merge.
        insertImageCommand({ client, onApplied: applied, ask, stamp, signatures, track, onOpened: opened, onActivate: activate }),
        // D9's MARKDOWN ROW. The new document arrives as a tab by `openCommand`'s
        // callbacks; the append also adds a tab, then returns to the document it
        // changed (ADR-0060's correction).
        newFromMarkdownCommand({ client, ask, track, onOpened: opened, onAlreadyOpen: activate }),
        // D9's CSV ROW, the same callbacks: a composed table arrives as a tab.
        newFromCsvCommand({ client, ask, track, onOpened: opened, onAlreadyOpen: activate }),
        // OFFICE IMPORT (ADR-0120), the same callbacks: the converted PDF arrives as a tab.
        newFromOfficeCommand({ client, ask, track, onOpened: opened, onAlreadyOpen: activate }),
        // D9's IMAGES ROW, the same callbacks: the composed pages arrive as a tab.
        newFromImagesCommand({ client, ask, track, onOpened: opened, onAlreadyOpen: activate }),
        // D9's OPEN FROM URL, the same callbacks: a fetched document arrives as a tab.
        openFromUrlCommand({ client, ask, track, onOpened: opened, onAlreadyOpen: activate }),
        // CLOUD STORAGE (ADR-0091): the same two callbacks, so a cloud file arrives as a tab.
        cloudStorageCommand({ client, ask, toast, onOpened: opened, onAlreadyOpen: activate, busy, reachable: readCloudProviders }),
        saveBackCommand({ client, ask, toast, onSaved, settleMarks, reachable: readCloudProviders }),
        // D9's WEBCAM ROW, the same callbacks: the pictures arrive as a tab.
        newFromCaptureCommand({ client, ask, track, onOpened: opened, onAlreadyOpen: activate, mediaFoundation: readMediaFoundation }),
        // TOOLS › OCR › CONVERT SCAN: says what a scan can become and goes to the registered command that does it.
        convertScanCommand({ ask, runCommand: (id, commandContext) => holder.registry?.get(id)?.run(commandContext) }),
        appendMarkdownCommand({
          client,
          onApplied: applied,
          ask,
          stamp,
          signatures,
          track,
          onOpened: opened,
          onActivate: activate,
        }),
        // FILE › RESTORE A PREVIOUS VERSION (ADR-0198): the versions a save replaced, written out as a copy and opened.
        restoreVersionCommand({ client, onApplied: applied, ask, stamp, signatures, toast, onOpened: opened }),
        mergeDocumentCommand({ client, onApplied: applied, ask, stamp, signatures, openSource }),
        insertFromPdfCommand({ client, onApplied: applied, ask, stamp, signatures, openSource }),
        replacePageCommand({ client, onApplied: applied, ask, stamp, signatures, openSource }),
        importPageAsLayerCommand({ client, onApplied: applied, ask, stamp, signatures, openSource, settings, presence }),
        // D9's EDIT PAGE IN ANOTHER APP: its reimport opens the edited page as a tab, so it takes
        // `appendMarkdownCommand`'s two callbacks as well as `replacePageCommand`'s (ADR-0062).
        editPageExternallyCommand({
          client,
          onApplied: applied,
          ask,
          stamp,
          signatures,
          onOpened: opened,
          onActivate: activate,
        }),
        extractPagesCommand({ client, onApplied: applied, ask, stamp, signatures, toast, settleMarks }),
        splitDocumentCommand({ client, onApplied: applied, ask, stamp, signatures, toast, settleMarks }),
        exportPageImagesCommand({ client, onApplied: applied, ask, stamp, signatures, toast, settleMarks, track }),
        exportTextCommand(exportDeps),
        exportLayoutTextCommand(exportDeps),
        exportWordCommand(exportDeps),
        exportPowerPointCommand({
          client,
          onApplied: applied,
          ask,
          stamp,
          signatures,
          toast,
          settleMarks,
          track,
          // EDITABLE READS A SCAN'S WORDS FIRST over the chosen pages (ADR-0210): the searchable export's walk, composed here
          // for `recogniseFirst`'s reason.
          recognisePages: (docId: DocId, pages: readonly number[]) =>
            recognisePagesForExport(
              { client, onApplied: applied, ask, stamp, signatures, track, ocrLanguages: storedOcrLanguages },
              docId,
              pages,
            ),
        }),
        exportExcelCommand({
          client,
          onApplied: applied,
          ask,
          stamp,
          signatures,
          toast,
          settleMarks,
          // THE SAME READERS THE WORD EXPORT OFFERS (ADR-0202): this computer's where its models are provisioned, and a
          // service where its key is stored and nowhere else (ADR-0086) — the walk that reads the pages is the one too.
          scanReaders: exportDeps.scanReaders,
          readScans: exportDeps.readScans,
          track,
        }),
        printCommand({ client, onApplied: applied, ask, stamp, signatures, settings, toast, settleMarks }),
        emailCommand({ client, onApplied: applied, ask, stamp, signatures, settleMarks }),
        exportPdfaCommand(exportDeps),
        // THE COPY OPENS AS A RECENT FILE DOES, by the handle main minted for the write (`openRecentDocument`).
        convertTextToCurvesCommand({ ...exportDeps, openCopy: openRecent }),
        optimizeCommand({ client, onApplied: applied, ask, stamp, signatures, track, toast, settleMarks, settings }),
        generateTocCommand({ client, onApplied: applied, ask, stamp, signatures, toast }),
        findDuplicatePagesCommand({ client, onApplied: applied, ask, stamp, signatures }),
        undoCommand({ client, onApplied: applied, ask, stamp, signatures, pagePlanning }),
        redoCommand({ client, onApplied: applied, ask, stamp, signatures, pagePlanning }),
        saveCommand({ client, ask, toast, onSaved: onSavedByPerson, warnSignatureBreak, settleMarks }),
        closeTabCommand({ close: (docId) => requestClose([docId]) }),
        closeOthersCommand({ close: requestClose }),
        // THE SHELL'S OWN `activeId` AND `showSideBySide`, which is what keeps this a second ROUTE
        // to Side by Side rather than a second owner of it: Review › Compare writes the same value.
        openSideBySideCommand({ focused: readActiveId, show: showSideBySide }),
        saveCopyCommand({ client, onApplied: applied, ask, stamp, signatures, toast, settleMarks }),
        exportFormDataJsonCommand({ client, onApplied: applied, ask, stamp, signatures, toast, track }),
        exportFormDataXfdfCommand({ client, onApplied: applied, ask, stamp, signatures, toast, track }),
        exportFormDataFdfCommand({ client, onApplied: applied, ask, stamp, signatures, toast, track }),
        importFormDataJsonCommand({ client, onApplied: applied, ask, stamp, signatures, toast }),
        importFormDataXfdfCommand({ client, onApplied: applied, ask, stamp, signatures, toast }),
        importFormDataFdfCommand({ client, onApplied: applied, ask, stamp, signatures, toast }),
        // THE COMMENTS' FILES, Review › Comment files (ADR-0077).
        importAnnotationsXfdfCommand({ client, onApplied: applied, ask, stamp, signatures, toast }),
        importAnnotationsFdfCommand({ client, onApplied: applied, ask, stamp, signatures, toast }),
        importAnnotationsJsonCommand({ client, onApplied: applied, ask, stamp, signatures, toast }),
        // THE CLIPBOARD'S PASTE, beside the import it is: main mints the same command.
        marksPaste,
        exportAnnotationsXfdfCommand({ client, onApplied: applied, ask, stamp, signatures, toast, track }),
        exportAnnotationsFdfCommand({ client, onApplied: applied, ask, stamp, signatures, toast, track }),
        exportAnnotationsJsonCommand({ client, onApplied: applied, ask, stamp, signatures, toast, track }),
        detectFlatFieldsCommand({ client, onApplied: applied, ask, stamp, signatures, markPlaces }),
        // ALIGN AND SAME SIZE for the selected form fields (ADR-0193), at the Properties tab's foot.
        // EACH FIELD WHERE IT WAS LAST SENT while a move of it is being written (`placesAhead`).
        ...fieldArrangeCommands({ placed: () => placedFields.map(aheadOfRead), apply: arrangeSelectedFields }),
        copyFieldToPagesCommand({ single: () => singleField, ask, apply: copyFieldToPages }),
        flattenFormCommand({ client, onApplied: applied, ask, stamp, signatures, toast, selectedFields: () => ({ fields: selectedHandles, version: selectionVersion }) }),
        resetFormCommand({ client, onApplied: applied, ask, stamp, signatures, toast, hasFields: formHasFields }),
        tabOrderCommand({ client, onApplied: applied, ask, stamp, signatures, toast, orderByClicking }),
        // EDIT TEXT, a MODE in the tool slot (ADR-0096): it toggles as a drawing
        // tool's command does, and `editing` below is what the mode draws.
        editTextCommand({ activeTool: readTool, onSelect: setToolId }),
        // ADD TEXT, the same mode in its add flavour: a press on the empty page opens a box of new words (ADR-0180).
        addTextCommand({ activeTool: readTool, onSelect: setToolId }),
        // EDIT OBJECT, a MODE in the tool slot with four filters in one ribbon menu (ADR-0264 Decision 8).
        ...editObjectsCommands({ activeTool: readTool, filter: readObjectFilter, onEnter: enterObjects }),
        // BRING FORWARD AND SEND BACKWARD for the selected object (Decision 3).
        ...objectArrangeCommands(objectDeps),
        // ITS FORMATTING (ADR-0180): projections of one table, offered while an editor is open.
        ...textFormatCommands(),
        signatureCommand({
          activeTool: readTool,
          onStart: startSignature,
          onStop: () => {
            setToolId(undefined);
          },
        }),
        handToolCommand({ activeTool: readTool, onSelect: setToolId }),
        selectTextCommand({ onSelect: setToolId, activeTool: readTool }),
        // NO DEPS: it takes the caret to the find bar and searches nothing, so
        // there is no client for it to hold. A command needing none is what a
        // command that acts on a surface looks like.
        findCommand({ settings, presence }),
        // THE TWO LISTS, from their own ribbon sections (the placement audit, 2026-09-23).
        showPanelCommand({ settings, presence },'comments'),
        showPanelCommand({ settings, presence },'forms'),
        movePageCommand({ client, onApplied: applied, ask, stamp, signatures, pagePlanning }, 'earlier'),
        movePageCommand({ client, onApplied: applied, ask, stamp, signatures, pagePlanning }, 'later'),
        // §7's SELECTED-TEXT MENU. The markups dispatch through the one dispatcher, drawn in the
        // tools' own style; *Search* opens the Search panel and seeds the find field.
        ...(() => {
          return [
            textCopy,
            ...markupSelectionCommands(textDeps),
            // WRITE IS THIS COMMAND'S ALONE, not a member of `TextSelectionDeps`: it is the only
            // item in this menu that asks for words, and widening the shared interface would
            // hand five commands a capability none of them may use.
            commentSelectionCommand({ ...textDeps, write }),
            redactSelectionCommand(textDeps),
            searchSelectionCommand(textDeps),
            // THE ASSISTANT'S FOUR (ADR-0088), after the menu's own seven: each names the words
            // and a question, and `askAssistant` reveals the panel that asks it.
            ...assistantSelectionCommands({ selection: () => selectionStore.current(), ask: askAssistant }),
          ];
        })(),
        zoomCommand('in', { onZoomStep: stepZoomBy }),
        zoomCommand('out', { onZoomStep: stepZoomBy }),
        fitCommand('width', { onZoom: changeZoom }),
        fitCommand('page', { onZoom: changeZoom }),
        // STAGE 3's SHAPE TOOLS, registered in both registries under one id
        // each. What these commands do is select; what the drag does is
        // `registries/tools.ts`' business, and the shared id is the join.
        // SPREAD from one list rather than named individually, so the set of
        // tools has one place it is written down.
        ...shapeToolCommands({
          activeTool: readTool,
          onSelect: chooseTool,
          onHold: holdTool,
          // THE PAIR, `azureReady` above — one name for it, not a second spelling here.
          cloudReady: () => azureReady,
          // ONE INPUT: the Anthropic API needs no endpoint setting (ADR-0057).
          claudeReady: () => claudeKeyStored,
        }),
        marksDelete,
        // WRITE IS PASSED PER COMMAND: only the annotation-menu items that ask for words receive it, and widening
        // `SelectionCommandDeps` would hand every selection command a capability none of the others may use.
        editSelectionCommand({ ...selectionDeps, write, wordsOf, ask }),
        replySelectionCommand({ ...selectionDeps, write }),
        applyRedactionMarkCommand({
          client,
          onApplied: applied,
          ask,
          stamp,
          signatures,
          selection: readSelection,
          // `applyRedactionsCommand`'s own reading of the setting, for its reason.
          confirm: () => settings.get(CONFIRM_REDACTION_SETTING.id) !== false,
        }),
        draftReplyCommand({ selection: readSelection, ask: askAssistant }),
        summariseCommentsCommand({ ask: askAssistant }),
        openAssistantCommand({ open: openAssistant }),
        marksCopy,
        selectionPropertiesCommand({ ...selectionDeps, settings, presence }, objectDeps),
        ...nudgeSelectionCommands(selectionDeps, fieldSelectionDeps),
        toggleRulersCommand({ settings }),
        toggleGridCommand({ settings }),
        toggleDarkPageCommand({ settings }),
        toggleFieldHighlightCommand({ settings }),
        toggleLoupeCommand({ settings }),
        toggleSplitViewCommand({ settings }),
        commandPaletteCommand({ onToggle: togglePalette }),
        autoscrollCommand({ autoscrolling: () => autoscrollOn !== undefined && autoscrollOn === readActiveId(), onToggle: toggleAutoscroll }),
        // §7's CHROME VISIBILITY, as commands: a hidden surface is restorable from the palette and
        // a chord because these exist, not because its own control survives being hidden.
        toggleQuickToolbarCommand({ settings }),
        resetFloatBarCommand({ settings }),
        // F6 AND SHIFT+F6 between the panes (WCAG 2.1.1, Windows' convention).
        ...paneCommands(),
        togglePanelCommand({ presence }),
        toggleContextPanelCommand({ presence }),
        // §7'S LAYOUT-MODE SWITCH and §10.3's "Esc returns": one command per mode, and Leave Focus.
        ...layoutModeCommands({ settings }),
        // THE PAGE LAYOUT (ADR-0284): one command per layout and the cover page, all writing the one setting.
        ...pageLayoutCommands({ settings }),
        pageMoveCommand('next', { navigator, settings }),
        pageMoveCommand('previous', { navigator, settings }),
        pageMoveCommand('first', { navigator, settings }),
        pageMoveCommand('last', { navigator, settings }),
        historyCommand('back', { navigator }),
        historyCommand('forward', { navigator }),
        goToCommand(),
      ];
    // THE KEYS A PERSON CHOSE meet the registered ones HERE, once, before the registry is built (ADR-0111), so every
    // projection reads one `shortcut`; a stored choice that no longer passes goes back to its default and is named.
    const chosen = withChosenShortcuts(registered, chosenShortcuts);
    const built = new CommandRegistry(chosen.commands);
    holder.registry = built;
    holder.defaults = registered;
    holder.dropped = chosen.dropped;
    return built;
  }, [
      // THE KEYS A PERSON CHOSE, so a change in the shortcuts dialog rebuilds the registry and the new key works at once.
      chosenShortcuts,
      chooseTool,
      // WHERE A PAGE COMMAND IS PLANNED (ADR-0261), stable for the life of the stores.
      pagePlanning,
      selectionVersion,
      // WHETHER *RESET FORM* EXISTS, which changes when a document's first field list arrives or its last field goes.
      formHasFields,
      setToolId,
      // THE PROVIDERS THIS BUILD REACHES, so `app.info`'s answer rebuilds the registry and the cloud commands appear.
      readCloudProviders,
      readMediaFoundation,
      markBarcode,
      markPlaces,
      orderByClicking,
      holdTool,
      windowEdit,
      startSignature,
      startSpelling,
      showAccessibilityCheck,
      showReadingOrder,
      // THE ZOOM STEP, through the function `+` and `−` ask: a changed step rebuilds them, or they would step by the old.
      stepZoomBy,
      activate,
      aiSetup,
      applied,
      ask,
      // THE DOCUMENT ON SHOW, which *open side by side* needs beside the one the
      // tab menu hands it. Rebuilding the registry when the focused tab changes
      // is the same cheap, deliberate cost the selection already pays.
      readActiveId,
      showSideBySide,
      // *CHOOSE FILE…* in the four second-document dialogs, which closes over the open route.
      openSource,
      // WHETHER *PASTE ANNOTATIONS* EXISTS, which changes when a copy succeeds.
      readHasCopied,
      // WHETHER *UPDATE AVAILABLE* EXISTS, which changes once, when main's answer arrives.
      readUpdateStatus,
      storeOpened,
      // THE PREDICATES' INPUTS: `cloudReady` and the others close over this
      // render's answers, so without these a service's tools would stay hidden
      // however many keys were entered. Each is main's answer to *is a key
      // stored*, never the key.
      azureReady,
      claudeKeyStored,
      docusignKeyStored,
      // *TRANSLATE THIS PAGE* offers the providers with a key, read from this list when it runs.
      storedSecrets,
      // THE PANELS' ONE WRITER (ADR-0146), one per settings store: the commands that show a panel are built over it.
      presence,
      // THE RENDERER'S KEYS (ADR-0171 Decision 7), which Protect keeps a password it sets in. Stable for the app's life.
      stores.keys,
      changeZoom,
      client,
      navigator,
      openCommand,
      openDeps,
      openRecent,
      clearRecent,
      requestClose,
      togglePalette,
      // AUTOSCROLL'S TICK reads which document it runs on, and the toggle starts it on the one in front.
      autoscrollOn,
      // SAVE'S SIGNATURE WARNING, a reader of the store — stable while the store is.
      warnSignatureBreak,
      // THE UNAPPLIED-MARKS QUESTION the save, the exports, print and send take — changes with `stamp`.
      settleMarks,
      // THE OCR COMMANDS' STORED LANGUAGES, the same kind of reader.
      storedOcrLanguages,
      toggleAutoscroll,
      opened,
      readTool,
      // THE SETTINGS COMMAND'S `onSecretsChanged` closes over it, so a key
      // entered in Settings is what the predicates above read next.
      refreshSecrets,
      selectionDeps,
      // *EDIT FIELDS*' selection, clipboard and commands (ADR-0226 Decision 7), rebuilt as the selection moves.
      fieldDesign,
      fieldSelectionDeps,
      // EDIT OBJECT'S: the filter its four commands check, the entry they share, and the pick Delete reads.
      readObjectFilter,
      enterObjects,
      objectDeps,
      settings,
      // THE SIGNATURES QUESTION'S TWO INPUTS (ADR-0149), stable while the store and the opener are.
      signatures,
      track,
      // THE FILE-WRITING COMMANDS' TWO CALLBACKS. Both are stable — `useCallback` over a store
      // and over `setTabs` — so listing them rebuilds the registry never rather than on every
      // render, which is the property that matters here and not their presence in the list.
      toast,
      onSaved,
      onSavedByPerson,
      // Stable for the same reason: a memo over a state setter.
      busy,
      // THE SELECTED-TEXT MENU reads these four: the selection's store its `when` asks, which is stable, so a
      // selection never rebuilds the registry; the one dispatcher, the style a markup is drawn in, and the page that
      // *Comment* asks for words.
      selectionStore,
      placeHeld,
      style,
      write,
      // EDIT COMMENT'S STARTING WORDS, read whole where the walk cut them; bound to the document on screen.
      wordsOf,
      // THE ASSISTANT'S ITEMS (ADR-0088): the one way to ask, and the annotation selection
      // *Draft a reply* reads.
      askAssistant,
      readSelection,
      openAssistant,
      // WHO IS MAKING A MARK AND WHEN (ADR-0103): changes when the person's name for comments does.
      stamp,
      // THE SELECTED FORM FIELDS AND WHERE THEY ARE (ADR-0193), which align and same size read.
      placedFields,
      aheadOfRead,
      selectedHandles,
      arrangeSelectedFields,
      singleField,
      copyFieldToPages,
      // THE MENU BAR'S (ADR-0107): the window's one close, the focused field, and the page's marks for Select all.
      closeWindow,
      focusedField,
      marksOn,
      selectAllOn,
      showStart,
    ]);

  // A CASE'S OBSERVER (`onRegistries`): told each registry the shell builds, never in production.
  useEffect(() => {
    onRegistries?.({ commands: registry, dialogs });
  }, [onRegistries, registry, dialogs]);

  /**
   * What the scroller needs to let a reader draw: the active tool, and where a
   * finished gesture's command goes.
   *
   * ## The THIRD caller of `applyDocumentCommand`, and it is a surface
   *
   * `movePage`'s note names the shape: a drag carries values a registered
   * `run(context)` cannot, so it dispatches outside the registry — and it must
   * do the same four things, or the two drift. An overlay is the same case with
   * a rectangle instead of two indices.
   *
   * ## `undefined` whenever there is nothing to draw on
   *
   * No tool selected, or no document focused, and no overlay is mounted at all.
   * The second half matters as much as the first: a tool left active while the
   * reader closes every tab would otherwise reach for a `docId` that is gone.
   */
  // THE CONTEXT A COMMAND THE PANEL STARTS RUNS WITH, as it is when the person presses the button: kept in a ref by an effect
  // once `context` below exists, since a closure over it here would be a value from a render ago.
  const commandContextRef = useRef<CommandContext | undefined>(undefined);
  // A MEASUREMENT RESHAPE'S LIVE READING (the owner's B1), written by the page overlays and read by the Comment. A page
  // that reports none clears only its own, so an overlay mounting elsewhere during a drag leaves the reading standing.
  const [liveReading, setLiveReading] = useState<LiveReading | undefined>(undefined);
  const onReading = useCallback((page: number, reading: LiveReading | undefined): void => {
    setLiveReading((held) => readingAfter(held, page, reading));
  }, []);
  const drawing = useMemo(() => {
    const tool = tools.get(toolId);
    if (tool === undefined || open === undefined) return undefined;
    const docId = open.docId;
    return {
      tool,
      onCommand: async (command: DispatchableCommand, page?: OverlayPage): Promise<boolean> => {
        // A DRAG OF THE SELECTION is a `placeAnnotation`, which keeps the walk, so the marks stay
        // selected for the next drag — the same route an arrow key takes.
        // A BOX'S READ is shown in a panel with the words (Step 7c): the same command through the same dispatcher, with the
        // answer said instead of left in the page unseen. Its lines are put back by the page the overlay drew at the release.
        if (isRegionRead(command) && page !== undefined) {
          return readRegionInPanel(
            {
              client,
              onApplied: applied,
              ask,
              stamp,
              signatures,
              toast,
              style,
              run: (commandId) => {
                const target = registry.get(commandId);
                const at = commandContextRef.current;
                if (target !== undefined && at !== undefined) void target.run(at);
              },
            },
            docId,
            command,
            page,
          );
        }
        // A NEW FIELD IS SELECTED once the form is read again (ADR-0226 Decision 9): what the form held before it is
        // taken now, so what is new is what was not there.
        if (command.kind === 'createFormField') expectNewFields();
        const moved = await send(docId, command);
        // A LINK ADDED IS SAID (item 14c): PDF.js draws no mark for a link, and its outline is drawn only in the Comment
        // section, while the command palette starts the two link tools from any. A refusal says its own problem.
        if (moved && command.kind === 'addLink') toast('done', LINK_ADDED);
        // A FIELD TOOL IS SPENT BY ONE FIELD (the owner, 2026-10-07): once the create has landed the tool is put down
        // and *Edit fields* holds the new field selected with its properties open (ADR-0226 Decision 9), unless the
        // person kept the tool on with a double click. A refused create leaves it on, since nothing was drawn.
        if (moved && command.kind === 'createFormField' && tool.endsAfterOne === true && keptTool !== tool.id) {
          setToolId(EDIT_FIELDS_TOOL_ID);
          settings.set(CONTEXT_PANEL_TAB_SETTING.id, 'properties');
          presence.show('end');
        }
        return moved;
      },
      selection,
      link: linkSelection,
      onReading,
    };
  }, [applied, ask, client, expectNewFields, keptTool, linkSelection, onReading, open, presence, registry, selection, send, setToolId, settings, signatures, stamp, style, toast, toolId, tools]);

  /**
   * A link pressed on a page or in the Links panel, followed by the one route (ADR-0167): a page link jumps, a web link
   * asks and then `main` opens it. At the version on show, which is the version the page's links were read at; one
   * that moved in between is `main`'s to call stale.
   */
  const onFollowLink = useCallback(
    (followed: FollowedLink): void => {
      if (open === undefined) return;
      void followLink({ client, ask, toast, jumpTo: navigator.jumpTo }, open.docId, open.version, followed);
    },
    [ask, client, navigator.jumpTo, open, toast],
  );
  // OUTLINED WHERE LINKS ARE MADE: the Comment section, whose ribbon holds the two link tools — and WHILE EITHER IS ARMED,
  // wherever the person went since (the owner's review of 2026-10-07: every link on the page shows while one is being made).
  const ribbonSection = useSetting(settings, RIBBON_SECTION_SETTING);
  const linksOutlined = ribbonSection === 'comment' || toolId === LINK_ADDRESS_TOOL_ID || toolId === LINK_PAGE_TOOL_ID;
  /** The Forms section, or *Edit fields* wherever it was chosen: where the Properties tab is the form's (E4). */
  const inFormsSection = ribbonSection === 'forms' || inFieldDesign;
  const fieldsHighlighted = useSetting(settings, FIELD_HIGHLIGHT_SETTING);

  /**
   * What the tool that is on waits for, for the status bar's tool line (ADR-0154 Decision 4). A drawing tool's hint is
   * its own; the three modes sharing the slot without being drawing tools say theirs in `MODE_HINTS`.
   */
  const toolHint = toolId === undefined ? undefined : (tools.get(toolId)?.hint ?? MODE_HINTS.get(toolId));

  /**
   * Edit text's mode on the document on show, or `undefined` when it is off
   * (ADR-0096).
   *
   * ## The tool slot, not a slot of its own
   *
   * `EDIT_TEXT_TOOL_ID` lives in `toolId`, so choosing a drawing tool leaves
   * the mode and choosing Edit text leaves the drawing tool — one question,
   * *what does a press on the page do*, with one answer.
   *
   * ## A refused read says so ONCE, and leaves the mode
   *
   * Every visible page asks for its blocks, so a machine without the editing
   * engine would otherwise raise the same sentence once per page. The first
   * refusal is reported and the mode is left; the others see the mode gone.
   */
  const inEditText = isEditTextTool(toolId);
  /**
   * Recognises one page through the registry's own `document.ocr`, set below once the registry and the context exist: the
   * mode's memo is built before them, and the click that calls it comes after (ADR-0181 Decision 9).
   */
  const recognisePage = useRef<(page: number) => void>(() => undefined);
  const textMode = useMemo<Omit<TextEditing, 'adding' | 'fallbackFace'> | undefined>(() => {
    if (!inEditText || open === undefined) return undefined;
    const { docId } = open;
    /** Whether this mode has reported a refused read already — once per entry into it. */
    const refusal = { reported: false };
    const deps = { client, onApplied: applied, ask, stamp, signatures };
    return {
      mode: 'text',
      version: open.version,
      read: async (page) => {
        // THE PAGE'S REDRAW FIRST. A document's reads run one at a time, first come first served, and a page's blocks take
        // a second or two to read on a page of drawn letters; asked at the moment a write lands, beside the view model the
        // redraw waits for, they went first and the editor stayed open 2.8 to 5.3 s after a 0.7 to 1.6 s write (measured
        // 2026-10-25 on the owner's document 2). Asking the page's view model first puts every read the redraw made in
        // the same moment ahead of this one; it answers in about 10 ms.
        await client['document.viewModel']({ docId, pages: [page] });
        // EVERY PART, read whole at one version (ADR-0130): a dense page is thousands of blocks.
        const answer = await readWholeList(
          (from) => client['document.textBlocks']({ docId, page, from }),
          (part) => part.blocks,
        );
        if (answer.ok) {
          const { version, items, last } = answer.value;
          return {
            version,
            blocks: items,
            truncated: last.truncated,
            formsLeft: last.formsLeft,
            unaddressable: last.unaddressable,
            // EVERY PART CARRIES THE PAGE'S WRITER; the last one's is the page's, read at the same version.
            rewrite: last.rewrite,
            // AND WHETHER IT WAS READ UNPACKED (ADR-0232), which every edit and run-font read of these blocks repeats.
            ...(last.unpacked === true ? { unpacked: true as const } : {}),
          };
        }
        // ONE PAGE'S FAILURE IS SAID ON THAT PAGE, by `EditTextLayer`'s note, and the mode stays on for the pages that
        // read: leaving would take every other page's editing away with it. No window opens for it — a person who opens a
        // document with Edit text on asked for a document, not for a report. Whose failure it was decides the words: the
        // engine refusing the page is the page's, and `internal` is Monstera's and offers to try again.
        if (answer.error.code === 'page-unreadable') return { unread: 'page' };
        if (answer.error.code === 'internal') return { unread: 'monstera', incident: answer.error.incident };
        if (!refusal.reported) {
          refusal.reported = true;
          reportProblem(deps, answer.error);
          // EVERY OTHER REFUSAL is the document's — no engine, a poisoned document, one no longer open — and every page
          // would give it, so the mode ends with its one sentence. Keyed on `engine-unavailable` alone, a poisoned
          // document kept the mode on with every page saying other pages could be edited (VVVVVVV-20). NOT for a document
          // this window closed (ADR-0294): the tool is the application's, and the person closed a document, not the
          // tool, so the next document keeps it.
          if (answer.error.code !== DOCUMENT_CLOSED_HERE) setToolId(undefined);
        }
        return undefined;
      },
      onCommit: (page, block, text, read, formatting) => commitTextBlock(deps, docId, page, block, text, read, formatting),
      blockFaces: (page, block, read) => readBlockFaces(client, docId, page, block, read),
      // EVERYTHING BUT TEXT, which the blocks already are: a refused read is no note rather than a second report, since
      // the note is a courtesy after a write that already landed (B1.6).
      objects: (page, within) => readPageContentBoxes(client, docId, page, within),
      // THE RIGHT-CLICK MENU'S TWO HALVES: the browser's own verbs (the Edit menu's, through the one `windowEdit`) and the
      // spelling checker's answers (the review's, through the one personal dictionary).
      native: windowEdit,
      spell: {
        look: (word) => lookUp({ client, settings }, word),
        keep: (word) => keepWord(settings, word),
      },
      onRestructure: async (page, edits, read, form, kept) => {
        const outcome = await commitBlocks(deps, docId, page, edits, read, form);
        // SAID ONCE THE JOIN IS WRITTEN, never for one refused (the owner's decision of 2026-10-18 on VVVVVVV-18).
        if (kept === true && outcome === 'written') toast('done', TEXT_JOIN_FAMILY_KEPT);
        return outcome;
      },
      // THE SESSION'S ONE FONT LIST (`fontListOf`), read if no picker has read it yet, and the one rule over it.
      familiesOf: async () => {
        const read = await fontListOf(client);
        return (font) => listedFamiliesFor(font, read.families)[0];
      },
      onInsert: (page, insert, read) => commitPageInsert(deps, docId, page, insert, read),
      // ONE BOX, then back to editing what is on the page.
      onAdded: () => {
        setToolId(EDIT_TEXT_TOOL_ID);
      },
      onRecognise: (page) => {
        recognisePage.current(page);
      },
      onLeave: () => {
        setToolId(undefined);
      },
    };
  }, [applied, ask, client, inEditText, open, setToolId, settings, signatures, stamp, toast, windowEdit]);
  // THE ADD FLAVOUR BESIDE THE MODE, not inside it: choosing Add text from Edit text, or leaving it, must not hand every
  // page a new reader and read them all again, which is what a value inside the memo above would do.
  const editing = useMemo<PageListProps['editing']>(
    () => (textMode === undefined ? undefined : { ...textMode, adding: toolId === EDIT_TEXT_ADD_TOOL_ID, fallbackFace }),
    [textMode, toolId, fallbackFace],
  );

  const shownDocId = open?.docId;
  // THE EDITING ENGINE STARTED AS EDIT TEXT OR EDIT OBJECT IS CHOSEN, AND AS THE EDIT SECTION IS SHOWN (ADR-0048's
  // corrections of 2026-10-20 and 2026-10-21; ADR-0264 Decision 9): its first read paid the host's start after the person
  // had pressed, and the Edit section is where both modes are chosen. Asked once each time a document is shown there;
  // what it answers changes nothing here — a host that cannot start is said by the reads and by Help › Components.
  const editingMode = toolId === EDIT_TEXT_TOOL_ID || toolId === EDIT_OBJECTS_TOOL_ID || ribbonSection === 'edit';
  // NOT KEPT RUNNING THERE (ADR-0048's correction of 2026-10-26): one ask as the tab comes into use, and the hosts stop by
  // their idle rule on the tab as anywhere else.
  useEditingEnginesStarted(client, editingMode && shownDocId !== undefined);

  // THE PAGE ON SHOW, which Edit object's reads take first (Decision 9): a ref, so the queue reads it when it picks the
  // next read rather than when the reader was made.
  const onShowRef = useRef(currentPage);
  useEffect(() => {
    onShowRef.current = currentPage;
  }, [currentPage]);
  /**
   * Edit object's read of one page, for the document on show (Decision 9). Its own memo rather than part of the mode's
   * value, so selecting an object does not hand every page a new reader and read them all again.
   *
   * A refused read says so ONCE and leaves the mode, Edit text's rule and its reason. Two reads that answered at
   * different versions are not a refusal: the document moved between them, and the next version reads again.
   */
  const readObjects = useMemo(() => {
    if (toolId !== EDIT_OBJECTS_TOOL_ID || shownDocId === undefined) return undefined;
    const docId = shownDocId;
    const refusal = { reported: false };
    const deps = { client, onApplied: applied, ask, stamp, signatures };
    const withText = showsText(objectFilter);
    // ONE READ AT A TIME, THE PAGE ON SHOW FIRST (`createReadQueue`), made on the first read: the page on show is a
    // ref, read when the queue chooses.
    const queue: { made?: ReturnType<typeof createReadQueue> } = {};
    return async (page: number): Promise<PageObjects | undefined> => {
      queue.made ??= createReadQueue(() => onShowRef.current);
      const answer = await queue.made(page, () => readPageObjects(client, docId, page, withText));
      if (answer.ok) {
        // THE PICK AS THIS READ HAS IT: a text block just edited is found by its words, and any other carried pick takes
        // the box the object has now, before a command is built from it (`refreshPick`).
        setObjectPicked((current) => {
          if (current?.docId !== docId) return current;
          const pick = refreshPick(current.pick, answer.objects, page);
          return pick === undefined ? undefined : pick === current.pick ? current : { docId, pick };
        });
        return answer.objects;
      }
      if (answer.refused !== undefined && !refusal.reported) {
        refusal.reported = true;
        // MONSTERA'S OWN FAILURE IS A NOTE, never a window: this read runs as a document opens with the mode on, and the
        // person asked for the document. The document's own refusals are said as any command's are.
        if (answer.refused.code === 'internal') toast('problem', OBJECT_EDIT_READ_FAILED);
        else reportProblem(deps, answer.refused);
        setToolId(undefined);
      }
      return undefined;
    };
  }, [applied, ask, client, objectFilter, setToolId, shownDocId, signatures, stamp, toast, toolId]);
  /** Edit object's mode on the document on show, or `undefined` when it is off. */
  const objectEditing = useMemo<PageListProps['editing']>(() => {
    if (readObjects === undefined || open === undefined) return undefined;
    const { docId } = open;
    return {
      mode: 'objects',
      version: open.version,
      filter: objectFilter,
      read: readObjects,
      pick: objectSelection,
      onPick: (pick) => {
        setObjectPicked(pick === undefined ? undefined : { docId, pick });
      },
      onCommand: (command, held) => {
        void sendObject(docId, command, held);
      },
      onLeave: () => {
        setToolId(undefined);
      },
    };
  }, [objectFilter, objectSelection, open, readObjects, sendObject, setToolId]);

  /** The one mode the page lists draw: the tool slot holds at most one of them, so at most one is defined. */
  const pageEditing = tabOrderEditing ?? editing ?? objectEditing ?? fieldEditing;

  // The start screen's context: no document focused. `dirty` is false because
  // there is nothing to dirty — not because it is unknown. WHETHER TEXT IS
  // SELECTED is no field of it: a context is copied and kept, and a copy made
  // earlier would hold an old answer. The selected-text commands read the
  // selection when they are asked (`textSelectionCommands.ts`).
  const contextAsked = useMemo(
    () => ({
      docId: open?.docId,
      version: open?.version,
      dirty: false,
      // WHERE THE READER IS, told by the scroller. `undefined` with no document
      // rather than a defaulted `FIRST_PAGE.kernel`: a command that ran against
      // page 0 of a document nobody opened is exactly the plausible-looking
      // action this type exists to make unrepresentable.
      page: open === undefined ? undefined : currentPage,
      // FROM THE PARSER, threaded up by the scroller, for the reason the
      // scroller takes it from there: the view model needs an engine session
      // and this number must exist wherever PDF.js can read the file.
      pageCount: open === undefined ? undefined : pageCount,
      // THE SAME `tabs` THE COMPARE PICKER TAKES, not a second list. ADR-0040's
      // commands name a second document by `DocId` and the shell is what holds
      // the ids; a command reading them from anywhere else would be the second
      // answer `pageCount`'s note above is about.
      openDocuments: tabs,
      // THE ORGANIZE GRID'S TICKED PAGES, read by commands only through `targetPages` (ADR-0104).
      selectedPages: open === undefined ? NO_PAGES : selectedPages,
      // WHETHER THE IN-PLACE EDITOR IS OPEN, which the formatting commands are offered for (ADR-0180).
      editingText: textEditorOpen,
    }),
    [currentPage, open, pageCount, selectedPages, tabs, textEditorOpen],
  );
  // THE ANSWERS IN A STORE THE SURFACES SUBSCRIBE TO, each for the commands it places (ADR-0272): written here after every
  // render with the registry and the base context, and read by nothing in this component, so an answer moving renders the
  // surfaces that draw it and not the shell.
  const [answers] = useState(() => new CommandAnswers(settings, selectionStore));
  useLayoutEffect(() => {
    answers.update(registry, contextAsked);
  }, [answers, registry, contextAsked]);
  const context = contextAsked;
  useEffect(() => {
    commandContextRef.current = context;
  }, [context]);

  /**
   * A PUSH BUTTON PRESSED (ADR-0259) runs its steps for that trigger, each by its own route (`pressButton`). The commands
   * among them travel `applyCarryingFields`, as a fill does, so the field selection is carried past each; a step that
   * shows a page goes through the zoom and the navigator every other way of showing one takes; and a step that is one of
   * the application's own commands (Print) runs that registered command, so its dialogs are the ones the ribbon opens.
   */
  // THE CONTEXT AT THE PRESS, not at the render: the command context moves with the current page, and a press handler
  // that took it was new at every page a scroll passed, so the fill every page slot takes was too, and each page change
  // rendered every slot of the document (`PageList`'s `sameSlotProps`, item 61).
  const onScreen = useOnScreen(context, registry);
  const pressFormButton = useCallback(
    (handle: Extract<PageFill, { readonly press: unknown }>): void => {
      if (activeId === undefined) return;
      const docId = activeId;
      const apply = (command: ButtonStepCommand): Promise<DocVersion | undefined> => {
        let produced: DocVersion | undefined;
        return applyCarryingFields(docId, command, (version) => {
          produced = version;
        }).then((landed) => (landed ? produced : undefined));
      };
      const show = (page: number, zoom: ZoomMode | undefined): void => {
        if (zoom !== undefined) changeZoom(() => zoom);
        navigator.jumpTo(page);
      };
      const run = async (id: ButtonCommandId): Promise<void> => {
        const now = onScreen();
        await now.registry?.availableById(id, now.context)?.run(now.context);
      };
      // A FILE A BUTTON OPENS is settled as a pick is: a tab, the open one brought forward, or the problem said.
      const settleFileOpen = (answer: Parameters<typeof settleButtonFileOpen>[1]): unknown => settleButtonFileOpen(openDeps, answer);
      void pressButton({ client, ask, apply, toast, show, run, settleFileOpen }, docId, {
        page: handle.page,
        index: handle.index,
        name: handle.name,
        trigger: handle.press,
      });
    },
    [activeId, applyCarryingFields, ask, changeZoom, client, navigator, onScreen, openDeps, toast],
  );
  /** The form layer's one way in: a fill, a signature, or a press. */
  const fillOrPress = useCallback(
    (handle: PageFill & { readonly version: DocVersion }): void => {
      if ('press' in handle) pressFormButton(handle);
      else fillFormField(handle);
    },
    [fillFormField, pressFormButton],
  );

  // ESCAPE STOPS the tool that is on (ADR-0154 Decision 4), innermost first: marks selected are let go before the tool
  // is. A key pressed inside a layer that holds its own selection, or in an open block's editor, is answered there and
  // never reaches this.
  const stopTool = useCallback((): boolean => {
    if (toolId === undefined) return false;
    if (selection !== undefined) {
      setPicked(undefined);
      return true;
    }
    // AN OBJECT SELECTED is let go before Edit object is (ADR-0264 Decision 8).
    if (objectSelection !== undefined) {
      setObjectPicked(undefined);
      return true;
    }
    // *EDIT FIELDS* WITH A SELECTION: the first Escape puts the selection down, the second the mode (ADR-0226 Decision 7).
    if (toolId === EDIT_FIELDS_TOOL_ID && designedFields.length > 0) {
      setFieldSelection(undefined);
      return true;
    }
    setToolId(undefined);
    return true;
  }, [designedFields.length, objectSelection, selection, setToolId, toolId]);
  // THE RECOGNISE BUTTON'S TARGET (ADR-0181 Decision 9): the one `document.ocr` command, run for the page the button is on
  // and not for the grid's ticked pages, so what it walks is the page that said it has no text.
  useEffect(() => {
    recognisePage.current = (page: number): void => {
      // WHERE IT EXISTS IN THIS CONTEXT, as a projection shows it (VVVVVVV-30).
      const asked = { ...context, page, selectedPages: NO_PAGES };
      const command = registry.availableById('document.ocr', asked);
      if (command !== undefined) void command.run(asked);
    };
  }, [context, registry]);
  // AN EARLIER VERSION'S HEBREW OR ARABIC, said ONCE for each document opened (ADR-0301 Decision 4), with the way to put it
  // right: the same recognition the toolbar's button starts, on the page it was seen on. Nothing is read unasked.
  const earlierSaid = useRef(new Set<DocId>());
  const onEarlierLayer = useCallback(
    (page: number) => {
      if (shownDocId === undefined || earlierSaid.current.has(shownDocId)) return;
      earlierSaid.current.add(shownDocId);
      toast('problem', TOAST_EARLIER_LAYER, {
        label: TOAST_EARLIER_LAYER_READ,
        run: () => {
          recognisePage.current(page);
        },
      });
    },
    [shownDocId, toast],
  );
  useShortcuts(registry, context, openDialog !== undefined, stopTool);
  useTheme(settings);

  // THE WINDOW'S OWN CONTROLS, painted like the title bar they sit over, from what the bar computed.
  useWindowControlsOverlay(client);

  // A SEPARATE ATTRIBUTE AND A SEPARATE EFFECT, because it is a separate
  // concern: the theme paints the shell and this paints the document. Folding
  // it into `useTheme` would put two unrelated triggers behind one subscription
  // and make a reader work out which of them a change was about.
  useLayoutEffect(() => {
    const root = document.documentElement;
    const apply = (): void => {
      applyDarkPage(root, settings.get(DARK_PAGE_SETTING.id) === true);
    };
    apply();
    // `watch`, not `subscribe`: a stored value arrives as a hydrate, after this runs.
    return settings.watch([DARK_PAGE_SETTING.id], apply);
  }, [settings]);

  /**
   * A document's transport reported its version moved: the tab and the store take it, for the layer on show and every
   * layer behind alike, and nothing is brought forward (CR-DOC-03). The layer on show was handed `opened`, which
   * leaves an existing tab as it is, so the move was dropped and its view stayed bound to a version main answers every
   * range stale at.
   */
  const versionMoved = useCallback(
    (next: OpenedDocument): void => {
      setTabs((current) => current.map((tab) => (tab.docId === next.docId ? { ...tab, ...next } : tab)));
      stores.get(next.docId)?.getState().observed(next.version);
    },
    [stores],
  );

  /**
   * §7's PAGE MENU, with the page right-clicked as the context's page — so every item acts on that page and every
   * `when` is asked about it. On the page holding the selected annotations the annotation group comes first: the
   * selection's page is where its actions belong.
   *
   * ASKED AT THE RIGHT-CLICK by the one menu each list draws (`PageMenuArea`), and given to the layer on show only. A
   * background layer takes `NO_MENU` (ADR-0129): it is inert, so its menu cannot open, and it draws the same area
   * component, so bringing it forward remounts no slot. This changes with the focused context, which a tab switch
   * changes, so it is kept out of `background` — in it, every kept layer re-rendered on every switch.
   */
  const menuAt = useCallback<MenuAt<number>>(
    (page, press) => {
      // THE REDACTION MARK UNDER THE PRESS, where the page's own read holds it: the layer draws that read, so a mark it
      // does not hold is one the document has moved past.
      const under = redactionMarkAt(press);
      const held = under !== undefined && pageMarks.get(page)?.some((mark) => mark.index === under && mark.kind === 'redact') === true;
      const pressedMark = held && context.version !== undefined ? { page, index: under, version: context.version } : undefined;
      // THE RIGHT-CLICKED PAGE, and the selection only when that page is in it: a right-click on a page
      // outside what is ticked means THAT page, so the menu's commands must not act on the ticked ones.
      const at = {
        ...context,
        page,
        selectedPages: context.selectedPages.includes(page) ? context.selectedPages : NO_PAGES,
        ...(pressedMark === undefined ? {} : { pressedMark }),
      };
      // A PRESS ON A MARK THAT IS NOT SELECTED leaves the selection's own items out: beside *Apply this mark* they would
      // delete and edit another one.
      const onSelection = pressedMark === undefined || selection?.items.some((item) => item.index === pressedMark.index) === true;
      const groups = menuGroups(registry, at, [
        ...(pressedMark === undefined ? [] : (['mark'] as const)),
        ...(selectionStore.current()?.page === page ? (['selection'] as const) : []),
        ...(selection?.page === page && onSelection ? (['annotation'] as const) : []),
        // THE SELECTED OBJECT'S MENU on its own page (ADR-0264 Decision 8), the annotation menu's rule.
        ...(objectSelection?.page === page ? (['object'] as const) : []),
        // AND *EDIT FIELDS*' MENU on a page holding a selected field (ADR-0226 Decision 7).
        ...(designedFields.some((each) => each.field.page === page) ? (['field'] as const) : []),
        'page',
      ]);
      return groups.length === 0 ? undefined : { context: at, groups };
    },
    [context, designedFields, objectSelection?.page, pageMarks, registry, selection, selectionStore],
  );

  // ONE DOCUMENT'S CLOSE, for a protected document's *Close*: the same path the tab's × takes.
  const closeOne = useCallback(
    (docId: DocId): void => {
      void requestClose([docId]);
    },
    [requestClose],
  );

  /**
   * What a background layer shares with the layer on show (ADR-0129): every prop that decides the page area's
   * LAYOUT, so a document brought forward is already laid out exactly as it will be shown and nothing re-fits.
   * The rest is the layer's own store or nothing (`DocumentLayer`).
   */
  // THE CERTIFICATION LINE'S COMMANDS (ADR-0295): what is placed on it, projected by the line from the registry with the
  // context of the document on show. Only that layer is handed them, and it takes a new element on every render anyway.
  const lineCommands = useMemo<LineCommands>(() => ({ registry, context }), [registry, context]);

  const background = useMemo<BackgroundLayer>(
    () => ({
      client,
      settings,
      presence,
      // A LAYER BEHIND READS THE ROW'S ANSWER AND NEVER WRITES IT: it is laid out in the same box (ADR-0146).
      measuresRow: false,
      requestPassword,
      onCloseDocument: closeOne,
      documentKeys: stores.keys,
      onVersionMoved: versionMoved,
      menuAt: NO_MENU,
      rulers,
      showGrid,
      unit,
      split,
      secondRenderer,
      tileAbove,
      quality,
      pageBadges,
      smoothScroll,
      layout,
      coverPage,
      onFirstFrame: markFramed,
    }),
    [client, closeOne, coverPage, layout, markFramed, versionMoved, pageBadges, presence, quality, requestPassword, rulers, secondRenderer, settings, showGrid, smoothScroll, split, stores.keys, tileAbove, unit],
  );

  return (
    // THE WINDOW'S BOUNDARY, the outermost one, and INSIDE this component for the reason the
    // page area's is (§10.5a): the tabs, the focused document and the dialog state live above
    // it, so a retry redraws the window around what was open. Before it, the page area's was
    // the only one, so a throw in the title bar, the ribbon, the start screen or a panel
    // outside the view reached the root and React unmounted everything — a blank window,
    // measured 2026-09-21. A throw in THIS function's own body is still out of reach: a
    // boundary catches its children, never its parent.
    <CommandAnswersProvider value={answers}>
    <ErrorBoundary
      fallback={({ reset }) => (
        <main className="m-document-surface">
          <div className="m-window-problem">
            <ViewProblem scope="window" onRetry={reset} />
          </div>
        </main>
      )}
    >
    <main
      className="m-document-surface"
      data-layout={layoutMode}
      // WHILE SIDE BY SIDE IS OPEN the ribbon, the page area and the status bar are hidden rather than unmounted, so
      // closing it returns every document exactly as it was (ADR-0129's layers), and nothing behind it takes focus.
      data-covered-by={sideDocuments === undefined ? undefined : 'side-by-side'}
    >
      {dropOpener === undefined ? null : <DropTarget onFiles={onDroppedFiles} />}
      {/* v5-07's way-out note, over the page in Focus with a document open; it draws itself only while the key
          it names works (`FocusHint`). */}
      {open === undefined ? null : <FocusHint registry={registry} context={context} />}
      {/* THE TITLE BAR, drawn in every mode and with no document too: the
          command search and the layout switcher are the application's, not a
          document's. It carries the open documents, which is what the rest of
          the surface is about — the strip names which document every panel, the
          status bar and every command below refer to. */}
      {/* THE MENU BAR, the window's top row in every mode and with no document too (§10.3, ADR-0107): the system's
          window controls are drawn over its end, and every item in it is a projection of the registry. */}
      <MenuBar registry={registry} context={context} focusBefore={focusedField} recent={recentMenu} />
      <TitleBar registry={registry} context={context} settings={settings}>
        <DocumentTabs
          // §7's TAB MENU, with the right-clicked tab's document as the context's — so *Close* closes
          // that tab. Its page and version are the focused document's only when it IS the focused
          // one: a tab in the background has no page on show, and an item must not act on another's.
          menuAt={(docId) => {
            const at = docId === context.docId ? context : { ...context, docId, version: undefined, page: undefined, pageCount: undefined };
            const groups = menuGroups(registry, at, ['tab']);
            return groups.length === 0 ? undefined : { context: at, groups };
          }}
          tabs={tabStrip}
          activeId={activeId}
          onSelect={activate}
          onClose={(docId) => {
            void requestClose([docId]);
          }}
          // THE REGISTERED COMMAND'S OWN `run`, not a second way to open a
          // document. The strip is where *open another* belongs — it exists
          // exactly when a document is open, which is exactly when the start
          // screen's copy is gone.
          onOpen={() => {
            void openCommand.run(context);
          }}
        />
      </TitleBar>
      {/* THE RAIL AND THE RIBBON, directly under the title bar, which is §10.3's
          order — and INSIDE the document branch, not above it.

          Above it, the ribbon rendered beside the start screen, and `Open a
          document` is placed on both: two buttons with one name, on screen at
          once. That is the duplication this whole surface is supposed to remove,
          arriving through the seam rather than through a hand-written list. A
          `when` on the open command would have been the wrong fix — the command
          is available with no document open, which is exactly when the start
          screen offers it. The ribbon is DOCUMENT chrome; the start screen is
          what there is instead. */}
      {open === undefined ? (
        // ONE GRID AREA for the start screen and its recent list, spanning the rail's
        // column: no rail is drawn with no document (`Ribbon` renders nothing).
        <div className="m-start-area" ref={placeStartArea}>
          <StartScreen
            registry={registry}
            context={context}
            problems={placedProblem?.onStart === true ? placedProblem.problem : undefined}
          />
          {/* THE CRASH REPORT OFFER (ADR-0109), above the recent list and its reopen offer: data with its own
              controls, which draws nothing unless the last run left a report not yet offered. */}
          <CrashReportOffer client={client} toast={toast} />
          {/* BESIDE the projection, not inside it: a recent file is data with a
              control, not a registered command, and registering one per row
              would mean rebuilding the registry whenever the list changed. */}
          {/* KEYED ON THE READS, so emptying the list from Settings remounts it and it asks main again. */}
          <RecentFiles
            key={recentReads}
            client={client}
            openRecent={openRecent}
            onClear={async () => {
              await clearRecent.run(context);
            }}
          />
          {/* THE FIRST-RUN AI OFFER (see `setupOffered`), after the recent list so arriving with main's answer moves
              nothing a person may already be pointing at. */}
          {setupOffered ? (
            <AiSetupOffer
              onSetUp={() => {
                void aiSetup.run(context);
              }}
              onSkip={() => {
                settings.set(AI_SETUP_AT_START_SETTING.id, false);
              }}
            />
          ) : null}
          {/* THE FOOTER, after the recent list because §10.3 puts it there (see `StartFooter`). */}
          <StartFooter
            context={context}
            // THE COPYRIGHT HOLDER'S SITE, by its place name: `main` holds the address (R5, ADR-0095).
            onPublisher={() => {
              void client['app.openWebPage']({ page: 'publisher' });
            }}
            registry={registry}
            version={appVersion}
          />
        </div>
      ) : (
        // THE ERROR BOUNDARY, AND ITS POSITION IS THE GUARANTEE (§10.5a).
        //
        // It sits HERE — inside this component, around the view — rather than
        // around `<App>`, and that placement is what makes "reload is cheap"
        // true rather than hopeful. `open`, `zoomMode`, `currentPage` and the
        // scroll request all live in this component, ABOVE the boundary, so a
        // reset re-renders the view from state the failure never touched: the
        // same document, the same page, the same zoom. A boundary around the
        // whole app would have to restore all three, and a restore is a
        // mechanism that can be wrong where a position cannot (B5).
        //
        // ONE BOUNDARY PER DOCUMENT, inside its layer and keyed with it
        // (`DocumentLayer`), so one document's caught error is never shown over
        // another's — a boundary that latches is a document you cannot open.
        //
        // THE RETRY'S REMOUNT STARTS WHERE THE READER WAS, because the scroller
        // reveals its `startAt` itself on mount. Holding the state above the
        // boundary was not enough alone — measured: a reset remounts the scroller,
        // which seeded its first page and reported it, so a reader who threw on
        // page 40 came back to page 1 with every piece of state intact. The retry
        // re-issued a `goTo` for that until 2026-09-18, when the reveal moved into
        // the scroller because an edit remounted it too (until 2026-10-01) and no
        // caller's request can reach the scroller that mounts after it
        // (`PageList`'s `revealedStart`).
        <>
        <Ribbon
          registry={registry}
          context={context}
          settings={settings}
          showing={showing}
        />
        {/* THE BODY AREA, one element whatever the view renders: a scroller, a
            loading placeholder or a failed canvas. Each of those is otherwise a
            grid item the shell would have to name, and a new state would land in
            no area. */}
        <div className="m-body-area">
        {/* ONE LAYER PER OPEN DOCUMENT, the background ones hidden and kept (ADR-0129): §6's *tab switching
            changes which store the UI reads — nothing is snapshotted, restored, or re-parsed*. The active layer
            renders this element; a background layer renders the same component with its own store's page and
            zoom, so a switch changes props and never remounts. Each layer carries its own boundary, keyed with it. */}
        {tabs.map((tab) => (
        <DocumentLayer
          key={tab.docId}
          tab={tab}
          store={stores.get(tab.docId)}
          background={tab.docId === open.docId ? undefined : background}
          onArrived={tab.docId === arriving ? arrived : undefined}
          lineCommands={tab.docId === open.docId ? lineCommands : undefined}
          parked={parked.has(tab.docId)}
        >
        {/* THE ELEMENT ONLY FOR THE LAYER ON SHOW: a layer behind draws its own, and handed this one too it would
            take a new prop on every render here and could never skip one. */}
        {tab.docId !== open.docId ? undefined : (
        <PageCanvas
          client={client}
          document={open}
          held={heldLooks}
          plans={pagePlans}
          onVersionMoved={versionMoved}
          onFirstFrame={markFramed}
          onCurrentPage={viewed}
          onPageBox={pageBoxed}
          mode={zoomMode}
          onZoomStep={stepZoomBy}
          onShownZoom={showedZoom}
          goTo={goTo}
          onWentTo={wentTo}
          onPageCount={counted}
          current={currentPage}
          onJump={navigator.jumpTo}
          onMove={movePage}
          onSwap={swapPages}
          // THE SECTION ALONE DECIDES: a tool armed in Organize takes the reader to Home (`setToolId`), so an armed tool
          // never meets the grid — whose drag took the drag meant to draw a barcode (the owner's recording of
          // 2026-10-07) — and the rail never names a view that is not on show (the owner's 14a).
          organize={organize}
          loupe={loupe}
          drawsPages={!longHidden}
          onShowable={undefined}
          showsOpening
          rulers={rulers}
          showGrid={showGrid}
          onFollowLink={onFollowLink}
          onEarlierLayer={onEarlierLayer}
          linksOutlined={linksOutlined}
          fieldsHighlighted={fieldsHighlighted}
          onFillField={fillOrPress}
          fieldSelection={fieldSelectionForPages}
          unit={unit}
          split={split}
          drawing={drawing}
          editing={pageEditing}
          // THE WINDOW'S REQUEST, which the pane draws only where it is this document's (`useWritingOn`).
          writings={writings}
          panning={toolId === HAND_TOOL_ID}
          // THE REVIEW'S WORD OVER THE FIND BAR'S MATCHES while a review shows one: one highlight on the page, and App
          // its one writer (ADR-0156's correction). The find bar's own state is untouched.
          search={spellingHighlight ?? search ?? undefined}
          // THE ACCESSIBILITY TAB'S MARK (ADR-0183), drawn over the page it is on.
          spotlights={spotlights}
          secondRenderer={secondRenderer}
          tileAbove={tileAbove}
          quality={quality} pageBadges={pageBadges} smoothScroll={smoothScroll} layout={layout} coverPage={coverPage}
          autoscroll={autoscrollOn === open.docId ? AUTOSCROLL_PIXELS_PER_SECOND[autoscrollSpeed] : undefined}
          onAutoscrollEnd={stopAutoscroll}
          requestPassword={requestPassword}
          onCloseDocument={closeOne}
          documentKeys={stores.keys}
          settings={settings}
          presence={presence}
          measuresRow
          // §10.3's RIGHT CONTEXTUAL PANEL, built here where its state lives, and hosted by
          // `PageCanvas`' row beside the page area (design pass D).
          // §10.3's FLOATING QUICK TOOLBAR, placed inside the page area it floats over (pass F).
          quickToolbar={
            <>
              <QuickToolbar registry={registry} context={context} settings={settings} />
              {/* WHILE A TAB ORDER IS BEING CLICKED, what to do and the two ways out, over the page it is clicked on. */}
              {tabOrderLive ? (
                <TabOrderBar
                  count={tabOrdering.picked.length}
                  onCancel={() => {
                    setTabOrdering(undefined);
                  }}
                  onSet={setClickedOrder}
                />
              ) : null}
            </>
          }
          menuAt={menuAt}
          contextPanel={
            <ContextPanel
              assistant={
                // ONLY FOR A DOCUMENT WITH ITS STORE: the conversation lives in that store, so the panel has nothing
                // to hold one in otherwise and is not drawn.
                activeId === undefined || store === undefined ? null : (
                // THE ASSISTANT TAB (ADR-0083). It takes the same stored-secret list the
                // other key-gated surfaces take, so *which providers have a key* is
                // answered in one place, and the event subscriber `App` was given.
                //
                // THE FOCUSED DOCUMENT AND ITS STORE (ADR-0088): the conversation lives in the
                // store, and a citation goes to its page through the navigator every other
                // jump takes, so Back returns from it.
                <AssistantPanel
                  client={client}
                  toast={toast}
                  settings={settings}
                  focused={{ docId: activeId, store, page: currentPage }}
                  onGoTo={navigator.jumpTo}
                  // EVERY OPEN TAB, for *All Open Docs*, and the jump its citations take to another one (ADR-0134).
                  openDocuments={assistantDocuments}
                  onGoToDocument={goToDocument}
                  // NO DOCUMENT BESIDE, so *Left · Right · Both* is not offered (ADR-0089). Its second document came
                  // from the compare pane, which Side by Side replaced; Side by Side covers this panel while it is
                  // open, so the two-document ask has no route until the owner decides where it belongs (ADR-0131).
                  onReply={dispatch}
                  onNote={noteFromAnswer}
                  request={assistantRequest}
                  handled={assistantHandled}
                  onHandled={setAssistantHandled}
                  storedSecrets={storedSecrets}
                  subscribe={subscribe}
                />
                )
              }
              // THE SPELLING TAB (ADR-0156), over the focused document's review, which its store holds.
              spelling={store === undefined ? null : <SpellingPanel deps={spellingDeps} store={store} settings={settings} />}
              settings={settings}
              presence={presence}
            >
              {/* THE SELECTED MARKS' STYLE, changed as each control is used, or with nothing
                  selected the authoring settings (ADR-0102). */}
              {/* SELECTED FORM FIELDS take the tab while no mark or object is selected (ADR-0193): the tool slot
                  holds one of them at a time, and a field is selected from the Fields list or the page. */}
              {/* WORDS BEING EDITED IN PLACE take the tab while the editor is open (the owner's K11): the formatting that
                  floated over the page in a bar. */}
              {textEditorOpen ? (
                <TextFormatPanel fonts={fontList} documentFonts={documentFonts} />
              ) : selectedHandles.length > 0 && selection === undefined && objectSelection === undefined ? (
                <FieldPropertiesPanel
                  context={context}
                  documentFonts={fieldDocumentFonts}
                  fonts={fieldFontList}
                  known={formFieldList.fields.map((field) => ({ name: field.name, kind: field.kind, options: field.options }))}
                  onEdit={editSelectedFields}
                  pageCount={pageCount ?? 0}
                  read={readFieldProperties}
                  readActions={readButtonActions}
                  registry={registry}
                  selected={selectedHandles}
                  version={open.version}
                />
              ) : inFormsSection && selection === undefined && objectSelection === undefined ? (
                // NOTHING SELECTED IN FORMS (the owner's E4): the form's settings, never a mark's colour and opacity.
                <FormSettingsPanel settings={settings} />
              ) : linkSelection !== undefined && pageCount !== undefined ? (
                // A LINK PICKED WITH THE SELECT TOOL (the owner's O6(c)): where it goes, changed by one `editLink`. Keyed on
                // the link and its version, so what is typed belongs to the link it was typed for.
                <LinkProperties
                  key={`${String(linkSelection.page)}:${String(linkSelection.index)}@${String(linkSelection.version)}`}
                  onEdit={dispatch}
                  onFollow={onFollowLink}
                  pageCount={pageCount}
                  selected={linkSelection}
                />
              ) : (
                <PropertiesPanel
                  measuring={toolId !== undefined && MEASURE_TOOL_IDS.has(toolId)}
                  reading={liveReading}
                  context={context}
                  onComment={commentSelection}
                  wordsOf={wordsOf}
                  onAuthor={authorSelection}
                  onResize={resizeSelection}
                  onRestyle={restyleSelection}
                  registry={registry}
                  selection={selection}
                  settings={settings}
                  fonts={markFontList}
                  objectMode={toolId === EDIT_OBJECTS_TOOL_ID}
                  object={objectSelection === undefined ? undefined : { pick: objectSelection, onRecolour: recolourObject }}
                />
              )}
            </ContextPanel>
          }
          // §10.3's DOCUMENT PANELS other than Pages, built here where their state lives.
          // `PageCanvas` hosts them beside the thumbnail strip, which needs its document
          // view; one of the seven shows at a time (`DocumentPanel`).
          panels={{
            // THE ACCESSIBILITY TAB (ADR-0265): the check and the page's reading order, for this document.
            accessibility: store === undefined ? null : <AccessibilityPanel deps={accessibilityDeps} store={store} />,
            // THE OUTLINE, keyed on the document rather than the page — it is a
            // property of the document — and the links on the page beside it: both
            // are things a person jumps to, which is what a bookmark is.
            bookmarks: (
              <>
                <DestinationsPanel
                  client={client}
                  docId={open.docId}
                  version={open.version}
                  onJump={navigator.jumpTo}
                />
                <LinksPanel
                  client={client}
                  docId={open.docId}
                  page={context.page}
                  version={open.version}
                  onFollow={onFollowLink}
                  onOutline={dispatch}
                />
              </>
            ),
            // Keyed on the version: every drawing tool moves it, so the list is re-read
            // after the rectangle just drawn and after an undo of it.
            comments: (
              <AnnotationsPanel
                client={client}
                docId={open.docId}
                onJump={navigator.jumpTo}
                onRemove={removeAnnotation}
                version={open.version}
              />
            ),
            // Keyed on the version, and every control writes, so a row from a previous
            // version's walk would fill a field by arithmetic.
            forms: (
              // THE FIELD MENU on a right-click in the list (the owner's D2): the same registered commands as *Edit
              // fields*' menu, which read the selection the list made while the list has the focus. ALWAYS the field
              // menu, never one chosen by the selection: the area renders a different tree with and without a menu, so
              // switching on the selection remounted the list and took the focus from the row just clicked.
              <ContextMenuArea context={context} menus={FIELD_MENU} registry={registry}>
                <FormsPanel
                  client={client}
                  docId={open.docId}
                  onFill={fillFormField}
                  onFlatten={flattenActiveForm}
                  onJump={navigator.jumpTo}
                  onProperties={showFieldProperties}
                  onSelect={(page, index, mode, ordered) => {
                    selectField(page, index, mode, ordered, true);
                  }}
                  selected={selectedFieldKeys}
                  version={open.version}
                />
              </ContextMenuArea>
            ),
            // Keyed on the version: its own toggle is a command that moves it.
            layers: (
              <LayersPanel client={client} docId={open.docId} onToggle={setLayerVisibility} version={open.version} />
            ),
            // E2's substrate, reached by a person. `onHighlight` is the setter itself,
            // which React keeps stable, and `commands` are the three every dispatch takes.
            search: (
              <FindBar
                client={client}
                docId={open.docId}
                version={open.version}
                page={context.page}
                pageCount={pageCount}
                onJump={navigator.jumpTo}
                onHighlight={setSearch}
                seed={findSeed}
                commands={{ client, onApplied: applied, ask, stamp, signatures }}
              />
            ),
          }}
        />
        )}
        </DocumentLayer>
        ))}
        </div>
        </>
      )}
      {/* SIDE BY SIDE (ADR-0131), over the ribbon, the page area and the status bar, below the title bar. */}
      {sideDocuments === undefined ? null : (
        <SideBySide
          client={client}
          documents={tabs}
          left={sideDocuments.left}
          right={sideDocuments.right}
          onPick={pickBeside}
          onOpenFile={openBeside}
          onClose={closeSideBySide}
          draw={drawForComparison}
          preferences={sidePreferences}
        />
      )}
      {palette ? (
        <CommandPalette registry={registry} context={context} onClose={closePalette} />
      ) : null}
      {/* NOTHING WITH NO DOCUMENT, for `QuickToolbar`'s reason: a status bar
          reporting page 1 of 0 at 100% over the start screen is a control that
          describes nothing. */}
      {open === undefined || pageCount === undefined ? null : (
        <StatusBar
          name={open.name}
          page={currentPage}
          pageCount={pageCount}
          zoom={shownZoom}
          // THE SAME `jumpTo` a key, a thumbnail and an outline entry dispatch,
          // so a typed page is recorded in the history exactly as those are.
          onGoTo={navigator.jumpTo}
          // THE SAME setter the fit commands take, so the slider has no second owner.
          onZoom={changeZoom}
          // The bar's buttons are projected from here (ADR-0067).
          registry={registry}
          context={context}
          saved={saved}
          byteLength={open.byteLength}
          // WHAT THE TOOL THAT IS ON WAITS FOR, by its own hint, so the bar names nothing itself.
          toolHint={toolHint}
        />
      )}
      {/* ALWAYS MOUNTED, unlike the status bar above and deliberately so: a live region
          announces what changes inside it, so a strip that arrived with its first message
          would be the change itself and a screen reader would hear nothing. It is also
          outside the `open === undefined` guard because a toast outlives the document that
          raised it — the close path's *Save* confirms a save whose tab is already gone. */}
      {/* THE REVIEW NOTE (ADR-0299): drawn only when main says a request is due and the window is calm, and outside the
          document guard because it is about the application rather than the file on screen. The hand and the pointer are
          tools a person reads with; any other tool in the slot is work on the page. */}
      <ReviewPrompt
        client={client}
        settings={settings}
        toast={toast}
        busy={
          dialogShown || palette || closing || (toolId !== undefined && toolId !== HAND_TOOL_ID && toolId !== SELECT_TOOL_ID)
        }
        storeOpens={storeOpens}
      />
      {/* ALWAYS MOUNTED, for the toast strip's reason: a live region announces what changes inside it. */}
      <div aria-live="polite" className="m-busy">
        {busyNote === undefined ? null : (
          <p className="m-busy__note">{_(busyNote.message, busyNote.values)}</p>
        )}
      </div>
      <ToastStrip
        toasts={toasts}
        dismissLabel={TOAST_DISMISS}
        onDismiss={dismissToast}
        lifetime={TOAST_LIFETIME}
        anchored={tabs.length > 0}
      >
        {/* THE ONE PLACE work in progress is shown, over a document and over the start screen alike (the owner's O9). */}
        <TaskNotice task={task} />
      </ToastStrip>
      {/* The ONE mount point. `DialogHost` renders nothing when none is open —
          not a hidden dialog — so this is not a control that renders and does
          nothing; it is the seam every dialog arrives through. */}
      <PageSourcesContext.Provider value={pageSources}>
        <DialogHost
          registry={dialogs}
          closeLabel={CLOSE_LABEL}
          open={openDialog}
          onClose={close}
          onResolve={resolveDialog}
          onUpdate={reportDialog}
        />
      </PageSourcesContext.Provider>
    </main>
    </ErrorBoundary>
    </CommandAnswersProvider>
  );
}

/**
 * Dispatches a registered chord from a real key press.
 *
 * ## The map is built once per registry, not once per key
 *
 * `shortcutsFor` walks every command and throws on a collision, so building it
 * inside the handler would turn a startup error into one that fires on the first
 * keystroke — and would rebuild it on every press for a set that cannot change
 * between them.
 *
 * ## `preventDefault` only when the chord was CLAIMED
 *
 * `dispatchChord` answers `unclaimed` for a chord no available command declares,
 * and the browser must keep that one: an application that swallowed every
 * shortcut to run nothing is the bug report nobody can reproduce. So the answer
 * decides, which is why `run` is not awaited — the caller needs the verdict
 * before the event finishes, and a promise arrives too late for
 * `preventDefault`.
 *
 * Bound to the document rather than to the surface: a shortcut is an application
 * affordance, and one that only worked while a particular element had focus
 * would be a shortcut users report as intermittent.
 *
 * ## Escape stops the tool before any command takes the key
 *
 * The innermost state a person is in goes first, as a dialog's, the palette's and Edit text's Escape already do, each
 * before this handler: so in Focus a first Escape stops the tool and a second leaves Focus. A gesture in flight is
 * nearer still, and the drawing surface stops that Escape before it reaches the document. Not a command, because a
 * chord names one command and `view.leave-focus` holds Escape; `stopTool` answers whether there was a tool to stop.
 */
function useShortcuts(
  registry: CommandRegistry,
  context: CommandContext,
  dialogOpen: boolean,
  stopTool: () => boolean,
): void {
  const map = useMemo(() => shortcutsFor(registry), [registry]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      // EVERY KEY while a registered dialog is open is the dialog's (ADR-0111 Decision 5): PageDown in the shortcuts
      // list turned the page behind it, and the list could not capture a key without the old one running. Read from
      // the dialog host's own state — the command palette is not one of its dialogs, so its own Ctrl+K still closes it.
      if (dialogOpen) return;
      // A KEY OF AN OPEN COMPOSITION is the input method's, Escape among them (`composing`).
      if (composing(event)) return;
      // A KEY THE FOCUSED FIELD ANSWERS ITSELF is left to it — `fieldOwnsChord`
      // says which, once.
      if (fieldOwnsChord(event.target, event)) return;
      // AND ONE A FOCUSED CONTROL MOVES BY — a slider, a list, a menu.
      if (controlOwnsChord(event.target, event)) return;
      const bare = !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey;
      if (event.key === 'Escape' && bare && stopTool()) {
        event.preventDefault();
        return;
      }
      // CLAIMED EITHER WAY: a held key's repeat of a once-per-press command is still that command's chord.
      if (dispatchChord(registry, map, event, context).kind !== 'unclaimed') {
        event.preventDefault();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return (): void => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [context, dialogOpen, map, registry, stopTool]);
}

/**
 * Applies the theme setting to the root element, and keeps applying it.
 *
 * **This is what makes the setting a setting rather than a registered key.**
 * §10.4's rule for a setting is the wired-tools rule one layer down — a key
 * nothing reads is the display-only sin — so the first one has to be read by a
 * shipped path. It is: `tokens.css` remaps every token under `[data-theme]`, so
 * writing the attribute is the whole of applying it and no component consults
 * this value again.
 *
 * Subscribed rather than read once. The store is not React state, so a value
 * changed by a settings dialog would otherwise take effect on the next unrelated
 * render — which is the shape where a preference appears to work intermittently.
 */
export function useTheme(settings: SettingsStore): void {
  // A LAYOUT effect, and the difference is a frame the user can see.
  //
  // Stored settings arrive one IPC round trip after the first paint — nothing
  // waits for them, because a renderer whose first paint depends on main shows a
  // blank window when main is absent. So the theme arrives late by construction,
  // and `useEffect` would apply it AFTER the browser paints, making the
  // correction a visible flash rather than an invisible one. `useLayoutEffect`
  // runs before paint, so the frame that would have shown the wrong theme is
  // never presented.
  useLayoutEffect(() => {
    const root = document.documentElement;
    const apply = (): void => {
      const highContrast = highContrastWanted();
      applyAppearance(root, settings.get(THEME_SETTING.id) as Theme, highContrast);
      // THE ACCENT IS NOT APPLIED UNDER HIGH CONTRAST. `tokens.css`' `hc` block
      // picks colours that clear against a black ground deliberately, and a
      // user accent layered over them would be the one colour in that theme
      // nobody has checked. Cleared rather than skipped, so turning the
      // platform setting on removes an accent that was already applied.
      const refusal = applyAccent(
        root,
        highContrast ? 'theme' : (settings.get(ACCENT_SETTING.id) as string),
      );
      // A REFUSED ACCENT IS NOT SILENT, and it is not a dialog either: the
      // setting is stored and the theme is correct without it, so the user's
      // next action is unaffected. What a refusal needs is to be findable, and
      // the log is where a diagnostic goes.
      if (refusal !== undefined) console.warn(`Accent not applied: ${refusal}`);
    };
    apply();

    // RE-APPLIED WHEN THE PLATFORM CHANGES ITS MIND, which is the half a
    // settings subscription cannot see: high contrast is turned on outside this
    // application, and a shell that only re-read on a settings change would
    // keep the old theme until the reader happened to change something.
    const watched = HIGH_CONTRAST_QUERIES.map((query) => window.matchMedia(query));
    for (const query of watched) query.addEventListener('change', apply);

    // `watch`, not `subscribe`: the stored theme arrives as a hydrate one round trip
    // after this first applies the fallback, and a hydrate names no single id.
    const unsubscribe = settings.watch([THEME_SETTING.id, ACCENT_SETTING.id], apply);

    // MOTION, from the setting and the platform together (`applyMotion`), re-applied when either changes.
    const motion = (): void => {
      applyMotion(root, settings.get(REDUCE_MOTION_SETTING.id) === true);
    };
    motion();
    const motionQuery = window.matchMedia(REDUCED_MOTION_QUERY);
    motionQuery.addEventListener('change', motion);
    const unsubscribeMotion = settings.watch([REDUCE_MOTION_SETTING.id], motion);

    return (): void => {
      for (const query of watched) query.removeEventListener('change', apply);
      unsubscribe();
      motionQuery.removeEventListener('change', motion);
      unsubscribeMotion();
    };
  }, [settings]);
}

type PageCanvasProps = Parameters<typeof PageCanvas>[0];

/** {@link App}'s `background`: the layout-deciding props a background layer shares with the one on show. */
type BackgroundLayer = Pick<
  PageCanvasProps,
  | 'client'
  | 'settings'
  | 'presence'
  | 'measuresRow'
  | 'requestPassword'
  | 'onCloseDocument'
  | 'documentKeys'
  | 'onVersionMoved'
  | 'menuAt'
  | 'rulers'
  | 'showGrid'
  | 'unit'
  | 'split'
  | 'secondRenderer'
  | 'tileAbove'
  | 'quality'
  | 'pageBadges'
  | 'smoothScroll'
  | 'layout'
  | 'coverPage'
  | 'onFirstFrame'
>;

const IGNORE = (): void => undefined;
/** A background layer's document panels: none mounted, so nothing behind the reader asks main for anything. */
const NO_PANELS: PageCanvasProps['panels'] = { bookmarks: null, comments: null, forms: null, layers: null, search: null, accessibility: null };

/**
 * One open document's page area, kept for as long as the document is open (ADR-0129).
 *
 * ## The same `PageCanvas` whether on show or behind
 *
 * §6 says tab switching re-parses nothing, and the page area was unmounted with every switch: each one opened a
 * new parser and drew from nothing, so a switch showed a blank strip, then a blank page at 100%, then the page at
 * its fit (the owner's review of 0.1.6.0, 2026-10-01). Now every open document has a layer. The one on show
 * renders the element `App` builds; a background layer renders a `PageCanvas` of its own at the same position,
 * so React keeps the instance across a switch — its parser, its drawn pages and thumbnails, its scroll offset —
 * and only the props change.
 *
 * ## Behind, it shares the layout and nothing else
 *
 * Everything that decides the page area's size is the shared `background`: rulers, the split, the page layout,
 * the side panels' widths (their settings, read by an empty `ContextPanel` shell). So its fit resolves to what
 * it will be on show. What it does NOT get is anything that acts: no tool, no search, no compare, no reporting
 * into `App`'s state, which belongs to the document on show. Its page and zoom come from its own store, which
 * is where they live (§6).
 *
 * ## Hidden, never removed from layout
 *
 * `visibility: hidden` over the same box (`app.css`), not `display: none`: a box with no layout loses its scroll
 * offset and its observers report every page gone, which would unmount the very canvases this keeps. `inert`
 * and `aria-hidden` take it out of the focus order, find-in-page and the accessibility tree.
 *
 * ## Memoised, so a switch renders two layers and not all of them
 *
 * A layer behind takes the same `tab`, `store` and `background` on every render of `App`, so it skips each one —
 * a tab switch renders the layer leaving and the layer arriving, and none of the others. Before 2026-10-02 every
 * layer was handed the focused context through the page menu and the element on show as `children`, so every
 * render of `App` rendered every kept document's every page and thumbnail: measured in Chromium 151 with a 5-page
 * and a 40-page document, 194 page slots and 160 thumbnails rendered across one switch (item D.b).
 */
const DocumentLayer = memo(function DocumentLayer({
  tab,
  store,
  background,
  onArrived,
  parked,
  children,
  lineCommands,
}: {
  readonly tab: OpenDocument;
  readonly store: DocumentStore | undefined;
  /** The shared props when this layer is behind; `undefined` when it is the one on show. */
  readonly background: BackgroundLayer | undefined;
  /**
   * Told when this layer may be shown, while it is COMING FORWARD (`App.arrived`), else `undefined`: still hidden
   * behind the one on show, it draws its pages and says when they are drawn, so the switch shows a finished page from
   * its first frame.
   */
  readonly onArrived: ((docId: DocId) => void) | undefined;
  /**
   * Whether this layer is PARKED (ADR-0129's correction of 2026-10-17): behind, it mounts nothing; coming forward, it is
   * rebuilt hidden and waits for its viewport to be drawn, never for its *Opening* state alone.
   */
  readonly parked: boolean;
  /** The `PageCanvas` element `App` builds for the document on show, and only for it. */
  readonly children?: ReactElement | undefined;
  /** The certification line's commands (ADR-0295), for the layer on show; behind, the line is hidden with the layer. */
  readonly lineCommands?: LineCommands | undefined;
}): ReactElement {
  const state = useSyncExternalStore(store?.subscribe ?? NO_DOCUMENT_SUBSCRIBE, () => store?.getState());
  const behind = background !== undefined;
  // PARKED AND STAYING BEHIND: nothing mounted, so the parser, its worker and the layout are released. The box stays so
  // the layer comes forward in the same place in the tree.
  if (behind && parked && onArrived === undefined) {
    return <div className="m-document-layer" data-document-layer="parked" aria-hidden inert />;
  }
  return (
    <div
      className="m-document-layer"
      data-document-layer={behind ? 'background' : 'active'}
      aria-hidden={behind ? true : undefined}
      inert={behind}
    >
      {/* THE CERTIFICATION LINE (ADR-0291's amendment), this document's own, above its pages: a row that does not grow. */}
      {state?.certificationLine == null ? null : <CertificationLine commands={lineCommands} line={state.certificationLine} />}
      <ErrorBoundary
        fallback={({ reset }) => (
          <ViewProblem
            onRetry={() => {
              reset();
            }}
          />
        )}
      >
        {behind ? (
          <PageCanvas
            {...background}
            document={tab}
            onEarlierLayer={undefined}
            onPageBox={IGNORE}
            onCurrentPage={state?.viewing ?? IGNORE}
            mode={state?.zoom ?? DEFAULT_ZOOM}
            onZoomStep={IGNORE}
            onShownZoom={IGNORE}
            goTo={undefined}
            onWentTo={IGNORE}
            onPageCount={state?.counted ?? IGNORE}
            loupe={false}
            // NOTHING DRAWN BEHIND (ADR-0129, corrected 2026-10-14): the parse and the layout are kept, the pixels given
            // back — until the layer is arriving, when it draws out of sight and reports it.
            drawsPages={onArrived !== undefined}
            onShowable={onArrived}
            // A PARKED LAYER WAITS FOR ITS PAGES: its *Opening* state is not a finished screen for a document that had one.
            showsOpening={!parked}
            current={state?.page ?? FIRST_PAGE.kernel}
            onJump={IGNORE}
            onMove={IGNORE}
            onSwap={IGNORE}
            organize={undefined}
            drawing={undefined}
            editing={undefined}
            // NO LINKS BEHIND: a hidden page is pressed by nobody, so its links are not read (ADR-0167).
            onFollowLink={undefined}
            linksOutlined={false}
            fieldsHighlighted={false}
            // NOR ITS FIELDS (ADR-0168), for the links' reason.
            onFillField={undefined}
            fieldSelection={undefined}
            // NOT DRAWN BEHIND: a request is drawn only while its document is on show, from its draft.
            writings={undefined}
            panning={false}
            search={undefined}
            spotlights={undefined}
            autoscroll={undefined}
            onAutoscrollEnd={IGNORE}
            panels={NO_PANELS}
            contextPanel={
              <ContextPanel settings={background.settings} presence={background.presence} assistant={null} spelling={null}>
                {null}
              </ContextPanel>
            }
            quickToolbar={null}
          />
        ) : (
          (children ?? null)
        )}
      </ErrorBoundary>
    </div>
  );
});

/**
 * Page 1 of the open document, rasterised.
 *
 * ## The view is owned by an effect, and torn down by its cleanup
 *
 * A parser, a worker and a transport are resources with a lifetime, and the
 * lifetime that matters is *this component is showing this document at this
 * version*. Opening in an effect and closing in its cleanup makes that the
 * language's job rather than a rule somebody follows — including on the paths
 * that are easy to forget: a version bump, an unmount mid-parse, and a second
 * document opened before the first finished.
 *
 * ## `cancelled` exists because `await` has no undo
 *
 * React can unmount between the `await` and the render, and the view opened by
 * an effect that has already been cleaned up would never be closed by anything.
 * The flag is read after every suspension point for that reason.
 */
function PageCanvas({
  client,
  document: open,
  held,
  plans,
  requestPassword,
  documentKeys,
  onVersionMoved,
  onCurrentPage,
  onPageBox,
  mode,
  onZoomStep,
  onShownZoom,
  goTo,
  onWentTo,
  onPageCount,
  onFirstFrame,
  loupe,
  drawsPages,
  onShowable,
  showsOpening,
  current,
  onJump,
  onMove,
  onSwap,
  rulers,
  showGrid,
  onFollowLink,
  onEarlierLayer,
  linksOutlined,
  fieldsHighlighted,
  onFillField,
  fieldSelection,
  unit,
  split,
  organize,
  drawing,
  editing,
  writings,
  panning,
  search,
  spotlights,
  secondRenderer,
  tileAbove,
  quality,
  pageBadges,
  smoothScroll,
  layout,
  coverPage,
  autoscroll,
  onAutoscrollEnd,
  settings,
  presence,
  measuresRow,
  panels,
  contextPanel,
  quickToolbar,
  menuAt,
  onCloseDocument,
}: {
  /** Closes this document's tab through the one close path, for a protected document's *Close* (`LockedDocument`). */
  readonly onCloseDocument: (docId: DocId) => void;
  readonly client: ContractClient;
  readonly document: OpenDocument;
  /** The document's holder of released marks in their final look (ADR-0257), for the pages that show them. */
  readonly held?: PageListProps['held'];
  /** The document's page plan (ADR-0261), for the main view, the strip and Organize. */
  readonly plans?: PageListProps['plans'];
  /** Each drawn page's visible box, for the assistant's *Add as note* — `PageList.onPageBox`. */
  readonly onPageBox: (page: number, crop: readonly [number, number, number, number]) => void;
  readonly onVersionMoved: (next: OpenedDocument) => void;
  /**
   * The page context menu (§7) for the page a right-click lands on, built by `App` where the registry is. Handed to
   * this document's thumbnails, its organize grid and both of its panes, each of which draws ONE menu around its
   * pages; never to Side by Side's halves, whose pages may belong to another document.
   */
  readonly menuAt: MenuAt<number>;
  readonly onCurrentPage: (page: number) => void;
  readonly mode: ZoomMode;
  readonly onZoomStep: (direction: ZoomDirection) => void;
  readonly onShownZoom: (shown: number) => void;
  readonly goTo: number | undefined;
  readonly onWentTo: () => void;
  readonly onPageCount: (count: number) => void;
  /** Told once per mount, with this document, when its page area's first frame is shown (`PageList.onFirstFrame`). */
  readonly onFirstFrame: (docId: DocId) => void;
  readonly loupe: boolean;
  /**
   * Whether this page area draws its pages: `false` for a layer behind, which keeps its parse, its slots' sizes and its
   * scroll offset and mounts no page canvas (ADR-0129, corrected 2026-10-14). Required, so neither layer inherits it.
   */
  readonly drawsPages: boolean;
  /**
   * Told, with this document, when this layer may be shown — for the layer COMING FORWARD only (`App.arrived`), and
   * `undefined` for every other. Required, for `drawsPages`' reason.
   */
  readonly onShowable: ((docId: DocId) => void) | undefined;
  /**
   * Whether the *Opening* state counts as showable to a layer coming forward. True for a document opening, whose loading
   * state is a finished screen of its own; false for a parked layer rebuilt on its way forward, which waits for its pages
   * (ADR-0129's correction of 2026-10-17). Required, for `drawsPages`' reason.
   */
  readonly showsOpening: boolean;
  /** The page the reader is on, so the thumbnail strip can mark it. */
  readonly current: number;
  /** Takes the reader to a page, recording the jump — click-to-jump's other half. */
  readonly onJump: (page: number) => void;
  /** Reorders the document. See the strip's own header for why it is a command. */
  readonly onMove: (from: number, to: number) => void;
  /** Exchanges two pages, from the strip's Shift+click. */
  readonly onSwap: (a: number, b: number) => void;
  /**
   * The Organize grid's selection and gestures while Organize is the active section, else `undefined` —
   * which is what decides that the canvas shows the grid (ADR-0104 Decision 1).
   */
  readonly organize:
    | {
        readonly selected: readonly number[];
        readonly onSelect: (pages: readonly number[]) => void;
        /** A clicked card becomes the current page. */
        readonly onCurrent: (page: number) => void;
        /** The page Full page shows most of, as it scrolls. */
        readonly onViewing: (page: number) => void;
        /** The navigator's request for a page, which the grid scrolls to and then reports taken. */
        readonly goTo: number | undefined;
        readonly onWentTo: () => void;
        readonly onOpen: (page: number) => void;
        readonly onDelete: (pages: readonly number[]) => void;
      }
    | undefined;
  readonly rulers: boolean;
  /** The grid as chosen, or `false` while it is off. */
  readonly showGrid: GridLook | false;
  /** Follows a link pressed on a page (ADR-0167); `undefined` behind, where nothing is pressed. Both panes take it. */
  readonly onFollowLink: PageListProps['onFollowLink'];
  readonly onEarlierLayer: PageListProps['onEarlierLayer'];
  /** Whether links are outlined: the Comment section is on show. */
  readonly linksOutlined: boolean;
  /** Whether a form's fields are washed and its required ones outlined (ADR-0226). Both panes take it. */
  readonly fieldsHighlighted: boolean;
  /** Fills a form field pressed on a page (ADR-0168); `undefined` behind. Both panes take it. */
  readonly onFillField: PageListProps['onFillField'];
  /** The selected form fields, outlined on their pages (`forms/fieldSelection.ts`); `undefined` behind. */
  readonly fieldSelection: PageListProps['fieldSelection'];
  readonly unit: RulerUnit;
  /** Whether a second viewport onto the same document is shown. */
  readonly split: boolean;
  /** The active tool and where its commands go. Both panes take it. */
  readonly drawing: PageListProps['drawing'];
  /** Edit text's mode, or `undefined` when it is off. Both panes take it. */
  readonly editing: PageListProps['editing'];
  /**
   * The window's request for words typed on a page (ADR-0154), subscribed to HERE, by the pane, and never by the shell
   * (ADR-0257's correction of 2026-10-21). Both panes take this document's request; each draws it over its own slot of
   * that page. `undefined` draws none.
   */
  readonly writings: PageWritings | undefined;
  /** The hand tool is on: a drag moves the pages (§10.3). */
  readonly panning: boolean;
  /** What the find bar last answered, painted over both panes' text layers. */
  readonly search: SearchHighlight | undefined;
  /** The place an accessibility tool marked, by page (ADR-0183), painted over both panes. */
  readonly spotlights: ReadonlyMap<number, readonly Spot[]> | undefined;
  /** Whether §6.1's second engine draws the pages. `viewing.second-renderer`. */
  readonly secondRenderer: boolean;
  /** The zoom above which pages draw in tiles (E1), as a scale. `rendering.tile-threshold`. */
  readonly tileAbove: number;
  /** The page-sharpness factor (E1's `renderQuality`). `rendering.quality`. */
  readonly quality: number;
  /** Whether each page carries its number (`viewing.page-badges`). */
  readonly pageBadges: boolean;
  /** Whether going to a page glides (`viewing.smooth-scroll`). */
  readonly smoothScroll: boolean;
  /** How the pages are laid out (`viewing.page-layout`). */
  readonly layout: PageLayout;
  /** Whether the facing layouts start with page 1 alone (`viewing.cover-page`, ADR-0284). */
  readonly coverPage: boolean;
  /** Autoscroll's pace while it runs on this document, `PageList.autoscroll`. */
  readonly autoscroll: number | undefined;
  readonly onAutoscrollEnd: () => void;
  /** The settings store, for the document panel's which-panel and open state. */
  readonly settings: SettingsStore;
  /** Whether each side panel is on screen, shared by every layer so each lays out the same (ADR-0146). */
  readonly presence: PanelPresence;
  /** Whether this layer's row reports its width: only the document on show does (`DocumentBody`). */
  readonly measuresRow: boolean;
  /** The document panels other than Pages, built by `App` where their state lives. */
  readonly panels: DocumentPanelProps['panels'];
  /** §10.3's right contextual panel, built by `App` where its state lives. */
  readonly contextPanel: ReactNode;
  /** §10.3's floating quick toolbar, placed inside the page area by `DocumentBody`. */
  readonly quickToolbar: ReactNode;
  /**
   * Asks for an encrypted document's password, or `undefined` on a dismissal.
   *
   * A PROP rather than a dialog opened here, for the reason the tool
   * registrations give: `ask` is bound to the dialog host for that render and
   * cannot be captured by a composition. The name travels with it so the prompt
   * can say which document is asking, which matters with tabs (ADR-0055).
   */
  readonly requestPassword: (name: string, retry: boolean) => Promise<string | undefined>;
  /**
   * The passwords typed for each open document, which this pane binds to its own (ADR-0171 Decision 7), so a new
   * version of a document opened with its password reparses without asking again.
   */
  readonly documentKeys: DocumentKeys;
}): ReactElement {
  // THIS DOCUMENT'S REQUEST FOR WORDS, read by the pane alone: finishing them renders this pane, never the shell.
  const writing = useWritingOn(writings, open.docId);
  const moved = useCallback(
    (next: { readonly version: DocVersion; readonly byteLength: number }) => {
      // THE NAME IS CARRIED THROUGH, and it is not the command's to change: a
      // rotate that returned a document identity would be a different
      // operation, and dropping the field here would empty the status bar every
      // time a command ran.
      onVersionMoved({
        docId: open.docId,
        name: open.name,
        version: next.version,
        byteLength: next.byteLength,
      });
    },
    [onVersionMoved, open.docId, open.name],
  );

  // THE LIFETIME LIVES IN A HOOK, because Side by Side's halves are its other callers.
  // Every hazard it carries — the call-not-variable cancellation flag, the
  // close on the late path, the clear before the close — is stated there.
  // BOUND TO THIS DOCUMENT'S NAME here rather than inside the hook, because the
  // hook holds a `DocId` and a `DocId` is not something a person can read. The
  // name is the one thing about the file the renderer has (invariant L2).
  const askPassword = useCallback(
    (retry: boolean) => requestPassword(open.name, retry),
    [open.name, requestPassword],
  );

  const keys = useMemo(() => viewKeysOf(documentKeys, open.docId), [documentKeys, open.docId]);
  const { ready, failed, locked, retry } = useDocumentView(client, open, moved, askPassword, keys);
  // THE VIEW ON SCREEN, told to the document's page plan (ADR-0261): the ops this view has drawn leave, and a command
  // sent from now is planned over it. A layout effect, so a command sent in the frame after the view changed plans over
  // the new one.
  useLayoutEffect(() => {
    if (ready !== undefined) plans?.viewShown(ready.version, ready.document.numPages);
  }, [plans, ready]);
  /**
   * Whether the page area's first frame has been shown (`PageList.onFirstFrame`): until it has, the thumbnail strip
   * asks main for nothing, so the first page is the first work main's lane does for this document.
   */
  const [firstFrameShown, setFirstFrameShown] = useState(false);
  const firstFrameDone = useCallback((): void => {
    setFirstFrameShown(true);
    onFirstFrame(open.docId);
  }, [onFirstFrame, open.docId]);

  /**
   * Whether the second pane of a split is the one the reader is working in — *focus follows the
   * pane*.
   *
   * ## ONE REPORTER AT A TIME, and the reader decides which
   *
   * The page, the shown zoom and the go-to request have one owner in `App`, and two panes
   * reporting into it would make the status bar follow whichever scrolled last. So the reports
   * are ROUTED: the pane last pressed or focused gets the owner's callbacks and the other gets
   * none. Swapping a callback re-runs the reporting effects in `PageList`, so the newly active
   * pane reports its own page and zoom the moment it is chosen. Both panes show this document; a
   * second document is Side by Side's (ADR-0131), which reports nothing here.
   *
   * Leaving the split hands the reports back to the first pane at once: the value is kept, and
   * read through `split` below, so there is no moment with no reporter.
   */
  const [secondActive, setSecondActive] = useState(false);
  // THE PAGES STRIP'S SIZE, the Appearance setting's, read where the strip is mounted.
  const thumbnailSize = useSetting(settings, THUMBNAIL_SIZE_SETTING);
  const reporting: 'first' | 'second' = split && secondActive ? 'second' : 'first';
  const activateFirst = useCallback(() => {
    setSecondActive(false);
  }, []);
  const activateSecond = useCallback(() => {
    setSecondActive(true);
  }, []);

  /**
   * SPLIT VIEW'S TWO PAGES (row 65, the owner's design from the old app): one document, each half showing one page
   * chosen on its own. The left starts where the reader is and the right on the page after, set again each time the
   * split opens; a half's own wheel turns its page, which reports here, so the header always names what is on show.
   *
   * A REQUEST beside each page, for the header's boxes and *Both*: the half consumes it as its `goTo` and clears it,
   * the shape every other route into a page list already uses. The status bar's page field still reaches the half
   * that reports (*focus follows the pane*), because a request from the header and one from the bar are two writers
   * of the same kind of request, never two owners of the page.
   */
  const [splitPages, setSplitPages] = useState<{ readonly on: boolean; readonly left: number; readonly right: number }>({
    on: false,
    left: current,
    right: current + 1,
  });
  if (splitPages.on !== split) {
    setSplitPages({ on: split, left: current, right: current + 1 });
  }
  const [splitRequests, setSplitRequests] = useState<{
    readonly left: number | undefined;
    readonly right: number | undefined;
  }>({ left: undefined, right: undefined });
  const lastPage = Math.max(0, (ready?.document.numPages ?? 1) - 1);
  const leftShown = Math.min(splitPages.left, lastPage);
  const rightShown = Math.min(splitPages.right, lastPage);
  const askLeft = useCallback((page: number) => {
    setSplitPages((now) => ({ ...now, left: page }));
    setSplitRequests((now) => ({ ...now, left: page }));
  }, []);
  const askRight = useCallback((page: number) => {
    setSplitPages((now) => ({ ...now, right: page }));
    setSplitRequests((now) => ({ ...now, right: page }));
  }, []);
  const reportLeft = useCallback(
    (page: number) => {
      setSplitPages((now) => (now.left === page ? now : { ...now, left: page }));
      if (reporting === 'first') onCurrentPage(page);
    },
    [onCurrentPage, reporting],
  );
  const reportRight = useCallback(
    (page: number) => {
      setSplitPages((now) => (now.right === page ? now : { ...now, right: page }));
      if (reporting === 'second') onCurrentPage(page);
    },
    [onCurrentPage, reporting],
  );
  // A REQUEST FROM ABOVE IS A PAGE THE HALF NOW SHOWS: in single page the request chooses the page on show outright, so
  // the header takes it here, as the half consumes it, rather than waiting for the half's observer to report it.
  const leftWentTo = useCallback(() => {
    if (splitRequests.left !== undefined) {
      setSplitRequests((now) => ({ ...now, left: undefined }));
      return;
    }
    if (goTo !== undefined) setSplitPages((now) => (now.left === goTo ? now : { ...now, left: goTo }));
    onWentTo();
  }, [goTo, onWentTo, splitRequests.left]);
  const rightWentTo = useCallback(() => {
    if (splitRequests.right !== undefined) {
      setSplitRequests((now) => ({ ...now, right: undefined }));
      return;
    }
    if (reporting !== 'second') return;
    if (goTo !== undefined) setSplitPages((now) => (now.right === goTo ? now : { ...now, right: goTo }));
    onWentTo();
  }, [goTo, onWentTo, reporting, splitRequests.right]);
  const closeSplit = useCallback(() => {
    settings.set(SPLIT_VIEW_SETTING.id, false);
  }, [settings]);

  /**
   * §6.1's second engine, or `undefined` where the setting is off.
   *
   * ## EVERY refusal answers `null`, which is what keeps a page drawn
   *
   * The setting can be on while the engine is not reachable — a build with no
   * `pdfium.dll`, a page too large at this zoom, a document main will not open.
   * All of them mean *PDF.js draws this one*, and none of them means a blank
   * page. So the failures are read and dropped here rather than reported: a
   * dialog for each page of a scroll would be a hundred dialogs, and what a
   * person sees instead is the page, drawn by the other engine.
   *
   * That is a deliberate silence and the only one in this file. It is
   * defensible because the outcome is the ordinary render rather than nothing —
   * a control that silently did nothing would be the wired-tools defect, and
   * this silently does what it did before the setting existed.
   *
   * ## `useCallback`, because `PageList`'s draw effect depends on it
   *
   * An inline arrow would be a new dependency every render, and every page
   * would redraw — through a contained host — on every state change in this
   * component.
   */
  const secondRasteriser = useCallback(
    async (pageNumber: number, width: number, height: number): Promise<ImageBitmap | null> => {
      const answer = await client['document.renderPage']({
        docId: open.docId,
        // ZERO-BASED ON THE WIRE. `pageNumber` is PDF.js's 1-based number
        // because that is what the canvas holds, and `pageNumbering.ts` is the
        // one place that converts — `SHOWN_PAGE`'s whole reason.
        page: kernelPageOf(pageNumber),
        width,
        height,
      });
      if (!answer.ok) return null;
      // `createImageBitmap` IS CHROMIUM'S OWN DECODER, and it is asynchronous
      // and can fail on its own — a truncated PNG throws here rather than
      // drawing something wrong.
      return createImageBitmap(new Blob([answer.value.png], { type: 'image/png' })).catch(
        () => null,
      );
    },
    [client, open.docId],
  );

  // THE COUNT GOES UP, because the navigation commands are registered in `App`
  // and need an end to clamp against. It cannot be read there: the number is
  // the parser's, and the parser lives here.
  //
  // In an effect above the early returns, because a hook cannot be called
  // conditionally — and reporting during render would be a parent state update
  // inside a child's render, which React refuses.
  const pages = ready?.document.numPages;
  useEffect(() => {
    if (pages !== undefined) onPageCount(pages);
  }, [onPageCount, pages]);

  // A LAYER COMING FORWARD SAYS WHEN IT MAY BE SHOWN (`App.arrived`): at once where it shows no drawn pages — failed,
  // still opening, or the Organize grid — and otherwise when its first pane's viewport is drawn again.
  const docId = open.docId;
  // AND ITS PAGES STRIP'S CARDS IN VIEW, where the strip is mounted (`layerArrival.ts`): a rebuilt layer's strip drew
  // after the layer was on show.
  const arrival = useMemo(
    () =>
      onShowable === undefined
        ? undefined
        : layerArrival(() => {
            onShowable(docId);
          }),
    [docId, onShowable],
  );
  const viewDrawn = useMemo(
    (): ViewDrawn | undefined =>
      arrival === undefined
        ? undefined
        : {
            told: arrival.page,
            // THE SAME RULE IN THE LIST, whose own first frame is a loading state too (`PageList`'s `onViewDrawn`).
            openingIsShowable: showsOpening,
          },
    [arrival, showsOpening],
  );
  const drawsNoPages = failed || (ready === undefined && showsOpening) || organize !== undefined;
  useEffect(() => {
    // AT ONCE, past the strip: a layer drawing no pages has no viewport for its strip to be shown beside, and a strip
    // over a failed or opening document may never draw.
    if (drawsNoPages && onShowable !== undefined) onShowable(docId);
  }, [docId, drawsNoPages, onShowable]);

  // THE GRID STAYS ON SHOW UNTIL THE PAGES ARE DRAWN (R12). Organize's grid takes the place of the panes, so leaving
  // it mounts a new page list, whose first frame is its loading state: "Opening the document…" over an empty page area,
  // for a document that was open all along. The grid that was on show is kept over the arriving list, inert, until the
  // list says its viewport is drawn — a parked layer's rule (ADR-0129's correction of 2026-10-17), and its callback.
  const [gridLeaving, setGridLeaving] = useState<NonNullable<typeof organize> | undefined>(undefined);
  const [organizeWas, setOrganizeWas] = useState(organize);
  if (organize !== organizeWas) {
    setOrganizeWas(organize);
    setGridLeaving(organize === undefined ? organizeWas : undefined);
  }
  const listDrawn = useMemo(
    (): ViewDrawn | undefined =>
      gridLeaving === undefined
        ? viewDrawn
        : {
            told: (): void => {
              setGridLeaving(undefined);
              viewDrawn?.told();
            },
            openingIsShowable: false,
          },
    [gridLeaving, viewDrawn],
  );

  if (locked) {
    // A PROTECTED DOCUMENT WHOSE PROMPT WAS CANCELLED (the owner, 2026-11-10): no error, the sentence and two ways on.
    // No `data-failed` canvas, because nothing failed: the harness's marker for a parse that threw stays that alone.
    return (
      <DocumentBody
        settings={settings}
        presence={presence}
        measuresRow={measuresRow}
        panel={<DocumentPanel settings={settings} presence={presence} panels={panels} pages={null} />}
        page={
          <div className="m-page-pane" data-first-frame="locked">
            <LockedDocument
              onClose={() => {
                onCloseDocument(open.docId);
              }}
              onEnterPassword={retry}
            />
          </div>
        }
        contextPanel={contextPanel}
        quickToolbar={quickToolbar}
      />
    );
  }

  if (failed) {
    // A CANVAS, and the element is the contract rather than the appearance.
    // `canvasHarness.ts` reads `data-failed` off `canvas.m-page` to tell a parse
    // that threw from a render that has not finished — and moving the marker
    // onto a container turned every failure into a sixty-second wait, which is
    // what a working renderer with no display also produces. The two must not
    // share an output.
    //
    // THE DOCUMENT PANEL STAYS BESIDE IT (design pass C). The outline, the annotations, the
    // form fields, the layers and the find field come from main, not from PDF.js, so a
    // document PDF.js cannot parse still has all five. Only the Pages panel is empty,
    // because it is the one that draws through the view that failed.
    //
    // AND IT SAYS WHY, WITH A WAY ON (the owner's Part 7 B): a page area that only stopped was indistinguishable from
    // one still opening. *Try again* opens the view again at the same version.
    return (
      <DocumentBody
        settings={settings}
        presence={presence}
        measuresRow={measuresRow}
        panel={<DocumentPanel settings={settings} presence={presence} panels={panels} pages={null} />}
        page={
          <div className="m-page-pane" data-first-frame="failed">
            <canvas className="m-page" data-failed="true" hidden />
            <ViewProblem onRetry={retry} />
          </div>
        }
        contextPanel={contextPanel} quickToolbar={quickToolbar}
      />
    );
  }

  if (ready === undefined) {
    // NO SLOTS: the parser is what knows how many pages there are, so until it opens there is nothing honest to lay
    // out. The page area says the document is opening (§10.5's loading state) — until the owner's review of 0.1.8.0
    // it was an empty dark pane for as long as a 210 MB scan's parse took. The failure case above is the one that
    // carries a marker. The document panel is already there, for the failure case's reason: every panel but Pages
    // does without PDF.js.
    return (
      <DocumentBody
        settings={settings}
        presence={presence}
        measuresRow={measuresRow}
        panel={<DocumentPanel settings={settings} presence={presence} panels={panels} pages={null} />}
        page={
          <div className="m-page-pane" data-first-frame="pending">
            <OpeningState />
          </div>
        }
        contextPanel={contextPanel} quickToolbar={quickToolbar}
      />
    );
  }

  // THE DOCUMENT'S FIRST PANE, the same element whether it fills the page side or is split view's left half. In a
  // split it shows one page at a time (the owner's design: each half is a page, chosen on its own) and reports its page
  // to the header as well as, while it is the pane in use, to the status bar.
  const firstPane = (
    <PageList
      client={client}
      view={ready}
      // FROM THE PARSER, NOT FROM THE VIEW MODEL, and this is a correction
      // rather than a preference. The count came from `document.viewModel` for
      // one build, which made the whole surface depend on an **engine session**:
      // where none can be created the model is refused, and a viewer that
      // rendered nothing then would show an empty window for a document PDF.js
      // can read perfectly.
      //
      // Measured by `proof:canvaspixels`, which waited 60 seconds for a page
      // that could not arrive. The single-page version never had the coupling —
      // it drew unconditionally and treated the model as advisory — and the
      // scroller reintroduced it by needing a count before it could lay out.
      // PDF.js has the count and needs nobody's permission for it.
      pageCount={ready.document.numPages}
      docId={open.docId}
      version={open.version}
      onCurrentPage={split ? reportLeft : reporting === 'first' ? onCurrentPage : ignorePage}
      onPageBox={onPageBox}
      onFirstFrame={firstFrameDone}
      onViewDrawn={listDrawn}
      mode={mode}
      onZoomStep={onZoomStep}
      onShownZoom={reporting === 'first' ? onShownZoom : ignoreZoom}
      goTo={split ? (splitRequests.left ?? (reporting === 'first' ? goTo : undefined)) : reporting === 'first' ? goTo : undefined}
      onActivate={split ? activateFirst : undefined}
      // WHERE THIS SCROLLER IS MOUNTING, which with tabs is wherever the
      // reader left this document. Seeding page 1 here reported them back to
      // the top of a document they were forty pages into.
      startAt={current}
      onWentTo={split ? leftWentTo : onWentTo}
      loupe={loupe}
      drawsPages={drawsPages}
      rulers={rulers}
      showGrid={showGrid}
      onFollowLink={onFollowLink}
      onEarlierLayer={onEarlierLayer}
      linksOutlined={linksOutlined}
      fieldsHighlighted={fieldsHighlighted}
      onFillField={onFillField}
      fieldSelection={fieldSelection}
      unit={unit}
      drawing={drawing}
      held={held}
      plans={plans}
      editing={editing}
      writing={writing}
      panning={panning}
      search={search}
      spotlights={spotlights}
      // NO DIFFERENCES: a comparison's marks are Side by Side's, over its own halves.
      differences={undefined}
      // `undefined` WHERE THE SETTING IS OFF, which is what makes the setting
      // the only thing that decides. `PageList` falls back to PDF.js for an
      // absent rasteriser and for one that answers `null`, so the two states
      // reach the same code and neither can leave a page blank.
      secondRasteriser={secondRenderer ? secondRasteriser : undefined}
      tileAbove={tileAbove}
      quality={quality}
      pageBadges={pageBadges}
      smoothScroll={smoothScroll}
      layout={split ? 'single' : layout}
      coverPage={split ? false : coverPage}
      // AUTOSCROLL MOVES THIS PANE, the document's first; the second is a place a reader looks across to.
      autoscroll={autoscroll}
      onAutoscrollEnd={onAutoscrollEnd}
      menuAt={menuAt}
    />
  );
  // SPLIT VIEW'S RIGHT HALF, over the SAME parser: one document in two viewports costs one more set of visible page
  // bitmaps and not a second parse (row 65). It draws, paints search matches and uses the same engine as the left,
  // because a half that could not, or that drew differently, would show a difference the document does not have.
  const splitSecondPane = (
    <PageList
      client={client}
      view={ready}
      pageCount={ready.document.numPages}
      docId={open.docId}
      version={open.version}
      onCurrentPage={reportRight}
      onPageBox={onPageBox}
      // THE FIRST PANE ALONE SAYS A LAYER MAY COME FORWARD: one decider, and the split's second half draws beside it.
      onViewDrawn={undefined}
      mode={mode}
      onZoomStep={onZoomStep}
      onShownZoom={reporting === 'second' ? onShownZoom : ignoreZoom}
      goTo={splitRequests.right ?? (reporting === 'second' ? goTo : undefined)}
      startAt={rightShown}
      onWentTo={rightWentTo}
      onActivate={activateSecond}
      loupe={loupe}
      drawsPages={drawsPages}
      rulers={rulers}
      showGrid={showGrid}
      onFollowLink={onFollowLink}
      onEarlierLayer={onEarlierLayer}
      linksOutlined={linksOutlined}
      fieldsHighlighted={fieldsHighlighted}
      onFillField={onFillField}
      unit={unit}
      label={SPLIT_SECOND_LABEL}
      drawing={drawing}
      held={held}
      plans={plans}
      editing={editing}
      writing={writing}
      panning={panning}
      search={search}
      spotlights={spotlights}
      // NO DIFFERENCES: a comparison's marks are Side by Side's, over its own halves.
      differences={undefined}
      secondRasteriser={secondRenderer ? secondRasteriser : undefined}
      tileAbove={tileAbove}
      quality={quality}
      pageBadges={pageBadges}
      smoothScroll={smoothScroll}
      layout="single"
      coverPage={false}
      menuAt={menuAt}
    />
  );

  /** Organize's grid; `leaving` is the grid kept over the arriving page list until it is drawn, inert (R12). */
  const gridOf = (grid: NonNullable<typeof organize>, leaving: boolean): ReactElement => (
    <PageGrid
      client={client}
      docId={open.docId}
      version={open.version}
      view={ready}
      pageCount={ready.document.numPages}
      plans={plans}
      current={current}
      selected={grid.selected}
      settings={settings}
      onSelect={grid.onSelect}
      onCurrent={grid.onCurrent}
      onViewing={grid.onViewing}
      goTo={leaving ? undefined : grid.goTo}
      onWentTo={grid.onWentTo}
      onOpen={grid.onOpen}
      onMove={onMove}
      onDelete={grid.onDelete}
      menuAt={menuAt}
      leaving={leaving}
    />
  );

  return (
    // THE SIDEBAR IS A SIBLING OF THE SPINE, inside this component, because it
    // needs the same parser: a strip that opened its own would parse the
    // document twice and hold two copies of every page it drew.
    //
    // THE PAGE SIDE IS BOTH PANES. `DocumentBody` makes the panel the resizable pane and the rest
    // of the row the other, so split view's second pane shares the page side exactly as it shared
    // the row before.
    <DocumentBody
      settings={settings}
      presence={presence}
      measuresRow={measuresRow}
      contextPanel={contextPanel}
      // THE FLOAT BAR IN ORGANIZE TOO (R12, the owner's answer of 2026-10-20, which replaces 14a): a projection of the
      // registry, so the commands whose `when` holds are on it here as everywhere. Kept off the first column of cards by
      // the grid's own lane, on whichever side the bar sits (`app.css`, `.m-page-grid`).
      quickToolbar={quickToolbar}
      panel={
      <DocumentPanel
        settings={settings}
        presence={presence}
        panels={panels}
        pages={
          <Thumbnails
            client={client}
            docId={open.docId}
            version={open.version}
            view={ready}
            pageCount={ready.document.numPages}
            plans={plans}
            current={current}
            onJump={onJump}
            onMove={onMove}
            onSwap={onSwap}
            menuAt={menuAt}
            size={thumbnailSize}
            // THE FIRST PAGE FIRST: the strip asks main for nothing until the page area has shown its first frame.
            // Organize's grid shows no first pane, so it never waits.
            waitForFirstFrame={!firstFrameShown && organize === undefined}
            // A REBUILT LAYER'S STRIP ONLY (`showsOpening` false): every card of it is new and draws, where a layer kept
            // behind comes forward with its strip already drawn and nothing left to report.
            arrival={showsOpening ? undefined : arrival?.strip}
          />
        }
      />
      }
      page={
      // ORGANIZE'S CANVAS IS THE GRID (ADR-0104), in place of both panes — a split of a grid is two copies of
      // one selection, and the reading view returns with the section.
      organize !== undefined ? (
        gridOf(organize, false)
      ) : (
      <>
      {split ? (
        // SPLIT VIEW (row 65): the header and two halves around the same two page lists, over ONE parser.
        //
        // A half that opened its own view would parse the document twice, start a second worker and hold a second
        // copy of every page it drew, and §9.17's renderer budget is a bitmap cache. BOTH HALVES MAY RENDER THE SAME
        // PAGE AT ONCE, and that is the property this rests on. Read from the shipped library rather than assumed:
        // `PDFPageProxy.render` holds its in-flight tasks in a **Set** and adds to it (`pdfjs-dist/build/pdf.mjs:15747`,
        // 6.2.108), completing each against its own canvas from one shared operator list. READ, not run — happy-dom
        // has no 2d context, so no test here can execute two concurrent rasterisations.
        //
        // ONE HALF REPORTS AT A TIME. `onCurrentPage`, `onShownZoom` and the go-to request have one owner in `App`,
        // and two reporters would make the status bar follow whichever half scrolled last. So they go to the half the
        // reader last pressed or focused (`reporting`, above): *focus follows the pane*.
        <SplitView
          pageCount={ready.document.numPages}
          left={firstPane}
          right={splitSecondPane}
          leftPage={leftShown}
          rightPage={rightShown}
          onLeftPage={askLeft}
          onRightPage={askRight}
          onClose={closeSplit}
        />
      ) : (
        firstPane
      )}
      {gridLeaving === undefined ? null : gridOf(gridLeaving, true)}
      </>
      )
      }
    />
  );
}

/**
 * The second pane's callbacks, as module constants.
 *
 * Stable identities, so the pane's effects do not re-run on every render of its
 * parent — a fresh arrow per render is a new dependency each time, and the
 * scroller's observer is torn down and rebuilt by exactly that.
 */
const ignorePage = (_page: number): void => undefined;
const ignoreZoom = (_shown: number): void => undefined;
