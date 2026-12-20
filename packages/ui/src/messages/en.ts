import type {
  AiProviderId,
  AnnotationImportSkipped,
  CloudProviderId,
  CloudRefusal,
  CloudState,
  OcrLanguage,
  TranslationLanguage,
} from '@monstera/contract';
import type { MessageKey } from '@monstera/shared';
import { messageKey } from '@monstera/shared';

export const COMMENTS_IMPORT_RESULT_TITLE = messageKey('comments.import-result.title');
export const COMMENTS_IMPORT_COUNT = messageKey('comments.import-result.count');
export const COMMENTS_IMPORT_EMPTY = messageKey('comments.import-result.empty');
export const COMMENTS_IMPORT_MISSING_PAGE = messageKey('comments.import-result.missing-page');
export const COMMENTS_IMPORT_UNSUPPORTED = messageKey('comments.import-result.unsupported');
export const COMMENTS_IMPORT_INVALID = messageKey('comments.import-result.invalid');
export const COMMENTS_IMPORT_MISSING_ENTRY = messageKey('comments.import-result.missing-entry');
export const COMMENTS_IMPORT_MORE = messageKey('comments.import-result.more');
export const COMMENTS_IMPORT_FIELD_ENTRY = messageKey('comments.import-field.entry');
export const COMMENTS_IMPORT_FIELD_PAGE = messageKey('comments.import-field.page');
export const COMMENTS_IMPORT_FIELD_SUBTYPE = messageKey('comments.import-field.subtype');
export const COMMENTS_IMPORT_FIELD_RECT = messageKey('comments.import-field.rect');
export const COMMENTS_IMPORT_FIELD_COLOUR = messageKey('comments.import-field.colour');
export const COMMENTS_IMPORT_FIELD_INTERIOR_COLOUR = messageKey('comments.import-field.interior-colour');
export const COMMENTS_IMPORT_FIELD_OPACITY = messageKey('comments.import-field.opacity');
export const COMMENTS_IMPORT_FIELD_BORDER_WIDTH = messageKey('comments.import-field.border-width');
export const COMMENTS_IMPORT_FIELD_CONTENTS = messageKey('comments.import-field.contents');
export const COMMENTS_IMPORT_FIELD_AUTHOR = messageKey('comments.import-field.author');
export const COMMENTS_IMPORT_FIELD_SUBJECT = messageKey('comments.import-field.subject');
export const COMMENTS_IMPORT_FIELD_MODIFIED = messageKey('comments.import-field.modified');
export const COMMENTS_IMPORT_FIELD_QUAD_POINTS = messageKey('comments.import-field.quad-points');
export const COMMENTS_IMPORT_FIELD_INK_LIST = messageKey('comments.import-field.ink-list');
export const COMMENTS_IMPORT_FIELD_VERTICES = messageKey('comments.import-field.vertices');
export const COMMENTS_IMPORT_FIELD_LINE = messageKey('comments.import-field.line');
export const COMMENTS_IMPORT_FIELD_LINE_ENDINGS = messageKey('comments.import-field.line-endings');
export const COMMENTS_IMPORT_FIELD_ICON = messageKey('comments.import-field.icon');
export const COMMENTS_IMPORT_FIELD_DEFAULT_APPEARANCE = messageKey('comments.import-field.default-appearance');
export const COMMENTS_IMPORT_FIELDS: Readonly<Record<NonNullable<AnnotationImportSkipped['field']>, MessageKey>> = {
  entry: COMMENTS_IMPORT_FIELD_ENTRY, page: COMMENTS_IMPORT_FIELD_PAGE,
  subtype: COMMENTS_IMPORT_FIELD_SUBTYPE, rect: COMMENTS_IMPORT_FIELD_RECT,
  colour: COMMENTS_IMPORT_FIELD_COLOUR, interiorColour: COMMENTS_IMPORT_FIELD_INTERIOR_COLOUR,
  opacity: COMMENTS_IMPORT_FIELD_OPACITY, borderWidth: COMMENTS_IMPORT_FIELD_BORDER_WIDTH,
  contents: COMMENTS_IMPORT_FIELD_CONTENTS, author: COMMENTS_IMPORT_FIELD_AUTHOR,
  subject: COMMENTS_IMPORT_FIELD_SUBJECT, modified: COMMENTS_IMPORT_FIELD_MODIFIED,
  quadPoints: COMMENTS_IMPORT_FIELD_QUAD_POINTS, inkList: COMMENTS_IMPORT_FIELD_INK_LIST,
  vertices: COMMENTS_IMPORT_FIELD_VERTICES, line: COMMENTS_IMPORT_FIELD_LINE,
  lineEndings: COMMENTS_IMPORT_FIELD_LINE_ENDINGS, icon: COMMENTS_IMPORT_FIELD_ICON,
  defaultAppearance: COMMENTS_IMPORT_FIELD_DEFAULT_APPEARANCE,
};

/**
 * The English catalogue.
 *
 * ## Hand-written, and that is not the end state
 *
 * [ADR-0005](../../../../docs/DECISIONS/0005-ui-foundation-libraries.md) chooses
 * `@lingui/cli` to **extract** messages by walking the AST and to compile
 * catalogues at build time, with `extract --clean` failing CI when they drift
 * from source. That is the mechanism, and it is owed. It is not written yet
 * because extraction reads `<Trans>` and `msg()` call sites, and this
 * application has none — every message here is registry metadata, which is an
 * explicit id rather than a source string.
 *
 * So this file is the smallest thing that is **true**: the keys that exist, each
 * with its English text, in one place a reader can check against the
 * registrations. The trigger is the first `<Trans>` — the same commit
 * ADR-0005 says must settle the macro transform, because that is when a message
 * starts having a source form for a tool to extract.
 *
 * ## Every key is minted, not typed
 *
 * `messageKey()` is the only door, and it checks the `<domain>.<name>` grammar.
 * A typo here is a throw at module load rather than a key that resolves to
 * nothing at the moment a control renders.
 */

export const OPEN_DOCUMENT_TITLE = messageKey('command.open-document.title');
export const CLOSE_LABEL = messageKey('action.close.label');
export const DIALOG_CANCEL = messageKey('action.dialog-cancel.label');
export const DIALOG_OK = messageKey('action.dialog-ok.label');
export const THEME_TITLE = messageKey('setting.appearance-theme.title');
export const REDUCE_MOTION_TITLE = messageKey('setting.appearance-reduce-motion.title');
export const REDUCE_MOTION_DESCRIPTION = messageKey('setting.appearance-reduce-motion.description');
export const THUMBNAIL_SIZE_TITLE = messageKey('setting.viewing-thumbnail-size.title');
export const THUMBNAIL_SIZE_DESCRIPTION = messageKey('setting.viewing-thumbnail-size.description');
export const THUMBNAIL_SIZE_SMALL = messageKey('setting.viewing-thumbnail-size.small');
export const THUMBNAIL_SIZE_MEDIUM = messageKey('setting.viewing-thumbnail-size.medium');
export const THUMBNAIL_SIZE_LARGE = messageKey('setting.viewing-thumbnail-size.large');
/** `appearance.thumbnail-size`'s members, each its own exported key as the other option sets are. */
export const THUMBNAIL_SIZE_OPTION_TITLES = {
  small: THUMBNAIL_SIZE_SMALL,
  medium: THUMBNAIL_SIZE_MEDIUM,
  large: THUMBNAIL_SIZE_LARGE,
} as const;
export const FOCUS_HINT = messageKey('surface.focus.hint');
export const ORGANIZE_GRID_SIZE_TITLE = messageKey('setting.appearance-organize-grid-size.title');
export const ORGANIZE_GRID_THUMBNAIL = messageKey('setting.appearance-organize-grid-size.thumbnail');
export const ORGANIZE_GRID_FULL_PAGE = messageKey('setting.appearance-organize-grid-size.full-page');
/** `appearance.organize-grid-size`'s members, each its own exported key as the other option sets are. */
export const ORGANIZE_GRID_SIZE_OPTION_TITLES = {
  thumbnail: ORGANIZE_GRID_THUMBNAIL,
  'full-page': ORGANIZE_GRID_FULL_PAGE,
} as const;
export const ORGANIZE_GRID_LABEL = messageKey('surface.organize.label');
export const ORGANIZE_GRID_COUNT = messageKey('surface.organize.count');
export const ORGANIZE_GRID_SELECTED = messageKey('surface.organize.selected');
/**
 * The grid's hint, ONE MESSAGE PER TIP, in the order the design says them. Separate so the line can wrap between tips
 * and never inside one, and so nothing splits a translated sentence on a separator a translation may not use.
 */
export const ORGANIZE_GRID_HINT_REORDER = messageKey('surface.organize.hint.reorder');
export const ORGANIZE_GRID_HINT_SELECT = messageKey('surface.organize.hint.select');
export const ORGANIZE_GRID_HINT_DELETE = messageKey('surface.organize.hint.delete');
export const ORGANIZE_GRID_HINT_OPEN = messageKey('surface.organize.hint.open');
export const ORGANIZE_GRID_HINTS = [
  ORGANIZE_GRID_HINT_REORDER,
  ORGANIZE_GRID_HINT_SELECT,
  ORGANIZE_GRID_HINT_DELETE,
  ORGANIZE_GRID_HINT_OPEN,
] as const;
export const CONFIRM_REDACTION_TITLE = messageKey('setting.saving-confirm-redaction.title');
export const SMALLER_COPY_SIZE_TITLE = messageKey('setting.saving-smaller-copy-size.title');
export const BACKUP_COPIES_TITLE = messageKey('setting.saving-backup-copies.title');
export const WARN_SIGNATURE_BREAK_TITLE = messageKey('setting.saving-warn-signature-break.title');
export const WARN_SIGNATURE_BREAK_DESCRIPTION = messageKey('setting.saving-warn-signature-break.description');
export const SIGNATURE_BREAK_TITLE = messageKey('dialog.signature-break.title');
export const SIGNATURE_BREAK_EXPLAINS = messageKey('dialog.signature-break.explains');
export const SIGNATURE_BREAK_APPLY = messageKey('dialog.signature-break.apply');
export const OCR_AGAIN_TITLE = messageKey('dialog.ocr-again.title');
export const OCR_AGAIN_EXPLAINS = messageKey('dialog.ocr-again.explains');
export const OCR_AGAIN_FRESH = messageKey('dialog.ocr-again.fresh');
export const OCR_AGAIN_EARLIER = messageKey('dialog.ocr-again.earlier');
export const OCR_AGAIN_ALL = messageKey('dialog.ocr-again.all');
export const OCR_AGAIN_NEW = messageKey('dialog.ocr-again.new');
export const TOAST_EARLIER_LAYER = messageKey('toast.earlier-layer');
export const TOAST_EARLIER_LAYER_READ = messageKey('toast.earlier-layer.read');
export const SIGN_AGAIN_TITLE = messageKey('dialog.sign-again.title');
export const SIGN_AGAIN_EXPLAINS = messageKey('dialog.sign-again.explains');
export const SIGN_AGAIN_UNREADABLE = messageKey('dialog.sign-again.unreadable');
export const SIGN_AGAIN_CONTINUE = messageKey('dialog.sign-again.continue');
export const SIGNED_EDIT_TITLE = messageKey('dialog.signed-edit.title');
/** A signed document's save that its file could not take as an appended save (ADR-0291 question 4). */
export const APPEND_REFUSED_TITLE = messageKey('dialog.append-refused.title');
export const APPEND_REFUSED_EXPLAINS = messageKey('dialog.append-refused.explains');
export const APPEND_REFUSED_WHOLE_BREAKS = messageKey('dialog.append-refused.whole-breaks');
export const APPEND_REFUSED_COPY = messageKey('dialog.append-refused.copy');
export const APPEND_REFUSED_ANYWAY = messageKey('dialog.append-refused.anyway');
export const SIGNED_EDIT_EXPLAINS = messageKey('dialog.signed-edit.explains');
export const SIGNED_EDIT_COPY = messageKey('dialog.signed-edit.copy');
export const SIGNED_EDIT_THIS = messageKey('dialog.signed-edit.this');
// A CERTIFIED DOCUMENT'S LOCK (ADR-0291): one sentence per level, said by the window that offers the copy and by the
// problem dialog for a surface with no copy to offer, so the two read alike.
export const CERTIFIED_NO_CHANGES = messageKey('problem.certified.no-changes');
export const CERTIFIED_FORM_FILL = messageKey('problem.certified.form-fill');
export const CERTIFIED_FORM_FILL_AND_ANNOTATE = messageKey('problem.certified.form-fill-and-annotate');
export const CERTIFIED_BY_LABEL = messageKey('problem.certified.by');
export const CERTIFIED_EDIT_TITLE = messageKey('dialog.certified-edit.title');
/**
 * The certification line at the top of a certified document, one per level, and the copy's (ADR-0291's amendment of
 * 2026-11-12). `named` is `yes` where the certifier has a name to give.
 */
export const CERTIFICATION_LINE_NO_CHANGES = messageKey('document.certification-line.no-changes');
export const CERTIFICATION_LINE_FORM_FILL = messageKey('document.certification-line.form-fill');
export const CERTIFICATION_LINE_FORM_FILL_AND_ANNOTATE = messageKey('document.certification-line.form-fill-and-annotate');
export const CERTIFICATION_LINE_COPY = messageKey('document.certification-line.copy');
export const CERTIFIED_EDIT_EXPLAINS = messageKey('dialog.certified-edit.explains');
export const SAVE_TOO_DEEP_TITLE = messageKey('dialog.save-too-deep.title');
export const SAVE_TOO_DEEP_EXPLAINS = messageKey('dialog.save-too-deep.explains');
export const SAVE_TOO_DEEP_BOOKMARKS = messageKey('dialog.save-too-deep.bookmarks');
export const SAVE_TOO_DEEP_COPY = messageKey('dialog.save-too-deep.copy');
export const SAVE_TOO_DEEP_STILL = messageKey('dialog.save-too-deep.still');
export const KEPT_BACKUPS_TITLE = messageKey('dialog.kept-backups.title');
export const KEPT_BACKUPS_EXPLAINS = messageKey('dialog.kept-backups.explains');
export const HELD_COPIES_TITLE = messageKey('dialog.held-copies.title');
export const HELD_COPIES_EXPLAINS = messageKey('dialog.held-copies.explains');
export const HELD_COPIES_STILL = messageKey('dialog.held-copies.still');
export const HELD_COPIES_DELETE = messageKey('dialog.held-copies.delete');
export const TOAST_HELD_COPIES_DELETED = messageKey('toast.held-copies-deleted');
export const TOAST_SAVED_CLEARED = messageKey('toast.saved-cleared');
export const TOAST_SAVED_CLEARED_BACKUPS = messageKey('toast.saved-cleared-backups');
export const BACKUP_COPIES_DESCRIPTION = messageKey('setting.saving-backup-copies.description');
/** `saving.backup-copies`' members, each its own exported key as the other option sets are. */
export const BACKUP_COPIES_ONE = messageKey('setting.saving-backup-copies.one');
export const BACKUP_COPIES_THREE = messageKey('setting.saving-backup-copies.three');
export const BACKUP_COPIES_FIVE = messageKey('setting.saving-backup-copies.five');
export const BACKUP_COPIES_TEN = messageKey('setting.saving-backup-copies.ten');
export const BACKUP_COPIES_OPTION_TITLES = {
  one: BACKUP_COPIES_ONE,
  three: BACKUP_COPIES_THREE,
  five: BACKUP_COPIES_FIVE,
  ten: BACKUP_COPIES_TEN,
} as const;
export const CONFIRM_REDACTION_DESCRIPTION = messageKey('setting.saving-confirm-redaction.description');
export const AUTOSAVE_TITLE = messageKey('setting.saving-autosave.title');
export const AUTOSAVE_DESCRIPTION = messageKey('setting.saving-autosave.description');
export const AUTOSAVE_OFF = messageKey('setting.saving-autosave.off');
export const AUTOSAVE_1 = messageKey('setting.saving-autosave.1');
export const AUTOSAVE_2 = messageKey('setting.saving-autosave.2');
export const AUTOSAVE_5 = messageKey('setting.saving-autosave.5');
export const AUTOSAVE_10 = messageKey('setting.saving-autosave.10');
export const AUTOSAVE_30 = messageKey('setting.saving-autosave.30');
export const STARTING_ZOOM_TITLE = messageKey('setting.viewing-starting-zoom.title');
export const STARTING_ZOOM_DESCRIPTION = messageKey('setting.viewing-starting-zoom.description');
export const STARTING_ZOOM_FIT_WIDTH = messageKey('setting.viewing-starting-zoom.fit-width');
export const STARTING_ZOOM_FIT_PAGE = messageKey('setting.viewing-starting-zoom.fit-page');
export const STARTING_ZOOM_50 = messageKey('setting.viewing-starting-zoom.50');
export const STARTING_ZOOM_75 = messageKey('setting.viewing-starting-zoom.75');
export const STARTING_ZOOM_100 = messageKey('setting.viewing-starting-zoom.100');
export const STARTING_ZOOM_125 = messageKey('setting.viewing-starting-zoom.125');
export const STARTING_ZOOM_150 = messageKey('setting.viewing-starting-zoom.150');
export const STARTING_ZOOM_200 = messageKey('setting.viewing-starting-zoom.200');
export const STARTING_ZOOM_300 = messageKey('setting.viewing-starting-zoom.300');
export const STARTING_ZOOM_400 = messageKey('setting.viewing-starting-zoom.400');
export const ZOOM_STEP_TITLE = messageKey('setting.viewing-zoom-step.title');
export const ZOOM_STEP_DESCRIPTION = messageKey('setting.viewing-zoom-step.description');
export const ZOOM_STEP_LADDER = messageKey('setting.viewing-zoom-step.ladder');
export const ZOOM_STEP_10 = messageKey('setting.viewing-zoom-step.10');
export const ZOOM_STEP_25 = messageKey('setting.viewing-zoom-step.25');
/** `viewing.zoom-step`'s members, each its own exported key as the other option sets are. */
export const ZOOM_STEP_OPTION_TITLES = {
  ladder: ZOOM_STEP_LADDER,
  '10pct': ZOOM_STEP_10,
  '25pct': ZOOM_STEP_25,
} as const;
/** `viewing.starting-zoom`'s members, each its own exported key as the other option sets are. */
export const STARTING_ZOOM_OPTION_TITLES = {
  'fit-width': STARTING_ZOOM_FIT_WIDTH,
  'fit-page': STARTING_ZOOM_FIT_PAGE,
  '50pct': STARTING_ZOOM_50,
  '75pct': STARTING_ZOOM_75,
  '100pct': STARTING_ZOOM_100,
  '125pct': STARTING_ZOOM_125,
  '150pct': STARTING_ZOOM_150,
  '200pct': STARTING_ZOOM_200,
  '300pct': STARTING_ZOOM_300,
  '400pct': STARTING_ZOOM_400,
} as const;
/** `saving.autosave`'s members, each its own exported key as the other option sets are. */
export const AUTOSAVE_OPTION_TITLES = {
  off: AUTOSAVE_OFF,
  '1min': AUTOSAVE_1,
  '2min': AUTOSAVE_2,
  '5min': AUTOSAVE_5,
  '10min': AUTOSAVE_10,
  '30min': AUTOSAVE_30,
} as const;
export const SETTINGS_SAVING_NOTE = messageKey('dialog.settings.saving-note');
export const ABOUT_TITLE = messageKey('dialog.about.title');
export const ABOUT_COMMAND_TITLE = messageKey('command.show-about.title');
export const DONATE_TITLE = messageKey('dialog.donate.title');
export const DONATE_COMMAND_TITLE = messageKey('command.donate.title');
export const RATE_US_COMMAND_TITLE = messageKey('command.rate-us.title');
export const REVIEW_PROMPT_MESSAGE = messageKey('surface.review-prompt.message');
export const REVIEW_PROMPT_RATE = messageKey('surface.review-prompt.rate');
export const REVIEW_PROMPT_REVIEWED = messageKey('surface.review-prompt.reviewed');
export const REVIEW_PROMPT_LATER = messageKey('surface.review-prompt.later');
export const REVIEW_PROMPT_NEVER = messageKey('surface.review-prompt.never');
export const REVIEW_POSTED_MESSAGE = messageKey('surface.review-prompt.posted.message');
export const REVIEW_POSTED_YES = messageKey('surface.review-prompt.posted.yes');
export const REVIEW_POSTED_AGAIN = messageKey('surface.review-prompt.posted.again');
export const REVIEW_THANKS = messageKey('surface.review-prompt.thanks');
export const REVIEW_STORE_NOT_OPENED = messageKey('toast.review-store-not-opened');
export const REVIEW_PROMPTS_SETTING_TITLE = messageKey('setting.advanced-review-prompts.title');
export const REVIEW_PROMPTS_SETTING_DESCRIPTION = messageKey('setting.advanced-review-prompts.description');
export const DONATE_ONGOING = messageKey('dialog.donate.ongoing');
export const DONATE_CLICK = messageKey('dialog.donate.click');
export const DONATE_OPEN = messageKey('dialog.donate.open');
export const DONATE_LATER = messageKey('dialog.donate.later');
export const RATE_US_TITLE = messageKey('dialog.rate-us.title');
export const RATE_US_INVITE = messageKey('dialog.rate-us.invite');
export const RATE_US_CLICK = messageKey('dialog.rate-us.click');
export const RATE_US_OPEN = messageKey('dialog.rate-us.open');
export const RATE_US_LATER = messageKey('dialog.rate-us.later');
export const REVEAL_LOG_TITLE = messageKey('command.reveal-log.title');
export const COMPONENT_CANNOT_START_TITLE = messageKey('dialog.component-cannot-start.title');
export const COMPONENT_CANNOT_START_WHAT = messageKey('dialog.component-cannot-start.what');
export const COMPONENT_CANNOT_START_DO = messageKey('dialog.component-cannot-start.do');
export const PERMISSION_PASSWORD_REPLACED_TITLE = messageKey('dialog.permission-password-replaced.title');
export const PERMISSION_PASSWORD_REPLACED_DONE = messageKey('dialog.permission-password-replaced.done');
export const PERMISSION_PASSWORD_REPLACED_WHAT = messageKey('dialog.permission-password-replaced.what');
export const HISTORY_TRIMMED_TITLE = messageKey('dialog.history-trimmed.title');
export const HISTORY_TRIMMED_APPLIED = messageKey('dialog.history-trimmed.applied');
export const HISTORY_TRIMMED_LOST = messageKey('dialog.history-trimmed.lost');
export const DELETE_PAGES_TITLE = messageKey('dialog.delete-pages.title');
export const DELETE_PAGES_LABEL = messageKey('dialog.delete-pages.label');
export const DELETE_PAGES_HINT = messageKey('dialog.delete-pages.hint');
export const DELETE_PAGES_APPLY = messageKey('dialog.delete-pages.apply');
export const DELETE_PAGES_EMPTY = messageKey('dialog.delete-pages.empty');
export const DELETE_PAGES_NOT_A_NUMBER = messageKey('dialog.delete-pages.not-a-number');
export const DELETE_PAGES_OUT_OF_RANGE = messageKey('dialog.delete-pages.out-of-range');
export const DELETE_PAGES_BACKWARDS = messageKey('dialog.delete-pages.backwards');
export const DELETE_PAGES_EVERYTHING = messageKey('dialog.delete-pages.everything');
export const DELETE_PAGES_COMMAND_TITLE = messageKey('command.delete-pages.title');
export const CROP_PAGES_TITLE = messageKey('dialog.crop-pages.title');
export const CROP_PAGES_TOP = messageKey('dialog.crop-pages.top');
export const CROP_PAGES_BOTTOM = messageKey('dialog.crop-pages.bottom');
export const CROP_PAGES_LEFT = messageKey('dialog.crop-pages.left');
export const CROP_PAGES_RIGHT = messageKey('dialog.crop-pages.right');
export const CROP_PAGES_APPLY = messageKey('dialog.crop-pages.apply');
export const CROP_PAGES_NOT_A_NUMBER = messageKey('dialog.crop-pages.not-a-number');
export const CROP_PAGES_NEGATIVE = messageKey('dialog.crop-pages.negative');
export const CROP_PAGES_COMMAND_TITLE = messageKey('command.crop-pages.title');
export const WATERMARK_PAGES_TITLE = messageKey('dialog.watermark-pages.title');
export const WATERMARK_PAGES_TEXT = messageKey('dialog.watermark-pages.text');
export const WATERMARK_PAGES_OPACITY = messageKey('dialog.watermark-pages.opacity');
export const WATERMARK_PAGES_ROTATION = messageKey('dialog.watermark-pages.rotation');
export const WATERMARK_PAGES_SIZE = messageKey('dialog.watermark-pages.size');
export const STAMP_FONT = messageKey('dialog.stamp.font');
export const WATERMARK_PAGES_APPLY = messageKey('dialog.watermark-pages.apply');
export const WATERMARK_PAGES_NO_TEXT = messageKey('dialog.watermark-pages.no-text');
export const WATERMARK_PAGES_NOT_A_NUMBER = messageKey('dialog.watermark-pages.not-a-number');
export const WATERMARK_PAGES_OPACITY_RANGE = messageKey('dialog.watermark-pages.opacity-range');
export const WATERMARK_PAGES_SIZE_RANGE = messageKey('dialog.watermark-pages.size-range');
export const WATERMARK_WITH = messageKey('dialog.watermark-pages.with');
export const WATERMARK_PICTURE = messageKey('dialog.watermark-pages.picture');
export const WATERMARK_PICTURE_CHOOSE = messageKey('dialog.watermark-pages.picture-choose');
export const WATERMARK_PICTURE_CHOOSE_ANOTHER = messageKey('dialog.watermark-pages.picture-choose-another');
export const WATERMARK_PICTURE_NOTE = messageKey('dialog.watermark-pages.picture-note');
export const WATERMARK_PICTURE_CHOSEN = messageKey('dialog.watermark-pages.picture-chosen');
export const WATERMARK_PICTURE_KEPT = messageKey('dialog.watermark-pages.picture-kept');
export const WATERMARK_PICTURE_MISSING = messageKey('dialog.watermark-pages.picture-missing');
export const WATERMARK_PICTURE_SIZE = messageKey('dialog.watermark-pages.picture-size');
export const WATERMARK_PICTURE_SIZE_RANGE = messageKey('dialog.watermark-pages.picture-size-range');
export const PROBLEM_PICTURE_UNREADABLE = messageKey('dialog.command-problem.picture-unreadable');
export const WATERMARK_PAGES_COMMAND_TITLE = messageKey('command.watermark-pages.title');
export const HEADER_FOOTER_TITLE = messageKey('dialog.header-footer.title');
export const HEADER_FOOTER_HEADER = messageKey('dialog.header-footer.header');
export const HEADER_FOOTER_FOOTER = messageKey('dialog.header-footer.footer');
export const HEADER_FOOTER_LEFT = messageKey('dialog.header-footer.left');
export const HEADER_FOOTER_CENTRE = messageKey('dialog.header-footer.centre');
export const HEADER_FOOTER_RIGHT = messageKey('dialog.header-footer.right');
export const HEADER_FOOTER_TOKENS = messageKey('dialog.header-footer.tokens');
export const HEADER_FOOTER_SIZE = messageKey('dialog.header-footer.size');
export const HEADER_FOOTER_MARGIN = messageKey('dialog.header-footer.margin');
export const HEADER_FOOTER_APPLY = messageKey('dialog.header-footer.apply');
export const HEADER_FOOTER_EMPTY = messageKey('dialog.header-footer.empty');
export const HEADER_FOOTER_NOT_A_NUMBER = messageKey('dialog.header-footer.not-a-number');
export const HEADER_FOOTER_COMMAND_TITLE = messageKey('command.header-footer.title');
export const BATES_NUMBER_TITLE = messageKey('dialog.bates-number.title');
export const BATES_NUMBER_PREFIX = messageKey('dialog.bates-number.prefix');
export const BATES_NUMBER_SUFFIX = messageKey('dialog.bates-number.suffix');
export const BATES_NUMBER_START = messageKey('dialog.bates-number.start');
export const BATES_NUMBER_DIGITS = messageKey('dialog.bates-number.digits');
export const BATES_NUMBER_PREVIEW = messageKey('dialog.bates-number.preview');
export const BATES_NUMBER_FIRST = messageKey('dialog.bates-number.first');
export const BATES_NUMBER_EDGE_HEADER = messageKey('dialog.bates-number.edge-header');
export const BATES_NUMBER_EDGE = messageKey('dialog.bates-number.edge');
export const BATES_NUMBER_SLOT = messageKey('dialog.bates-number.slot');
export const BATES_NUMBER_EDGE_FOOTER = messageKey('dialog.bates-number.edge-footer');
export const BATES_NUMBER_SLOT_LEFT = messageKey('dialog.bates-number.slot-left');
export const BATES_NUMBER_SLOT_CENTRE = messageKey('dialog.bates-number.slot-centre');
export const BATES_NUMBER_SLOT_RIGHT = messageKey('dialog.bates-number.slot-right');
export const BATES_NUMBER_APPLY = messageKey('dialog.bates-number.apply');
export const BATES_NUMBER_NOT_A_NUMBER = messageKey('dialog.bates-number.not-a-number');
export const BATES_NUMBER_COMMAND_TITLE = messageKey('command.bates-number.title');
export const STAMP_COLOUR = messageKey('dialog.stamp.colour');
export const STAMP_COLOUR_STANDARD = messageKey('dialog.stamp.colour-standard');
export const STAMP_COLOUR_CUSTOM = messageKey('dialog.stamp.colour-custom');
export const STAMP_EDIT_APPLY = messageKey('dialog.stamp.edit-apply');
export const STAMP_EDIT_PAGES = messageKey('dialog.stamp.edit-pages');
export const EDIT_WATERMARK_COMMAND_TITLE = messageKey('command.edit-watermark.title');
export const REMOVE_WATERMARK_COMMAND_TITLE = messageKey('command.remove-watermark.title');
export const EDIT_HEADER_FOOTER_COMMAND_TITLE = messageKey('command.edit-header-footer.title');
export const REMOVE_HEADER_FOOTER_COMMAND_TITLE = messageKey('command.remove-header-footer.title');
export const EDIT_BATES_COMMAND_TITLE = messageKey('command.edit-bates.title');
export const REMOVE_BATES_COMMAND_TITLE = messageKey('command.remove-bates.title');
export const RIBBON_EDIT_MARKS = messageKey('surface.ribbon.edit-marks');
export const TEXT_JOIN_FAMILY_KEPT = messageKey('surface.text-edit.join-family-kept');
export const FORM_SCRIPTS_NOTICE_TITLE =messageKey('dialog.form-scripts-notice.title');
export const FORM_SCRIPTS_NOTICE_BODY = messageKey('dialog.form-scripts-notice.body');
export const FORM_SCRIPTS_NOTICE_MORE = messageKey('dialog.form-scripts-notice.more');
export const FORM_SCRIPTS_NOTICE_STANDARD = messageKey('dialog.form-scripts-notice.standard');
export const FORM_FIELD_SCRIPT_MARK = messageKey('form.field-script-mark');
export const PAGE_MARKS_NOTICE_TITLE = messageKey('dialog.page-marks-notice.title');
export const PAGE_MARKS_NONE_WATERMARK = messageKey('dialog.page-marks-notice.none-watermark');
export const PAGE_MARKS_NONE_HEADER_FOOTER = messageKey('dialog.page-marks-notice.none-header-footer');
export const PAGE_MARKS_NONE_BATES = messageKey('dialog.page-marks-notice.none-bates');
export const PAGE_MARKS_OLDER = messageKey('dialog.page-marks-notice.older');
export const PAGE_MARKS_INLINE = messageKey('dialog.page-marks-notice.inline');
export const SAVE_COPY_TITLE = messageKey('command.save-copy.title');
export const EXPORT_FORM_DATA_JSON_TITLE = messageKey('command.export-form-data.json');
export const EXPORT_FORM_DATA_XFDF_TITLE = messageKey('command.export-form-data.xfdf');
export const EXPORT_FORM_DATA_FDF_TITLE = messageKey('command.export-form-data.fdf');
export const IMPORT_FORM_DATA_JSON_TITLE = messageKey('command.import-form-data.json');
export const IMPORT_FORM_DATA_XFDF_TITLE = messageKey('command.import-form-data.xfdf');
export const IMPORT_FORM_DATA_FDF_TITLE = messageKey('command.import-form-data.fdf');
export const IMPORT_FORM_DATA_PROBLEM_TITLE = messageKey('dialog.import-form-data.title');
export const IMPORT_FORM_DATA_UNREADABLE = messageKey('dialog.import-form-data.unreadable');
export const IMPORT_FORM_DATA_TOO_LARGE = messageKey('dialog.import-form-data.too-large');
export const IMPORT_FORM_DATA_MATCHED_NOTHING = messageKey('dialog.import-form-data.matched-nothing');
// WHAT AN IMPORT DID: the fields it left alone, each with its reason (the owner's Part C).
export const IMPORT_RESULT_TITLE = messageKey('dialog.import-form-data-result.title');
export const IMPORT_RESULT_FILLED = messageKey('dialog.import-form-data-result.filled');
export const IMPORT_RESULT_LEFT = messageKey('dialog.import-form-data-result.left');
export const IMPORT_RESULT_MORE = messageKey('dialog.import-form-data-result.more');
export const IMPORT_SKIP_NOT_IN_DOCUMENT = messageKey('dialog.import-form-data-result.not-in-document');
export const IMPORT_SKIP_READ_ONLY = messageKey('dialog.import-form-data-result.read-only');
export const IMPORT_SKIP_SEVERAL_VALUES = messageKey('dialog.import-form-data-result.several-values');
export const IMPORT_SKIP_OPTION_NOT_OFFERED = messageKey('dialog.import-form-data-result.option-not-offered');
export const IMPORT_SKIP_CANNOT_BE_FILLED = messageKey('dialog.import-form-data-result.cannot-be-filled');
export const IMPORT_SKIP_UNREADABLE_RECORD = messageKey('dialog.import-form-data-result.unreadable-record');
export const PAGE_TRANSITION_TITLE = messageKey('dialog.page-transition.title');
export const PAGE_TRANSITION_REPLACE = messageKey('dialog.page-transition.replace');
export const PAGE_TRANSITION_DISSOLVE = messageKey('dialog.page-transition.dissolve');
export const PAGE_TRANSITION_STYLE = messageKey('dialog.page-transition.style');
export const PAGE_TRANSITION_FADE = messageKey('dialog.page-transition.fade');
export const PAGE_TRANSITION_BOX = messageKey('dialog.page-transition.box');
export const PAGE_TRANSITION_BLINDS = messageKey('dialog.page-transition.blinds');
export const PAGE_TRANSITION_REPLACE_NOTE = messageKey('dialog.page-transition.replace-note');
export const PAGE_TRANSITION_DURATION = messageKey('dialog.page-transition.duration');
export const PAGE_TRANSITION_APPLY = messageKey('dialog.page-transition.apply');
export const PAGE_TRANSITION_NOT_A_NUMBER = messageKey('dialog.page-transition.not-a-number');
export const PAGE_TRANSITION_COMMAND_TITLE = messageKey('command.page-transition.title');
export const PAGE_BACKGROUND_COMMAND_TITLE = messageKey('command.page-background.title');
export const PAGE_BACKGROUND_TITLE = messageKey('dialog.page-background.title');
export const PAGE_BACKGROUND_EXPLAINS = messageKey('dialog.page-background.explains');
export const PAGE_BACKGROUND_COLOUR = messageKey('dialog.page-background.colour');
export const PAGE_BACKGROUND_APPLY = messageKey('dialog.page-background.apply');
export const PAGE_TINT_CREAM = messageKey('dialog.page-background.tint-cream');
export const PAGE_TINT_YELLOW = messageKey('dialog.page-background.tint-yellow');
export const PAGE_TINT_GREEN = messageKey('dialog.page-background.tint-green');
export const PAGE_TINT_BLUE = messageKey('dialog.page-background.tint-blue');
export const PAGE_TINT_PINK = messageKey('dialog.page-background.tint-pink');
export const PAGE_TINT_GREY = messageKey('dialog.page-background.tint-grey');
export const RESIZE_PAGES_TITLE = messageKey('dialog.resize-pages.title');
export const RESIZE_PAGES_A3 = messageKey('dialog.resize-pages.a3');
export const RESIZE_PAGES_A4 = messageKey('dialog.resize-pages.a4');
export const RESIZE_PAGES_A5 = messageKey('dialog.resize-pages.a5');
export const RESIZE_PAGES_LETTER = messageKey('dialog.resize-pages.letter');
export const RESIZE_PAGES_LEGAL = messageKey('dialog.resize-pages.legal');
export const RESIZE_PAGES_TABLOID = messageKey('dialog.resize-pages.tabloid');
export const RESIZE_PAGES_WIDTH = messageKey('dialog.resize-pages.width');
export const RESIZE_PAGES_HEIGHT = messageKey('dialog.resize-pages.height');
export const RESIZE_PAGES_UNIFORM_NOTE = messageKey('dialog.resize-pages.uniform-note');
export const RESIZE_PAGES_PRESETS = messageKey('dialog.resize-pages.presets');
export const RESIZE_PAGES_APPLY = messageKey('dialog.resize-pages.apply');
export const RESIZE_PAGES_NOT_A_SIZE = messageKey('dialog.resize-pages.not-a-size');
export const RESIZE_PAGES_COMMAND_TITLE = messageKey('command.resize-pages.title');
export const DESKEW_PAGES_COMMAND_TITLE = messageKey('command.deskew-pages.title');
export const MERGE_DOCUMENT_COMMAND_TITLE = messageKey('command.merge-document.title');
export const MERGE_DOCUMENT_TITLE = messageKey('dialog.merge-document.title');
export const MERGE_DOCUMENT_LABEL = messageKey('dialog.merge-document.label');
export const MERGE_DOCUMENT_APPLY = messageKey('dialog.merge-document.apply');
export const MERGE_DOCUMENT_ORDER = messageKey('dialog.merge-document.order');
export const MERGE_DOCUMENT_ROW = messageKey('dialog.merge-document.row');
export const MERGE_DOCUMENT_MOVE_UP = messageKey('dialog.merge-document.move-up');
export const MERGE_DOCUMENT_MOVE_DOWN = messageKey('dialog.merge-document.move-down');
export const MERGE_DOCUMENT_REMOVE = messageKey('dialog.merge-document.remove');
export const MERGE_DOCUMENT_ADD = messageKey('dialog.merge-document.add');
export const MERGE_DOCUMENT_NONE = messageKey('dialog.merge-document.none');
export const MERGE_DOCUMENT_PAGES = messageKey('dialog.merge-document.pages');
export const MERGE_DOCUMENT_PAGES_ALL = messageKey('dialog.merge-document.pages-all');
export const MERGE_DOCUMENT_PAGES_COUNT = messageKey('dialog.merge-document.pages-count');
export const MERGE_DOCUMENT_PAGES_TOO_MANY = messageKey('dialog.merge-document.pages-too-many');
export const MERGE_DOCUMENT_PICK = messageKey('dialog.merge-document.pick');
export const MERGE_DOCUMENT_PICK_HIDE = messageKey('dialog.merge-document.pick-hide');
export const MERGE_DOCUMENT_PICK_NOTE = messageKey('dialog.merge-document.pick-note');
export const MERGE_DOCUMENT_PICK_TILE = messageKey('dialog.merge-document.pick-tile');
export const MERGE_DOCUMENT_PAGES_EMPTY = messageKey('dialog.merge-document.pages-empty');
export const INSERT_FROM_PDF_COMMAND_TITLE = messageKey('command.insert-from-pdf.title');
export const INSERT_FROM_PDF_TITLE = messageKey('dialog.insert-from-pdf.title');
export const INSERT_FROM_PDF_LABEL = messageKey('dialog.insert-from-pdf.label');
export const INSERT_FROM_PDF_APPLY = messageKey('dialog.insert-from-pdf.apply');
export const RESTORE_VERSION_COMMAND_TITLE = messageKey('command.restore-version.title');
export const RESTORE_VERSION_TITLE = messageKey('dialog.restore-version.title');
export const RESTORE_VERSION_INTRO = messageKey('dialog.restore-version.intro');
export const RESTORE_VERSION_ROW = messageKey('dialog.restore-version.row');
export const RESTORE_VERSION_RESTORE = messageKey('dialog.restore-version.restore');
export const TOAST_RESTORE_NONE = messageKey('toast.restore-version.none');
export const TOAST_RESTORE_GONE = messageKey('toast.restore-version.gone');
export const INSERT_MARKDOWN_TITLE = messageKey('dialog.insert-markdown.title');
export const INSERT_MARKDOWN_FONT = messageKey('dialog.insert-markdown.font');
export const INSERT_MARKDOWN_APPLY = messageKey('dialog.insert-markdown.apply');
export const NEW_FROM_TEXT_TITLE = messageKey('dialog.new-from-text.title');
export const NEW_FROM_TEXT_FONT = messageKey('dialog.new-from-text.font');
export const NEW_FROM_TEXT_APPLY = messageKey('dialog.new-from-text.apply');
export const REPLACE_PAGE_COMMAND_TITLE = messageKey('command.replace-page.title');
export const REPLACE_PAGE_TITLE = messageKey('dialog.replace-page.title');
export const REPLACE_PAGE_LABEL = messageKey('dialog.replace-page.label');
export const REPLACE_PAGE_WHICH = messageKey('dialog.replace-page.which');
export const REPLACE_PAGE_COUNTS_DIFFER = messageKey('dialog.replace-page.counts-differ');
export const REPLACE_PAGE_APPLY = messageKey('dialog.replace-page.apply');
/** The four second-document dialogs' shared words (`SourceDocumentRow`): open a file as the source, and its size. */
export const SOURCE_CHOOSE_FILE = messageKey('dialog.source-document.choose-file');
export const SOURCE_PAGE_COUNT = messageKey('dialog.source-document.page-count');
export const SOURCE_NONE_OPEN = messageKey('dialog.source-document.none-open');
export const SOURCE_PAGES_NOTE = messageKey('dialog.source-document.pages-note');
export const SOURCE_PAGES_EMPTY = messageKey('dialog.source-document.pages-empty');
export const IMPORT_PAGE_AS_LAYER_COMMAND_TITLE = messageKey('command.import-page-as-layer.title');
export const IMPORT_PAGE_AS_LAYER_TITLE = messageKey('dialog.import-page-as-layer.title');
export const IMPORT_PAGE_AS_LAYER_LABEL = messageKey('dialog.import-page-as-layer.label');
export const IMPORT_PAGE_AS_LAYER_WHICH = messageKey('dialog.import-page-as-layer.which');
export const IMPORT_PAGE_AS_LAYER_WHICH_NONE = messageKey('dialog.import-page-as-layer.which-none');
export const IMPORT_PAGE_AS_LAYER_SOURCE_PAGE = messageKey('dialog.import-page-as-layer.source-page');
export const IMPORT_PAGE_AS_LAYER_RANGE = messageKey('dialog.import-page-as-layer.range');
export const IMPORT_PAGE_AS_LAYER_APPLY = messageKey('dialog.import-page-as-layer.apply');
export const EXTRACT_PAGES_COMMAND_TITLE = messageKey('command.extract-pages.title');
export const EDIT_PAGE_EXTERNALLY_COMMAND_TITLE = messageKey('command.edit-page-externally.title');
export const REIMPORT_EXTERNAL_EDIT_TITLE = messageKey('dialog.reimport-external-edit.title');
export const REIMPORT_EXTERNAL_EDIT_SAVED = messageKey('dialog.reimport-external-edit.saved');
export const REIMPORT_EXTERNAL_EDIT_APPLY = messageKey('dialog.reimport-external-edit.apply');
export const EXTERNAL_EDIT_PROBLEM_TITLE = messageKey('dialog.external-edit-problem.title');
export const EXTERNAL_EDIT_PROBLEM_NOT_PDF = messageKey('dialog.external-edit-problem.not-pdf');
export const EXTERNAL_EDIT_PROBLEM_LAUNCH_FAILED = messageKey('dialog.external-edit-problem.launch-failed');
export const EXTERNAL_EDIT_PROBLEM_NOT_WATCHABLE = messageKey('dialog.external-edit-problem.not-watchable');
export const EXTERNAL_EDIT_PROBLEM_DOCUMENT_CHANGED = messageKey(
  'dialog.external-edit-problem.document-changed',
);
export const EXTERNAL_EDIT_PROBLEM_OPEN_ELSEWHERE = messageKey('dialog.external-edit-problem.open-elsewhere');
export const EXTERNAL_EDIT_PROBLEM_ABSENT = messageKey('dialog.external-edit-problem.absent');
export const EXTERNAL_EDIT_PROBLEM_AT_CAPACITY = messageKey('dialog.external-edit-problem.at-capacity');
export const EXTERNAL_EDIT_PROBLEM_BUSY = messageKey('dialog.external-edit-problem.busy');
export const EXTERNAL_EDIT_PROBLEM_DENIED = messageKey('dialog.external-edit-problem.denied');
export const EXTRACT_PAGES_TITLE = messageKey('dialog.extract-pages.title');
export const EXTRACT_PAGES_LABEL = messageKey('dialog.extract-pages.label');
export const EXTRACT_PAGES_EMPTY = messageKey('dialog.extract-pages.empty');
export const EXTRACT_PAGES_APPLY = messageKey('dialog.extract-pages.apply');
export const SPLIT_DOCUMENT_COMMAND_TITLE = messageKey('command.split-document.title');
export const SPLIT_DOCUMENT_TITLE = messageKey('dialog.split-document.title');
export const SPLIT_DOCUMENT_EACH_PAGE = messageKey('dialog.split-document.each-page');
export const SPLIT_DOCUMENT_RANGES = messageKey('dialog.split-document.ranges');
export const SPLIT_DOCUMENT_HOW = messageKey('dialog.split-document.how');
export const SPLIT_DOCUMENT_EACH_PAGE_NOTE = messageKey('dialog.split-document.each-page-note');
export const SPLIT_DOCUMENT_RANGES_NOTE = messageKey('dialog.split-document.ranges-note');
export const SPLIT_DOCUMENT_LABEL = messageKey('dialog.split-document.label');
export const SPLIT_DOCUMENT_EMPTY = messageKey('dialog.split-document.empty');
export const SPLIT_DOCUMENT_FILES = messageKey('dialog.split-document.files');
export const SPLIT_DOCUMENT_APPLY = messageKey('dialog.split-document.apply');
export const EXPORT_PAGE_IMAGES_COMMAND_TITLE = messageKey('command.export-page-images.title');
export const EXPORT_PAGE_IMAGES_TITLE = messageKey('dialog.export-page-images.title');
export const EXPORT_WORD_COMMAND_TITLE = messageKey('command.export-word.title');
export const EXPORT_POWERPOINT_COMMAND_TITLE = messageKey('command.export-powerpoint.title');
export const EXPORT_WORD_TITLE = messageKey('dialog.export-word.title');
export const EXPORT_WORD_MODE = messageKey('dialog.export-word.mode');
export const EXPORT_WORD_MODE_NOTE = messageKey('dialog.export-word.mode-note');
export const EXPORT_WORD_RICH = messageKey('dialog.export-word.rich');
export const EXPORT_WORD_RICH_NOTE = messageKey('dialog.export-word.rich-note');
export const EXPORT_WORD_LAYOUT = messageKey('dialog.export-word.layout');
export const EXPORT_WORD_LAYOUT_NOTE = messageKey('dialog.export-word.layout-note');
export const EXPORT_WORD_TEXT = messageKey('dialog.export-word.text');
export const EXPORT_WORD_TEXT_NOTE = messageKey('dialog.export-word.text-note');
export const EXPORT_WORD_APPLY = messageKey('dialog.export-word.apply');
export const EXPORT_WORD_PAGES_NOTE = messageKey('dialog.export-word.pages-note');
// WHAT IS IN THE DOCUMENT, and who reads it when it is pictures (ADR-0202): shared by the Word and Excel exports, so the two
// say it in the same words.
export const SCAN_SOURCE = messageKey('dialog.scan.source');
export const SCAN_SOURCE_NOTE = messageKey('dialog.scan.source-note');
export const SCAN_SOURCE_TYPED = messageKey('dialog.scan.source-typed');
export const SCAN_SOURCE_TYPED_NOTE = messageKey('dialog.scan.source-typed-note');
export const SCAN_SOURCE_SCANNED = messageKey('dialog.scan.source-scanned');
export const SCAN_SOURCE_SCANNED_NOTE = messageKey('dialog.scan.source-scanned-note');
export const SCAN_READER = messageKey('dialog.scan.reader');
export const SCAN_READER_BUILT_IN = messageKey('dialog.scan.reader-built-in');
export const SCAN_READER_BUILT_IN_NOTE = messageKey('dialog.scan.reader-built-in-note');
export const SCAN_READER_CLAUDE = messageKey('dialog.scan.reader-claude');
export const SCAN_READER_CLAUDE_NOTE = messageKey('dialog.scan.reader-claude-note');
export const SCAN_READER_AZURE = messageKey('dialog.scan.reader-azure');
export const SCAN_READER_AZURE_NOTE = messageKey('dialog.scan.reader-azure-note');
export const SCAN_READERS_NONE = messageKey('dialog.scan.readers-none');
export const SCAN_SENDS_CLAUDE = messageKey('dialog.scan.sends-claude');
export const SCAN_SENDS_AZURE = messageKey('dialog.scan.sends-azure');
export const SCAN_WORD_OUTPUT_NOTE = messageKey('dialog.scan.word-output-note');
export const EXPORT_POWERPOINT_TITLE = messageKey('dialog.export-powerpoint.title');
export const EXPORT_POWERPOINT_PAGES_NOTE = messageKey('dialog.export-powerpoint.pages-note');
export const EXPORT_POWERPOINT_MODE = messageKey('dialog.export-powerpoint.mode');
export const EXPORT_POWERPOINT_MODE_NOTE = messageKey('dialog.export-powerpoint.mode-note');
export const EXPORT_POWERPOINT_EDITABLE = messageKey('dialog.export-powerpoint.editable');
export const EXPORT_POWERPOINT_EDITABLE_NOTE = messageKey('dialog.export-powerpoint.editable-note');
export const EXPORT_POWERPOINT_EXACT = messageKey('dialog.export-powerpoint.exact');
export const EXPORT_POWERPOINT_EXACT_NOTE = messageKey('dialog.export-powerpoint.exact-note');
export const POWERPOINT_OUTCOME_TITLE = messageKey('dialog.powerpoint-outcome.title');
export const POWERPOINT_OUTCOME_FELL_BACK = messageKey('dialog.powerpoint-outcome.fell-back');
export const POWERPOINT_OUTCOME_FELL_BACK_MORE = messageKey('dialog.powerpoint-outcome.fell-back-more');
export const POWERPOINT_OUTCOME_RECOGNISED = messageKey('dialog.powerpoint-outcome.recognised');
export const POWERPOINT_OUTCOME_NO_MODEL = messageKey('dialog.powerpoint-outcome.no-model');
export const EXPORT_TEXT_TITLE = messageKey('dialog.export-text.title');
export const EXPORT_LAYOUT_TEXT_TITLE = messageKey('dialog.export-layout-text.title');
export const EXPORT_TEXT_PAGES_NOTE = messageKey('dialog.export-text.pages-note');
export const EXPORT_PAGES_APPLY = messageKey('dialog.export-pages.apply');
export const EXPORT_PDFA_COMMAND_TITLE = messageKey('command.export-pdfa.title');
export const PDFA_REMOVALS_TITLE = messageKey('dialog.pdfa-removals.title');
export const OPTIMIZE_COMMAND_TITLE = messageKey('command.optimize.title');
export const OPTIMIZE_TITLE = messageKey('dialog.optimize.title');
export const OPTIMIZE_QUALITY = messageKey('dialog.optimize.quality');
export const OPTIMIZE_HIGH = messageKey('dialog.optimize.high');
export const OPTIMIZE_MEDIUM = messageKey('dialog.optimize.medium');
export const OPTIMIZE_LOW = messageKey('dialog.optimize.low');
export const OPTIMIZE_MEASURE = messageKey('dialog.optimize.measure');
export const OPTIMIZE_SIZES = messageKey('dialog.optimize.sizes');
export const OPTIMIZE_NOT_SMALLER = messageKey('dialog.optimize.not-smaller');
export const OPTIMIZE_SAVE = messageKey('dialog.optimize.save');
export const OPTIMIZE_KEEPS = messageKey('dialog.optimize.keeps');
export const OPTIMIZE_SIZE = messageKey('dialog.optimize.size');
export const OPTIMIZE_SIZE_AMOUNT = messageKey('dialog.optimize.size-amount');
export const OPTIMIZE_SIZE_UNIT = messageKey('dialog.optimize.size-unit');
export const OPTIMIZE_UNIT_KB = messageKey('dialog.optimize.unit-kb');
export const OPTIMIZE_UNIT_MB = messageKey('dialog.optimize.unit-mb');
export const OPTIMIZE_SIZE_OUT_OF_BOUNDS = messageKey('dialog.optimize.size-out-of-bounds');
export const OPTIMIZE_SMALLEST = messageKey('dialog.optimize.smallest');
export const PDFA_REMOVALS_SAVED = messageKey('dialog.pdfa-removals.saved');
export const PDFA_REMOVALS_LEFT_OUT = messageKey('dialog.pdfa-removals.left-out');
export const PDFA_LEFT_OUT_POPUP = messageKey('dialog.pdfa-removals.popup');
export const PDFA_LEFT_OUT_HIDDEN = messageKey('dialog.pdfa-removals.hidden');
export const PDFA_LEFT_OUT_SOUND = messageKey('dialog.pdfa-removals.sound');
export const PDFA_LEFT_OUT_MOVIE = messageKey('dialog.pdfa-removals.movie');
export const PDFA_LEFT_OUT_3D = messageKey('dialog.pdfa-removals.3d');
export const PDFA_LEFT_OUT_OTHER = messageKey('dialog.pdfa-removals.other');
export const PDFA_LEFT_OUT_MORE = messageKey('dialog.pdfa-removals.more');
export const PDFA_REMOVALS_TAGS = messageKey('dialog.pdfa-removals.tags');
export const PDFA_LEVEL_TITLE = messageKey('dialog.pdfa-level.title');
export const PDFA_LEVEL = messageKey('dialog.pdfa-level.level');
export const PDFA_LEVEL_2B = messageKey('dialog.pdfa-level.2b');
export const PDFA_LEVEL_2B_NOTE = messageKey('dialog.pdfa-level.2b-note');
export const PDFA_LEVEL_1B = messageKey('dialog.pdfa-level.1b');
export const PDFA_LEVEL_1B_NOTE = messageKey('dialog.pdfa-level.1b-note');
export const PDFA_LEVEL_3B = messageKey('dialog.pdfa-level.3b');
export const PDFA_LEVEL_3B_NOTE = messageKey('dialog.pdfa-level.3b-note');
export const TEXT_TO_CURVES_COMMAND_TITLE = messageKey('command.convert-text-to-curves.title');
export const TEXT_TO_CURVES_TITLE = messageKey('dialog.text-to-curves.title');
export const TEXT_TO_CURVES_SAVES = messageKey('dialog.text-to-curves.saves');
export const TEXT_TO_CURVES_LOSES = messageKey('dialog.text-to-curves.loses');
export const TEXT_TO_CURVES_FIELDS = messageKey('dialog.text-to-curves.fields');
export const TEXT_TO_CURVES_TAGS = messageKey('dialog.text-to-curves.tags');
export const TEXT_TO_CURVES_APPLY = messageKey('dialog.text-to-curves.apply');
export const CURVES_RESULT_TITLE = messageKey('dialog.curves-result.title');
export const CURVES_RESULT_SIZE = messageKey('dialog.curves-result.size');
export const CURVES_RESULT_KEPT_ALL = messageKey('dialog.curves-result.kept-all');
export const CURVES_RESULT_LOST = messageKey('dialog.curves-result.lost');
export const CURVES_RESULT_UNCOMPARED = messageKey('dialog.curves-result.uncompared');
export const CURVES_RESULT_FONTS_LEFT = messageKey('dialog.curves-result.fonts-left');
export const CURVES_RESULT_OPEN = messageKey('dialog.curves-result.open');
export const CURVES_LOST_PAGES = messageKey('dialog.curves-result.lost-pages');
export const CURVES_LOST_MARKS = messageKey('dialog.curves-result.lost-marks');
export const CURVES_LOST_LINKS = messageKey('dialog.curves-result.lost-links');
export const CURVES_LOST_LINK_TARGETS = messageKey('dialog.curves-result.lost-link-targets');
export const CURVES_LOST_BOOKMARKS = messageKey('dialog.curves-result.lost-bookmarks');
export const CURVES_LOST_ATTACHMENTS = messageKey('dialog.curves-result.lost-attachments');
export const CURVES_LOST_LAYERS = messageKey('dialog.curves-result.lost-layers');
export const CURVES_LOST_FIELDS = messageKey('dialog.curves-result.lost-fields');
export const CURVES_LOST_TAGS = messageKey('dialog.curves-result.lost-tags');
export const CURVES_LOST_TITLE = messageKey('dialog.curves-result.lost-title');
export const PRINT_COMMAND_TITLE = messageKey('command.print.title');
export const EMAIL_COMMAND_TITLE = messageKey('command.email.title');
export const PRINT_TITLE = messageKey('dialog.print.title');
export const PRINT_DPI = messageKey('dialog.print.dpi');
export const PRINT_DPI_150 = messageKey('dialog.print.dpi-150');
export const PRINT_DPI_300 = messageKey('dialog.print.dpi-300');
export const PRINT_DPI_600 = messageKey('dialog.print.dpi-600');
export const PRINT_DPI_150_NOTE = messageKey('dialog.print.dpi-150-note');
export const PRINT_DPI_300_NOTE = messageKey('dialog.print.dpi-300-note');
export const PRINT_DPI_600_NOTE = messageKey('dialog.print.dpi-600-note');
export const PRINT_QUALITY_DESCRIPTION = messageKey('setting.rendering-print-quality.description');
export const RENDER_QUALITY_TITLE = messageKey('setting.rendering-quality.title');
export const RENDER_QUALITY_DESCRIPTION = messageKey('setting.rendering-quality.description');
export const RENDER_QUALITY_EXACT = messageKey('setting.rendering-quality.exact');
export const RENDER_QUALITY_ONE_AND_A_HALF = messageKey('setting.rendering-quality.one-and-a-half');
export const RENDER_QUALITY_DOUBLE = messageKey('setting.rendering-quality.double');
export const PAGE_MEMORY_TITLE = messageKey('setting.rendering-page-memory.title');
export const PAGE_MEMORY_DESCRIPTION = messageKey('setting.rendering-page-memory.description');
export const PAGE_MEMORY_AUTOMATIC = messageKey('setting.rendering-page-memory.automatic');
export const PAGE_MEMORY_512 = messageKey('setting.rendering-page-memory.512');
export const PAGE_MEMORY_1024 = messageKey('setting.rendering-page-memory.1024');
export const PAGE_MEMORY_2048 = messageKey('setting.rendering-page-memory.2048');
export const PAGE_MEMORY_4096 = messageKey('setting.rendering-page-memory.4096');
export const TILE_THRESHOLD_TITLE = messageKey('setting.rendering-tile-threshold.title');
export const TILE_THRESHOLD_DESCRIPTION = messageKey('setting.rendering-tile-threshold.description');
export const PRINT_APPLY = messageKey('dialog.print.apply');
export const PRINT_PAGES_NOTE = messageKey('dialog.print.pages-note');
export const GROUP_COMPARE = messageKey('surface.ribbon.group.compare');
export const GROUP_COMMENT_FILES = messageKey('surface.ribbon.group.comment-files');
export const ACCESSIBILITY_COMMAND_TITLE = messageKey('command.accessibility-check.title');
export const ACCESSIBILITY_SUMMARY = messageKey('dialog.accessibility-check.summary');
export const ACCESSIBILITY_NOT_CONFORMANCE = messageKey('dialog.accessibility-check.not-conformance');
export const ACCESSIBILITY_REFUSED = messageKey('dialog.accessibility-check.refused');
export const ACCESSIBILITY_PERSON_HEADING = messageKey('dialog.accessibility-check.person-heading');
export const ACCESSIBILITY_RULE_5_1 = messageKey('dialog.accessibility-check.rule.5-1');
export const ACCESSIBILITY_RULE_6_2_1 = messageKey('dialog.accessibility-check.rule.6.2-1');
export const ACCESSIBILITY_RULE_7_1_4 = messageKey('dialog.accessibility-check.rule.7.1-4');
export const ACCESSIBILITY_RULE_7_1_5 = messageKey('dialog.accessibility-check.rule.7.1-5');
export const ACCESSIBILITY_RULE_7_1_8 = messageKey('dialog.accessibility-check.rule.7.1-8');
export const ACCESSIBILITY_RULE_7_1_9 = messageKey('dialog.accessibility-check.rule.7.1-9');
export const ACCESSIBILITY_RULE_7_1_10 = messageKey('dialog.accessibility-check.rule.7.1-10');
export const ACCESSIBILITY_RULE_7_1_11 = messageKey('dialog.accessibility-check.rule.7.1-11');
export const ACCESSIBILITY_RULE_7_3_1 = messageKey('dialog.accessibility-check.rule.7.3-1');
export const ACCESSIBILITY_RULE_7_16_1 = messageKey('dialog.accessibility-check.rule.7.16-1');
export const ACCESSIBILITY_RULE_7_18_1_2 = messageKey('dialog.accessibility-check.rule.7.18.1-2');
export const ACCESSIBILITY_RULE_7_18_1_3 = messageKey('dialog.accessibility-check.rule.7.18.1-3');
export const ACCESSIBILITY_RULE_7_18_3_1 = messageKey('dialog.accessibility-check.rule.7.18.3-1');
export const ACCESSIBILITY_RULE_7_18_5_2 = messageKey('dialog.accessibility-check.rule.7.18.5-2');
export const ACCESSIBILITY_RULE_7_21_4_1_1 = messageKey('dialog.accessibility-check.rule.7.21.4.1-1');
export const ACCESSIBILITY_RULE_UNKNOWN = messageKey('dialog.accessibility-check.rule.unknown');
export const ACCESSIBILITY_HUMAN_READING_ORDER = messageKey('dialog.accessibility-check.human.reading-order');
export const ACCESSIBILITY_HUMAN_ALT_TEXT = messageKey('dialog.accessibility-check.human.alternative-text-meaningful');
export const ACCESSIBILITY_HUMAN_HEADINGS = messageKey('dialog.accessibility-check.human.headings-reflect-structure');
export const ACCESSIBILITY_HUMAN_TABLES = messageKey('dialog.accessibility-check.human.table-headers-correct');
export const ACCESSIBILITY_HUMAN_COLOUR = messageKey('dialog.accessibility-check.human.colour-not-sole-means');
export const ACCESSIBILITY_HUMAN_LANGUAGE = messageKey('dialog.accessibility-check.human.language-of-passages');
export const ACCESSIBILITY_HUMAN_LINKS = messageKey('dialog.accessibility-check.human.link-text-meaningful');
// THE ACCESSIBILITY TAB (ADR-0183): the two reports as one context-panel tab, in plain words.
export const CONTEXT_PANEL_TAB_ACCESSIBILITY = messageKey('surface.context-panel.tab-accessibility');
export const ACCESSIBILITY_SECTIONS_LABEL = messageKey('surface.accessibility.sections');
export const ACCESSIBILITY_SECTION_CHECK = messageKey('surface.accessibility.section-check');
export const ACCESSIBILITY_SECTION_ORDER = messageKey('surface.accessibility.section-order');
export const ACCESSIBILITY_INTRO = messageKey('surface.accessibility.intro');
export const ACCESSIBILITY_RUN = messageKey('surface.accessibility.run');
export const ACCESSIBILITY_RUN_AGAIN = messageKey('surface.accessibility.run-again');
export const ACCESSIBILITY_RUNNING = messageKey('surface.accessibility.running');
export const ACCESSIBILITY_STALE = messageKey('surface.accessibility.stale');
export const ACCESSIBILITY_ALL_CLEAR = messageKey('surface.accessibility.all-clear');
export const ACCESSIBILITY_FIX_HEADING = messageKey('surface.accessibility.fix-heading');
export const ACCESSIBILITY_PERSON_RESULT_HEADING = messageKey('surface.accessibility.person-result-heading');
export const ACCESSIBILITY_PASSED_HEADING = messageKey('surface.accessibility.passed-heading');
export const ACCESSIBILITY_WHOLE_FILE = messageKey('surface.accessibility.whole-file');
export const ACCESSIBILITY_UNDECIDED = messageKey('surface.accessibility.undecided');
export const ACCESSIBILITY_SHOW_PROBLEM = messageKey('surface.accessibility.show-problem');
export const ACCESSIBILITY_SHOW_PROBLEM_LABEL = messageKey('surface.accessibility.show-problem-label');
export const ACCESSIBILITY_SHOWN_ON_PAGE = messageKey('surface.accessibility.shown-on-page');
export const ACCESSIBILITY_HIDE_MARK = messageKey('surface.accessibility.hide-mark');
export const ACCESSIBILITY_COUNT = messageKey('surface.accessibility.count');
export const ORDER_READING = messageKey('surface.accessibility.order-reading');
export const ORDER_INTRO = messageKey('surface.accessibility.order-intro');
export const ORDER_NO_TEXT = messageKey('surface.accessibility.order-no-text');
export const ORDER_SHOW_ITEM = messageKey('surface.accessibility.order-show-item');
export const STRUCTURE_ROLE_NAME = messageKey('surface.accessibility.structure-role');
export const ACCESSIBILITY_EXPLAIN_5_1 = messageKey('dialog.accessibility-check.explain.5-1');
export const ACCESSIBILITY_EXPLAIN_6_2_1 = messageKey('dialog.accessibility-check.explain.6.2-1');
export const ACCESSIBILITY_EXPLAIN_7_1_4 = messageKey('dialog.accessibility-check.explain.7.1-4');
export const ACCESSIBILITY_EXPLAIN_7_1_5 = messageKey('dialog.accessibility-check.explain.7.1-5');
export const ACCESSIBILITY_EXPLAIN_7_1_8 = messageKey('dialog.accessibility-check.explain.7.1-8');
export const ACCESSIBILITY_EXPLAIN_7_1_9 = messageKey('dialog.accessibility-check.explain.7.1-9');
export const ACCESSIBILITY_EXPLAIN_7_1_10 = messageKey('dialog.accessibility-check.explain.7.1-10');
export const ACCESSIBILITY_EXPLAIN_7_1_11 = messageKey('dialog.accessibility-check.explain.7.1-11');
export const ACCESSIBILITY_EXPLAIN_7_3_1 = messageKey('dialog.accessibility-check.explain.7.3-1');
export const ACCESSIBILITY_EXPLAIN_7_16_1 = messageKey('dialog.accessibility-check.explain.7.16-1');
export const ACCESSIBILITY_EXPLAIN_7_18_1_2 = messageKey('dialog.accessibility-check.explain.7.18.1-2');
export const ACCESSIBILITY_EXPLAIN_7_18_1_3 = messageKey('dialog.accessibility-check.explain.7.18.1-3');
export const ACCESSIBILITY_EXPLAIN_7_18_3_1 = messageKey('dialog.accessibility-check.explain.7.18.3-1');
export const ACCESSIBILITY_EXPLAIN_7_18_5_2 = messageKey('dialog.accessibility-check.explain.7.18.5-2');
export const ACCESSIBILITY_EXPLAIN_7_21_4_1_1 = messageKey('dialog.accessibility-check.explain.7.21.4.1-1');
export const EXPORT_ANNOTATIONS_JSON_TITLE = messageKey('command.export-annotations.json');
export const EXPORT_ANNOTATIONS_XFDF_TITLE = messageKey('command.export-annotations.xfdf');
export const EXPORT_ANNOTATIONS_FDF_TITLE = messageKey('command.export-annotations.fdf');
export const IMPORT_ANNOTATIONS_JSON_TITLE = messageKey('command.import-annotations.json');
export const IMPORT_ANNOTATIONS_XFDF_TITLE = messageKey('command.import-annotations.xfdf');
export const IMPORT_ANNOTATIONS_FDF_TITLE = messageKey('command.import-annotations.fdf');
export const IMPORT_ANNOTATIONS_PROBLEM_TITLE = messageKey('dialog.import-annotations.title');
export const IMPORT_ANNOTATIONS_UNREADABLE = messageKey('dialog.import-annotations.unreadable');
export const IMPORT_ANNOTATIONS_TOO_LARGE = messageKey('dialog.import-annotations.too-large');
export const COMPARE_COMMAND_TITLE = messageKey('command.compare-documents.title');
export const OPTIMIZE_CHECKING = messageKey('task.optimize-checking');
export const READ_BARCODES_COMMAND_TITLE = messageKey('command.read-barcodes.title');
export const PLACE_BARCODE_TOOL_TITLE = messageKey('command.organize.place-barcode');
export const PAGE_BARCODES_TITLE = messageKey('dialog.page-barcodes.title');
export const PAGE_BARCODES_FOUND = messageKey('dialog.page-barcodes.found');
export const PAGE_BARCODES_NONE = messageKey('dialog.page-barcodes.none');
export const PAGE_BARCODES_TRUNCATED = messageKey('dialog.page-barcodes.truncated');
export const PAGE_BARCODES_REFUSED = messageKey('dialog.page-barcodes.refused');
export const PAGE_BARCODES_TYPE = messageKey('dialog.page-barcodes.type');
export const PAGE_BARCODES_CONTENT = messageKey('dialog.page-barcodes.content');
export const PAGE_BARCODES_PAGE = messageKey('dialog.page-barcodes.page');
export const PAGE_BARCODES_FOUND_ALL = messageKey('dialog.page-barcodes.found-all');
export const PAGE_BARCODES_NONE_ALL = messageKey('dialog.page-barcodes.none-all');
export const PAGE_BARCODES_COPY = messageKey('dialog.page-barcodes.copy');
export const PAGE_BARCODES_COPY_ALL = messageKey('dialog.page-barcodes.copy-all');
export const PAGE_BARCODES_OPEN = messageKey('dialog.page-barcodes.open');
export const PAGE_BARCODES_READ_ALL = messageKey('dialog.page-barcodes.read-all');
export const PAGE_BARCODES_KIND_LINK = messageKey('dialog.page-barcodes.kind-link');
export const PAGE_BARCODES_KIND_PHONE = messageKey('dialog.page-barcodes.kind-phone');
export const PAGE_BARCODES_KIND_EMAIL = messageKey('dialog.page-barcodes.kind-email');
export const PAGE_BARCODES_KIND_CONTACT = messageKey('dialog.page-barcodes.kind-contact');
export const PAGE_BARCODES_KIND_TEXT = messageKey('dialog.page-barcodes.kind-text');
export const PAGE_BARCODES_FIELD_NAME = messageKey('dialog.page-barcodes.field-name');
export const PAGE_BARCODES_FIELD_TITLE = messageKey('dialog.page-barcodes.field-title');
export const PAGE_BARCODES_FIELD_COMPANY = messageKey('dialog.page-barcodes.field-company');
export const PAGE_BARCODES_FIELD_PHONE = messageKey('dialog.page-barcodes.field-phone');
export const PAGE_BARCODES_FIELD_EMAIL = messageKey('dialog.page-barcodes.field-email');
export const PAGE_BARCODES_FIELD_ADDRESS = messageKey('dialog.page-barcodes.field-address');
export const PAGE_BARCODES_FIELD_WEB = messageKey('dialog.page-barcodes.field-web');
export const PAGE_BARCODES_SHOW = messageKey('dialog.page-barcodes.show');
export const PAGE_BARCODES_SAVE_CONTACT = messageKey('dialog.page-barcodes.save-contact');
export const TOAST_CONTACT_SAVED = messageKey('toast.contact-saved');
export const TOAST_CONTACT_NOT_SAVED = messageKey('toast.contact-not-saved');
export const TOAST_BARCODE_LINK_STALE = messageKey('toast.barcode-link-stale');
export const TOAST_BARCODE_LINK_NOT_OPENED = messageKey('toast.barcode-link-not-opened');
export const TOAST_BARCODES_READING = messageKey('task.barcodes-reading');
export const PLACE_BARCODE_TITLE = messageKey('dialog.place-barcode.title');
export const PLACE_BARCODE_TEXT = messageKey('dialog.place-barcode.text');
export const PLACE_BARCODE_EMPTY = messageKey('dialog.place-barcode.empty');
export const PLACE_BARCODE_FORMAT = messageKey('dialog.place-barcode.format');
export const PLACE_BARCODE_QR = messageKey('dialog.place-barcode.qr');
export const PLACE_BARCODE_DATA_MATRIX = messageKey('dialog.place-barcode.data-matrix');
export const PLACE_BARCODE_AZTEC = messageKey('dialog.place-barcode.aztec');
export const PLACE_BARCODE_PDF417 = messageKey('dialog.place-barcode.pdf417');
export const PLACE_BARCODE_CODE128 = messageKey('dialog.place-barcode.code128');
export const PLACE_BARCODE_EAN13 = messageKey('dialog.place-barcode.ean13');
export const PLACE_BARCODE_REFUSED = messageKey('dialog.place-barcode.refused');
export const PLACE_BARCODE_APPLY = messageKey('dialog.place-barcode.apply');
export const EXPORT_EXCEL_COMMAND_TITLE = messageKey('command.export-excel.title');
export const EXPORT_EXCEL_TITLE = messageKey('dialog.export-excel.title');
export const EXPORT_EXCEL_LAYOUT = messageKey('dialog.export-excel.layout');
export const EXPORT_EXCEL_PAGES_NOTE = messageKey('dialog.export-excel.pages-note');
export const EXPORT_EXCEL_ENGINE = messageKey('dialog.export-excel.engine');
export const EXPORT_EXCEL_ENGINE_AUTOMATIC = messageKey('dialog.export-excel.engine.automatic');
export const EXPORT_EXCEL_ENGINE_AZURE = messageKey('dialog.export-excel.engine.azure');
export const EXPORT_EXCEL_ENGINE_CLAUDE = messageKey('dialog.export-excel.engine.claude');
export const EXPORT_EXCEL_ENGINE_BUILT_IN = messageKey('dialog.export-excel.engine.built-in');
export const EXPORT_EXCEL_BUILT_IN_NOTE = messageKey('dialog.export-excel.built-in-note');
export const EXPORT_EXCEL_SENDS_AZURE = messageKey('dialog.export-excel.sends.azure');
export const EXPORT_EXCEL_SENDS_CLAUDE = messageKey('dialog.export-excel.sends.claude');
export const EXCEL_SERVICE_REFUSED = messageKey('dialog.service-refused.body');
export const SERVICE_DETAILS = messageKey('dialog.service-refused.details');
export const SERVICE_WHY_REJECTED = messageKey('dialog.service-refused.why-rejected');
export const SERVICE_WHY_TOO_LARGE = messageKey('dialog.service-refused.why-too-large');
export const SERVICE_WHY_DECLINED = messageKey('dialog.service-refused.why-declined');
export const SERVICE_WHY_TRUNCATED = messageKey('dialog.service-refused.why-truncated');
export const SERVICE_WHY_UNREADABLE = messageKey('dialog.service-refused.why-unreadable');
export const SERVICE_WHY_NO_KEY = messageKey('dialog.service-refused.why-no-key');
export const SERVICE_WHY_KEY_REFUSED = messageKey('dialog.service-refused.why-key-refused');
export const SERVICE_WHY_UNREACHABLE = messageKey('dialog.service-refused.why-unreachable');
export const SERVICE_WHY_TIMED_OUT = messageKey('dialog.service-refused.why-timed-out');
export const SERVICE_WHY_UNAVAILABLE = messageKey('dialog.service-refused.why-unavailable');
export const SERVICE_WHY_ADDRESS = messageKey('dialog.service-refused.why-address');
export const SERVICE_WHY_NOT_DELETED = messageKey('dialog.service-refused.why-not-deleted');
export const SERVICE_WHY_UNPLACEABLE = messageKey('dialog.service-refused.why-unplaceable');
export const SERVICE_REFUSED_TITLE = messageKey('dialog.service-refused.title');
export const EXPORT_EXCEL_SHEET_PER_PAGE = messageKey('dialog.export-excel.sheet-per-page');
export const EXPORT_EXCEL_ONE_SHEET = messageKey('dialog.export-excel.one-sheet');
export const EXPORT_EXCEL_APPLY = messageKey('dialog.export-excel.apply');
export const EXPORT_EXCEL_PAGE = messageKey('dialog.export-excel.page');
export const EXPORT_EXCEL_PREVIOUS_PAGE = messageKey('dialog.export-excel.previous-page');
export const EXPORT_EXCEL_NEXT_PAGE = messageKey('dialog.export-excel.next-page');
export const EXPORT_EXCEL_NO_TABLES_HERE = messageKey('dialog.export-excel.no-tables-here');
export const EXPORT_EXCEL_TABLE = messageKey('dialog.export-excel.table');
export const EXPORT_EXCEL_CELL = messageKey('dialog.export-excel.cell');
export const EXPORT_EXCEL_CLIPPED = messageKey('dialog.export-excel.clipped');
export const EXPORT_EXCEL_TRUNCATED = messageKey('dialog.export-excel.truncated');
export const EXPORT_PAGE_IMAGES_PAGES_NOTE = messageKey('dialog.export-page-images.pages-note');
export const EXPORT_PAGE_IMAGES_FORMAT = messageKey('dialog.export-page-images.format');
export const EXPORT_PAGE_IMAGES_FORMAT_NOTE = messageKey('dialog.export-page-images.format-note');
export const EXPORT_PAGE_IMAGES_PNG = messageKey('dialog.export-page-images.png');
export const EXPORT_PAGE_IMAGES_JPEG = messageKey('dialog.export-page-images.jpeg');
export const EXPORT_PAGE_IMAGES_WEBP = messageKey('dialog.export-page-images.webp');
export const EXPORT_PAGE_IMAGES_DPI = messageKey('dialog.export-page-images.dpi');
export const EXPORT_PAGE_IMAGES_DPI_NOTE = messageKey('dialog.export-page-images.dpi-note');
export const EXPORT_PAGE_IMAGES_QUALITY = messageKey('dialog.export-page-images.quality');
export const EXPORT_PAGE_IMAGES_QUALITY_NOTE = messageKey('dialog.export-page-images.quality-note');
export const EXPORT_PAGE_IMAGES_OUT_OF_BOUNDS = messageKey('dialog.export-page-images.out-of-bounds');
export const EXPORT_PAGE_IMAGES_FILES = messageKey('dialog.export-page-images.files');
export const EXPORT_PAGE_IMAGES_UNCHANGED = messageKey('dialog.export-page-images.unchanged');
export const EXPORT_TEXT_COMMAND_TITLE = messageKey('command.export-text.title');
export const EXPORT_LAYOUT_TEXT_COMMAND_TITLE = messageKey('command.export-layout-text.title');
export const INSERT_IMAGE_COMMAND_TITLE = messageKey('command.insert-image.title');
export const INSERT_IMAGE_PROBLEM_TITLE = messageKey('dialog.insert-image-problem.title');
export const INSERT_IMAGE_UNREADABLE = messageKey('dialog.insert-image-problem.unreadable');
export const INSERT_IMAGE_TOO_LARGE = messageKey('dialog.insert-image-problem.too-large');
export const INSERT_IMAGE_TOO_MANY_PIXELS = messageKey('dialog.insert-image-problem.too-many-pixels');
export const INSERT_IMAGE_ABSENT = messageKey('dialog.insert-image-problem.absent');
/** TOOLS › Create, where D9's import rows land. */
export const GROUP_CREATE = messageKey('surface.ribbon.group.create');
export const NEW_FROM_MARKDOWN_COMMAND_TITLE = messageKey('command.new-from-markdown.title');
export const APPEND_MARKDOWN_COMMAND_TITLE = messageKey('command.append-markdown.title');
export const NEW_FROM_CSV_COMMAND_TITLE = messageKey('command.new-from-csv.title');
export const NEW_FROM_IMAGES_COMMAND_TITLE = messageKey('command.new-from-images.title');
export const NEW_FROM_OFFICE_COMMAND_TITLE = messageKey('command.new-from-office.title');
export const OPEN_FROM_URL_COMMAND_TITLE = messageKey('command.open-from-url.title');
export const NEW_FROM_CAMERA_COMMAND_TITLE = messageKey('command.new-from-camera.title');
export const CAMERA_CAPTURE_TITLE = messageKey('dialog.camera-capture.title');
export const CAMERA_CAPTURE_TAKE = messageKey('dialog.camera-capture.take');
export const CAMERA_CAPTURE_DONE = messageKey('dialog.camera-capture.done');
export const CAMERA_CAPTURE_COUNT = messageKey('dialog.camera-capture.count');
export const CAMERA_CAPTURE_PREVIEW = messageKey('dialog.camera-capture.preview');
export const CAMERA_CAPTURE_STARTING = messageKey('dialog.camera-capture.starting');
export const CAMERA_CAPTURE_DENIED = messageKey('dialog.camera-capture.denied');
export const CAMERA_CAPTURE_ABSENT = messageKey('dialog.camera-capture.absent');
export const CAMERA_CAPTURE_FAILED = messageKey('dialog.camera-capture.failed');
export const CAMERA_CAPTURE_NO_MEDIA_PACK = messageKey('dialog.camera-capture.no-media-pack');
export const CAMERA_CAPTURE_FULL = messageKey('dialog.camera-capture.full');
export const OPEN_FROM_URL_TITLE = messageKey('dialog.open-from-url.title');
export const OPEN_FROM_URL_LABEL = messageKey('dialog.open-from-url.label');
export const OPEN_FROM_URL_APPLY = messageKey('dialog.open-from-url.apply');
export const OPEN_FROM_URL_EMPTY = messageKey('dialog.open-from-url.empty');
export const OPEN_FROM_URL_TOO_LONG = messageKey('dialog.open-from-url.too-long');
export const OPEN_FROM_URL_SCHEME = messageKey('dialog.open-from-url.scheme');
export const URL_OPEN_PROBLEM_TITLE = messageKey('dialog.url-open-problem.title');
export const URL_OPEN_NOT_HTTPS = messageKey('dialog.url-open-problem.not-https');
export const URL_OPEN_CREDENTIALS = messageKey('dialog.url-open-problem.credentials');
export const URL_OPEN_BLOCKED_ADDRESS = messageKey('dialog.url-open-problem.blocked-address');
export const URL_OPEN_UNRESOLVABLE = messageKey('dialog.url-open-problem.unresolvable');
export const URL_OPEN_TOO_MANY_REDIRECTS = messageKey('dialog.url-open-problem.too-many-redirects');
export const URL_OPEN_HTTP_ERROR = messageKey('dialog.url-open-problem.http-error');
export const URL_OPEN_UNREACHABLE = messageKey('dialog.url-open-problem.unreachable');
export const URL_OPEN_TOO_LARGE = messageKey('dialog.url-open-problem.too-large');
export const URL_OPEN_NOT_A_PDF = messageKey('dialog.url-open-problem.not-a-pdf');
export const URL_OPEN_CONTESTED = messageKey('dialog.url-open-problem.contested');
export const URL_OPEN_WRITE_FAILED = messageKey('dialog.url-open-problem.write-failed');
export const URL_OPEN_ABSENT = messageKey('dialog.url-open-problem.absent');
export const URL_OPEN_AT_CAPACITY = messageKey('dialog.url-open-problem.at-capacity');
export const MARKDOWN_IMPORT_PROBLEM_TITLE = messageKey('dialog.markdown-import-problem.title');
export const MARKDOWN_IMPORT_UNREADABLE = messageKey('dialog.markdown-import-problem.unreadable');
export const MARKDOWN_IMPORT_TOO_LARGE = messageKey('dialog.markdown-import-problem.too-large');
export const MARKDOWN_IMPORT_NOT_UTF8 = messageKey('dialog.markdown-import-problem.not-utf8');
export const MARKDOWN_IMPORT_NOTHING_TO_DRAW = messageKey(
  'dialog.markdown-import-problem.nothing-to-draw',
);
export const MARKDOWN_IMPORT_CONTESTED = messageKey('dialog.markdown-import-problem.contested');
export const MARKDOWN_IMPORT_MALFORMED_CSV = messageKey('dialog.markdown-import-problem.malformed-csv');
export const MARKDOWN_IMPORT_MALFORMED_CSV_NO_LINE = messageKey(
  'dialog.markdown-import-problem.malformed-csv-no-line',
);
export const MARKDOWN_IMPORT_WRITE_FAILED = messageKey('dialog.markdown-import-problem.write-failed');
export const MARKDOWN_IMPORT_CONVERSION_FAILED = messageKey('dialog.markdown-import-problem.conversion-failed');
export const WORKBOOK_INCOMPLETE_TITLE = messageKey('dialog.workbook-incomplete.title');
export const WORKBOOK_INCOMPLETE_SAID = messageKey('dialog.workbook-incomplete.said');
export const WORKBOOK_INCOMPLETE_BLOCK = messageKey('dialog.workbook-incomplete.block');
export const WORKBOOK_INCOMPLETE_MORE = messageKey('dialog.workbook-incomplete.more');
export const BOXED_CHARACTERS_TITLE = messageKey('dialog.boxed-characters.title');
/** The pages a stamp left because they display nothing (ADR-0254). */
export const PAGES_LEFT_TITLE = messageKey('dialog.pages-left.title');
export const PAGES_LEFT_SAID = messageKey('dialog.pages-left.said');
export const PAGES_LEFT_MORE = messageKey('dialog.pages-left.more');
export const BOXED_CHARACTERS_SAID = messageKey('dialog.boxed-characters.said');
export const BOXED_CHARACTERS_AT = messageKey('dialog.boxed-characters.at');
export const BOXED_CHARACTERS_AT_LINE = messageKey('dialog.boxed-characters.at-line');
export const BOXED_CHARACTERS_MORE = messageKey('dialog.boxed-characters.more');
export const BOXED_CHARACTERS_SAID_EDIT = messageKey('dialog.boxed-characters.said-edit');
export const BOXED_CHARACTERS_ON_PAGE = messageKey('dialog.boxed-characters.on-page');
export const UNSEALED_COPIES_TITLE = messageKey('dialog.unsealed-copies.title');
export const UNSEALED_COPIES_SAID = messageKey('dialog.unsealed-copies.said');
export const UNSEALED_UNDO_COPIES = messageKey('dialog.unsealed-copies.undo');
export const MARKDOWN_IMPORT_ABSENT = messageKey('dialog.markdown-import-problem.absent');
export const MARKDOWN_IMPORT_AT_CAPACITY = messageKey('dialog.markdown-import-problem.at-capacity');
export const MARKDOWN_IMPORT_IMAGE_UNREADABLE = messageKey(
  'dialog.markdown-import-problem.image-unreadable',
);
export const MARKDOWN_IMPORT_IMAGE_UNREADABLE_NO_FILE = messageKey(
  'dialog.markdown-import-problem.image-unreadable-no-file',
);
export const MARKDOWN_IMPORT_TOO_MANY_PIXELS = messageKey(
  'dialog.markdown-import-problem.too-many-pixels',
);
export const MARKDOWN_IMPORT_TOO_MANY_PIXELS_NO_FILE = messageKey(
  'dialog.markdown-import-problem.too-many-pixels-no-file',
);
export const MARKDOWN_IMPORT_TOO_MANY_IMAGES = messageKey(
  'dialog.markdown-import-problem.too-many-images',
);
export const MARKDOWN_IMPORT_IMAGES_TOO_LARGE = messageKey(
  'dialog.markdown-import-problem.images-too-large',
);
export const GENERATE_TOC_COMMAND_TITLE = messageKey('command.generate-toc.title');
export const GENERATE_TOC_TITLE = messageKey('dialog.generate-toc.title');
export const GENERATE_TOC_INTRO = messageKey('dialog.generate-toc.intro');
export const GENERATE_TOC_TOO_LONG = messageKey('dialog.generate-toc.too-long');
export const GENERATE_TOC_PROBLEM_TITLE_LONG = messageKey('dialog.generate-toc.problem-title-long');
export const GENERATE_TOC_LIST = messageKey('dialog.generate-toc.list');
export const GENERATE_TOC_EMPTY = messageKey('dialog.generate-toc.empty');
export const GENERATE_TOC_TITLE_FIELD = messageKey('dialog.generate-toc.title-field');
export const GENERATE_TOC_PAGE = messageKey('dialog.generate-toc.page');
export const GENERATE_TOC_OUTDENT = messageKey('dialog.generate-toc.outdent');
export const GENERATE_TOC_INDENT = messageKey('dialog.generate-toc.indent');
export const GENERATE_TOC_MOVE_UP = messageKey('dialog.generate-toc.move-up');
export const GENERATE_TOC_MOVE_DOWN = messageKey('dialog.generate-toc.move-down');
export const GENERATE_TOC_DELETE = messageKey('dialog.generate-toc.delete');
export const GENERATE_TOC_ADD = messageKey('dialog.generate-toc.add');
export const GENERATE_TOC_ADD_TITLE = messageKey('dialog.generate-toc.add-title');
export const GENERATE_TOC_ADD_PAGE = messageKey('dialog.generate-toc.add-page');
export const GENERATE_TOC_APPLY = messageKey('dialog.generate-toc.apply');
export const GENERATE_TOC_PROBLEM_TITLE_EMPTY = messageKey('dialog.generate-toc.problem-title-empty');
export const GENERATE_TOC_PROBLEM_PAGE = messageKey('dialog.generate-toc.problem-page');
export const GENERATE_TOC_PROBLEM_NO_ROWS = messageKey('dialog.generate-toc.problem-no-rows');
export const TOAST_TOC_STALE = messageKey('toast.toc-stale');
export const DUPLICATE_PAGES_TITLE = messageKey('dialog.duplicate-pages.title');
export const DUPLICATE_PAGES_COMPARED = messageKey('dialog.duplicate-pages.compared');
export const DUPLICATE_PAGES_NONE = messageKey('dialog.duplicate-pages.none');
export const DUPLICATE_PAGES_GROUP = messageKey('dialog.duplicate-pages.group');
export const DUPLICATE_PAGES_REMOVE = messageKey('dialog.duplicate-pages.remove');
export const DUPLICATE_PAGES_TRUNCATED = messageKey('dialog.duplicate-pages.truncated');
export const FIND_DUPLICATES_COMMAND_TITLE = messageKey('command.find-duplicate-pages.title');
export const ABOUT_VERSION_LABEL = messageKey('dialog.about.version');
export const ABOUT_CHANNEL_LABEL = messageKey('dialog.about.channel');
export const ABOUT_CHANNEL_STORE = messageKey('dialog.about.channel-store');
export const ABOUT_CHANNEL_WEB = messageKey('dialog.about.channel-web');
export const ABOUT_CHANNEL_DEVELOPMENT = messageKey('dialog.about.channel-development');
export const ABOUT_WHAT = messageKey('dialog.about.what');
export const ABOUT_LICENCE = messageKey('dialog.about.licence');
export const ABOUT_SOURCE = messageKey('dialog.about.source');
export const ABOUT_LICENCES = messageKey('dialog.about.licences');
export const COMPONENTS_TITLE = messageKey('dialog.components.title');
export const COMPONENTS_COMMAND_TITLE = messageKey('command.show-components.title');
export const COMPONENTS_INTRO = messageKey('dialog.components.intro');
export const COMPONENTS_NAME = messageKey('dialog.components.name');
export const COMPONENTS_VERSION = messageKey('dialog.components.version');
export const COMPONENTS_STATE = messageKey('dialog.components.state');
export const COMPONENTS_PRESENT = messageKey('dialog.components.present');
export const COMPONENTS_VERIFIED = messageKey('dialog.components.verified');
export const COMPONENTS_ABSENT = messageKey('dialog.components.absent');
export const COMPONENTS_CHANGED = messageKey('dialog.components.changed');
export const COMPONENTS_CHANGED_DETAIL = messageKey('dialog.components.changed-detail');
export const COMPONENTS_CANNOT_START = messageKey('dialog.components.cannot-start');
export const COMPONENTS_VERIFY = messageKey('dialog.components.verify');
export const COMPONENTS_VERIFIED_NOTE = messageKey('dialog.components.verified-note');
export const COMPONENTS_REPAIR = messageKey('dialog.components.repair');
export const ROTATE_PAGE_TITLE = messageKey('command.rotate-page.title');
export const ROTATE_PAGE_180_TITLE = messageKey('command.rotate-page-180.title');
export const ROTATE_PAGE_270_TITLE = messageKey('command.rotate-page-270.title');
export const INSERT_BLANK_PAGE_TITLE = messageKey('command.insert-blank-page.title');
export const DUPLICATE_PAGE_TITLE = messageKey('command.duplicate-page.title');
export const DELETE_PAGE_TITLE = messageKey('command.delete-page.title');
export const FIND_TITLE = messageKey('command.find.title');
export const ZOOM_IN_TITLE = messageKey('command.zoom-in.title');
export const ZOOM_OUT_TITLE = messageKey('command.zoom-out.title');
export const FIT_WIDTH_TITLE = messageKey('command.fit-width.title');
export const FIT_PAGE_TITLE = messageKey('command.fit-page.title');
export const DARK_PAGE_TITLE = messageKey('setting.viewing.dark-page.title');
export const LOUPE_TITLE = messageKey('setting.viewing.loupe.title');
export const SPLIT_VIEW_TITLE = messageKey('setting.viewing.split.title');
export const SPLIT_SECOND_LABEL = messageKey('surface.split.second-label');
/** Split view's header bar and halves (the owner's design from the old app's split panel, FEATURES row 65). */
export const SPLIT_TITLE = messageKey('surface.split.title');
export const SPLIT_LEFT_PAGE = messageKey('surface.split.left-page');
export const SPLIT_RIGHT_PAGE = messageKey('surface.split.right-page');
export const SPLIT_OF = messageKey('surface.split.of');
export const SPLIT_BOTH = messageKey('surface.split.both');
export const SPLIT_BOTH_BACK = messageKey('surface.split.both-back');
export const SPLIT_BOTH_FORWARD = messageKey('surface.split.both-forward');
export const SPLIT_CLOSE = messageKey('surface.split.close');
export const SPLIT_HALF_PAGE = messageKey('surface.split.half-page');
export const SIDE_TITLE = messageKey('surface.side-by-side.title');
export const SIDE_SUBTITLE = messageKey('surface.side-by-side.subtitle');
/** What the bar says in place of its subtitle when both halves show one document (cloud-4 8a, F-H2). */
export const SIDE_PICK_SECOND = messageKey('surface.side-by-side.pick-second');
export const SIDE_CLOSE = messageKey('surface.side-by-side.close');
export const SIDE_CLOSE_TEXT = messageKey('surface.side-by-side.close-text');
export const SIDE_LEFT = messageKey('surface.side-by-side.left');
export const SIDE_RIGHT = messageKey('surface.side-by-side.right');
export const SIDE_DOCUMENT = messageKey('surface.side-by-side.document');
export const SIDE_HALF_LABEL = messageKey('surface.side-by-side.half-label');
export const SIDE_OPEN = messageKey('surface.side-by-side.open');
export const SIDE_ZOOM_OUT = messageKey('surface.side-by-side.zoom-out');
export const SIDE_ZOOM_IN = messageKey('surface.side-by-side.zoom-in');
export const SIDE_ZOOM = messageKey('surface.side-by-side.zoom');
export const SIDE_FIT_WIDTH = messageKey('surface.side-by-side.fit-width');
export const SIDE_FIT_PAGE = messageKey('surface.side-by-side.fit-page');
export const SIDE_COMPARE = messageKey('surface.side-by-side.compare');
export const SIDE_COMPARING = messageKey('surface.side-by-side.comparing');
export const SIDE_STOP = messageKey('surface.side-by-side.stop');
export const SIDE_DIFFERENCES = messageKey('surface.side-by-side.differences');
export const SIDE_DIFFERENCES_CLOSE = messageKey('surface.side-by-side.differences-close');
export const SIDE_COUNT = messageKey('surface.side-by-side.count');
export const SIDE_NONE = messageKey('surface.side-by-side.none');
export const SIDE_WHAT = messageKey('surface.side-by-side.what');
export const SIDE_NO_COMMON = messageKey('surface.side-by-side.no-common');
export const SIDE_MORE = messageKey('surface.side-by-side.more');
export const SIDE_CLIPPED = messageKey('surface.side-by-side.clipped');
export const SIDE_REFUSED = messageKey('surface.side-by-side.refused');
export const SIDE_MOVED = messageKey('surface.side-by-side.moved');
export const SIDE_FAILED = messageKey('surface.side-by-side.failed');
export const SIDE_ROW_TEXT = messageKey('surface.side-by-side.row-text');
export const SIDE_ROW_LAYOUT = messageKey('surface.side-by-side.row-layout');
export const SIDE_ROW_PAGE_SIZE = messageKey('surface.side-by-side.row-page-size');
export const SIDE_ROW_ANNOTATION_ADDED = messageKey('surface.side-by-side.row-annotation-added');
export const SIDE_ROW_ANNOTATION_REMOVED = messageKey('surface.side-by-side.row-annotation-removed');
export const SIDE_ROW_ANNOTATION_CHANGED = messageKey('surface.side-by-side.row-annotation-changed');
export const SIDE_ROW_GRAPHICS = messageKey('surface.side-by-side.row-graphics');
export const SIDE_ROW_INSERTED = messageKey('surface.side-by-side.row-inserted');
export const SIDE_ROW_REMOVED = messageKey('surface.side-by-side.row-removed');
export const SIDE_ROW_REPLACED = messageKey('surface.side-by-side.row-replaced');
export const SIDE_ROW_DELETED_TEXT = messageKey('surface.side-by-side.row-deleted-text');
export const SIDE_ROW_ADDED_TEXT = messageKey('surface.side-by-side.row-added-text');
export const SIDE_ROW_PAGES = messageKey('surface.side-by-side.row-pages');
export const SIDE_ROW_LEFT = messageKey('surface.side-by-side.row-left');
export const SIDE_ROW_RIGHT = messageKey('surface.side-by-side.row-right');
export const RULERS_TITLE = messageKey('setting.viewing.rulers.title');
export const GRID_TITLE = messageKey('setting.viewing.grid.title');
export const RECTANGLE_TOOL_TITLE = messageKey('command.annotate-rectangle.title');
export const ELLIPSE_TOOL_TITLE = messageKey('command.annotate-ellipse.title');
export const LINE_TOOL_TITLE = messageKey('command.annotate-line.title');
export const ARROW_TOOL_TITLE = messageKey('command.annotate-arrow.title');
export const INK_TOOL_TITLE = messageKey('command.annotate-ink.title');
export const REDACT_TOOL_TITLE = messageKey('command.annotate-redact.title');
export const REDACT_TEXT_TOOL_TITLE = messageKey('command.annotate-redact-text.title');
export const ANNOTATION_SURFACE_LABEL = messageKey('surface.annotation.label');
export const WORD_COUNT_COMMAND_TITLE = messageKey('command.word-count.title');
export const WORD_COUNT_TITLE = messageKey('dialog.word-count.title');
export const WORD_COUNT_WORDS_LABEL = messageKey('dialog.word-count.words');
export const WORD_COUNT_CHARACTERS_LABEL = messageKey('dialog.word-count.characters');
export const WORD_COUNT_CHARACTERS_TIGHT_LABEL = messageKey('dialog.word-count.characters-tight');
export const WORD_COUNT_PAGES_LABEL = messageKey('dialog.word-count.pages');
export const WORD_COUNT_LINES_LABEL = messageKey('dialog.word-count.lines');
export const WORD_COUNT_CJK_LABEL = messageKey('dialog.word-count.cjk');
export const WORD_COUNT_PARTIAL = messageKey('dialog.word-count.partial');
export const PAGE_STRUCTURE_COMMAND_TITLE = messageKey('command.page-structure.title');
export const PAGE_STRUCTURE_PAGE = messageKey('dialog.page-structure.page');
export const PAGE_STRUCTURE_UNTAGGED = messageKey('dialog.page-structure.untagged');
export const PAGE_STRUCTURE_LINES = messageKey('dialog.page-structure.lines');
export const PAGE_STRUCTURE_UNTAGGED_LINES = messageKey('dialog.page-structure.untagged-lines');
export const PAGE_STRUCTURE_IMAGES = messageKey('dialog.page-structure.images');
export const PAGE_STRUCTURE_TRUNCATED = messageKey('dialog.page-structure.truncated');
export const PAGE_STRUCTURE_REFUSED = messageKey('dialog.page-structure.refused');
export const SPELL_CHECK_COMMAND_TITLE = messageKey('command.spell-check.title');
export const SPELL_CHECK_LANGUAGE_EN = messageKey('dialog.spell-check.language-en');
export const CONTEXT_PANEL_TAB_SPELLING = messageKey('surface.context-panel.tab-spelling');
export const SPELLING_INTRO = messageKey('surface.spelling.intro');
export const SPELLING_START = messageKey('surface.spelling.start');
export const SPELLING_LANGUAGE = messageKey('surface.spelling.language');
export const SPELLING_READING = messageKey('surface.spelling.reading');
export const SPELLING_STOP = messageKey('surface.spelling.stop');
export const SPELLING_UNAVAILABLE = messageKey('surface.spelling.unavailable');
export const SPELLING_REFUSED = messageKey('surface.spelling.refused');
export const SPELLING_CLEAN = messageKey('surface.spelling.clean');
export const SPELLING_DONE = messageKey('surface.spelling.done');
export const SPELLING_AGAIN = messageKey('surface.spelling.again');
export const SPELLING_PROGRESS = messageKey('surface.spelling.progress');
export const SPELLING_FINISHED = messageKey('surface.spelling.finished');
export const SPELLING_CLEAN_TITLE = messageKey('surface.spelling.clean-title');
export const SPELLING_EMPTY_TITLE = messageKey('surface.spelling.empty-title');
export const SPELLING_SUGGESTIONS_HEADING = messageKey('surface.spelling.suggestions-heading');
export const SPELLING_WORD = messageKey('surface.spelling.word');
export const SPELLING_WHERE_TEXT = messageKey('surface.spelling.where-text');
export const SPELLING_WHERE_COMMENT = messageKey('surface.spelling.where-comment');
export const SPELLING_WHERE_FIELD = messageKey('surface.spelling.where-field');
export const SPELLING_SUGGESTIONS = messageKey('surface.spelling.suggestions');
export const SPELLING_NO_SUGGESTIONS = messageKey('surface.spelling.no-suggestions');
export const SPELLING_CHANGE_TO = messageKey('surface.spelling.change-to');
export const SPELLING_REPLACE = messageKey('surface.spelling.replace');
export const SPELLING_REPLACE_ALL = messageKey('surface.spelling.replace-all');
export const SPELLING_IGNORE = messageKey('surface.spelling.ignore');
export const SPELLING_IGNORE_ALL = messageKey('surface.spelling.ignore-all');
export const SPELLING_ADD = messageKey('surface.spelling.add');
export const SPELLING_ALSO = messageKey('surface.spelling.also');
export const SPELLING_OPTION_COMMENTS = messageKey('surface.spelling.option-comments');
export const SPELLING_OPTION_FIELDS = messageKey('surface.spelling.option-fields');
export const SPELLING_CHANGED = messageKey('surface.spelling.changed');
export const SPELLING_NOT_SHOWN = messageKey('surface.spelling.not-shown');
export const SPELLING_DICTIONARY_FULL = messageKey('surface.spelling.dictionary-full');
export const SPELLING_WORD_TOO_LONG = messageKey('surface.spelling.word-too-long');
export const SPELLING_COMMENTS_TITLE = messageKey('setting.editing.spelling-comments.title');
export const SPELLING_FIELDS_TITLE = messageKey('setting.editing.spelling-fields.title');
export const CONVERT_SCAN_COMMAND_TITLE = messageKey('command.convert-scan.title');
export const RIBBON_CONVERT_SCAN = messageKey('ribbon.convert-scan');
export const CONVERT_SCAN_TIP = messageKey('command.convert-scan.tip');
export const CONVERT_SCAN_TITLE = messageKey('dialog.convert-scan.title');
export const CONVERT_SCAN_INTRO = messageKey('dialog.convert-scan.intro');
export const CONVERT_SCAN_SEARCHABLE = messageKey('dialog.convert-scan.searchable');
export const CONVERT_SCAN_SEARCHABLE_BUTTON = messageKey('dialog.convert-scan.searchable-button');
export const CONVERT_SCAN_WORD = messageKey('dialog.convert-scan.word');
export const CONVERT_SCAN_WORD_BUTTON = messageKey('dialog.convert-scan.word-button');
export const CONVERT_SCAN_EXCEL = messageKey('dialog.convert-scan.excel');
export const CONVERT_SCAN_EXCEL_BUTTON = messageKey('dialog.convert-scan.excel-button');
export const CONVERT_SCAN_SEARCHABLE_NAME = messageKey('dialog.convert-scan.searchable-name');
export const CONVERT_SCAN_WORD_NAME = messageKey('dialog.convert-scan.word-name');
export const CONVERT_SCAN_EXCEL_NAME = messageKey('dialog.convert-scan.excel-name');
export const OCR_COMMAND_TITLE = messageKey('command.ocr.title');
export const OCR_EXPORT_COMMAND_TITLE = messageKey('command.ocr-export.title');
export const ENHANCE_COMMAND_TITLE = messageKey('command.enhance-scans.title');
export const ENHANCE_OUTCOME_TITLE = messageKey('dialog.enhance-outcome.title');
export const ENHANCE_OUTCOME_PAGES = messageKey('dialog.enhance-outcome.pages');
export const ENHANCE_OUTCOME_NONE = messageKey('dialog.enhance-outcome.none');
export const SCAN_COMMAND_TITLE = messageKey('command.straighten-scans.title');
export const SCAN_OUTCOME_TITLE = messageKey('dialog.scan-outcome.title');
export const SCAN_OUTCOME_PAGES = messageKey('dialog.scan-outcome.pages');
export const SCAN_OUTCOME_ONE_PAGE = messageKey('dialog.scan-outcome.one-page');
export const SCAN_OUTCOME_NO_SHEET = messageKey('dialog.scan-outcome.no-sheet');
export const SCAN_OUTCOME_UNREADABLE = messageKey('dialog.scan-outcome.unreadable');
export const SCAN_OUTCOME_NONE = messageKey('dialog.scan-outcome.none');
export const STRAIGHTEN_OUTCOME_TITLE = messageKey('dialog.straighten-outcome.title');
export const STRAIGHTEN_OUTCOME_PAGES = messageKey('dialog.straighten-outcome.pages');
export const STRAIGHTEN_OUTCOME_ONE_PAGE = messageKey('dialog.straighten-outcome.one-page');
export const STRAIGHTEN_OUTCOME_NONE = messageKey('dialog.straighten-outcome.none');
export const OCR_TITLE = messageKey('dialog.ocr.title');
export const OCR_UNAVAILABLE = messageKey('dialog.ocr.unavailable');
export const OCR_LANGUAGE = messageKey('dialog.ocr.language');
/** A dialog's page scope (`PageScopeChoice`): the pages it was opened for, counted, or every page. */
export const PAGE_SCOPE_LABEL = messageKey('dialog.page-scope.label');
export const PAGE_SCOPE_TARGET = messageKey('dialog.page-scope.target');
export const PAGE_SCOPE_ALL = messageKey('dialog.page-scope.all');
/** The page range an export asks for (`PageRangeChoice`): every page, or the pages a person types. */
export const PAGE_RANGE_LABEL = messageKey('dialog.page-range.label');
export const PAGE_RANGE_EVERY = messageKey('dialog.page-range.every');
export const PAGE_RANGE_SELECT = messageKey('dialog.page-range.select');
export const PAGE_RANGE_NUMBERS = messageKey('dialog.page-range.numbers');
export const PAGE_RANGE_NUMBERS_NOTE = messageKey('dialog.page-range.numbers-note');
/** *Select pages* with nothing typed, in every dialog that exports pages — one sentence, not one per export. */
export const PAGE_RANGE_EXPORT_EMPTY = messageKey('dialog.page-range.export-empty');
export const PAGE_RANGE_PRINT_EMPTY = messageKey('dialog.page-range.print-empty');
export const OCR_START = messageKey('dialog.ocr.start');
export const OCR_HANDWRITING = messageKey('dialog.ocr.handwriting');
export const OCR_KEYS_HELP = messageKey('dialog.ocr.keys-help');
export const OCR_HANDWRITING_READY = messageKey('dialog.ocr.handwriting-ready');
export const EXPORT_EXCEL_SERVICES_NO_KEY = messageKey('dialog.export-excel.services-no-key');
export const OCR_OUTCOME_TITLE = messageKey('dialog.ocr-outcome.title');
// THE PANEL A BOX'S READ ANSWERS WITH (the owner's Step 7c, 2026-10-08).
export const REGION_READ_TITLE = messageKey('dialog.region-read.title');
export const REGION_READ_ENGINE_TESSERACT = messageKey('dialog.region-read.engine.tesseract');
export const REGION_READ_ENGINE_CLAUDE = messageKey('dialog.region-read.engine.claude');
export const REGION_READ_ENGINE_AZURE = messageKey('dialog.region-read.engine.azure');
export const REGION_READ_READING = messageKey('dialog.region-read.reading');
export const REGION_READ_READING_NOTE = messageKey('dialog.region-read.reading-note');
export const REGION_READ_TEXT = messageKey('dialog.region-read.text');
export const REGION_READ_NOTE = messageKey('dialog.region-read.note');
export const REGION_READ_TABLE_NOTE = messageKey('dialog.region-read.table-note');
export const REGION_READ_WORD = messageKey('dialog.region-read.word');
export const REGION_READ_EXCEL = messageKey('dialog.region-read.excel');
export const REGION_READ_NOTHING = messageKey('dialog.region-read.nothing');
export const REGION_READ_FAILED = messageKey('dialog.region-read.failed');
export const REGION_READ_COPY = messageKey('dialog.region-read.copy');
export const REGION_READ_INSERT = messageKey('dialog.region-read.insert');
export const TOAST_REGION_INSERTED = messageKey('toast.region-inserted');
export const OCR_OUTCOME_RECOGNISED = messageKey('dialog.ocr-outcome.recognised');
export const OCR_OUTCOME_NONE = messageKey('dialog.ocr-outcome.none');
export const OCR_OUTCOME_SKIPPED = messageKey('dialog.ocr-outcome.skipped');
export const OCR_OUTCOME_STOPPED = messageKey('dialog.ocr-outcome.stopped');
export const OCR_LANGUAGE_ENG = messageKey('dialog.ocr.language-eng');
export const OCR_LANGUAGE_SPA = messageKey('dialog.ocr.language-spa');
export const OCR_LANGUAGE_FRA = messageKey('dialog.ocr.language-fra');
export const OCR_LANGUAGE_DEU = messageKey('dialog.ocr.language-deu');
export const OCR_LANGUAGE_POR = messageKey('dialog.ocr.language-por');
export const OCR_LANGUAGE_ITA = messageKey('dialog.ocr.language-ita');
export const OCR_LANGUAGE_NLD = messageKey('dialog.ocr.language-nld');
export const OCR_LANGUAGE_RUS = messageKey('dialog.ocr.language-rus');
export const OCR_LANGUAGE_ARA = messageKey('dialog.ocr.language-ara');
export const OCR_LANGUAGE_HEB = messageKey('dialog.ocr.language-heb');
export const OCR_LANGUAGE_HIN = messageKey('dialog.ocr.language-hin');
export const OCR_LANGUAGE_JPN = messageKey('dialog.ocr.language-jpn');
export const OCR_LANGUAGE_KOR = messageKey('dialog.ocr.language-kor');
export const OCR_LANGUAGE_CHI_SIM = messageKey('dialog.ocr.language-chi-sim');

/**
 * One title per model, keyed on the model's own name.
 *
 * **Fourteen flat exports and a record over them**, rather than the keys minted
 * inside this object: `en.test.ts` walks this module's exported **strings** to
 * find which catalogue entries are reachable, so a key that exists only inside a
 * record reads to it as an entry no code can ask for. The record is what
 * `OcrBody` indexes — a `switch` over fourteen names in a component would be the
 * mapping table B3a is about — and `satisfies Record<OcrLanguage, …>` is what
 * makes a fifteenth provisioned model a compile error here rather than a blank
 * button.
 */
export const OCR_LANGUAGE_NAMES = {
  eng: OCR_LANGUAGE_ENG,
  spa: OCR_LANGUAGE_SPA,
  fra: OCR_LANGUAGE_FRA,
  deu: OCR_LANGUAGE_DEU,
  por: OCR_LANGUAGE_POR,
  ita: OCR_LANGUAGE_ITA,
  nld: OCR_LANGUAGE_NLD,
  rus: OCR_LANGUAGE_RUS,
  ara: OCR_LANGUAGE_ARA,
  heb: OCR_LANGUAGE_HEB,
  hin: OCR_LANGUAGE_HIN,
  jpn: OCR_LANGUAGE_JPN,
  kor: OCR_LANGUAGE_KOR,
  chi_sim: OCR_LANGUAGE_CHI_SIM,
} as const satisfies Record<OcrLanguage, MessageKey>;
/**
 * Translate page (ADR-0097). The language names are the catalogue's, keyed by the contract's ids, so
 * a twenty-first language is a compile error here rather than a blank option — `OCR_LANGUAGE_NAMES`'
 * shape.
 */
export const TRANSLATE_PAGE_TITLE = messageKey('command.edit.translate-page');
export const RIBBON_TRANSLATE_PAGE = messageKey('command.edit.translate-page.ribbon');
export const TRANSLATE_PAGE_DIALOG_TITLE = messageKey('dialog.translate-page.title');
export const TRANSLATE_PAGE_INTRO = messageKey('dialog.translate-page.intro');
export const TRANSLATE_PAGE_LANGUAGE = messageKey('dialog.translate-page.language');
export const TRANSLATE_PAGE_CHOOSE_LANGUAGE = messageKey('dialog.translate-page.choose-language');
export const TRANSLATE_PAGE_PROVIDER = messageKey('dialog.translate-page.provider');
export const TRANSLATE_PAGE_LIMITS = messageKey('dialog.translate-page.limits');
export const TRANSLATE_PAGE_NO_PROVIDER = messageKey('dialog.translate-page.no-provider');
export const TRANSLATE_PAGE_START = messageKey('dialog.translate-page.start');
export const TRANSLATE_PAGE_PROGRESS = messageKey('task.translate-page');
export const TRANSLATE_PAGES_PROGRESS = messageKey('task.translate-pages');
export const TRANSLATE_SCOPE_LABEL = messageKey('dialog.translate-page.scope');
export const TRANSLATE_SCOPE_PAGE = messageKey('dialog.translate-page.scope-page');
export const TRANSLATE_SCOPE_SELECTION = messageKey('dialog.translate-page.scope-selection');
export const TRANSLATE_SCOPE_DOCUMENT = messageKey('dialog.translate-page.scope-document');
export const TRANSLATE_SCOPE_PAGES = messageKey('dialog.translate-page.scope-pages');
export const TRANSLATE_SCOPE_PAGES_FIELD = messageKey('dialog.translate-page.scope-pages-field');
export const TRANSLATE_SCOPE_PAGES_EMPTY = messageKey('dialog.translate-page.scope-pages-empty');
export const TRANSLATE_SCOPE_SELECTION_NOTE = messageKey('dialog.translate-page.scope-selection-note');
export const TOAST_TEXT_TRANSLATED = messageKey('toast.text-translated');
export const TOAST_PAGES_TRANSLATED = messageKey('toast.pages-translated');
export const TOAST_PAGES_TRANSLATED_PARTLY = messageKey('toast.pages-translated-partly');
export const TOAST_NOTHING_SELECTED = messageKey('toast.translate-nothing-selected');
export const TOAST_PAGE_TRANSLATED = messageKey('toast.page-translated');
export const TOAST_NOTHING_TO_TRANSLATE = messageKey('toast.nothing-to-translate');
export const TOAST_NOTHING_MARKED = messageKey('toast.nothing-marked-for-redaction');
export const TOAST_TRANSLATE_REJECTED = messageKey('toast.translate-rejected');
export const TOAST_TRANSLATE_UNREADABLE = messageKey('toast.translate-unreadable');
/**
 * A translation stopped at an answer's bound, or a page the provider refused as too long for its model (ADR-0277):
 * nothing is written from half of one.
 */
export const TOAST_TRANSLATE_TOO_LONG = messageKey('toast.translate-too-long');
export const TOAST_SELECTION_TRANSLATION_TOO_LONG = messageKey('toast.selection-translation-too-long');
export const TOAST_TRANSLATE_NO_MODEL = messageKey('toast.translate-no-model');
export const TOAST_TRANSLATE_NOT_WRITABLE = messageKey('toast.translate-not-writable');
// NAMED, one constant each, because the catalogue's reachability check reads exported names — an
// inline `messageKey(…)` in the map below would be an entry no check can see is used.
export const TRANSLATION_LANGUAGE_EN = messageKey('translation.language.en');
export const TRANSLATION_LANGUAGE_FR = messageKey('translation.language.fr');
export const TRANSLATION_LANGUAGE_DE = messageKey('translation.language.de');
export const TRANSLATION_LANGUAGE_ES = messageKey('translation.language.es');
export const TRANSLATION_LANGUAGE_IT = messageKey('translation.language.it');
export const TRANSLATION_LANGUAGE_PT = messageKey('translation.language.pt');
export const TRANSLATION_LANGUAGE_NL = messageKey('translation.language.nl');
export const TRANSLATION_LANGUAGE_CA = messageKey('translation.language.ca');
export const TRANSLATION_LANGUAGE_GL = messageKey('translation.language.gl');
export const TRANSLATION_LANGUAGE_DA = messageKey('translation.language.da');
export const TRANSLATION_LANGUAGE_SV = messageKey('translation.language.sv');
export const TRANSLATION_LANGUAGE_NB = messageKey('translation.language.nb');
export const TRANSLATION_LANGUAGE_FI = messageKey('translation.language.fi');
export const TRANSLATION_LANGUAGE_ET = messageKey('translation.language.et');
export const TRANSLATION_LANGUAGE_IS = messageKey('translation.language.is');
export const TRANSLATION_LANGUAGE_GA = messageKey('translation.language.ga');
export const TRANSLATION_LANGUAGE_AF = messageKey('translation.language.af');
export const TRANSLATION_LANGUAGE_ID = messageKey('translation.language.id');
export const TRANSLATION_LANGUAGE_MS = messageKey('translation.language.ms');
export const TRANSLATION_LANGUAGE_SW = messageKey('translation.language.sw');
export const TRANSLATION_LANGUAGE_NAMES = {
  en: TRANSLATION_LANGUAGE_EN,
  fr: TRANSLATION_LANGUAGE_FR,
  de: TRANSLATION_LANGUAGE_DE,
  es: TRANSLATION_LANGUAGE_ES,
  it: TRANSLATION_LANGUAGE_IT,
  pt: TRANSLATION_LANGUAGE_PT,
  nl: TRANSLATION_LANGUAGE_NL,
  ca: TRANSLATION_LANGUAGE_CA,
  gl: TRANSLATION_LANGUAGE_GL,
  da: TRANSLATION_LANGUAGE_DA,
  sv: TRANSLATION_LANGUAGE_SV,
  nb: TRANSLATION_LANGUAGE_NB,
  fi: TRANSLATION_LANGUAGE_FI,
  et: TRANSLATION_LANGUAGE_ET,
  is: TRANSLATION_LANGUAGE_IS,
  ga: TRANSLATION_LANGUAGE_GA,
  af: TRANSLATION_LANGUAGE_AF,
  id: TRANSLATION_LANGUAGE_ID,
  ms: TRANSLATION_LANGUAGE_MS,
  sw: TRANSLATION_LANGUAGE_SW,
} as const satisfies Record<TranslationLanguage, MessageKey>;
export const EDITING_PERSONAL_DICTIONARY_TITLE = messageKey(
  'setting.editing.personal-dictionary.title',
);
export const EDITING_OCR_LANGUAGE_TITLE = messageKey('setting.editing.ocr-language.title');
export const EDITING_OCR_LANGUAGE_DESCRIPTION = messageKey('setting.editing.ocr-language.description');
export const LOG_DETAIL_TITLE = messageKey('setting.advanced.log-detail.title');
export const LOG_DETAIL_DESCRIPTION = messageKey('setting.advanced.log-detail.description');
export const LOG_DETAIL_PROBLEMS = messageKey('setting.advanced.log-detail.problems');
export const LOG_DETAIL_DETAILED = messageKey('setting.advanced.log-detail.detailed');
/** `advanced.log-detail`'s members, each its own exported key as the other option sets are. */
export const LOG_DETAIL_OPTION_TITLES = {
  problems: LOG_DETAIL_PROBLEMS,
  detailed: LOG_DETAIL_DETAILED,
} as const;
export const RECOGNISE_ON_EXPORT_TITLE = messageKey('setting.ocr.recognise-on-export.title');
export const RECOGNISE_ON_EXPORT_DESCRIPTION = messageKey('setting.ocr.recognise-on-export.description');
export const EDITING_AZURE_ENDPOINT_DESCRIPTION = messageKey('setting.editing.azure-di-endpoint.description');
export const EDITING_AZURE_KEY_DESCRIPTION = messageKey('setting.editing.azure-di-key.description');
export const SECOND_RENDERER_DESCRIPTION = messageKey('setting.viewing.second-renderer.description');
export const EDITING_AZURE_ENDPOINT_TITLE = messageKey('setting.editing.azure-di-endpoint.title');
export const EDITING_AZURE_KEY_TITLE = messageKey('setting.editing.azure-di-key.title');
export const RULER_UNIT_TITLE = messageKey('setting.viewing.ruler-unit.title');
export const SECOND_RENDERER_TITLE = messageKey('setting.viewing.second-renderer.title');
export const HORIZONTAL_RULER_LABEL = messageKey('surface.ruler.horizontal.label');
export const VERTICAL_RULER_LABEL = messageKey('surface.ruler.vertical.label');
export const ACCENT_TITLE = messageKey('setting.appearance.accent.title');
export const PALETTE_LABEL = messageKey('surface.palette.label');
export const PALETTE_PLACEHOLDER = messageKey('surface.palette.placeholder');
/** The title bar's light and dark switch (ADR-0132): what a click does, and why it is off under high contrast. */
export const THEME_SWITCH_TO_LIGHT = messageKey('surface.theme-switch.to-light');
export const THEME_SWITCH_TO_DARK = messageKey('surface.theme-switch.to-dark');
export const THEME_SWITCH_HIGH_CONTRAST = messageKey('surface.theme-switch.high-contrast');
export const PALETTE_EMPTY = messageKey('surface.palette.empty');
export const PALETTE_TITLE = messageKey('command.palette.title');
export const DESTINATIONS_LABEL = messageKey('surface.destinations.label');
export const DESTINATIONS_EMPTY = messageKey('surface.destinations.empty');
export const DESTINATIONS_UNAVAILABLE = messageKey('surface.destinations.unavailable');
export const DESTINATIONS_TRUNCATED = messageKey('surface.destinations.truncated');
export const DESTINATION_UNRESOLVED = messageKey('surface.destinations.unresolved');
export const FIND_CASE_SENSITIVE = messageKey('surface.find.case-sensitive');
export const FIND_WHOLE_WORD = messageKey('surface.find.whole-word');
export const FIND_REGEX = messageKey('surface.find.regex');
export const FIND_ALL_PAGES = messageKey('surface.find.all-pages');
export const FIND_CANCEL = messageKey('surface.find.cancel');
export const FIND_PROGRESS = messageKey('surface.find.progress');
export const FIND_CANCELLED = messageKey('surface.find.cancelled');
export const FIND_BAD_PATTERN = messageKey('surface.find.bad-pattern');
export const FIND_DOCUMENT_MATCHES = messageKey('surface.find.document-matches');
export const FIND_DOCUMENT_EMPTY = messageKey('surface.find.document-empty');
export const FIND_MATCH_ON_PAGE = messageKey('surface.find.match-on-page');
export const FIND_NEXT_MATCH = messageKey('surface.find.next-match');
export const FIND_PREVIOUS_MATCH = messageKey('surface.find.previous-match');
export const FIND_MATCH_POSITION = messageKey('surface.find.match-position');
export const TAB_STRIP_LABEL = messageKey('surface.tabs.label');
export const TAB_CLOSE = messageKey('surface.tabs.close');
export const TAB_OPEN_ANOTHER = messageKey('surface.tabs.open-another');
export const TAB_ALL_DOCUMENTS = messageKey('surface.tabs.all');
export const VIEW_PROBLEM_TITLE = messageKey('surface.view-problem.title');
export const VIEW_PROBLEM_BODY = messageKey('surface.view-problem.body');
export const VIEW_PROBLEM_RETRY = messageKey('surface.view-problem.retry');
/** A protected document whose prompt was cancelled: no error, the owner's sentence and two ways on (2026-11-10). */
export const VIEW_LOCKED_TITLE = messageKey('surface.view-locked.title');
export const VIEW_LOCKED_ENTER = messageKey('surface.view-locked.enter');
export const VIEW_LOCKED_CLOSE = messageKey('surface.view-locked.close');
export const WINDOW_PROBLEM_TITLE = messageKey('surface.window-problem.title');
export const WINDOW_PROBLEM_BODY = messageKey('surface.window-problem.body');
export const DIALOG_PROBLEM_TITLE = messageKey('surface.dialog-problem.title');
export const DIALOG_PROBLEM_BODY = messageKey('surface.dialog-problem.body');
export const START_TITLE = messageKey('surface.start.title');
export const START_PRODUCT = messageKey('surface.start.product');
export const START_TAGLINE = messageKey('surface.start.tagline');
export const START_VERSION = messageKey('surface.start.version');
export const COPYRIGHT_SIGN = messageKey('surface.copyright.sign');
export const COPYRIGHT_PUBLISHER = messageKey('surface.copyright.publisher');
export const COPYRIGHT_PUBLISHER_OPEN = messageKey('surface.copyright.publisher-open');
export const START_LICENCE = messageKey('surface.start.licence');
export const START_F1_HINT = messageKey('surface.start.shortcuts-hint');
export const KEYBOARD_SHORTCUTS_TITLE = messageKey('dialog.keyboard-shortcuts.title');
export const KEYBOARD_SHORTCUTS_COMMAND_TITLE = messageKey('command.keyboard-shortcuts.title');
export const HELP_COMMAND_TITLE = messageKey('command.help.title');
export const HELP_TITLE = messageKey('dialog.help.title');
export const HELP_SEARCH = messageKey('dialog.help.search');
export const HELP_HERE = messageKey('dialog.help.here');
export const HELP_ALL = messageKey('dialog.help.all');
export const HELP_NONE = messageKey('dialog.help.none');
export const HELP_BACK = messageKey('dialog.help.back');
export const HELP_SHOW_ME = messageKey('dialog.help.show-me');
export const HELP_ARTICLE_COUNT = messageKey('dialog.help.count');
export const SHORTCUTS_COMMAND_HEADER = messageKey('dialog.keyboard-shortcuts.command');
export const SHORTCUTS_CHORD_HEADER = messageKey('dialog.keyboard-shortcuts.chord');
export const SHORTCUTS_ACTIONS_HEADER = messageKey('dialog.keyboard-shortcuts.actions');
export const SHORTCUTS_CHANGE = messageKey('dialog.keyboard-shortcuts.change');
export const SHORTCUTS_RESET = messageKey('dialog.keyboard-shortcuts.reset');
export const SHORTCUTS_REMOVE = messageKey('dialog.keyboard-shortcuts.remove');
export const SHORTCUTS_RESET_ALL = messageKey('dialog.keyboard-shortcuts.reset-all');
export const SHORTCUTS_PRESS = messageKey('dialog.keyboard-shortcuts.press');
export const SHORTCUTS_NONE = messageKey('dialog.keyboard-shortcuts.none');
export const SHORTCUTS_CONFLICT = messageKey('dialog.keyboard-shortcuts.conflict');
export const SHORTCUTS_RESERVED = messageKey('dialog.keyboard-shortcuts.reserved');
export const SHORTCUTS_TYPING = messageKey('dialog.keyboard-shortcuts.typing');
export const SHORTCUTS_INCOMPLETE = messageKey('dialog.keyboard-shortcuts.incomplete');
export const SHORTCUTS_DROPPED = messageKey('dialog.keyboard-shortcuts.dropped');
export const SHORTCUTS_SETTING_TITLE = messageKey('setting.keyboard-shortcuts.title');
export const FEATURE_ANNOTATE_TITLE = messageKey('command.start-annotate.title');
export const FEATURE_FORMS_TITLE = messageKey('command.start-forms.title');
export const FEATURE_OCR_TITLE = messageKey('command.start-ocr.title');
export const FEATURE_SPLIT_MERGE_TITLE = messageKey('command.start-split-merge.title');
export const FEATURE_ENCRYPT_SIGN_TITLE = messageKey('command.start-encrypt-sign.title');
export const FEATURE_EXPORT_TITLE = messageKey('command.start-export.title');
export const FEATURE_ANNOTATE_SUMMARY = messageKey('command.start-annotate.summary');
export const FEATURE_FORMS_SUMMARY = messageKey('command.start-forms.summary');
export const FEATURE_OCR_SUMMARY = messageKey('command.start-ocr.summary');
export const FEATURE_SPLIT_MERGE_SUMMARY = messageKey('command.start-split-merge.summary');
export const FEATURE_ENCRYPT_SIGN_SUMMARY = messageKey('command.start-encrypt-sign.summary');
export const FEATURE_EXPORT_SUMMARY = messageKey('command.start-export.summary');
export const START_ABSENT = messageKey('surface.start.absent');
export const START_AT_CAPACITY = messageKey('surface.start.at-capacity');
export const START_NO_PATH = messageKey('surface.start.no-path');
/** A file another program holds open and lets nobody else read — every open route says this one sentence (7a). */
export const START_BUSY = messageKey('surface.start.busy');
/** A file this account may not read — every open route says this one sentence (7a). */
export const START_DENIED = messageKey('surface.start.denied');
/** An open that failed for a reason this build did not expect: said, never silent (7a). */
export const START_FAILED = messageKey('surface.start.failed');
/** The dialog that says why an open did not happen while a document is already on screen. */
export const OPEN_PROBLEM_TITLE = messageKey('dialog.open-problem.title');
/** The dialog that says, as a document opens, that its file cannot be saved over (cloud-4 7b). */
export const READ_ONLY_FILE_TITLE = messageKey('dialog.read-only-file.title');
export const READ_ONLY_FILE_READ_ONLY = messageKey('dialog.read-only-file.read-only');
export const READ_ONLY_FILE_HELD = messageKey('dialog.read-only-file.held');
export const START_DROP_HINT = messageKey('surface.start.drop-hint');
export const DROP_OVERLAY = messageKey('surface.drop.overlay');
export const PRIVACY_RECENT_PREVIEWS_TITLE = messageKey('setting.privacy.recent-previews.title');
/** Settings › Privacy's crash-report switch, and the start screen's offer after a crash (ADR-0109). */
export const PRIVACY_CRASH_REPORTS_TITLE = messageKey('setting.privacy.crash-reports.title');
export const PRIVACY_CRASH_REPORTS_DESCRIPTION = messageKey('setting.privacy.crash-reports.description');
export const AI_SETUP_OFFER = messageKey('surface.ai-setup-offer.question');
export const AI_SETUP_OFFER_SET_UP = messageKey('surface.ai-setup-offer.set-up');
export const AI_SETUP_OFFER_SKIP = messageKey('surface.ai-setup-offer.skip');
export const CRASH_REPORT_OFFER = messageKey('surface.crash-report.offer');
export const CRASH_REPORT_SHARE = messageKey('surface.crash-report.share');
export const CRASH_REPORT_DISMISS = messageKey('surface.crash-report.dismiss');
export const CRASH_REPORT_ADDRESS_LABEL = messageKey('surface.crash-report.address');
export const CRASH_REPORT_COPY = messageKey('surface.crash-report.copy');
export const CRASH_REPORT_FRAGMENTS = messageKey('surface.crash-report.fragments');
export const CRASH_REPORT_SHARE_FAILED = messageKey('surface.crash-report.share-failed');
export const CRASH_REPORT_CONFIRM = messageKey('surface.crash-report.confirm');
export const CRASH_REPORT_CONFIRM_SHARE = messageKey('surface.crash-report.confirm-share');
export const CRASH_REPORT_CANCEL = messageKey('surface.crash-report.cancel');
export const PRIVACY_RECENT_PREVIEWS_DESCRIPTION = messageKey('setting.privacy.recent-previews.description');
export const RECENT_HEADING = messageKey('surface.recent.heading');
export const RECENT_PLACEHOLDER = messageKey('surface.recent.placeholder');
export const RECENT_TODAY = messageKey('surface.recent.today');
export const RECENT_YESTERDAY = messageKey('surface.recent.yesterday');
export const RECENT_IN_DOCUMENTS = messageKey('surface.recent.in-documents');
export const RECENT_IN_DOWNLOADS = messageKey('surface.recent.in-downloads');
export const RECENT_IN_DESKTOP = messageKey('surface.recent.in-desktop');
export const RECENT_WHERE_NESTED = messageKey('surface.recent.where-nested');
export const RECENT_META = messageKey('surface.recent.meta');
export const RECENT_LABEL = messageKey('surface.recent.label');
export const RECENT_EMPTY = messageKey('surface.recent.empty');
export const RECENT_MISSING = messageKey('surface.recent.missing');
/** A recent file that is not there now, drawn disabled and saying so in both views (ADR-0143). */
export const RECENT_UNAVAILABLE = messageKey('surface.recent.unavailable');
export const RECENT_UNAVAILABLE_NAMED = messageKey('surface.recent.unavailable-named');
export const RECENT_UNAVAILABLE_AT = messageKey('surface.recent.unavailable-at');
/** A recent file whose check had not answered when the list was due: the list shows at once and this resolves. */
export const RECENT_CHECKING = messageKey('surface.recent.checking');
export const RECENT_CHECKING_NAMED = messageKey('surface.recent.checking-named');
export const RECOVER_OFFER = messageKey('surface.recent.recover-offer');
export const RECOVER_HEADING = messageKey('surface.recent.recover-heading');
export const RECOVER_SHOWN = messageKey('surface.recent.recover-shown');
export const RECOVER_ALL = messageKey('surface.recent.recover-all');
export const RECOVER_DISMISS = messageKey('surface.recent.recover-dismiss');
/** A document in the crash offer that is still being looked for, on its disabled button. */
export const RECOVER_CHECKING = messageKey('surface.recent.recover-checking');
/** The crash offer when every document that was open has gone from where it was. */
export const RECOVER_ALL_MISSING = messageKey('surface.recent.recover-all-missing');
export const RECOVER_LABEL = messageKey('surface.recent.recover-label');
export const LAYERS_LABEL = messageKey('surface.layers.label');
export const LAYERS_EMPTY = messageKey('surface.layers.empty');
export const LAYERS_UNAVAILABLE = messageKey('surface.layers.unavailable');
export const LAYERS_TRUNCATED = messageKey('surface.layers.truncated');
export const LINKS_LABEL = messageKey('surface.links.label');
export const LINKS_EMPTY = messageKey('surface.links.empty');
export const LINKS_UNAVAILABLE = messageKey('surface.links.unavailable');
export const LINKS_TRUNCATED = messageKey('surface.links.truncated');
export const LINKS_TO_PAGE = messageKey('surface.links.to-page');
export const LINKS_EXTERNAL = messageKey('surface.links.external');
export const LINKS_OUTLINE_LABEL = messageKey('surface.links.outline.label');
export const LINKS_OUTLINE_COLOUR = messageKey('surface.links.outline.colour');
export const LINKS_OUTLINE_NONE = messageKey('surface.links.outline.none');
export const LINKS_OUTLINE_THIN = messageKey('surface.links.outline.thin');
export const LINKS_OUTLINE_THICK = messageKey('surface.links.outline.thick');
export const LINKS_OUTLINE_DASHED = messageKey('surface.links.outline.dashed');
export const LINKS_OUTLINE_OTHER = messageKey('surface.links.outline.other');
export const ANNOTATIONS_LABEL = messageKey('surface.annotations.label');
export const ANNOTATIONS_EMPTY = messageKey('surface.annotations.empty');
export const ANNOTATIONS_UNAVAILABLE = messageKey('surface.annotations.unavailable');
export const ANNOTATIONS_TRUNCATED = messageKey('surface.annotations.truncated');
export const ANNOTATIONS_REMOVE = messageKey('surface.annotations.remove');
export const ANNOTATIONS_ROW = messageKey('surface.annotations.row');
export const FORMS_LABEL = messageKey('surface.forms.label');
export const FORMS_EMPTY = messageKey('surface.forms.empty');
export const FORMS_UNAVAILABLE = messageKey('surface.forms.unavailable');
export const FORMS_TRUNCATED = messageKey('surface.forms.truncated');
/** The Fields list's search, its page headings, an empty value and a search that matched nothing (the owner's K3). */
export const FORMS_SEARCH = messageKey('surface.forms.search');
export const FORMS_PAGE = messageKey('surface.forms.page');
export const FORMS_EMPTY_VALUE = messageKey('surface.forms.empty-value');
export const FORMS_NO_MATCH = messageKey('surface.forms.no-match');
export const FORMS_ROW = messageKey('surface.forms.row');
export const FORMS_GO_TO_PAGE = messageKey('surface.forms.go-to-page');
export const FORMS_READ_ONLY = messageKey('surface.forms.read-only');
export const FORMS_HIDDEN = messageKey('surface.forms.hidden');
export const FORMS_NOT_FILLABLE = messageKey('surface.forms.not-fillable');
/** A signature field in the Forms list (the owner's F8): an empty one is signed on the page; a signed one says so. */
export const FORMS_SIGN_ON_PAGE = messageKey('surface.forms.sign-on-page');
export const FORMS_SIGNED = messageKey('surface.forms.signed');
export const FORMS_CHOICE_EMPTY = messageKey('surface.forms.choice-empty');
export const FORMS_MANY_VALUES = messageKey('surface.forms.many-values');
export const FORMS_TOO_LONG = messageKey('surface.forms.too-long');
export const FLAT_FIELDS_COMMAND_TITLE = messageKey('command.flat-fields.title');
export const FLAT_FIELDS_TITLE = messageKey('dialog.flat-fields.title');
export const FLAT_FIELDS_GUESSED = messageKey('dialog.flat-fields.guessed');
export const FLAT_FIELDS_NONE = messageKey('dialog.flat-fields.none');
export const FLAT_FIELDS_TRUNCATED = messageKey('dialog.flat-fields.truncated');
// WHAT DETECT, FLATTEN AND TAB ORDER DO, in one plain sentence each: the ribbon's tooltip and the control's description.
export const DETECT_FIELDS_TIP = messageKey('command.forms.detect.tip');
export const FLATTEN_FORM_TIP = messageKey('command.forms.flatten.tip');
export const TAB_ORDER_TIP = messageKey('command.forms.tab-order.tip');
// WHAT EACH WAY OF PUTTING WORDS ON A PAGE MAKES, one sentence each (the owner's text E3): the page's own text, or a comment.
export const EDIT_TEXT_TIP = messageKey('command.edit.text.tip');
export const ADD_TEXT_TIP = messageKey('command.edit.add-text.tip');
export const TEXT_BOX_TIP = messageKey('command.comment.text-box.tip');
export const TYPEWRITER_TIP = messageKey('command.comment.typewriter.tip');
export const CALLOUT_TIP = messageKey('command.comment.callout.tip');
// THE ORDER THE TAB KEY WALKS A FORM'S FIELDS (ADR-0193).
export const TAB_ORDER_COMMAND_TITLE = messageKey('command.forms.tab-order.title');
export const RIBBON_TAB_ORDER = messageKey('surface.ribbon.tab-order');
export const TAB_ORDER_TITLE = messageKey('dialog.tab-order.title');
export const TAB_ORDER_LABEL = messageKey('dialog.tab-order.label');
export const TAB_ORDER_ROW = messageKey('dialog.tab-order.row');
export const TAB_ORDER_ROW_NOTE = messageKey('dialog.tab-order.row.note');
export const TAB_ORDER_COLUMN = messageKey('dialog.tab-order.column');
export const TAB_ORDER_COLUMN_NOTE = messageKey('dialog.tab-order.column.note');
export const TAB_ORDER_STRUCTURE = messageKey('dialog.tab-order.structure');
export const TAB_ORDER_STRUCTURE_NOTE = messageKey('dialog.tab-order.structure.note');
export const TAB_ORDER_APPLY = messageKey('dialog.tab-order.apply');
export const TOAST_TAB_ORDER_SET = messageKey('toast.tab-order-set');
export const TAB_ORDER_CLICK = messageKey('dialog.tab-order.click');
export const TAB_ORDER_CLICK_NOTE = messageKey('dialog.tab-order.click.note');
export const TAB_ORDER_BOX = messageKey('surface.tab-order.box');
export const TAB_ORDER_LAYER_LABEL = messageKey('surface.tab-order.layer');
export const TAB_ORDER_BAR = messageKey('surface.tab-order.bar');
export const TAB_ORDER_BAR_SET = messageKey('surface.tab-order.set');
export const TAB_ORDER_BAR_CANCEL = messageKey('surface.tab-order.cancel');
export const TOAST_TAB_ORDER_GIVEN = messageKey('toast.tab-order-given');
// COPYING A FORM FIELD ONTO OTHER PAGES (ADR-0193).
export const FIELD_COPY_COMMAND_TITLE = messageKey('command.forms.copy-to-pages.title');
export const FIELD_COPY_TITLE = messageKey('dialog.field-copy.title');
export const FIELD_COPY_LABEL = messageKey('dialog.field-copy.label');
export const FIELD_COPY_NOTE = messageKey('dialog.field-copy.note');
export const FIELD_COPY_EMPTY = messageKey('dialog.field-copy.empty');
export const FIELD_COPY_OWN_PAGE = messageKey('dialog.field-copy.own-page');
export const FIELD_COPY_APPLY = messageKey('dialog.field-copy.apply');
// ALIGNING SELECTED FORM FIELDS AND MAKING THEM ONE SIZE (ADR-0193), the foot of the Properties tab.
export const FIELD_ARRANGE_ALIGN_LEFT = messageKey('command.forms.align-left.title');
export const FIELD_ARRANGE_ALIGN_RIGHT = messageKey('command.forms.align-right.title');
export const FIELD_ARRANGE_ALIGN_TOP = messageKey('command.forms.align-top.title');
export const FIELD_ARRANGE_ALIGN_BOTTOM = messageKey('command.forms.align-bottom.title');
export const FIELD_ARRANGE_CENTRE_HORIZONTALLY = messageKey('command.forms.centre-horizontally.title');
export const FIELD_ARRANGE_CENTRE_VERTICALLY = messageKey('command.forms.centre-vertically.title');
export const FIELD_ARRANGE_SAME_WIDTH = messageKey('command.forms.same-width.title');
export const FIELD_ARRANGE_SAME_HEIGHT = messageKey('command.forms.same-height.title');
export const FIELD_ARRANGE_SAME_SIZE = messageKey('command.forms.same-size.title');
export const FIELD_ARRANGE_DISTRIBUTE_HORIZONTALLY = messageKey('command.forms.distribute-horizontally.title');
export const FIELD_ARRANGE_DISTRIBUTE_VERTICALLY = messageKey('command.forms.distribute-vertically.title');
// THE PROPERTIES PANE FOR SELECTED FORM FIELDS (ADR-0193).
export const FIELD_PROPS_LABEL = messageKey('properties.field.label');
export const FIELD_PROPS_ACTIONS = messageKey('properties.field.actions');
export const FIELD_PROPS_HEADING_ONE = messageKey('properties.field.heading-one');
export const FIELD_PROPS_HEADING_MANY = messageKey('properties.field.heading-many');
export const FIELD_PROPS_WHERE = messageKey('properties.field.where');
export const FIELD_PROPS_FIRST_SHOWN = messageKey('properties.field.first-shown');
export const FIELD_PROPS_ONE_ONLY = messageKey('properties.field.one-only');
export const FIELD_PROPS_UNREADABLE = messageKey('properties.field.unreadable');
export const FIELD_PROPS_NAME = messageKey('properties.field.name');
export const FIELD_PROPS_TOOLTIP = messageKey('properties.field.tooltip');
export const FIELD_PROPS_REQUIRED = messageKey('properties.field.required');
export const FIELD_PROPS_READ_ONLY = messageKey('properties.field.read-only');
export const FIELD_PROPS_DEFAULT = messageKey('properties.field.default');
export const FIELD_PROPS_FONT = messageKey('properties.field.font');
export const FIELD_PROPS_FONT_HELVETICA = messageKey('properties.field.font.helvetica');
export const FIELD_PROPS_FONT_TIMES = messageKey('properties.field.font.times');
export const FIELD_PROPS_FONT_COURIER = messageKey('properties.field.font.courier');
export const FIELD_PROPS_FONT_SIZE = messageKey('properties.field.font-size');
export const FIELD_PROPS_BORDER_COLOUR = messageKey('properties.field.border-colour');
export const FIELD_PROPS_FILL_COLOUR = messageKey('properties.field.fill-colour');
export const FIELD_PROPS_COLOUR_NONE = messageKey('properties.field.colour-none');
export const FIELD_PROPS_COLOUR_BLACK = messageKey('properties.field.colour-black');
export const FIELD_PROPS_COLOUR_WHITE = messageKey('properties.field.colour-white');
export const FIELD_PROPS_BORDER_WIDTH = messageKey('properties.field.border-width');
export const FIELD_PROPS_MULTILINE = messageKey('properties.field.multiline');
export const FIELD_PROPS_OPTIONS = messageKey('properties.field.options');
export const FIELD_PROPS_OPTION_TEXT = messageKey('properties.field.option-text');
export const FIELD_PROPS_OPTION_VALUE = messageKey('properties.field.option-value');
export const FIELD_PROPS_OPTION_VALUE_SAME = messageKey('properties.field.option-value-same');
export const FIELD_PROPS_OPTION_UP = messageKey('properties.field.option-up');
export const FIELD_PROPS_OPTION_DOWN = messageKey('properties.field.option-down');
export const FIELD_PROPS_OPTION_REMOVE = messageKey('properties.field.option-remove');
export const FIELD_PROPS_OPTION_ADD = messageKey('properties.field.option-add');
export const FIELD_PROPS_OPTION_SORT = messageKey('properties.field.option-sort');
export const FIELD_PROPS_OPTION_WORD = messageKey('properties.field.option-word');
export const FIELD_PROPS_OPTION_VALUES_HINT = messageKey('properties.field.option-values-hint');
export const FIELD_PROPS_FORMAT = messageKey('properties.field.format');
export const FIELD_PROPS_FORMAT_NONE = messageKey('properties.field.format.none');
export const FIELD_PROPS_FORMAT_NUMBER = messageKey('properties.field.format.number');
export const FIELD_PROPS_FORMAT_PERCENT = messageKey('properties.field.format.percent');
export const FIELD_PROPS_FORMAT_DATE = messageKey('properties.field.format.date');
export const FIELD_PROPS_FORMAT_TIME = messageKey('properties.field.format.time');
export const FIELD_PROPS_FORMAT_CUSTOM = messageKey('properties.field.format.custom');
export const FIELD_PROPS_DECIMALS = messageKey('properties.field.decimals');
export const FIELD_PROPS_SEPARATORS = messageKey('properties.field.separators');
export const FIELD_PROPS_SEPARATORS_COMMA_DOT = messageKey('properties.field.separators.comma-dot');
export const FIELD_PROPS_SEPARATORS_NONE_DOT = messageKey('properties.field.separators.none-dot');
export const FIELD_PROPS_SEPARATORS_DOT_COMMA = messageKey('properties.field.separators.dot-comma');
export const FIELD_PROPS_SEPARATORS_NONE_COMMA = messageKey('properties.field.separators.none-comma');
export const FIELD_PROPS_SEPARATORS_APOSTROPHE_DOT = messageKey('properties.field.separators.apostrophe-dot');
export const FIELD_PROPS_NEGATIVE = messageKey('properties.field.negative');
export const FIELD_PROPS_NEGATIVE_MINUS = messageKey('properties.field.negative.minus');
export const FIELD_PROPS_NEGATIVE_RED = messageKey('properties.field.negative.red');
export const FIELD_PROPS_NEGATIVE_PARENS = messageKey('properties.field.negative.parens');
export const FIELD_PROPS_CURRENCY = messageKey('properties.field.currency');
export const FIELD_PROPS_CURRENCY_BEFORE = messageKey('properties.field.currency-before');
export const FIELD_PROPS_DATE_PATTERN = messageKey('properties.field.date-pattern');
export const FIELD_PROPS_TIME_PATTERN = messageKey('properties.field.time-pattern');
export const FIELD_PROPS_CALCULATION = messageKey('properties.field.calculation');
export const FIELD_PROPS_CALCULATION_NONE = messageKey('properties.field.calculation.none');
export const FIELD_PROPS_CALCULATION_SUM = messageKey('properties.field.calculation.sum');
export const FIELD_PROPS_CALCULATION_PRODUCT = messageKey('properties.field.calculation.product');
export const FIELD_PROPS_CALCULATION_AVERAGE = messageKey('properties.field.calculation.average');
export const FIELD_PROPS_CALCULATION_MIN = messageKey('properties.field.calculation.min');
export const FIELD_PROPS_CALCULATION_MAX = messageKey('properties.field.calculation.max');
export const FIELD_PROPS_CALCULATION_FIELDS = messageKey('properties.field.calculation-fields');
export const FIELD_PROPS_CALCULATION_CUSTOM = messageKey('properties.field.calculation-custom');
export const FIELD_PROPS_CALCULATION_ORDER = messageKey('properties.field.calculation-order');
export const FLAT_FIELDS_ALL_TEXT = messageKey('dialog.flat-fields.all-text');
export const FLAT_FIELDS_ACCEPT = messageKey('dialog.flat-fields.accept');
export const FLAT_FIELDS_FOUND = messageKey('dialog.flat-fields.found');
export const FLAT_FIELDS_ALREADY = messageKey('dialog.flat-fields.already');
export const FLAT_FIELDS_NONE_NEW = messageKey('dialog.flat-fields.none-new');
export const FLAT_FIELDS_KIND_TEXT = messageKey('dialog.flat-fields.kind-text');
export const FLAT_FIELDS_KIND_TICK = messageKey('dialog.flat-fields.kind-tick');
export const FLAT_FIELDS_KIND_RADIO = messageKey('dialog.flat-fields.kind-radio');
export const FLAT_FIELDS_ALL_PAGES = messageKey('dialog.flat-fields.all-pages');
export const FLAT_FIELDS_HAS_FOUND = messageKey('dialog.flat-fields.has-found');
export const FLAT_FIELDS_PAGE = messageKey('dialog.flat-fields.page');
export const EDIT_TEXT_COMMAND_TITLE = messageKey('command.text.edit');
export const TEXT_EDIT_LAYER_LABEL = messageKey('surface.text-edit.layer');
export const TEXT_EDIT_BLOCK_LABEL = messageKey('surface.text-edit.block');
export const TEXT_EDIT_EDITOR_LABEL = messageKey('surface.text-edit.editor');
export const TEXT_EDIT_NONE = messageKey('surface.text-edit.none');
export const TEXT_EDIT_UNREADABLE = messageKey('surface.text-edit.unreadable');
export const TEXT_EDIT_READ_FAILED = messageKey('surface.text-edit.read-failed');
export const OBJECT_EDIT_READ_FAILED = messageKey('toast.object-edit-read-failed');
export const TEXT_EDIT_TRUNCATED = messageKey('surface.text-edit.truncated');
export const TEXT_EDIT_FORMS_DEEPER = messageKey('surface.text-edit.forms-deeper');
export const TEXT_EDIT_FORMS_MORE = messageKey('surface.text-edit.forms-more');
export const TEXT_EDIT_FORMS_UNNAMED = messageKey('surface.text-edit.forms-unnamed');
export const TEXT_EDIT_COVERS = messageKey('surface.text-edit.covers');
export const TEXT_EDIT_RECOGNISE = messageKey('surface.text-edit.recognise');
export const TEXT_EDIT_NOT_WRITABLE = messageKey('surface.text-edit.not-writable');
/** The label beside the characters a font cannot show (ADR-0169), in the editor and the problem dialog. */
export const TEXT_EDIT_CHARACTERS_LABEL = messageKey('surface.text-edit.characters');
/** What the editor says under a refusal a change of words can pass: characters its font cannot show (ADR-0169 Decision 5). */
export const TEXT_EDIT_REFUSED_HINT = messageKey('surface.text-edit.refused-hint');
/** What the editor says under any other refusal it keeps the words through, which no change of words passes (RRRRRRR-16). */
export const TEXT_EDIT_REFUSED_ESC_HINT = messageKey('surface.text-edit.refused-esc-hint');
export const TEXT_NOT_IN_PLACE = messageKey('surface.text-edit.not-in-place');
/** A replacement that matched nothing a text object holds, or changed nothing (ADR-0169 Decision 6). */
export const NOTHING_TO_REPLACE = messageKey('surface.text-edit.nothing-to-replace');
/** A replacement that would change its text's width with more text after it on the line (`replaceLineRule.ts`). */
export const REPLACE_MOVES_LINE = messageKey('surface.text-edit.replace-moves-line');
/**
 * A block edit the writer found already says its words (ADR-0260). The editor closes on it and says nothing; this is the
 * sentence for the one route that shows a refusal rather than closing an editor, an edit made on a copy.
 */
export const TEXT_UNCHANGED = messageKey('surface.text-edit.text-unchanged');
export const TEXT_EDIT_HELD = messageKey('surface.text-edit.held');
/** A block whose words run past the page's edge: written whole, outlined, and said (the owner's Q7). */
export const TEXT_EDIT_PAST_PAGE = messageKey('surface.text-edit.past-page');
/** The one line an open block shows until its words change or it is widened: room first, then words (the owner, 2026-11-10). */
export const TEXT_EDIT_ROOM_TIP = messageKey('surface.text-edit.room-tip');
// THE EDITOR'S FORMATTING (ADR-0180): the ribbon group, each command, and the bar's own value controls.
export const TEXT_FORMAT_BOLD = messageKey('command.text.format.bold');
export const TEXT_FORMAT_ITALIC = messageKey('command.text.format.italic');
export const TEXT_FORMAT_UNDERLINE = messageKey('command.text.format.underline');
export const TEXT_FORMAT_STRIKE = messageKey('command.text.format.strike');
export const TEXT_FORMAT_SUPERSCRIPT = messageKey('command.text.format.superscript');
export const TEXT_FORMAT_SUBSCRIPT = messageKey('command.text.format.subscript');
export const TEXT_FORMAT_ALIGN_LEFT = messageKey('command.text.format.align-left');
export const TEXT_FORMAT_ALIGN_CENTER = messageKey('command.text.format.align-center');
export const TEXT_FORMAT_ALIGN_RIGHT = messageKey('command.text.format.align-right');
export const TEXT_FORMAT_ALIGN_JUSTIFY = messageKey('command.text.format.align-justify');
export const TEXT_FORMAT_BULLETS = messageKey('command.text.format.bullets');
export const TEXT_FORMAT_NUMBERING = messageKey('command.text.format.numbering');
export const TEXT_FORMAT_INDENT_MORE = messageKey('command.text.format.indent-more');
export const TEXT_FORMAT_INDENT_LESS = messageKey('command.text.format.indent-less');
export const TEXT_BLOCK_REMOVE = messageKey('surface.text-block.remove');
export const TEXT_MENU_LABEL = messageKey('surface.text-editor.menu');
export const TEXT_MENU_NO_SUGGESTIONS = messageKey('surface.text-editor.menu.no-suggestions');
export const TEXT_MENU_ADD_WORD = messageKey('surface.text-editor.menu.add-word');
export const TEXT_MENU_JOIN_ABOVE = messageKey('surface.text-editor.menu.join-above');
export const TEXT_MENU_JOIN_BELOW = messageKey('surface.text-editor.menu.join-below');
export const TEXT_MENU_SPLIT = messageKey('surface.text-editor.menu.split');
export const ADD_TEXT_COMMAND_TITLE = messageKey('command.text.add');
export const HINT_ADD_TEXT = messageKey('tool.hint.add-text');
export const TEXT_ADD_SURFACE = messageKey('surface.text-add.surface');
export const TEXT_HANDLE_WIDTH = messageKey('surface.text-block.handle-width');
export const TEXT_HANDLE_SCALE = messageKey('surface.text-block.handle-scale');
export const TEXT_HANDLE_MOVE = messageKey('surface.text-block.handle-move');
export const TEXT_HANDLE_TURN = messageKey('surface.text-block.handle-turn');
export const TEXT_FORMAT_FAMILY = messageKey('surface.text-format.family');
export const TEXT_FORMAT_FAMILY_RUN = messageKey('surface.text-format.family-run');
export const TEXT_FORMAT_SIZE = messageKey('surface.text-format.size');
export const TEXT_FORMAT_COLOUR_CUSTOM = messageKey('surface.text-format.colour-custom');
export const TEXT_FORMAT_COLOUR_AUTO = messageKey('surface.text-format.colour-auto');
export const TEXT_FORMAT_COLOUR_BLACK = messageKey('surface.text-format.colour-black');
export const TEXT_FORMAT_COLOUR_GREY = messageKey('surface.text-format.colour-grey');
export const TEXT_FORMAT_COLOUR_RED = messageKey('surface.text-format.colour-red');
export const TEXT_FORMAT_COLOUR_ORANGE = messageKey('surface.text-format.colour-orange');
export const TEXT_FORMAT_COLOUR_GREEN = messageKey('surface.text-format.colour-green');
export const TEXT_FORMAT_COLOUR_BLUE = messageKey('surface.text-format.colour-blue');
export const TEXT_FORMAT_COLOUR_PURPLE = messageKey('surface.text-format.colour-purple');
export const TEXT_FORMAT_SPACING = messageKey('surface.text-format.spacing');
export const TEXT_FORMAT_HIGHLIGHT = messageKey('surface.text-format.highlight');
export const TEXT_FORMAT_HIGHLIGHT_NONE = messageKey('surface.text-format.highlight-none');
export const TEXT_FORMAT_HIGHLIGHT_CUSTOM = messageKey('surface.text-format.highlight-custom');
export const TEXT_HIGHLIGHT_YELLOW = messageKey('surface.text-format.highlight-yellow');
export const TEXT_HIGHLIGHT_GREEN = messageKey('surface.text-format.highlight-green');
export const TEXT_HIGHLIGHT_BLUE = messageKey('surface.text-format.highlight-blue');
export const TEXT_HIGHLIGHT_PINK = messageKey('surface.text-format.highlight-pink');
export const TEXT_HIGHLIGHT_ORANGE = messageKey('surface.text-format.highlight-orange');
export const TEXT_FORMAT_CHARACTER_SPACING = messageKey('surface.text-format.character-spacing');
export const TEXT_FORMAT_SPACE_AFTER = messageKey('surface.text-format.space-after');
// THE ONE FONT PICKER (the owner's D1 to D4): its search, its groups, and what it says of the list (never of a font, N12).
export const FONT_PICKER_SEARCH = messageKey('surface.font-picker.search');
export const FONT_PICKER_LIST = messageKey('surface.font-picker.list');
export const FONT_GROUP_DOCUMENT = messageKey('surface.font-picker.group-document');
export const FONT_GROUP_RECENT = messageKey('surface.font-picker.group-recent');
export const FONT_GROUP_COMPUTER = messageKey('surface.font-picker.group-computer');
export const FONT_GROUP_BUNDLED = messageKey('surface.font-picker.group-bundled');
export const FONT_GROUP_BUILT_IN = messageKey('surface.font-picker.group-built-in');
export const FONT_GROUP_CLOSEST = messageKey('surface.font-picker.group-closest');
export const FONT_CLOSEST_CHOSEN = messageKey('surface.font-picker.closest-chosen');
export const FONT_STYLE_NEAREST = messageKey('surface.font-picker.style-nearest');
export const FONT_STYLE_REGULAR = messageKey('surface.font-picker.style-regular');
export const FONT_STYLE_BOLD = messageKey('surface.font-picker.style-bold');
export const FONT_STYLE_ITALIC = messageKey('surface.font-picker.style-italic');
export const FONT_STYLE_BOLD_ITALIC = messageKey('surface.font-picker.style-bold-italic');
export const FONT_GROUP_ALL = messageKey('surface.font-picker.group-all');
export const FONT_LIST_UNREAD = messageKey('surface.font-picker.unread');
export const FONT_LIST_EMPTY = messageKey('surface.font-picker.empty');
export const FONT_LIST_MORE = messageKey('surface.font-picker.more');
export const FONT_LIST_READING = messageKey('surface.font-picker.reading');
export const FONT_NONE_MATCH = messageKey('surface.font-picker.none-match');
// THE PROPERTIES PANEL WHILE WORDS ARE BEING EDITED (the owner's K11 and C1 to C5): the floating bar's controls, moved.
export const TEXT_PROPERTIES_LABEL = messageKey('surface.text-properties.label');
export const TEXT_PROPERTIES_HEADING = messageKey('surface.text-properties.heading');
export const TEXT_PROPERTIES_TEXT = messageKey('surface.text-properties.text');
export const TEXT_PROPERTIES_BOX = messageKey('surface.text-properties.box');
export const PAGE_IMAGE_ONLY = messageKey('surface.page.image-only');
/** What the page area says until its first page is drawn, in place of empty slots. */
export const PAGE_OPENING = messageKey('surface.page.opening');
/** A page drawn without a picture PDF.js could not decode (ADR-0296 Decision 4). */
export const PAGE_PICTURE_NOT_SHOWN = messageKey('surface.page.picture-not-shown');
/** A page, or part of it, whose draw failed (ADR-0296 Decision 4). */
export const PAGE_NOT_DRAWN = messageKey('surface.page.not-drawn');
export const FIND_REPLACE_WITH = messageKey('surface.find.replace-with');
export const FIND_REPLACE_ALL = messageKey('surface.find.replace-all');
export const FIND_REPLACED = messageKey('surface.find.replaced');
// WORDS TYPED ON THE PAGE (ADR-0154): each box's accessible name says what is being typed, and its refusal.
export const WRITE_TEXT_BOX_LABEL = messageKey('surface.write.text-box');
export const WRITE_TYPEWRITER_LABEL = messageKey('surface.write.typewriter');
export const WRITE_CALLOUT_LABEL = messageKey('surface.write.callout');
export const WRITE_NOTE_LABEL = messageKey('surface.write.note');
export const WRITE_TOO_LONG = messageKey('surface.write.too-long');
/** A comment emptied on its card: said there, and the words it had are kept (OOOOOOO-8, the owner's decision). */
export const WRITE_COMMENT_EMPTY = messageKey('surface.write.comment-empty');
export const WRITE_TOO_MANY_STYLES = messageKey('surface.write.too-many-styles');
export const FORMS_FLATTEN = messageKey('surface.forms.flatten');
export const FORMS_FLATTEN_CONFIRM = messageKey('surface.forms.flatten-confirm');
export const LINK_ON_PAGE_TO_PAGE = messageKey('surface.link-layer.to-page');
export const LINK_ON_PAGE_TO_ADDRESS = messageKey('surface.link-layer.to-address');
export const LINK_ON_PAGE_TO_PAGE_CTRL = messageKey('surface.link-layer.to-page-ctrl');
export const LINK_ON_PAGE_TO_ADDRESS_CTRL = messageKey('surface.link-layer.to-address-ctrl');
export const FOLLOW_LINK_TITLE = messageKey('dialog.follow-link.title');
export const FOLLOW_LINK_EXPLAINS = messageKey('dialog.follow-link.explains');
export const FOLLOW_LINK_OPEN = messageKey('dialog.follow-link.open');
export const FOLLOW_LINK_REFUSED = messageKey('dialog.follow-link.refused');
export const FOLLOW_LINK_REFUSED_NO_SCHEME = messageKey('dialog.follow-link.refused-no-scheme');
export const LINK_FOLLOW_STALE = messageKey('toast.link.stale');
export const LINK_FOLLOW_GONE = messageKey('toast.link.gone');
export const LINK_FOLLOW_TOO_LONG = messageKey('toast.link.too-long');
export const LINK_FOLLOW_NOT_OPENED = messageKey('toast.link.not-opened');
export const LINK_FOLLOW_UNAVAILABLE = messageKey('toast.link.unavailable');
export const LINK_ADDED = messageKey('toast.link.added');
export const LINK_PROPERTIES_HEADING = messageKey('surface.link-properties.heading');
export const LINK_PROPERTIES_GOES_TO = messageKey('surface.link-properties.goes-to');
export const LINK_PROPERTIES_TO_PAGE = messageKey('surface.link-properties.to-page');
export const LINK_PROPERTIES_TO_ADDRESS = messageKey('surface.link-properties.to-address');
export const LINK_PROPERTIES_APPLY = messageKey('surface.link-properties.apply');
export const LINK_PROPERTIES_FOLLOW = messageKey('surface.link-properties.follow');
export const LINK_PROPERTIES_NO_SUCH_PAGE = messageKey('surface.link-properties.no-such-page');
export const FORM_FIELD_FILL_IN = messageKey('surface.form-layer.fill-in');
export const FIELD_HIGHLIGHT_TITLE = messageKey('setting.viewing.highlight-fields.title');
export const FIELD_HIGHLIGHT_DESCRIPTION = messageKey('setting.viewing.highlight-fields.description');
export const FORM_FIELD_WANTS_NUMBER = messageKey('surface.form-layer.wants-number');
export const FORM_FIELD_WANTS_BETWEEN = messageKey('surface.form-layer.wants-between');
export const FORM_FIELD_WANTS_AT_LEAST = messageKey('surface.form-layer.wants-at-least');
export const FORM_FIELD_WANTS_AT_MOST = messageKey('surface.form-layer.wants-at-most');
export const FORM_FIELD_WANTS_PERCENT = messageKey('surface.form-layer.wants-percent');
export const FORM_FIELD_WANTS_DATE = messageKey('surface.form-layer.wants-date');
export const FORM_FIELD_WANTS_TIME = messageKey('surface.form-layer.wants-time');
export const FORM_FIELD_REQUIRED_EMPTY = messageKey('surface.form-layer.required-empty');
export const FORM_FIELD_REQUIRED_LEFT = messageKey('surface.form-layer.required-left');
export const FORM_BUTTON_NO_SCRIPTS = messageKey('surface.form-layer.button-no-scripts');
export const BUTTON_PRESS_UNREAD = messageKey('surface.form-layer.button-press-unread');
export const OPEN_BUTTON_FILE_TITLE = messageKey('dialog.open-button-file.title');
export const OPEN_BUTTON_FILE_EXPLAINS = messageKey('dialog.open-button-file.explains');
export const OPEN_BUTTON_FILE_OPEN = messageKey('dialog.open-button-file.open');
export const SUBMIT_FORM_TITLE = messageKey('dialog.submit-form.title');
export const SUBMIT_FORM_EXPLAINS_WEB = messageKey('dialog.submit-form.explains-web');
export const SUBMIT_FORM_EXPLAINS_MAIL = messageKey('dialog.submit-form.explains-mail');
export const SUBMIT_FORM_FIELDS_ALL = messageKey('dialog.submit-form.fields-all');
export const SUBMIT_FORM_FIELDS_SOME = messageKey('dialog.submit-form.fields-some');
export const SUBMIT_FORM_SEND = messageKey('dialog.submit-form.send');
export const SUBMIT_FORM_OPEN_MAIL = messageKey('dialog.submit-form.open-mail');
export const SUBMIT_FORMAT_FDF = messageKey('surface.submit-format.fdf');
export const SUBMIT_FORMAT_XFDF = messageKey('surface.submit-format.xfdf');
export const SUBMIT_FORMAT_HTML = messageKey('surface.submit-format.html');
export const SUBMIT_FORMAT_PDF = messageKey('surface.submit-format.pdf');
export const SUBMIT_FORM_SHARE = messageKey('dialog.submit-form.share');
export const SUBMIT_FORM_COPY = messageKey('dialog.submit-form.copy');
export const SUBMIT_FORM_ROUTES = messageKey('dialog.submit-form.routes');
export const BUTTON_SUBMIT_SHARED = messageKey('toast.button-submit.shared');
export const BUTTON_SUBMIT_SHARE_UNAVAILABLE = messageKey('toast.button-submit.share-unavailable');
export const BUTTON_SUBMIT_SHARE_FAILED = messageKey('toast.button-submit.share-failed');
export const SUBMIT_FORM_EXPLAINS_WEB_WHOLE = messageKey('dialog.submit-form.explains-web-whole');
export const SUBMIT_FORM_EXPLAINS_MAIL_WHOLE = messageKey('dialog.submit-form.explains-mail-whole');
export const BUTTON_SUBMIT_MAIL_WITHOUT_DOCUMENT = messageKey('toast.button-submit.mail-without-document');
export const BUTTON_SUBMIT_SENT = messageKey('toast.button-submit.sent');
export const BUTTON_SUBMIT_NOT_HTTPS = messageKey('toast.button-submit.not-https');
export const BUTTON_SUBMIT_CREDENTIALS = messageKey('toast.button-submit.credentials');
export const BUTTON_SUBMIT_BLOCKED = messageKey('toast.button-submit.blocked');
export const BUTTON_SUBMIT_UNRESOLVABLE = messageKey('toast.button-submit.unresolvable');
export const BUTTON_SUBMIT_UNREACHABLE = messageKey('toast.button-submit.unreachable');
export const BUTTON_SUBMIT_NOT_TAKEN = messageKey('toast.button-submit.not-taken');
export const BUTTON_SUBMIT_MAIL_OPENED = messageKey('toast.button-submit.mail-opened');
export const BUTTON_SUBMIT_MAIL_WITHOUT_DATA = messageKey('toast.button-submit.mail-without-data');
export const BUTTON_SUBMIT_NOT_OPENED = messageKey('toast.button-submit.not-opened');
export const BUTTON_SUBMIT_UNREPRESENTABLE = messageKey('toast.button-submit.unrepresentable');
export const BUTTON_SUBMIT_UNAVAILABLE = messageKey('toast.button-submit.unavailable');
export const FORM_FIELD_PRESS = messageKey('surface.form-layer.press');
/** A signature field on the page, pressed (the owner's F8): what it offers, and its name for a screen reader. */
export const FORM_FIELD_SIGN = messageKey('surface.form-layer.sign');
export const FORM_SIGN_OFFER = messageKey('surface.form-layer.sign-offer');
export const FORM_SIGN_MARK = messageKey('surface.form-layer.sign-mark');
export const FORM_SIGN_CERTIFICATE = messageKey('surface.form-layer.sign-certificate');
/** A date field's calendar on the page (the owner's F10). */
export const FORM_DATE_CALENDAR = messageKey('surface.form-layer.date-calendar');
export const FORM_DATE_OPEN = messageKey('surface.form-layer.date-open');
export const FORM_DATE_EARLIER = messageKey('surface.form-layer.date-earlier');
export const FORM_DATE_LATER = messageKey('surface.form-layer.date-later');
export const FORM_DATE_EARLIER_YEAR = messageKey('surface.form-layer.date-earlier-year');
export const FORM_DATE_LATER_YEAR = messageKey('surface.form-layer.date-later-year');
export const FORM_DATE_EARLIER_DECADE = messageKey('surface.form-layer.date-earlier-decade');
export const FORM_DATE_LATER_DECADE = messageKey('surface.form-layer.date-later-decade');
export const FORM_DATE_EARLIER_DECADES = messageKey('surface.form-layer.date-earlier-decades');
export const FORM_DATE_LATER_DECADES = messageKey('surface.form-layer.date-later-decades');
export const FORM_DATE_SHOW_MONTHS = messageKey('surface.form-layer.date-show-months');
export const FORM_DATE_SHOW_YEARS = messageKey('surface.form-layer.date-show-years');
export const FORM_DATE_SHOW_DECADES = messageKey('surface.form-layer.date-show-decades');
export const FORM_DATE_RANGE = messageKey('surface.form-layer.date-range');
export const FORM_DATE_TODAY = messageKey('surface.form-layer.date-today');
export const FLATTEN_FORM_TITLE = messageKey('dialog.flatten-form.title');
export const FLATTEN_FORM_EXPLAINS = messageKey('dialog.flatten-form.explains');
export const FLATTEN_FORM_APPLY = messageKey('dialog.flatten-form.apply');
export const FORM_FIELD_TEXT_TOOL_TITLE = messageKey('command.forms.field-text');
/** One sentence each, the Forms tools' tooltips (the owner, 2026-10-07). */
export const FORM_FIELD_TEXT_TIP = messageKey('command.forms.field-text.tip');
export const FORM_FIELD_CHECKBOX_TIP = messageKey('command.forms.field-checkbox.tip');
export const FORM_FIELD_RADIO_TIP = messageKey('command.forms.field-radio.tip');
export const FORM_FIELD_DROPDOWN_TIP = messageKey('command.forms.field-dropdown.tip');
export const FORM_FIELD_LISTBOX_TIP = messageKey('command.forms.field-listbox.tip');
export const FORM_FIELD_CHECKBOX_TOOL_TITLE = messageKey('command.forms.field-checkbox');
export const FORM_FIELD_RADIO_TOOL_TITLE = messageKey('command.forms.field-radio');
export const FORM_FIELD_DROPDOWN_TOOL_TITLE = messageKey('command.forms.field-dropdown');
export const FORM_FIELD_LISTBOX_TOOL_TITLE = messageKey('command.forms.field-listbox');
export const FORM_FIELD_BUTTON_TOOL_TITLE = messageKey('command.forms.field-button');
export const FORM_FIELD_SIGNATURE_TOOL_TITLE = messageKey('command.forms.field-signature');
export const FORM_FIELD_DATE_TOOL_TITLE = messageKey('command.forms.field-date');
export const FORM_FIELD_BUTTON_TIP = messageKey('command.forms.field-button.tip');
export const FORM_FIELD_SIGNATURE_TIP = messageKey('command.forms.field-signature.tip');
export const FORM_FIELD_DATE_TIP = messageKey('command.forms.field-date.tip');
/** Edit object's mode on the page (ADR-0264): the layer, each outline, and what a page with nothing to outline says. */
export const OBJECT_EDIT_LAYER_LABEL = messageKey('surface.object-edit.layer');
export const OBJECT_EDIT_OUTLINE = messageKey('surface.object-edit.outline');
export const OBJECT_EDIT_FINDING = messageKey('surface.object-edit.finding');
export const OBJECT_EDIT_NONE_ALL = messageKey('surface.object-edit.none-all');
export const OBJECT_EDIT_NONE_TEXT = messageKey('surface.object-edit.none-text');
export const OBJECT_EDIT_NONE_IMAGES = messageKey('surface.object-edit.none-images');
export const OBJECT_EDIT_NONE_SHAPES = messageKey('surface.object-edit.none-shapes');
export const OBJECT_EDIT_TRUNCATED = messageKey('surface.object-edit.truncated');
/** The ribbon menu's four filters (ADR-0264 Decision 8), by the titles the menu and the palette both draw. */
export const EDIT_OBJECTS_ALL_TITLE = messageKey('command.edit.objects-all');
export const EDIT_OBJECTS_TEXT_TITLE = messageKey('command.edit.objects-text');
export const EDIT_OBJECTS_IMAGES_TITLE = messageKey('command.edit.objects-images');
export const EDIT_OBJECTS_SHAPES_TITLE = messageKey('command.edit.objects-shapes');
export const RIBBON_EDIT_OBJECT = messageKey('ribbon.edit-object');
export const RIBBON_MENU_CHOICES = messageKey('surface.ribbon.menu-choices');
export const HINT_EDIT_OBJECTS = messageKey('tool.hint.edit-objects');
export const OBJECT_FORWARD_TITLE = messageKey('command.edit.object-forward.title');
export const OBJECT_BACKWARD_TITLE = messageKey('command.edit.object-backward.title');
/** The Properties tab while an object is selected (ADR-0264 Decision 8). */
export const PROPERTIES_OBJECT_HEADING = messageKey('surface.properties.object');
export const PROPERTIES_OBJECT_KIND = messageKey('surface.properties.object-kind');
export const PROPERTIES_OBJECT_COLOUR = messageKey('surface.properties.object-colour');
export const PROPERTIES_OBJECT_NO_COLOUR = messageKey('surface.properties.object-no-colour');
export const PROPERTIES_OBJECT_NONE_HINT = messageKey('surface.properties.object-none');
// UNDER THE MODE'S DOMAIN: the words a person sees for each kind of thing on a page, on its outline and in the
// Properties tab. A key's FIRST segment may not carry a hyphen (`KEY_SHAPE`), so not an `object-kind.` of their own.
export const OBJECT_KIND_TEXT = messageKey('surface.object-edit.kind-text');
export const OBJECT_KIND_PATH = messageKey('surface.object-edit.kind-path');
export const OBJECT_KIND_IMAGE = messageKey('surface.object-edit.kind-image');
export const OBJECT_KIND_SHADING = messageKey('surface.object-edit.kind-shading');
export const OBJECT_KIND_FORM = messageKey('surface.object-edit.kind-form');
export const OBJECT_KIND_PICTURE = messageKey('surface.object-edit.kind-picture');
/** *Edit fields* (ADR-0226 Decision 7): the mode, its page layer, and what it offers on a field. */
export const EDIT_FIELDS_TITLE = messageKey('command.forms.edit-fields');
export const EDIT_FIELDS_TIP = messageKey('command.forms.edit-fields.tip');
export const RIBBON_EDIT_FIELDS = messageKey('ribbon.edit-fields');
export const HINT_EDIT_FIELDS = messageKey('tool.hint.edit-fields');
export const FIELD_DESIGN_LAYER_LABEL = messageKey('surface.field-design.layer');
export const FIELD_DESIGN_BOX = messageKey('surface.field-design.box');
export const FIELD_DUPLICATE_TITLE = messageKey('command.forms.duplicate-field');
export const FIELD_PROPERTIES_TITLE = messageKey('command.forms.field-properties');
/** The field Properties panel's folding sections and the rows the owner's E1 added (ADR-0226). */
export const FIELD_PROPS_SECTION_GENERAL = messageKey('surface.field-properties.section.general');
export const FIELD_PROPS_SECTION_APPEARANCE = messageKey('surface.field-properties.section.appearance');
export const FIELD_PROPS_SECTION_OPTIONS = messageKey('surface.field-properties.section.options');
export const FIELD_PROPS_SECTION_FORMAT = messageKey('surface.field-properties.section.format');
export const FIELD_PROPS_SECTION_CALCULATE = messageKey('surface.field-properties.section.calculate');
export const FIELD_PROPS_VISIBILITY = messageKey('surface.field-properties.visibility');
export const FIELD_PROPS_VISIBILITY_VISIBLE = messageKey('surface.field-properties.visibility.visible');
export const FIELD_PROPS_VISIBILITY_HIDDEN = messageKey('surface.field-properties.visibility.hidden');
export const FIELD_PROPS_VISIBILITY_NO_PRINT = messageKey('surface.field-properties.visibility.no-print');
export const FIELD_PROPS_ALIGNMENT = messageKey('surface.field-properties.alignment');
export const FIELD_PROPS_BORDER_STYLE = messageKey('surface.field-properties.border-style');
export const FIELD_PROPS_BORDER_SOLID = messageKey('surface.field-properties.border-solid');
export const FIELD_PROPS_BORDER_DASHED = messageKey('surface.field-properties.border-dashed');
export const FIELD_PROPS_BORDER_BEVELED = messageKey('surface.field-properties.border-beveled');
export const FIELD_PROPS_BORDER_INSET = messageKey('surface.field-properties.border-inset');
export const FIELD_PROPS_BORDER_UNDERLINE = messageKey('surface.field-properties.border-underline');
export const FIELD_PROPS_CHECK_STYLE = messageKey('surface.field-properties.check-style');
export const FIELD_PROPS_CHECK_CHECK = messageKey('surface.field-properties.check-check');
export const FIELD_PROPS_CHECK_CIRCLE = messageKey('surface.field-properties.check-circle');
export const FIELD_PROPS_CHECK_CROSS = messageKey('surface.field-properties.check-cross');
export const FIELD_PROPS_CHECK_DIAMOND = messageKey('surface.field-properties.check-diamond');
export const FIELD_PROPS_CHECK_SQUARE = messageKey('surface.field-properties.check-square');
export const FIELD_PROPS_CHECK_STAR = messageKey('surface.field-properties.check-star');
export const FIELD_PROPS_VALIDATION = messageKey('surface.field-properties.validation');
export const FIELD_PROPS_VALIDATION_LEAST = messageKey('surface.field-properties.validation-least');
export const FIELD_PROPS_VALIDATION_MOST = messageKey('surface.field-properties.validation-most');
export const FIELD_PROPS_VALIDATION_SCRIPT = messageKey('surface.field-properties.validation-script');
export const FIELD_PROPS_ALIGNMENT_LEFT = messageKey('surface.field-properties.alignment.left');
export const FIELD_PROPS_ALIGNMENT_CENTRE = messageKey('surface.field-properties.alignment.centre');
export const FIELD_PROPS_ALIGNMENT_RIGHT = messageKey('surface.field-properties.alignment.right');
export const FIELD_PROPS_MAX_LENGTH = messageKey('surface.field-properties.max-length');
export const FIELD_PROPS_COMB = messageKey('surface.field-properties.comb');
export const FIELD_PROPS_MASKED = messageKey('surface.field-properties.masked');
export const FIELD_PROPS_EDITABLE = messageKey('surface.field-properties.editable');
export const FIELD_PROPS_MULTI_SELECT = messageKey('surface.field-properties.multi-select');
export const FIELD_PROPS_SPELL_CHECK = messageKey('surface.field-properties.spell-check');
export const FIELD_PROPS_TEXT_COLOUR = messageKey('surface.field-properties.text-colour');
export const FIELD_PROPS_TEXT_COLOUR_BLACK = messageKey('surface.field-properties.text-colour.black');
export const FIELD_PROPS_BUTTON_LABEL = messageKey('surface.field-properties.button-label');
export const FIELD_PROPS_ACTION_OTHER = messageKey('surface.field-properties.action-other');
// A PUSH BUTTON'S ACTIONS (ADR-0259): the list in Properties, and the editor that adds one or changes one.
export const BUTTON_ACTIONS_LABEL = messageKey('surface.field-properties.button-actions');
export const BUTTON_ACTIONS_NONE = messageKey('surface.field-properties.button-actions-none');
export const BUTTON_ACTIONS_READING = messageKey('surface.field-properties.button-actions-reading');
export const BUTTON_ACTION_ROW = messageKey('surface.field-properties.button-action-row');
export const BUTTON_ACTION_KEPT_ROW = messageKey('surface.field-properties.button-action-kept-row');
export const BUTTON_ACTION_ADD = messageKey('surface.field-properties.button-action-add');
export const BUTTON_ACTION_EDIT = messageKey('surface.field-properties.button-action-edit');
export const BUTTON_ACTION_UP = messageKey('surface.field-properties.button-action-up');
export const BUTTON_ACTION_DOWN = messageKey('surface.field-properties.button-action-down');
export const BUTTON_ACTION_REMOVE = messageKey('surface.field-properties.button-action-remove');
export const BUTTON_ACTION_WHEN = messageKey('surface.field-properties.button-action-when');
export const BUTTON_ACTION_DO = messageKey('surface.field-properties.button-action-do');
export const BUTTON_ACTION_SAVE = messageKey('surface.field-properties.button-action-save');
export const BUTTON_ACTION_CANCEL = messageKey('surface.field-properties.button-action-cancel');
export const BUTTON_ACTION_FULL = messageKey('surface.field-properties.button-action-full');
export const BUTTON_TRIGGER_UP = messageKey('surface.field-properties.button-trigger-up');
export const BUTTON_TRIGGER_DOWN = messageKey('surface.field-properties.button-trigger-down');
export const BUTTON_TRIGGER_ENTER = messageKey('surface.field-properties.button-trigger-enter');
export const BUTTON_TRIGGER_EXIT = messageKey('surface.field-properties.button-trigger-exit');
export const BUTTON_ACTION_KIND_RESET = messageKey('surface.field-properties.button-action-kind-reset');
export const BUTTON_ACTION_KIND_GO_TO = messageKey('surface.field-properties.button-action-kind-go-to');
export const BUTTON_ACTION_PAGE = messageKey('surface.field-properties.button-action-page');
export const BUTTON_ACTION_PAGE_RANGE = messageKey('surface.field-properties.button-action-page-range');
export const BUTTON_ACTION_VIEW = messageKey('surface.field-properties.button-action-view');
export const BUTTON_VIEW_KEEP = messageKey('surface.field-properties.button-view-keep');
export const BUTTON_VIEW_FIT = messageKey('surface.field-properties.button-view-fit');
export const BUTTON_VIEW_FIT_WIDTH = messageKey('surface.field-properties.button-view-fit-width');
export const BUTTON_SUMMARY_GO_TO = messageKey('surface.field-properties.button-summary-go-to');
export const BUTTON_ACTION_KIND_LINK = messageKey('surface.field-properties.button-action-kind-link');
export const BUTTON_ACTION_ADDRESS = messageKey('surface.field-properties.button-action-address');
export const BUTTON_ACTION_ADDRESS_HTTPS = messageKey('surface.field-properties.button-action-address-https');
export const BUTTON_SUMMARY_LINK = messageKey('surface.field-properties.button-summary-link');
export const BUTTON_ACTION_KIND_PRINT = messageKey('surface.field-properties.button-action-kind-print');
export const BUTTON_ACTION_PRINT_NOTE = messageKey('surface.field-properties.button-action-print-note');
export const BUTTON_ACTION_KIND_IMPORT = messageKey('surface.field-properties.button-action-kind-import');
export const BUTTON_ACTION_KIND_SHOW_HIDE = messageKey('surface.field-properties.button-action-kind-show-hide');
export const BUTTON_ACTION_KIND_SUBMIT = messageKey('surface.field-properties.button-action-kind-submit');
export const BUTTON_ACTION_KIND_OPEN_FILE = messageKey('surface.field-properties.button-action-kind-open-file');
export const BUTTON_ACTION_OPEN_FILE = messageKey('surface.field-properties.button-action-open-file');
export const BUTTON_ACTION_OPEN_FILE_RULE = messageKey('surface.field-properties.button-action-open-file-rule');
export const BUTTON_ACTION_OPEN_FILE_NOTE = messageKey('surface.field-properties.button-action-open-file-note');
export const BUTTON_SUMMARY_OPEN_FILE = messageKey('surface.field-properties.button-summary-open-file');
export const BUTTON_ACTION_SUBMIT_TO = messageKey('surface.field-properties.button-action-submit-to');
export const BUTTON_ACTION_SUBMIT_TO_RULE = messageKey('surface.field-properties.button-action-submit-to-rule');
export const BUTTON_ACTION_SUBMIT_AS = messageKey('surface.field-properties.button-action-submit-as');
export const BUTTON_ACTION_SUBMIT_NOTE = messageKey('surface.field-properties.button-action-submit-note');
export const BUTTON_ACTION_SUBMIT_WHOLE_NOTE = messageKey('surface.field-properties.button-action-submit-whole-note');
export const BUTTON_SUMMARY_SUBMIT = messageKey('surface.field-properties.button-summary-submit');
export const BUTTON_ACTION_HIDE = messageKey('surface.field-properties.button-action-hide');
export const BUTTON_ACTION_SHOW = messageKey('surface.field-properties.button-action-show');
export const BUTTON_ACTION_FIELDS_NONE = messageKey('surface.field-properties.button-action-fields-none');
export const BUTTON_ACTION_FIELDS_LIMIT_SOME = messageKey('surface.field-properties.button-action-fields-limit-some');
export const BUTTON_SUMMARY_HIDE = messageKey('surface.field-properties.button-summary-hide');
export const BUTTON_SUMMARY_SHOW = messageKey('surface.field-properties.button-summary-show');
export const BUTTON_ACTION_FILE = messageKey('surface.field-properties.button-action-file');
export const BUTTON_ACTION_FILE_NOTE = messageKey('surface.field-properties.button-action-file-note');
export const BUTTON_ACTION_FILE_NAME = messageKey('surface.field-properties.button-action-file-name');
export const BUTTON_ACTION_FIELDS_ALL = messageKey('surface.field-properties.button-action-fields-all');
export const BUTTON_ACTION_FIELDS_CHOSEN = messageKey('surface.field-properties.button-action-fields-chosen');
export const BUTTON_ACTION_FIELDS = messageKey('surface.field-properties.button-action-fields');
export const BUTTON_ACTION_FIELDS_LIMIT = messageKey('surface.field-properties.button-action-fields-limit');
export const BUTTON_SUMMARY_RESET_ALL = messageKey('surface.field-properties.button-summary-reset-all');
export const BUTTON_SUMMARY_RESET_SOME = messageKey('surface.field-properties.button-summary-reset-some');
export const FIELD_PROPS_GROUP_NAME = messageKey('surface.field-properties.group-name');
export const FIELD_PROPS_RADIO_VALUES = messageKey('surface.field-properties.radio-values');
export const FORM_SETTINGS_TITLE = messageKey('surface.form-settings.title');
export const FORM_SETTINGS_HINT = messageKey('surface.form-settings.hint');
export const DELETE_FIELDS_TITLE = messageKey('dialog.delete-fields.title');
export const DELETE_FIELDS_EXPLAINS = messageKey('dialog.delete-fields.explains');
export const DELETE_FIELDS_APPLY = messageKey('dialog.delete-fields.apply');
export const RESET_FORM_TITLE = messageKey('command.forms.reset.title');
export const RESET_FORM_TIP = messageKey('command.forms.reset.tip');
export const RESET_FORM_DIALOG_TITLE = messageKey('dialog.reset-form.title');
export const RESET_FORM_EXPLAINS = messageKey('dialog.reset-form.explains');
export const RESET_FORM_APPLY = messageKey('dialog.reset-form.apply');
export const TOAST_FORM_RESET = messageKey('toast.form-reset');
export const FORM_FIELD_NAME_EMPTY = messageKey('dialog.form-field.name-empty');
export const FORM_FIELD_NAME_TOO_LONG = messageKey('dialog.form-field.name-too-long');
export const FORM_FIELD_NAME_SEGMENT = messageKey('dialog.form-field.name-segment');
export const FORM_FIELD_NAME_TAKEN = messageKey('dialog.form-field.name-taken');
export const FORM_FIELD_NAME_PARENT = messageKey('dialog.form-field.name-parent');
export const FORMS_KIND_TEXT = messageKey('surface.forms.kind.text');
export const FORMS_KIND_CHECKBOX = messageKey('surface.forms.kind.checkbox');
export const FORMS_KIND_RADIO = messageKey('surface.forms.kind.radio');
export const FORMS_KIND_DROPDOWN = messageKey('surface.forms.kind.dropdown');
export const FORMS_KIND_LISTBOX = messageKey('surface.forms.kind.listbox');
export const FORMS_KIND_SIGNATURE = messageKey('surface.forms.kind.signature');
export const FORMS_KIND_BUTTON = messageKey('surface.forms.kind.button');
export const FORMS_KIND_OTHER = messageKey('surface.forms.kind.other');
export const ANNOTATIONS_KIND_SQUARE = messageKey('surface.annotations.kind.square');
export const ANNOTATIONS_KIND_CIRCLE = messageKey('surface.annotations.kind.circle');
export const ANNOTATIONS_KIND_LINE = messageKey('surface.annotations.kind.line');
export const ANNOTATIONS_KIND_INK = messageKey('surface.annotations.kind.ink');
export const ANNOTATIONS_KIND_REDACT = messageKey('surface.annotations.kind.redact');
export const ANNOTATIONS_KIND_TEXT_BOX = messageKey('surface.annotations.kind.text-box');
export const ANNOTATIONS_KIND_STICKY_NOTE = messageKey('surface.annotations.kind.sticky-note');
export const ANNOTATIONS_KIND_CARET = messageKey('surface.annotations.kind.caret');
export const ANNOTATIONS_KIND_POLYGON = messageKey('surface.annotations.kind.polygon');
export const ANNOTATIONS_KIND_POLYLINE = messageKey('surface.annotations.kind.polyline');
export const POLYGON_TOOL_TITLE = messageKey('command.annotate.polygon');
export const POLYLINE_TOOL_TITLE = messageKey('command.annotate.polyline');
export const CLOUD_TOOL_TITLE = messageKey('command.annotate.cloud');
export const ERASER_TOOL_TITLE = messageKey('command.annotate.eraser');
export const SELECT_TOOL_TITLE = messageKey('command.annotate.select');
// WHAT EACH TOOL WAITS FOR (ADR-0154 Decision 4), said in the status bar's tool line, one per gesture.
export const HINT_DRAG_SHAPE = messageKey('tool.hint.drag-shape');
export const HINT_DRAG_REDACT = messageKey('tool.hint.drag-redact');
export const HINT_DRAG_LINE = messageKey('tool.hint.drag-line');
export const HINT_INK = messageKey('tool.hint.ink');
export const HINT_MEASURE_DISTANCE = messageKey('tool.hint.measure-distance');
export const HINT_CLOSED_CORNERS = messageKey('tool.hint.closed-corners');
export const HINT_OPEN_CORNERS = messageKey('tool.hint.open-corners');
export const HINT_TEXT_BOX = messageKey('tool.hint.text-box');
export const HINT_TYPEWRITER = messageKey('tool.hint.typewriter');
export const HINT_NOTE = messageKey('tool.hint.note');
export const HINT_CARET = messageKey('tool.hint.caret');
export const HINT_HIGHLIGHT = messageKey('tool.hint.highlight');
export const HINT_HIGHLIGHT_AREA = messageKey('tool.hint.highlight-area');
export const PAGE_PLACEMENT_WHERE = messageKey('dialog.page-placement.where');
export const PAGE_PLACEMENT_SIDE = messageKey('dialog.page-placement.side');
export const PAGE_PLACEMENT_WHICH = messageKey('dialog.page-placement.which');
export const PAGE_PLACEMENT_BEFORE = messageKey('dialog.page-placement.before');
export const PAGE_PLACEMENT_AFTER = messageKey('dialog.page-placement.after');
export const PAGE_PLACEMENT_FIRST = messageKey('dialog.page-placement.first');
export const PAGE_PLACEMENT_LAST = messageKey('dialog.page-placement.last');
export const PAGE_PLACEMENT_PAGE = messageKey('dialog.page-placement.page');
export const PAGE_PLACEMENT_NUMBER = messageKey('dialog.page-placement.number');
export const PAGE_PLACEMENT_RANGE = messageKey('dialog.page-placement.range');
export const INSERT_BLANK_PAGE_DIALOG_TITLE = messageKey('dialog.insert-blank-page.title');
export const INSERT_BLANK_PAGE_COUNT = messageKey('dialog.insert-blank-page.count');
export const INSERT_BLANK_PAGE_COUNT_RANGE = messageKey('dialog.insert-blank-page.count-range');
export const INSERT_BLANK_PAGE_APPLY = messageKey('dialog.insert-blank-page.apply');
export const INSERT_IMAGES_DIALOG_TITLE = messageKey('dialog.insert-images.title');
export const INSERT_IMAGES_NOTE = messageKey('dialog.insert-images.note');
export const INSERT_IMAGES_APPLY = messageKey('dialog.insert-images.apply');
export const HINT_UNDERLINE = messageKey('tool.hint.underline');
export const HINT_STRIKEOUT = messageKey('tool.hint.strikeout');
export const HINT_REDACT_TEXT = messageKey('tool.hint.redact-text');
export const HINT_CALLOUT = messageKey('tool.hint.callout');
export const HINT_LINK = messageKey('tool.hint.link');
export const HINT_STAMP = messageKey('tool.hint.stamp');
export const HINT_ERASER = messageKey('tool.hint.eraser');
export const HINT_SELECT = messageKey('tool.hint.select');
export const HINT_SNAPSHOT = messageKey('tool.hint.snapshot');
export const HINT_READ_REGION = messageKey('tool.hint.read-region');
export const HINT_IMAGE = messageKey('tool.hint.image');
export const HINT_SIGNATURE_FIELD = messageKey('tool.hint.signature-field');
export const HINT_BARCODE = messageKey('tool.hint.barcode');
export const HINT_SIGNATURE = messageKey('tool.hint.signature');
export const HINT_FORM_FIELD = messageKey('tool.hint.form-field');
export const HINT_HAND = messageKey('tool.hint.hand');
export const HINT_EDIT_TEXT = messageKey('tool.hint.edit-text');
export const SNAPSHOT_TOOL_TITLE = messageKey('command.view.snapshot');
export const PLACE_IMAGE_TOOL_TITLE = messageKey('command.annotate.image');
export const OCR_REGION_TOOL_TITLE = messageKey('command.tools.ocr-region');
export const CLOUD_REGION_TOOL_TITLE = messageKey('command.tools.cloud-region');
export const LINK_ADDRESS_TOOL_TITLE = messageKey('command.annotate.link-address');
export const LINK_PAGE_TOOL_TITLE = messageKey('command.annotate.link-page');
export const DOCUMENT_PASSWORD_TITLE = messageKey('dialog.document-password.title');
export const DOCUMENT_PASSWORD_ASKS = messageKey('dialog.document-password.asks');
export const DOCUMENT_PASSWORD_LABEL = messageKey('dialog.document-password.label');
export const DOCUMENT_PASSWORD_APPLY = messageKey('dialog.document-password.apply');
export const DOCUMENT_PASSWORD_EMPTY = messageKey('dialog.document-password.empty');
export const DOCUMENT_PASSWORD_WRONG = messageKey('dialog.document-password.wrong');
export const DOCUMENT_PASSWORD_TOO_LONG = messageKey('dialog.document-password.too-long');

export const LINK_ADDRESS_LABEL = messageKey('surface.write.link-address.label');
export const LINK_ADDRESS_EMPTY = messageKey('surface.write.link-address.empty');
export const LINK_ADDRESS_TOO_LONG = messageKey('surface.write.link-address.too-long');
export const LINK_ADDRESS_SCHEME = messageKey('surface.write.link-address.scheme');
export const LINK_PAGE_LABEL = messageKey('surface.write.link-page.label');
export const LINK_PAGE_EMPTY = messageKey('surface.write.link-page.empty');
export const LINK_PAGE_TOO_LONG = messageKey('surface.write.link-page.too-long');
export const LINK_PAGE_NOT_A_NUMBER = messageKey('surface.write.link-page.not-a-number');
export const DELETE_SELECTION_TITLE = messageKey('command.annotate.delete-selection');
export const SELECTION_PROPERTIES_TITLE = messageKey('command.annotate.properties');
export const NUDGE_LEFT_TITLE = messageKey('command.annotate.nudge-left');
export const NUDGE_RIGHT_TITLE = messageKey('command.annotate.nudge-right');
export const NUDGE_UP_TITLE = messageKey('command.annotate.nudge-up');
export const NUDGE_DOWN_TITLE = messageKey('command.annotate.nudge-down');
export const WRITE_EDIT_COMMENT_LABEL = messageKey('surface.write.edit-comment');
export const EDIT_SELECTION_TITLE = messageKey('command.annotate.edit-selection');
export const WRITE_REPLY_LABEL = messageKey('surface.write.reply');
export const REPLY_SELECTION_TITLE = messageKey('command.annotate.reply-selection');
export const ANNOTATIONS_REPLY_ROW = messageKey('panel.annotations.reply-row');
export const TOOL_TEXT_BOX_TITLE = messageKey('command.annotate.text-box');
export const TOOL_STICKY_NOTE_TITLE = messageKey('command.annotate.sticky-note');
export const TOOL_CARET_TITLE = messageKey('command.annotate.caret');
export const EDITING_COLOUR_TITLE = messageKey('setting.editing.annotation-colour');
export const EDITING_AUTHOR_NAME_TITLE = messageKey('setting.editing.author-name');
export const EDITING_AUTHOR_NAME_DESCRIPTION = messageKey('setting.editing.author-name.description');
export const EDITING_OPACITY_TITLE = messageKey('setting.editing.annotation-opacity');
export const EDITING_LINE_WIDTH_TITLE = messageKey('setting.editing.annotation-line-width');
export const EDITING_FONT_SIZE_TITLE = messageKey('setting.editing.annotation-font-size');
export const EDITING_TEXT_BOX_LOOK_TITLE = messageKey('setting.editing.text-box-look');
export const EDITING_CARET_SIZE_TITLE = messageKey('setting.editing.caret-size');
export const PROPERTIES_CARET_SIZE = messageKey('surface.properties.caret-size');
export const EDITING_FONT_TITLE = messageKey('setting.editing.annotation-font.title');
export const EDITING_FONT_DESCRIPTION = messageKey('setting.editing.annotation-font.description');
export const EDITING_DIRECTION_TITLE = messageKey('setting.editing.text-direction.title');
export const EDITING_DIRECTION_DESCRIPTION = messageKey('setting.editing.text-direction.description');
/** `editing.text-direction`'s members, each its own exported key as the other option sets are. */
export const EDITING_DIRECTION_LTR = messageKey('setting.editing.text-direction.left-to-right');
export const EDITING_DIRECTION_RTL = messageKey('setting.editing.text-direction.right-to-left');
export const EDITING_DIRECTION_OPTION_TITLES = {
  'left-to-right': EDITING_DIRECTION_LTR,
  'right-to-left': EDITING_DIRECTION_RTL,
} as const;
export const EDITING_IMAGE_PAGES_TITLE = messageKey('setting.editing.image-pages');
export const EDITING_FALLBACK_FACE_TITLE = messageKey('setting.editing.fallback-face');
export const EDITING_FALLBACK_FACE_DESCRIPTION = messageKey('setting.editing.fallback-face.description');
export const STYLE_PANEL_LABEL = messageKey('surface.style.label');
export const COMMENT_STYLES_NO_WIDTH = messageKey('surface.comment-styles.no-width');
export const STYLE_COLOUR_AUTO = messageKey('surface.style.colour-auto');
export const PROPERTIES_AS_DEFAULT = messageKey('surface.properties.as-default');
export const PROPERTIES_AUTHOR = messageKey('surface.properties.author');
export const PROPERTIES_BLEND = messageKey('surface.properties.blend');
export const PROPERTIES_BLEND_MULTIPLY = messageKey('surface.properties.blend.multiply');
export const PROPERTIES_BLEND_NORMAL = messageKey('surface.properties.blend.normal');
export const PROPERTIES_CREATED = messageKey('surface.properties.created');
export const PROPERTIES_COLOUR = messageKey('surface.properties.colour');
export const PROPERTIES_OPACITY = messageKey('surface.properties.opacity');
export const PROPERTIES_OPACITY_VALUE = messageKey('surface.properties.opacity-value');
export const PROPERTIES_LINE_WIDTH = messageKey('surface.properties.line-width');
export const PROPERTIES_WIDTH_VALUE = messageKey('surface.properties.width-value');
export const PROPERTIES_FONT_SIZE = messageKey('surface.properties.font-size');
// A TEXT BOX'S PROPERTIES (the owner's text E4): the comment's details folded at the foot.
export const PROPERTIES_COMMENT_DETAILS = messageKey('surface.properties.comment-details');
export const PROPERTIES_TEXT_COLOUR = messageKey('surface.properties.text.colour');
export const PROPERTIES_FONT = messageKey('surface.properties.text.font');
export const PROPERTIES_BOX_FILL = messageKey('surface.properties.text.box-fill');
export const PROPERTIES_BOX_FILL_COLOUR = messageKey('surface.properties.text.box-fill-colour');
export const PROPERTIES_BOX_PADDING = messageKey('surface.properties.text.box-padding');
export const PROPERTIES_BOX_BORDER_STYLE = messageKey('surface.properties.text.box-border-style');
export const PROPERTIES_BOX_BORDER_SOLID = messageKey('surface.properties.text.box-border-solid');
export const PROPERTIES_BOX_BORDER_DASHED = messageKey('surface.properties.text.box-border-dashed');
export const PROPERTIES_COMMENT = messageKey('surface.properties.comment');
export const PROPERTIES_NEW_HEADING = messageKey('surface.properties.new-heading');
export const PROPERTIES_NEW_HINT = messageKey('surface.properties.new-hint');
export const PROPERTIES_WHERE = messageKey('surface.properties.where');
export const PROPERTIES_ACTIONS = messageKey('surface.properties.actions');
export const PROPERTIES_CUSTOM_COLOUR = messageKey('surface.properties.custom-colour');
export const PROPERTIES_COLOUR_YELLOW = messageKey('surface.properties.colour.yellow');
export const PROPERTIES_COLOUR_GREEN = messageKey('surface.properties.colour.green');
export const PROPERTIES_COLOUR_BLUE = messageKey('surface.properties.colour.blue');
export const PROPERTIES_COLOUR_PINK = messageKey('surface.properties.colour.pink');
export const PROPERTIES_COLOUR_ORANGE = messageKey('surface.properties.colour.orange');
export const PROPERTIES_COLOUR_PURPLE = messageKey('surface.properties.colour.purple');
export const PROPERTIES_COLOUR_RED = messageKey('surface.properties.colour.red');
export const PROPERTIES_COLOUR_GREY = messageKey('surface.properties.colour.grey');
export const ANNOTATIONS_KIND_CALLOUT = messageKey('surface.annotations.kind.callout');
export const ANNOTATIONS_KIND_TYPEWRITER = messageKey('surface.annotations.kind.typewriter');
export const ANNOTATIONS_KIND_MEASURE_DISTANCE = messageKey('surface.annotations.kind.measure-distance');
export const ANNOTATIONS_KIND_MEASURE_AREA = messageKey('surface.annotations.kind.measure-area');
export const ANNOTATIONS_KIND_MEASURE_PERIMETER = messageKey('surface.annotations.kind.measure-perimeter');
export const ANNOTATIONS_KIND_STAMP = messageKey('surface.annotations.kind.stamp');
export const STAMP_TOOL_TITLE = messageKey('tool.annotate.stamp');
export const STAMP_DIALOG_TITLE = messageKey('dialog.stamp.title');
export const STAMP_DIALOG_CHOICES = messageKey('dialog.stamp.choices');
export const STAMP_DIALOG_APPLY = messageKey('dialog.stamp.apply');
export const STAMP_DIALOG_MINE = messageKey('dialog.stamp.mine');
export const STAMP_DIALOG_MINE_EMPTY = messageKey('dialog.stamp.mine-empty');
export const STAMP_DIALOG_ADD_PICTURE = messageKey('dialog.stamp.add-picture');
export const STAMP_DIALOG_REMOVE = messageKey('dialog.stamp.remove');
export const LIBRARY_FULL = messageKey('dialog.insert-image-problem.library-full');
export const STAMP_APPROVED = messageKey('dialog.stamp.approved');
export const STAMP_NOT_APPROVED = messageKey('dialog.stamp.not-approved');
export const STAMP_DRAFT = messageKey('dialog.stamp.draft');
export const STAMP_FINAL = messageKey('dialog.stamp.final');
export const STAMP_CONFIDENTIAL = messageKey('dialog.stamp.confidential');
export const STAMP_FOR_REVIEW = messageKey('dialog.stamp.for-review');
export const STAMP_VOID = messageKey('dialog.stamp.void');
export const STAMP_COPY = messageKey('dialog.stamp.copy');
/** Each built-in stamp's name in the chooser — the word it puts on the page, as a person reads it. */
export const STAMP_TITLES = {
  approved: STAMP_APPROVED,
  'not-approved': STAMP_NOT_APPROVED,
  draft: STAMP_DRAFT,
  final: STAMP_FINAL,
  confidential: STAMP_CONFIDENTIAL,
  'for-review': STAMP_FOR_REVIEW,
  void: STAMP_VOID,
  copy: STAMP_COPY,
} as const;
export const MEASURE_DISTANCE_TOOL_TITLE = messageKey('command.annotate.measure-distance');
export const MEASURE_AREA_TOOL_TITLE = messageKey('command.annotate.measure-area');
export const MEASURE_PERIMETER_TOOL_TITLE = messageKey('command.annotate.measure-perimeter');
export const MEASURE_RATIO_TITLE = messageKey('setting.editing.measure-ratio');
export const MEASURE_RATIO_DESCRIPTION = messageKey('setting.editing.measure-ratio.description');
export const MEASURE_UNIT_TITLE = messageKey('setting.editing.measure-unit');
export const TYPEWRITER_TOOL_TITLE = messageKey('command.annotate.typewriter');
export const CALLOUT_TOOL_TITLE = messageKey('command.annotate.callout');
export const ANNOTATIONS_KIND_HIGHLIGHT = messageKey('surface.annotations.kind.highlight');
export const ANNOTATIONS_KIND_UNDERLINE = messageKey('surface.annotations.kind.underline');
export const ANNOTATIONS_KIND_STRIKEOUT = messageKey('surface.annotations.kind.strikeout');
export const HIGHLIGHT_TOOL_TITLE = messageKey('command.annotate.highlight');
export const HIGHLIGHT_AREA_TOOL_TITLE = messageKey('command.annotate.highlight-area');
export const UNDERLINE_TOOL_TITLE = messageKey('command.annotate.underline');
export const STRIKEOUT_TOOL_TITLE = messageKey('command.annotate.strikeout');
export const ANNOTATIONS_KIND_OTHER = messageKey('surface.annotations.kind.other');
export const ANNOTATIONS_FOREIGN = messageKey('surface.annotations.foreign');
export const STATUS_GO_TO = messageKey('surface.status.go-to');
export const STATUS_GO_TO_OUTSIDE = messageKey('surface.status.go-to-outside');
export const GO_TO_TITLE = messageKey('command.go-to.title');
export const STATUS_LABEL = messageKey('surface.status.label');
export const STATUS_PAGE_OF = messageKey('surface.status.page-of');
export const STATUS_ZOOM = messageKey('surface.status.zoom');
export const STATUS_PAGE_TOTAL = messageKey('surface.status.page-total');
export const STATUS_NAVIGATION = messageKey('surface.status.navigation');
export const STATUS_ZOOM_GROUP = messageKey('surface.status.zoom-group');
export const STATUS_ZOOM_SLIDER = messageKey('surface.status.zoom-slider');
export const STATUS_TOOL_LINE = messageKey('surface.status.tool-line');
export const STATUS_CHROME_GROUP = messageKey('surface.status.chrome-group');
/** v5-02's *"24 pages · 2.4 MB"* in the status bar's document line. */
export const STATUS_PAGES = messageKey('surface.status.pages');
export const STATUS_SIZE_KB = messageKey('surface.status.size-kb');
export const STATUS_SIZE_MB = messageKey('surface.status.size-mb');
/**
 * Where this document stands against its file — the owner's document export draws
 * *"Saved 2 min ago"* in the status bar, and this is the set that sentence needs.
 *
 * **Every one of them is about THIS WINDOW watching a save**, never about the file's own age,
 * which a renderer holding no path could not read (invariant 2).
 */
export const STATUS_UNSAVED = messageKey('surface.status.unsaved');
export const STATUS_SAVED = messageKey('surface.status.saved');
export const STATUS_SAVED_JUST_NOW = messageKey('surface.status.saved-just-now');
export const STATUS_SAVED_MINUTES = messageKey('surface.status.saved-minutes');
export const STATUS_SAVED_HOURS = messageKey('surface.status.saved-hours');
export const STATUS_SAVED_DAYS = messageKey('surface.status.saved-days');
/** The tab's dot: what a screen reader hears where a sighted reader sees it. */
export const TAB_UNSAVED = messageKey('surface.tabs.unsaved');
/**
 * The WINDOW's title — the taskbar's, Alt+Tab's and a screen reader's name for the window. The
 * product is "Monstera PDF Editor", never "Monstera" alone.
 */
export const WINDOW_TITLE = messageKey('surface.window.title');
export const WINDOW_TITLE_DOCUMENT = messageKey('surface.window.title-document');
export const WINDOW_TITLE_UNSAVED = messageKey('surface.window.title-unsaved');
/** The toast strip's × and the confirmations the save commands raise. */
export const TOAST_DISMISS = messageKey('action.toast-dismiss.label');
export const TOAST_SAVED = messageKey('toast.saved');
export const TOAST_COPY_SAVED = messageKey('toast.copy-saved');
export const TOAST_SMALLER_COPY_SAVED = messageKey('toast.smaller-copy-saved');
export const TOAST_PAGES_SAVED = messageKey('toast.pages-saved');
export const TOAST_SHOW_IN_FOLDER = messageKey('toast.show-in-folder');
export const TOAST_COPIED = messageKey('toast.copied');
export const TOAST_UNFINISHED = messageKey('toast.unfinished');
export const TOAST_FILES_SAVED = messageKey('toast.files-saved');
export const TOAST_IMAGES_SAVED = messageKey('toast.images-saved');
export const TOAST_TEXT_SAVED = messageKey('toast.text-saved');
export const TOAST_WORD_SAVED = messageKey('toast.word-saved');
export const TOAST_POWERPOINT_SAVED = messageKey('toast.powerpoint-saved');
export const TOAST_EXCEL_SAVED = messageKey('toast.excel-saved');
export const TOAST_EXCEL_SAVED_TABLES_LEFT_OUT = messageKey('toast.excel-saved-tables-left-out');
export const TOAST_PDFA_SAVED = messageKey('toast.pdfa-saved');
export const TOAST_PDFA_1B_SAVED = messageKey('toast.pdfa-1b-saved');
export const TOAST_PDFA_3B_SAVED = messageKey('toast.pdfa-3b-saved');
export const TOAST_CURVES_SAVED = messageKey('toast.curves-saved');
export const TOAST_FORM_DATA_SAVED = messageKey('toast.form-data-saved');
export const TOAST_COMMENTS_SAVED = messageKey('toast.comments-saved');
export const TOAST_SIGNED_COPY_SAVED = messageKey('toast.signed-copy-saved');
export const TOAST_SETTINGS_SAVED = messageKey('toast.settings-saved');
export const TOAST_SEARCHABLE_SAVED = messageKey('toast.searchable-saved');
export const TOAST_SNAPSHOT_SAVED = messageKey('toast.snapshot-saved');
export const TOAST_SETTINGS_NOT_SAVED = messageKey('toast.settings-not-saved');
export const TOAST_SENT_TO_PRINTER = messageKey('toast.sent-to-printer');
export const TOAST_DOCUMENT_SIGNED = messageKey('toast.document-signed');
export const TOAST_ACTIVE_CONTENT_REMOVED = messageKey('toast.active-content-removed');
export const TOAST_FORM_FLATTENED = messageKey('toast.form-flattened');
export const TOAST_FIELDS_FLATTENED = messageKey('toast.fields-flattened');
export const FLATTEN_FORM_SCOPE = messageKey('dialog.flatten-form.scope');
export const FLATTEN_FORM_ALL = messageKey('dialog.flatten-form.all');
export const FLATTEN_FORM_SELECTED = messageKey('dialog.flatten-form.selected');
export const FLATTEN_FORM_ALL_NOTE = messageKey('dialog.flatten-form.all.note');
export const FLATTEN_FORM_SELECTED_NOTE = messageKey('dialog.flatten-form.selected.note');
export const TOAST_TRANSITION_SET = messageKey('toast.transition-set');
export const TOAST_PROTECTION_SET = messageKey('toast.protection-set');
export const TOAST_FORM_DATA_IMPORTED = messageKey('toast.form-data-imported');
export const TOAST_COMMENTS_IMPORTED = messageKey('toast.comments-imported');
export const TOAST_SAVED_BACK = messageKey('toast.saved-back');
export const THUMBNAILS_LABEL = messageKey('surface.thumbnails.label');
/**
 * §10.3's document panel: seven tabs (ADR-0265), each named by its accessible name and
 * tooltip, since the panel has "no separate title row". The option titles are these same
 * keys, so the Settings dialog names a panel the way its tab does.
 */
export const PANEL_PAGES = messageKey('surface.panel.pages');
export const PANEL_BOOKMARKS = messageKey('surface.panel.bookmarks');
export const PANEL_COMMENTS = messageKey('surface.panel.comments');
export const PANEL_FORMS = messageKey('surface.panel.forms');
export const PANEL_LAYERS = messageKey('surface.panel.layers');
export const PANEL_SEARCH = messageKey('surface.panel.search');
export const PANEL_ACCESSIBILITY = messageKey('surface.panel.accessibility');
export const PANEL_TITLES = {
  pages: PANEL_PAGES,
  bookmarks: PANEL_BOOKMARKS,
  comments: PANEL_COMMENTS,
  forms: PANEL_FORMS,
  layers: PANEL_LAYERS,
  search: PANEL_SEARCH,
  accessibility: PANEL_ACCESSIBILITY,
} as const;
export const PANEL_STRIP_LABEL = messageKey('surface.panel.strip');
export const PANEL_COLLAPSE = messageKey('surface.panel.collapse');
export const PANEL_REOPEN = messageKey('surface.panel.reopen');
export const DOCUMENT_PANEL_TITLE = messageKey('setting.appearance-document-panel.title');
export const DOCUMENT_PANEL_OPEN_TITLE = messageKey('setting.appearance-document-panel-open.title');
export const DOCUMENT_PANEL_WIDTH_TITLE = messageKey('setting.appearance-document-panel-width.title');
export const PANEL_RESIZE = messageKey('surface.panel.resize');
export const CONTEXT_PANEL_LABEL = messageKey('surface.context-panel.label');
export const CONTEXT_PANEL_RESIZE = messageKey('surface.context-panel.resize');
export const CONTEXT_PANEL_COLLAPSE = messageKey('surface.context-panel.collapse');
export const CONTEXT_PANEL_REOPEN = messageKey('surface.context-panel.reopen');
export const CONTEXT_PANEL_OPEN_TITLE = messageKey('setting.appearance-context-panel-open.title');
export const CONTEXT_PANEL_TAB_TITLE = messageKey('setting.appearance-context-panel-tab.title');
export const CONTEXT_PANEL_TAB_PROPERTIES = messageKey('surface.context-panel.tab-properties');
export const CONTEXT_PANEL_TAB_ASSISTANT = messageKey('surface.context-panel.tab-assistant');
export const CONTEXT_PANEL_TAB_STRIP = messageKey('surface.context-panel.tab-strip');
export const ASSISTANT_PROVIDER_LABEL = messageKey('assistant.provider');
export const ASSISTANT_MODEL_LABEL = messageKey('assistant.model');
export const ASSISTANT_COMPOSER_LABEL = messageKey('assistant.composer');
export const ASSISTANT_CONVERSATION_LABEL = messageKey('assistant.conversation');
export const ASSISTANT_SEND = messageKey('assistant.send');
export const ASSISTANT_STOP = messageKey('assistant.stop');
export const ASSISTANT_REGENERATE = messageKey('assistant.regenerate');
export const OPEN_ASSISTANT_TITLE = messageKey('command.ai.open-assistant.title');
export const ASSISTANT_EDIT = messageKey('assistant.edit');
export const ASSISTANT_EDITING = messageKey('assistant.editing');
export const ASSISTANT_EDIT_CANCEL = messageKey('assistant.edit-cancel');
export const ASSISTANT_COPY = messageKey('assistant.copy');
export const ASSISTANT_ADD_NOTE = messageKey('assistant.add-note');
export const ASSISTANT_NOTED = messageKey('assistant.noted');
export const ASSISTANT_NEW_CHAT = messageKey('assistant.new-chat');
/** A `ChoiceMenu`'s accessible name: what is chosen, and the value chosen, since its face shows only the second. */
export const CHOICE_MENU_NAME = messageKey('menu.choice.name');
export const ASSISTANT_CAPTION = messageKey('assistant.caption');
export const ASSISTANT_SCOPE_PAGE = messageKey('assistant.scope.page');
export const ASSISTANT_SCOPE_DOCUMENT = messageKey('assistant.scope.document');
export const ASSISTANT_SCOPE_COMMENTS = messageKey('assistant.scope.comments');
export const ASSISTANT_SCOPE_PICTURE = messageKey('assistant.scope.picture');
export const ASSISTANT_SCOPE_SELECTION = messageKey('assistant.scope.selection');
export const ASSISTANT_SCOPE_COMMENT = messageKey('assistant.scope.comment');
export const ASSISTANT_SCOPE_NOTHING = messageKey('assistant.scope.nothing');
export const ASSISTANT_SCOPE_LEFT = messageKey('assistant.scope.left');
export const ASSISTANT_SCOPE_RIGHT = messageKey('assistant.scope.right');
export const ASSISTANT_SCOPE_BOTH = messageKey('assistant.scope.both');
export const ASSISTANT_YOU = messageKey('assistant.you');
export const ASSISTANT_HISTORY = messageKey('assistant.history');
export const HISTORY_BACK = messageKey('assistant.history.back');
export const HISTORY_BACK_TO_LIST = messageKey('assistant.history.back-to-list');
/** What keeps this file's conversations and what removes them (ADR-0279, the owner's approval of 2026-11-01). */
export const HISTORY_BOUNDS = messageKey('assistant.history.bounds');
/** The heading of a conversation 1.1.2610.0 saved before a time was recorded: every other is headed by its time. */
export const HISTORY_UNNAMED = messageKey('assistant.history.unnamed');
export const HISTORY_MESSAGES = messageKey('assistant.history.messages');
export const HISTORY_SHOWN = messageKey('assistant.history.shown');
export const HISTORY_OPEN = messageKey('assistant.history.open');
export const HISTORY_OPEN_SHOWN = messageKey('assistant.history.open-shown');
export const HISTORY_DELETE = messageKey('assistant.history.delete');
export const HISTORY_DELETE_SHOWN = messageKey('assistant.history.delete-shown');
export const HISTORY_DELETE_ASK = messageKey('assistant.history.delete-ask');
export const HISTORY_DELETE_YES = messageKey('assistant.history.delete-yes');
export const HISTORY_DELETE_KEEP = messageKey('assistant.history.delete-keep');
/** History's *Clear all* for this file, and the question it asks first (ADR-0279 Decision 3). */
export const HISTORY_CLEAR_ALL = messageKey('assistant.history.clear-all');
export const HISTORY_CLEAR_ALL_ASK = messageKey('assistant.history.clear-all-ask');
export const HISTORY_CLEAR_ALL_YES = messageKey('assistant.history.clear-all-yes');
export const HISTORY_CLEAR_ALL_KEEP = messageKey('assistant.history.clear-all-keep');
export const HISTORY_EMPTY = messageKey('assistant.history.empty');
/** The empty list with *Save chat history* off, which says why nothing is kept (ADR-0279's wording table). */
export const HISTORY_EMPTY_OFF = messageKey('assistant.history.empty-off');
export const HISTORY_FAILED = messageKey('assistant.history.failed');
export const HISTORY_READ_ONLY = messageKey('assistant.history.read-only');
export const HISTORY_GONE = messageKey('assistant.history.gone');
export const HISTORY_LOADING = messageKey('assistant.history.loading');
export const ASSISTANT_ASSISTANT = messageKey('assistant.assistant');
export const ASSISTANT_EMPTY = messageKey('assistant.empty');
export const ASSISTANT_ASK = messageKey('assistant.ask-hint');
export const ASSISTANT_NOTICE = messageKey('assistant.notice');
export const ASSISTANT_NO_KEY = messageKey('assistant.no-key');
/** An ask about the comments of a document that has none, refused by main before any provider is reached (F-V1). */
export const ASSISTANT_NO_COMMENTS = messageKey('assistant.no-comments');
/** An answer `main` stopped at its length bound (ADR-0277 Decision 3), said where the answer ends. */
export const ASSISTANT_ANSWER_CUT = messageKey('assistant.answer-cut');
/** A question's length as it nears the bound (ADR-0277 Decision 1). */
export const ASSISTANT_QUESTION_COUNT = messageKey('assistant.question-count');
/** A question past the bound: how much, and where a long passage is better asked (ADR-0277 Decision 1). */
export const ASSISTANT_QUESTION_OVER = messageKey('assistant.question-over');
/** A conversation at its safety ceiling (ADR-0277 Decision 2 and its correction of 2026-10-31). */
export const ASSISTANT_FULL_COUNT = messageKey('assistant.full-count');
/** A long conversation's recommendation, which blocks nothing (ADR-0277's correction of 2026-10-31). */
export const ASSISTANT_LONG_NOTE = messageKey('assistant.long-note');
/** A conversation the provider refused as too long for its model (ADR-0277 Decisions 2 and 5). */
export const ASSISTANT_FULL_PROVIDER = messageKey('assistant.full-provider');
/** The one press from a full conversation to a new one (ADR-0277 Decision 2). */
export const ASSISTANT_START_NEW = messageKey('assistant.start-new');
/**
 * Conversations not being saved, because the history saved on this computer is sealed under a key this Windows account
 * cannot unwrap (ADR-0279's correction of 2026-11-12): after a password reset, or a restore from another computer.
 */
export const ASSISTANT_HISTORY_LOCKED = messageKey('assistant.history-locked');
/** The note that chat history is on, shown once on this computer (ADR-0279 decision h); the owner's words. */
export const ASSISTANT_HISTORY_ON_NOTE = messageKey('assistant.history-on-note');
/** A *Document only* ask to a model that searches the web for every answer, refused before sending (ADR-0108). */
export const ASSISTANT_SEARCHES_THE_WEB = messageKey('assistant.searches-the-web');
/** The *Document only / Document + web* switch, the Sources menu, and why a choice is disabled (ADR-0108). */
export const ASSISTANT_WEB_LABEL = messageKey('assistant.web.label');
export const ASSISTANT_WEB_DOCUMENT = messageKey('assistant.web.document');
export const ASSISTANT_WEB_ON = messageKey('assistant.web.on');
export const ASSISTANT_WEB_ALWAYS = messageKey('assistant.web.always');
export const ASSISTANT_WEB_NONE_NO_SEARCH = messageKey('assistant.web.none.no-search');
export const ASSISTANT_WEB_NONE_TERMS = messageKey('assistant.web.none.terms');
export const ASSISTANT_WEB_NONE_MODEL = messageKey('assistant.web.none.model');
export const ASSISTANT_WEB_SOURCES = messageKey('assistant.web.sources');
export const ASSISTANT_WEB_SOURCE = messageKey('assistant.web.source');
export const ASSISTANT_WEB_UNUSED = messageKey('assistant.web.unused');
/** An answer about a document that cites none of its pages (work list 2026-09-26, item 5c). */
export const ASSISTANT_NO_PAGE_CITED = messageKey('assistant.no-page-cited');
export const ASSISTANT_NO_MODELS = messageKey('assistant.no-models');
export const ASSISTANT_MODELS_LISTING = messageKey('assistant.models-listing');
export const ASSISTANT_PROBLEM_UNAUTHORISED = messageKey('assistant.problem-unauthorised');
export const ASSISTANT_PROBLEM_UNREACHABLE = messageKey('assistant.problem-unreachable');
export const ASSISTANT_PROBLEM_REJECTED = messageKey('assistant.problem-rejected');
/** Anthropic's account out of credit — one sentence for the assistant and Claude recognition alike. */
export const ANTHROPIC_OUT_OF_CREDIT = messageKey('service.anthropic-out-of-credit');
export const ASSISTANT_PROBLEM_UNREADABLE = messageKey('assistant.problem-unreadable');
export const ASSISTANT_PROBLEM_NOT_THE_SERVICE = messageKey('assistant.problem-not-the-service');
export const AI_PROVIDER_ANTHROPIC = messageKey('assistant.provider-name.anthropic');
export const AI_PROVIDER_OPENAI = messageKey('assistant.provider-name.openai');
export const AI_PROVIDER_GEMINI = messageKey('assistant.provider-name.gemini');
export const AI_PROVIDER_MISTRAL = messageKey('assistant.provider-name.mistral');
export const AI_PROVIDER_XAI = messageKey('assistant.provider-name.xai');
export const AI_PROVIDER_AZURE_OPENAI = messageKey('assistant.provider-name.azure-openai');
export const AI_PROVIDER_OPENROUTER = messageKey('assistant.provider-name.openrouter');
export const AI_PROVIDER_GROQ = messageKey('assistant.provider-name.groq');
export const AI_PROVIDER_PERPLEXITY = messageKey('assistant.provider-name.perplexity');
export const AI_PROVIDER_DEEPSEEK = messageKey('assistant.provider-name.deepseek');
/**
 * Each provider's name as a person knows it — never the registry's id (ADR-0081).
 * `satisfies` makes an eleventh provider a compile error here rather than a blank option.
 */
export const AI_PROVIDER_NAMES = {
  anthropic: AI_PROVIDER_ANTHROPIC,
  openai: AI_PROVIDER_OPENAI,
  gemini: AI_PROVIDER_GEMINI,
  mistral: AI_PROVIDER_MISTRAL,
  xai: AI_PROVIDER_XAI,
  'azure-openai': AI_PROVIDER_AZURE_OPENAI,
  openrouter: AI_PROVIDER_OPENROUTER,
  groq: AI_PROVIDER_GROQ,
  perplexity: AI_PROVIDER_PERPLEXITY,
  deepseek: AI_PROVIDER_DEEPSEEK,
} as const satisfies Record<AiProviderId, MessageKey>;
export const ASSISTANT_ABOUT_LABEL = messageKey('assistant.about');
/** The word before the Context and Sources menus, which names the row they make. */
export const ASSISTANT_CHOOSE = messageKey('assistant.choose');
export const ASSISTANT_SENT_PICTURE = messageKey('assistant.sent.picture');
export const ASSISTANT_SENT_COMMENTS = messageKey('assistant.sent.comments');
export const ASSISTANT_SENT_COMMENTS_CUT = messageKey('assistant.sent.comments-cut');
export const ASSISTANT_NO_VISION = messageKey('assistant.no-vision');
export const ASSISTANT_PROBLEM_PAGE_TOO_LARGE = messageKey('assistant.problem.page-too-large');
export const SUMMARISE_COMMENTS_TITLE = messageKey('command.ai.summarise-comments');
export const ASSISTANT_PROMPT_SUMMARISE_COMMENTS = messageKey('assistant.prompt.summarise-comments');
export const GROUP_AI = messageKey('surface.ribbon.group.ai');
export const AI_SETUP_TITLE = messageKey('dialog.ai-setup.title');
export const AI_SETUP_COMMAND_TITLE = messageKey('command.ai.setup');
export const TOAST_AI_KEY_CHECKED = messageKey('toast.ai-key-checked');
export const TOAST_AI_KEY_KEPT_UNCHECKED = messageKey('toast.ai-key-kept-unchecked');
export const AI_SETUP_INTRO = messageKey('dialog.ai-setup.intro');
export const AI_SETUP_PROVIDER = messageKey('dialog.ai-setup.provider');
export const AI_SETUP_KEY = messageKey('dialog.ai-setup.key');
export const AI_SETUP_CHOOSE_PROVIDER = messageKey('dialog.ai-setup.choose-provider');
export const AI_SETUP_KEY_NEEDED = messageKey('dialog.ai-setup.key-needed');
export const AI_SETUP_GET_KEY = messageKey('dialog.ai-setup.get-key');
export const AI_SETUP_AZURE_NOTE = messageKey('dialog.ai-setup.azure-note');
export const AI_SETUP_ENDPOINT = messageKey('dialog.ai-setup.endpoint');
export const AI_SETUP_CHECK = messageKey('dialog.ai-setup.check');
export const AI_SETUP_SKIP = messageKey('dialog.ai-setup.skip');
export const AI_SETUP_STORAGE_UNAVAILABLE = messageKey('dialog.ai-setup.storage-unavailable');
export const AI_SETUP_UNAUTHORISED = messageKey('dialog.ai-setup.unauthorised');
export const AI_SETUP_UNREACHABLE = messageKey('dialog.ai-setup.unreachable');
export const AI_SETUP_REJECTED = messageKey('dialog.ai-setup.rejected');
export const AI_SETUP_UNREADABLE = messageKey('dialog.ai-setup.unreadable');
export const AI_SETUP_NOT_STORED = messageKey('dialog.ai-setup.not-stored');
export const AI_SETUP_NOT_THE_SERVICE = messageKey('dialog.ai-setup.not-the-service');
export const AI_SETUP_AT_START_TITLE = messageKey('setting.ai.setup-at-start.title');
export const AI_PROVIDER_TITLE = messageKey('setting.ai.provider.title');
export const AI_PROVIDER_DESCRIPTION = messageKey('setting.ai.provider.description');
export const AI_MODELS_TITLE = messageKey('setting.ai.models.title');
export const AI_MODELS_DESCRIPTION = messageKey('setting.ai.models.description');
/** A model the Assistant's picker lists and cannot offer for this use, and why. `{name}` is the model's own label. */
export const ASSISTANT_MODEL_NO_VISION = messageKey('assistant.model.no-vision');
/** A stored choice the provider's list no longer names — shown, never silently replaced. */
export const ASSISTANT_MODEL_NOT_OFFERED = messageKey('assistant.model.not-offered');
/**
 * Where the Settings model row's list came from, in words (ADR-0117 Decision 3): fetched this session, this build's own
 * because the provider has not been asked, a provider that publishes none, or a query that failed. `{provider}` is the
 * provider's name.
 */
export const SETTINGS_AI_MODELS_FETCHED = messageKey('dialog.settings.ai-models.fetched');
export const SETTINGS_AI_MODELS_FALLBACK = messageKey('dialog.settings.ai-models.fallback');
export const SETTINGS_AI_MODELS_NO_LIST = messageKey('dialog.settings.ai-models.no-list');
export const SETTINGS_AI_MODELS_UNREAD = messageKey('dialog.settings.ai-models.unread');
export const SETTINGS_AI_MODELS_ASKING = messageKey('dialog.settings.ai-models.asking');
/** A fallback list that is one because the provider was ASKED and gave none — a key check's refusal (ADR-0158). */
export const SETTINGS_AI_MODELS_NOT_LISTED = messageKey('dialog.settings.ai-models.not-listed');
/**
 * A provider key's Check in Settings (ADR-0158): the button, the wait, the tick's words, and one sentence for each
 * answer that is not a tick. Settings' own, never the first-run setup's: there the key is not saved when refused, and
 * here it is already stored as it was typed, so the setup's *"so it was not saved"* would be false.
 */
export const SETTINGS_KEY_CHECK = messageKey('dialog.settings.key-check.action');
export const SETTINGS_KEY_CHECKING = messageKey('dialog.settings.key-check.checking');
export const SETTINGS_KEY_WORKS = messageKey('dialog.settings.key-check.works');
export const SETTINGS_KEY_UNCHECKED = messageKey('dialog.settings.key-check.unchecked');
export const SETTINGS_KEY_NONE = messageKey('dialog.settings.key-check.none');
export const SETTINGS_KEY_UNAUTHORISED = messageKey('dialog.settings.key-check.unauthorised');
export const SETTINGS_KEY_UNREACHABLE = messageKey('dialog.settings.key-check.unreachable');
export const SETTINGS_KEY_REJECTED = messageKey('dialog.settings.key-check.rejected');
export const SETTINGS_KEY_UNREADABLE = messageKey('dialog.settings.key-check.unreadable');
export const SETTINGS_KEY_NOT_THE_SERVICE = messageKey('dialog.settings.key-check.not-the-service');
/**
 * The one choice of a model picker with nothing to offer — the Settings row's and the Assistant's — so the control is
 * not an empty box.
 */
export const AI_MODELS_NONE = messageKey('ai.models.none');
export const AI_SAVE_HISTORY_TITLE = messageKey('setting.ai.save-history.title');
/** The Context menu's values, which until 2026-10-01 had a sentence under them saying the rest (ADR-0088's correction). */
export const ASSISTANT_CHIP_SELECTION = messageKey('assistant.chip.selection');
export const ASSISTANT_CHIP_COMMENT = messageKey('assistant.chip.comment');
export const ASSISTANT_CHIP_PAGE = messageKey('assistant.chip.page');
export const ASSISTANT_CHIP_DOCUMENT = messageKey('assistant.chip.document');
export const ASSISTANT_CHIP_COMMENTS = messageKey('assistant.chip.comments');
export const ASSISTANT_CHIP_PICTURE = messageKey('assistant.chip.picture');
export const ASSISTANT_CHIP_NOTHING = messageKey('assistant.chip.nothing');
export const ASSISTANT_SENT_PAGE = messageKey('assistant.sent.page');
export const ASSISTANT_SENT_PAGES = messageKey('assistant.sent.pages');
export const ASSISTANT_SENT_CUT = messageKey('assistant.sent.cut');
export const ASSISTANT_SENT_NOTHING = messageKey('assistant.sent.nothing');
export const ASSISTANT_CITATION = messageKey('assistant.citation');
export const ASSISTANT_SIDES_LABEL = messageKey('assistant.sides');
export const ASSISTANT_SIDE_LEFT = messageKey('assistant.sides.left');
export const ASSISTANT_SIDE_RIGHT = messageKey('assistant.sides.right');
export const ASSISTANT_SIDE_BOTH = messageKey('assistant.sides.both');
export const ASSISTANT_SIDES_NEEDED = messageKey('assistant.sides.needed');
export const ASSISTANT_SENT_LEFT = messageKey('assistant.sent.left');
export const ASSISTANT_SENT_RIGHT = messageKey('assistant.sent.right');
export const ASSISTANT_CITATION_RIGHT = messageKey('assistant.citation.right');
/** *All Open Docs* (ADR-0134): the Context menu's choice, its caption scope, the lines under the turn, its citation. */
export const ASSISTANT_CHIP_ALL = messageKey('assistant.chip.all');
export const ASSISTANT_SCOPE_ALL = messageKey('assistant.scope.all');
export const ASSISTANT_SENT_SHARE = messageKey('assistant.sent.share');
export const ASSISTANT_SENT_DOCUMENT = messageKey('assistant.sent.document');
export const ASSISTANT_SENT_UNREAD = messageKey('assistant.sent.unread');
export const ASSISTANT_SENT_NOT_SENT = messageKey('assistant.sent.not-sent');
export const ASSISTANT_UNREAD_CLOSED = messageKey('assistant.unread.closed');
export const ASSISTANT_UNREAD_BUSY = messageKey('assistant.unread.busy');
export const ASSISTANT_UNREAD_DAMAGED = messageKey('assistant.unread.damaged');
export const ASSISTANT_UNREAD_PAGE = messageKey('assistant.unread.page');
export const ASSISTANT_CITATION_DOCUMENT = messageKey('assistant.citation.document');
export const ASSISTANT_ATTACH = messageKey('assistant.attach');
export const ASSISTANT_ATTACHED_LIST = messageKey('assistant.attached.list');
export const ASSISTANT_ATTACHED_REMOVE = messageKey('assistant.attached.remove');
export const ASSISTANT_ATTACHED_DROPPED = messageKey('assistant.attached.dropped');
export const ASSISTANT_SIZE_KB = messageKey('assistant.size.kb');
export const ASSISTANT_SIZE_MB = messageKey('assistant.size.mb');
export const ASSISTANT_SENT_SHARE_EACH = messageKey('assistant.sent.share-each');
export const ASSISTANT_SENT_FILE_PICTURE = messageKey('assistant.sent.file-picture');
export const ASSISTANT_FILE_NOT_FOUND = messageKey('assistant.file.not-found');
export const ASSISTANT_FILE_TOO_LARGE = messageKey('assistant.file.too-large');
export const ASSISTANT_FILE_NOT_SUPPORTED = messageKey('assistant.file.not-supported');
export const ASSISTANT_FILE_UNREADABLE = messageKey('assistant.file.unreadable');
export const ASSISTANT_FILE_CANNOT_SEE = messageKey('assistant.file.cannot-see');
export const ASSISTANT_FILE_CANNOT_READ_HERE = messageKey('assistant.file.cannot-read-here');
/** The Assistant's message box placeholder: one fixed line (the owner's decision, 2026-10-01). */
export const ASSISTANT_PLACEHOLDER = messageKey('assistant.placeholder');
/** *Ask AI* on a selection: the selected words quoted in the message box, for the person's question to follow. */
export const ASSISTANT_QUOTED = messageKey('assistant.quoted');
export const ASK_AI_SELECTION_TITLE = messageKey('command.ai.ask-selection');
export const EXPLAIN_SELECTION_TITLE = messageKey('command.ai.explain-selection');
export const SUMMARISE_SELECTION_TITLE = messageKey('command.ai.summarise-selection');
export const TRANSLATE_SELECTION_TITLE = messageKey('command.ai.translate-selection');
export const DRAFT_REPLY_TITLE = messageKey('command.ai.draft-reply');
export const ASSISTANT_PROMPT_EXPLAIN = messageKey('assistant.prompt.explain');
export const ASSISTANT_PROMPT_SUMMARISE = messageKey('assistant.prompt.summarise');
export const ASSISTANT_PROMPT_TRANSLATE = messageKey('assistant.prompt.translate');
export const ASSISTANT_PROMPT_DRAFT_REPLY = messageKey('assistant.prompt.draft-reply');
export const ASSISTANT_POST_REPLY = messageKey('assistant.post-reply');
export const CONTEXT_PANEL_TAB_TITLES = {
  properties: CONTEXT_PANEL_TAB_PROPERTIES,
  assistant: CONTEXT_PANEL_TAB_ASSISTANT,
  spelling: CONTEXT_PANEL_TAB_SPELLING,
} as const;
export const QUICK_TOOLBAR_OPEN_TITLE = messageKey('setting.appearance-quick-toolbar-open.title');
export const NEXT_PANE_TITLE = messageKey('command.next-pane.title');
export const PREVIOUS_PANE_TITLE = messageKey('command.previous-pane.title');
export const FLOAT_BAR_POSITION_TITLE = messageKey('setting.appearance-float-bar-position.title');
export const FLOAT_BAR_RESET_TITLE = messageKey('command.reset-float-bar.title');
/** The grip at the Float bar's top: its name, and the words that say how to move it without a mouse. */
export const FLOAT_BAR_GRIP_LABEL = messageKey('surface.float-bar.grip');
/** The Float bar's own *More*, holding the tools a short page area folds (ADR-0147, extended). */
export const FLOAT_BAR_MORE = messageKey('surface.float-bar.more');
export const FLOAT_BAR_GRIP_HELP = messageKey('surface.float-bar.grip-help');
export const QUICK_TOOLBAR_TOGGLE_TITLE = messageKey('command.toggle-quick-toolbar.title');
/** The same toggle's label at the rail's foot, where a sentence does not fit under an icon. */
export const QUICK_TOOLBAR_TOGGLE_SHORT = messageKey('command.toggle-quick-toolbar.short');
export const DOCUMENT_PANEL_TOGGLE_TITLE = messageKey('command.toggle-panel.title');
export const CONTEXT_PANEL_TOGGLE_TITLE = messageKey('command.toggle-context-panel.title');
export const CONTEXT_PANEL_WIDTH_TITLE = messageKey('setting.appearance-context-panel-width.title');
export const THUMBNAIL_PAGE = messageKey('surface.thumbnails.page');
export const NEXT_PAGE_TITLE = messageKey('command.page-next.title');
export const PREVIOUS_PAGE_TITLE = messageKey('command.page-previous.title');
export const FIRST_PAGE_TITLE = messageKey('command.page-first.title');
export const LAST_PAGE_TITLE = messageKey('command.page-last.title');
export const GO_BACK_TITLE = messageKey('command.go-back.title');
export const GO_FORWARD_TITLE = messageKey('command.go-forward.title');
export const SETTINGS_PROBLEM_TITLE = messageKey('dialog.settings-problem.title');
export const SETTINGS_APPLIED_NOW = messageKey('dialog.settings-problem.applied');
export const SETTINGS_NOT_STORED = messageKey('dialog.settings-problem.not-stored');
export const SETTINGS_SECRET_NOT_STORED = messageKey('dialog.settings-problem.secret-not-stored');
export const SETTINGS_COMMAND_TITLE = messageKey('command.show-settings.title');
export const SETTINGS_TITLE = messageKey('dialog.settings.title');
export const SETTINGS_SAVE = messageKey('dialog.settings.save');
export const SETTINGS_INVALID = messageKey('dialog.settings.invalid');
export const SETTINGS_SECRET_STORED = messageKey('dialog.settings.secret-stored');
export const SETTINGS_SECRET_PLACEHOLDER = messageKey('dialog.settings.secret-placeholder');
export const SETTINGS_SECRET_REMOVE = messageKey('dialog.settings.secret-remove');
export const SETTINGS_AZURE_DI_RESOURCE = messageKey('dialog.settings.azure-di.resource');
export const SETTINGS_AZURE_DI_CREATE = messageKey('dialog.settings.azure-di.create');
export const SETTINGS_AZURE_DI_FIND = messageKey('dialog.settings.azure-di.find');
export const SETTINGS_SECRET_REMOVE_ASK = messageKey('dialog.settings.secret-remove-ask');
export const SETTINGS_SECRET_REMOVE_YES = messageKey('dialog.settings.secret-remove-yes');
export const SETTINGS_SECRET_REMOVE_KEEP = messageKey('dialog.settings.secret-remove-keep');
export const SETTINGS_SECRET_REMOVED = messageKey('dialog.settings.secret-removed');
export const SETTINGS_SECRET_UNAVAILABLE = messageKey('dialog.settings.secret-unavailable');
// EACH MEMBER IS ITS OWN EXPORTED KEY, and the records below name them: the
// catalogue's reachability case finds keys by their exports, so a key minted
// inside a record is one it reports as an orphan — `OCR_LANGUAGE_NAMES`' shape.
export const SETTINGS_CATEGORY_GENERAL = messageKey('dialog.settings.category.general');
export const SETTINGS_CATEGORY_APPEARANCE = messageKey('dialog.settings.category.appearance');
export const SETTINGS_CATEGORY_VIEWING = messageKey('dialog.settings.category.viewing');
export const SETTINGS_CATEGORY_EDITING = messageKey('dialog.settings.category.editing');
export const SETTINGS_CATEGORY_PRIVACY = messageKey('dialog.settings.category.privacy');
export const SETTINGS_CATEGORY_ADVANCED = messageKey('dialog.settings.category.advanced');
export const SETTINGS_CATEGORY_RENDERING = messageKey('dialog.settings.category.rendering');
export const SETTINGS_SEARCH = messageKey('dialog.settings.search');
export const THEME_DESCRIPTION = messageKey('setting.appearance.theme.description');
export const LAYOUT_MODE_DESCRIPTION = messageKey('setting.appearance.layout-mode.description');
export const RULERS_DESCRIPTION = messageKey('setting.viewing.rulers.description');
export const DARK_PAGE_DESCRIPTION = messageKey('setting.viewing.dark-page.description');
export const LOUPE_DESCRIPTION = messageKey('setting.viewing.loupe.description');
export const RESTORE_SESSION_TITLE = messageKey('setting.viewing.restore-session.title');
export const RESTORE_SESSION_DESCRIPTION = messageKey('setting.viewing.restore-session.description');
export const SMOOTH_SCROLL_TITLE = messageKey('setting.viewing.smooth-scroll.title');
export const SMOOTH_SCROLL_DESCRIPTION = messageKey('setting.viewing.smooth-scroll.description');
export const PAGE_BADGES_TITLE = messageKey('setting.viewing.page-badges.title');
export const PAGE_BADGES_DESCRIPTION = messageKey('setting.viewing.page-badges.description');
export const AUTOSCROLL_TITLE = messageKey('command.view.autoscroll');
export const AUTOSCROLL_SPEED_TITLE = messageKey('setting.viewing.autoscroll-speed.title');
export const AUTOSCROLL_SPEED_DESCRIPTION = messageKey('setting.viewing.autoscroll-speed.description');
/** `viewing.autoscroll-speed`'s members, each its own exported key as the other option sets are. */
export const AUTOSCROLL_SPEED_SLOW = messageKey('setting.viewing.autoscroll-speed.slow');
export const AUTOSCROLL_SPEED_MEDIUM = messageKey('setting.viewing.autoscroll-speed.medium');
export const AUTOSCROLL_SPEED_FAST = messageKey('setting.viewing.autoscroll-speed.fast');
export const AUTOSCROLL_SPEED_OPTION_TITLES = {
  slow: AUTOSCROLL_SPEED_SLOW,
  medium: AUTOSCROLL_SPEED_MEDIUM,
  fast: AUTOSCROLL_SPEED_FAST,
} as const;
export const PAGE_LAYOUT_TITLE = messageKey('setting.viewing.page-layout.title');
export const PAGE_LAYOUT_DESCRIPTION = messageKey('setting.viewing.page-layout.description');
/** `viewing.page-layout`'s members, each its own exported key as the other option sets are. */
export const PAGE_LAYOUT_CONTINUOUS = messageKey('setting.viewing.page-layout.continuous');
export const PAGE_LAYOUT_SINGLE = messageKey('setting.viewing.page-layout.single');
export const PAGE_LAYOUT_FACING = messageKey('setting.viewing.page-layout.facing');
export const PAGE_LAYOUT_PAIR = messageKey('setting.viewing.page-layout.pair');
export const PAGE_LAYOUT_OPTION_TITLES = {
  continuous: PAGE_LAYOUT_CONTINUOUS,
  single: PAGE_LAYOUT_SINGLE,
  pair: PAGE_LAYOUT_PAIR,
  facing: PAGE_LAYOUT_FACING,
} as const;
export const COVER_PAGE_TITLE = messageKey('setting.viewing.cover-page.title');
export const COVER_PAGE_DESCRIPTION = messageKey('setting.viewing.cover-page.description');
export const GRID_DESCRIPTION = messageKey('setting.viewing.grid.description');
export const GRID_SIZE_TITLE = messageKey('setting.viewing.grid-size.title');
export const GRID_SIZE_DESCRIPTION = messageKey('setting.viewing.grid-size.description');
export const GRID_SIZE_AUTO = messageKey('setting.viewing.grid-size.auto');
export const GRID_SIZE_HALF = messageKey('setting.viewing.grid-size.half');
export const GRID_SIZE_ONE = messageKey('setting.viewing.grid-size.one');
export const GRID_SIZE_TWO = messageKey('setting.viewing.grid-size.two');
export const GRID_SIZE_FIVE = messageKey('setting.viewing.grid-size.five');
export const GRID_SIZE_OPTION_TITLES = {
  auto: GRID_SIZE_AUTO,
  half: GRID_SIZE_HALF,
  one: GRID_SIZE_ONE,
  two: GRID_SIZE_TWO,
  five: GRID_SIZE_FIVE,
} as const;
export const GRID_DIVISIONS_TITLE = messageKey('setting.viewing.grid-divisions.title');
export const GRID_DIVISIONS_DESCRIPTION = messageKey('setting.viewing.grid-divisions.description');
export const GRID_DIVISIONS_NONE = messageKey('setting.viewing.grid-divisions.none');
export const GRID_DIVISIONS_TWO = messageKey('setting.viewing.grid-divisions.two');
export const GRID_DIVISIONS_FOUR = messageKey('setting.viewing.grid-divisions.four');
export const GRID_DIVISIONS_FIVE = messageKey('setting.viewing.grid-divisions.five');
export const GRID_DIVISIONS_TEN = messageKey('setting.viewing.grid-divisions.ten');
export const GRID_DIVISIONS_OPTION_TITLES = {
  none: GRID_DIVISIONS_NONE,
  two: GRID_DIVISIONS_TWO,
  four: GRID_DIVISIONS_FOUR,
  five: GRID_DIVISIONS_FIVE,
  ten: GRID_DIVISIONS_TEN,
} as const;
export const RULER_UNIT_DESCRIPTION = messageKey('setting.viewing.ruler-unit.description');
export const AI_SETUP_AT_START_DESCRIPTION = messageKey('setting.ai.setup-at-start.description');
export const AI_SAVE_HISTORY_DESCRIPTION = messageKey('setting.ai.save-history.description');
export const AI_AZURE_OPENAI_ENDPOINT_DESCRIPTION = messageKey('setting.ai.azure-openai-endpoint.description');
export const INTEGRATIONS_DOCUSIGN_KEY_DESCRIPTION = messageKey('setting.integrations.docusign-key.description');
export const INTEGRATIONS_DOCUSIGN_ENVIRONMENT_DESCRIPTION = messageKey('setting.integrations.docusign-environment.description');
export const ACCENT_PRESET_THEME = messageKey('setting.accent.preset.theme');
export const ACCENT_PRESET_GREEN = messageKey('setting.accent.preset.green');
export const ACCENT_PRESET_BLUE = messageKey('setting.accent.preset.blue');
export const ACCENT_PRESET_VIOLET = messageKey('setting.accent.preset.violet');
export const ACCENT_PRESET_ORANGE = messageKey('setting.accent.preset.orange');
export const ACCENT_REJECTED = messageKey('setting.accent.rejected');
export const ACCENT_DESCRIPTION = messageKey('setting.accent.description');
export const SETTINGS_PAGES_LABEL = messageKey('dialog.settings.pages-label');
export const SETTINGS_NO_MATCH = messageKey('dialog.settings.no-match');
export const SETTINGS_FOOTER_NOTE = messageKey('dialog.settings.footer-note');
export const SETTINGS_EXPORT = messageKey('dialog.settings.export');
export const SETTINGS_IMPORT = messageKey('dialog.settings.import');
export const TOAST_SETTINGS_IMPORTED = messageKey('toast.settings-imported');
export const TOAST_SETTINGS_IMPORTED_PARTLY = messageKey('toast.settings-imported-partly');
// WHAT AN IMPORT LEFT OUT while composing the rest: a CSV record by its line, a picture by its file (Codex's importer audit).
export const IMPORT_SKIPPED_TITLE = messageKey('dialog.import-skipped.title');
export const IMPORT_SKIPPED_INTRO = messageKey('dialog.import-skipped.intro');
export const IMPORT_SKIPPED_LINE = messageKey('dialog.import-skipped.line');
export const IMPORT_SKIPPED_PICTURE = messageKey('dialog.import-skipped.picture');
export const IMPORT_SKIP_QUOTE_NEVER_CLOSED = messageKey('dialog.import-skipped.quote-never-closed');
export const IMPORT_SKIP_TEXT_AFTER_QUOTE = messageKey('dialog.import-skipped.text-after-quote');
export const IMPORT_SKIP_QUOTE_INSIDE = messageKey('dialog.import-skipped.quote-inside-field');
export const IMPORT_SKIP_IMAGE_UNREADABLE = messageKey('dialog.import-skipped.image-unreadable');
export const IMPORT_SKIP_TOO_MANY_PIXELS = messageKey('dialog.import-skipped.too-many-pixels');
// WHAT A SETTINGS IMPORT LEFT OUT, each value by name with why (Codex's importer audit).
export const SETTINGS_IMPORT_RESULT_TITLE = messageKey('dialog.import-settings-result.title');
export const SETTINGS_IMPORT_APPLIED = messageKey('dialog.import-settings-result.applied');
export const SETTINGS_IMPORT_LEFT = messageKey('dialog.import-settings-result.left');
export const SETTINGS_SKIP_NOT_IN_VERSION = messageKey('dialog.import-settings-result.not-in-version');
export const SETTINGS_SKIP_SECRET = messageKey('dialog.import-settings-result.secret');
export const SETTINGS_SKIP_NOT_ACCEPTED = messageKey('dialog.import-settings-result.not-accepted');
export const TOAST_SETTINGS_UNREADABLE = messageKey('toast.settings-unreadable');
export const TOAST_SETTINGS_TOO_LARGE = messageKey('toast.settings-too-large');
export const SETTINGS_RESET = messageKey('dialog.settings.reset');
export const SETTINGS_DONE = messageKey('dialog.settings.done');
export const SETTINGS_AI_PROVIDER_STORED = messageKey('dialog.settings.ai-provider.stored');
export const SETTINGS_ACTION_CLEAR_HISTORY = messageKey('dialog.settings.clear-history');
export const SETTINGS_ACTION_CLEAR_HISTORY_DESCRIPTION = messageKey('dialog.settings.clear-history.description');
/** The question *Clear chat history* asks first, and its keep answer; its yes is the action's own label (ADR-0279). */
export const SETTINGS_ACTION_CLEAR_HISTORY_ASK = messageKey('dialog.settings.clear-history.ask');
export const SETTINGS_ACTION_CLEAR_HISTORY_KEEP = messageKey('dialog.settings.clear-history.keep');
export const SETTINGS_ACTION_CLEAR_BACKUPS = messageKey('dialog.settings.clear-backups');
export const SETTINGS_ACTION_CLEAR_BACKUPS_DESCRIPTION = messageKey('dialog.settings.clear-backups.description');
export const SETTINGS_ACTION_CLEAR_RECENT = messageKey('dialog.settings.clear-recent');
export const SETTINGS_ACTION_CLEAR_RECENT_DESCRIPTION = messageKey('dialog.settings.clear-recent.description');
export const SETTINGS_ACTION_CLEARED = messageKey('dialog.settings.clear-history.done');
export const SETTINGS_KEYBOARD_NOTE = messageKey('dialog.settings.keyboard-note');
export const SETTINGS_UPDATES_NOTE = messageKey('dialog.settings.updates-note');
export const SETTINGS_UPDATES_VERSION = messageKey('dialog.settings.updates-version');
export const SETTINGS_UPDATES_COPY = messageKey('dialog.settings.updates-copy');
export const SETTINGS_UPDATES_CHECK = messageKey('dialog.settings.updates-check');
export const SETTINGS_UPDATES_CHECK_NOTE = messageKey('dialog.settings.updates-check-note');
export const SETTINGS_APPEARANCE_NOTE = messageKey('dialog.settings.appearance-note');
export const SETTINGS_VIEWING_NOTE = messageKey('dialog.settings.viewing-note');
export const SETTINGS_RENDERING_NOTE = messageKey('dialog.settings.rendering-note');
export const SETTINGS_EDITING_NOTE = messageKey('dialog.settings.editing-note');
export const SETTINGS_OCR_NOTE = messageKey('dialog.settings.ocr-note');
export const SETTINGS_AI_NOTE = messageKey('dialog.settings.ai-note');
export const SETTINGS_INTEGRATIONS_NOTE = messageKey('dialog.settings.integrations-note');
export const SETTINGS_PRIVACY_NOTE = messageKey('dialog.settings.privacy-note');
export const SETTINGS_ADVANCED_NOTE = messageKey('dialog.settings.advanced-note');
export const SETTINGS_CATEGORY_SAVING = messageKey('dialog.settings.category.saving');
export const SETTINGS_CATEGORY_OCR = messageKey('dialog.settings.category.ocr');
export const SETTINGS_CATEGORY_KEYBOARD = messageKey('dialog.settings.category.keyboard');
export const SETTINGS_CATEGORY_UPDATES = messageKey('dialog.settings.category.updates');
export const THEME_SYSTEM_TITLE = messageKey('setting.appearance-theme.system');
export const THEME_LIGHT_TITLE = messageKey('setting.appearance-theme.light');
export const THEME_DARK_TITLE = messageKey('setting.appearance-theme.dark');
export const LAYOUT_MODE_TITLE = messageKey('setting.appearance-layout-mode.title');
export const LAYOUT_MODE_RIBBON = messageKey('setting.appearance-layout-mode.ribbon');
export const LAYOUT_MODE_STUDIO = messageKey('setting.appearance-layout-mode.studio');
export const LAYOUT_MODE_FOCUS = messageKey('setting.appearance-layout-mode.focus');
export const LAYOUT_RIBBON_COMMAND_TITLE = messageKey('command.layout-ribbon.title');
export const LAYOUT_STUDIO_COMMAND_TITLE = messageKey('command.layout-studio.title');
export const LAYOUT_FOCUS_COMMAND_TITLE = messageKey('command.layout-focus.title');
export const LEAVE_FOCUS_COMMAND_TITLE = messageKey('command.leave-focus.title');
export const UNIT_PT_TITLE = messageKey('setting.unit.pt');
export const UNIT_MM_TITLE = messageKey('setting.unit.mm');
export const UNIT_CM_TITLE = messageKey('setting.unit.cm');
export const UNIT_M_TITLE = messageKey('setting.unit.m');
export const UNIT_IN_TITLE = messageKey('setting.unit.in');
export const UNIT_FT_TITLE = messageKey('setting.unit.ft');
export const IMAGE_PAGES_THIS_TITLE = messageKey('setting.editing.image-pages.this');
export const IMAGE_PAGES_ALL_TITLE = messageKey('setting.editing.image-pages.all');
export const FALLBACK_FACE_SERIF_TITLE = messageKey('setting.editing.fallback-face.serif');
export const FALLBACK_FACE_SANS_TITLE = messageKey('setting.editing.fallback-face.sans');
export const FALLBACK_FACE_MONO_TITLE = messageKey('setting.editing.fallback-face.mono');
export const SETTINGS_CATEGORY_AI = messageKey('dialog.settings.category.ai');
export const AI_ANTHROPIC_KEY_TITLE = messageKey('setting.ai.anthropic-key.title');
export const AI_OPENAI_KEY_TITLE = messageKey('setting.ai.openai-key.title');
export const AI_GEMINI_KEY_TITLE = messageKey('setting.ai.gemini-key.title');
export const AI_MISTRAL_KEY_TITLE = messageKey('setting.ai.mistral-key.title');
export const AI_XAI_KEY_TITLE = messageKey('setting.ai.xai-key.title');
export const AI_AZURE_OPENAI_KEY_TITLE = messageKey('setting.ai.azure-openai-key.title');
export const AI_AZURE_OPENAI_ENDPOINT_TITLE = messageKey('setting.ai.azure-openai-endpoint.title');
export const AI_OPENROUTER_KEY_TITLE = messageKey('setting.ai.openrouter-key.title');
export const AI_GROQ_KEY_TITLE = messageKey('setting.ai.groq-key.title');
export const AI_PERPLEXITY_KEY_TITLE = messageKey('setting.ai.perplexity-key.title');
export const AI_DEEPSEEK_KEY_TITLE = messageKey('setting.ai.deepseek-key.title');
export const CLAUDE_REGION_TOOL_TITLE = messageKey('command.annotate.claude-region');
/** Each registered category's heading in the Settings dialog. */
export const SETTINGS_CATEGORY_INTEGRATIONS = messageKey('dialog.settings.category.integrations');
export const INTEGRATIONS_DOCUSIGN_KEY_TITLE = messageKey('setting.integrations.docusign-key.title');
export const DOCUSIGN_SEND_COMMAND_TITLE = messageKey('command.docusign-send.title');
export const DOCUSIGN_RETRIEVE_COMMAND_TITLE = messageKey('command.docusign-retrieve.title');
export const DOCUSIGN_SEND_TITLE = messageKey('dialog.docusign-send.title');
export const DOCUSIGN_SEND_SUBJECT = messageKey('dialog.docusign-send.subject');
export const DOCUSIGN_SEND_SIGNER_NAME = messageKey('dialog.docusign-send.signer-name');
/** Each signer's section heading, numbered in the order DocuSign asks them to sign. */
export const DOCUSIGN_SEND_SIGNER_TITLE = messageKey('dialog.docusign-send.signer-title');
export const DOCUSIGN_SEND_SIGNER_EMAIL = messageKey('dialog.docusign-send.signer-email');
export const DOCUSIGN_SEND_ADD_SIGNER = messageKey('dialog.docusign-send.add-signer');
export const DOCUSIGN_SEND_REMOVE_SIGNER = messageKey('dialog.docusign-send.remove-signer');
export const DOCUSIGN_SEND_NOTE = messageKey('dialog.docusign-send.note');
export const DOCUSIGN_SEND_APPLY = messageKey('dialog.docusign-send.apply');
export const DOCUSIGN_NOTICE_TITLE = messageKey('dialog.docusign-notice.title');
export const DOCUSIGN_NOTICE_NO_INTEGRATION_KEY = messageKey('dialog.docusign-notice.no-integration-key');
export const DOCUSIGN_NOTICE_SECRETS_UNAVAILABLE = messageKey('dialog.docusign-notice.secrets-unavailable');
export const DOCUSIGN_NOTICE_SIGN_IN_CANCELLED = messageKey('dialog.docusign-notice.sign-in-cancelled');
export const DOCUSIGN_NOTICE_SIGN_IN_TIMED_OUT = messageKey('dialog.docusign-notice.sign-in-timed-out');
export const DOCUSIGN_NOTICE_SIGN_IN_DENIED = messageKey('dialog.docusign-notice.sign-in-denied');
export const DOCUSIGN_NOTICE_SIGN_IN_UNAVAILABLE = messageKey('dialog.docusign-notice.sign-in-unavailable');
export const DOCUSIGN_NOTICE_UNAUTHORISED = messageKey('dialog.docusign-notice.unauthorised');
export const DOCUSIGN_NOTICE_REJECTED = messageKey('dialog.docusign-notice.rejected');
export const DOCUSIGN_NOTICE_UNREACHABLE = messageKey('dialog.docusign-notice.unreachable');
export const DOCUSIGN_NOTICE_UNEXPECTED_ANSWER = messageKey('dialog.docusign-notice.unexpected-answer');
export const DOCUSIGN_NOTICE_NO_ACCOUNT = messageKey('dialog.docusign-notice.no-account');
export const DOCUSIGN_NOTICE_SENT = messageKey('dialog.docusign-notice.sent');
export const DOCUSIGN_NOTICE_NOTHING_SENT = messageKey('dialog.docusign-notice.nothing-sent');
export const DOCUSIGN_NOTICE_NOT_COMPLETED = messageKey('dialog.docusign-notice.not-completed');
export const INTEGRATIONS_DOCUSIGN_ENVIRONMENT_TITLE = messageKey(
  'setting.integrations.docusign-environment.title',
);
export const DOCUSIGN_ENVIRONMENT_PRODUCTION_TITLE = messageKey(
  'setting.integrations.docusign-environment.production',
);
export const DOCUSIGN_ENVIRONMENT_DEMO_TITLE = messageKey(
  'setting.integrations.docusign-environment.demo',
);
/** Each DocuSign environment's title, keyed on the contract's list. */
export const DOCUSIGN_ENVIRONMENT_TITLES = {
  production: DOCUSIGN_ENVIRONMENT_PRODUCTION_TITLE,
  demo: DOCUSIGN_ENVIRONMENT_DEMO_TITLE,
} as const;

export const SETTINGS_CATEGORY_TITLES = {
  general: SETTINGS_CATEGORY_GENERAL,
  appearance: SETTINGS_CATEGORY_APPEARANCE,
  viewing: SETTINGS_CATEGORY_VIEWING,
  rendering: SETTINGS_CATEGORY_RENDERING,
  editing: SETTINGS_CATEGORY_EDITING,
  saving: SETTINGS_CATEGORY_SAVING,
  ocr: SETTINGS_CATEGORY_OCR,
  ai: SETTINGS_CATEGORY_AI,
  integrations: SETTINGS_CATEGORY_INTEGRATIONS,
  keyboard: SETTINGS_CATEGORY_KEYBOARD,
  privacy: SETTINGS_CATEGORY_PRIVACY,
  updates: SETTINGS_CATEGORY_UPDATES,
  advanced: SETTINGS_CATEGORY_ADVANCED,
} as const;
/** `appearance.theme`'s members, by the word a person reads (ADR-0056). */
export const THEME_OPTION_TITLES = {
  system: THEME_SYSTEM_TITLE,
  light: THEME_LIGHT_TITLE,
  dark: THEME_DARK_TITLE,
} as const;
/** `appearance.layout-mode`'s members, by the word a person reads (§10.3's three chrome modes). */
export const LAYOUT_MODE_OPTION_TITLES = {
  ribbon: LAYOUT_MODE_RIBBON,
  studio: LAYOUT_MODE_STUDIO,
  focus: LAYOUT_MODE_FOCUS,
} as const;
/**
 * Every unit a setting offers, once. The ruler's three are a subset of the
 * measurement's six, so both settings take their titles from here rather than
 * each naming *centimetres* for itself.
 */
export const UNIT_TITLES = {
  pt: UNIT_PT_TITLE,
  mm: UNIT_MM_TITLE,
  cm: UNIT_CM_TITLE,
  m: UNIT_M_TITLE,
  in: UNIT_IN_TITLE,
  ft: UNIT_FT_TITLE,
} as const;
/** `editing.image-pages`' members. */
export const IMAGE_PAGES_TITLES = {
  this: IMAGE_PAGES_THIS_TITLE,
  all: IMAGE_PAGES_ALL_TITLE,
} as const;
/** `editing.fallback-face`' members. */
export const FALLBACK_FACE_TITLES = {
  serif: FALLBACK_FACE_SERIF_TITLE,
  sans: FALLBACK_FACE_SANS_TITLE,
  mono: FALLBACK_FACE_MONO_TITLE,
} as const;
export const FIND_LABEL = messageKey('surface.find.label');
export const FIND_SUBMIT = messageKey('surface.find.submit');
export const FIND_MATCHES = messageKey('surface.find.matches');
export const FIND_EMPTY = messageKey('surface.find.empty');
export const FIND_TRUNCATED = messageKey('surface.find.truncated');
export const FIND_REFUSED = messageKey('surface.find.refused');
export const UNDO_TITLE = messageKey('command.undo.title');
export const REDO_TITLE = messageKey('command.redo.title');
export const SAVE_TITLE = messageKey('command.save.title');
export const DOCUMENT_TOOLS_LABEL = messageKey('surface.quick-toolbar.label');

/**
 * The ribbon's own names: the rail, the tool area, the eight sections, and the
 * captions of the groups commands declare themselves into.
 *
 * The group captions are keys because a ribbon placement's `group` is a
 * `MessageKey` (§7, amended 2026-09-08): the caption is on screen, so it is a
 * visible string and belongs in a catalogue like every other. They are grouped
 * here rather than beside the commands that use them because several commands
 * from different files share one group, which is the whole point of a group.
 */
export const RIBBON_RAIL_LABEL = messageKey('surface.ribbon.rail');
/** The rail's own *More*, holding the entries a short window folds (ADR-0147). */
export const RAIL_MORE = messageKey('surface.ribbon.rail-more');
export const RIBBON_TOOLS_LABEL = messageKey('surface.ribbon.tools');
export const RIBBON_MORE = messageKey('surface.ribbon.more');
export const RIBBON_MORE_GROUPS = messageKey('surface.ribbon.more-groups');
export const SECTION_HOME = messageKey('surface.ribbon.section.home');
export const SECTION_COMMENT = messageKey('surface.ribbon.section.comment');
export const SECTION_EDIT = messageKey('surface.ribbon.section.edit');
export const SECTION_ORGANIZE = messageKey('surface.ribbon.section.organize');
export const SECTION_FORMS = messageKey('surface.ribbon.section.forms');
export const SECTION_REVIEW = messageKey('surface.ribbon.section.review');
export const SECTION_PROTECT = messageKey('surface.ribbon.section.protect');
export const SECTION_TOOLS = messageKey('surface.ribbon.section.tools');
/**
 * The menu bar (ADR-0107): its accessible name, the application menus' names — a section's menu takes its section's
 * name above — and the captions of View's groups.
 */
export const MENU_BAR_LABEL = messageKey('surface.menu-bar.label');
/** The document's page scroller, a named region a keyboard can focus and scroll. */
export const PAGE_LIST_LABEL = messageKey('surface.page-list.label');
export const MENU_FILE = messageKey('surface.menu-bar.file');
export const MENU_VIEW = messageKey('surface.menu-bar.view');
export const MENU_WINDOW = messageKey('surface.menu-bar.window');
export const MENU_HELP = messageKey('surface.menu-bar.help');
export const MENU_GROUP_LAYOUT = messageKey('surface.menu-bar.group.layout');
export const MENU_GROUP_THEME = messageKey('surface.menu-bar.group.theme');
export const MENU_GROUP_ZOOM = messageKey('surface.menu-bar.group.zoom');
export const MENU_GROUP_SHOW = messageKey('surface.menu-bar.group.show');
export const MENU_GROUP_PANELS = messageKey('surface.menu-bar.group.panels');
/** File › Recent (ADR-0143): the submenu's name, and what it says with nothing in it. */
export const MENU_RECENT = messageKey('surface.menu-bar.recent');
export const MENU_RECENT_EMPTY = messageKey('surface.menu-bar.recent-empty');
/** The menu that holds the menus a narrow row folds (ADR-0146). */
export const MENU_MORE = messageKey('surface.menu-bar.more');
/** *Clear list*, the Recent submenu's one command, which the start screen's button also runs (ADR-0143). */
export const CLEAR_RECENT_TITLE = messageKey('command.clear-recent.title');
/** The commands the menu bar brought (ADR-0107). */
export const EDIT_CUT_TITLE = messageKey('command.edit-cut.title');
export const EDIT_COPY_TITLE = messageKey('command.edit-copy.title');
export const EDIT_PASTE_TITLE = messageKey('command.edit-paste.title');
export const EDIT_SELECT_ALL_TITLE = messageKey('command.edit-select-all.title');
export const SELECT_ALL_MARKS_TITLE = messageKey('command.select-all-marks.title');
export const START_SCREEN_TITLE = messageKey('command.start-screen.title');
export const EXIT_TITLE = messageKey('command.exit.title');
export const THEME_SYSTEM_COMMAND_TITLE = messageKey('command.theme-system.title');
export const THEME_LIGHT_COMMAND_TITLE = messageKey('command.theme-light.title');
export const THEME_DARK_COMMAND_TITLE = messageKey('command.theme-dark.title');
export const ACTUAL_SIZE_TITLE = messageKey('command.actual-size.title');
export const SHOW_PAGES_TITLE = messageKey('command.show-pages.title');
export const SHOW_BOOKMARKS_TITLE = messageKey('command.show-bookmarks.title');
export const SHOW_LAYERS_TITLE = messageKey('command.show-layers.title');
export const SHOW_SEARCH_TITLE = messageKey('command.show-search.title');
export const SHOW_ACCESSIBILITY_TITLE = messageKey('command.show-accessibility.title');
export const SHOW_PROPERTIES_TITLE = messageKey('command.show-properties.title');
export const CHECK_FOR_UPDATES_TITLE = messageKey('command.check-for-updates.title');
export const UPDATE_AVAILABLE_TITLE = messageKey('command.update-available.title');
export const SECURITY_UPDATE_TITLE = messageKey('dialog.security-update.title');
export const SECURITY_UPDATE_TEXT = messageKey('dialog.security-update.text');
export const SECURITY_UPDATE_OPEN_STORE = messageKey('dialog.security-update.open-store');
export const SECURITY_UPDATE_UNDERSTOOD = messageKey('dialog.security-update.understood');
export const UPDATES_CHECK_TITLE = messageKey('setting.updates.check.title');
export const UPDATES_CHECK_DESCRIPTION = messageKey('setting.updates.check.description');
export const RIBBON_SECTION_TITLE = messageKey('setting.appearance-ribbon-section.title');
/**
 * `appearance.ribbon-section`'s members, by the word the rail already shows. Declared AFTER the section keys it names,
 * because a module-scope object reads its members when the module evaluates.
 */
export const RIBBON_SECTION_OPTION_TITLES = {
  home: SECTION_HOME,
  comment: SECTION_COMMENT,
  edit: SECTION_EDIT,
  organize: SECTION_ORGANIZE,
  forms: SECTION_FORMS,
  review: SECTION_REVIEW,
  protect: SECTION_PROTECT,
  tools: SECTION_TOOLS,
} as const;

export const GROUP_FILE = messageKey('surface.ribbon.group.file');
export const GROUP_FIND = messageKey('surface.ribbon.group.find');
export const GROUP_PAGES = messageKey('surface.ribbon.group.pages');
export const GROUP_MARKS = messageKey('surface.ribbon.group.marks');
export const GROUP_TEXT = messageKey('surface.ribbon.group.text');
export const GROUP_PROOFING = messageKey('surface.ribbon.group.proofing');
export const GROUP_MARKUP = messageKey('surface.ribbon.group.markup');
export const GROUP_SHAPES = messageKey('surface.ribbon.group.shapes');
export const GROUP_STAMPS = messageKey('surface.ribbon.group.stamps');
export const GROUP_MEASURE = messageKey('surface.ribbon.group.measure');
export const GROUP_LINKS = messageKey('surface.ribbon.group.links');
export const GROUP_LANGUAGE = messageKey('surface.ribbon.group.language');
export const SHOW_COMMENTS_TITLE = messageKey('command.view.show-comments');
export const SHOW_FIELDS_TITLE = messageKey('command.view.show-fields');
export const MOVE_PAGE_EARLIER_TITLE = messageKey('command.document.move-page-earlier');
export const MOVE_PAGE_LATER_TITLE = messageKey('command.document.move-page-later');
export const GROUP_FIELDS = messageKey('surface.ribbon.group.fields');
/** The owner's v5 groups (ADR-0098): Home's Quick tools and Export, Organize's Combine and Adjust, Forms' Manage and Data. */
export const GROUP_QUICK_TOOLS = messageKey('surface.ribbon.group.quick-tools');
/** v5-02's Home › Export captions: *Share* is Email (the owner's mapping), *Open* the open command. */
export const RIBBON_SHARE = messageKey('surface.ribbon.share');
export const RIBBON_OPEN = messageKey('surface.ribbon.open');
/** v5-02's Home › Quick tools captions, the short forms of the tools' full names. */
export const RIBBON_SELECT = messageKey('surface.ribbon.select');
export const RIBBON_HIGHLIGHT = messageKey('surface.ribbon.highlight');
export const RIBBON_HIGHLIGHT_AREA = messageKey('surface.ribbon.highlight-area');
export const RIBBON_COMMENT = messageKey('surface.ribbon.comment');
/** §10.3's hand and text-selection tools, v5-02's *Hand* and *Text*. */
export const HAND_TOOL_TITLE = messageKey('command.hand-tool.title');
export const RIBBON_HAND = messageKey('surface.ribbon.hand');
export const SELECT_TEXT_TITLE = messageKey('command.select-text.title');
export const RIBBON_TEXT = messageKey('surface.ribbon.text');
/** v5-02's Home › Display caption for Compare documents. */
export const RIBBON_COMPARE = messageKey('surface.ribbon.compare');
/** v5-08's Forms captions: the Data menus (ADR-0101), Detect, and Flatten. */
export const RIBBON_FORM_DATA_EXPORT = messageKey('surface.ribbon.form-data-export');
/** Home › Export's one button for Word, Excel and PowerPoint (the owner's answer, cloud-4 item 9c). */
export const RIBBON_EXPORT_OFFICE = messageKey('surface.ribbon.export-office');
export const RIBBON_FORM_DATA_IMPORT = messageKey('surface.ribbon.form-data-import');
export const RIBBON_DETECT_FIELDS = messageKey('surface.ribbon.detect-fields');
export const RIBBON_FLATTEN_FORM = messageKey('surface.ribbon.flatten-form');
export const GROUP_EXPORT = messageKey('surface.ribbon.group.export');
export const GROUP_COMBINE = messageKey('surface.ribbon.group.combine');
export const GROUP_ROTATE = messageKey('surface.ribbon.group.rotate');
export const GROUP_ADJUST = messageKey('surface.ribbon.group.adjust');
export const GROUP_MANAGE = messageKey('surface.ribbon.group.manage');
export const GROUP_DATA = messageKey('surface.ribbon.group.data');
export const GROUP_DISPLAY = messageKey('surface.ribbon.group.display');
export const GROUP_APPLICATION = messageKey('surface.ribbon.group.application');
/** TOOLS › OCR, which `BUILD-PROMPT.md`:472 names as D6's ribbon placement. */
export const GROUP_OCR = messageKey('surface.ribbon.group.ocr');
/** Tools › Convert — v5's group for writing the document out in another format (ADR-0107's Home move). */
export const GROUP_CONVERT = messageKey('surface.ribbon.group.convert');
/** REVIEW › Accessibility, where D8's reading-order inspection sits. */
export const GROUP_ACCESSIBILITY = messageKey('surface.ribbon.group.accessibility');

/** PROTECT › Encryption, where Stage 7's password rows land. */
export const GROUP_ENCRYPTION = messageKey('surface.ribbon.group.encryption');

/** PROTECT › Redact, where the mark's tool and its burn-in meet. */
export const GROUP_REDACT = messageKey('surface.ribbon.group.redact');

export const PROTECT_DOCUMENT_COMMAND_TITLE = messageKey('command.protect-document.title');
export const PROTECT_DOCUMENT_TITLE = messageKey('dialog.protect-document.title');
export const PROTECT_DOCUMENT_SCHEME = messageKey('dialog.protect-document.scheme');
export const PROTECT_DOCUMENT_SCHEME_NONE = messageKey('dialog.protect-document.scheme-none');
export const PROTECT_DOCUMENT_SCHEME_AES256 = messageKey('dialog.protect-document.scheme-aes256');
export const PROTECT_DOCUMENT_SCHEME_AES128 = messageKey('dialog.protect-document.scheme-aes128');
export const PROTECT_DOCUMENT_SCHEME_RC4128 = messageKey('dialog.protect-document.scheme-rc4128');
export const PROTECT_DOCUMENT_SCHEME_RC440 = messageKey('dialog.protect-document.scheme-rc440');
export const PROTECT_DOCUMENT_USER = messageKey('dialog.protect-document.user');
export const PROTECT_DOCUMENT_OWNER = messageKey('dialog.protect-document.owner');
export const PROTECT_DOCUMENT_PERMISSIONS = messageKey('dialog.protect-document.permissions');
export const PROTECT_DOCUMENT_APPLY = messageKey('dialog.protect-document.apply');
export const PROTECT_DOCUMENT_REMOVE = messageKey('dialog.protect-document.remove');
export const PROTECT_DOCUMENT_NEEDS_A_PASSWORD = messageKey('dialog.protect-document.needs');
export const PROTECT_DOCUMENT_EXPLAINS = messageKey('dialog.protect-document.explains');
export const PROTECT_DOCUMENT_REMOVES = messageKey('dialog.protect-document.removes');
export const PERMISSION_PRINT = messageKey('permission.print');
export const PERMISSION_MODIFY = messageKey('permission.modify');
export const PERMISSION_COPY = messageKey('permission.copy');
export const PERMISSION_ANNOTATE = messageKey('permission.annotate');
export const PERMISSION_FILL_FORMS = messageKey('permission.fill-forms');
export const PERMISSION_ASSEMBLE = messageKey('permission.assemble');
export const PERMISSION_PRINT_HIGH_QUALITY = messageKey('permission.print-high-quality');

export const APPLY_REDACTIONS_COMMAND_TITLE = messageKey('command.apply-redactions.title');
export const APPLY_REDACTIONS_TITLE = messageKey('dialog.apply-redactions.title');
export const APPLY_REDACTIONS_WARNS = messageKey('dialog.apply-redactions.warns');
/** What the burn-in removes, counted: every mark in the document (the owner, 2026-11-10). */
export const APPLY_REDACTIONS_COUNT = messageKey('dialog.apply-redactions.count');
export const APPLY_REDACTIONS_ONE = messageKey('dialog.apply-redactions.one');
export const APPLY_REDACTIONS_ONE_UNCOUNTED = messageKey('dialog.apply-redactions.one-uncounted');
export const APPLY_REDACTION_MARK_COMMAND_TITLE = messageKey('command.apply-redaction-mark.title');
export const APPLY_REDACTIONS_COVER = messageKey('dialog.apply-redactions.cover');
export const APPLY_REDACTIONS_COVER_SOLID = messageKey('dialog.apply-redactions.cover-solid');
export const APPLY_REDACTIONS_COVER_NONE = messageKey('dialog.apply-redactions.cover-none');
export const APPLY_REDACTIONS_IMAGES = messageKey('dialog.apply-redactions.images');
export const APPLY_REDACTIONS_KEEP_TITLE = messageKey('dialog.apply-redactions.keep-title');
export const APPLY_REDACTIONS_KEEP_TITLE_WARNS = messageKey('dialog.apply-redactions.keep-title-warns');
export const APPLY_REDACTIONS_KEEP_BOOKMARKS = messageKey('dialog.apply-redactions.keep-bookmarks');
export const APPLY_REDACTIONS_KEEP_BOOKMARKS_WARNS = messageKey('dialog.apply-redactions.keep-bookmarks-warns');
export const APPLY_REDACTIONS_IMAGES_PIXELS = messageKey('dialog.apply-redactions.images-pixels');
export const APPLY_REDACTIONS_IMAGES_REMOVE = messageKey('dialog.apply-redactions.images-remove');
export const APPLY_REDACTIONS_APPLY = messageKey('dialog.apply-redactions.apply');
export const PENDING_REDACTIONS_TITLE = messageKey('dialog.pending-redactions.title');
export const PENDING_REDACTIONS_QUESTION = messageKey('dialog.pending-redactions.question');
export const PENDING_REDACTIONS_EXPLAINS = messageKey('dialog.pending-redactions.explains');
export const PENDING_REDACTIONS_APPLY = messageKey('dialog.pending-redactions.apply');
export const PENDING_REDACTIONS_WITHOUT_SAVE = messageKey('dialog.pending-redactions.without-save');
export const PENDING_REDACTIONS_WITHOUT_CLOSE = messageKey('dialog.pending-redactions.without-close');
export const PENDING_REDACTIONS_WITHOUT_EXPORT = messageKey('dialog.pending-redactions.without-export');
export const PENDING_REDACTIONS_WITHOUT_PRINT = messageKey('dialog.pending-redactions.without-print');
export const PENDING_REDACTIONS_WITHOUT_SEND = messageKey('dialog.pending-redactions.without-send');
export const REDACT_MARK_LABEL = messageKey('surface.redact-mark.label');

export const REDACT_MATCHES_COMMAND_TITLE = messageKey('command.redact-matches.title');
export const REDACT_MATCHES_TITLE = messageKey('dialog.redact-matches.title');
export const REDACT_MATCHES_LABEL = messageKey('dialog.redact-matches.label');
export const REDACT_MATCHES_SCOPE = messageKey('dialog.redact-matches.scope');
export const REDACT_MATCHES_SCOPE_ALL = messageKey('dialog.redact-matches.scope-all');
export const REDACT_MATCHES_SCOPE_PAGE = messageKey('dialog.redact-matches.scope-page');
export const REDACT_MATCHES_EXPLAINS = messageKey('dialog.redact-matches.explains');
export const REDACT_MATCHES_EMPTY = messageKey('dialog.redact-matches.empty');
export const REDACT_MATCHES_TOO_LONG = messageKey('dialog.redact-matches.too-long');
export const REDACT_MATCHES_APPLY = messageKey('dialog.redact-matches.apply');

export const SANITIZE_DOCUMENT_COMMAND_TITLE = messageKey('command.sanitize-document.title');
export const SANITIZE_DOCUMENT_TITLE = messageKey('dialog.sanitize-document.title');
export const SANITIZE_DOCUMENT_EXPLAINS = messageKey('dialog.sanitize-document.explains');
export const SANITIZE_DOCUMENT_EMPTY = messageKey('dialog.sanitize-document.empty');
export const SANITIZE_DOCUMENT_APPLY = messageKey('dialog.sanitize-document.apply');
export const SANITIZE_PART_JAVASCRIPT = messageKey('sanitize.javascript');
export const SANITIZE_PART_EMBEDDED_FILES = messageKey('sanitize.embedded-files');
export const SANITIZE_PART_EXTERNAL_ACTIONS = messageKey('sanitize.external-actions');
export const SANITIZE_PART_FLATTEN = messageKey('sanitize.flatten');
export const SANITIZE_PART_DOCUMENT_INFORMATION = messageKey('sanitize.document-information');
export const DOCUMENT_PROPERTIES_COMMAND_TITLE = messageKey('command.document-properties.title');
export const DOCUMENT_PROPERTIES_TITLE = messageKey('dialog.document-properties.title');
export const DOCUMENT_PROPERTIES_TITLE_FIELD = messageKey('dialog.document-properties.title-field');
export const DOCUMENT_PROPERTIES_AUTHOR = messageKey('dialog.document-properties.author');
export const DOCUMENT_PROPERTIES_SUBJECT = messageKey('dialog.document-properties.subject');
export const DOCUMENT_PROPERTIES_KEYWORDS = messageKey('dialog.document-properties.keywords');
export const DOCUMENT_PROPERTIES_CREATED = messageKey('dialog.document-properties.created');
export const DOCUMENT_PROPERTIES_MODIFIED = messageKey('dialog.document-properties.modified');
export const DOCUMENT_PROPERTIES_DATE_HINT = messageKey('dialog.document-properties.date-hint');
export const DOCUMENT_PROPERTIES_BAD_DATE = messageKey('dialog.document-properties.bad-date');
export const DOCUMENT_PROPERTIES_DATES_NOTE = messageKey('dialog.document-properties.dates-note');
export const DOCUMENT_PROPERTIES_CREATOR = messageKey('dialog.document-properties.creator');
export const DOCUMENT_PROPERTIES_PRODUCER = messageKey('dialog.document-properties.producer');
export const DOCUMENT_PROPERTIES_NOT_STATED = messageKey('dialog.document-properties.not-stated');
export const DOCUMENT_PROPERTIES_VERSION = messageKey('dialog.document-properties.version');
export const DOCUMENT_PROPERTIES_PAGES_LABEL = messageKey('dialog.document-properties.pages-label');
export const DOCUMENT_PROPERTIES_PAGES = messageKey('dialog.document-properties.pages');
export const DOCUMENT_PROPERTIES_PAGES_NONE = messageKey('dialog.document-properties.pages-none');
export const DOCUMENT_PROPERTIES_SIZE = messageKey('dialog.document-properties.size');
export const DOCUMENT_PROPERTIES_SIZE_NOTE = messageKey('dialog.document-properties.size-note');
export const DOCUMENT_PROPERTIES_SECURITY = messageKey('dialog.document-properties.security');
export const DOCUMENT_PROPERTIES_OPEN = messageKey('dialog.document-properties.open');
export const DOCUMENT_PROPERTIES_ENCRYPTED = messageKey('dialog.document-properties.encrypted');
export const DOCUMENT_PROPERTIES_RESTRICTED = messageKey('dialog.document-properties.restricted');
export const DOCUMENT_PROPERTIES_PERMISSION_PRINT = messageKey('dialog.document-properties.permission-print');
export const DOCUMENT_PROPERTIES_PERMISSION_COPY = messageKey('dialog.document-properties.permission-copy');
export const DOCUMENT_PROPERTIES_PERMISSION_EDIT = messageKey('dialog.document-properties.permission-edit');
export const DOCUMENT_PROPERTIES_PERMISSION_ANNOTATE = messageKey('dialog.document-properties.permission-annotate');
export const DOCUMENT_PROPERTIES_FONTS = messageKey('dialog.document-properties.fonts');
export const DOCUMENT_PROPERTIES_NO_FONTS = messageKey('dialog.document-properties.no-fonts');
export const DOCUMENT_PROPERTIES_FONTS_MORE = messageKey('dialog.document-properties.fonts-more');
export const DOCUMENT_PROPERTIES_APPLY = messageKey('dialog.document-properties.apply');
export const TOAST_DOCUMENT_PROPERTIES_SET = messageKey('toast.document-properties-set');

/** PROTECT › Signatures, where Stage 7's four signing rows land. */
export const GROUP_SIGNATURES = messageKey('surface.ribbon.group.signatures');

export const SIGN_DOCUMENT_COMMAND_TITLE = messageKey('command.sign-document.title');
export const SIGN_DOCUMENT_TITLE = messageKey('dialog.sign-document.title');
// THE PLAIN SIGNATURE (ADR-0133): its command, its dialog, and what placing it can come to.
export const SIGNATURE_TITLE = messageKey('dialog.signature.title');
export const SIGNATURE_KEPT = messageKey('dialog.signature.kept');
export const SIGNATURE_KEPT_NOTE = messageKey('dialog.signature.kept-note');
export const SIGNATURE_KEPT_USE = messageKey('dialog.signature.kept-use');
export const SIGNATURE_MAKE = messageKey('dialog.signature.make');
export const SIGNATURE_DRAW = messageKey('dialog.signature.draw');
export const SIGNATURE_TYPE = messageKey('dialog.signature.type');
export const SIGNATURE_UPLOAD = messageKey('dialog.signature.upload');
export const SIGNATURE_PAD_HINT = messageKey('dialog.signature.pad-hint');
export const SIGNATURE_NAME = messageKey('dialog.signature.name');
export const SIGNATURE_STYLE = messageKey('dialog.signature.style');
export const SIGNATURE_STYLE_CHOSEN = messageKey('dialog.signature.style-chosen');
export const SIGNATURE_PREVIEW = messageKey('dialog.signature.preview');
export const SIGNATURE_FACE_CANNOT_WRITE = messageKey('dialog.signature.face-cannot-write');
export const SIGNATURE_CANNOT_WRITE = messageKey('dialog.signature.cannot-write');
export const SIGNATURE_OUTLINE_TOO_LONG = messageKey('dialog.signature.outline-too-long');
export const SIGNATURE_BLANK = messageKey('dialog.signature.blank');
export const SIGNATURE_FACES_LOADING = messageKey('dialog.signature.faces-loading');
export const SIGNATURE_FACE_DANCING_SCRIPT = messageKey('signature.face.dancing-script');
export const SIGNATURE_FACE_GREAT_VIBES = messageKey('signature.face.great-vibes');
export const SIGNATURE_FACE_ALLURA = messageKey('signature.face.allura');
export const SIGNATURE_FACE_ALEX_BRUSH = messageKey('signature.face.alex-brush');
export const SIGNATURE_FACE_SACRAMENTO = messageKey('signature.face.sacramento');
export const SIGNATURE_FACE_PARISIENNE = messageKey('signature.face.parisienne');
export const SIGNATURE_FACE_PINYON_SCRIPT = messageKey('signature.face.pinyon-script');
export const SIGNATURE_FACE_MR_DAFOE = messageKey('signature.face.mr-dafoe');
export const SIGNATURE_FACE_HERR_VON_MUELLERHOFF = messageKey('signature.face.herr-von-muellerhoff');
export const SIGNATURE_FACE_LA_BELLE_AURORE = messageKey('signature.face.la-belle-aurore');
export const SIGNATURE_FACE_CAVEAT = messageKey('signature.face.caveat');
export const SIGNATURE_FACE_GARAMOND_ITALIC = messageKey('signature.face.garamond-italic');
export const SIGNATURE_FACE_GARAMOND = messageKey('signature.face.garamond');
export const SIGNATURE_FACE_SOURCE_SANS = messageKey('signature.face.source-sans');
export const SIGNATURE_FACE_COURIER_PRIME = messageKey('signature.face.courier-prime');
export const SIGNATURE_TOO_LONG = messageKey('dialog.signature.too-long');
export const SIGNATURE_UPLOAD_NOTE = messageKey('dialog.signature.upload-note');
export const SIGNATURE_PICTURE = messageKey('dialog.signature.picture');
export const SIGNATURE_UPLOAD_CHOOSE = messageKey('dialog.signature.upload-choose');
export const SIGNATURE_UPLOAD_CHOOSE_ANOTHER = messageKey('dialog.signature.upload-choose-another');
export const SIGNATURE_PICTURE_SHOWN = messageKey('dialog.signature.picture-shown');
export const SIGNATURE_PICTURE_MISSING = messageKey('dialog.signature.picture-missing');
export const SIGNATURE_SAVE = messageKey('dialog.signature.save');
export const SIGNATURE_SAVE_NOTE = messageKey('dialog.signature.save-note');
export const SIGNATURE_USE = messageKey('dialog.signature.use');
export const SIGNATURE_PROBLEM_TITLE = messageKey('dialog.signature-problem.title');
export const SIGNATURE_PROBLEM_UNREADABLE = messageKey('dialog.signature-problem.unreadable');
export const SIGNATURE_PROBLEM_TOO_LARGE = messageKey('dialog.signature-problem.too-large');
export const SIGNATURE_PROBLEM_TOO_MANY_PIXELS = messageKey('dialog.signature-problem.too-many-pixels');
export const SIGNATURE_PROBLEM_ABSENT = messageKey('dialog.signature-problem.absent');
export const SIGNATURE_PROBLEM_CANNOT_WRITE = messageKey('dialog.signature-problem.cannot-write');
export const SIGNATURE_PROBLEM_TOO_LONG = messageKey('dialog.signature-problem.too-long');
export const SIGNATURE_PROBLEM_BLANK = messageKey('dialog.signature-problem.blank');
export const SIGNATURE_PROBLEM_SCAN_BLANK = messageKey('dialog.signature-problem.scan-blank');
export const SIGNATURE_PROBLEM_SCAN_LOCKED = messageKey('dialog.signature-problem.scan-locked');
export const TOAST_SIGNATURE_LIBRARY_FULL = messageKey('toast.signature.library-full');
export const TOAST_SIGNATURE_NOT_KEEPABLE = messageKey('toast.signature.not-keepable');
export const SIGN_DOCUMENT_EXPLAINS = messageKey('dialog.sign-document.explains');
export const SIGN_DOCUMENT_PASSPHRASE = messageKey('dialog.sign-document.passphrase');
export const SIGN_DOCUMENT_NAME = messageKey('dialog.sign-document.name');
export const SIGN_DOCUMENT_REASON = messageKey('dialog.sign-document.reason');
export const SIGN_DOCUMENT_LOCATION = messageKey('dialog.sign-document.location');
export const SIGN_DOCUMENT_CONTACT = messageKey('dialog.sign-document.contact');
export const SIGN_DOCUMENT_TOO_LONG = messageKey('dialog.sign-document.too-long');
export const SIGN_DOCUMENT_APPLY = messageKey('dialog.sign-document.apply');
export const SIGN_DOCUMENT_CERTIFY = messageKey('dialog.sign-document.certify');
/** Why a signed document offers no certification (ADR-0291, question 3): a certification is the first signature. */
export const SIGN_DOCUMENT_CERTIFY_SIGNED = messageKey('dialog.sign-document.certify-signed');
export const SIGN_DOCUMENT_CERTIFY_NONE = messageKey('dialog.sign-document.certify-none');
export const SIGN_DOCUMENT_CERTIFY_LOCKED = messageKey('dialog.sign-document.certify-locked');
export const SIGN_DOCUMENT_CERTIFY_FORMS = messageKey('dialog.sign-document.certify-forms');
export const SIGN_DOCUMENT_CERTIFY_COMMENTS = messageKey('dialog.sign-document.certify-comments');
export const SIGN_DOCUMENT_TIMESTAMP = messageKey('dialog.sign-document.timestamp');
export const SIGN_DOCUMENT_TIMESTAMP_NONE = messageKey('dialog.sign-document.timestamp-none');
export const SIGN_DOCUMENT_TIMESTAMP_DIGICERT = messageKey(
  'dialog.sign-document.timestamp-digicert',
);
export const SIGN_DOCUMENT_TIMESTAMP_GLOBALSIGN = messageKey(
  'dialog.sign-document.timestamp-globalsign',
);
export const SIGN_DOCUMENT_TIMESTAMP_SECTIGO = messageKey('dialog.sign-document.timestamp-sectigo');
export const SIGN_DOCUMENT_TIMESTAMP_NOTE = messageKey('dialog.sign-document.timestamp-note');
export const SIGN_PROBLEM_TITLE = messageKey('dialog.sign-problem.title');
export const SIGN_PROBLEM_WRONG_PASSPHRASE = messageKey('dialog.sign-problem.wrong-passphrase');
export const SIGN_PROBLEM_UNREADABLE = messageKey('dialog.sign-problem.unreadable');
export const SIGN_PROBLEM_IMAGE_UNREADABLE = messageKey('dialog.sign-problem.image-unreadable');
export const SIGN_PROBLEM_IMAGE_TOO_LARGE = messageKey('dialog.sign-problem.image-too-large');
export const SIGN_PROBLEM_SAVED_MISSING = messageKey('dialog.sign-problem.saved-missing');
/** A certification asked of a document that already holds a signature (ADR-0291, question 3). */
export const SIGN_PROBLEM_ALREADY_SIGNED = messageKey('dialog.sign-problem.already-signed');
export const SIGN_PROBLEM_SCAN_BLANK = messageKey('dialog.sign-problem.scan-blank');
export const SIGN_PROBLEM_SCAN_LOCKED = messageKey('dialog.sign-problem.scan-locked');
export const SIGN_PROBLEM_SIGNATURE_TOO_LARGE = messageKey('dialog.sign-problem.signature-too-large');
export const SIGN_PROBLEM_TIMESTAMP_UNREACHABLE = messageKey(
  'dialog.sign-problem.timestamp-unreachable',
);
export const SIGN_PROBLEM_TIMESTAMP_REFUSED = messageKey('dialog.sign-problem.timestamp-refused');
export const SIGN_PROBLEM_TIMESTAMP_UNVERIFIABLE = messageKey(
  'dialog.sign-problem.timestamp-unverifiable',
);
export const SIGN_DOCUMENT_LOOK = messageKey('dialog.sign-document.look');
export const SIGN_DOCUMENT_LOOK_TYPED = messageKey('dialog.sign-document.look-typed');
export const SIGN_DOCUMENT_LOOK_DRAWN = messageKey('dialog.sign-document.look-drawn');
export const SIGN_DOCUMENT_LOOK_IMAGE = messageKey('dialog.sign-document.look-image');
export const SIGN_DOCUMENT_LOOK_KEPT = messageKey('dialog.sign-document.look-kept');
export const SIGN_DOCUMENT_KEEP = messageKey('dialog.sign-document.keep');
export const SIGN_DOCUMENT_KEPT_EMPTY = messageKey('dialog.sign-document.kept-empty');
export const SIGN_DOCUMENT_KEPT_ADD = messageKey('dialog.sign-document.kept-add');
export const SIGN_DOCUMENT_KEPT_REMOVE = messageKey('dialog.sign-document.kept-remove');
export const SIGN_DOCUMENT_KEPT_DRAWN = messageKey('dialog.sign-document.kept-drawn');
export const SIGN_DOCUMENT_TEXT = messageKey('dialog.sign-document.text');
export const SIGN_DOCUMENT_PAD = messageKey('dialog.sign-document.pad');
export const SIGN_DOCUMENT_CLEAR = messageKey('dialog.sign-document.clear');
export const SIGN_DOCUMENT_IMAGE_NOTE = messageKey('dialog.sign-document.image-note');
export const SIGN_DOCUMENT_MARK_MISSING = messageKey('dialog.sign-document.mark-missing');
export const PLACE_SIGNATURE_TOOL_TITLE = messageKey('command.protect.place-signature');
/** The three signatures, said side by side in each one's tooltip (the owner, 2026-10-08): which one makes a digital signature, and which shows a mark. */
export const SIGN_DOCUMENT_TIP = messageKey('command.sign-document.tip');
export const PLACE_SIGNATURE_TIP = messageKey('command.protect.place-signature.tip');
export const SIGNATURE_TIP = messageKey('command.signature.tip');

export const SIGNATURES_COMMAND_TITLE = messageKey('command.signatures.title');
export const SIGNATURES_TITLE = messageKey('dialog.signatures.title');
export const SIGNATURES_NONE = messageKey('dialog.signatures.none');
export const SIGNATURES_UNREADABLE = messageKey('dialog.signatures.unreadable');
export const SIGNATURES_INTACT = messageKey('dialog.signatures.intact');
export const SIGNATURES_CHANGED = messageKey('dialog.signatures.changed');
export const SIGNATURES_CHECKING = messageKey('dialog.signatures.checking');
export const SIGNATURES_KEPT_IN_FILE = messageKey('dialog.signatures.kept-in-file');
export const SIGNATURES_FILE_CHANGED = messageKey('dialog.signatures.file-changed');
export const SIGNATURES_APPENDED = messageKey('dialog.signatures.appended');
export const SIGNATURES_VALID_BETWEEN = messageKey('dialog.signatures.valid-between');
export const SIGNATURES_NOT_TRUSTED = messageKey('dialog.signatures.not-trusted');
// SAVE THIS SIGNED VERSION (ADR-0291 Decision 7): the file as this signature signed it, as a copy.
export const SIGNATURES_SAVE_SIGNED_VERSION = messageKey('dialog.signatures.save-signed-version');
export const TOAST_SIGNED_VERSION_SAVED = messageKey('toast.signed-version-saved');
export const TOAST_SIGNED_VERSION_NOT_FOUND = messageKey('toast.signed-version-not-found');
export const SIGNATURES_SIGNER = messageKey('dialog.signatures.signer');
export const SIGNATURES_SIGNER_OF = messageKey('dialog.signatures.signer-of');
export const SIGNATURES_STATUS = messageKey('dialog.signatures.status');
export const SIGNATURES_REASON = messageKey('dialog.signatures.reason');
export const SIGNATURES_LOCATION = messageKey('dialog.signatures.location');
export const SIGNATURES_CERTIFICATE = messageKey('dialog.signatures.certificate');

/**
 * A long command's own name, as the status bar announces it while it runs.
 *
 * Separate from the command's title, and not a formatting of it. *Word count*
 * names a thing a reader asks for; *Counting words* names what is happening
 * right now, and a progress line reading "Word count — 12 of 400" describes a
 * noun rather than an activity.
 */
export const WORD_COUNT_PROGRESS = messageKey('task.word-count');
/**
 * Recognition's own name while it runs.
 *
 * The longest task in this build by an order of magnitude — 3.8–4.4 s per page —
 * which is why the bar it names is not optional (`BUILD-PROMPT.md` M5).
 */
export const OCR_PROGRESS = messageKey('task.ocr');
export const EXPORT_EXCEL_READING = messageKey('task.export-excel-reading');
/** The READ's name, because the write is one command and takes no walk. */
export const ENHANCE_PROGRESS = messageKey('task.enhance');
/** The read each page tool asks before it writes (N3): what is counted is pages measured, not pages changed. */
export const STRAIGHTEN_PROGRESS = messageKey('task.straighten');
export const CROP_TO_PAPER_PROGRESS = messageKey('task.crop-to-paper');
export const TASK_PROGRESS = messageKey('status.task.progress');
export const TASK_CANCEL = messageKey('status.task.cancel');
export const TASK_STARTED = messageKey('status.task.started');
export const CSV_CONVERTING = messageKey('status.task.csv-converting');
export const MARKDOWN_CONVERTING = messageKey('status.task.markdown-converting');
export const OFFICE_CONVERTING = messageKey('status.task.office-converting');
export const IMAGES_CONVERTING = messageKey('status.task.images-converting');
export const CAMERA_CONVERTING = messageKey('status.task.camera-converting');
export const URL_FETCHING = messageKey('status.task.url-fetching');
export const MARKDOWN_INSERTING = messageKey('status.task.markdown-inserting');
export const IMAGES_INSERTING = messageKey('status.task.images-inserting');
export const EXPORTING_WORD = messageKey('status.task.exporting-word');
export const EXPORTING_POWERPOINT = messageKey('status.task.exporting-powerpoint');
export const EXPORTING_EXCEL = messageKey('status.task.exporting-excel');
export const EXPORTING_TEXT = messageKey('status.task.exporting-text');
export const EXPORTING_PDFA = messageKey('status.task.exporting-pdfa');
export const CONVERTING_TO_CURVES = messageKey('status.task.converting-to-curves');
export const EXPORTING_PAGE_IMAGES = messageKey('status.task.exporting-page-images');
export const EXPORTING_FORM_DATA = messageKey('status.task.exporting-form-data');
export const EXPORTING_ANNOTATIONS = messageKey('status.task.exporting-annotations');
export const CLOSE_TAB_TITLE = messageKey('command.close-tab.title');
export const CLOSE_OTHERS_TITLE = messageKey('command.close-others.title');
export const OPEN_SIDE_BY_SIDE_TITLE = messageKey('command.open-side-by-side.title');

/*
 * RIBBON CAPTIONS — one or two words, the owner's design pass (2026-09-21).
 *
 * A separate key per command rather than a shortened `title`, because `title`
 * reaches the palette and the four context menus too and nothing about those was
 * crowded. `UiCommand.ribbonTitle` carries the reasoning; the full title becomes
 * the button's tooltip in exactly the cases a key here exists.
 *
 * They are grouped by ribbon section, in the order the sweep reported them, so
 * that a section's captions can be read as a set — which is how a person meets
 * them. Two sections' import and export captions repeat across sections (Forms
 * and Review both spell *Import XFDF…*); the group caption above them says which
 * is which, and the tooltip says it in full.
 */
export const RIBBON_SAVE_COPY = messageKey('ribbon.save-copy');
export const RIBBON_EXPORT_LAYOUT_TEXT = messageKey('ribbon.export-layout-text');
export const RIBBON_EXPORT_WORD = messageKey('ribbon.export-word');
export const RIBBON_EXPORT_POWERPOINT = messageKey('ribbon.export-powerpoint');
export const RIBBON_EXPORT_EXCEL = messageKey('ribbon.export-excel');
export const RIBBON_EXPORT_PDFA = messageKey('ribbon.export-pdfa');
export const RIBBON_TEXT_TO_CURVES = messageKey('ribbon.text-to-curves');
export const RIBBON_OPTIMIZE = messageKey('ribbon.optimize');
export const RIBBON_SNAPSHOT = messageKey('ribbon.snapshot');
export const RIBBON_STRIKEOUT = messageKey('ribbon.strikeout');
export const RIBBON_REDACT_MARK = messageKey('ribbon.redact-mark');
export const RIBBON_REDACT_TEXT = messageKey('ribbon.redact-text');
export const RIBBON_LINK_ADDRESS = messageKey('ribbon.link-address');
export const RIBBON_LINK_PAGE = messageKey('ribbon.link-page');
export const RIBBON_MEASURE_DISTANCE = messageKey('ribbon.measure-distance');
export const RIBBON_MEASURE_AREA = messageKey('ribbon.measure-area');
export const RIBBON_MEASURE_PERIMETER = messageKey('ribbon.measure-perimeter');
export const RIBBON_PLACE_IMAGE = messageKey('ribbon.place-image');
export const RIBBON_OCR_REGION = messageKey('ribbon.ocr-region');
export const RIBBON_CLOUD_REGION = messageKey('ribbon.cloud-region');
export const RIBBON_CLAUDE_REGION = messageKey('ribbon.claude-region');
export const RIBBON_EDIT_TEXT = messageKey('ribbon.edit-text');
export const RIBBON_ROTATE_90 = messageKey('ribbon.rotate-90');
export const RIBBON_ROTATE_180 = messageKey('ribbon.rotate-180');
export const RIBBON_ROTATE_270 = messageKey('ribbon.rotate-270');
export const RIBBON_DESKEW = messageKey('ribbon.deskew');
export const RIBBON_PAGE_TRANSITION = messageKey('ribbon.page-transition');
export const RIBBON_PLACE_BARCODE = messageKey('ribbon.place-barcode');
export const RIBBON_INSERT_BLANK = messageKey('ribbon.insert-blank');
export const RIBBON_INSERT_FROM_PDF = messageKey('ribbon.insert-from-pdf');
export const RIBBON_GENERATE_TOC = messageKey('ribbon.generate-toc');
export const RIBBON_PAGE_BACKGROUND = messageKey('ribbon.page-background');
export const RIBBON_HEADER_FOOTER = messageKey('ribbon.header-footer');
export const RIBBON_EXPORT_PAGE_IMAGES = messageKey('ribbon.export-page-images');
export const RIBBON_MERGE = messageKey('ribbon.merge');
export const RIBBON_IMPORT_LAYER = messageKey('ribbon.import-layer');
export const RIBBON_EDIT_EXTERNALLY = messageKey('ribbon.edit-externally');
export const RIBBON_FIND_DUPLICATES = messageKey('ribbon.find-duplicates');
export const RIBBON_FORM_EXPORT_JSON = messageKey('ribbon.form-export-json');
export const RIBBON_FORM_EXPORT_XFDF = messageKey('ribbon.form-export-xfdf');
export const RIBBON_FORM_EXPORT_FDF = messageKey('ribbon.form-export-fdf');
export const RIBBON_FORM_IMPORT_JSON = messageKey('ribbon.form-import-json');
export const RIBBON_FORM_IMPORT_XFDF = messageKey('ribbon.form-import-xfdf');
export const RIBBON_FORM_IMPORT_FDF = messageKey('ribbon.form-import-fdf');
export const RIBBON_FIELD_TEXT = messageKey('ribbon.field-text');
export const RIBBON_FIELD_CHECKBOX = messageKey('ribbon.field-checkbox');
export const RIBBON_FIELD_RADIO = messageKey('ribbon.field-radio');
export const RIBBON_FIELD_DROPDOWN = messageKey('ribbon.field-dropdown');
export const RIBBON_FIELD_LISTBOX = messageKey('ribbon.field-listbox');
export const RIBBON_FIELD_BUTTON = messageKey('ribbon.field-button');
export const RIBBON_FIELD_SIGNATURE = messageKey('ribbon.field-signature');
export const RIBBON_FIELD_DATE = messageKey('ribbon.field-date');
export const RIBBON_COMMENTS_IMPORT_XFDF = messageKey('ribbon.comments-import-xfdf');
export const RIBBON_COMMENTS_IMPORT_FDF = messageKey('ribbon.comments-import-fdf');
export const RIBBON_COMMENTS_IMPORT_JSON = messageKey('ribbon.comments-import-json');
export const RIBBON_COMMENTS_EXPORT_XFDF = messageKey('ribbon.comments-export-xfdf');
export const RIBBON_COMMENTS_EXPORT_FDF = messageKey('ribbon.comments-export-fdf');
export const RIBBON_COMMENTS_EXPORT_JSON = messageKey('ribbon.comments-export-json');
export const RIBBON_PROTECT_DOCUMENT = messageKey('ribbon.protect-document');
export const RIBBON_REDACT_MATCHES = messageKey('ribbon.redact-matches');
export const RIBBON_PLACE_SIGNATURE = messageKey('ribbon.place-signature');
export const RIBBON_DIAGNOSTICS = messageKey('ribbon.diagnostics');
export const RIBBON_NEW_FROM_MARKDOWN = messageKey('ribbon.new-from-markdown');
export const RIBBON_APPEND_MARKDOWN = messageKey('ribbon.append-markdown');
export const RIBBON_NEW_FROM_CSV = messageKey('ribbon.new-from-csv');
export const RIBBON_NEW_FROM_IMAGES = messageKey('ribbon.new-from-images');
export const RIBBON_NEW_FROM_OFFICE = messageKey('ribbon.new-from-office');
export const RIBBON_OPEN_FROM_URL = messageKey('ribbon.open-from-url');
export const RIBBON_NEW_FROM_CAMERA = messageKey('ribbon.new-from-camera');
export const RIBBON_OCR = messageKey('ribbon.ocr');
export const RIBBON_OCR_EXPORT = messageKey('ribbon.ocr-export');
export const RIBBON_ENHANCE = messageKey('ribbon.enhance');
export const RIBBON_STRAIGHTEN_PHOTOS = messageKey('ribbon.straighten-photos');
export const COPY_SELECTION_TITLE = messageKey('command.text-copy.title');
export const HIGHLIGHT_SELECTION_TITLE = messageKey('command.text-highlight.title');
export const UNDERLINE_SELECTION_TITLE = messageKey('command.text-underline.title');
export const STRIKEOUT_SELECTION_TITLE = messageKey('command.text-strikeout.title');
export const COMMENT_SELECTION_TITLE = messageKey('command.text-comment.title');
export const REDACT_SELECTION_TITLE = messageKey('command.text-redact.title');
export const SEARCH_SELECTION_TITLE = messageKey('command.text-search.title');
export const CLOSE_UNSAVED_TITLE = messageKey('dialog.close-unsaved.title');
export const CLOSE_UNSAVED_QUESTION = messageKey('dialog.close-unsaved.question');
export const CLOSE_UNSAVED_SAVE = messageKey('dialog.close-unsaved.save');
export const CLOSE_UNSAVED_DISCARD = messageKey('dialog.close-unsaved.discard');
export const WORDS_NOT_WRITTEN_TITLE = messageKey('dialog.words-not-written.title');
export const WORDS_NOT_WRITTEN_QUESTION = messageKey('dialog.words-not-written.question');
export const WORDS_NOT_WRITTEN_KEEP = messageKey('dialog.words-not-written.keep');
export const WORDS_NOT_WRITTEN_DISCARD = messageKey('dialog.words-not-written.discard');
export const SAVE_PROBLEM_TITLE = messageKey('dialog.save-problem.title');
export const SAVE_WORK_INTACT = messageKey('dialog.save-problem.intact');
export const SAVE_REFUSED_CONTESTED = messageKey('dialog.save-problem.contested');
/** A copy's destination is the file of the document being copied (the owner, 2026-11-10). */
export const SAVE_REFUSED_ONTO_SOURCE = messageKey('dialog.save-problem.onto-source');
export const SAVE_REFUSED_REPLACED = messageKey('dialog.save-problem.replaced');
export const SAVE_REFUSED_TARGET_ABSENT = messageKey('dialog.save-problem.target-absent');
export const SAVE_REFUSED_UNREPRESENTABLE = messageKey('dialog.save-problem.unrepresentable');
export const SAVE_REFUSED_UNVERIFIABLE = messageKey('dialog.save-problem.unverifiable');
export const SAVE_WRITE_FAILED = messageKey('dialog.save-problem.write-failed');
/** Why a save to the document's own file was not written, when it can be told (cloud-4 7b). */
export const SAVE_WRITE_READ_ONLY = messageKey('dialog.save-problem.write-read-only');
export const SAVE_WRITE_HELD = messageKey('dialog.save-problem.write-held');
export const SAVE_WRITE_FOLDER_READ_ONLY = messageKey('dialog.save-problem.write-folder-read-only');
export const SAVE_WRITE_DISK_FULL = messageKey('dialog.save-problem.write-disk-full');
export const SAVE_LAYOUT_UNAVAILABLE = messageKey('dialog.save-problem.layout-unavailable');
export const SAVE_LAYOUT_FAILED = messageKey('dialog.save-problem.layout-failed');
export const SAVE_NO_TABLES = messageKey('dialog.save-problem.no-tables');
export const SAVE_NO_TABLES_NO_TEXT = messageKey('dialog.save-problem.no-tables-no-text');
export const SAVE_REVIEW_CHANGED = messageKey('dialog.save-problem.review-changed');
export const SAVE_PDFA_UNAVAILABLE = messageKey('dialog.save-problem.pdfa-unavailable');
export const SAVE_PDFA_FAILED = messageKey('dialog.save-problem.pdfa-failed');
export const SAVE_CURVES_UNAVAILABLE = messageKey('dialog.save-problem.curves-unavailable');
export const SAVE_CURVES_FAILED = messageKey('dialog.save-problem.curves-failed');
export const SAVE_OPTIMIZE_UNAVAILABLE = messageKey('dialog.save-problem.optimize-unavailable');
export const SAVE_OPTIMIZE_UNREADABLE = messageKey('dialog.save-problem.optimize-unreadable');
export const SAVE_OPTIMIZE_CHANGED = messageKey('dialog.save-problem.optimize-changed');
export const SAVE_PRINT_UNAVAILABLE = messageKey('dialog.save-problem.print-unavailable');
export const SAVE_PRINT_NO_PRINTER = messageKey('dialog.save-problem.print-no-printer');
export const SAVE_PRINT_FAILED = messageKey('dialog.save-problem.print-failed');
export const SAVE_EMAIL_UNAVAILABLE = messageKey('dialog.save-problem.email-unavailable');
export const SAVE_EMAIL_FAILED = messageKey('dialog.save-problem.email-failed');
export const PROBLEM_TITLE = messageKey('dialog.command-problem.title');
export const PROBLEM_NOT_OPEN = messageKey('dialog.command-problem.not-open');
export const PROBLEM_BUSY = messageKey('dialog.command-problem.busy');
export const PROBLEM_POISONED = messageKey('dialog.command-problem.poisoned');
export const PROBLEM_COMMAND_LOOPED = messageKey('dialog.command-problem.command-looped');
export const PROBLEM_COMMAND_LABEL = messageKey('dialog.command-problem.command-label');
export const PROBLEM_PROTECTION_NOT_REPRODUCIBLE = messageKey('dialog.command-problem.protection-not-reproducible');
export const PROBLEM_STALE_TARGET = messageKey('dialog.command-problem.stale-target');
export const PROBLEM_ENGINE_UNAVAILABLE = messageKey('dialog.command-problem.engine-unavailable');
export const PROBLEM_RASTER_TOO_LARGE = messageKey('dialog.command-problem.raster-too-large');
export const PROBLEM_NOT_COPYABLE = messageKey('dialog.command-problem.not-copyable');
export const PROBLEM_COMMENT_TOO_LONG = messageKey('dialog.command-problem.comment-too-long');
export const PROBLEM_COPY_ABSENT = messageKey('dialog.command-problem.copy-absent');
export const PROBLEM_COPY_AT_CAPACITY = messageKey('dialog.command-problem.copy-at-capacity');
export const PROBLEM_COPY_BUSY = messageKey('dialog.command-problem.copy-busy');
export const PROBLEM_COPY_DENIED = messageKey('dialog.command-problem.copy-denied');
export const PROBLEM_SERVICE_NO_KEY = messageKey('dialog.command-problem.service-no-key');
export const PROBLEM_SERVICE_UNAUTHORISED = messageKey('dialog.command-problem.service-unauthorised');
export const PROBLEM_SERVICE_ADDRESS = messageKey('dialog.command-problem.service-address');
export const PROBLEM_SERVICE_UNAVAILABLE = messageKey('dialog.command-problem.service-unavailable');
export const PROBLEM_SERVICE_REFUSED = messageKey('dialog.command-problem.service-refused');
export const COPY_ANNOTATIONS_TITLE = messageKey('command.annotate.copy-selection');
export const PASTE_ANNOTATIONS_TITLE = messageKey('command.annotate.paste');
export const PROBLEM_INTERNAL = messageKey('dialog.command-problem.internal');
export const PROBLEM_REFERENCE_LABEL = messageKey('dialog.command-problem.reference');
// AN EDIT PDFIUM REFUSED, one sentence per step (ADR-0169 Decision 5), and the password sentence for `open`.
export const EDIT_REFUSED_OPEN = messageKey('dialog.command-problem.edit-refused.open');
export const EDIT_REFUSED_PASSWORD = messageKey('dialog.command-problem.edit-refused.password');
export const EDIT_REFUSED_PAGE = messageKey('dialog.command-problem.edit-refused.page');
export const EDIT_REFUSED_OBJECT = messageKey('dialog.command-problem.edit-refused.object');
export const EDIT_REFUSED_SET_TEXT = messageKey('dialog.command-problem.edit-refused.set-text');
export const EDIT_REFUSED_MATRIX = messageKey('dialog.command-problem.edit-refused.matrix');
export const EDIT_REFUSED_GENERATE = messageKey('dialog.command-problem.edit-refused.generate');
export const EDIT_REFUSED_SAVE = messageKey('dialog.command-problem.edit-refused.save');
export const EDIT_REFUSED_READ_BACK = messageKey('dialog.command-problem.edit-refused.read-back');
export const EDIT_REFUSED_MOVED_TEXT = messageKey('dialog.command-problem.edit-refused.moved-text');
export const EDIT_REFUSED_CROPPED = messageKey('dialog.command-problem.edit-refused.cropped');
// A CHANGE TO A FORM FIELD THAT COULD NOT BE MADE, one sentence per reason (ADR-0193).
export const FIELD_EDIT_NOT_FOUND = messageKey('dialog.command-problem.field-edit.not-found');
export const FIELD_EDIT_NAME_TAKEN = messageKey('dialog.command-problem.field-edit.name-taken');
export const FIELD_EDIT_NAME_PARENT = messageKey('dialog.command-problem.field-edit.name-parent');
export const FIELD_EDIT_OPTIONS_COUNT = messageKey('dialog.command-problem.field-edit.options-count');
export const FIELD_EDIT_OPTIONS_DUPLICATE = messageKey('dialog.command-problem.field-edit.options-duplicate');
export const FIELD_EDIT_OPTIONS_RADIO_LABELS = messageKey('dialog.command-problem.field-edit.options-radio-labels');
export const FIELD_EDIT_DUPLICATE_RADIO = messageKey('dialog.command-problem.field-edit.duplicate-radio');
export const FIELD_EDIT_DUPLICATE_SIGNATURE = messageKey('dialog.command-problem.field-edit.duplicate-signature');
export const FIELD_EDIT_ENCRYPTED = messageKey('dialog.command-problem.field-edit.encrypted');
export const FIELD_EDIT_COMB_WITHOUT_LENGTH = messageKey('dialog.command-problem.field-edit.comb-without-length');
export const FIELD_EDIT_COMB_EXCLUDES = messageKey('dialog.command-problem.field-edit.comb-excludes');
export const FIELD_EDIT_FAMILY_KIND = messageKey('dialog.command-problem.field-edit.family-kind');
export const FIELD_EDIT_STYLE_KIND = messageKey('dialog.command-problem.field-edit.style-kind');
// CLOUD STORAGE (ADR-0091).
export const CLOUD_TITLE = messageKey('dialog.cloud.title');
export const CLOUD_COMMAND_TITLE = messageKey('command.cloud.storage');
export const SAVE_BACK_TITLE = messageKey('command.cloud.save-back');
export const CLOUD_OUTCOME_TITLE = messageKey('dialog.cloud-outcome.title');
export const CLOUD_SIGN_IN = messageKey('dialog.cloud.sign-in');
export const CLOUD_SIGN_OUT = messageKey('dialog.cloud.sign-out');
export const CLOUD_LIST = messageKey('dialog.cloud.list');
export const CLOUD_UPLOAD = messageKey('dialog.cloud.upload');
export const CLOUD_OPEN = messageKey('dialog.cloud.open');
export const CLOUD_OPEN_SHOWN = messageKey('dialog.cloud.open-shown');
export const CLOUD_DOWNLOADING_FILE = messageKey('surface.busy.cloud-downloading-file');
export const CLOUD_DOWNLOADING = messageKey('surface.busy.cloud-downloading');
export const CLOUD_FILES_LABEL = messageKey('dialog.cloud.files');
export const CLOUD_FILES_EMPTY = messageKey('dialog.cloud.files-empty');
export const CLOUD_GOOGLE_NOTE = messageKey('dialog.cloud.google-note');
export const CLOUD_NOTE_SIGNED_IN = messageKey('dialog.cloud.note.signed-in');
export const CLOUD_NOTE_SIGNED_OUT = messageKey('dialog.cloud.note.signed-out');
export const CLOUD_NOTE_UPLOADED = messageKey('dialog.cloud.note.uploaded');
/** A provider's one line under its name, by where it stands: what signing in gives, and what signed in offers. */
export const CLOUD_EXPLAIN_SIGNED_OUT = messageKey('dialog.cloud.explain.signed-out');
export const CLOUD_EXPLAIN_SIGNED_IN = messageKey('dialog.cloud.explain.signed-in');
export const SAVE_BACK_NOT_FROM_CLOUD = messageKey('dialog.cloud-outcome.not-from-cloud');
export const SAVE_BACK_SAVE_FAILED = messageKey('dialog.cloud-outcome.save-failed');
export const SAVE_BACK_KEPT_HERE = messageKey('dialog.cloud-outcome.kept-here');
export const CLOUD_PROVIDER_ONEDRIVE = messageKey('cloud.provider.onedrive');
export const CLOUD_PROVIDER_GOOGLE_DRIVE = messageKey('cloud.provider.google-drive');
export const CLOUD_STATE_NOT_CONFIGURED = messageKey('cloud.state.not-configured');
export const CLOUD_STATE_SIGNED_OUT = messageKey('cloud.state.signed-out');
export const CLOUD_STATE_SIGNED_IN = messageKey('cloud.state.signed-in');
export const CLOUD_PROBLEM_NOT_CONFIGURED = messageKey('cloud.problem.not-configured');
export const CLOUD_PROBLEM_SECRETS_UNAVAILABLE = messageKey('cloud.problem.secrets-unavailable');
export const CLOUD_PROBLEM_SIGN_IN_CANCELLED = messageKey('cloud.problem.sign-in-cancelled');
export const CLOUD_PROBLEM_SIGN_IN_TIMED_OUT = messageKey('cloud.problem.sign-in-timed-out');
export const CLOUD_PROBLEM_SIGN_IN_DENIED = messageKey('cloud.problem.sign-in-denied');
export const CLOUD_PROBLEM_SIGN_IN_UNAVAILABLE = messageKey('cloud.problem.sign-in-unavailable');
export const CLOUD_PROBLEM_UNAUTHORISED = messageKey('cloud.problem.unauthorised');
export const CLOUD_PROBLEM_UNREACHABLE = messageKey('cloud.problem.unreachable');
export const CLOUD_PROBLEM_REJECTED = messageKey('cloud.problem.rejected');
export const CLOUD_PROBLEM_UNEXPECTED_ANSWER = messageKey('cloud.problem.unexpected-answer');
export const CLOUD_PROBLEM_CHANGED_ELSEWHERE = messageKey('cloud.problem.changed-elsewhere');
export const CLOUD_PROBLEM_TOO_LARGE = messageKey('cloud.problem.too-large');
export const CLOUD_PROBLEM_NOT_A_PDF = messageKey('cloud.problem.not-a-pdf');
export const CLOUD_PROBLEM_NOTHING_PICKED = messageKey('cloud.problem.nothing-picked');
export const CLOUD_PROBLEM_FORBIDDEN = messageKey('cloud.problem.forbidden');
export const CLOUD_PROBLEM_READ_ONLY = messageKey('cloud.problem.read-only');
export const CLOUD_VIEW_ONLY_TITLE = messageKey('dialog.cloud-view-only.title');
export const OUT_OF_MEMORY_TITLE = messageKey('dialog.out-of-memory.title');
export const OUT_OF_MEMORY_OTHERS = messageKey('dialog.out-of-memory.others');
export const OUT_OF_MEMORY_OWN = messageKey('dialog.out-of-memory.own');
export const OUT_OF_MEMORY_TRY_AGAIN = messageKey('dialog.out-of-memory.try-again');
export const CLOUD_VIEW_ONLY_OPENED = messageKey('dialog.cloud-view-only.opened');
export const CLOUD_VIEW_ONLY_READ_ONLY = messageKey('dialog.cloud-view-only.read-only');
export const CLOUD_VIEW_ONLY_FORBIDDEN = messageKey('dialog.cloud-view-only.forbidden');
export const CLOUD_VIEW_ONLY_SAVE_COPY = messageKey('dialog.cloud-view-only.save-copy');
export const TOAST_CLOUD_COPY_SAVED = messageKey('toast.cloud-copy-saved');
export const CLOUD_PICK = messageKey('dialog.cloud.pick');
export const CLOUD_CHOOSING = messageKey('surface.busy.cloud-choosing');
/** Each provider's name. `satisfies` makes a third provider a compile error until it has one. */
export const CLOUD_PROVIDER_NAMES = {
  onedrive: CLOUD_PROVIDER_ONEDRIVE,
  'google-drive': CLOUD_PROVIDER_GOOGLE_DRIVE,
} as const satisfies Record<CloudProviderId, MessageKey>;
export const CLOUD_STATE_NAMES = {
  'not-configured': CLOUD_STATE_NOT_CONFIGURED,
  'signed-out': CLOUD_STATE_SIGNED_OUT,
  'signed-in': CLOUD_STATE_SIGNED_IN,
} as const satisfies Record<CloudState, MessageKey>;
/** Each refusal in a person's words — exhaustive over the contract's list. */
export const CLOUD_PROBLEMS = {
  'not-configured': CLOUD_PROBLEM_NOT_CONFIGURED,
  'secrets-unavailable': CLOUD_PROBLEM_SECRETS_UNAVAILABLE,
  'sign-in-cancelled': CLOUD_PROBLEM_SIGN_IN_CANCELLED,
  'sign-in-timed-out': CLOUD_PROBLEM_SIGN_IN_TIMED_OUT,
  'sign-in-denied': CLOUD_PROBLEM_SIGN_IN_DENIED,
  'sign-in-unavailable': CLOUD_PROBLEM_SIGN_IN_UNAVAILABLE,
  unauthorised: CLOUD_PROBLEM_UNAUTHORISED,
  forbidden: CLOUD_PROBLEM_FORBIDDEN,
  'read-only': CLOUD_PROBLEM_READ_ONLY,
  unreachable: CLOUD_PROBLEM_UNREACHABLE,
  rejected: CLOUD_PROBLEM_REJECTED,
  'unexpected-answer': CLOUD_PROBLEM_UNEXPECTED_ANSWER,
  'changed-elsewhere': CLOUD_PROBLEM_CHANGED_ELSEWHERE,
  'too-large': CLOUD_PROBLEM_TOO_LARGE,
  'not-a-pdf': CLOUD_PROBLEM_NOT_A_PDF,
  'nothing-picked': CLOUD_PROBLEM_NOTHING_PICKED,
} as const satisfies Record<CloudRefusal, MessageKey>;

/**
 * The catalogue itself.
 *
 * A `Record<MessageKey, string>` rather than a plain object literal keyed by
 * string, so a key that is not minted cannot be added — the completeness check
 * this file eventually owes is *"every registered key has an entry"*, and that
 * check is only worth writing once both sides are the same type.
 */
export const EN: Readonly<Record<MessageKey, string>> = {
  [OPEN_DOCUMENT_TITLE]: 'Open PDF…',
  [CLOSE_LABEL]: 'Close',
  [DIALOG_CANCEL]: 'Cancel',
  [DIALOG_OK]: 'OK',
  [THEME_TITLE]: 'Theme',
  // v5-10's Appearance rows. *Also on when Windows asks* is true of the build: `applyMotion` reads both.
  [REDUCE_MOTION_TITLE]: 'Reduce motion',
  [REDUCE_MOTION_DESCRIPTION]:
    'Turns off the transitions and animations in the interface. Also on whenever Windows asks for reduced motion.',
  [THUMBNAIL_SIZE_TITLE]: 'Thumbnail size',
  [THUMBNAIL_SIZE_DESCRIPTION]: 'How large the page pictures in the Pages panel are drawn.',
  [THUMBNAIL_SIZE_OPTION_TITLES.small]: 'Small',
  [THUMBNAIL_SIZE_OPTION_TITLES.medium]: 'Medium',
  [THUMBNAIL_SIZE_OPTION_TITLES.large]: 'Large',
  // THE CHORD IS A VALUE, read off the shortcut map, as the start screen's F1 hint's is.
  [FOCUS_HINT]: 'Focus mode · {chord} to return',
  [ORGANIZE_GRID_SIZE_TITLE]: 'Page view',
  [ORGANIZE_GRID_SIZE_OPTION_TITLES.thumbnail]: 'Thumbnail',
  [ORGANIZE_GRID_SIZE_OPTION_TITLES['full-page']]: 'Full page',
  [ORGANIZE_GRID_LABEL]: 'Pages to organize',
  [ORGANIZE_GRID_COUNT]: '{count, plural, one {# page} other {# pages}}',
  [ORGANIZE_GRID_SELECTED]: '{count} selected',
  // v5-09's own line: what a person can do here, in the order the design says it, one tip per message.
  [ORGANIZE_GRID_HINT_REORDER]: 'Drag to reorder',
  [ORGANIZE_GRID_HINT_SELECT]: 'Ctrl+click to select several',
  [ORGANIZE_GRID_HINT_DELETE]: 'Delete asks to remove',
  [ORGANIZE_GRID_HINT_OPEN]: 'Enter opens',
  [AUTOSAVE_TITLE]: 'Save automatically',
  [AUTOSAVE_DESCRIPTION]:
    'Saves each document with unsaved changes to its own file on a timer. Off unless you turn it on, because a save replaces the file.',
  [CONFIRM_REDACTION_TITLE]: 'Confirm before redacting',
  [SMALLER_COPY_SIZE_TITLE]: 'The size last asked of a smaller copy',
  [BACKUP_COPIES_TITLE]: 'Backup copies to keep',
  [WARN_SIGNATURE_BREAK_TITLE]: 'Warn before a change breaks a signature',
  [WARN_SIGNATURE_BREAK_DESCRIPTION]:
    'Asks first when a change or a save would make a digital signature stop verifying, such as a redaction, a flatten, a new password or an edit to the text, and offers to make the change on a copy. Other changes keep signatures.',
  [SIGNATURE_BREAK_TITLE]: 'This save will break signatures',
  [SIGNATURE_BREAK_EXPLAINS]:
    '{count, plural, one {This document is digitally signed.} other {This document carries # digital signatures.}} Saving it now rewrites the whole file, so {count, plural, one {the signature} other {the signatures}} will no longer verify. Close this window to keep {count, plural, one {it} other {them}}: your changes stay open and unsaved.',
  [SIGNATURE_BREAK_APPLY]: 'Save anyway',
  [OCR_AGAIN_TITLE]: 'Pages already recognised',
  [OCR_AGAIN_EXPLAINS]:
    '{count, plural, one {Monstera has already recognised the text on one page} other {Monstera has already recognised the text on # pages}}. Reading again replaces what it found before.',
  [OCR_AGAIN_FRESH]: '{count, plural, one {One scanned page has not been read yet} other {# scanned pages have not been read yet}}.',
  [OCR_AGAIN_EARLIER]:
    'Some of it is Hebrew or Arabic that an earlier version of Monstera wrote backwards, so it cannot be found by searching. Reading those pages again puts it right.',
  [OCR_AGAIN_ALL]: 'Read all again',
  [OCR_AGAIN_NEW]: 'Only new pages',
  // SAID ONCE FOR A DOCUMENT, and it stays until it is dismissed: nothing on the page shows the fault, only a search that
  // finds nothing.
  [TOAST_EARLIER_LAYER]:
    'The Hebrew or Arabic text of this scan was recognised by an earlier version of Monstera and cannot be searched correctly. Recognise it again to put it right.',
  [TOAST_EARLIER_LAYER_READ]: 'Recognise again…',
  [SIGN_AGAIN_TITLE]: 'This document is already signed',
  [SIGN_AGAIN_EXPLAINS]:
    '{count, plural, =0 {This document already carries a signature.} one {This document already carries 1 digital signature.} other {This document already carries # digital signatures.}} Your signature will be added after {count, plural, =0 {it} one {it} other {them}}. {count, plural, =0 {The earlier signature stays} one {The earlier signature stays} other {The earlier signatures stay}} valid, because nothing in the document is changed.',
  [SIGN_AGAIN_UNREADABLE]: 'One signature in this document could not be read, so Monstera cannot say whether it stays valid.',
  [SIGN_AGAIN_CONTINUE]: 'Continue',
  [SIGNED_EDIT_TITLE]: 'This change will break signatures',
  [APPEND_REFUSED_TITLE]: 'Your changes could not be added after the signature',
  [APPEND_REFUSED_EXPLAINS]:
    'This document is digitally signed, so Monstera adds your changes after the signed part to keep the signature. This file could not take them that way without being damaged, so nothing was saved and the file is as it was.',
  [APPEND_REFUSED_WHOLE_BREAKS]:
    'Saving the whole document instead keeps your changes, and its signatures will no longer verify. A copy leaves this file and its signatures as they are.',
  [APPEND_REFUSED_COPY]: 'Save a copy…',
  [APPEND_REFUSED_ANYWAY]: 'Save anyway',
  [SIGNED_EDIT_EXPLAINS]:
    'This document is digitally signed. This change rewrites the whole file, so its signatures will no longer verify. Work on a copy to keep the signed document exactly as it is: the copy is saved where you choose and opens with this change made.',
  [SIGNED_EDIT_COPY]: 'Work on a copy',
  [SIGNED_EDIT_THIS]: 'Change this document',
  [CERTIFIED_NO_CHANGES]: 'This document is certified, and its certifier allows no changes to it. Nothing was changed.',
  [CERTIFIED_FORM_FILL]:
    'This document is certified, and its certifier allows only filling in its form and signing it. Nothing was changed.',
  [CERTIFIED_FORM_FILL_AND_ANNOTATE]:
    'This document is certified, and its certifier allows only filling in its form, signing it and adding comments. Nothing was changed.',
  [CERTIFIED_BY_LABEL]: 'Certified by',
  [CERTIFIED_EDIT_TITLE]: 'This document is certified',
  [CERTIFICATION_LINE_NO_CHANGES]:
    '{named, select, yes {Certified by {signer}, who allows no changes to it.} other {Certified. Its certifier allows no changes to it.}}',
  [CERTIFICATION_LINE_FORM_FILL]:
    '{named, select, yes {Certified by {signer}, who allows only filling in its forms and signing it.} other {Certified. Its certifier allows only filling in its forms and signing it.}}',
  [CERTIFICATION_LINE_FORM_FILL_AND_ANNOTATE]:
    '{named, select, yes {Certified by {signer}, who allows only filling in its forms, signing it and adding comments.} other {Certified. Its certifier allows only filling in its forms, signing it and adding comments.}}',
  [CERTIFICATION_LINE_COPY]:
    '{named, select, yes {This copy is not certified. The original, certified by {signer}, is unchanged.} other {This copy is not certified. The certified original is unchanged.}}',
  [CERTIFIED_EDIT_EXPLAINS]:
    'Work on a copy to make this change. The copy is saved where you choose and opens with the change made. It is a new document and no longer carries the certification, and this document stays exactly as it was certified.',
  [SAVE_TOO_DEEP_TITLE]: 'This file can’t be saved',
  [SAVE_TOO_DEEP_EXPLAINS]:
    'This PDF is built in a way that is too deeply nested for Monstera to save. Nothing was written, and your file and your changes are as they were.',
  [SAVE_TOO_DEEP_BOOKMARKS]:
    'Its bookmarks are the cause: they form one very long chain. Monstera can save a copy of the document without its bookmarks. This document keeps them.',
  [SAVE_TOO_DEEP_COPY]: 'Save a copy without bookmarks',
  [SAVE_TOO_DEEP_STILL]: 'Even without its bookmarks, this file is too deeply nested to save. Nothing was written.',
  [KEPT_BACKUPS_TITLE]: 'Some older copies were kept',
  [KEPT_BACKUPS_EXPLAINS]:
    'Monstera permanently deleted the older copies it made, because they held what you removed. {count, plural, one {This file beside the document is named like a backup, but Monstera did not make it, so it was kept. It may still hold what you removed. Delete it yourself if you do not need it:} other {These files beside the document are named like backups, but Monstera did not make them, so they were kept. They may still hold what you removed. Delete them yourself if you do not need them:}}',
  [HELD_COPIES_TITLE]: 'An older copy still holds what you removed',
  [HELD_COPIES_EXPLAINS]:
    'The document is saved. {count, plural, one {This older copy beside it still holds what you removed. Monstera could not delete it, because another program has it open:} other {These older copies beside it still hold what you removed. Monstera could not delete them, because another program has them open:}}',
  [HELD_COPIES_STILL]:
    '{count, plural, one {The copy is still open in another program, so it could not be deleted. Close it there, then try again:} other {The copies are still open in another program, so they could not be deleted. Close them there, then try again:}}',
  [HELD_COPIES_DELETE]: 'Delete now',
  [TOAST_HELD_COPIES_DELETED]: 'Deleted permanently. No older copy beside the document holds what you removed.',
  [TOAST_SAVED_CLEARED]: 'Saved. Older copies that held what you removed were deleted permanently, and undo cannot go back past this save.',
  [TOAST_SAVED_CLEARED_BACKUPS]: 'Saved. Older copies that held what you removed were deleted permanently.',
  [BACKUP_COPIES_DESCRIPTION]:
    'Each save keeps the version it replaces in Monstera’s own folder, never beside your file, newest first. File › Restore a previous version lists them. Choosing fewer removes the extra copies at the next save. At least one is kept, except by a save after a redaction or Sanitize, which keeps none.',
  [BACKUP_COPIES_OPTION_TITLES.one]: '1',
  [BACKUP_COPIES_OPTION_TITLES.three]: '3',
  [BACKUP_COPIES_OPTION_TITLES.five]: '5',
  [BACKUP_COPIES_OPTION_TITLES.ten]: '10',
  [CONFIRM_REDACTION_DESCRIPTION]:
    'Shows what Apply redactions will remove before it removes it. Turned off, it removes every marked part of the document straight away, with a solid cover, and removes the document title and bookmarks too. Undo still works until you close the document.',
  [STARTING_ZOOM_TITLE]: 'Starting zoom',
  [STARTING_ZOOM_DESCRIPTION]: 'How large a document is shown when you open it. You can still zoom each one as you read.',
  [STARTING_ZOOM_OPTION_TITLES['fit-width']]: 'Fit width',
  [STARTING_ZOOM_OPTION_TITLES['fit-page']]: 'Fit page',
  [STARTING_ZOOM_OPTION_TITLES['50pct']]: '50%',
  [STARTING_ZOOM_OPTION_TITLES['75pct']]: '75%',
  [STARTING_ZOOM_OPTION_TITLES['100pct']]: '100%',
  [STARTING_ZOOM_OPTION_TITLES['125pct']]: '125%',
  [STARTING_ZOOM_OPTION_TITLES['150pct']]: '150%',
  [STARTING_ZOOM_OPTION_TITLES['200pct']]: '200%',
  [STARTING_ZOOM_OPTION_TITLES['300pct']]: '300%',
  [STARTING_ZOOM_OPTION_TITLES['400pct']]: '400%',
  [ZOOM_STEP_TITLE]: 'Zoom step',
  [ZOOM_STEP_DESCRIPTION]: 'How far zoom in and zoom out move each time, from the buttons, the keys or Ctrl and the mouse wheel.',
  [ZOOM_STEP_OPTION_TITLES.ladder]: 'Standard steps (50, 75, 100, 125, 150, 200, 300, 400%)',
  [ZOOM_STEP_OPTION_TITLES['10pct']]: 'By 10%',
  [ZOOM_STEP_OPTION_TITLES['25pct']]: 'By 25%',
  [AUTOSAVE_OPTION_TITLES.off]: 'Off',
  [AUTOSAVE_OPTION_TITLES['1min']]: 'Every minute',
  [AUTOSAVE_OPTION_TITLES['2min']]: 'Every 2 minutes',
  [AUTOSAVE_OPTION_TITLES['5min']]: 'Every 5 minutes',
  [AUTOSAVE_OPTION_TITLES['10min']]: 'Every 10 minutes',
  [AUTOSAVE_OPTION_TITLES['30min']]: 'Every 30 minutes',
  [SETTINGS_SAVING_NOTE]: 'When Monstera writes your documents to their files.',
  [LAYOUT_MODE_TITLE]: 'Layout',
  [RIBBON_SECTION_TITLE]: 'Ribbon section',
  [LAYOUT_MODE_RIBBON]: 'Ribbon',
  [LAYOUT_MODE_STUDIO]: 'Studio',
  [LAYOUT_MODE_FOCUS]: 'Focus',
  [LAYOUT_RIBBON_COMMAND_TITLE]: 'Ribbon layout',
  [LAYOUT_STUDIO_COMMAND_TITLE]: 'Studio layout',
  [LAYOUT_FOCUS_COMMAND_TITLE]: 'Focus layout',
  [LEAVE_FOCUS_COMMAND_TITLE]: 'Leave Focus',
  [ABOUT_TITLE]: 'About Monstera',
  [ABOUT_COMMAND_TITLE]: 'About',
  [DONATE_TITLE]: 'Thank you for supporting Monstera.',
  [DONATE_COMMAND_TITLE]: 'Donate',
  // v5-01's second button beside Donate, word for word.
  [RATE_US_COMMAND_TITLE]: 'Rate Us',
  // THE REVIEW NOTE (ADR-0299): the owner's words of 2026-12-19. It offers nothing in return and names no number of stars.
  [REVIEW_PROMPT_MESSAGE]:
    'Monstera is free. If it helps you, a short review in the Microsoft Store helps other people find it.',
  [REVIEW_PROMPT_RATE]: 'Rate now',
  [REVIEW_PROMPT_REVIEWED]: 'I’ve already reviewed',
  [REVIEW_PROMPT_LATER]: 'Later',
  [REVIEW_PROMPT_NEVER]: 'Don’t ask again',
  [REVIEW_POSTED_MESSAGE]: 'Did you post your review?',
  [REVIEW_POSTED_YES]: 'Yes',
  [REVIEW_POSTED_AGAIN]: 'Open the Store again',
  [REVIEW_THANKS]: 'Thank you! We won’t ask again.',
  [REVIEW_STORE_NOT_OPENED]: 'The Microsoft Store’s review page did not open.',
  [REVIEW_PROMPTS_SETTING_TITLE]: 'Ask me to rate Monstera',
  [REVIEW_PROMPTS_SETTING_DESCRIPTION]:
    'About twice a week, a note at the bottom of the window asks for a Microsoft Store review, until you answer it.',
  // A THANK-YOU AND AN INVITATION, in a person's words: the owner's order of 2026-10-07 replaced the licence and the
  // account of where the money goes, which read as rules. The page still opens in the browser, which does the payment.
  // THE OWNER'S OWN WORDS, 2026-10-08: each dialog's title is its thank-you, the body is one paragraph, and the last line
  // says what the primary button does.
  [DONATE_ONGOING]:
    'Monstera is an ongoing project, and we are committed to keeping it free and available to everyone. Your support helps us continue improving the software, developing new features, maintaining the project, and making Monstera available to more people. You can make a one-time donation or choose a recurring monthly donation to provide ongoing support.',
  [DONATE_CLICK]: 'Click Donate Now to visit our donation page.',
  [DONATE_OPEN]: 'Donate Now',
  [DONATE_LATER]: 'Donate Later',
  [RATE_US_TITLE]: 'Thank you for choosing Monstera.',
  [RATE_US_INVITE]:
    'If you have a moment, we would appreciate your feedback. A rating or review in the Microsoft Store helps us understand what you think of Monstera and helps others discover the project.',
  [RATE_US_CLICK]: 'Click Go to Microsoft Store to leave a rating or review.',
  [RATE_US_OPEN]: 'Go to Microsoft Store',
  [RATE_US_LATER]: 'Not Now',
  // "Reveal" and not "Open": the command shows the folder in the file manager,
  // and a name promising to open a log would be a name that fails the moment
  // there are five rotated files and no one of them is *the* log.
  [REVEAL_LOG_TITLE]: 'Reveal diagnostics log',
  [ABOUT_VERSION_LABEL]: 'Version',
  [ABOUT_CHANNEL_LABEL]: 'Install channel',
  [ABOUT_CHANNEL_STORE]: 'Microsoft Store',
  [ABOUT_CHANNEL_WEB]: 'Download from monsterapdf.com',
  [ABOUT_CHANNEL_DEVELOPMENT]: 'Development build',
  [ABOUT_WHAT]: 'Monstera is a PDF editor for Windows.',
  [ABOUT_LICENCE]:
    'Monstera is free software under the GNU Affero General Public License, version 3 or later. You can read and build its source code.',
  [COMPONENTS_TITLE]: 'Components',
  [COMPONENTS_COMMAND_TITLE]: 'Components',
  // ADR-0122: status only. Every component is installed with the app, and nothing is downloaded.
  [COMPONENTS_INTRO]:
    'The tools Monstera uses to read, convert and recognise documents. All of them are installed with Monstera, and none is downloaded.',
  [COMPONENTS_NAME]: 'Component',
  [COMPONENTS_VERSION]: 'Version',
  [COMPONENTS_STATE]: 'State',
  [COMPONENTS_PRESENT]: 'Installed',
  [COMPONENTS_VERIFIED]: 'Verified',
  [COMPONENTS_ABSENT]: 'Not in this build',
  [COMPONENTS_CHANGED]: 'Changed',
  [COMPONENTS_CHANGED_DETAIL]: '{missing} missing, {altered} altered, {extra} unexpected',
  [COMPONENTS_CANNOT_START]: 'Could not start',
  [COMPONENTS_VERIFY]: 'Verify files',
  // EACH NO LONGER THAN IT WAS BEFORE "could not start" joined it: the dialog's tallest state fits a 760 by 560 window
  // with nothing to scroll (renderedScreen.pw.ts, the owner's R4), and a longer sentence wrapped to a line it has not got.
  [COMPONENTS_VERIFIED_NOTE]: 'Every file was checked against this build’s own list, and each part was started.',
  [COMPONENTS_REPAIR]: 'Changed or did not start? Repair or reinstall Monstera in Windows Settings, Apps, Installed apps.',
  [ABOUT_SOURCE]: 'Source code',
  [ABOUT_LICENCES]: 'Third-party licences',
  // "Rotate page" and not "Rotate": the command rotates the page on screen, and
  // a name that promised the document would be a name the behaviour contradicts
  // the moment there is a second page.
  // THE DEGREES ARE IN THE NAME for two of the three and not the first, and
  // that is the existing label kept rather than a scheme half-applied: "Rotate
  // page" has been on the toolbar and in three test cases since Stage 1, and
  // renaming it to "Rotate page 90°" would be a rename with no reader asking
  // for it. The two new ones say their angle because without it they are three
  // controls a person cannot tell apart.
  [ROTATE_PAGE_TITLE]: 'Rotate page',
  [ROTATE_PAGE_180_TITLE]: 'Rotate page 180°',
  [ROTATE_PAGE_270_TITLE]: 'Rotate page 270°',
  // "Blank page" rather than "Insert page": what a person is adding is the
  // noun, and *insert* alone leaves them asking what.
  // THE ELLIPSIS, because a dialog asks how many and where (O3).
  [INSERT_BLANK_PAGE_TITLE]: 'Insert blank pages…',
  [DUPLICATE_PAGE_TITLE]: 'Duplicate page',
  // NAMES WHAT GOES, not the verb alone. *Delete* beside three *Rotate page*
  // controls reads as a mode rather than an action on the page being looked at,
  // and this is the one control in the toolbar that removes something.
  [DELETE_PAGE_TITLE]: 'Delete page',
  [FIND_TITLE]: 'Find',
  [ZOOM_IN_TITLE]: 'Zoom in',
  [ZOOM_OUT_TITLE]: 'Zoom out',
  [FIT_WIDTH_TITLE]: 'Fit width',
  [FIT_PAGE_TITLE]: 'Fit page',
  [DARK_PAGE_TITLE]: 'Dim pages',
  [LOUPE_TITLE]: 'Loupe',
  [SPLIT_VIEW_TITLE]: 'Split view',
  // NAMES WHICH PANE IT IS. Two scrollable regions with the same accessible
  // name are two regions a screen-reader user cannot tell apart, and the second
  // one is the whole point of the feature.
  [SPLIT_SECOND_LABEL]: 'Second view of this document',
  [SPLIT_TITLE]: 'Split View',
  [SPLIT_LEFT_PAGE]: 'Left page:',
  [SPLIT_RIGHT_PAGE]: 'Right page:',
  [SPLIT_OF]: 'of {count}',
  [SPLIT_BOTH]: 'Both',
  // THE NAME CARRIES THE WORD ON THE BUTTON (WCAG 2.5.3), and the direction the arrow shows, so the two read apart.
  [SPLIT_BOTH_BACK]: 'Both back one page',
  [SPLIT_BOTH_FORWARD]: 'Both forward one page',
  [SPLIT_CLOSE]: 'Close split view',
  [SPLIT_HALF_PAGE]: 'Page {page}',
  [SIDE_TITLE]: 'Side by Side',
  [SIDE_SUBTITLE]: 'Compare two open documents',
  [SIDE_PICK_SECOND]: 'Choose a second document on the right, or open another PDF, to compare',
  [SIDE_CLOSE]: 'Close Side by Side',
  [SIDE_CLOSE_TEXT]: 'Close',
  [SIDE_LEFT]: 'Left',
  [SIDE_RIGHT]: 'Right',
  [SIDE_DOCUMENT]: '{side} document',
  [SIDE_HALF_LABEL]: '{side}: {name}',
  [SIDE_OPEN]: 'Open another PDF…',
  [SIDE_ZOOM_OUT]: 'Zoom out',
  [SIDE_ZOOM_IN]: 'Zoom in',
  [SIDE_ZOOM]: '{percent}%',
  [SIDE_FIT_WIDTH]: 'Fit width',
  [SIDE_FIT_PAGE]: 'Fit page',
  [SIDE_COMPARE]: 'Compare',
  [SIDE_COMPARING]: 'Comparing… {done} of {total}',
  [SIDE_STOP]: 'Stop',
  [SIDE_DIFFERENCES]: 'Differences',
  [SIDE_DIFFERENCES_CLOSE]: 'Close Differences',
  [SIDE_COUNT]: '{count, plural, one {# difference} other {# differences}}',
  [SIDE_NONE]: 'No differences found.',
  [SIDE_WHAT]:
    'Pages are matched by what is on them. Each matched pair is then compared for text, layout, notes and pictures. A page only the left document has is “Page removed”, and a page only the right has is “Page added”.',
  [SIDE_NO_COMMON]: 'These documents have no pages in common. They look like different documents.',
  [SIDE_MORE]: 'There are more differences than can be listed. Only the first {count} are shown.',
  [SIDE_CLIPPED]:
    '{count, plural, one {One page has more text than can be compared at once, so part of its text was not compared.} other {# pages have more text than can be compared at once, so part of their text was not compared.}}',
  [SIDE_REFUSED]: 'The documents could not be compared. One of them may be busy or no longer open.',
  [SIDE_MOVED]: 'A document changed while it was being compared. Compare again to see its differences.',
  [SIDE_FAILED]: 'A page could not be drawn, so the comparison stopped. Nothing was changed in either document.',
  [SIDE_ROW_TEXT]: 'Text changed',
  [SIDE_ROW_LAYOUT]: 'Moved',
  [SIDE_ROW_PAGE_SIZE]: 'Page size changed',
  [SIDE_ROW_ANNOTATION_ADDED]: 'Annotation added',
  [SIDE_ROW_ANNOTATION_REMOVED]: 'Annotation removed',
  [SIDE_ROW_ANNOTATION_CHANGED]: 'Annotation changed',
  [SIDE_ROW_GRAPHICS]: 'Picture changed',
  [SIDE_ROW_INSERTED]: 'Page added',
  [SIDE_ROW_REMOVED]: 'Page removed',
  [SIDE_ROW_REPLACED]: '“{removed}” → “{inserted}”',
  [SIDE_ROW_DELETED_TEXT]: 'Removed “{text}”',
  [SIDE_ROW_ADDED_TEXT]: 'Added “{text}”',
  [SIDE_ROW_PAGES]: 'Left page {left} · Right page {right}',
  [SIDE_ROW_LEFT]: 'Left page {page}',
  [SIDE_ROW_RIGHT]: 'Right page {page}',
  [RULERS_TITLE]: 'Show rulers',
  [GRID_TITLE]: 'Show grid',
  [RECTANGLE_TOOL_TITLE]: 'Rectangle',
  // ELLIPSE, not *circle*, although `/Subtype /Circle` is what the file says.
  // The format's name is a term of art and the control's is what a person
  // drags — and a control called Circle that draws an oval is a control that
  // did something else.
  [ELLIPSE_TOOL_TITLE]: 'Ellipse',
  [LINE_TOOL_TITLE]: 'Line',
  [ARROW_TOOL_TITLE]: 'Arrow',
  // WHAT THE CONTROL DOES, not what the format calls it. `/Ink` is the
  // subtype; a person drawing with it is drawing freehand, and every
  // application this one replaces labels it so.
  [INK_TOOL_TITLE]: 'Freehand',
  // MARK, and the word is load-bearing. This control removes nothing — burning
  // a redaction in is a different command with a different save mode — and a
  // label reading "Redact" would promise the removal to the one person who
  // most needs to know it has not happened yet.
  [REDACT_TOOL_TITLE]: 'Mark an area for redaction',
  [REDACT_TEXT_TOOL_TITLE]: 'Mark text for redaction',
  // NAMES THE PAGE, because a scroller shows several and each carries its own
  // drawing surface. Two surfaces with the same accessible name are two a
  // screen-reader user cannot tell apart, which is `SPLIT_SECOND_LABEL`'s
  // argument on a list rather than a pair.
  [ANNOTATION_SURFACE_LABEL]: 'Draw on page {page}',
  [WORD_COUNT_COMMAND_TITLE]: 'Word count',
  [WORD_COUNT_TITLE]: 'Word count',
  [WORD_COUNT_WORDS_LABEL]: 'Words',
  [WORD_COUNT_CHARACTERS_LABEL]: 'Characters (with spaces)',
  [WORD_COUNT_CHARACTERS_TIGHT_LABEL]: 'Characters (no spaces)',
  [WORD_COUNT_PAGES_LABEL]: 'Pages',
  [WORD_COUNT_LINES_LABEL]: 'Lines',
  [WORD_COUNT_CJK_LABEL]: 'CJK characters',
  // SAYS THE FIGURES ARE SHORT, in the sentence rather than in a colour: a
  // total smaller than the document is indistinguishable from a correct total
  // for a shorter one, and a reader quoting it has no way to tell.
  [WORD_COUNT_PARTIAL]:
    'Counted {counted} of {total, plural, one {# page} other {# pages}} — these totals are incomplete.',
  [PAGE_STRUCTURE_COMMAND_TITLE]: 'Reading order',
  [PAGE_STRUCTURE_PAGE]: 'Items on page {page}, in the order a screen reader reads them.',
  [PAGE_STRUCTURE_UNTAGGED]: 'This page has no tags, so a screen reader has no reading order to follow here.',
  [PAGE_STRUCTURE_LINES]: '{count, plural, one {# line of text} other {# lines of text}}',
  [PAGE_STRUCTURE_UNTAGGED_LINES]:
    '{count, plural, one {One line of text is not in any tag, so a screen reader may skip it.} other {# lines of text are not in any tag, so a screen reader may skip them.}}',
  [PAGE_STRUCTURE_IMAGES]:
    '{count, plural, one {One image on this page.} other {# images on this page.}}',
  // A LIST THAT STOPS EARLY SAYS SO: a page shown tagged that far reads as a
  // page tagged that far.
  [PAGE_STRUCTURE_TRUNCATED]: 'This page has more items than can be shown here, so the list stops early.',
  [PAGE_STRUCTURE_REFUSED]:
    'The reading order of page {page} could not be read. The document may be busy or no longer open.',
  [SPELL_CHECK_COMMAND_TITLE]: 'Spell check',
  // NAMES THE PAGE, because the command acts on the one in front of the reader
  // and the ribbon has no other way to say so. "Replace text" alone reads as
  // find-and-replace, which is a different row and a different scope.
  [SPELL_CHECK_LANGUAGE_EN]: 'English',
  [CONTEXT_PANEL_TAB_SPELLING]: 'Spelling',
  [SPELLING_INTRO]: 'Goes through the document a word at a time and shows each word it does not recognise on the page.',
  [SPELLING_START]: 'Check spelling',
  [SPELLING_LANGUAGE]: 'Checked against {language}',
  [SPELLING_READING]: 'Checking page {checked} of {count}',
  [SPELLING_STOP]: 'Stop',
  [SPELLING_UNAVAILABLE]: 'The spelling dictionary could not be loaded, so nothing was checked.',
  [SPELLING_REFUSED]: 'Something went wrong in Monstera, so the spelling was not checked. Try again.',
  // SAID OUT LOUD. A panel that showed nothing is indistinguishable from a check that never ran, and *found nothing*
  // is the answer a reader was hoping for, which is exactly when it needs stating rather than implying.
  [SPELLING_CLEAN]: 'No misspellings found.',
  [SPELLING_DONE]:
    '{replaced, plural, =0 {Spelling checked. No words were changed.} one {Spelling checked. One word was changed.} other {Spelling checked. # words were changed.}}',
  [SPELLING_AGAIN]: 'Check again',
  [SPELLING_PROGRESS]: 'Word {position} of {total}',
  [SPELLING_FINISHED]: 'No more misspellings',
  [SPELLING_CLEAN_TITLE]: 'No misspellings',
  [SPELLING_EMPTY_TITLE]: 'Check spelling',
  [SPELLING_SUGGESTIONS_HEADING]: 'Suggestions',
  [SPELLING_WORD]: 'Not in the dictionary',
  [SPELLING_WHERE_TEXT]: 'Page {page}',
  [SPELLING_WHERE_COMMENT]: 'A comment on page {page}',
  [SPELLING_WHERE_FIELD]: 'The field “{name}” on page {page}',
  [SPELLING_SUGGESTIONS]: 'Suggestions',
  [SPELLING_NO_SUGGESTIONS]: 'No suggestions',
  [SPELLING_CHANGE_TO]: 'Change to',
  [SPELLING_REPLACE]: 'Replace',
  [SPELLING_REPLACE_ALL]: 'Replace all',
  [SPELLING_IGNORE]: 'Ignore',
  [SPELLING_IGNORE_ALL]: 'Ignore all',
  [SPELLING_ADD]: 'Add to dictionary',
  [SPELLING_ALSO]: 'Also check',
  [SPELLING_OPTION_COMMENTS]: 'Comments',
  [SPELLING_OPTION_FIELDS]: 'Form fields',
  [SPELLING_CHANGED]: 'Nothing was changed: this text changed after it was checked. It has been read again.',
  [SPELLING_NOT_SHOWN]: 'Nothing was changed: the page was not on screen yet. It is now, so choose Replace again.',
  [SPELLING_DICTIONARY_FULL]: 'Your dictionary is full, so this word was not added.',
  [SPELLING_WORD_TOO_LONG]: 'This word is too long for your dictionary, so it was not added.',
  [SPELLING_COMMENTS_TITLE]: 'Check the spelling of comments',
  [SPELLING_FIELDS_TITLE]: 'Check the spelling of form fields',
  // NAMES WHAT IT PRODUCES, not the technique. *OCR* is the name of the thing in
  // the ribbon group, where a reader who knows the word will look for it; the
  // command says what happens to their document.
  [CONVERT_SCAN_COMMAND_TITLE]: 'Convert a scan…',
  [RIBBON_CONVERT_SCAN]: 'Convert scan',
  [CONVERT_SCAN_TIP]: 'Turn a scanned or handwritten document into a searchable PDF, a Word file or an Excel workbook.',
  [CONVERT_SCAN_TITLE]: 'Convert a scan',
  [CONVERT_SCAN_INTRO]: 'A scan is a picture of a page. Nothing is sent anywhere until you choose a reading service.',
  [CONVERT_SCAN_SEARCHABLE_NAME]: 'Searchable PDF',
  [CONVERT_SCAN_SEARCHABLE]: 'Looks the same, with words you can search and copy.',
  [CONVERT_SCAN_SEARCHABLE_BUTTON]: 'Make it searchable',
  [CONVERT_SCAN_WORD_NAME]: 'Word file',
  [CONVERT_SCAN_WORD]: 'Words you can edit. Make the PDF searchable first.',
  [CONVERT_SCAN_WORD_BUTTON]: 'Save as Word',
  [CONVERT_SCAN_EXCEL_NAME]: 'Excel workbook',
  [CONVERT_SCAN_EXCEL]: 'Tables, cell by cell. A reading service can read handwritten ones.',
  [CONVERT_SCAN_EXCEL_BUTTON]: 'Save as Excel',
  [OCR_COMMAND_TITLE]: 'Make scanned pages searchable',
  // NAMES THE FILE, because that is the difference from the command above: both
  // recognise, and this one also writes a copy.
  [OCR_EXPORT_COMMAND_TITLE]: 'Export a searchable copy',
  // SAYS WHAT CHANGES, not how. *Enhance* alone reads as a slider nobody is given:
  // the levels come from each image's own histogram.
  [ENHANCE_COMMAND_TITLE]: 'Clean up scanned pages',
  [ENHANCE_OUTCOME_TITLE]: 'Clean up',
  [ENHANCE_OUTCOME_PAGES]:
    '{count, plural, one {Cleaned up one scanned page} other {Cleaned up # scanned pages}}.',
  // THE EMPTY ANSWER SAID OUT LOUD, and it names the reason rather than the count.
  [ENHANCE_OUTCOME_NONE]: 'No scanned pages here — every page already carries text.',
  // CROPS, and is named for it (N3): this tool finds the sheet of paper in a photograph and makes the page just the
  // sheet. Turning a tilted page upright is *Straighten*, in Organize, and the two names no longer cross.
  [SCAN_COMMAND_TITLE]: 'Crop photographed pages to the paper',
  [SCAN_OUTCOME_TITLE]: 'Crop to paper',
  // WHAT HAPPENED, counted from each page's own read before the write.
  [SCAN_OUTCOME_PAGES]:
    '{count, plural, one {One page is now cropped to the paper.} other {# pages are now cropped to the paper.}}',
  [SCAN_OUTCOME_ONE_PAGE]: 'The page is now cropped to the paper.',
  [SCAN_OUTCOME_NO_SHEET]: 'No sheet of paper was found. Nothing was changed.',
  [SCAN_OUTCOME_UNREADABLE]:
    '{count, plural, one {One page could not be read, so it was left as it was.} other {# pages could not be read, so they were left as they were.}}',
  [SCAN_OUTCOME_NONE]: 'No photographed pages here. Every page already carries text, so nothing was changed.',
  [STRAIGHTEN_OUTCOME_TITLE]: 'Straighten',
  [STRAIGHTEN_OUTCOME_PAGES]:
    '{count, plural, one {One page is now straight.} other {# pages are now straight.}}',
  [STRAIGHTEN_OUTCOME_ONE_PAGE]: 'The page is now straight.',
  [STRAIGHTEN_OUTCOME_NONE]:
    '{count, plural, one {This page is already straight.} other {Every page is already straight.}} Nothing was changed.',
  [OCR_TITLE]: 'Recognise text',
  // SAYS WHAT IS MISSING AND WHAT IT IS FOR, which is §10.5's no-binary state: a
  // dialog reading "unavailable" tells a reader nothing they can act on.
  [OCR_UNAVAILABLE]:
    'No recognition models are installed, so nothing can be read from a scan yet.',
  [OCR_LANGUAGE]: 'Languages of the text (up to three)',
  [PAGE_SCOPE_LABEL]: 'Pages',
  [PAGE_SCOPE_TARGET]: '{count, plural, one {This page} other {These # pages}}',
  [PAGE_SCOPE_ALL]: 'All pages',
  [PAGE_RANGE_LABEL]: 'Pages',
  [PAGE_RANGE_EVERY]: 'Every page',
  [PAGE_RANGE_SELECT]: 'Select pages',
  [PAGE_RANGE_NUMBERS]: 'Page numbers',
  [PAGE_RANGE_NUMBERS_NOTE]: 'Pages and ranges, separated by commas.',
  [PAGE_RANGE_EXPORT_EMPTY]: 'Type the pages to export, for example 1-3, 5.',
  [PAGE_RANGE_PRINT_EMPTY]: 'Type the pages to print, for example 1-3, 5.',
  [OCR_START]: 'Recognise',
  // THE ONE LINE THE OWNER SPECIFIED (2026-09-18): handwriting is read by a
  // service since ADR-0085, and a key is what makes its tool appear.
  [OCR_HANDWRITING]: 'To read handwriting, add an Azure or Anthropic key in Settings.',
  [OCR_KEYS_HELP]: 'How to get a key, and what it costs',
  // WHERE THE TOOLS ARE, which is Tools › OCR since they left Comment (the recognition tools' own placement).
  [OCR_HANDWRITING_READY]:
    'To read handwriting, draw a box with Azure OCR or Claude OCR, in the OCR group of Tools — whichever you have a key for.',
  [EXPORT_EXCEL_SERVICES_NO_KEY]:
    'To read handwritten or scanned pages, add a Claude or Azure key in Settings, or set up the text models on this computer for printed scans.',
  [OCR_OUTCOME_TITLE]: 'Recognition',
  // WHAT HAPPENED TO THE DOCUMENT, not only what was read (the owner's O2): the words are now in it, which changes it, and
  // the person is told what that gives them and how to take it back. Every caller of the dialog says it the same way.
  [OCR_OUTCOME_RECOGNISED]:
    '{count, plural, one {The text of one page was read and added to this document, so it can be searched and copied.} other {The text of # pages was read and added to this document, so it can be searched and copied.}} Undo takes it out.',
  // THE EMPTY ANSWER SAID OUT LOUD, and it names the reason rather than the
  // count: a document whose pages all carry text has nothing to recognise, and a
  // dialog that simply closed would read as a feature that did not work.
  [OCR_OUTCOME_NONE]: 'Nothing needed recognising — every page here already carries text.',
  [OCR_OUTCOME_SKIPPED]:
    '{count, plural, one {One page already had text and was left alone} other {# pages already had text and were left alone}}.',
  // A CANCELLED RUN KEEPS WHAT IT FINISHED, which is the opposite of the spell
  // check's rule and for a stated reason: a recognised page is correct work on
  // the document, where a partial list of misspellings is a wrong answer.
  [OCR_OUTCOME_STOPPED]: 'Stopped early. The pages already recognised keep their text.',
  [OCR_LANGUAGE_NAMES.eng]: 'English',
  [OCR_LANGUAGE_NAMES.spa]: 'Spanish',
  [OCR_LANGUAGE_NAMES.fra]: 'French',
  [OCR_LANGUAGE_NAMES.deu]: 'German',
  [OCR_LANGUAGE_NAMES.por]: 'Portuguese',
  [OCR_LANGUAGE_NAMES.ita]: 'Italian',
  [OCR_LANGUAGE_NAMES.nld]: 'Dutch',
  [OCR_LANGUAGE_NAMES.rus]: 'Russian',
  [OCR_LANGUAGE_NAMES.ara]: 'Arabic',
  [OCR_LANGUAGE_NAMES.heb]: 'Hebrew',
  [OCR_LANGUAGE_NAMES.hin]: 'Hindi',
  [OCR_LANGUAGE_NAMES.jpn]: 'Japanese',
  [OCR_LANGUAGE_NAMES.kor]: 'Korean',
  [OCR_LANGUAGE_NAMES.chi_sim]: 'Chinese (Simplified)',
  [TRANSLATE_PAGE_TITLE]: 'Translate this page…',
  [RIBBON_TRANSLATE_PAGE]: 'Translate',
  [TRANSLATE_PAGE_DIALOG_TITLE]: 'Translate',
  [TRANSLATE_PAGE_INTRO]:
    'The text you choose below is sent to the AI provider named here and translated. A page’s text is written back into it where it was, and Undo puts the original back.',
  [TRANSLATE_PAGE_LANGUAGE]: 'Translate into',
  [TRANSLATE_PAGE_CHOOSE_LANGUAGE]: 'Choose a language',
  [TRANSLATE_PAGE_PROVIDER]: 'Using',
  [TRANSLATE_PAGE_LIMITS]:
    'Languages written in the Latin alphabet. Where the page’s own font lacks a letter, that text is set in a standard font.',
  [TRANSLATE_PAGE_NO_PROVIDER]:
    'Translating uses an AI provider, and none is set up yet. Add a key in Settings › AI, then come back.',
  [TRANSLATE_PAGE_START]: 'Translate',
  [TRANSLATE_PAGE_PROGRESS]: 'Translating the page',
  [TRANSLATE_PAGES_PROGRESS]: 'Translating pages',
  [TRANSLATE_SCOPE_LABEL]: 'Translate',
  [TRANSLATE_SCOPE_PAGE]: 'This page',
  [TRANSLATE_SCOPE_SELECTION]: 'Selected text',
  [TRANSLATE_SCOPE_DOCUMENT]: 'Whole document',
  [TRANSLATE_SCOPE_PAGES]: 'Pages',
  [TRANSLATE_SCOPE_PAGES_FIELD]: 'Pages to translate',
  [TRANSLATE_SCOPE_PAGES_EMPTY]: 'Type the pages to translate, like 1-3, 5.',
  [TRANSLATE_SCOPE_SELECTION_NOTE]:
    'The translation is copied, ready to paste where you want it. The page itself is not changed.',
  [TOAST_TEXT_TRANSLATED]: 'Translated, and copied.',
  [TOAST_PAGES_TRANSLATED]: 'Translated. Each page is its own step to undo.',
  [TOAST_PAGES_TRANSLATED_PARTLY]:
    'Stopped early. The pages already translated stay translated, and each is its own step to undo.',
  [TOAST_NOTHING_SELECTED]: 'Select some text on the page first, then translate it.',
  [TOAST_PAGE_TRANSLATED]: 'Page translated. Undo puts the original back.',
  [TOAST_NOTHING_TO_TRANSLATE]: 'Nothing on this page needed translating.',
  [TOAST_NOTHING_MARKED]:
    'Nothing is marked for redaction. Select text or drag over an area with Mark for redaction first.',
  [TOAST_TRANSLATE_REJECTED]: 'The provider refused to translate this page. Nothing was changed.',
  [TOAST_TRANSLATE_UNREADABLE]:
    'The provider’s answer could not be matched to the page’s text, so nothing was changed. Try again.',
  [TOAST_TRANSLATE_TOO_LONG]:
    'This page is too long to translate in one go, so nothing was changed. Select a part of the page and translate that.',
  [TOAST_SELECTION_TRANSLATION_TOO_LONG]:
    'The translation of this selection is longer than can be copied at once, so nothing was copied. Select a smaller part and translate that.',
  [TOAST_TRANSLATE_NO_MODEL]: 'That provider offered no model to translate with. Nothing was changed.',
  [TOAST_TRANSLATE_NOT_WRITABLE]:
    'Some translated letters cannot be shown in this page’s fonts, so nothing was changed.',
  [TRANSLATION_LANGUAGE_NAMES.en]: 'English',
  [TRANSLATION_LANGUAGE_NAMES.fr]: 'French',
  [TRANSLATION_LANGUAGE_NAMES.de]: 'German',
  [TRANSLATION_LANGUAGE_NAMES.es]: 'Spanish',
  [TRANSLATION_LANGUAGE_NAMES.it]: 'Italian',
  [TRANSLATION_LANGUAGE_NAMES.pt]: 'Portuguese',
  [TRANSLATION_LANGUAGE_NAMES.nl]: 'Dutch',
  [TRANSLATION_LANGUAGE_NAMES.ca]: 'Catalan',
  [TRANSLATION_LANGUAGE_NAMES.gl]: 'Galician',
  [TRANSLATION_LANGUAGE_NAMES.da]: 'Danish',
  [TRANSLATION_LANGUAGE_NAMES.sv]: 'Swedish',
  [TRANSLATION_LANGUAGE_NAMES.nb]: 'Norwegian (Bokmål)',
  [TRANSLATION_LANGUAGE_NAMES.fi]: 'Finnish',
  [TRANSLATION_LANGUAGE_NAMES.et]: 'Estonian',
  [TRANSLATION_LANGUAGE_NAMES.is]: 'Icelandic',
  [TRANSLATION_LANGUAGE_NAMES.ga]: 'Irish',
  [TRANSLATION_LANGUAGE_NAMES.af]: 'Afrikaans',
  [TRANSLATION_LANGUAGE_NAMES.id]: 'Indonesian',
  [TRANSLATION_LANGUAGE_NAMES.ms]: 'Malay',
  [TRANSLATION_LANGUAGE_NAMES.sw]: 'Swahili',
  [EDITING_PERSONAL_DICTIONARY_TITLE]: 'Personal dictionary',
  [EDITING_OCR_LANGUAGE_TITLE]: 'Recognition languages',
  [EDITING_OCR_LANGUAGE_DESCRIPTION]:
    'Up to three, read together, for pages that mix them. Used unless you choose others for that run.',
  [LOG_DETAIL_TITLE]: 'Diagnostics log',
  [LOG_DETAIL_DESCRIPTION]:
    'Detailed also records each thing Monstera is asked to do and how long it took — never names, text or where files are.',
  [LOG_DETAIL_PROBLEMS]: 'Problems only',
  [LOG_DETAIL_DETAILED]: 'Detailed',
  [RECOGNISE_ON_EXPORT_TITLE]: 'Recognise scanned pages when exporting',
  [RECOGNISE_ON_EXPORT_DESCRIPTION]:
    'Text, Word and PDF/A exports read scanned pages first. The text is also added to the open document; Ctrl+Z undoes it.',
  [EDITING_AZURE_ENDPOINT_DESCRIPTION]: 'Optional. Your own Azure resource address, for tables and difficult scans.',
  [EDITING_AZURE_KEY_DESCRIPTION]: 'Kept on this computer, encrypted for your Windows account. Never exported or logged.',
  [SECOND_RENDERER_DESCRIPTION]: 'Draws pages with PDFium instead of PDF.js. Slower; useful when a page looks wrong.',
  [EDITING_AZURE_ENDPOINT_TITLE]: 'Azure Document Intelligence endpoint',
  [EDITING_AZURE_KEY_TITLE]: 'Azure Document Intelligence key',
  [RULER_UNIT_TITLE]: 'Ruler unit',
  // SAYS WHAT IT IS, NOT THAT IT IS BETTER. The row was called *HD render* and
  // §6.1 called the engine behind it *higher fidelity*; both were amended on
  // 2026-09-10, because the two rasterisers were measured 12.716 levels apart
  // over inked pixels with no way to say which is right. A label promising
  // quality would be the claim the measurements refuse — and the honest one is
  // also the useful one, because *the other renderer* is exactly what a person
  // wants when a page looks wrong.
  [SECOND_RENDERER_TITLE]: 'Draw pages with the other renderer',
  [HORIZONTAL_RULER_LABEL]: 'Horizontal ruler',
  [VERTICAL_RULER_LABEL]: 'Vertical ruler',
  [ACCENT_TITLE]: 'Accent colour',
  [PALETTE_LABEL]: 'Command palette',
  [PALETTE_PLACEHOLDER]: 'Search commands',
  [THEME_SWITCH_TO_LIGHT]: 'Switch to light theme',
  [THEME_SWITCH_TO_DARK]: 'Switch to dark theme',
  [THEME_SWITCH_HIGH_CONTRAST]: 'Windows high contrast is on, so light and dark follow it',
  [PALETTE_EMPTY]: 'No command matches.',
  [PALETTE_TITLE]: 'Command palette',
  [DESTINATIONS_LABEL]: 'Outline',
  [DESTINATIONS_EMPTY]: 'This document has no outline.',
  // A LIST MONSTERA FAILED TO READ is Monstera's failure and said as one, with *Try again* beside it (`ReadProblem`).
  [DESTINATIONS_UNAVAILABLE]: 'Something went wrong in Monstera, so the outline isn’t shown.',
  [DESTINATIONS_TRUNCATED]: 'This outline carries more entries than can be read, so the rest are not listed.',
  [DESTINATION_UNRESOLVED]: '{title} (goes nowhere)',
  [FIND_CASE_SENSITIVE]: 'Match case',
  [FIND_WHOLE_WORD]: 'Whole word',
  [FIND_REGEX]: 'Regular expression',
  [FIND_ALL_PAGES]: 'Search all pages',
  [FIND_CANCEL]: 'Cancel',
  [FIND_PROGRESS]: 'Searched {done} of {count, plural, one {# page} other {# pages}}',
  // NAMES WHAT WAS DISCARDED. A cancelled walk keeps nothing, and a message
  // that only said "cancelled" would leave a reader wondering whether the
  // partial count they glimpsed is still on screen.
  [FIND_CANCELLED]: 'Search cancelled. No results were kept.',
  [FIND_BAD_PATTERN]: 'That is not a valid regular expression.',
  [FIND_DOCUMENT_MATCHES]: '{count, plural, one {# match} other {# matches}} in this document',
  [FIND_DOCUMENT_EMPTY]: 'Nothing in this document matches.',
  [FIND_MATCH_ON_PAGE]: 'Page {page}: {text}',
  [FIND_NEXT_MATCH]: 'Next match',
  [FIND_PREVIOUS_MATCH]: 'Previous match',
  // BOTH NUMBERS, because a reader stepping through matches needs to know how
  // far they have to go as much as where they are, and "match 7" alone is the
  // half that tells them neither.
  [FIND_MATCH_POSITION]: 'Match {position} of {count}',
  // THE DEFAULT IS THIS DOCUMENT AGAIN, which is split view. Naming it as an
  // option rather than as an absence is what makes it something a reader can
  // return to.
  [TAB_STRIP_LABEL]: 'Open documents',
  // THE FILE'S NAME IS IN THE CONTROL'S NAME. Six tabs give six close buttons,
  // and six of them called "Close" are six controls a screen-reader user
  // cannot tell apart.
  [TAB_CLOSE]: 'Close {name}',
  [TAB_OPEN_ANOTHER]: 'Open another document',
  // THE COUNT IS IN THE NAME, because the button is drawn only when the row could not show them all.
  [TAB_ALL_DOCUMENTS]: '{count, plural, one {Show the open document} other {Show all # open documents}}',
  [VIEW_PROBLEM_TITLE]: 'This document could not be displayed.',
  // NAMES WHAT SURVIVED, which is the actionable half. A reader who has just
  // watched a view vanish assumes the worst about their file; §10.5a's
  // guarantee is that nothing of theirs is involved, and saying so is what
  // makes *try again* worth pressing.
  [VIEW_PROBLEM_BODY]: 'Your file is unchanged. Trying again returns to the same page.',
  [VIEW_PROBLEM_RETRY]: 'Try again',
  // THE OWNER'S WORDS, 2026-11-10.
  [VIEW_LOCKED_TITLE]: 'This document is protected with a password.',
  [VIEW_LOCKED_ENTER]: 'Enter password',
  [VIEW_LOCKED_CLOSE]: 'Close',
  [WINDOW_PROBLEM_TITLE]: 'Part of this window stopped working.',
  // The documents are held in main, and the tabs naming them live above the boundary, so
  // both survive a retry — which is what the sentence promises.
  [WINDOW_PROBLEM_BODY]: 'Your open documents are unchanged. Trying again redraws the window.',
  [DIALOG_PROBLEM_TITLE]: 'This could not be opened.',
  // NO RETRY IN A DIALOG: React caches a lazy body's failed import, so opening it again
  // fails the same way until the application restarts — and the sentence says so.
  [DIALOG_PROBLEM_BODY]: 'Nothing was changed. Close this, and restart Monstera if it happens again.',
  [START_TITLE]: 'Monstera',
  // §10.3's hero, word for word, and ADR-0002 keeps both lines beneath the supplied artwork.
  [START_PRODUCT]: 'PDF EDITOR',
  [START_TAGLINE]: 'Built For The Way You Work',
  [START_VERSION]: 'Monstera {version}',
  // THE © LINE, the start screen's and About's (the owner's review of 0.1.16.0, R5): the sign, then the holder's name as
  // a link to its site. The link's NAME begins with the words it shows (WCAG 2.5.3) and says it opens the browser.
  [COPYRIGHT_SIGN]: '©',
  [COPYRIGHT_PUBLISHER]: 'Tenslor Inc.',
  [COPYRIGHT_PUBLISHER_OPEN]: 'Tenslor Inc. (opens tenslor.com in your browser)',
  // `package.json`'s `AGPL-3.0-or-later`. v5-01 prints *AGPL 3.0*; the *or later* is the licence's own term, and a
  // footer that dropped it would state a narrower grant than the one the project makes.
  [START_LICENCE]: 'AGPL 3.0 or later',
  // THE CHORD IS A VALUE, not part of the sentence: it is read off the shortcut map, so the hint cannot name a key
  // the registry does not bind.
  [START_F1_HINT]: 'Press {chord} for help',
  [KEYBOARD_SHORTCUTS_TITLE]: 'Keyboard shortcuts',
  [KEYBOARD_SHORTCUTS_COMMAND_TITLE]: 'Keyboard shortcuts',
  [HELP_COMMAND_TITLE]: 'Help centre',
  [HELP_TITLE]: 'Help centre',
  [HELP_SEARCH]: 'Search help',
  // WHAT THE HEADING PROMISES IS ITS OWN LIST: the articles for the part of Monstera the person is in. *For what you are
  // doing* said nothing a reader could act on (the owner's review, 2026-10-06).
  [HELP_HERE]: 'Suggested for you',
  [HELP_ALL]: 'All articles',
  [HELP_NONE]: 'No article matches that. Try fewer or different words.',
  [HELP_BACK]: 'Back to the list',
  [HELP_SHOW_ME]: 'Show me',
  [HELP_ARTICLE_COUNT]: '{count, plural, one {One article} other {# articles}}',
  [SHORTCUTS_COMMAND_HEADER]: 'Command',
  [SHORTCUTS_CHORD_HEADER]: 'Shortcut',
  [SHORTCUTS_ACTIONS_HEADER]: 'Change',
  [SHORTCUTS_CHANGE]: 'Change',
  [SHORTCUTS_RESET]: 'Reset',
  [SHORTCUTS_REMOVE]: 'Remove',
  [SHORTCUTS_RESET_ALL]: 'Reset all shortcuts',
  [SHORTCUTS_PRESS]: 'Press the new keys, or Esc to cancel',
  [SHORTCUTS_NONE]: 'None',
  // EACH REFUSAL SAYS WHY, and the remedy where there is one — a person pressing keys needs the next thing to try.
  [SHORTCUTS_CONFLICT]: '{chord} already runs {command}. Change that one first, or choose other keys.',
  [SHORTCUTS_RESERVED]: 'Windows or Monstera keeps {chord} for itself. Choose other keys.',
  [SHORTCUTS_TYPING]: 'Text boxes keep {chord} for typing. Add Ctrl or Alt.',
  [SHORTCUTS_INCOMPLETE]: 'Press a key with the modifier.',
  [SHORTCUTS_DROPPED]:
    'These went back to their usual keys, because another command now uses the keys you chose: {commands}.',
  [SHORTCUTS_SETTING_TITLE]: 'Keyboard shortcuts',
  // §10.3's six start-screen shortcuts, word for word.
  [FEATURE_ANNOTATE_TITLE]: 'Annotate & mark up',
  [FEATURE_FORMS_TITLE]: 'Fill & create forms',
  [FEATURE_OCR_TITLE]: 'OCR scanned pages',
  [FEATURE_SPLIT_MERGE_TITLE]: 'Split & merge',
  [FEATURE_ENCRYPT_SIGN_TITLE]: 'Encrypt & sign',
  [FEATURE_EXPORT_TITLE]: 'Export anywhere',
  // v5-01's CARD LINES, each checked against the build on 2026-09-25 (JOURNAL). Where the design said more
  // than the build does, the line says less: *image* stamps, since no built-in stamp exists; no language count
  // for OCR, since the models are not packaged yet; and no *fidelity reports*, since only PDF/A reports one.
  [FEATURE_ANNOTATE_SUMMARY]: 'Highlight, ink, shapes, notes and image stamps — saved as real PDF annotations.',
  [FEATURE_FORMS_SUMMARY]: 'Fill any PDF form, draw new fields, and export data as JSON, XFDF or FDF.',
  [FEATURE_OCR_SUMMARY]: 'On-device text recognition makes scanned pages searchable and selectable.',
  [FEATURE_SPLIT_MERGE_SUMMARY]: 'Reorder, extract, merge, and split by ranges or one file per page.',
  [FEATURE_ENCRYPT_SIGN_SUMMARY]: 'AES-256 passwords, true redaction and PKCS#7 digital signatures.',
  [FEATURE_EXPORT_SUMMARY]: 'Export to Word, Excel, PowerPoint, images and PDF/A.',
  // SAYS WHAT HAPPENED AND WHAT IS LIKELY. A file the picker offered and the
  // service could not read has almost always moved, and naming that is what
  // makes the message actionable rather than a report.
  [START_ABSENT]: 'That file could not be opened. It may have been moved, renamed or deleted.',
  // THE DISK IS FULL, which is the only time `at-capacity` is answered (ADR-0165): a document too large for memory is
  // held in a file, and the file could not be made. Closing a document held in memory frees no disk, so the sentence
  // names the space, not a document (QQQQQQQ-13).
  [START_AT_CAPACITY]: 'There isn’t enough free disk space to open that document. Free some space on this computer, then try again.',
  // A DROPPED ITEM WITH NO FILE BEHIND IT: something dragged out of a browser or another program that is
  // not a file on this computer. Says what to do instead.
  [START_NO_PATH]: 'That is not a file on this computer, so it cannot be opened. Drop a PDF from File Explorer instead.',
  [START_BUSY]:
    'That file is open in another program that does not let others read it. Close it there, then open it again.',
  [START_DENIED]:
    'You do not have permission to read that file. Ask its owner for access, or open a copy you can read.',
  [START_FAILED]: 'That file could not be opened. Try again, and if it happens again, restart Monstera.',
  [OPEN_PROBLEM_TITLE]: 'The document could not be opened',
  [READ_ONLY_FILE_TITLE]: 'Changes cannot be saved to this file',
  [READ_ONLY_FILE_READ_ONLY]:
    'This file is read-only, so changes cannot be saved to it. You can still read and edit it here. To keep your changes, save a copy where you choose, and it opens beside this one.',
  [READ_ONLY_FILE_HELD]:
    'Another program has this file open and does not let others change it, so changes cannot be saved to it while that program has it. To keep your changes, save a copy where you choose, and it opens beside this one.',
  // v5-01's line under Open PDF, word for word.
  [START_DROP_HINT]: 'or drop a PDF anywhere in this window',
  [DROP_OVERLAY]: 'Drop to open',
  // A RECENT CARD'S SECOND LINE, v5-01's shape: *Today · Documents › Leases*. The known folders are
  // Windows' own names for them; the folder after the arrow is the person's own and is never translated.
  [PRIVACY_CRASH_REPORTS_TITLE]: 'Keep crash reports',
  [PRIVACY_CRASH_REPORTS_DESCRIPTION]:
    'If Monstera closes unexpectedly, a report is saved on this computer so you can choose to send it to us. Nothing is sent unless you do. Turning this off takes effect the next time Monstera starts, and deletes saved reports.',
  [AI_SETUP_OFFER]: 'Monstera has an AI assistant. Set it up with a key from a provider you choose?',
  [AI_SETUP_OFFER_SET_UP]: 'Set up…',
  [AI_SETUP_OFFER_SKIP]: 'Skip',
  [CRASH_REPORT_OFFER]: 'Monstera closed unexpectedly last time. Send us the crash report?',
  [CRASH_REPORT_SHARE]: 'Share…',
  [CRASH_REPORT_DISMISS]: 'Not now',
  [CRASH_REPORT_ADDRESS_LABEL]: 'Share it with your mail app, or send it to {address}.',
  [CRASH_REPORT_COPY]: 'Copy address',
  [CRASH_REPORT_FRAGMENTS]:
    'A report can contain parts of the documents that were open, and their file names. It leaves this computer only if you share it.',
  [CRASH_REPORT_SHARE_FAILED]: 'The Windows Share window couldn’t open, so nothing was shared.',
  // SAID BEFORE THE SHARE SHEET OPENS, in plain words (CR-SEC-22): what a report can hold is the reason to think twice, and
  // the person is the only one who can decide. Nothing is ever sent without this being answered.
  [CRASH_REPORT_CONFIRM]:
    'This report may contain parts of the documents that were open when Monstera closed, including their text, and it may contain passwords or sign-in keys that Monstera was holding in memory. It is not sent anywhere unless you choose to share it. Share it only with someone you trust.',
  [CRASH_REPORT_CONFIRM_SHARE]: 'Share the report',
  [CRASH_REPORT_CANCEL]: 'Cancel',
  [PRIVACY_RECENT_PREVIEWS_TITLE]: 'Show previews of recent files',
  [PRIVACY_RECENT_PREVIEWS_DESCRIPTION]:
    'Keeps a small picture of each recent file’s first page, made when you opened it. Turning this off deletes them.',
  // v5-01's header over the cards, and its one action.
  [RECENT_HEADING]: 'Recent',
  // A CARD WITH NO PICTURE shows the page's shape and its type, the way a file icon does.
  [RECENT_PLACEHOLDER]: 'PDF',
  [RECENT_TODAY]: 'Today',
  [RECENT_YESTERDAY]: 'Yesterday',
  [RECENT_IN_DOCUMENTS]: 'Documents',
  [RECENT_IN_DOWNLOADS]: 'Downloads',
  [RECENT_IN_DESKTOP]: 'Desktop',
  [RECENT_WHERE_NESTED]: '{within} › {folder}',
  [RECENT_META]: '{when} · {where}',
  [RECENT_LABEL]: 'Recent documents',
  [RECENT_EMPTY]: 'Nothing opened yet.',
  // NAMES WHAT HAPPENED rather than blaming the reader. A row goes stale
  // because the file moved or the list outlived the run that made it, and
  // neither is something they did.
  [RECENT_MISSING]: 'That document could not be opened. It may have been moved or renamed.',
  // A FILE NOT THERE NOW, listed rather than dropped (ADR-0143): it may be on a drive that is not connected.
  [RECENT_UNAVAILABLE]: 'Unavailable',
  // THE ITEM'S NAME for a screen reader, so the state is heard with the file and not only seen as muted text.
  [RECENT_UNAVAILABLE_NAMED]: '{name}, unavailable',
  [RECENT_UNAVAILABLE_AT]: 'Unavailable · {where}',
  // STILL BEING LOOKED FOR, on a slow or disconnected drive: said rather than guessed either way.
  [RECENT_CHECKING]: 'Checking…',
  [RECENT_CHECKING_NAMED]: '{name}, checking',
  // NAMES NOTHING, because the list beneath it does. This read "Reopen
  // {name}?" while one document could be open and the newest recent entry was
  // that document; with tabs the offer is a recorded set, and a sentence
  // naming one of several would be the inference tabs ended, in a string.
  // THE HEADING NOW CARRIES *closed unexpectedly* and the sentence under it the list's lead-in, since the offer is a card
  // with a heading of its own (the owner's review, 2026-10-06).
  [RECOVER_HEADING]: 'Monstera closed unexpectedly',
  [RECOVER_OFFER]: 'These documents were open:',
  [RECOVER_SHOWN]: 'Reopen',
  [RECOVER_ALL]: 'Reopen all',
  [RECOVER_DISMISS]: 'Dismiss',
  [RECOVER_CHECKING]: 'Looking for {name}…',
  [RECOVER_ALL_MISSING]:
    'The documents that were open are no longer where they were, so there is nothing to reopen.',
  // ONE CONTROL PER DOCUMENT, each named with the file it reopens — a column
  // of buttons all called "Reopen" is a column a screen-reader user cannot
  // tell apart, which is the tab strip's close control one surface over.
  [RECOVER_LABEL]: 'Reopen {name}',
  [LAYERS_LABEL]: 'Layers',
  [LAYERS_EMPTY]: 'This document has no layers.',
  [LAYERS_UNAVAILABLE]: 'Something went wrong in Monstera, so the layers aren’t shown.',
  [LAYERS_TRUNCATED]: 'This document carries more layers than can be read, so the rest are not listed.',
  [LINKS_LABEL]: 'Links on this page',
  [LINKS_EMPTY]: 'This page has no links.',
  [LINKS_UNAVAILABLE]: 'Something went wrong in Monstera, so this page’s links aren’t shown.',
  [LINKS_TRUNCATED]: 'This page carries more links than can be read, so the rest are not listed.',
  [LINKS_TO_PAGE]: 'Go to page {page}',
  [LINKS_EXTERNAL]: 'Opens {uri}',
  [LINKS_OUTLINE_LABEL]: 'Outline of link {number}',
  [LINKS_OUTLINE_COLOUR]: 'Outline colour of link {number}',
  [LINKS_OUTLINE_NONE]: 'No outline',
  [LINKS_OUTLINE_THIN]: 'Thin line',
  [LINKS_OUTLINE_THICK]: 'Thick line',
  [LINKS_OUTLINE_DASHED]: 'Dashed line',
  [LINKS_OUTLINE_OTHER]: 'As the document has it',
  [ANNOTATIONS_LABEL]: 'Annotations in this document',
  [ANNOTATIONS_EMPTY]: 'This document has no annotations.',
  [ANNOTATIONS_UNAVAILABLE]: 'Something went wrong in Monstera, so the annotations aren’t shown.',
  // NAMES THE BOUND rather than saying "and more". A reader deciding whether
  // the list is complete needs the number, and a panel headed *the annotations
  // in this document* that quietly showed some of them is the display-only sin
  // in a list.
  [ANNOTATIONS_TRUNCATED]: 'This document carries more annotations than can be read, so the rest are not listed.',
  // SAYS WHAT IT REMOVES, not just "Delete". The row beside it names a kind and
  // a page, and a bare verb on a list of similar rows is the label a person
  // clicks on the wrong line.
  [ANNOTATIONS_REMOVE]: 'Remove this annotation',
  [ANNOTATIONS_ROW]: '{kind} on page {page}',
  [FORMS_LABEL]: 'Form fields in this document',
  [FORMS_EMPTY]: 'This document has no form fields.',
  [FORMS_UNAVAILABLE]: 'Something went wrong in Monstera, so the form fields aren’t shown.',
  [FORMS_TRUNCATED]: 'This document carries more form fields than can be read, so the rest are not listed.',
  [FORMS_SEARCH]: 'Search fields',
  [FORMS_PAGE]: 'Page {page}',
  [FORMS_EMPTY_VALUE]: 'Empty',
  [FORMS_NO_MATCH]: 'No field has that in its name.',
  // THE FIELD'S OWN NAME, which is document data rather than a catalogue
  // string — a form's vocabulary belongs to whoever wrote the form. The kind
  // is beside it because two fields can share a name: a radio group is one
  // field with several widgets, and a reader scanning the list needs to know
  // which is which.
  [FORMS_ROW]: '{name} — {kind}, page {page}',
  [FORMS_GO_TO_PAGE]: 'Go to page {page}',
  // SAYS WHOSE DECISION IT IS. *Disabled* would read as a fault in the
  // application; the document set this flag, and the reader can do nothing
  // about it here.
  [FORMS_READ_ONLY]: 'The document marks this field read-only.',
  [FORMS_HIDDEN]: 'The document hides this field, so it cannot be filled until it is shown.',
  // AND THE OTHER REASON A CONTROL IS ABSENT, kept apart from it: a signature
  // and a push button are not fields a person types into at all, which is a
  // different fact from one this document happens to have locked.
  [FORMS_NOT_FILLABLE]: 'This field is not one that can be filled here.',
  [FORMS_SIGN_ON_PAGE]: 'Press this field on the page to sign it.',
  [FORMS_SIGNED]: 'This field is signed.',
  // THE EMPTY CHOICE, which is a real value rather than a missing one:
  // measured, clearing a dropdown stores the empty string, and a document may
  // arrive with one already cleared.
  [FORMS_CHOICE_EMPTY]: '(none)',
  // A FIELD HOLDING SEVERAL VALUES, which this build can read and cannot write:
  // a fill carries one option, so offering the control would collect a choice
  // whose command discards the rest. It names the values so the reader can see
  // what is there rather than being told only that they cannot change it.
  [FORMS_MANY_VALUES]: 'This field holds several values ({values}), which cannot be changed here.',
  [FORMS_TOO_LONG]: 'This field holds more text than can be changed here, so it is kept as it is.',
  // "COULD BE" AND NEVER "ARE", because the measurement says the detector
  // cannot tell a field from an empty table cell — that is a fact about pages
  // rather than about this build, and a title claiming otherwise would be a
  // guess wearing an observation's clothes.
  [FLAT_FIELDS_COMMAND_TITLE]: 'Find fields on this page…',
  [FLAT_FIELDS_TITLE]: 'Fields this page could have',
  [FLAT_FIELDS_GUESSED]:
    'Monstera looked for ruled lines and boxes with a label beside them and nothing written in them. An empty box in a table looks the same, so check the list before accepting it.',
  [DETECT_FIELDS_TIP]:
    'Detect: finds empty lines and boxes beside a label on this page and offers each one as a field. You see how many it found and choose which to add before anything changes.',
  [FLATTEN_FORM_TIP]:
    'Flatten turns the form into an ordinary page. Whatever is typed or ticked stays exactly as it looks, but nobody can change it any more. Use it before you send a final copy. You are asked first.',
  [TAB_ORDER_TIP]: 'Tab order: choose how the Tab key moves from field to field when someone fills in this form.',
  [EDIT_TEXT_TIP]: 'Edit text: changes the words already on the page, in place, as part of the page.',
  [ADD_TEXT_TIP]: 'Add text: types new words into the page itself, like the page’s own text.',
  [TEXT_BOX_TIP]: 'Text box: a comment box with a border, on top of the page.',
  [TYPEWRITER_TIP]: 'Typewriter: words typed on top of the page as a comment, with no box around them.',
  [CALLOUT_TIP]: 'Callout: a comment box with a line pointing at the place it is about.',
  [TAB_ORDER_COMMAND_TITLE]: 'Tab order…',
  [RIBBON_TAB_ORDER]: 'Tab order',
  [TAB_ORDER_TITLE]: 'Tab order',
  [TAB_ORDER_LABEL]: 'When someone presses Tab in this form, go',
  [TAB_ORDER_ROW]: 'Across each row, then down',
  [TAB_ORDER_ROW_NOTE]: 'Left to right along a line of fields, then to the next line.',
  [TAB_ORDER_COLUMN]: 'Down each column, then across',
  [TAB_ORDER_COLUMN_NOTE]: 'Top to bottom in one column of fields, then to the next column.',
  [TAB_ORDER_STRUCTURE]: 'In the order the document was made',
  [TAB_ORDER_STRUCTURE_NOTE]: 'Follow the document’s own structure, which is what a screen reader reads.',
  [TAB_ORDER_APPLY]: 'Set the tab order',
  [TOAST_TAB_ORDER_SET]: 'Tab order set on every page. Save to keep the change.',
  [TAB_ORDER_CLICK]: 'In the order I click',
  [TAB_ORDER_CLICK_NOTE]: 'Each field on the page shows its number. Click the fields one after another in the order you want.',
  [TAB_ORDER_BOX]: 'Field {name}, number {number}',
  [TAB_ORDER_LAYER_LABEL]: 'Tab order of the fields on page {page}',
  [TAB_ORDER_BAR]:
    'Click the fields in the order the Tab key should go through them. Click one again to take it out. {count, plural, =0 {None chosen yet.} one {# chosen.} other {# chosen.}}',
  [TAB_ORDER_BAR_SET]: 'Set this order',
  [TAB_ORDER_BAR_CANCEL]: 'Cancel',
  [TOAST_TAB_ORDER_GIVEN]: 'Tab order set. Save to keep the change.',
  [FIELD_COPY_COMMAND_TITLE]: 'Copy to other pages…',
  [FIELD_COPY_TITLE]: 'Copy this field to other pages',
  [FIELD_COPY_LABEL]: 'Pages',
  [FIELD_COPY_NOTE]:
    'Each copy goes in the same place on its page and is a new field with a name of its own, so filling one does not fill the others.',
  [FIELD_COPY_EMPTY]: 'Type the pages to copy to, for example 2-4, 6. The form is not changed.',
  [FIELD_COPY_OWN_PAGE]: 'The field is already on that page. Leave it out of the list.',
  [FIELD_COPY_APPLY]: 'Copy the field',
  [FIELD_ARRANGE_ALIGN_LEFT]: 'Align left edges',
  [FIELD_ARRANGE_ALIGN_RIGHT]: 'Align right edges',
  [FIELD_ARRANGE_ALIGN_TOP]: 'Align tops',
  [FIELD_ARRANGE_ALIGN_BOTTOM]: 'Align bottoms',
  [FIELD_ARRANGE_CENTRE_HORIZONTALLY]: 'Centre across the first field',
  [FIELD_ARRANGE_CENTRE_VERTICALLY]: 'Centre down the first field',
  [FIELD_ARRANGE_SAME_WIDTH]: 'Same width as the first field',
  [FIELD_ARRANGE_SAME_HEIGHT]: 'Same height as the first field',
  [FIELD_ARRANGE_SAME_SIZE]: 'Same size as the first field',
  [FIELD_ARRANGE_DISTRIBUTE_HORIZONTALLY]: 'Spread evenly across',
  [FIELD_ARRANGE_DISTRIBUTE_VERTICALLY]: 'Spread evenly down',
  [FIELD_PROPS_LABEL]: 'Field properties',
  [FIELD_PROPS_ACTIONS]: 'Selected fields',
  [FIELD_PROPS_HEADING_ONE]: 'Field',
  [FIELD_PROPS_HEADING_MANY]: '{count, plural, one {# field} other {# fields}}',
  [FIELD_PROPS_WHERE]: 'Page {page}',
  [FIELD_PROPS_FIRST_SHOWN]: 'This shows the first selected field. A change you make applies to every selected field.',
  [FIELD_PROPS_ONE_ONLY]: 'The name, the choices and the calculation belong to one field. Select a single field to change them.',
  [FIELD_PROPS_UNREADABLE]: 'This field has changed since it was selected. Select it again to see its properties.',
  [FIELD_PROPS_NAME]: 'Name',
  [FIELD_PROPS_TOOLTIP]: 'Tooltip',
  [FIELD_PROPS_REQUIRED]: 'Required',
  [FIELD_PROPS_READ_ONLY]: 'Read only',
  [FIELD_PROPS_DEFAULT]: 'Default value',
  [FIELD_PROPS_FONT]: 'Font',
  [FIELD_PROPS_FONT_HELVETICA]: 'Helvetica',
  [FIELD_PROPS_FONT_TIMES]: 'Times',
  [FIELD_PROPS_FONT_COURIER]: 'Courier',
  [FIELD_PROPS_FONT_SIZE]: 'Size (0 is automatic)',
  [FIELD_PROPS_BORDER_COLOUR]: 'Border colour',
  [FIELD_PROPS_FILL_COLOUR]: 'Fill colour',
  [FIELD_PROPS_COLOUR_NONE]: 'None',
  [FIELD_PROPS_COLOUR_BLACK]: 'Black',
  [FIELD_PROPS_COLOUR_WHITE]: 'White',
  [FIELD_PROPS_BORDER_WIDTH]: 'Border width',
  [FIELD_PROPS_MULTILINE]: 'Several lines',
  [FIELD_PROPS_OPTIONS]: 'Choices',
  [FIELD_PROPS_OPTION_TEXT]: 'Choice {number}',
  [FIELD_PROPS_OPTION_VALUE]: 'Stored value of choice {number}',
  [FIELD_PROPS_OPTION_VALUE_SAME]: 'Same as the choice',
  [FIELD_PROPS_OPTION_UP]: 'Move choice {number} up',
  [FIELD_PROPS_OPTION_DOWN]: 'Move choice {number} down',
  [FIELD_PROPS_OPTION_REMOVE]: 'Remove choice {number}',
  [FIELD_PROPS_OPTION_ADD]: 'Add a choice',
  [FIELD_PROPS_OPTION_SORT]: 'Sort A to Z',
  [FIELD_PROPS_OPTION_WORD]: 'Choice',
  [FIELD_PROPS_OPTION_VALUES_HINT]: 'Beside each choice, what the document keeps for it, which can differ from what people read. Leave it empty to keep the choice itself.',
  [FIELD_PROPS_FORMAT]: 'Format',
  [FIELD_PROPS_FORMAT_NONE]: 'None',
  [FIELD_PROPS_FORMAT_NUMBER]: 'Number',
  [FIELD_PROPS_FORMAT_PERCENT]: 'Percentage',
  [FIELD_PROPS_FORMAT_DATE]: 'Date',
  [FIELD_PROPS_FORMAT_TIME]: 'Time',
  [FIELD_PROPS_FORMAT_CUSTOM]: 'A script from another program. It is kept as it is.',
  [FIELD_PROPS_DECIMALS]: 'Decimal places',
  [FIELD_PROPS_SEPARATORS]: 'Separators',
  [FIELD_PROPS_SEPARATORS_COMMA_DOT]: '1,234.56',
  [FIELD_PROPS_SEPARATORS_NONE_DOT]: '1234.56',
  [FIELD_PROPS_SEPARATORS_DOT_COMMA]: '1.234,56',
  [FIELD_PROPS_SEPARATORS_NONE_COMMA]: '1234,56',
  [FIELD_PROPS_SEPARATORS_APOSTROPHE_DOT]: '1’234.56',
  [FIELD_PROPS_NEGATIVE]: 'Negative numbers',
  [FIELD_PROPS_NEGATIVE_MINUS]: 'With a minus sign',
  [FIELD_PROPS_NEGATIVE_RED]: 'In red',
  [FIELD_PROPS_NEGATIVE_PARENS]: 'In brackets',
  [FIELD_PROPS_CURRENCY]: 'Currency sign',
  [FIELD_PROPS_CURRENCY_BEFORE]: 'Sign before the number',
  [FIELD_PROPS_DATE_PATTERN]: 'Date pattern',
  [FIELD_PROPS_TIME_PATTERN]: 'Time pattern',
  [FIELD_PROPS_CALCULATION]: 'Calculation',
  [FIELD_PROPS_CALCULATION_NONE]: 'None',
  [FIELD_PROPS_CALCULATION_SUM]: 'Sum',
  [FIELD_PROPS_CALCULATION_PRODUCT]: 'Product',
  [FIELD_PROPS_CALCULATION_AVERAGE]: 'Average',
  [FIELD_PROPS_CALCULATION_MIN]: 'Smallest',
  [FIELD_PROPS_CALCULATION_MAX]: 'Largest',
  [FIELD_PROPS_CALCULATION_FIELDS]: 'Fields it works from',
  [FIELD_PROPS_CALCULATION_CUSTOM]: 'A script from another program. It is kept as it is.',
  [FIELD_PROPS_CALCULATION_ORDER]: 'Calculation order (1 is first)',
  [FLAT_FIELDS_NONE]: 'Nothing on this page looks like a place to write.',
  [FLAT_FIELDS_TRUNCATED]: 'There were more than Monstera lists here, so this page may have others.',
  [FLAT_FIELDS_ALL_TEXT]:
    'A line or a wide box becomes a text field, a small square a tick box and a small circle a radio button. Use the Forms tools to draw a dropdown or a list.',
  [FLAT_FIELDS_ACCEPT]: '{count, plural, one {Add # field} other {Add # fields}}',
  [FLAT_FIELDS_FOUND]:
    '{count, plural, =0 {Found no new places for a field.} one {Found # place for a field.} other {Found # places for fields.}}',
  [FLAT_FIELDS_ALREADY]:
    '{count, plural, one {# place already has a field and was left out.} other {# places already have a field and were left out.}}',
  [FLAT_FIELDS_NONE_NEW]: 'Every place on this page that looks like a field already has one.',
  [FLAT_FIELDS_KIND_TEXT]: 'Text field',
  [FLAT_FIELDS_KIND_TICK]: 'Tick box',
  [FLAT_FIELDS_KIND_RADIO]: 'Radio button',
  [FLAT_FIELDS_ALL_PAGES]: 'Find on all pages',
  // ONE PLAIN SENTENCE, the owner's F3: what the document has, then what was found.
  [FLAT_FIELDS_HAS_FOUND]:
    '{fields, plural, one {This document has # field} other {This document has # fields}}, and Monstera found {count, plural, =0 {no new places} one {# new place} other {# new places}} for a field.',
  [FLAT_FIELDS_PAGE]: 'Page {page}',
  [EDIT_TEXT_COMMAND_TITLE]: 'Edit text on the page',
  [TEXT_EDIT_LAYER_LABEL]: 'Editable text on page {page}',
  // THE BLOCK'S OWN FIRST WORDS name it, so a person moving through the page
  // with Tab or a screen reader hears which text each outline holds.
  [TEXT_EDIT_BLOCK_LABEL]: 'Edit “{words}”',
  [TEXT_EDIT_EDITOR_LABEL]: 'Text being edited. Press Esc when you are done.',
  [TEXT_EDIT_NONE]: 'This page has no text that can be edited.',
  [TEXT_EDIT_UNREADABLE]: 'This page’s text is not readable, so it can’t be edited here.',
  [TEXT_EDIT_READ_FAILED]: 'Something went wrong in Monstera, so this page’s text can’t be edited yet. Your file is not changed.',
  [OBJECT_EDIT_READ_FAILED]:
    'Something went wrong in Monstera, so the pictures and shapes can’t be selected. Choose Edit object to try again.',
  [TEXT_EDIT_TRUNCATED]: 'This page has more text than can be outlined at once; some of it is not outlined.',
  [TEXT_EDIT_FORMS_DEEPER]: 'Some text on this page is placed too many layers deep to outline, so it is not outlined.',
  [TEXT_EDIT_FORMS_MORE]: 'This page repeats its drawings more often than can be outlined at once, so some of its text is not outlined.',
  [TEXT_EDIT_FORMS_UNNAMED]: 'Some text on this page is in a drawing whose name is too long to follow, so it is not outlined.',
  [TEXT_EDIT_COVERS]: 'The words you wrote now run over something else on this page. Press Ctrl+Z to put them back as they were.',
  // A SCAN HAS NO TEXT TO EDIT UNTIL IT IS READ (ADR-0181 Decision 9): the button runs the recognise command for this page,
  // so the words it finds are the ones the editor then offers.
  [TEXT_EDIT_RECOGNISE]: 'If this is a scan, recognise its words so they can be edited',
  // SAYS NOTHING CHANGED FIRST, then what to do: the editor stays open with the
  // words, so the person can change the ones the font cannot show.
  // SAID IN THE EDITOR AND IN THE PROBLEM DIALOG ALIKE, so it names no key: the editor adds its own hint beneath
  // (`TEXT_EDIT_REFUSED_HINT`), and both show the characters beside it (`TEXT_EDIT_CHARACTERS_LABEL`).
  [TEXT_EDIT_NOT_WRITABLE]: 'Nothing was changed: the font on this page can’t show some of the characters you typed.',
  [TEXT_EDIT_CHARACTERS_LABEL]: 'Can’t show',
  [TEXT_EDIT_REFUSED_HINT]: 'Change the words, or press Esc to put the text back.',
  [TEXT_EDIT_REFUSED_ESC_HINT]: 'Press Esc to put the text back.',
  // NOTHING CHANGED, then the way that works: this word is drawn in a way that cannot be changed on its own here, and
  // Edit text changes the line it is in.
  [TEXT_NOT_IN_PLACE]:
    'Nothing was changed: this word can’t be replaced on its own here. Use Edit text to change the line it is in.',
  // NOT "NO MATCHES": the find bar reads the page through another engine, so it can show a word drawn in two pieces
  // that no replacement reaches. Nothing changed, then what does: Edit text changes the line.
  [NOTHING_TO_REPLACE]:
    'Nothing was changed: no text Monstera can replace matched. A word drawn in two pieces can be changed with Edit text.',
  // WHAT IT WOULD HAVE COST, then what does it: the words after it would have to move, which Edit text does.
  [REPLACE_MOVES_LINE]:
    'Nothing was changed: the new words are a different width, and the text after them on the line would have to move, which Replace cannot do yet. Edit text can change this line.',
  [TEXT_UNCHANGED]: 'Nothing was changed: the text already says that.',
  [TEXT_EDIT_HELD]:
    'Nothing was changed, so the signatures still verify. Keep typing and you will be asked again when you finish, or press Esc to put the text back.',
  // THE OWNER'S OWN SENTENCE (Q7), and nothing promised that the editor cannot do: the words are all kept, and the way
  // to make them fit is to shorten them, which the open editor is for.
  [TEXT_EDIT_PAST_PAGE]: 'This text no longer fits on the page',
  [TEXT_EDIT_ROOM_TIP]: 'Tip: drag a side handle to widen the box before you type. Editing works better with room.',
  [TEXT_FORMAT_BOLD]: 'Bold',
  [TEXT_FORMAT_ITALIC]: 'Italic',
  [TEXT_FORMAT_UNDERLINE]: 'Underline',
  [TEXT_FORMAT_STRIKE]: 'Strikethrough',
  [TEXT_FORMAT_SUPERSCRIPT]: 'Superscript',
  [TEXT_FORMAT_SUBSCRIPT]: 'Subscript',
  [TEXT_FORMAT_ALIGN_LEFT]: 'Align left',
  [TEXT_FORMAT_ALIGN_CENTER]: 'Align centre',
  [TEXT_FORMAT_ALIGN_RIGHT]: 'Align right',
  [TEXT_FORMAT_ALIGN_JUSTIFY]: 'Justify',
  [TEXT_FORMAT_BULLETS]: 'Bullets',
  [TEXT_FORMAT_NUMBERING]: 'Numbering',
  [TEXT_FORMAT_INDENT_MORE]: 'Increase indent',
  [TEXT_FORMAT_INDENT_LESS]: 'Decrease indent',
  [TEXT_BLOCK_REMOVE]: 'Remove this text',
  [TEXT_MENU_LABEL]: 'Text editing',
  [TEXT_MENU_NO_SUGGESTIONS]: 'No suggestions',
  [TEXT_MENU_ADD_WORD]: 'Add “{word}” to the dictionary',
  [TEXT_MENU_JOIN_ABOVE]: 'Join with the text above',
  [TEXT_MENU_JOIN_BELOW]: 'Join with the text below',
  [TEXT_MENU_SPLIT]: 'Split the text before this paragraph',
  [ADD_TEXT_COMMAND_TITLE]: 'Add text',
  [HINT_ADD_TEXT]: 'Click the page where the new text should go, then type.',
  [TEXT_ADD_SURFACE]: 'Click where the new text should go',
  [TEXT_HANDLE_WIDTH]: 'Drag to change the width of the text',
  [TEXT_HANDLE_SCALE]: 'Drag to make the text bigger or smaller',
  [TEXT_HANDLE_MOVE]: 'Drag to move the text',
  [TEXT_HANDLE_TURN]: 'Drag to turn the text',
  [TEXT_FORMAT_FAMILY]: 'Font',
  [TEXT_FORMAT_FAMILY_RUN]: 'As on the page',
  [TEXT_FORMAT_SIZE]: 'Size in points',
  [TEXT_FORMAT_COLOUR_CUSTOM]: 'Other text colour',
  [TEXT_FORMAT_COLOUR_AUTO]: 'Text colour as on the page',
  [TEXT_FORMAT_COLOUR_BLACK]: 'Black',
  [TEXT_FORMAT_COLOUR_GREY]: 'Grey',
  [TEXT_FORMAT_COLOUR_RED]: 'Red',
  [TEXT_FORMAT_COLOUR_ORANGE]: 'Orange',
  [TEXT_FORMAT_COLOUR_GREEN]: 'Green',
  [TEXT_FORMAT_COLOUR_BLUE]: 'Blue',
  [TEXT_FORMAT_COLOUR_PURPLE]: 'Purple',
  [TEXT_FORMAT_SPACING]: 'Line spacing',
  [TEXT_FORMAT_HIGHLIGHT]: 'Highlight',
  [TEXT_FORMAT_HIGHLIGHT_NONE]: 'No highlight',
  [TEXT_FORMAT_HIGHLIGHT_CUSTOM]: 'Other highlight colour',
  [TEXT_HIGHLIGHT_YELLOW]: 'Yellow highlight',
  [TEXT_HIGHLIGHT_GREEN]: 'Green highlight',
  [TEXT_HIGHLIGHT_BLUE]: 'Blue highlight',
  [TEXT_HIGHLIGHT_PINK]: 'Pink highlight',
  [TEXT_HIGHLIGHT_ORANGE]: 'Orange highlight',
  [TEXT_FORMAT_CHARACTER_SPACING]: 'Character spacing in points',
  [TEXT_FORMAT_SPACE_AFTER]: 'Space after the paragraph in points',
  [FONT_PICKER_SEARCH]: 'Search fonts',
  [FONT_PICKER_LIST]: 'Fonts',
  [FONT_GROUP_DOCUMENT]: 'In this document',
  [FONT_GROUP_RECENT]: 'Recent',
  [FONT_GROUP_COMPUTER]: 'On this computer',
  [FONT_GROUP_BUNDLED]: 'Included with Monstera',
  [FONT_GROUP_BUILT_IN]: 'Built into PDF',
  [FONT_GROUP_CLOSEST]: 'Closest matches',
  [FONT_CLOSEST_CHOSEN]: 'Monstera’s choice',
  [FONT_STYLE_NEAREST]: '{family} has no {wanted}, so {nearest} is used.',
  [FONT_STYLE_REGULAR]: 'Regular',
  [FONT_STYLE_BOLD]: 'Bold',
  [FONT_STYLE_ITALIC]: 'Italic',
  [FONT_STYLE_BOLD_ITALIC]: 'Bold Italic',
  [FONT_GROUP_ALL]: 'All fonts',
  [FONT_LIST_UNREAD]: 'The fonts on this computer could not be listed, so the fonts every PDF has are offered.',
  [FONT_LIST_EMPTY]: 'No fonts were found on this computer.',
  // THE FAMILIES PAST THE LIST'S BOUND are the last by name, so a family a person cannot find is told apart from one
  // this computer does not have.
  [FONT_LIST_MORE]:
    '{count, plural, one {One more font family is on this computer than this list can hold: the last by name is not listed.} other {# more font families are on this computer than this list can hold: the last by name are not listed.}}',
  [FONT_LIST_READING]: 'Loading fonts…',
  [FONT_NONE_MATCH]: 'No font matches “{query}”.',
  [TEXT_PROPERTIES_LABEL]: 'Text being edited',
  [TEXT_PROPERTIES_HEADING]: 'Editing text',
  [TEXT_PROPERTIES_TEXT]: 'Text',
  [TEXT_PROPERTIES_BOX]: 'Box',
  // SAYS WHAT THE PAGE IS, not what the application cannot do. A reader looking
  // at words they cannot select has one question — why — and *this page is a
  // picture* answers it. It deliberately does not say *scanned*: the kernel
  // reports a raster and no text, which is also what a full-page diagram is,
  // and a message may not claim more than the reading behind it.
  [PAGE_IMAGE_ONLY]: 'This page is a picture, so there is no text to select or search.',
  [PAGE_OPENING]: 'Opening the document…',
  // WHAT IS MISSING, never why in an engine's words: the file is not changed, and the person can still save, print or
  // export it, where the picture travels with the file.
  [PAGE_PICTURE_NOT_SHOWN]: 'A picture on this page could not be shown here. It is still in the file.',
  [PAGE_NOT_DRAWN]: 'This page could not be drawn in full here. It is still in the file.',
  [WRITE_TEXT_BOX_LABEL]: 'Text box',
  // *TYPE ONTO THE PAGE* rather than *Text*, because the difference from the text box is exactly that there is no box
  // — the field's name is where a person using a screen reader learns which of the two they picked.
  [WRITE_TYPEWRITER_LABEL]: 'Type onto the page',
  [WRITE_CALLOUT_LABEL]: 'Callout',
  [WRITE_NOTE_LABEL]: 'Comment',
  [WRITE_TOO_LONG]: 'That is too long for one annotation. Shorten it, or use several.',
  [WRITE_COMMENT_EMPTY]: 'A comment can’t be empty. Type its words, or press Esc to keep the ones it had.',
  [WRITE_TOO_MANY_STYLES]:
    'This box has too many differently styled stretches of words. Make some of them the same, or use another box.',
  // SAYS WHAT IT REMOVES, not just "Delete" — the annotation panel's argument
  // one walk along. The rows beside it name similar fields, and a bare verb on
  // a list of similar rows is the label a person clicks on the wrong line. It
  // also says FIELD rather than value, because the two are different actions
  // and the control next to it performs the other one.
  // NAMES THE CONSEQUENCE, not the verb. "Flatten" is the operation's name in
  // every PDF tool and it says nothing to a person who has not met it, so the
  // label says what changes about their document — and the confirmation says
  // the part that cannot be taken back.
  [FORMS_FLATTEN]: 'Flatten form',
  [FORMS_FLATTEN_CONFIRM]:
    'Flattening draws every field’s contents onto the page and removes the form. The fields can no longer be filled in. Comments are not affected.',
  // WHERE A LINK GOES, under the pointer and as its name (ADR-0167): a page by its number, an address as it is shown.
  [LINK_ON_PAGE_TO_PAGE]: 'Go to page {page}',
  [LINK_ON_PAGE_TO_ADDRESS]: 'Open {address}',
  // WHERE A CLICK IS THE TOOL'S (Select, the link tools, a drawing tool): the same words, and how to follow it instead.
  [LINK_ON_PAGE_TO_PAGE_CTRL]: 'Go to page {page} · Ctrl+click to follow',
  [LINK_ON_PAGE_TO_ADDRESS_CTRL]: 'Open {address} · Ctrl+click to follow',
  // A WEB LINK ASKS FIRST, and names where it goes: invariant 24's *until the user asks, for that item*.
  [FOLLOW_LINK_TITLE]: 'Open this link?',
  [FOLLOW_LINK_EXPLAINS]: 'This link leaves the document. It goes to:',
  [FOLLOW_LINK_OPEN]: 'Open link',
  [FOLLOW_LINK_REFUSED]:
    'This link goes to a “{scheme}” address, which could run a program rather than show a page, so Monstera does not open it. Only web pages and email addresses are opened.',
  [FOLLOW_LINK_REFUSED_NO_SCHEME]:
    'This link’s address does not say what kind of address it is, so Monstera does not open it. Only web pages and email addresses are opened.',
  [LINK_FOLLOW_STALE]: 'The document changed before the link was opened. Click the link again.',
  [LINK_FOLLOW_GONE]: 'That link is no longer on the page.',
  [LINK_FOLLOW_TOO_LONG]: 'This link’s address is too long to open as written, so it was not opened.',
  [LINK_FOLLOW_NOT_OPENED]: 'Windows has no program to open this link with.',
  [LINK_FOLLOW_UNAVAILABLE]: 'Something went wrong in Monstera, so the link was not opened. Click it again.',
  [LINK_ADDED]: 'Link added.',
  [LINK_PROPERTIES_HEADING]: 'Link',
  [LINK_PROPERTIES_GOES_TO]: 'Goes to',
  [LINK_PROPERTIES_TO_PAGE]: 'A page',
  [LINK_PROPERTIES_TO_ADDRESS]: 'A web address',
  [LINK_PROPERTIES_APPLY]: 'Change where it goes',
  [LINK_PROPERTIES_FOLLOW]: 'Follow link',
  [LINK_PROPERTIES_NO_SUCH_PAGE]: 'Choose a page of this document, from 1 to {last}.',
  [FORM_FIELD_FILL_IN]: 'Fill in {name}',
  [FIELD_HIGHLIGHT_TITLE]: 'Highlight fields',
  [FIELD_HIGHLIGHT_DESCRIPTION]:
    'Shows a form’s fields with a light blue wash and its required fields with a red outline, so you can see where to write. The document is not changed.',
  // THE FIELD KEEPS WHAT WAS TYPED: the sentence says what the field expects, and nothing is thrown away.
  [FORM_FIELD_WANTS_NUMBER]: '{name} expects a number, such as {example}. What you typed is kept.',
  [FORM_FIELD_WANTS_BETWEEN]: '{name} expects a number from {min} to {max}. What you typed is kept.',
  [FORM_FIELD_WANTS_AT_LEAST]: '{name} expects a number of at least {min}. What you typed is kept.',
  [FORM_FIELD_WANTS_AT_MOST]: '{name} expects a number of at most {max}. What you typed is kept.',
  [FORM_FIELD_WANTS_PERCENT]: '{name} expects a percentage, such as {example}. What you typed is kept.',
  [FORM_FIELD_WANTS_DATE]: '{name} expects a date, such as {example}. What you typed is kept.',
  [FORM_FIELD_WANTS_TIME]: '{name} expects a time, such as {example}. What you typed is kept.',
  [FORM_FIELD_REQUIRED_EMPTY]: '{name} must be filled in.',
  [FORM_FIELD_REQUIRED_LEFT]:
    'The document was saved, and some required fields are still empty. The first is ready to fill, and every one is outlined in red on the page.',
  [FORM_BUTTON_NO_SCRIPTS]:
    'Monstera never runs a script or starts a program a form’s button is set to run, so that part of what this button does is left out. Every other part of the form works.',
  [BUTTON_PRESS_UNREAD]: 'This button changed while it was being pressed, so nothing was done. Press it again.',
  [OPEN_BUTTON_FILE_TITLE]: 'Open this file?',
  [OPEN_BUTTON_FILE_EXPLAINS]: 'This button opens the PDF named below, from the folder this document is in, in a new tab.',
  [OPEN_BUTTON_FILE_OPEN]: 'Open',
  [SUBMIT_FORM_TITLE]: 'Send this form?',
  [SUBMIT_FORM_EXPLAINS_WEB]: 'This button sends what is filled in on the form, as {format}, to this address:',
  [SUBMIT_FORM_EXPLAINS_MAIL]:
    'This button sends what is filled in on the form, as {format}, in a message to this address. Nothing is sent until you send the message from your mail app.',
  [SUBMIT_FORM_FIELDS_ALL]: 'Every field on the form is included.',
  [SUBMIT_FORM_FIELDS_SOME]: '{count, plural, one {This field is included:} other {These # fields are included:}}',
  [SUBMIT_FORM_SEND]: 'Send',
  [SUBMIT_FORM_OPEN_MAIL]: 'Open in my mail app',
  [SUBMIT_FORMAT_FDF]: 'FDF',
  [SUBMIT_FORMAT_XFDF]: 'XFDF',
  [SUBMIT_FORMAT_HTML]: 'web form data',
  [SUBMIT_FORMAT_PDF]: 'the whole PDF',
  [SUBMIT_FORM_SHARE]: 'Share with the file attached',
  [SUBMIT_FORM_COPY]: 'Copy address',
  [SUBMIT_FORM_ROUTES]:
    'Share with the file attached opens the Windows Share window: choose your mail app there, and send the message to the address above. Open in my mail app starts the message to that address for you.',
  [BUTTON_SUBMIT_SHARED]: 'Choose your mail app in the Share window, then send the message to the form’s address.',
  [BUTTON_SUBMIT_SHARE_UNAVAILABLE]: 'Sharing is not available here. Press the button again and choose Open in my mail app.',
  [BUTTON_SUBMIT_SHARE_FAILED]: 'The Share window did not open. Press the button again, or choose Open in my mail app.',
  [SUBMIT_FORM_EXPLAINS_WEB_WHOLE]:
    'This button sends the whole document as it is now, with everything filled in and any changes not yet saved, to this address:',
  [SUBMIT_FORM_EXPLAINS_MAIL_WHOLE]:
    'This button sends the whole document as it is now, with everything filled in and any changes not yet saved, in a message to this address. Nothing is sent until you send the message from your mail app.',
  [BUTTON_SUBMIT_MAIL_WITHOUT_DOCUMENT]:
    'A whole document cannot go inside an email link, so your mail app opened an empty message. Attach the document to it, or press the button again and choose Share with the file attached.',
  [BUTTON_SUBMIT_SENT]: 'The form was sent.',
  [BUTTON_SUBMIT_NOT_HTTPS]: 'The form was not sent. Monstera sends a form only to an address that starts with https://.',
  [BUTTON_SUBMIT_CREDENTIALS]: 'The form was not sent, because its address carries a user name or password.',
  [BUTTON_SUBMIT_BLOCKED]: 'The form was not sent, because its address is not on the public internet.',
  [BUTTON_SUBMIT_UNRESOLVABLE]: 'The form was not sent, because the website in its address could not be found.',
  [BUTTON_SUBMIT_UNREACHABLE]: 'The form was not sent, because the website did not answer. Check the connection and press the button again.',
  [BUTTON_SUBMIT_NOT_TAKEN]: 'The website did not accept the form. It may be closed or may want something else filled in.',
  [BUTTON_SUBMIT_MAIL_OPENED]: 'Your mail app has a new message with the form in it. Send it from there.',
  [BUTTON_SUBMIT_MAIL_WITHOUT_DATA]:
    'The form is too long to put in an email message, so your mail app opened an empty one. Save the form data, then attach the file to the message.',
  [BUTTON_SUBMIT_NOT_OPENED]: 'No mail app opened, so the form was not sent.',
  [BUTTON_SUBMIT_UNREPRESENTABLE]: 'The form holds a character XFDF cannot carry, so it was not sent.',
  [BUTTON_SUBMIT_UNAVAILABLE]: 'Something went wrong in Monstera, so the form was not sent. Press the button again.',
  [FORM_FIELD_PRESS]: 'Press {name}',
  [FORM_FIELD_SIGN]: 'Sign {name}',
  [FORM_SIGN_OFFER]: 'Sign this field',
  [FORM_SIGN_MARK]: 'Sign with a typed, drawn or picture signature',
  [FORM_SIGN_CERTIFICATE]: 'Sign with a certificate',
  [FORM_DATE_CALENDAR]: 'Calendar',
  [FORM_DATE_OPEN]: 'Choose a date',
  [FORM_DATE_EARLIER]: 'Previous month',
  [FORM_DATE_LATER]: 'Next month',
  [FORM_DATE_EARLIER_YEAR]: 'Previous year',
  [FORM_DATE_LATER_YEAR]: 'Next year',
  [FORM_DATE_EARLIER_DECADE]: 'Previous ten years',
  [FORM_DATE_LATER_DECADE]: 'Next ten years',
  [FORM_DATE_EARLIER_DECADES]: 'Earlier decades',
  [FORM_DATE_LATER_DECADES]: 'Later decades',
  [FORM_DATE_SHOW_MONTHS]: 'Choose a month',
  [FORM_DATE_SHOW_YEARS]: 'Choose a year',
  [FORM_DATE_SHOW_DECADES]: 'Choose ten years',
  [FORM_DATE_RANGE]: '{first}–{last}',
  [FORM_DATE_TODAY]: 'Today',
  [FLATTEN_FORM_TITLE]: 'Flatten the form',
  [FLATTEN_FORM_EXPLAINS]:
    'Flatten turns the form into an ordinary page. Whatever is typed or ticked stays exactly as it looks, but nobody can change it any more. Use it before you send a final copy. You can undo it until you close the document.',
  [FLATTEN_FORM_APPLY]: 'Flatten form',
  // THE TOOLS SAY "ADD", which separates them from the Forms panel's controls: those fill a field that exists, these put
  // one on the page, with a click or a drag.
  [FORM_FIELD_TEXT_TOOL_TITLE]: 'Add a text field',
  [FORM_FIELD_TEXT_TIP]:
    'Text field: click where people will type, or drag a box. Double click the tool to add several in a row, and press Esc to stop.',
  [FORM_FIELD_CHECKBOX_TIP]:
    'Tick box: click where people tick on or off, or drag a square. Double click the tool to add several in a row, and press Esc to stop.',
  [FORM_FIELD_RADIO_TIP]:
    'Radio buttons: click once for each choice. The choices you add in one go belong together and only one can be on. Press Esc when the group is done.',
  [FORM_FIELD_DROPDOWN_TIP]:
    'Dropdown: click where people pick one choice from a list, then set the choices in Properties.',
  [FORM_FIELD_LISTBOX_TIP]:
    'List box: click where a list of choices is shown, then set the choices in Properties.',
  [FORM_FIELD_BUTTON_TIP]: 'Button: click where a button goes. Set its words in Properties.',
  [FORM_FIELD_SIGNATURE_TIP]: 'Signature field: click where someone will sign later. It stays empty until they do.',
  [FORM_FIELD_DATE_TIP]: 'Date field: click where a date goes. It is written the way your computer writes dates.',
  [FORM_FIELD_CHECKBOX_TOOL_TITLE]: 'Add a tick box',
  [FORM_FIELD_RADIO_TOOL_TITLE]: 'Add radio buttons',
  [FORM_FIELD_DROPDOWN_TOOL_TITLE]: 'Add a dropdown',
  [FORM_FIELD_LISTBOX_TOOL_TITLE]: 'Add a list box',
  [FORM_FIELD_BUTTON_TOOL_TITLE]: 'Add a button',
  [FORM_FIELD_SIGNATURE_TOOL_TITLE]: 'Add a signature field',
  [FORM_FIELD_DATE_TOOL_TITLE]: 'Add a date field',
  // NAMES WHAT IS MISSING rather than what is wrong: the field is empty when
  // the dialog opens, so this is the first sentence a person reads.
  [FORM_FIELD_NAME_EMPTY]: 'Give the field a name so it can be filled in and read back.',
  [FORM_FIELD_NAME_TOO_LONG]: 'That name is too long.',
  // EXPLAINS THE DOT, because nothing about a trailing dot looks wrong. A dot
  // groups fields — measured, `owner.first` and `owner.second` are two fields
  // under one parent — so an empty piece asks for a group with no name.
  [FORM_FIELD_NAME_SEGMENT]:
    'A dot groups fields, so “owner.first” and “owner.second” belong together. Every piece between dots needs a name.',
  // THE KNOWN CAUSES a field cannot be created, said before anything is sent: a name the form already has, and a name
  // tangled up with another's through a dot.
  [FORM_FIELD_NAME_TAKEN]: 'This form already has a field with that name. Choose another name.',
  [FORM_FIELD_NAME_PARENT]:
    'That name clashes with another field, because a dot groups fields. Choose a name that is not the start of another field’s name, and does not start with one.',
  [FORMS_KIND_TEXT]: 'Text',
  [FORMS_KIND_CHECKBOX]: 'Tick box',
  [FORMS_KIND_RADIO]: 'Option',
  [FORMS_KIND_DROPDOWN]: 'Dropdown',
  [FORMS_KIND_LISTBOX]: 'List',
  [FORMS_KIND_SIGNATURE]: 'Signature',
  [FORMS_KIND_BUTTON]: 'Button',
  [FORMS_KIND_OTHER]: 'Field',
  // THE CONTROL'S WORDS, not the format's. `/Square` and `/Circle` are terms of
  // art; a person drew a rectangle and an ellipse, and the labels match the
  // tools that made them.
  [ANNOTATIONS_KIND_SQUARE]: 'Rectangle',
  [ANNOTATIONS_KIND_CIRCLE]: 'Ellipse',
  [ANNOTATIONS_KIND_LINE]: 'Line',
  [ANNOTATIONS_KIND_INK]: 'Freehand',
  [ANNOTATIONS_KIND_REDACT]: 'Redaction mark',
  // NAMES THE OBJECT, not who wrote it. A `/FreeText` from another application
  // is a text box too, and the row beside this label shows its words.
  [ANNOTATIONS_KIND_TEXT_BOX]: 'Text box',
  [ANNOTATIONS_KIND_STICKY_NOTE]: 'Note',
  [ANNOTATIONS_KIND_CARET]: 'Insertion mark',
  // ONE LABEL FOR THE POLYGON AND THE CLOUD, because the panel names the object
  // and both are `/Polygon`. A *Cloud* row would be this build's tool
  // vocabulary applied to a document somebody else wrote.
  [ANNOTATIONS_KIND_POLYGON]: 'Shape',
  [ANNOTATIONS_KIND_POLYLINE]: 'Connected lines',
  [EDITING_COLOUR_TITLE]: 'Annotation colour',
  [EDITING_AUTHOR_NAME_TITLE]: 'Your name for comments',
  // SAYS WHERE THE NAME GOES, because it leaves the machine in every document the person shares.
  [EDITING_AUTHOR_NAME_DESCRIPTION]:
    'Written into every comment and mark you make, and seen by anyone you share the document with. Leave it empty to use your Windows user name.',
  [EDITING_OPACITY_TITLE]: 'Annotation opacity',
  [EDITING_LINE_WIDTH_TITLE]: 'Annotation line width',
  [EDITING_FONT_SIZE_TITLE]: 'Annotation font size',
  [EDITING_TEXT_BOX_LOOK_TITLE]: 'How a new text box is set',
  [EDITING_CARET_SIZE_TITLE]: 'How tall a new insertion mark is',
  [PROPERTIES_CARET_SIZE]: 'Size',
  [EDITING_FONT_TITLE]: 'Annotation font',
  [EDITING_FONT_DESCRIPTION]:
    'The typeface new text boxes, callouts and typed text are set in. A font from this computer or one included with Monstera is saved inside the file, so the words look the same wherever it is opened. Callouts use the built-in font closest to it.',
  [EDITING_DIRECTION_TITLE]: 'Text direction',
  [EDITING_DIRECTION_DESCRIPTION]:
    'Which side the lines of new text boxes, callouts and typed text start from. Choose right to left for Hebrew, Arabic and other languages written from the right. Letters always appear in the right order and joined as the language needs, whichever you choose.',
  [EDITING_DIRECTION_OPTION_TITLES['left-to-right']]: 'Left to right',
  [EDITING_DIRECTION_OPTION_TITLES['right-to-left']]: 'Right to left',
  [EDITING_IMAGE_PAGES_TITLE]: 'Place images on',
  [EDITING_FALLBACK_FACE_TITLE]: 'Font for letters a document font lacks',
  [EDITING_FALLBACK_FACE_DESCRIPTION]: 'While you edit text, letters the document’s own font does not have are shown in this kind of font.',
  [STYLE_PANEL_LABEL]: 'Annotation style',
  // SAID RATHER THAN SHOWN AS ZERO. Six subtypes have no `/BS` at all, and a 0
  // reads as *no border* rather than *no such property* — which is what a person
  // would then try to set.
  [COMMENT_STYLES_NO_WIDTH]: 'This kind carries no line width.',
  // *EACH TOOL'S OWN* rather than *Automatic*, because that is what the state
  // means: a highlighter stays yellow and a caret stays red. *Automatic* would
  // suggest something is being worked out from the page.
  [STYLE_COLOUR_AUTO]: 'Each tool’s own',
  // *ANNOTATIONS* AND NOT v5-02's *highlights*: the four style settings are shared by every tool, so
  // naming the selected kind would promise a per-kind default nothing stores.
  [PROPERTIES_AS_DEFAULT]: 'Use as default for new annotations',
  [PROPERTIES_AUTHOR]: 'Author',
  [PROPERTIES_BLEND]: 'Blend',
  // THE FORMAT'S OWN NAMES, which are what every other PDF tool calls them.
  [PROPERTIES_BLEND_MULTIPLY]: 'Multiply',
  [PROPERTIES_BLEND_NORMAL]: 'Normal',
  [PROPERTIES_CREATED]: 'Created {when}',
  [PROPERTIES_COLOUR]: 'Colour',
  [PROPERTIES_OPACITY]: 'Opacity',
  [PROPERTIES_OPACITY_VALUE]: '{opacity, number, percent}',
  [PROPERTIES_LINE_WIDTH]: 'Line width',
  [PROPERTIES_WIDTH_VALUE]: '{width, number} pt',
  [PROPERTIES_FONT_SIZE]: 'Font size',
  [PROPERTIES_COMMENT_DETAILS]: 'Comment details',
  [PROPERTIES_TEXT_COLOUR]: 'Text colour',
  [PROPERTIES_FONT]: 'Font',
  [PROPERTIES_BOX_FILL]: 'Fill the box',
  [PROPERTIES_BOX_FILL_COLOUR]: 'Fill colour',
  [PROPERTIES_BOX_PADDING]: 'Padding',
  [PROPERTIES_BOX_BORDER_STYLE]: 'Border style',
  [PROPERTIES_BOX_BORDER_SOLID]: 'Solid',
  [PROPERTIES_BOX_BORDER_DASHED]: 'Dashed',
  [PROPERTIES_COMMENT]: 'Comment',
  [PROPERTIES_NEW_HEADING]: 'New annotations',
  [PROPERTIES_NEW_HINT]: 'These set how the next annotation is drawn. Select one on the page to change it.',
  [PROPERTIES_WHERE]: '{count, plural, one {Page {page}} other {# selected · page {page}}}',
  [PROPERTIES_ACTIONS]: 'Selected annotation',
  [PROPERTIES_CUSTOM_COLOUR]: 'Custom colour',
  [PROPERTIES_COLOUR_YELLOW]: 'Yellow',
  [PROPERTIES_COLOUR_GREEN]: 'Green',
  [PROPERTIES_COLOUR_BLUE]: 'Blue',
  [PROPERTIES_COLOUR_PINK]: 'Pink',
  [PROPERTIES_COLOUR_ORANGE]: 'Orange',
  [PROPERTIES_COLOUR_PURPLE]: 'Purple',
  [PROPERTIES_COLOUR_RED]: 'Red',
  [PROPERTIES_COLOUR_GREY]: 'Grey',
  [ANNOTATIONS_KIND_CALLOUT]: 'Callout',
  [ANNOTATIONS_KIND_TYPEWRITER]: 'Typed text',
  // NAMED AS MEASUREMENTS rather than as the shapes they are: the file itself
  // says so through `/IT`, and a reader scanning the list wants to know which
  // lines are dimensions.
  [ANNOTATIONS_KIND_MEASURE_DISTANCE]: 'Distance',
  [ANNOTATIONS_KIND_MEASURE_AREA]: 'Area',
  [ANNOTATIONS_KIND_MEASURE_PERIMETER]: 'Perimeter',
  [ANNOTATIONS_KIND_STAMP]: 'Stamp',
  [STAMP_TOOL_TITLE]: 'Stamp',
  [STAMP_DIALOG_TITLE]: 'Choose a stamp',
  [STAMP_DIALOG_CHOICES]: 'Stamps',
  [STAMP_DIALOG_APPLY]: 'Add stamp',
  [STAMP_DIALOG_MINE]: 'Your stamps',
  [STAMP_DIALOG_MINE_EMPTY]: 'Pictures you add are kept here for next time.',
  [STAMP_DIALOG_ADD_PICTURE]: 'Add a picture…',
  [STAMP_DIALOG_REMOVE]: 'Remove {name}',
  [LIBRARY_FULL]: 'Your library holds {limit} already. Remove one to keep another. Nothing was added.',
  [STAMP_TITLES.approved]: 'APPROVED',
  [STAMP_TITLES['not-approved']]: 'NOT APPROVED',
  [STAMP_TITLES.draft]: 'DRAFT',
  [STAMP_TITLES.final]: 'FINAL',
  [STAMP_TITLES.confidential]: 'CONFIDENTIAL',
  [STAMP_TITLES['for-review']]: 'FOR REVIEW',
  [STAMP_TITLES.void]: 'VOID',
  [STAMP_TITLES.copy]: 'COPY',
  [MEASURE_DISTANCE_TOOL_TITLE]: 'Measure distance',
  [MEASURE_AREA_TOOL_TITLE]: 'Measure area',
  [MEASURE_PERIMETER_TOOL_TITLE]: 'Measure perimeter',
  [MEASURE_RATIO_TITLE]: 'Drawing scale, 1 to',
  [MEASURE_RATIO_DESCRIPTION]: 'What one of the unit on the page stands for: 100 for a plan drawn at 1:100, 1 to measure the page itself.',
  [MEASURE_UNIT_TITLE]: 'Measurement unit',
  [TYPEWRITER_TOOL_TITLE]: 'Typewriter',
  [CALLOUT_TOOL_TITLE]: 'Callout',
  [ANNOTATIONS_KIND_HIGHLIGHT]: 'Highlight',
  [ANNOTATIONS_KIND_UNDERLINE]: 'Underline',
  [ANNOTATIONS_KIND_STRIKEOUT]: 'Strikethrough',
  [HIGHLIGHT_TOOL_TITLE]: 'Highlight text',
  [HIGHLIGHT_AREA_TOOL_TITLE]: 'Highlight an area of the page',
  [RIBBON_HIGHLIGHT_AREA]: 'Highlight area',
  [UNDERLINE_TOOL_TITLE]: 'Underline text',
  // *STRIKETHROUGH* IN THE CONTROL AND `/StrikeOut` IN THE FILE. The format's
  // name is not the word a reader uses, and this row is the reader's. The SAME
  // word as the ribbon, the menu and the comments list say, in the tool's
  // "… text" form beside Highlight text and Underline text.
  [STRIKEOUT_TOOL_TITLE]: 'Strikethrough text',
  // ONLY THE FOREIGN ROWS ARE LABELLED, because *this application wrote this*
  // is the ordinary case in a panel a person reached from their own drawing
  // tools, and a badge on every row is a badge nobody reads. What is worth
  // saying is that a mark came from somewhere else before they change it.
  [ANNOTATIONS_FOREIGN]: 'Came with the document',
  [POLYGON_TOOL_TITLE]: 'Polygon',
  [POLYLINE_TOOL_TITLE]: 'Connected lines',
  [CLOUD_TOOL_TITLE]: 'Cloud',
  // *ERASE ANNOTATION* RATHER THAN *ERASER*, because this removes a whole mark
  // and does not rub away part of a stroke — which is what an eraser does in
  // every drawing application a reader is coming from. The control says what
  // happens; the row's name is not the promise.
  [ERASER_TOOL_TITLE]: 'Erase annotation',
  // *SELECT ANNOTATIONS*, because this build has another selection — text — and
  // a bare *Select* in a palette beside the Edit ribbon would be the wrong one
  // for the reader who most needs the right one.
  [SELECT_TOOL_TITLE]: 'Select annotations',
  // EACH A SENTENCE about the gesture the tool's controller takes, read from it (a click a drag tool ignores is not
  // offered); the status line adds how to stop.
  [HINT_DRAG_SHAPE]: 'Click, drag, let go: your shape is on the page.',
  [HINT_DRAG_REDACT]: 'Drag over whatever you want gone for good.',
  [HINT_DRAG_LINE]: "Click, drag, let go: there's your line.",
  [HINT_INK]: 'Hold the button down and draw, just like a pen.',
  [HINT_MEASURE_DISTANCE]: 'Drag from one point to the other to see how far apart they are.',
  [HINT_CLOSED_CORNERS]: 'Click each corner, then click the first one again (or double-click) to close it.',
  [HINT_OPEN_CORNERS]: 'Click each point, then double-click or press Enter when you are done.',
  [HINT_TEXT_BOX]: 'Drag out a box, then type your words in it.',
  [HINT_TYPEWRITER]: 'Click where the words start, or drag a box, then type away.',
  [HINT_NOTE]: 'Click where the comment should sit.',
  [HINT_CARET]: 'Click the spot where something is missing.',
  [HINT_HIGHLIGHT]: 'Select the words you want to stand out.',
  [HINT_HIGHLIGHT_AREA]: 'Drag a box over the part of the page you want to stand out, such as a picture or a scan.',
  [PAGE_PLACEMENT_WHERE]: 'Where',
  [PAGE_PLACEMENT_SIDE]: 'Before or after',
  [PAGE_PLACEMENT_WHICH]: 'Which page',
  [PAGE_PLACEMENT_BEFORE]: 'Before',
  [PAGE_PLACEMENT_AFTER]: 'After',
  [PAGE_PLACEMENT_FIRST]: 'The first page',
  [PAGE_PLACEMENT_LAST]: 'The last page',
  [PAGE_PLACEMENT_PAGE]: 'Page',
  [PAGE_PLACEMENT_NUMBER]: 'Page number',
  [PAGE_PLACEMENT_RANGE]: 'Choose a page of this document, from 1 to {last}.',
  [INSERT_BLANK_PAGE_DIALOG_TITLE]: 'Insert blank pages',
  [INSERT_BLANK_PAGE_COUNT]: 'How many pages',
  [INSERT_BLANK_PAGE_COUNT_RANGE]: 'Type a number of pages from 1 to {limit}.',
  [INSERT_BLANK_PAGE_APPLY]: 'Insert',
  [INSERT_IMAGES_DIALOG_TITLE]: 'Insert images',
  [INSERT_IMAGES_NOTE]:
    'Each image becomes a page, in the order of the file names. Monstera saves the pages as a PDF where you choose, opens it beside this document, and puts its pages here. Undo takes them all out again.',
  [INSERT_IMAGES_APPLY]: 'Choose images…',
  [HINT_UNDERLINE]: 'Select the words you want underlined.',
  [HINT_STRIKEOUT]: 'Select the words you want crossed out.',
  [HINT_REDACT_TEXT]: 'Select the words you want gone for good.',
  [HINT_CALLOUT]: 'Click what it points at, then click or drag where the words go.',
  [HINT_LINK]: 'Drag over the spot that should become a link.',
  [HINT_STAMP]: 'Drag out a box and the stamp fills it.',
  [HINT_ERASER]: 'Click a mark to rub it out.',
  [HINT_SELECT]: 'Click a mark to pick it, or drag around a few at once.',
  [HINT_SNAPSHOT]: 'Drag over an area to keep it as a picture.',
  [HINT_READ_REGION]: 'Drag over an area and Monstera reads the words in it.',
  [HINT_IMAGE]: 'Drag out a box and the picture goes inside it.',
  [HINT_SIGNATURE_FIELD]: 'Drag out a box where the signature will go. You add your signature and your certificate next.',
  [HINT_BARCODE]: 'Drag out a box where the barcode should sit.',
  [HINT_SIGNATURE]: 'Click where your signature belongs. This is a picture, not a digital signature.',
  [HINT_FORM_FIELD]: 'Click where the field goes, or drag out a box for it. Rename it in Properties.',
  [HINT_HAND]: 'Drag to slide the page around.',
  [HINT_EDIT_TEXT]: 'Click a block of words and start changing them.',
  [HINT_EDIT_FIELDS]: 'Click a field to select it, drag it to move it, or drag a handle to resize it.',
  [HINT_EDIT_OBJECTS]: 'Click an object to pick it, drag it to move it, or drag a handle to resize it.',
  // EDIT OBJECT (ADR-0264): the layer, each outline, and what a page says while it is read or holds nothing to outline.
  [OBJECT_EDIT_LAYER_LABEL]: 'Objects on page {page}',
  // WHAT IT IS AND WHICH OF HOW MANY, so a person moving through the outlines with Tab hears where they are.
  [OBJECT_EDIT_OUTLINE]: '{kind}, {position} of {count}',
  [OBJECT_EDIT_FINDING]: 'Finding objects…',
  [OBJECT_EDIT_NONE_ALL]: 'This page has nothing Monstera can pick.',
  [OBJECT_EDIT_NONE_TEXT]: 'This page has no text Monstera can pick.',
  [OBJECT_EDIT_NONE_IMAGES]: 'This page has no images.',
  [OBJECT_EDIT_NONE_SHAPES]: 'This page has no shapes.',
  [OBJECT_EDIT_TRUNCATED]: 'There was more on this page than Monstera can outline, so it may have other objects.',
  // READ IN TWO PLACES, so each says the verb: under *Edit object* in the ribbon's menu, and alone in the palette.
  [EDIT_OBJECTS_ALL_TITLE]: 'Edit all objects',
  [EDIT_OBJECTS_TEXT_TITLE]: 'Edit text objects',
  [EDIT_OBJECTS_IMAGES_TITLE]: 'Edit images',
  [EDIT_OBJECTS_SHAPES_TITLE]: 'Edit shapes',
  [RIBBON_EDIT_OBJECT]: 'Edit object',
  // A CAPTION IS NOT A COUNT: the menu's name comes first so the plural rule has nothing to read (ADR-0241's correction).
  [RIBBON_MENU_CHOICES]: 'Choices for {menu}',
  [OBJECT_FORWARD_TITLE]: 'Bring forward',
  [OBJECT_BACKWARD_TITLE]: 'Send backward',
  [PROPERTIES_OBJECT_HEADING]: 'Object',
  [PROPERTIES_OBJECT_KIND]: 'Kind',
  [PROPERTIES_OBJECT_COLOUR]: 'Colour',
  // SAYS WHAT CAN AND CANNOT CHANGE: a picture or a group keeps its own colours in this version (ADR-0264).
  [PROPERTIES_OBJECT_NO_COLOUR]: 'Pictures and groups keep their own colours. Shapes and text can be recoloured.',
  [PROPERTIES_OBJECT_NONE_HINT]: 'Click an object on the page to pick it.',
  // THE KINDS, as words a person recognises rather than PDF's vocabulary: a *path* is a shape, and a form XObject is a
  // group, since calling it a form would be taken for a fillable one. A picture a person placed is an image to them.
  [OBJECT_KIND_TEXT]: 'Text',
  [OBJECT_KIND_PATH]: 'Shape',
  [OBJECT_KIND_IMAGE]: 'Image',
  [OBJECT_KIND_SHADING]: 'Gradient',
  [OBJECT_KIND_FORM]: 'Group',
  [OBJECT_KIND_PICTURE]: 'Image',
  [EDIT_FIELDS_TITLE]: 'Edit fields',
  [EDIT_FIELDS_TIP]:
    'Edit fields: select, move and resize the form’s fields, and copy, paste or delete them. Press Esc to go back to filling the form.',
  [RIBBON_EDIT_FIELDS]: 'Edit fields',
  [FIELD_DESIGN_LAYER_LABEL]: 'Form fields on page {page}',
  [FIELD_DESIGN_BOX]: 'Field {name}',
  [FIELD_DUPLICATE_TITLE]: 'Duplicate field',
  [FIELD_PROPERTIES_TITLE]: 'Field properties',
  [FIELD_PROPS_SECTION_GENERAL]: 'General',
  [FIELD_PROPS_SECTION_APPEARANCE]: 'Appearance',
  [FIELD_PROPS_SECTION_OPTIONS]: 'Options',
  [FIELD_PROPS_SECTION_FORMAT]: 'Format',
  [FIELD_PROPS_SECTION_CALCULATE]: 'Calculate',
  [FIELD_PROPS_VISIBILITY]: 'Shown',
  [FIELD_PROPS_VISIBILITY_VISIBLE]: 'Visible',
  [FIELD_PROPS_VISIBILITY_HIDDEN]: 'Hidden',
  [FIELD_PROPS_VISIBILITY_NO_PRINT]: 'Visible but not printed',
  [FIELD_PROPS_ALIGNMENT]: 'Alignment',
  [FIELD_PROPS_BORDER_STYLE]: 'Border style',
  [FIELD_PROPS_BORDER_SOLID]: 'Solid',
  [FIELD_PROPS_BORDER_DASHED]: 'Dashed',
  [FIELD_PROPS_BORDER_BEVELED]: 'Bevelled',
  [FIELD_PROPS_BORDER_INSET]: 'Inset',
  [FIELD_PROPS_BORDER_UNDERLINE]: 'Underline',
  [FIELD_PROPS_CHECK_STYLE]: 'Check style',
  [FIELD_PROPS_CHECK_CHECK]: 'Check',
  [FIELD_PROPS_CHECK_CIRCLE]: 'Circle',
  [FIELD_PROPS_CHECK_CROSS]: 'Cross',
  [FIELD_PROPS_CHECK_DIAMOND]: 'Diamond',
  [FIELD_PROPS_CHECK_SQUARE]: 'Square',
  [FIELD_PROPS_CHECK_STAR]: 'Star',
  [FIELD_PROPS_VALIDATION]: 'Validate',
  [FIELD_PROPS_VALIDATION_LEAST]: 'Least',
  [FIELD_PROPS_VALIDATION_MOST]: 'Most',
  [FIELD_PROPS_VALIDATION_SCRIPT]: 'Validate: this field has a script of its own, which is kept and not run.',
  [FIELD_PROPS_ALIGNMENT_LEFT]: 'Left',
  [FIELD_PROPS_ALIGNMENT_CENTRE]: 'Centre',
  [FIELD_PROPS_ALIGNMENT_RIGHT]: 'Right',
  [FIELD_PROPS_MAX_LENGTH]: 'Most characters (0 for no limit)',
  [FIELD_PROPS_COMB]: 'One character per box',
  [FIELD_PROPS_MASKED]: 'Hide what is typed (password)',
  [FIELD_PROPS_EDITABLE]: 'Allow typing',
  [FIELD_PROPS_MULTI_SELECT]: 'Allow several',
  [FIELD_PROPS_SPELL_CHECK]: 'Check spelling',
  [FIELD_PROPS_TEXT_COLOUR]: 'Text colour',
  [FIELD_PROPS_TEXT_COLOUR_BLACK]: 'Black',
  [FIELD_PROPS_BUTTON_LABEL]: 'Words on the button',
  [FIELD_PROPS_ACTION_OTHER]:
    'This button holds a script or another action Monstera never runs. It is kept exactly as the document has it, so the actions are not changed here.',
  [BUTTON_ACTIONS_LABEL]: 'Actions',
  [BUTTON_ACTIONS_NONE]: 'This button does nothing yet. Add an action to choose what a press does.',
  [BUTTON_ACTIONS_READING]: 'Reading what this button does…',
  [BUTTON_ACTION_ROW]: '{when}: {what}',
  [BUTTON_ACTION_KEPT_ROW]: '{when}: {what} (kept as it is, never run)',
  [BUTTON_ACTION_ADD]: 'Add action',
  [BUTTON_ACTION_EDIT]: 'Edit action {number}',
  [BUTTON_ACTION_UP]: 'Move action {number} up',
  [BUTTON_ACTION_DOWN]: 'Move action {number} down',
  [BUTTON_ACTION_REMOVE]: 'Remove action {number}',
  [BUTTON_ACTION_WHEN]: 'When',
  [BUTTON_ACTION_DO]: 'Do',
  [BUTTON_ACTION_SAVE]: 'Save action',
  [BUTTON_ACTION_CANCEL]: 'Cancel',
  [BUTTON_ACTION_FULL]: '{count, plural, one {A button can hold # action.} other {A button can hold # actions.}} Remove one to add another.',
  [BUTTON_TRIGGER_UP]: 'Pressed and let go',
  [BUTTON_TRIGGER_DOWN]: 'Pressed down',
  [BUTTON_TRIGGER_ENTER]: 'Pointer moves onto it',
  [BUTTON_TRIGGER_EXIT]: 'Pointer moves off it',
  [BUTTON_ACTION_KIND_RESET]: 'Reset the form',
  [BUTTON_ACTION_KIND_GO_TO]: 'Go to a page',
  [BUTTON_ACTION_PAGE]: 'Page',
  [BUTTON_ACTION_PAGE_RANGE]: 'Choose a page from 1 to {count}.',
  [BUTTON_ACTION_VIEW]: 'Show it',
  [BUTTON_VIEW_KEEP]: 'At the zoom in use',
  [BUTTON_VIEW_FIT]: 'Whole page',
  [BUTTON_VIEW_FIT_WIDTH]: 'Page width',
  [BUTTON_SUMMARY_GO_TO]: 'Go to page {page}',
  [BUTTON_ACTION_KIND_LINK]: 'Open a web link',
  [BUTTON_ACTION_ADDRESS]: 'Web address',
  [BUTTON_ACTION_ADDRESS_HTTPS]: 'Type a whole address that starts with https://. Monstera asks before it opens one.',
  [BUTTON_SUMMARY_LINK]: 'Open {address}',
  [BUTTON_ACTION_KIND_PRINT]: 'Print the document',
  [BUTTON_ACTION_PRINT_NOTE]: 'The Print window opens, as it does from the ribbon. Nothing is printed until Print is chosen there.',
  [BUTTON_ACTION_KIND_IMPORT]: 'Import form data',
  [BUTTON_ACTION_KIND_SHOW_HIDE]: 'Show or hide fields',
  [BUTTON_ACTION_KIND_SUBMIT]: 'Submit the form',
  [BUTTON_ACTION_KIND_OPEN_FILE]: 'Open a file',
  [BUTTON_ACTION_OPEN_FILE]: 'PDF in the same folder',
  [BUTTON_ACTION_OPEN_FILE_RULE]: 'Type one file name that ends in .pdf, with no folder in it.',
  [BUTTON_ACTION_OPEN_FILE_NOTE]:
    'Pressing the button asks first, then opens that PDF from the folder this document is in, in a new tab. Monstera opens only a PDF, and never starts a program.',
  [BUTTON_SUMMARY_OPEN_FILE]: 'Open {file}',
  [BUTTON_ACTION_SUBMIT_TO]: 'Send to',
  [BUTTON_ACTION_SUBMIT_TO_RULE]: 'Type a whole address that starts with https:// or mailto:.',
  [BUTTON_ACTION_SUBMIT_AS]: 'Send as',
  [BUTTON_ACTION_SUBMIT_NOTE]:
    'Pressing the button asks first, naming the address and the fields. An email address opens the mail app with the form in a new message, and nothing is sent until it is sent there.',
  [BUTTON_ACTION_SUBMIT_WHOLE_NOTE]:
    'The whole document is sent as it is at the press, with every field in it and any changes not yet saved.',
  [BUTTON_SUMMARY_SUBMIT]: 'Send to {address}',
  [BUTTON_ACTION_HIDE]: 'Hide them',
  [BUTTON_ACTION_SHOW]: 'Show them',
  [BUTTON_ACTION_FIELDS_NONE]: 'Tick at least one field.',
  [BUTTON_ACTION_FIELDS_LIMIT_SOME]: '{count, plural, one {Tick up to # field.} other {Tick up to # fields.}}',
  [BUTTON_SUMMARY_HIDE]: 'Hide {count, plural, one {# field} other {# fields}}',
  [BUTTON_SUMMARY_SHOW]: 'Show {count, plural, one {# field} other {# fields}}',
  [BUTTON_ACTION_FILE]: 'File name for other PDF readers',
  [BUTTON_ACTION_FILE_NOTE]: 'In Monstera, pressing the button asks the person to choose an FDF file, as Import form data does from the ribbon. Other readers look for this file beside the document.',
  [BUTTON_ACTION_FILE_NAME]: 'Type one file name, with no folder in it.',
  [BUTTON_ACTION_FIELDS_ALL]: 'Every field',
  [BUTTON_ACTION_FIELDS_CHOSEN]: 'Only the fields ticked below',
  [BUTTON_ACTION_FIELDS]: 'Fields',
  [BUTTON_ACTION_FIELDS_LIMIT]: '{count, plural, one {Tick up to # field} other {Tick up to # fields}}, or choose Every field.',
  [BUTTON_SUMMARY_RESET_ALL]: 'Reset every field',
  [BUTTON_SUMMARY_RESET_SOME]: 'Reset {count, plural, one {# field} other {# fields}}',
  [FIELD_PROPS_GROUP_NAME]: 'Group name',
  [FIELD_PROPS_RADIO_VALUES]: 'Each option’s value, one per line, in the order the options sit',
  [FORM_SETTINGS_TITLE]: 'Form',
  [FORM_SETTINGS_HINT]: 'Select a field on the page or in the Fields list to see and change its properties.',
  [DELETE_FIELDS_TITLE]: 'Delete fields',
  [DELETE_FIELDS_EXPLAINS]:
    '{count, plural, other {# fields are selected.}} They and anything typed in them will be removed from the form. Undo brings them back.',
  [DELETE_FIELDS_APPLY]: 'Delete the fields',
  [RESET_FORM_TITLE]: 'Reset form',
  [RESET_FORM_TIP]: 'Reset form: clears everything typed or ticked in this form, so you can start again. You are asked first.',
  [RESET_FORM_DIALOG_TITLE]: 'Reset this form?',
  [RESET_FORM_EXPLAINS]:
    'This clears everything typed or ticked in this form, putting every field back as the form started. Signatures stay as they are. Undo brings it all back.',
  [RESET_FORM_APPLY]: 'Reset form',
  [TOAST_FORM_RESET]: 'Form reset. Save to keep the change.',
  [SNAPSHOT_TOOL_TITLE]: 'Snapshot a region',
  [PLACE_IMAGE_TOOL_TITLE]: 'Place an image',
  // SAYS WHAT THE DRAG PRODUCES. "OCR region" is the row's name and means nothing
  // to a reader who has not met the acronym; the words it puts on the page are what
  // they are after.
  [OCR_REGION_TOOL_TITLE]: 'Recognise text in a box',
  // THE SERVICE IS NAMED AND SO IS THE SENDING. What a reader is choosing here
  // is that this part of their document leaves the machine, and a title like
  // "Recognise with better accuracy" would hide the only thing about this
  // control they could not work out for themselves.
  [CLOUD_REGION_TOOL_TITLE]: 'Send a box to Azure to recognise',
  [LINK_ADDRESS_TOOL_TITLE]: 'Link to a web address',
  [LINK_PAGE_TOOL_TITLE]: 'Link to a page',
  [DOCUMENT_PASSWORD_TITLE]: 'This document is protected',
  [DOCUMENT_PASSWORD_ASKS]: '{name} needs a password before it can be opened.',
  [DOCUMENT_PASSWORD_LABEL]: 'Password',
  [DOCUMENT_PASSWORD_APPLY]: 'Open document',
  [DOCUMENT_PASSWORD_EMPTY]: 'Type the password to open this document.',
  [DOCUMENT_PASSWORD_WRONG]: 'That password did not open the document. Try again.',
  [DOCUMENT_PASSWORD_TOO_LONG]: 'That is longer than any password this format can carry.',

  [LINK_ADDRESS_LABEL]: 'Address',
  [LINK_ADDRESS_EMPTY]: 'Type the address this link should open.',
  [LINK_ADDRESS_TOO_LONG]: 'That address is too long to store.',
  // NAMES WHAT IS ACCEPTED rather than what was wrong, because the person is
  // about to type again and the useful sentence is the one that says what to
  // type. The three schemes are the ones this build will write into a document
  // that leaves this machine.
  [LINK_ADDRESS_SCHEME]: 'Links can open a web page or an email address: start with https://, http:// or mailto:.',
  [LINK_PAGE_LABEL]: 'Page number',
  [LINK_PAGE_EMPTY]: 'Type the page this link should go to.',
  [LINK_PAGE_TOO_LONG]: 'That is not a page number.',
  [LINK_PAGE_NOT_A_NUMBER]: 'Type a page number, counting from 1.',
  [DELETE_SELECTION_TITLE]: 'Delete selection',
  [SELECTION_PROPERTIES_TITLE]: 'Properties',
  // ONE NAME FOR BOTH STEPS. The coarse nudge is the same command with Shift
  // held, and a second entry reading *Move selection left further* would be
  // catalogue noise for a distinction the chord already makes.
  [NUDGE_LEFT_TITLE]: 'Move selection left',
  [NUDGE_RIGHT_TITLE]: 'Move selection right',
  [NUDGE_UP_TITLE]: 'Move selection up',
  [NUDGE_DOWN_TITLE]: 'Move selection down',
  // THE FIELD OPENS HOLDING WHAT THE MARK SAYS, and its name is what is in it.
  [WRITE_EDIT_COMMENT_LABEL]: 'Comment',
  [EDIT_SELECTION_TITLE]: 'Edit comment…',
  // ANSWERING SOMEBODY, so the field is named for the exchange rather than for the page: it collects a reply to a
  // comment that is already there, and *Comment* over it would describe a mark of its own.
  [WRITE_REPLY_LABEL]: 'Your reply',
  [REPLY_SELECTION_TITLE]: 'Reply…',
  // THE ROW SAYS IT IS AN ANSWER, because the panel is a flat list and two
  // marks at the same spot are otherwise indistinguishable from a duplicate.
  [ANNOTATIONS_REPLY_ROW]: 'Reply',
  [TOOL_TEXT_BOX_TITLE]: 'Text box',
  [TOOL_STICKY_NOTE_TITLE]: 'Note',
  [TOOL_CARET_TITLE]: 'Insertion mark',
  // WHAT IT IS RATHER THAN WHAT IT IS NOT. A row reading *Unknown* tells a
  // reader the application is confused; *Annotation* tells them a comment is
  // there and which page to look at, which is what the panel is for.
  [ANNOTATIONS_KIND_OTHER]: 'Annotation',
  [STATUS_GO_TO]: 'Go to page',
  // NAMES THE RANGE. "That page does not exist" leaves a reader guessing where
  // the document ends, and the count is on screen a few pixels away only while
  // they are looking at it rather than at the field they just typed into.
  [STATUS_GO_TO_OUTSIDE]: 'This document has pages 1 to {count}.',
  [GO_TO_TITLE]: 'Go to page',
  [STATUS_LABEL]: 'Document status',
  [STATUS_PAGE_OF]: 'Page {page} of {count}',
  [STATUS_ZOOM]: '{percent}%',
  [STATUS_PAGE_TOTAL]: '/ {count}',
  [STATUS_NAVIGATION]: 'Page navigation',
  [STATUS_ZOOM_GROUP]: 'Zoom',
  [STATUS_CHROME_GROUP]: 'Panels and Float bar',
  [STATUS_PAGES]: '{count, plural, one {# page} other {# pages}}',
  [STATUS_SIZE_KB]: '{size, number} KB',
  [STATUS_SIZE_MB]: '{size, number} MB',
  [STATUS_UNSAVED]: 'Unsaved changes',
  [STATUS_SAVED]: 'Saved',
  [STATUS_SAVED_JUST_NOW]: 'Saved just now',
  [STATUS_SAVED_MINUTES]: '{count, plural, one {Saved 1 min ago} other {Saved # min ago}}',
  [STATUS_SAVED_HOURS]: '{count, plural, one {Saved 1 hr ago} other {Saved # hr ago}}',
  [STATUS_SAVED_DAYS]: '{count, plural, one {Saved 1 day ago} other {Saved # days ago}}',
  [TAB_UNSAVED]: 'Unsaved changes',
  [WINDOW_TITLE]: 'Monstera PDF Editor',
  [WINDOW_TITLE_DOCUMENT]: '{file} — Monstera PDF Editor',
  [WINDOW_TITLE_UNSAVED]: '{file} ● — Monstera PDF Editor',
  [TOAST_DISMISS]: 'Dismiss',
  [TOAST_SAVED]: 'Saved',
  [TOAST_COPY_SAVED]: 'Copy saved',
  [TOAST_SMALLER_COPY_SAVED]: 'Smaller copy saved',
  [TOAST_PAGES_SAVED]: 'Pages saved',
  [TOAST_SHOW_IN_FOLDER]: 'Show in folder',
  [TOAST_COPIED]: 'Copied',
  [REGION_READ_TITLE]: 'Words read from the box',
  [REGION_READ_ENGINE_TESSERACT]: 'this computer',
  [REGION_READ_ENGINE_CLAUDE]: 'Claude',
  [REGION_READ_ENGINE_AZURE]: 'Azure',
  [REGION_READ_READING]: 'Reading the box with {engine}…',
  [REGION_READ_READING_NOTE]:
    'You can close this window. The words are added to the page, unseen, either way, and Undo takes them out.',
  [REGION_READ_TEXT]: 'What was read',
  [REGION_READ_NOTE]:
    'These words are now on the page, unseen, so it can be searched. Insert them as text if you want to see and edit them there, each where it was read.',
  [REGION_READ_TABLE_NOTE]:
    'This looks like a table. Its cells are separated by tabs, so Copy pastes it into Word or Excel as a table.',
  [REGION_READ_WORD]: 'Export to Word…',
  [REGION_READ_EXCEL]: 'Export to Excel…',
  [REGION_READ_NOTHING]:
    'No words were read in the box. Try a larger box, or one with the writing clearly inside it.',
  [REGION_READ_FAILED]: 'The box could not be read, so the page is as it was.',
  [REGION_READ_COPY]: 'Copy',
  [REGION_READ_INSERT]: 'Insert as text on the page',
  [TOAST_REGION_INSERTED]: 'The words were added to the page as text',
  // SAID WHEN A BACKGROUND STEP FAILED WITH NOBODY WAITING FOR IT (CR-COR-12): it claims nothing about what was or was not
  // changed, because the step is not known here, and it names no cause.
  [TOAST_UNFINISHED]: 'Something didn’t finish. If it happens again, save your work and reopen the document.',
  [TOAST_FILES_SAVED]: 'Files saved',
  [TOAST_IMAGES_SAVED]: 'Images saved',
  [TOAST_TEXT_SAVED]: 'Text file saved',
  [TOAST_WORD_SAVED]: 'Word file saved',
  [TOAST_POWERPOINT_SAVED]: 'PowerPoint file saved',
  [TOAST_EXCEL_SAVED]: 'Excel file saved',
  [TOAST_EXCEL_SAVED_TABLES_LEFT_OUT]: 'Excel file saved. Some tables the service read could not be placed in it and are not in the file.',
  // ONE KEY PER LEVEL, because a toast carries no values: the level is said, which is what the person chose (N7).
  [TOAST_PDFA_SAVED]: 'Saved as PDF/A-2b.',
  [TOAST_PDFA_1B_SAVED]: 'Saved as PDF/A-1b.',
  [TOAST_PDFA_3B_SAVED]: 'Saved as PDF/A-3b.',
  [TOAST_CURVES_SAVED]: 'Saved a copy with text as curves.',
  [TOAST_FORM_DATA_SAVED]: 'Form data saved',
  [TOAST_COMMENTS_SAVED]: 'Comments saved',
  [TOAST_SIGNED_COPY_SAVED]: 'Signed copy saved',
  [TOAST_SETTINGS_SAVED]: 'Settings saved to a file',
  [TOAST_SEARCHABLE_SAVED]: 'Searchable copy saved',
  [TOAST_SNAPSHOT_SAVED]: 'Snapshot saved',
  [TOAST_SETTINGS_NOT_SAVED]: 'The settings file could not be written. Nothing was changed.',
  [TOAST_SENT_TO_PRINTER]: 'Sent to the printer',
  [TOAST_DOCUMENT_SIGNED]: 'Document signed. Save to keep the signature.',
  [TOAST_ACTIVE_CONTENT_REMOVED]: 'Active content removed. Save to keep the change.',
  [TOAST_DOCUMENT_PROPERTIES_SET]: 'Document properties changed. Save to keep the change.',
  [TOAST_FORM_FLATTENED]: 'Form flattened. Save to keep the change.',
  [TOAST_FIELDS_FLATTENED]: 'The selected fields are flattened. Save to keep the change.',
  [FLATTEN_FORM_SCOPE]: 'Flatten',
  [FLATTEN_FORM_ALL]: 'The whole form',
  [FLATTEN_FORM_ALL_NOTE]: 'Every field in the document.',
  [FLATTEN_FORM_SELECTED_NOTE]: 'The other fields can still be filled in.',
  [FLATTEN_FORM_SELECTED]: '{count, plural, one {Only the selected field} other {Only the # selected fields}}',
  [TOAST_TRANSITION_SET]: 'Page transition set. It plays when the document is presented.',
  [TOAST_PROTECTION_SET]: 'Password and permissions set. They are applied when you save.',
  [TOAST_FORM_DATA_IMPORTED]: 'Form data imported into the fields.',
  [TOAST_COMMENTS_IMPORTED]: 'Comments imported.',
  [TOAST_SAVED_BACK]: 'Saved to cloud storage',
  [STATUS_ZOOM_SLIDER]: 'Zoom level',
  // WHAT THE TOOL WAITS FOR, AND HOW TO STOP: each tool's hint is one sentence ending in a full stop.
  [STATUS_TOOL_LINE]: '{hint} Esc gets you out.',
  [THUMBNAILS_LABEL]: 'Page thumbnails',
  [PANEL_PAGES]: 'Pages',
  [PANEL_BOOKMARKS]: 'Bookmarks',
  [PANEL_COMMENTS]: 'Comments',
  [PANEL_FORMS]: 'Forms',
  [PANEL_LAYERS]: 'Layers',
  [PANEL_SEARCH]: 'Search',
  [PANEL_ACCESSIBILITY]: 'Accessibility',
  [PANEL_STRIP_LABEL]: 'Document panels',
  [PANEL_COLLAPSE]: 'Collapse the document panel',
  [PANEL_REOPEN]: 'Show the document panel',
  [DOCUMENT_PANEL_TITLE]: 'Document panel',
  [DOCUMENT_PANEL_OPEN_TITLE]: 'Show the document panel',
  [DOCUMENT_PANEL_WIDTH_TITLE]: 'Document panel width',
  [PANEL_RESIZE]: 'Resize the document panel',
  [CONTEXT_PANEL_LABEL]: 'Properties',
  [CONTEXT_PANEL_TAB_TITLE]: 'Contextual panel tab',
  [CONTEXT_PANEL_TAB_PROPERTIES]: 'Properties',
  [CONTEXT_PANEL_TAB_ASSISTANT]: 'AI assistant',
  [CONTEXT_PANEL_TAB_STRIP]: 'Contextual panel tabs',
  [ASSISTANT_PROVIDER_LABEL]: 'Provider',
  [ASSISTANT_MODEL_LABEL]: 'Model',
  [ASSISTANT_COMPOSER_LABEL]: 'Ask about this document',
  [ASSISTANT_CONVERSATION_LABEL]: 'Conversation',
  [ASSISTANT_SEND]: 'Send',
  [ASSISTANT_STOP]: 'Stop',
  [ASSISTANT_REGENERATE]: 'Regenerate this answer',
  [OPEN_ASSISTANT_TITLE]: 'Open the AI assistant',
  [ASSISTANT_EDIT]: 'Edit your question and ask again',
  [ASSISTANT_EDITING]: 'Editing your last question. Send replaces it and its answer.',
  [ASSISTANT_EDIT_CANCEL]: 'Cancel',
  [ASSISTANT_COPY]: 'Copy this answer',
  [ASSISTANT_ADD_NOTE]: 'Add this answer to the page as a note',
  [ASSISTANT_NOTED]: 'Added to the page as a note',
  [ASSISTANT_NEW_CHAT]: 'New chat',
  [CHOICE_MENU_NAME]: '{label}: {value}',
  [ASSISTANT_CAPTION]: '{model} · {scope}',
  [ASSISTANT_SCOPE_PAGE]: 'page {page}',
  [ASSISTANT_SCOPE_DOCUMENT]: 'whole document',
  [ASSISTANT_SCOPE_COMMENTS]: 'all comments',
  [ASSISTANT_SCOPE_PICTURE]: 'picture of page {page}',
  [ASSISTANT_SCOPE_SELECTION]: 'selected text',
  [ASSISTANT_SCOPE_COMMENT]: 'one comment',
  [ASSISTANT_SCOPE_NOTHING]: 'no document',
  [ASSISTANT_SCOPE_LEFT]: 'left document',
  [ASSISTANT_SCOPE_RIGHT]: 'right document',
  [ASSISTANT_SCOPE_BOTH]: 'both documents',
  [ASSISTANT_YOU]: 'You',
  [ASSISTANT_HISTORY]: 'History',
  [HISTORY_BACK]: 'Back to the conversation',
  [HISTORY_BACK_TO_LIST]: 'Back to History',
  [HISTORY_BOUNDS]:
    'Conversations about this file, kept on this computer. If the file is moved, renamed or deleted, they are removed about a day after Monstera notices.',
  [HISTORY_UNNAMED]: 'Earlier conversation',
  [HISTORY_MESSAGES]: '{count, plural, one {# message} other {# messages}}',
  [HISTORY_SHOWN]: 'A saved conversation about this file, shown to read.',
  [HISTORY_OPEN]: 'Open the conversation saved {time}',
  [HISTORY_OPEN_SHOWN]: 'Open',
  [HISTORY_DELETE]: 'Delete the conversation saved {time}',
  [HISTORY_DELETE_SHOWN]: 'Delete',
  [HISTORY_DELETE_ASK]: 'Delete this conversation?',
  [HISTORY_DELETE_YES]: 'Delete it',
  [HISTORY_DELETE_KEEP]: 'Keep it',
  [HISTORY_CLEAR_ALL]: 'Clear all',
  [HISTORY_CLEAR_ALL_ASK]:
    'Clear all conversations for this file? Every saved conversation about {name} is removed from this computer. This cannot be undone.',
  [HISTORY_CLEAR_ALL_YES]: 'Clear all',
  [HISTORY_CLEAR_ALL_KEEP]: 'Keep them',
  [HISTORY_EMPTY]: 'No conversations are saved for this file.',
  [HISTORY_EMPTY_OFF]: 'Save chat history is off, so nothing is kept for this file. Turn it on in Settings › AI.',
  [HISTORY_FAILED]: 'The saved conversations for this file could not be read.',
  [HISTORY_READ_ONLY]: 'Saved conversation',
  [HISTORY_GONE]: 'This conversation is no longer saved.',
  [HISTORY_LOADING]: 'Loading saved conversations…',
  [ASSISTANT_ASSISTANT]: 'AI assistant',
  [ASSISTANT_EMPTY]: 'No provider key is stored yet. Add one in Settings › AI and the AI assistant can start answering.',
  [ASSISTANT_ASK]: 'Enter sends. Shift+Enter starts a new line.',
  // THE OWNER'S WORDING, exactly (addendum 3, G1).
  [ASSISTANT_NOTICE]: 'AI can make mistakes. Double check replies.',
  [ASSISTANT_NO_KEY]: 'This provider has no key stored. Add it in Settings › AI; the key stays on this machine.',
  [ASSISTANT_NO_COMMENTS]: 'This document has no comments to ask about, so nothing was sent.',
  [ASSISTANT_QUESTION_COUNT]: '{count, plural, other {#}} of {limit, plural, other {# characters}}',
  [ASSISTANT_QUESTION_OVER]:
    'This question is {over, plural, one {# character} other {# characters}} over the limit of {limit, plural, other {#}}, so it cannot be sent. If it holds a passage from the document, ask about the page in Context, or select the passage on the page and ask about the selected text.',
  [ASSISTANT_FULL_COUNT]:
    'This conversation is full: it holds as many messages as one conversation can. Start a new conversation to ask more.',
  [ASSISTANT_LONG_NOTE]: 'This conversation is now long. We recommend starting a new chat to save cost.',
  [ASSISTANT_FULL_PROVIDER]:
    'This conversation is now too long for the model to read, so the provider refused the last question. Start a new conversation to ask it again.',
  [ASSISTANT_START_NEW]: 'Start a new conversation',
  [ASSISTANT_HISTORY_LOCKED]:
    'Chat history cannot be saved on this computer, because the history saved here cannot be opened by this Windows account. To start again, choose Clear chat history in Settings › Privacy.',
  [ASSISTANT_HISTORY_ON_NOTE]:
    'Chat history is on. Conversations about this file are kept on this computer, encrypted for your Windows account. You can turn it off in Settings › AI.',
  [ASSISTANT_ANSWER_CUT]:
    'The answer was stopped at its length limit of {limit, plural, other {# characters}}. What is above is all of it up to there. Ask for the rest in a new question.',
  [ASSISTANT_SEARCHES_THE_WEB]:
    'This model searches the web for every answer, so nothing was sent. Choose another model, or turn on Document + web.',
  [ASSISTANT_WEB_LABEL]: 'Sources',
  [ASSISTANT_WEB_DOCUMENT]: 'Document only',
  [ASSISTANT_WEB_ON]: 'Document + web',
  [ASSISTANT_WEB_ALWAYS]: 'Always searches the web. To use this model, choose Document + web.',
  [ASSISTANT_WEB_NONE_NO_SEARCH]: 'Web search isn’t available with this provider.',
  [ASSISTANT_WEB_NONE_TERMS]: 'Web search isn’t available with this provider in Monstera.',
  [ASSISTANT_WEB_NONE_MODEL]: 'This model can’t search the web. Choose another model to use Document + web.',
  [ASSISTANT_WEB_SOURCES]: 'From the web',
  [ASSISTANT_WEB_SOURCE]: '{title} · {host}',
  [ASSISTANT_WEB_UNUSED]: 'No web search was used for this answer.',
  [ASSISTANT_NO_PAGE_CITED]: 'No page cited — check this against the document.',
  [ASSISTANT_NO_MODELS]: 'No models are listed for this provider yet. With a key stored, the list is fetched from the provider.',
  [ASSISTANT_PROBLEM_UNAUTHORISED]: 'The provider did not accept the key. Check it in Settings › AI, then ask again.',
  [ASSISTANT_PROBLEM_UNREACHABLE]: 'The provider could not be reached. Check the connection, then ask again.',
  [ASSISTANT_PROBLEM_REJECTED]: 'The provider refused the request, so nothing more arrived. What is above is what it sent.',
  // THE OWNER'S WORDING, 2026-09-19, verbatim: people will meet this from the assistant and from
  // Claude recognition, and it names the one place that fixes it.
  [ANTHROPIC_OUT_OF_CREDIT]: 'Your Anthropic account is out of credit — add credit at console.anthropic.com',
  [ASSISTANT_PROBLEM_UNREADABLE]: 'The answer stopped part way. What is above is what arrived.',
  [ASSISTANT_PROBLEM_NOT_THE_SERVICE]:
    'The Azure OpenAI address in Settings › AI is not an Azure OpenAI address, so nothing was sent. It looks like https://your-resource.openai.azure.com.',
  [AI_PROVIDER_NAMES.anthropic]: 'Anthropic',
  [AI_PROVIDER_NAMES.openai]: 'OpenAI',
  [AI_PROVIDER_NAMES.gemini]: 'Google Gemini',
  [AI_PROVIDER_NAMES.mistral]: 'Mistral',
  [AI_PROVIDER_NAMES.xai]: 'xAI',
  [AI_PROVIDER_NAMES['azure-openai']]: 'Azure OpenAI',
  [AI_PROVIDER_NAMES.openrouter]: 'OpenRouter',
  [AI_PROVIDER_NAMES.groq]: 'Groq',
  [AI_PROVIDER_NAMES.perplexity]: 'Perplexity',
  [AI_PROVIDER_NAMES.deepseek]: 'DeepSeek',
  [ASSISTANT_ABOUT_LABEL]: 'Context',
  [ASSISTANT_CHOOSE]: 'Choose',
  [ASSISTANT_SENT_PICTURE]: 'Sent a picture of page {page} of {count}',
  [ASSISTANT_SENT_COMMENTS]: '{comments, plural, one {Sent the one comment in this document} other {Sent all # comments in this document}}',
  [ASSISTANT_SENT_COMMENTS_CUT]: '{comments, plural, one {Sent the first comment — the list was too long to send whole} other {Sent the first # comments — the list was too long to send whole}}',
  [ASSISTANT_NO_VISION]: 'This model cannot read pictures. Choose a model that can, or ask about the page’s text.',
  [ASSISTANT_PROBLEM_PAGE_TOO_LARGE]: 'This page is too large to send as a picture. Ask about its text instead.',
  [SUMMARISE_COMMENTS_TITLE]: 'Summarise comments',
  [ASSISTANT_PROMPT_SUMMARISE_COMMENTS]:
    'Summarise the comments on this document: what people ask for, what they point out, and what is still open. Cite the page of each point.',
  [GROUP_AI]: 'AI',
  // CLOUD STORAGE (ADR-0091). Plain words for where a provider stands and what failed.
  [CLOUD_TITLE]: 'Cloud storage',
  [CLOUD_COMMAND_TITLE]: 'Cloud storage…',
  [SAVE_BACK_TITLE]: 'Save back to cloud',
  [CLOUD_OUTCOME_TITLE]: 'Save back to cloud',
  [CLOUD_SIGN_IN]: 'Sign in',
  [CLOUD_SIGN_OUT]: 'Sign out',
  [CLOUD_LIST]: 'Show my PDFs',
  [CLOUD_UPLOAD]: 'Upload this document',
  [CLOUD_OPEN]: 'Open {name}',
  [CLOUD_OPEN_SHOWN]: 'Open',
  [CLOUD_DOWNLOADING_FILE]: 'Downloading {name}…',
  [CLOUD_DOWNLOADING]: 'Downloading the file…',
  [CLOUD_FILES_LABEL]: 'PDFs in cloud storage',
  [CLOUD_FILES_EMPTY]: 'No PDFs were found here.',
  [CLOUD_GOOGLE_NOTE]: 'Monstera sees only the files it put in your Google Drive, and any file you choose.',
  [CLOUD_PICK]: 'Choose a file…',
  [CLOUD_EXPLAIN_SIGNED_OUT]: 'Sign in to open your PDFs from {provider} and upload copies to it.',
  [CLOUD_EXPLAIN_SIGNED_IN]: 'Open your PDFs from {provider}, or upload this document to it.',
  [CLOUD_CHOOSING]: 'Waiting for your choice in Google Drive…',
  [CLOUD_PROBLEM_NOTHING_PICKED]: 'No file was chosen in Google Drive. Nothing was opened.',
  [CLOUD_NOTE_SIGNED_IN]: 'Signed in.',
  [CLOUD_NOTE_SIGNED_OUT]: 'Signed out on this computer. Nothing in your cloud storage changed.',
  [CLOUD_NOTE_UPLOADED]: 'Uploaded. Save back to cloud now sends this document to that copy.',
  [SAVE_BACK_NOT_FROM_CLOUD]:
    'This document was not opened from cloud storage. To put it there, use Cloud storage… and Upload this document.',
  [SAVE_BACK_SAVE_FAILED]: 'The document could not be saved on this computer, so nothing was sent.',
  [SAVE_BACK_KEPT_HERE]: 'Your changes are saved on this computer. Try Save back to cloud again when the problem is fixed.',
  [CLOUD_PROVIDER_NAMES.onedrive]: 'OneDrive',
  [CLOUD_PROVIDER_NAMES['google-drive']]: 'Google Drive',
  [CLOUD_STATE_NAMES['not-configured']]: 'Not available in this build',
  [CLOUD_STATE_NAMES['signed-out']]: 'Not signed in',
  [CLOUD_STATE_NAMES['signed-in']]: 'Signed in',
  [CLOUD_PROBLEMS['not-configured']]: 'This build of Monstera is not set up to reach this provider.',
  [CLOUD_PROBLEMS['secrets-unavailable']]:
    'This computer cannot store a sign-in securely right now, so none can be kept.',
  [CLOUD_PROBLEMS['sign-in-cancelled']]: 'The sign-in was cancelled.',
  [CLOUD_PROBLEMS['sign-in-timed-out']]: 'The sign-in took too long and was stopped. Try again.',
  [CLOUD_PROBLEMS['sign-in-denied']]: 'The sign-in was declined, so nothing was connected.',
  [CLOUD_PROBLEMS['sign-in-unavailable']]: 'Monstera could not start the sign-in in your browser.',
  [CLOUD_PROBLEMS.unauthorised]: 'The provider no longer accepts this sign-in. Sign in again.',
  [CLOUD_PROBLEMS.forbidden]:
    'The provider refused this for your account. The file may be shared with you as view-only. Signing in again will not change that.',
  [CLOUD_PROBLEMS['read-only']]: 'This file is shared with you as view-only, so it cannot be changed in cloud storage.',
  [CLOUD_VIEW_ONLY_TITLE]: 'Shared with you as view-only',
  // THE OWNER'S WORDS (ADR-0253), with the computer's own figure. The first is said only where main read the computer as
  // short when the failure happened; the second, the same sentence without the clause about other programs, otherwise.
  [OUT_OF_MEMORY_TITLE]: 'Out of memory',
  [OUT_OF_MEMORY_OTHERS]:
    'Monstera ran out of memory. This computer has {gigabytes, number} GB of memory, and other programs were using most ' +
    'of it. Your document is unchanged. Close some programs or tabs, then try again.',
  [OUT_OF_MEMORY_OWN]:
    'Monstera ran out of memory. This computer has {gigabytes, number} GB of memory. Your document is unchanged. Close ' +
    'some programs or tabs, then try again.',
  [OUT_OF_MEMORY_TRY_AGAIN]: 'Try again',
  [CLOUD_VIEW_ONLY_OPENED]:
    'This file is shared with you as view-only in {provider}, so Save back to cloud cannot change it. You can still edit it here, and save a copy to your own {provider}. The original stays as it is.',
  [CLOUD_VIEW_ONLY_READ_ONLY]:
    'This file is shared with you as view-only in {provider}, so it was not changed there. Your changes are saved on this computer. To keep them in the cloud, save a copy to your own {provider}.',
  [CLOUD_VIEW_ONLY_FORBIDDEN]:
    '{provider} did not let your account change this file. It may be shared with you as view-only. Your changes are saved on this computer. To keep them in the cloud, save a copy to your own {provider}.',
  [CLOUD_VIEW_ONLY_SAVE_COPY]: 'Save a copy to my {provider}',
  [TOAST_CLOUD_COPY_SAVED]: 'Copy saved to your cloud storage. Save back to cloud now sends your changes to that copy.',
  [CLOUD_PROBLEMS.unreachable]: 'The provider could not be reached. Check your connection.',
  [CLOUD_PROBLEMS.rejected]: 'The provider refused the request.',
  [CLOUD_PROBLEMS['unexpected-answer']]: 'The provider’s answer could not be read.',
  [CLOUD_PROBLEMS['changed-elsewhere']]:
    'The file changed in cloud storage since you opened it, so it was not overwritten. Your changes are saved on this computer.',
  [CLOUD_PROBLEMS['too-large']]: 'The cloud service refused the document as too large. Your storage may be full.',
  [CLOUD_PROBLEMS['not-a-pdf']]: 'That file is not a PDF Monstera can open.',
  // BUILD-PROMPT E5's FIRST-RUN STEP. Skip is said to be fine, because it is: nothing but the
  // assistant needs a key.
  [AI_SETUP_TITLE]: 'Set up the AI assistant',
  [AI_SETUP_COMMAND_TITLE]: 'Set up AI…',
  [TOAST_AI_KEY_CHECKED]: 'Your AI key works and is saved. The AI assistant is ready.',
  [TOAST_AI_KEY_KEPT_UNCHECKED]: 'Your AI key is saved. This provider cannot check a key in advance, so your first question will.',
  [AI_SETUP_INTRO]:
    'The AI assistant answers questions about your documents using an AI provider you choose, with your own key. Everything else in Monstera works without one, so you can skip this and add a key later in Settings.',
  [AI_SETUP_PROVIDER]: 'Provider',
  [AI_SETUP_KEY]: 'API key',
  // NOTHING PRE-SELECTED (ADR-0184): a provider the person did not choose is a key pasted for the wrong service.
  [AI_SETUP_CHOOSE_PROVIDER]: 'Choose a provider',
  [AI_SETUP_KEY_NEEDED]:
    '{provider} needs an API key. You get one by signing in to your {provider} account on its website.',
  [AI_SETUP_GET_KEY]: 'Get a {provider} key',
  [AI_SETUP_AZURE_NOTE]:
    'In the Azure portal, open your Azure OpenAI resource, then Keys and Endpoint: copy a key and the endpoint from there.',
  [AI_SETUP_ENDPOINT]: 'Azure OpenAI endpoint',
  [AI_SETUP_CHECK]: 'Check and save',
  [AI_SETUP_SKIP]: 'Skip',
  [AI_SETUP_STORAGE_UNAVAILABLE]:
    'This computer cannot store a key securely right now, so none can be saved. You can skip this and try again later.',
  [AI_SETUP_UNAUTHORISED]: 'The provider did not accept that key, so it was not saved. Check it and try again.',
  [AI_SETUP_UNREACHABLE]: 'The provider could not be reached, so the key was not saved. Check your connection and try again.',
  [AI_SETUP_REJECTED]: 'The provider refused the check, so the key was not saved.',
  [AI_SETUP_UNREADABLE]: 'The provider’s answer could not be read, so the key was not saved.',
  [AI_SETUP_NOT_STORED]: 'The key could not be stored securely on this computer, so it was not saved.',
  [AI_SETUP_NOT_THE_SERVICE]:
    'That is not an Azure OpenAI address, so nothing was sent and the key was not saved. It looks like https://your-resource.openai.azure.com.',
  [AI_SETUP_AT_START_TITLE]: 'Offer AI setup when Monstera starts',
  [AI_SAVE_HISTORY_TITLE]: 'Save chat history',
  [ASSISTANT_CHIP_SELECTION]: 'Selection',
  [ASSISTANT_CHIP_COMMENT]: 'Comment',
  [ASSISTANT_CHIP_PAGE]: 'Page {page}',
  [ASSISTANT_CHIP_DOCUMENT]: 'Document',
  [ASSISTANT_CHIP_COMMENTS]: 'Comments',
  [ASSISTANT_CHIP_PICTURE]: 'Picture',
  [ASSISTANT_CHIP_NOTHING]: 'None',
  [ASSISTANT_SENT_PAGE]: 'Sent page {page} of {count}',
  [ASSISTANT_SENT_PAGES]: 'Sent pages {first} to {last} of {count}',
  [ASSISTANT_SENT_CUT]: '— cut short at {characters, plural, one {# character} other {# characters}}',
  [ASSISTANT_SENT_NOTHING]: 'No text was found to send',
  [ASSISTANT_CITATION]: 'Go to page {page}',
  [ASSISTANT_CITATION_RIGHT]: 'Go to page {page} of the document on the right',
  [ASSISTANT_CHIP_ALL]: 'All Open Docs',
  [ASSISTANT_SCOPE_ALL]: 'all open documents',
  [ASSISTANT_SENT_SHARE]:
    '{count, plural, one {# document} other {# documents}}, up to {characters, plural, one {# character} other {# characters}} of each',
  [ASSISTANT_SENT_DOCUMENT]: '{name}: {sent}',
  [ASSISTANT_SENT_UNREAD]: '{name}: not read, {reason}',
  [ASSISTANT_SENT_NOT_SENT]: 'Not sent, more than {limit} were open: {names}',
  [ASSISTANT_UNREAD_CLOSED]: 'it was closed',
  [ASSISTANT_UNREAD_BUSY]: 'it was busy with another change',
  [ASSISTANT_UNREAD_DAMAGED]: 'it could not be read',
  [ASSISTANT_UNREAD_PAGE]: 'a page in it was too large to read',
  [ASSISTANT_CITATION_DOCUMENT]: 'Go to page {page} of {name}',
  [ASSISTANT_ATTACH]: 'Attach files',
  [ASSISTANT_ATTACHED_LIST]: 'Attached files',
  [ASSISTANT_ATTACHED_REMOVE]: 'Remove {name}',
  [ASSISTANT_ATTACHED_DROPPED]:
    '{count, plural, one {One more file was not attached} other {# more files were not attached}}: at most {limit} go with one question.',
  [ASSISTANT_SIZE_KB]: '{size} KB',
  [ASSISTANT_SIZE_MB]: '{size} MB',
  [ASSISTANT_SENT_SHARE_EACH]:
    'Up to {characters, plural, one {# character} other {# characters}} of each document and file',
  [ASSISTANT_SENT_FILE_PICTURE]: '{name}: sent as a picture',
  [ASSISTANT_FILE_NOT_FOUND]: 'it could not be found',
  [ASSISTANT_FILE_TOO_LARGE]: 'it is too large to send',
  [ASSISTANT_FILE_NOT_SUPPORTED]: 'this kind of file is not read',
  [ASSISTANT_FILE_UNREADABLE]: 'it could not be read',
  [ASSISTANT_FILE_CANNOT_SEE]: 'this model cannot read pictures',
  [ASSISTANT_FILE_CANNOT_READ_HERE]: 'this kind of file cannot be read on this computer',
  // THE OWNER'S WORDING, for two documents side by side (ADR-0089; item J, answered 2026-10-01):
  // *Ask about: Left document · Right document · Both*.
  [ASSISTANT_SIDES_LABEL]: 'Ask about',
  [ASSISTANT_SIDE_LEFT]: 'Left document',
  [ASSISTANT_SIDE_RIGHT]: 'Right document',
  [ASSISTANT_SIDE_BOTH]: 'Both',
  [ASSISTANT_SIDES_NEEDED]: 'Two documents are side by side. Choose Left document, Right document or Both, then send.',
  [ASSISTANT_SENT_LEFT]: 'Left: {sent}',
  [ASSISTANT_SENT_RIGHT]: 'Right: {sent}',
  [ASSISTANT_PLACEHOLDER]: 'Ask about this page…',
  [ASSISTANT_QUOTED]: '“{text}”',
  [ASK_AI_SELECTION_TITLE]: 'Ask AI',
  [EXPLAIN_SELECTION_TITLE]: 'Explain',
  [SUMMARISE_SELECTION_TITLE]: 'Summarise',
  [TRANSLATE_SELECTION_TITLE]: 'Translate',
  [DRAFT_REPLY_TITLE]: 'Draft a reply with AI',
  [ASSISTANT_PROMPT_EXPLAIN]: 'Explain the selected text in plain language.',
  [ASSISTANT_PROMPT_SUMMARISE]: 'Summarise the selected text.',
  // THE CATALOGUE'S OWN LANGUAGE: a French catalogue says French, so the translation lands in
  // the language the person reads the application in.
  [ASSISTANT_PROMPT_TRANSLATE]: 'Translate the selected text into English.',
  [ASSISTANT_PROMPT_DRAFT_REPLY]: 'Draft a short, polite reply to this comment. Answer with the reply alone.',
  [ASSISTANT_POST_REPLY]: 'Post as a reply',
  [CONTEXT_PANEL_RESIZE]: 'Resize the properties panel',
  [CONTEXT_PANEL_COLLAPSE]: 'Collapse the properties panel',
  [CONTEXT_PANEL_REOPEN]: 'Show the properties panel',
  [CONTEXT_PANEL_OPEN_TITLE]: 'Show the properties panel',
  // THE FLOAT BAR, the owner's name for it (27 September list, item 3): one name in every place it is said.
  [QUICK_TOOLBAR_OPEN_TITLE]: 'Show the Float bar',
  [NEXT_PANE_TITLE]: 'Move to the next pane',
  [PREVIOUS_PANE_TITLE]: 'Move to the previous pane',
  [FLOAT_BAR_POSITION_TITLE]: 'Float bar position',
  [FLOAT_BAR_RESET_TITLE]: 'Reset Float bar position',
  [FLOAT_BAR_GRIP_LABEL]: 'Move the Float bar',
  [FLOAT_BAR_MORE]: 'More tools',
  [FLOAT_BAR_GRIP_HELP]:
    'Drag to move it. Or click here, then click where it should go. With the keyboard, use the arrow keys; Shift moves further, and Home puts it back.',
  [QUICK_TOOLBAR_TOGGLE_TITLE]: 'Show or hide the Float bar',
  [QUICK_TOOLBAR_TOGGLE_SHORT]: 'Float bar',
  [DOCUMENT_PANEL_TOGGLE_TITLE]: 'Show or hide the document panel',
  [CONTEXT_PANEL_TOGGLE_TITLE]: 'Show or hide the properties panel',
  [CONTEXT_PANEL_WIDTH_TITLE]: 'Properties panel width',
  [THUMBNAIL_PAGE]: 'Page {page}',
  [NEXT_PAGE_TITLE]: 'Next page',
  [PREVIOUS_PAGE_TITLE]: 'Previous page',
  [FIRST_PAGE_TITLE]: 'First page',
  [LAST_PAGE_TITLE]: 'Last page',
  [GO_BACK_TITLE]: 'Back',
  [GO_FORWARD_TITLE]: 'Forward',
  [SETTINGS_PROBLEM_TITLE]: 'Preference not saved',
  [SETTINGS_APPLIED_NOW]: '{setting} is in effect now.',
  [SETTINGS_NOT_STORED]: 'It could not be stored, so it will not be remembered next time.',
  [SETTINGS_SECRET_NOT_STORED]:
    '{setting} was not saved. Whatever was stored before is unchanged.',
  [SETTINGS_COMMAND_TITLE]: 'Settings',
  [SETTINGS_TITLE]: 'Settings',
  [SETTINGS_SAVE]: 'Save',
  [SETTINGS_INVALID]: '{setting} holds a value it does not accept.',
  [SETTINGS_SECRET_STORED]: 'A key is stored. Type a new one to replace it.',
  [SETTINGS_SECRET_PLACEHOLDER]: '••••••••',
  [SETTINGS_SECRET_REMOVE]: 'Remove the stored key',
  [SETTINGS_AZURE_DI_RESOURCE]:
    'This needs an Azure resource of the type Azure AI Document Intelligence (older Azure pages call it Form Recognizer). Create one in your Azure account, then copy its endpoint and one of its keys from its Keys and Endpoint page into the two boxes here.',
  [SETTINGS_AZURE_DI_CREATE]: 'Create an Azure AI Document Intelligence resource',
  [SETTINGS_AZURE_DI_FIND]: 'Where to find the endpoint and key',
  [SETTINGS_SECRET_REMOVE_ASK]: 'Remove this key from this computer?',
  [SETTINGS_SECRET_REMOVE_YES]: 'Remove it',
  [SETTINGS_SECRET_REMOVE_KEEP]: 'Keep it',
  [SETTINGS_SECRET_REMOVED]: 'The stored key was removed. Type a new one to add another.',
  [SETTINGS_SECRET_UNAVAILABLE]:
    'This computer has no secure place to keep a key, so one cannot be saved here.',
  [SETTINGS_CATEGORY_TITLES.general]: 'General',
  [SETTINGS_CATEGORY_TITLES.appearance]: 'Appearance',
  [SETTINGS_CATEGORY_TITLES.viewing]: 'Viewing',
  [SETTINGS_CATEGORY_TITLES.editing]: 'Editing defaults',
  [SETTINGS_CATEGORY_TITLES.privacy]: 'Privacy',
  [SETTINGS_CATEGORY_TITLES.advanced]: 'Advanced',
  [SETTINGS_CATEGORY_TITLES.rendering]: 'Rendering',
  [SETTINGS_SEARCH]: 'Search settings',
  [THEME_DESCRIPTION]: 'Light, dark, or whatever Windows is set to. High contrast follows Windows on its own.',
  [LAYOUT_MODE_DESCRIPTION]: 'Ribbon shows every tool; Studio keeps a compact strip; Focus hides the chrome.',
  [RULERS_DESCRIPTION]: 'Rulers along the top and left of the page.',
  [DARK_PAGE_DESCRIPTION]: 'Dims the pages for reading at night: white turns dark and colours stay recognisable. The document is not changed.',
  [LOUPE_DESCRIPTION]: 'A magnifier that follows the pointer.',
  [RESTORE_SESSION_TITLE]: 'Reopen my documents at start',
  [RESTORE_SESSION_DESCRIPTION]:
    'Opens the documents that were open when Monstera last closed. After a crash you are asked instead.',
  [SMOOTH_SCROLL_TITLE]: 'Smooth scrolling',
  [SMOOTH_SCROLL_DESCRIPTION]:
    'Going to another page glides there instead of jumping. Off whenever reduced motion is on.',
  [PAGE_BADGES_TITLE]: 'Page numbers on pages',
  [PAGE_BADGES_DESCRIPTION]: 'Shows each page’s number at its foot, so you can tell where you are while you scroll.',
  [AUTOSCROLL_TITLE]: 'Autoscroll',
  [AUTOSCROLL_SPEED_TITLE]: 'Autoscroll speed',
  [AUTOSCROLL_SPEED_DESCRIPTION]:
    'How fast Autoscroll moves down the pages. Press Esc, click the page or turn the mouse wheel to stop.',
  [AUTOSCROLL_SPEED_OPTION_TITLES.slow]: 'Slow',
  [AUTOSCROLL_SPEED_OPTION_TITLES.medium]: 'Medium',
  [AUTOSCROLL_SPEED_OPTION_TITLES.fast]: 'Fast',
  [PAGE_LAYOUT_TITLE]: 'Page layout',
  [PAGE_LAYOUT_DESCRIPTION]:
    'Continuous shows pages one after another. Single page shows one at a time, and scrolling past its end turns to the next. Facing shows one pair at a time, like an open book. Continuous facing shows the pairs one after another.',
  [PAGE_LAYOUT_OPTION_TITLES.continuous]: 'Continuous',
  [PAGE_LAYOUT_OPTION_TITLES.single]: 'Single page',
  [PAGE_LAYOUT_OPTION_TITLES.pair]: 'Facing',
  [PAGE_LAYOUT_OPTION_TITLES.facing]: 'Continuous facing',
  [COVER_PAGE_TITLE]: 'Show cover page',
  [COVER_PAGE_DESCRIPTION]: 'In the facing layouts, the first page stands alone, so pages 2 and 3 face each other as in a printed book.',
  [GRID_DESCRIPTION]: 'A grid over the page, for lining marks up.',
  [GRID_SIZE_TITLE]: 'Grid size',
  [GRID_SIZE_DESCRIPTION]:
    'How big each large square is, in the ruler’s unit. Automatic follows the ruler’s own marks. The grid is only a guide on screen and is never saved in the document.',
  [GRID_SIZE_OPTION_TITLES.auto]: 'Automatic',
  [GRID_SIZE_OPTION_TITLES.half]: 'Half a unit',
  [GRID_SIZE_OPTION_TITLES.one]: 'One unit',
  [GRID_SIZE_OPTION_TITLES.two]: 'Two units',
  [GRID_SIZE_OPTION_TITLES.five]: 'Five units',
  [GRID_DIVISIONS_TITLE]: 'Small squares',
  [GRID_DIVISIONS_DESCRIPTION]:
    'How many faint small squares each large square holds, for lining marks up more closely. Turn them off to see only the large squares.',
  [GRID_DIVISIONS_OPTION_TITLES.none]: 'None',
  [GRID_DIVISIONS_OPTION_TITLES.two]: '2 across',
  [GRID_DIVISIONS_OPTION_TITLES.four]: '4 across',
  [GRID_DIVISIONS_OPTION_TITLES.five]: '5 across',
  [GRID_DIVISIONS_OPTION_TITLES.ten]: '10 across',
  [RULER_UNIT_DESCRIPTION]: 'The unit the rulers and the measuring tools show.',
  [AI_SETUP_AT_START_DESCRIPTION]: 'Offers the one-step setup while no provider key is stored.',
  [AI_PROVIDER_TITLE]: 'AI provider',
  [AI_PROVIDER_DESCRIPTION]:
    'Which service the AI assistant asks, using that service’s key. Nothing from a document is sent until you press Send.',
  [AI_MODELS_TITLE]: 'AI model',
  [AI_MODELS_DESCRIPTION]:
    'The model the AI assistant asks for the provider above. Anthropic’s model also reads handwriting and scans.',
  [ASSISTANT_MODEL_NO_VISION]: '{name} (cannot read images)',
  [ASSISTANT_MODEL_NOT_OFFERED]: '{name} (not offered now)',
  [SETTINGS_AI_MODELS_FETCHED]: 'Listed by {provider} this session.',
  [SETTINGS_AI_MODELS_FALLBACK]:
    '{provider} has not been asked, so this is this build’s own list. Store a key above, then press Check to ask it.',
  [SETTINGS_AI_MODELS_NO_LIST]: '{provider} publishes no list of models to choose from.',
  [SETTINGS_AI_MODELS_UNREAD]: 'The list of models could not be read.',
  [SETTINGS_AI_MODELS_NOT_LISTED]: '{provider} was asked and gave no list, so this is this build’s own list.',
  [SETTINGS_KEY_CHECK]: 'Check',
  [SETTINGS_KEY_CHECKING]: 'Checking the key with {provider}…',
  [SETTINGS_KEY_WORKS]: 'Key works',
  [SETTINGS_KEY_UNCHECKED]: '{provider} has no list to check a key against. The key is kept and tried when you ask.',
  [SETTINGS_KEY_NONE]: 'No key is stored for {provider} yet. Type one above, then check it.',
  [SETTINGS_KEY_UNAUTHORISED]: '{provider} did not accept this key. Check it was copied whole, or type a new one.',
  [SETTINGS_KEY_UNREACHABLE]: '{provider} could not be reached. Check your connection and try again.',
  [SETTINGS_KEY_REJECTED]: '{provider} refused the check. Your account may not have access to it yet.',
  [SETTINGS_KEY_UNREADABLE]: '{provider} answered, but its answer could not be read. Try again later.',
  [SETTINGS_KEY_NOT_THE_SERVICE]:
    'That is not an Azure OpenAI address, so the key was not sent. It looks like https://your-resource.openai.azure.com.',
  [AI_MODELS_NONE]: 'No models to choose from',
  [ASSISTANT_MODELS_LISTING]: 'Loading models…',
  [SETTINGS_AI_MODELS_ASKING]: 'Asking {provider} which models it offers…',
  [AI_SAVE_HISTORY_DESCRIPTION]:
    'On by default. Conversations about each file are kept on this computer, encrypted for your Windows account. Off, a conversation is discarded when the document closes.',
  [AI_AZURE_OPENAI_ENDPOINT_DESCRIPTION]: 'Your own Azure OpenAI resource address. Needed only for that provider.',
  [INTEGRATIONS_DOCUSIGN_KEY_DESCRIPTION]:
    'Write-only. Kept on this computer, encrypted for your Windows account. How to make one in DocuSign: “Send a document for signing with DocuSign” in Help, under Before you start.',
  [INTEGRATIONS_DOCUSIGN_ENVIRONMENT_DESCRIPTION]: 'Which DocuSign account the signing requests go to.',
  [ACCENT_PRESET_THEME]: 'The theme’s own',
  [ACCENT_PRESET_GREEN]: 'Green',
  [ACCENT_PRESET_BLUE]: 'Blue',
  [ACCENT_PRESET_VIOLET]: 'Violet',
  [ACCENT_PRESET_ORANGE]: 'Orange',
  // WHAT THE CODE ACTUALLY CHECKS (`accentUsable`): the accent as a FILL against this theme's
  // surfaces. It used to say *cannot carry readable text*, which described the rule the measurement
  // withdrew — text on the accent is solved per theme and never fails.
  [ACCENT_REJECTED]: '{colour} is too close to this theme’s background to stand out, so it is not offered.',
  [ACCENT_DESCRIPTION]:
    'Used for selection, active states and the primary button. A colour that would not stand out against this theme is not offered; text on it is worked out to stay readable.',
  [SETTINGS_PAGES_LABEL]: 'Settings pages',
  [SETTINGS_NO_MATCH]: 'Nothing matches “{query}”.',
  [SETTINGS_FOOTER_NOTE]: 'Changes save as you make them. Secrets are never exported.',
  [SETTINGS_EXPORT]: 'Export settings…',
  [SETTINGS_IMPORT]: 'Import settings…',
  [TOAST_SETTINGS_IMPORTED]: 'Settings imported.',
  [TOAST_SETTINGS_IMPORTED_PARTLY]: 'Settings imported. Some values in the file were left out, and the window that opens says which and why.',
  [IMPORT_SKIPPED_TITLE]: 'Some of the file was left out',
  [IMPORT_SKIPPED_INTRO]:
    '{count, plural, one {The new document has everything else in it. # part was left out:} other {The new document has everything else in it. # parts were left out:}}',
  [IMPORT_SKIPPED_LINE]: 'Line {line}',
  [IMPORT_SKIPPED_PICTURE]: 'A picture',
  [IMPORT_SKIP_QUOTE_NEVER_CLOSED]: 'A quotation mark opens a field here and is never closed, so this line was left out.',
  [IMPORT_SKIP_TEXT_AFTER_QUOTE]: 'There is text after a closing quotation mark, so this row was left out.',
  [IMPORT_SKIP_QUOTE_INSIDE]: 'A quotation mark is inside a field that does not start with one, so this row was left out.',
  [IMPORT_SKIP_IMAGE_UNREADABLE]: 'This picture could not be read, so it is not a page.',
  [IMPORT_SKIP_TOO_MANY_PIXELS]: 'This picture has more pixels than one import can take, so it is not a page.',
  [SETTINGS_IMPORT_RESULT_TITLE]: 'Settings imported',
  [SETTINGS_IMPORT_APPLIED]: '{count, plural, =0 {No setting was changed.} one {Set # setting.} other {Set # settings.}}',
  [SETTINGS_IMPORT_LEFT]: '{count, plural, one {# value was left out:} other {# values were left out:}}',
  [SETTINGS_SKIP_NOT_IN_VERSION]: 'This version of Monstera has no setting by that name.',
  [SETTINGS_SKIP_SECRET]: 'A key or password is never imported from a file. Enter it in Settings.',
  [SETTINGS_SKIP_NOT_ACCEPTED]: 'The value in the file is not one this setting can take, so the setting kept its own.',
  [TOAST_SETTINGS_UNREADABLE]: 'That file is not a Monstera settings file. Nothing was changed.',
  [TOAST_SETTINGS_TOO_LARGE]:
    'That file is too large to be a Monstera settings file. Nothing was changed. Choose the file Export settings made.',
  [SETTINGS_RESET]: 'Reset to defaults',
  [SETTINGS_DONE]: 'Done',
  [SETTINGS_AI_PROVIDER_STORED]: '{provider} — key stored',
  [SETTINGS_ACTION_CLEAR_HISTORY]: 'Clear chat history',
  [SETTINGS_ACTION_CLEAR_HISTORY_DESCRIPTION]: 'Removes every saved conversation, for every file, from this computer.',
  [SETTINGS_ACTION_CLEAR_HISTORY_ASK]:
    'Clear chat history? Every saved conversation, for every file, is removed from this computer. This cannot be undone.',
  [SETTINGS_ACTION_CLEAR_HISTORY_KEEP]: 'Keep them',
  [SETTINGS_ACTION_CLEAR_BACKUPS]: 'Clear backups',
  // `app.clearBackups`'s own effect: the earlier versions Monstera keeps in its own folder; nothing beside a person's files.
  [SETTINGS_ACTION_CLEAR_BACKUPS_DESCRIPTION]:
    'Deletes the earlier versions Monstera keeps of your files when you save, which File › Restore a previous version lists. Your files and any .bak files beside them are not touched.',
  [SETTINGS_ACTION_CLEAR_RECENT]: 'Clear recent files',
  // `document.clearRecent`'s own effect: the list and the pictures kept for it, and nothing else.
  [SETTINGS_ACTION_CLEAR_RECENT_DESCRIPTION]:
    'Empties the Recent list on the start screen and in File › Recent, and deletes the previews kept for it. Your files are not touched.',
  [SETTINGS_ACTION_CLEARED]: 'Saved conversations were cleared.',
  // NAMES NO KEY: any key can be changed (ADR-0111), and a sentence naming one goes false the day a person moves it.
  [SETTINGS_KEYBOARD_NOTE]:
    'Every command with its shortcut. Change or remove any of them here. Help › Keyboard shortcuts shows the same list to read. The command palette finds any tool by name.',
  [SETTINGS_UPDATES_NOTE]:
    'Monstera is installed from the Microsoft Store, and Windows updates it. Monstera never installs anything itself.',
  [SETTINGS_UPDATES_VERSION]: 'Installed version',
  [SETTINGS_UPDATES_COPY]: 'Copy',
  [SETTINGS_UPDATES_CHECK]: 'Check for updates',
  [SETTINGS_UPDATES_CHECK_NOTE]:
    'Opens the Microsoft Store’s Downloads and updates page, where Windows shows an update and installs it.',
  // EVERY PAGE INTRODUCES ITSELF, as the owner's settings.png does. Each says what the page is
  // about in a person's words — never how it is built, which is the sentence settings2.png shows
  // as the thing that must not ship.
  [SETTINGS_APPEARANCE_NOTE]: 'Theme, accent colour and how much the window shows at once.',
  [SETTINGS_VIEWING_NOTE]: 'How pages are laid out and what you see as you move through a document.',
  [SETTINGS_RENDERING_NOTE]: 'How pages are drawn. Change these only if something looks wrong.',
  [SETTINGS_EDITING_NOTE]: 'What a new comment, highlight or shape looks like before you change it.',
  [SETTINGS_OCR_NOTE]: 'Reading text in scanned pages. Recognition runs on this computer.',
  [SETTINGS_AI_NOTE]:
    'Providers and keys. A key is kept on this computer, encrypted for your Windows account, and is never exported or written to the log.',
  [SETTINGS_INTEGRATIONS_NOTE]: 'Other services Monstera can send a document to, and the keys they need.',
  [SETTINGS_PRIVACY_NOTE]: 'What Monstera keeps on this computer, and how to clear it.',
  [SETTINGS_ADVANCED_NOTE]: 'Things most people never need to change.',
  [SETTINGS_CATEGORY_TITLES.saving]: 'Saving',
  [SETTINGS_CATEGORY_TITLES.ocr]: 'OCR',
  [SETTINGS_CATEGORY_TITLES.keyboard]: 'Keyboard',
  [SETTINGS_CATEGORY_TITLES.updates]: 'Updates',
  [THEME_OPTION_TITLES.system]: 'Match the system',
  [THEME_OPTION_TITLES.light]: 'Light',
  [THEME_OPTION_TITLES.dark]: 'Dark',
  [UNIT_TITLES.pt]: 'Points',
  [UNIT_TITLES.mm]: 'Millimetres',
  [UNIT_TITLES.cm]: 'Centimetres',
  [UNIT_TITLES.m]: 'Metres',
  [UNIT_TITLES.in]: 'Inches',
  [UNIT_TITLES.ft]: 'Feet',
  [IMAGE_PAGES_TITLES.this]: 'This page only',
  [IMAGE_PAGES_TITLES.all]: 'Every page',
  [FALLBACK_FACE_TITLES.serif]: 'Serif',
  [FALLBACK_FACE_TITLES.sans]: 'Sans serif',
  [FALLBACK_FACE_TITLES.mono]: 'Monospaced',
  [SETTINGS_CATEGORY_AI]: 'AI',
  [AI_ANTHROPIC_KEY_TITLE]: 'Anthropic API key',
  [AI_OPENAI_KEY_TITLE]: 'OpenAI API key',
  [AI_GEMINI_KEY_TITLE]: 'Google Gemini API key',
  [AI_MISTRAL_KEY_TITLE]: 'Mistral API key',
  [AI_XAI_KEY_TITLE]: 'xAI API key',
  [AI_AZURE_OPENAI_KEY_TITLE]: 'Azure OpenAI key',
  [AI_AZURE_OPENAI_ENDPOINT_TITLE]: 'Azure OpenAI endpoint',
  [AI_OPENROUTER_KEY_TITLE]: 'OpenRouter API key',
  [AI_GROQ_KEY_TITLE]: 'Groq API key',
  [AI_PERPLEXITY_KEY_TITLE]: 'Perplexity API key',
  [AI_DEEPSEEK_KEY_TITLE]: 'DeepSeek API key',
  [SETTINGS_CATEGORY_INTEGRATIONS]: 'Integrations',
  [INTEGRATIONS_DOCUSIGN_KEY_TITLE]: 'DocuSign integration key',
  [DOCUSIGN_SEND_COMMAND_TITLE]: 'Send to DocuSign',
  [DOCUSIGN_RETRIEVE_COMMAND_TITLE]: 'Save signed copy from DocuSign',
  [DOCUSIGN_SEND_TITLE]: 'Send to DocuSign',
  [DOCUSIGN_SEND_SUBJECT]: 'Email subject',
  [DOCUSIGN_SEND_SIGNER_NAME]: 'Signer name',
  [DOCUSIGN_SEND_SIGNER_TITLE]: 'Signer {number}',
  [DOCUSIGN_SEND_SIGNER_EMAIL]: 'Signer email',
  [DOCUSIGN_SEND_ADD_SIGNER]: 'Add signer',
  [DOCUSIGN_SEND_REMOVE_SIGNER]: 'Remove signer',
  // SAYS WHAT LEAVES THE MACHINE, beside the button that sends it.
  [DOCUSIGN_SEND_NOTE]:
    'Sending uploads this document to DocuSign, and DocuSign emails each signer. You sign in to DocuSign in your web browser.',
  [DOCUSIGN_SEND_APPLY]: 'Send',
  [DOCUSIGN_NOTICE_TITLE]: 'DocuSign',
  [DOCUSIGN_NOTICE_NO_INTEGRATION_KEY]:
    'No DocuSign integration key is saved. Add one in Settings, under Integrations.',
  [DOCUSIGN_NOTICE_SECRETS_UNAVAILABLE]:
    'This computer has no secure place to keep a DocuSign sign-in, so nothing was sent.',
  [DOCUSIGN_NOTICE_SIGN_IN_CANCELLED]: 'The DocuSign sign-in was cancelled, so nothing was sent.',
  [DOCUSIGN_NOTICE_SIGN_IN_TIMED_OUT]:
    'The DocuSign sign-in was not finished within five minutes, so nothing was sent. Try again.',
  [DOCUSIGN_NOTICE_SIGN_IN_DENIED]:
    'DocuSign did not allow this application to sign in. Check the integration key and that its redirect address is registered.',
  [DOCUSIGN_NOTICE_SIGN_IN_UNAVAILABLE]:
    'The DocuSign sign-in could not be started on this computer, so nothing was sent.',
  [DOCUSIGN_NOTICE_UNAUTHORISED]:
    'DocuSign refused the sign-in. Try again, and you will be asked to sign in afresh.',
  [DOCUSIGN_NOTICE_REJECTED]: 'DocuSign refused the request, so nothing was sent.',
  [DOCUSIGN_NOTICE_UNREACHABLE]:
    'DocuSign could not be reached. Check your internet connection and try again.',
  [DOCUSIGN_NOTICE_UNEXPECTED_ANSWER]:
    'DocuSign answered in a way this application does not understand, so the answer was not used.',
  [DOCUSIGN_NOTICE_NO_ACCOUNT]:
    'Your DocuSign sign-in has no account this application can send from.',
  [DOCUSIGN_NOTICE_SENT]: 'Sent. DocuSign is emailing each signer now.',
  [DOCUSIGN_NOTICE_NOTHING_SENT]:
    'This document has not been sent to DocuSign since the application started, so there is no signed copy to save.',
  [DOCUSIGN_NOTICE_NOT_COMPLETED]:
    'DocuSign has not finished this document yet. Its status is: {status}.',
  [INTEGRATIONS_DOCUSIGN_ENVIRONMENT_TITLE]: 'DocuSign environment',
  [DOCUSIGN_ENVIRONMENT_PRODUCTION_TITLE]: 'Production',
  [DOCUSIGN_ENVIRONMENT_DEMO_TITLE]: 'Developer demo',
  [CLAUDE_REGION_TOOL_TITLE]: 'Send a box to Claude to recognise',
  // THE FIELD'S NAME, NOT ITS SCOPE: the two buttons under it are *Search this page* and *Search all pages*, so a label
  // saying *on this page* contradicted the second (F-E1).
  [FIND_LABEL]: 'Find text',
  // NOT 'Find', which is the toolbar command's title: two controls sharing an
  // accessible name is one a screen-reader user cannot tell apart, and it was
  // found by a test that could not tell them apart either.
  [FIND_SUBMIT]: 'Search this page',
  // A COUNT, because "found" without one cannot say whether narrowing the query
  // helped, which is the user's next decision.
  [FIND_MATCHES]: '{count, plural, one {# match} other {# matches}} on this page',
  // NOT "no results", which reads as a failure. The document was searched and
  // the word is not on this page — which is an answer.
  [FIND_EMPTY]: 'Nothing on this page matches.',
  [FIND_TRUNCATED]: 'More matches than can be listed. Narrow the search.',
  // The document was NOT searched, which is a different thing from finding
  // nothing and must never render as it.
  [FIND_REFUSED]: 'This page could not be searched just now.',
  [FIND_REPLACE_WITH]: 'Replace with',
  // SAYS THE SCOPE IN THE LABEL. A button reading "Replace" beside a per-page
  // match list would read as *replace this match*, and this command changes
  // every occurrence in the document — on pages the person is not looking at.
  // The scope is the one thing they cannot see, so it is the one thing the label
  // has to carry.
  [FIND_REPLACE_ALL]: 'Replace everywhere',
  // WHAT IT DID, AND WHAT IT COULD NOT. The limitation is real and measured —
  // `FPDFText_SetText` replaces an object's whole string, so a word a PDF drew
  // in two pieces is in neither piece — and a person who finds one survivor
  // afterwards needs to know it is a known shape rather than a failed run. The
  // count is deliberately absent: the command answers a version, not a tally,
  // and inventing one here would be a number nothing produced.
  [FIND_REPLACED]:
    'Replaced throughout the document. A word a PDF drew in separate pieces is left as it was — edit those a line at a time.',
  [UNDO_TITLE]: 'Undo',
  [REDO_TITLE]: 'Redo',
  [SAVE_TITLE]: 'Save',
  // "Save a copy" and NOT "Save as". They are different operations and the
  // label is the only thing telling the user which one this is: the document
  // does not move, so a person who picks this and closes the original is still
  // prompted about unsaved work. Naming it "Save as" would promise a move this
  // command deliberately does not make.
  [SAVE_COPY_TITLE]: 'Save a copy…',
  // THREE ENTRIES AND NOT ONE WITH A DIALOG. The format is the whole of the
  // decision, so a dialog whose only field is a three-way choice is a click
  // spent on something the menu can say. The name of each format is what a
  // person receiving the file will be told to expect, so it is the label.
  [EXPORT_FORM_DATA_JSON_TITLE]: 'Export form data as JSON…',
  [EXPORT_FORM_DATA_XFDF_TITLE]: 'Export form data as XFDF…',
  [EXPORT_FORM_DATA_FDF_TITLE]: 'Export form data as FDF…',
  // THREE EACH WAY. It was two for one commit, while XFDF had no reader — the
  // menu says what works, and an entry whose command refuses is the
  // display-only defect one layer below the surface.
  [IMPORT_FORM_DATA_JSON_TITLE]: 'Import form data from JSON…',
  [IMPORT_FORM_DATA_XFDF_TITLE]: 'Import form data from XFDF…',
  [IMPORT_FORM_DATA_FDF_TITLE]: 'Import form data from FDF…',
  [IMPORT_FORM_DATA_PROBLEM_TITLE]: 'That form data was not imported',
  // NAMES ALL THREE CAUSES, because this build genuinely cannot tell them
  // apart: the refusal happens inside the engine host and an apply's reason
  // does not cross that boundary. Claiming one of the three would be a guess
  // wearing a diagnosis's clothes, and the reader would act on it.
  [IMPORT_FORM_DATA_UNREADABLE]:
    'Nothing was changed. That file is not form data in the format you chose, so Monstera could not read it. Check that you picked the right format for the file.',
  [IMPORT_FORM_DATA_MATCHED_NOTHING]:
    'Nothing was changed. The file names {named, plural, one {# field} other {# fields}}, and this form has none of them. It may be the data of a different form.',
  [IMPORT_RESULT_TITLE]: 'Form data imported',
  [IMPORT_RESULT_FILLED]:
    '{count, plural, =0 {Every field the file names already held those values, so nothing needed filling.} one {Filled # field.} other {Filled # fields.}}',
  [IMPORT_RESULT_LEFT]:
    '{count, plural, one {# field was left as it was:} other {# fields were left as they were:}}',
  [IMPORT_RESULT_MORE]: '…and {count, plural, one {# more} other {# more}}.',
  [IMPORT_SKIP_NOT_IN_DOCUMENT]: 'This form has no field with that name.',
  [IMPORT_SKIP_READ_ONLY]: 'The field is locked, and the file holds a different value.',
  [IMPORT_SKIP_SEVERAL_VALUES]: 'The file gives several values, and this field takes one.',
  [IMPORT_SKIP_OPTION_NOT_OFFERED]: 'The value is not one of the field’s choices.',
  [IMPORT_SKIP_CANNOT_BE_FILLED]: 'This kind of field cannot take that value.',
  // A NAME BEGINNING WITH # is the record's place in the file, which is all a record with no name can be called by.
  [IMPORT_SKIP_UNREADABLE_RECORD]:
    'This entry in the file could not be read: it has no field name, or its value is not text. The rest of the file was read.',
  [IMPORT_FORM_DATA_TOO_LARGE]:
    'Nothing was changed. That file is {size}, and Monstera reads form data files up to {limit}. ' +
    'A form data file holds only text, so check that it is the file you meant.',
  [PAGE_TRANSITION_TITLE]: 'Page transition',
  [PAGE_TRANSITION_REPLACE]: 'None',
  [PAGE_TRANSITION_STYLE]: 'Transition',
  [PAGE_TRANSITION_DISSOLVE]: 'Dissolve',
  [PAGE_TRANSITION_FADE]: 'Fade',
  [PAGE_TRANSITION_BOX]: 'Box',
  [PAGE_TRANSITION_BLINDS]: 'Blinds',
  // Says what NONE does, because it is the option that reads as "leave it
  // alone" and is in fact a change: it writes a transition meaning no visible
  // effect, which is how a reader turns an existing one off.
  [PAGE_TRANSITION_REPLACE_NOTE]:
    'None sets the page to change with no visible effect. Transitions show in full-screen reading.',
  [PAGE_TRANSITION_DURATION]: 'Duration (seconds)',
  [PAGE_TRANSITION_APPLY]: 'Set transition',
  [PAGE_TRANSITION_NOT_A_NUMBER]: 'Duration is a number of seconds, from 0 to 60.',
  [PAGE_TRANSITION_COMMAND_TITLE]: 'Page transition…',
  // NO ELLIPSIS. The convention this file already follows is that a trailing
  // "…" promises a dialog, and this command applies immediately.
  [PAGE_BACKGROUND_COMMAND_TITLE]: 'Add page background…',
  [PAGE_BACKGROUND_TITLE]: 'Page background',
  [PAGE_BACKGROUND_EXPLAINS]: 'The colour fills each page behind its text and pictures.',
  [PAGE_BACKGROUND_COLOUR]: 'Colour',
  [PAGE_BACKGROUND_APPLY]: 'Add background',
  [PAGE_TINT_CREAM]: 'Cream',
  [PAGE_TINT_YELLOW]: 'Pale yellow',
  [PAGE_TINT_GREEN]: 'Pale green',
  [PAGE_TINT_BLUE]: 'Pale blue',
  [PAGE_TINT_PINK]: 'Pale pink',
  [PAGE_TINT_GREY]: 'Light grey',
  [RESIZE_PAGES_TITLE]: 'Resize pages',
  [RESIZE_PAGES_A3]: 'A3',
  [RESIZE_PAGES_A4]: 'A4',
  [RESIZE_PAGES_A5]: 'A5',
  [RESIZE_PAGES_LETTER]: 'Letter',
  [RESIZE_PAGES_LEGAL]: 'Legal',
  [RESIZE_PAGES_TABLOID]: 'Tabloid',
  [RESIZE_PAGES_PRESETS]: 'Paper size',
  [RESIZE_PAGES_WIDTH]: 'Width (points)',
  [RESIZE_PAGES_HEIGHT]: 'Height (points)',
  [RESIZE_PAGES_UNIFORM_NOTE]:
    'Content is scaled to fit and centred, keeping its proportions. A page that is turned takes ' +
    'the size you asked for as you see it.',
  [RESIZE_PAGES_APPLY]: 'Resize',
  [RESIZE_PAGES_NOT_A_SIZE]: 'Width and height are numbers of points, above 0 and up to 14400.',
  [RESIZE_PAGES_COMMAND_TITLE]: 'Resize pages…',
  // NO ELLIPSIS, because nothing is asked. The ellipsis in this file means *a
  // dialog opens next*, and this command runs on the pages themselves — it has
  // no angle to collect and no scope to choose.
  [DESKEW_PAGES_COMMAND_TITLE]: 'Straighten crooked pages',
  [MERGE_DOCUMENT_COMMAND_TITLE]: 'Merge documents…',
  [MERGE_DOCUMENT_TITLE]: 'Merge documents',
  [MERGE_DOCUMENT_LABEL]: 'Merge in',
  [MERGE_DOCUMENT_APPLY]: 'Merge',
  [MERGE_DOCUMENT_ORDER]: 'In the order they go in',
  [MERGE_DOCUMENT_ROW]: 'Document {number}',
  [MERGE_DOCUMENT_MOVE_UP]: 'Move document {number} up',
  [MERGE_DOCUMENT_MOVE_DOWN]: 'Move document {number} down',
  [MERGE_DOCUMENT_REMOVE]: 'Remove document {number}',
  [MERGE_DOCUMENT_ADD]: 'Add a document',
  [MERGE_DOCUMENT_NONE]: 'No document chosen yet. Add one, or choose a file.',
  [MERGE_DOCUMENT_PAGES]: 'Pages to take',
  [MERGE_DOCUMENT_PAGES_ALL]: 'All pages, or type some, like 1-3, 5',
  [MERGE_DOCUMENT_PAGES_COUNT]: '{count, plural, one {# page} other {# pages}} of {total} go in',
  [MERGE_DOCUMENT_PAGES_TOO_MANY]:
    'That picks out more separate groups of pages than a merge can carry ({limit} at most). Type fewer groups, like 1-40, or merge this document on its own.',
  [MERGE_DOCUMENT_PAGES_EMPTY]: 'Type the pages to take, or clear the box to take them all.',
  [MERGE_DOCUMENT_PICK]: 'Choose pages…',
  [MERGE_DOCUMENT_PICK_HIDE]: 'Hide pages',
  [MERGE_DOCUMENT_PICK_NOTE]: 'Click a page to take it or leave it. The box above shows what you chose.',
  [MERGE_DOCUMENT_PICK_TILE]: 'Page {number}',
  [INSERT_FROM_PDF_COMMAND_TITLE]: 'Insert from PDF…',
  [INSERT_FROM_PDF_TITLE]: 'Insert from PDF',
  [INSERT_FROM_PDF_LABEL]: 'Insert from',
  [INSERT_FROM_PDF_APPLY]: 'Insert',
  [RESTORE_VERSION_COMMAND_TITLE]: 'Restore a previous version…',
  [RESTORE_VERSION_TITLE]: 'Restore a previous version',
  [RESTORE_VERSION_INTRO]:
    'Each time you save, Monstera keeps the version it replaced. Choose one to save as a copy and open. Your document is not changed.',
  [RESTORE_VERSION_ROW]: 'Saved over {when} · {size}',
  [RESTORE_VERSION_RESTORE]: 'Restore as a copy…',
  [TOAST_RESTORE_NONE]: 'There is no earlier version of this file yet. One is kept each time you save over it.',
  [TOAST_RESTORE_GONE]: 'That version is no longer kept.',
  [INSERT_MARKDOWN_TITLE]: 'Insert from Markdown',
  [INSERT_MARKDOWN_FONT]: 'Font',
  [INSERT_MARKDOWN_APPLY]: 'Choose file…',
  [NEW_FROM_TEXT_TITLE]: 'New PDF',
  [NEW_FROM_TEXT_FONT]: 'Font',
  [NEW_FROM_TEXT_APPLY]: 'Choose file…',
  [REPLACE_PAGE_COMMAND_TITLE]: 'Replace pages…',
  [REPLACE_PAGE_TITLE]: 'Replace pages',
  [REPLACE_PAGE_LABEL]: 'Replace with',
  // NAMES THE PAGES, because this control destroys them and a reader must be able
  // to check they are the pages they mean before pressing.
  [REPLACE_PAGE_WHICH]:
    '{count, plural, one {Page {pages} will be removed and replaced.} other {Pages {pages} will be removed and replaced.}}',
  // SAID WHEN THE KERNEL WOULD REFUSE IT: pages apart pair one for one, so the counts must match. Pages apart are at
  // least two, so the count is never one.
  [REPLACE_PAGE_COUNTS_DIFFER]:
    '{count, plural, other {Choose # pages to put in: the pages being replaced are not next to each other.}}',
  [REPLACE_PAGE_APPLY]: '{count, plural, one {Replace page} other {Replace # pages}}',
  [SOURCE_CHOOSE_FILE]: 'Choose file…',
  [SOURCE_PAGE_COUNT]: '{count, plural, one {# page} other {# pages}}',
  [SOURCE_NONE_OPEN]: 'No other document is open. Choose a file.',
  [SOURCE_PAGES_NOTE]: 'Of the document above',
  [SOURCE_PAGES_EMPTY]: 'Type the pages to take from the document above.',
  [IMPORT_PAGE_AS_LAYER_COMMAND_TITLE]: 'Import page as layer…',
  [IMPORT_PAGE_AS_LAYER_TITLE]: 'Import a page as a layer',
  [IMPORT_PAGE_AS_LAYER_LABEL]: 'Layer from',
  // SAYS WHICH PAGE GOES OVER WHICH, in plain words (the owner's item 13e), as the choices change.
  [IMPORT_PAGE_AS_LAYER_WHICH]: 'Page {source} of {name} will be laid over page {page} as a layer you can hide.',
  [IMPORT_PAGE_AS_LAYER_WHICH_NONE]: 'The page you choose will be laid over page {page} as a layer you can hide.',
  [IMPORT_PAGE_AS_LAYER_SOURCE_PAGE]: 'Page',
  [IMPORT_PAGE_AS_LAYER_RANGE]: 'Choose a page of the document above, from 1 to {last}.',
  [IMPORT_PAGE_AS_LAYER_APPLY]: 'Import as layer',
  [EXTRACT_PAGES_COMMAND_TITLE]: 'Extract pages…',
  [EDIT_PAGE_EXTERNALLY_COMMAND_TITLE]: 'Edit page in another app…',
  [REIMPORT_EXTERNAL_EDIT_TITLE]: 'Put the edited page back?',
  // NAMES THE PAGE, because putting it back replaces one, and says the document is still
  // unchanged, because nothing happens until the answer is yes.
  [REIMPORT_EXTERNAL_EDIT_SAVED]:
    'Page {page} was saved in the other app. Put it back in place of page {page}? Your document has not changed yet.',
  [REIMPORT_EXTERNAL_EDIT_APPLY]: 'Put it back',
  [EXTERNAL_EDIT_PROBLEM_TITLE]: 'That page could not go to or come back from the other app',
  [EXTERNAL_EDIT_PROBLEM_NOT_PDF]:
    'The file name you chose does not end in .pdf, so nothing was written. Choose a name that ends in .pdf. Your document has not changed.',
  [EXTERNAL_EDIT_PROBLEM_LAUNCH_FAILED]:
    'The page was saved where you chose, but no app on this computer opened it, so it is not being watched for changes. Your document has not changed.',
  [EXTERNAL_EDIT_PROBLEM_NOT_WATCHABLE]:
    'The page was saved, but that folder cannot be watched for changes, so it was not opened for editing. Choose another folder. Your document has not changed.',
  [EXTERNAL_EDIT_PROBLEM_DOCUMENT_CHANGED]:
    'This document changed after the page was sent out, so the edit was not put back — it could have replaced the wrong page. Your document has not changed, and the edited file is still where you saved it.',
  [EXTERNAL_EDIT_PROBLEM_OPEN_ELSEWHERE]:
    'The edited file is already open in a tab, and that tab shows it as it was when it was opened. Close that tab and try again. Your document has not changed.',
  [EXTERNAL_EDIT_PROBLEM_ABSENT]:
    'The edited file is no longer where it was saved, so nothing was put back. Your document has not changed.',
  [EXTERNAL_EDIT_PROBLEM_AT_CAPACITY]:
    'There isn’t enough free disk space to open the edited file, so nothing was put back. Free some space on this computer and try again. Your document has not changed.',
  [EXTERNAL_EDIT_PROBLEM_BUSY]:
    'The other app still holds the edited file and lets nobody else read it, so nothing was put back. Close it there and try again. Your document has not changed.',
  [EXTERNAL_EDIT_PROBLEM_DENIED]:
    'You do not have permission to read the edited file, so nothing was put back. Save it somewhere you can read and try again. Your document has not changed.',
  [EXTRACT_PAGES_TITLE]: 'Extract pages',
  [EXTRACT_PAGES_LABEL]: 'Pages to extract',
  // SAYS WHAT HAPPENS TO THE OPEN DOCUMENT, because the obvious worry about a
  // control called *extract* is whether it removes them. It does not.
  [EXTRACT_PAGES_EMPTY]:
    'Type the pages to extract, for example 1-3, 5. This document is not changed.',
  [EXTRACT_PAGES_APPLY]: 'Extract to a new PDF',
  [SPLIT_DOCUMENT_COMMAND_TITLE]: 'Split…',
  [SPLIT_DOCUMENT_TITLE]: 'Split into several PDFs',
  [SPLIT_DOCUMENT_EACH_PAGE]: 'One file for each page',
  [SPLIT_DOCUMENT_RANGES]: 'One file for each range',
  [SPLIT_DOCUMENT_HOW]: 'How to split',
  [SPLIT_DOCUMENT_EACH_PAGE_NOTE]: 'Every page becomes a PDF of its own.',
  [SPLIT_DOCUMENT_RANGES_NOTE]: 'Each range you type becomes one PDF, for example 1-3, 4-6.',
  [SPLIT_DOCUMENT_LABEL]: 'Ranges',
  [SPLIT_DOCUMENT_EMPTY]: 'Type the ranges to split into, for example 1-3, 4-6.',
  // THE NUMBER A READER CHECKS BEFORE PRESSING, and it says where they go —
  // the folder is chosen after this dialog, so *saved* would be premature.
  [SPLIT_DOCUMENT_FILES]:
    'This document is not changed. {files, plural, one {# file} other {# files}} will be written.',
  [SPLIT_DOCUMENT_APPLY]: 'Choose a folder…',
  [EXPORT_PAGE_IMAGES_COMMAND_TITLE]: 'Export pages as images…',
  [EXPORT_PAGE_IMAGES_TITLE]: 'Export pages as images',
  [EXPORT_WORD_COMMAND_TITLE]: 'Export to Word…',
  [EXPORT_POWERPOINT_COMMAND_TITLE]: 'Export to PowerPoint…',
  [EXPORT_WORD_TITLE]: 'Export to Word',
  [EXPORT_WORD_MODE]: 'What to keep',
  [EXPORT_WORD_MODE_NOTE]: 'How closely the Word file follows the pages.',
  [EXPORT_WORD_RICH]: 'Editable text',
  [EXPORT_WORD_RICH_NOTE]: 'Text and its fonts, flowing like a normal document.',
  [EXPORT_WORD_LAYOUT]: 'Page layout',
  [EXPORT_WORD_LAYOUT_NOTE]: 'Each line where it sits on the page.',
  [EXPORT_WORD_TEXT]: 'Words only',
  [EXPORT_WORD_TEXT_NOTE]: 'Just the words, with no pictures and no layout.',
  [EXPORT_WORD_APPLY]: 'Choose where to save…',
  [EXPORT_WORD_PAGES_NOTE]: 'The Word file holds these pages, in order.',
  [SCAN_SOURCE]: 'What is in this document?',
  [SCAN_SOURCE_NOTE]: 'This decides whether the pages are read before they are saved.',
  [SCAN_SOURCE_TYPED]: 'Typed text',
  [SCAN_SOURCE_TYPED_NOTE]: 'The words are already in the PDF, so nothing needs reading.',
  [SCAN_SOURCE_SCANNED]: 'Handwritten or scanned',
  [SCAN_SOURCE_SCANNED_NOTE]: 'The pages are pictures. Monstera reads them first, then saves what it read.',
  [SCAN_READER]: 'Read the pages with',
  [SCAN_READER_BUILT_IN]: 'This computer',
  [SCAN_READER_BUILT_IN_NOTE]: 'For printed text only. Nothing leaves your computer.',
  [SCAN_READER_CLAUDE]: 'Claude',
  [SCAN_READER_CLAUDE_NOTE]: 'Reads handwriting too. Each page is sent to Anthropic.',
  [SCAN_READER_AZURE]: 'Azure',
  [SCAN_READER_AZURE_NOTE]: 'Reads handwriting too. Each page is sent to Microsoft Azure.',
  [SCAN_READERS_NONE]:
    'No reader is set up. Printed scans need the text models on this computer, and handwriting needs a Claude or Azure key in Settings.',
  // SAID BEFORE ANYTHING IS SENT (ADR-0202), with the count the row names, as the Excel export says it. No cost is stated.
  [SCAN_SENDS_CLAUDE]:
    '{every, select, yes {{count, plural, one {This document’s page} other {All # pages of this document}}} other {{count, plural, one {One page of this document} other {# pages of this document}}}} will be sent to Anthropic’s Claude to be read.',
  [SCAN_SENDS_AZURE]:
    '{every, select, yes {{count, plural, one {This document’s page} other {All # pages of this document}}} other {{count, plural, one {One page of this document} other {# pages of this document}}}} will be sent to Azure Document Intelligence to be read. Each copy is deleted from Azure after it is read.',
  [SCAN_WORD_OUTPUT_NOTE]:
    'The Word file holds the words only. They are also kept, unseen, in this document so they can be searched, and Undo takes them out again.',
  [EXPORT_POWERPOINT_TITLE]: 'Export to PowerPoint',
  [EXPORT_POWERPOINT_PAGES_NOTE]: 'Each page becomes one slide.',
  [EXPORT_POWERPOINT_MODE]: 'What should the slides hold?',
  // THE SCAN SENTENCE LIVES HERE because it is true of the choice, not of one option: a scanned page is the case where
  // editing needs words the file does not have yet, and the person should read what that costs before choosing.
  [EXPORT_POWERPOINT_MODE_NOTE]:
    'A scanned page keeps its picture, and the words found on it are laid over it as text you can edit. Those words are also added to this document, and Undo takes them out.',
  [EXPORT_POWERPOINT_EDITABLE]: 'Editable',
  [EXPORT_POWERPOINT_EDITABLE_NOTE]:
    'Words, pictures and simple shapes become real slide objects you can change. Text is drawn with the fonts on the computer that opens the file, so a line can look a little different.',
  [EXPORT_POWERPOINT_EXACT]: 'Exact look',
  [EXPORT_POWERPOINT_EXACT_NOTE]:
    'Each page is one picture, so the slide looks exactly like the page. Nothing on it can be edited.',
  [POWERPOINT_OUTCOME_TITLE]: 'PowerPoint file saved',
  // THE PAGES THAT COULD NOT BE MADE EDITABLE, by the numbers a person counts them by (ADR-0210). `{pages}` is already
  // joined, and `{more}` is how many the list does not name.
  [POWERPOINT_OUTCOME_FELL_BACK]:
    '{count, plural, one {Page {pages} could not be made editable, so it is saved as a picture of the page.} other {These pages could not be made editable, so they are saved as pictures of the page: {pages}.}}',
  [POWERPOINT_OUTCOME_FELL_BACK_MORE]: 'And {more} more.',
  [POWERPOINT_OUTCOME_RECOGNISED]:
    '{count, plural, one {The words on one scanned page were read and added to this document. Undo takes them out.} other {The words on # scanned pages were read and added to this document. Undo takes them out.}}',
  [POWERPOINT_OUTCOME_NO_MODEL]:
    'Scanned pages stay pictures because no text recognition language is installed on this computer.',
  [EXPORT_TEXT_TITLE]: 'Export text',
  [EXPORT_LAYOUT_TEXT_TITLE]: 'Export text with layout',
  [EXPORT_TEXT_PAGES_NOTE]: 'The text file holds these pages, in order.',
  [EXPORT_PAGES_APPLY]: 'Choose where to save…',
  [EXPORT_PDFA_COMMAND_TITLE]: 'Export as PDF/A…',
  [PDFA_REMOVALS_TITLE]: 'Saved as PDF/A',
  [OPTIMIZE_COMMAND_TITLE]: 'Save a smaller copy…',
  [OPTIMIZE_TITLE]: 'Save a smaller copy',
  [OPTIMIZE_QUALITY]: 'Image quality',
  [OPTIMIZE_HIGH]: 'High',
  [OPTIMIZE_MEDIUM]: 'Medium',
  [OPTIMIZE_LOW]: 'Low — the smallest file',
  [OPTIMIZE_MEASURE]: 'Check the size',
  [OPTIMIZE_SIZES]: 'Now {before}. The copy would be {after}, {percent}% smaller.',
  [OPTIMIZE_NOT_SMALLER]: 'Now {before}. The copy would be {after}, which is not smaller, so it would not be saved.',
  [OPTIMIZE_SAVE]: 'Choose where to save…',
  [OPTIMIZE_KEEPS]: 'The open document is not changed. Only pictures are made smaller.',
  [OPTIMIZE_SIZE]: 'A size I choose',
  [OPTIMIZE_SIZE_AMOUNT]: 'Size',
  [OPTIMIZE_SIZE_UNIT]: 'Unit',
  [OPTIMIZE_UNIT_KB]: 'KB',
  [OPTIMIZE_UNIT_MB]: 'MB',
  [OPTIMIZE_SIZE_OUT_OF_BOUNDS]: 'Type a size from {least} to {most}.',
  [OPTIMIZE_SMALLEST]: 'The smallest this file can go is {after}. Pictures are at their lowest. Save it anyway?',
  // THE LEVEL, NAMED: the file is what the person asked for, and this says which (the owner's N7).
  [PDFA_REMOVALS_SAVED]: 'Saved as PDF/A-{level}b.',
  [PDFA_REMOVALS_LEFT_OUT]: 'PDF/A cannot keep these, so they were left out:',
  // BY KIND AND PAGE, never the converter's words. A pop-up is the window a comment opens in; the comment stays.
  [PDFA_LEFT_OUT_POPUP]:
    '{count, plural, one {One comment pop-up} other {# comment pop-ups}} on page {page}. The comments and their text are kept.',
  [PDFA_LEFT_OUT_HIDDEN]: '{count, plural, one {One hidden mark} other {# hidden marks}} on page {page}.',
  [PDFA_LEFT_OUT_SOUND]: '{count, plural, one {One sound} other {# sounds}} on page {page}.',
  [PDFA_LEFT_OUT_MOVIE]: '{count, plural, one {One video} other {# videos}} on page {page}.',
  [PDFA_LEFT_OUT_3D]: '{count, plural, one {One 3D model} other {# 3D models}} on page {page}.',
  [PDFA_LEFT_OUT_OTHER]: '{count, plural, one {One other item} other {# other items}} the archival format cannot hold.',
  [PDFA_LEFT_OUT_MORE]: '{count, plural, one {One more item} other {# more items}} like these on later pages.',
  [PDFA_REMOVALS_TAGS]: 'This document had tags that let screen readers follow it. The PDF/A file does not keep them.',
  [PDFA_LEVEL_TITLE]: 'Export as PDF/A',
  [PDFA_LEVEL]: 'Level',
  [PDFA_LEVEL_2B]: 'PDF/A-2b',
  [PDFA_LEVEL_2B_NOTE]: 'The usual choice for keeping documents.',
  [PDFA_LEVEL_1B]: 'PDF/A-1b',
  [PDFA_LEVEL_1B_NOTE]: 'The oldest level, for systems that ask for it. Cannot keep transparency.',
  [PDFA_LEVEL_3B]: 'PDF/A-3b',
  [PDFA_LEVEL_3B_NOTE]: 'Like 2b, and may also carry attached files.',
  // ADR-0282 Decision 3's words, the owner's answers of 2026-11-01: what the copy is, what it can no longer do, and that
  // the document stays as it is; the fields and tags lines shown only where the document has them.
  [TEXT_TO_CURVES_COMMAND_TITLE]: 'Convert text to curves…',
  [TEXT_TO_CURVES_TITLE]: 'Convert text to curves',
  [TEXT_TO_CURVES_SAVES]:
    'Monstera will save a copy of this document where every letter is drawn as a shape. The copy looks the same and prints the same on any computer.',
  [TEXT_TO_CURVES_LOSES]:
    'In the copy, the text can no longer be searched, selected, copied, edited or read aloud, and the file may be larger. Your document stays as it is.',
  [TEXT_TO_CURVES_FIELDS]:
    'Its form fields become part of the page: what they show now is kept, and they can no longer be filled.',
  [TEXT_TO_CURVES_TAGS]: 'Its reading order and tags are removed.',
  [TEXT_TO_CURVES_APPLY]: 'Save a copy…',
  [CURVES_RESULT_TITLE]: 'Copy saved with text as curves',
  // THE SIZE IS STATED, NEVER CAPPED (Decision 7): a page in fonts that are not embedded grew 77 and 257 times.
  [CURVES_RESULT_SIZE]: 'The copy is {after}. The document is {before}.',
  [CURVES_RESULT_KEPT_ALL]: 'Everything else the document holds was kept.',
  [CURVES_RESULT_LOST]: 'The copy did not keep everything:',
  [CURVES_RESULT_UNCOMPARED]: 'Monstera could not count what the copy kept, so it cannot say whether anything else was left out.',
  [CURVES_RESULT_FONTS_LEFT]:
    '{count, plural, one {One font could not be turned into shapes and is still in the copy.} other {# fonts could not be turned into shapes and are still in the copy.}}',
  [CURVES_RESULT_OPEN]: 'Open the copy',
  // BY KIND AND COUNT (Decision 4): what the copy kept of what the document had, never the converter's words.
  [CURVES_LOST_PAGES]: '{after} of {before, plural, one {one page} other {# pages}} kept.',
  [CURVES_LOST_MARKS]: '{after} of {before, plural, one {one comment or mark} other {# comments and marks}} kept.',
  [CURVES_LOST_LINKS]: '{after} of {before, plural, one {one link} other {# links}} kept.',
  [CURVES_LOST_LINK_TARGETS]: '{after} of {before, plural, one {one link} other {# links}} still go somewhere.',
  [CURVES_LOST_BOOKMARKS]: '{after} of {before, plural, one {one bookmark} other {# bookmarks}} kept.',
  [CURVES_LOST_ATTACHMENTS]: '{after} of {before, plural, one {one attached file} other {# attached files}} kept.',
  [CURVES_LOST_LAYERS]: '{after} of {before, plural, one {one layer} other {# layers}} kept.',
  [CURVES_LOST_FIELDS]:
    '{after} of {before, plural, one {one form field} other {# form fields}} kept. What they showed is part of the page.',
  [CURVES_LOST_TAGS]: '{after} of {before, plural, one {one tag} other {# tags}} for screen readers kept.',
  [CURVES_LOST_TITLE]: 'The document’s title.',
  [PRINT_COMMAND_TITLE]: 'Print…',
  [EMAIL_COMMAND_TITLE]: 'Email…',
  [PRINT_TITLE]: 'Print',
  [PRINT_DPI]: 'Print quality',
  [PRINT_DPI_150]: 'Draft',
  [PRINT_DPI_300]: 'Standard',
  [PRINT_DPI_600]: 'High',
  [PRINT_DPI_150_NOTE]: '150 dots per inch. Quick, and enough to check a layout.',
  [PRINT_DPI_300_NOTE]: '300 dots per inch. Sharp text, for most printing.',
  [PRINT_DPI_600_NOTE]: 'Up to 600 dots per inch. A very large page is printed at less.',
  [PRINT_QUALITY_DESCRIPTION]:
    'The quality the Print dialog starts on: Draft is 150 dots per inch, Standard 300 and High up to 600. You can still choose another each time you print.',
  [RENDER_QUALITY_TITLE]: 'Page sharpness',
  [RENDER_QUALITY_DESCRIPTION]:
    'Exact matches your screen’s pixels and keeps text crisp. 1.5× and 2× draw more pixels and shrink them to fit, which smooths fine line drawings and uses more memory.',
  [RENDER_QUALITY_EXACT]: 'Exact',
  [RENDER_QUALITY_ONE_AND_A_HALF]: '1.5×',
  [RENDER_QUALITY_DOUBLE]: '2×',
  [PAGE_MEMORY_TITLE]: 'Memory for pages',
  [PAGE_MEMORY_DESCRIPTION]:
    'How much memory drawn pages may use. The pages on screen are always drawn; the next page is drawn ahead of you only within this. Automatic is a quarter of this computer’s memory.',
  [PAGE_MEMORY_AUTOMATIC]: 'Automatic',
  [PAGE_MEMORY_512]: '512 MB',
  [PAGE_MEMORY_1024]: '1 GB',
  [PAGE_MEMORY_2048]: '2 GB',
  [PAGE_MEMORY_4096]: '4 GB',
  [TILE_THRESHOLD_TITLE]: 'Draw pages in pieces above',
  [TILE_THRESHOLD_DESCRIPTION]:
    'Zoomed in past this, a page is drawn only where you are looking, which keeps memory low on large pages. Lower uses less memory.',
  [PRINT_APPLY]: 'Choose a printer…',
  [PRINT_PAGES_NOTE]: 'The printer dialog opens on these pages.',
  [GROUP_COMPARE]: 'Compare',
  [GROUP_COMMENT_FILES]: 'Comment files',
  [ACCESSIBILITY_COMMAND_TITLE]: 'Accessibility check',
  [ACCESSIBILITY_SUMMARY]:
    '{failed, plural, =0 {No automatic check found a problem.} one {One check found a problem.} other {# checks found a problem.}} {undetermined, plural, =0 {} one {One more needs a person to look at it.} other {# more need a person to look at them.}}',
  [ACCESSIBILITY_NOT_CONFORMANCE]:
    'These are the PDF/UA checks a computer can make from the file. They do not show the document is accessible: the checks below need a person.',
  [ACCESSIBILITY_REFUSED]: 'The document could not be checked. It may be busy or no longer open.',
  [ACCESSIBILITY_PERSON_HEADING]: 'Checks for a person',
  [ACCESSIBILITY_RULE_5_1]: 'The file says it follows PDF/UA',
  [ACCESSIBILITY_RULE_6_2_1]: 'The file is marked as tagged',
  [ACCESSIBILITY_RULE_7_1_4]: 'The tags are not marked as suspect',
  [ACCESSIBILITY_RULE_7_1_5]: 'Every custom tag maps to a standard one',
  [ACCESSIBILITY_RULE_7_1_8]: 'The file has document metadata',
  [ACCESSIBILITY_RULE_7_1_9]: 'The metadata gives the document a title',
  [ACCESSIBILITY_RULE_7_1_10]: 'Viewers show the title, not the file name',
  [ACCESSIBILITY_RULE_7_1_11]: 'The file has a tag tree',
  [ACCESSIBILITY_RULE_7_3_1]: 'Every figure has alternative text',
  [ACCESSIBILITY_RULE_7_16_1]: 'Encryption still lets assistive technology read the text',
  [ACCESSIBILITY_RULE_7_18_1_2]: 'Every comment and mark has a description',
  [ACCESSIBILITY_RULE_7_18_1_3]: 'Every form field has a description',
  [ACCESSIBILITY_RULE_7_18_3_1]: 'Pages with comments or fields follow the tag order for Tab',
  [ACCESSIBILITY_RULE_7_18_5_2]: 'Every link has a description',
  [ACCESSIBILITY_RULE_7_21_4_1_1]: 'Every font is embedded in the file',
  [ACCESSIBILITY_RULE_UNKNOWN]: 'Rule {clause} test {test}',
  [ACCESSIBILITY_HUMAN_READING_ORDER]: 'The reading order follows the page as it is meant to be read',
  [ACCESSIBILITY_HUMAN_ALT_TEXT]: 'Alternative text describes what each figure shows',
  [ACCESSIBILITY_HUMAN_HEADINGS]: 'Headings match the document’s real sections',
  [ACCESSIBILITY_HUMAN_TABLES]: 'Table headers are the right cells',
  [ACCESSIBILITY_HUMAN_COLOUR]: 'Colour is never the only way something is shown',
  [ACCESSIBILITY_HUMAN_LANGUAGE]: 'Passages in another language are marked as such',
  [ACCESSIBILITY_HUMAN_LINKS]: 'Link text says where each link goes',
  // THE ACCESSIBILITY TAB (ADR-0183). Plain words: what is wrong, why it matters, and what to do — and where Monstera
  // cannot make the repair, whose it is (the program that made the file), never a promise of a tool that does not exist.
  [CONTEXT_PANEL_TAB_ACCESSIBILITY]: 'Accessibility',
  [ACCESSIBILITY_SECTIONS_LABEL]: 'Accessibility tools',
  [ACCESSIBILITY_SECTION_CHECK]: 'Check',
  [ACCESSIBILITY_SECTION_ORDER]: 'Reading order',
  [ACCESSIBILITY_INTRO]:
    'Checks whether this document works for people who use a screen reader, and lists what to fix. The document is not changed.',
  [ACCESSIBILITY_RUN]: 'Check this document',
  [ACCESSIBILITY_RUN_AGAIN]: 'Check again',
  [ACCESSIBILITY_RUNNING]: 'Checking the document…',
  [ACCESSIBILITY_STALE]: 'The document has changed since this check. Check again to see where things stand now.',
  [ACCESSIBILITY_ALL_CLEAR]:
    'No automatic check found a problem. That does not mean the document is accessible: the checks at the bottom still need a person.',
  [ACCESSIBILITY_FIX_HEADING]: 'Needs fixing',
  [ACCESSIBILITY_PERSON_RESULT_HEADING]: 'Needs a person to check',
  [ACCESSIBILITY_PASSED_HEADING]: '{count, plural, one {# check passed} other {# checks passed}}',
  [ACCESSIBILITY_WHOLE_FILE]: 'This is about the whole file, so there is nothing to point to on a page.',
  [ACCESSIBILITY_UNDECIDED]:
    'Monstera cannot tell whether this is a problem, because the description may be kept on a tag it does not read. Check it by hand.',
  [ACCESSIBILITY_SHOW_PROBLEM]: 'Page {page}',
  [ACCESSIBILITY_SHOW_PROBLEM_LABEL]: 'Show problem {number} of {total}, on page {page}',
  [ACCESSIBILITY_SHOWN_ON_PAGE]: 'Marked on page {page}.',
  [ACCESSIBILITY_HIDE_MARK]: 'Clear the mark on the page',
  [ACCESSIBILITY_COUNT]: '{count, plural, one {# problem} other {# problems}}',
  [ORDER_READING]: 'Reading the items on page {page}…',
  [ORDER_INTRO]: 'A screen reader reads this page in the order below. Choose an item to see where it is on the page.',
  [ORDER_NO_TEXT]: 'No text',
  [ORDER_SHOW_ITEM]: 'Show {name} on the page',
  // EVERY NAME A PERSON SEES FOR A STRUCTURE TYPE, in one message: the `other` branch is the fallback, so a type this
  // table does not know — an engine's own spelling, a name a document invented — is *Other element*, never the string.
  [STRUCTURE_ROLE_NAME]:
    '{role, select, Document {Document} Part {Part} Art {Article} Sect {Section} Div {Group} BlockQuote {Block quote} Caption {Caption} TOC {Table of contents} TOCI {Table of contents entry} Index {Index} NonStruct {Container} Private {Private element} DocumentFragment {Document fragment} Aside {Side note} Title {Title} FENote {Footnote} Sub {Sub-part} P {Paragraph} H {Heading} H1 {Heading 1} H2 {Heading 2} H3 {Heading 3} H4 {Heading 4} H5 {Heading 5} H6 {Heading 6} L {List} LI {List item} Lbl {List label} LBody {List text} Table {Table} TR {Table row} TH {Table header cell} TD {Table cell} THead {Table header rows} TBody {Table body} TFoot {Table footer} Span {Inline text} Quote {Quotation} Note {Note} Reference {Reference} BibEntry {Bibliography entry} Code {Code} Link {Link} Annot {Annotation} Em {Emphasis} Strong {Strong text} Ruby {Ruby annotation} RB {Ruby base} RT {Ruby text} RP {Ruby punctuation} Warichu {Warichu note} WT {Warichu text} WP {Warichu punctuation} Figure {Figure} Formula {Formula} Form {Form field} Artifact {Page decoration} other {Other element}}',
  [ACCESSIBILITY_EXPLAIN_5_1]:
    'The file does not say it follows the PDF/UA accessibility standard, so checkers cannot tell it was built for screen readers. Export it again from the program that made it, with the PDF/UA option switched on.',
  [ACCESSIBILITY_EXPLAIN_6_2_1]:
    'The file is not marked as tagged, so a screen reader treats each page as a flat picture of text and may read it in the wrong order. Add tags in the program that made the file, then export it again.',
  [ACCESSIBILITY_EXPLAIN_7_1_4]:
    'The tags are marked as suspect: the program that made them was not sure they are right. Check the tags in that program, then export the file again.',
  [ACCESSIBILITY_EXPLAIN_7_1_5]:
    'A tag has a made-up name that does not map to a standard one, so a screen reader does not know what it is. In the program that made the file, map each custom tag to a standard one.',
  [ACCESSIBILITY_EXPLAIN_7_1_8]:
    'The file has no document information, so assistive software cannot read out its title or details. Fill in the title in the program that made the file, then export it again.',
  [ACCESSIBILITY_EXPLAIN_7_1_9]:
    'The document has no title, so a screen reader announces the file name instead. Give the document a title in the program that made it.',
  [ACCESSIBILITY_EXPLAIN_7_1_10]:
    'The window title shows the file name instead of the document’s title. In the program that made the file, turn on the option to show the document title.',
  [ACCESSIBILITY_EXPLAIN_7_1_11]:
    'The file has no tags at all, so a screen reader cannot find its headings, lists or tables. Add tags in the program that made the file, then export it again.',
  [ACCESSIBILITY_EXPLAIN_7_3_1]:
    'A picture has no description, so a screen reader cannot say what it shows. Add alternative text to each picture in the program that made the file.',
  [ACCESSIBILITY_EXPLAIN_7_16_1]:
    'The password protection stops assistive software from reading the text. When you set a password, leave “text access for screen readers” allowed.',
  [ACCESSIBILITY_EXPLAIN_7_18_1_2]:
    'A comment or mark has no description, so a screen reader cannot say what it is. Give each one a short description in the program that made it.',
  [ACCESSIBILITY_EXPLAIN_7_18_1_3]:
    'A form field has no label, so a screen reader user cannot tell what to type in it. Give each field a short description, such as its tooltip, in the program that made the form.',
  [ACCESSIBILITY_EXPLAIN_7_18_3_1]:
    'A page with comments or form fields does not follow the tag order when you press Tab, so keyboard users jump around. Set the page’s tab order to follow the document structure, in the program that made the file.',
  [ACCESSIBILITY_EXPLAIN_7_18_5_2]:
    'A link has no description: screen readers can’t say where it goes. Give each link a short description in the program that made the file.',
  [ACCESSIBILITY_EXPLAIN_7_21_4_1_1]:
    'A font is not stored inside the file, so another computer may show different letters, or none. Export the file again with the fonts embedded.',
  [EXPORT_ANNOTATIONS_JSON_TITLE]: 'Export comments as JSON…',
  [EXPORT_ANNOTATIONS_XFDF_TITLE]: 'Export comments as XFDF…',
  [EXPORT_ANNOTATIONS_FDF_TITLE]: 'Export comments as FDF…',
  [IMPORT_ANNOTATIONS_JSON_TITLE]: 'Import comments from JSON…',
  [IMPORT_ANNOTATIONS_XFDF_TITLE]: 'Import comments from XFDF…',
  [IMPORT_ANNOTATIONS_FDF_TITLE]: 'Import comments from FDF…',
  [IMPORT_ANNOTATIONS_PROBLEM_TITLE]: 'Those comments were not imported',
  [COMMENTS_IMPORT_RESULT_TITLE]: 'Comments import',
  [COMMENTS_IMPORT_COUNT]: '{count, plural, one {# comment imported.} other {# comments imported.}}',
  [COMMENTS_IMPORT_EMPTY]: 'This file contains no comments. Nothing was added.',
  [COMMENTS_IMPORT_MISSING_PAGE]: 'Comment {comment} was on page {page}, which this document does not have ({pages, plural, one {# page} other {# pages}}).',
  [COMMENTS_IMPORT_UNSUPPORTED]: 'Comment {comment}: Monstera cannot import this kind of comment.',
  [COMMENTS_IMPORT_INVALID]: 'Comment {comment} has an invalid {field} entry.',
  [COMMENTS_IMPORT_MISSING_ENTRY]: 'Comment {comment} is missing its {field} entry.',
  [COMMENTS_IMPORT_MORE]: '{count, plural, one {# more comment was skipped.} other {# more comments were skipped.}} The list above shows the first {listed}.',
  [COMMENTS_IMPORT_FIELDS.entry]: 'comment', [COMMENTS_IMPORT_FIELDS.page]: 'page',
  [COMMENTS_IMPORT_FIELDS.subtype]: 'kind', [COMMENTS_IMPORT_FIELDS.rect]: 'position',
  [COMMENTS_IMPORT_FIELDS.colour]: 'colour', [COMMENTS_IMPORT_FIELDS.interiorColour]: 'fill colour',
  [COMMENTS_IMPORT_FIELDS.opacity]: 'opacity', [COMMENTS_IMPORT_FIELDS.borderWidth]: 'line width',
  [COMMENTS_IMPORT_FIELDS.contents]: 'text', [COMMENTS_IMPORT_FIELDS.author]: 'author',
  [COMMENTS_IMPORT_FIELDS.subject]: 'subject', [COMMENTS_IMPORT_FIELDS.modified]: 'date',
  [COMMENTS_IMPORT_FIELDS.quadPoints]: 'marked text position', [COMMENTS_IMPORT_FIELDS.inkList]: 'drawn stroke',
  [COMMENTS_IMPORT_FIELDS.vertices]: 'shape points', [COMMENTS_IMPORT_FIELDS.line]: 'line ends',
  [COMMENTS_IMPORT_FIELDS.lineEndings]: 'line ending style', [COMMENTS_IMPORT_FIELDS.icon]: 'note icon',
  [COMMENTS_IMPORT_FIELDS.defaultAppearance]: 'text appearance',
  [IMPORT_ANNOTATIONS_UNREADABLE]:
    'This file could not be read as comments in the chosen format. Nothing was added.',
  [IMPORT_ANNOTATIONS_TOO_LARGE]:
    'Nothing was added. That file is {size}, and Monstera reads comment files up to {limit}. ' +
    'A comment file holds only text, so check that it is the file you meant.',
  [COMPARE_COMMAND_TITLE]: 'Compare documents…',
  [OPTIMIZE_CHECKING]: 'Checking the size of a smaller copy',
  [READ_BARCODES_COMMAND_TITLE]: 'Read barcodes',
  [PLACE_BARCODE_TOOL_TITLE]: 'Add a barcode',
  [PAGE_BARCODES_TITLE]: 'Barcodes on this page',
  [PAGE_BARCODES_FOUND]: '{count, plural, one {One barcode on page {page}.} other {# barcodes on page {page}.}}',
  [PAGE_BARCODES_NONE]: 'No barcodes were found on page {page}.',
  [PAGE_BARCODES_TRUNCATED]: 'This page has more barcodes than can be listed. Only the first ones are shown.',
  [PAGE_BARCODES_REFUSED]: 'Something went wrong in Monstera, so the barcodes on page {page} were not read. Close this window and try again.',
  [PAGE_BARCODES_TYPE]: 'Type',
  [PAGE_BARCODES_CONTENT]: 'What it says',
  [PAGE_BARCODES_PAGE]: 'Page',
  [PAGE_BARCODES_FOUND_ALL]: '{count, plural, one {One barcode in this document.} other {# barcodes in this document.}}',
  [PAGE_BARCODES_NONE_ALL]: 'No barcodes were found in this document.',
  [PAGE_BARCODES_COPY]: 'Copy barcode {number}',
  [PAGE_BARCODES_COPY_ALL]: 'Copy all',
  [PAGE_BARCODES_OPEN]: 'Open the link in barcode {number}',
  [PAGE_BARCODES_READ_ALL]: 'Read barcodes on all pages',
  [PAGE_BARCODES_KIND_LINK]: 'Web link',
  [PAGE_BARCODES_KIND_PHONE]: 'Phone number',
  [PAGE_BARCODES_KIND_EMAIL]: 'Email address',
  [PAGE_BARCODES_KIND_CONTACT]: 'Contact card',
  [PAGE_BARCODES_KIND_TEXT]: 'Text',
  [PAGE_BARCODES_FIELD_NAME]: 'Name',
  [PAGE_BARCODES_FIELD_TITLE]: 'Title',
  [PAGE_BARCODES_FIELD_COMPANY]: 'Company',
  [PAGE_BARCODES_FIELD_PHONE]: 'Phone',
  [PAGE_BARCODES_FIELD_EMAIL]: 'Email',
  [PAGE_BARCODES_FIELD_ADDRESS]: 'Address',
  [PAGE_BARCODES_FIELD_WEB]: 'Web page',
  [PAGE_BARCODES_SHOW]: 'Show barcode {number} on the page',
  [PAGE_BARCODES_SAVE_CONTACT]: 'Save the contact in barcode {number}…',
  [TOAST_CONTACT_SAVED]: 'Contact saved',
  [TOAST_CONTACT_NOT_SAVED]: 'The contact could not be saved. The document may have changed since the barcodes were read, so read them again.',
  [TOAST_BARCODE_LINK_STALE]: 'The document changed since the barcodes were read. Read them again, then open the link.',
  [TOAST_BARCODE_LINK_NOT_OPENED]: 'The link could not be opened.',
  [TOAST_BARCODES_READING]: 'Reading barcodes',
  [PLACE_BARCODE_TITLE]: 'Add a barcode',
  [PLACE_BARCODE_TEXT]: 'Text or link',
  [PLACE_BARCODE_EMPTY]: 'Type the text or link the barcode should hold.',
  [PLACE_BARCODE_FORMAT]: 'Barcode type',
  [PLACE_BARCODE_QR]: 'QR Code',
  [PLACE_BARCODE_DATA_MATRIX]: 'Data Matrix',
  [PLACE_BARCODE_AZTEC]: 'Aztec',
  [PLACE_BARCODE_PDF417]: 'PDF417',
  [PLACE_BARCODE_CODE128]: 'Code 128',
  [PLACE_BARCODE_EAN13]: 'EAN-13 — up to 13 digits; a shorter number gets leading zeros',
  [PLACE_BARCODE_REFUSED]:
    'That barcode type cannot hold this text, so nothing was added. Change the text or choose another type.',
  [PLACE_BARCODE_APPLY]: 'Add to the page',
  [EXPORT_EXCEL_COMMAND_TITLE]: 'Export tables to Excel…',
  [EXPORT_EXCEL_TITLE]: 'Export tables to Excel',
  [EXPORT_EXCEL_LAYOUT]: 'Where the tables go',
  [EXPORT_EXCEL_PAGES_NOTE]: 'Tables are written from these pages only.',
  // THE FIRST QUESTION, shared in spirit with the Word export's (ADR-0202): what is in the document decides who reads it.
  [EXPORT_EXCEL_ENGINE]: 'What is in this document?',
  [EXPORT_EXCEL_ENGINE_AUTOMATIC]: 'Typed text (the PDF’s own words)',
  [EXPORT_EXCEL_ENGINE_BUILT_IN]: 'Printed scan, read on this computer',
  [EXPORT_EXCEL_ENGINE_AZURE]: 'Handwritten or scanned, read by Azure',
  [EXPORT_EXCEL_ENGINE_CLAUDE]: 'Handwritten or scanned, read by Claude',
  [EXPORT_EXCEL_BUILT_IN_NOTE]:
    'The pages are read on this computer first, then the tables are found in what was read. Nothing leaves your computer. The words are also kept, unseen, in this document, and Undo takes them out again.',
  // SAID BEFORE ANYTHING IS SENT (ADR-0086 Decision 4): what leaves this computer, and where to.
  // No cost is stated, which is the row's rule for every service string.
  [EXPORT_EXCEL_SENDS_AZURE]:
    '{every, select, yes {{count, plural, one {This document’s page} other {All # pages of this document}}} other {{count, plural, one {One page of this document} other {# pages of this document}}}} will be sent to Azure Document Intelligence to find its tables. Each copy is deleted from Azure after it is read.',
  [EXPORT_EXCEL_SENDS_CLAUDE]:
    '{every, select, yes {{count, plural, one {This document’s page} other {All # pages of this document}}} other {{count, plural, one {One page of this document} other {# pages of this document}}}} will be sent to Anthropic’s Claude to find its tables.',
  [EXCEL_SERVICE_REFUSED]: 'Page {page} could not be read, so nothing was written. {detail}',
  [SERVICE_DETAILS]: 'Details',
  [SERVICE_WHY_REJECTED]: 'The service could not use the picture of this page. Try again, or choose a different model in Settings.',
  [SERVICE_WHY_TOO_LARGE]: 'This page is too large for the service to read.',
  [SERVICE_WHY_DECLINED]: 'The service declined to read this page.',
  [SERVICE_WHY_TRUNCATED]: 'The service ran out of room before it finished this page.',
  [SERVICE_WHY_UNREADABLE]: 'The service answered in a way Monstera could not read.',
  [SERVICE_WHY_NO_KEY]: 'No key is stored for this service, so nothing was sent. Add one in Settings, under AI.',
  [SERVICE_WHY_KEY_REFUSED]: 'The service did not accept the key. Check it in Settings, under AI.',
  [SERVICE_WHY_UNREACHABLE]: 'Monstera could not reach the service. Check the connection and try again.',
  [SERVICE_WHY_TIMED_OUT]: 'The service took too long to answer. Try again in a moment.',
  [SERVICE_WHY_UNAVAILABLE]: 'The service is not taking requests right now. Try again in a moment.',
  [SERVICE_WHY_ADDRESS]: 'The service’s address is not one Monstera trusts, so nothing was sent. Check it in Settings, under AI.',
  [SERVICE_WHY_NOT_DELETED]: 'The service read this page, but it may still hold a copy of it, so its answer was not used.',
  [SERVICE_WHY_UNPLACEABLE]: 'The service read this page, but what it returned was not a table Monstera could place.',
  [SERVICE_REFUSED_TITLE]: 'The tables were not read',
  [EXPORT_EXCEL_SHEET_PER_PAGE]: 'A sheet for each page that has tables',
  [EXPORT_EXCEL_ONE_SHEET]: 'Every table on one sheet',
  [EXPORT_EXCEL_APPLY]: 'Choose where to save…',
  [EXPORT_EXCEL_PAGE]: 'Page {page} of {count}',
  [EXPORT_EXCEL_PREVIOUS_PAGE]: 'Previous page',
  [EXPORT_EXCEL_NEXT_PAGE]: 'Next page',
  [EXPORT_EXCEL_NO_TABLES_HERE]: 'No tables were found on this page.',
  [EXPORT_EXCEL_TABLE]: 'Table {table}',
  [EXPORT_EXCEL_CELL]: 'Table {table}, row {row}, column {column}',
  [EXPORT_EXCEL_CLIPPED]: 'This cell is too long to show whole, so it cannot be changed here.',
  [EXPORT_EXCEL_TRUNCATED]: 'This page has more cells than can be shown. The ones not shown are exported as found.',
  [EXPORT_PAGE_IMAGES_PAGES_NOTE]: 'Each page becomes one picture file.',
  [EXPORT_PAGE_IMAGES_FORMAT]: 'Format',
  [EXPORT_PAGE_IMAGES_FORMAT_NOTE]: 'PNG keeps every detail. JPEG and WebP make smaller files and lose a little.',
  [EXPORT_PAGE_IMAGES_PNG]: 'PNG',
  [EXPORT_PAGE_IMAGES_JPEG]: 'JPEG',
  [EXPORT_PAGE_IMAGES_WEBP]: 'WebP',
  [EXPORT_PAGE_IMAGES_DPI]: 'Resolution',
  [EXPORT_PAGE_IMAGES_DPI_NOTE]: 'Dots per inch: 150 for a screen, 300 for print.',
  [EXPORT_PAGE_IMAGES_QUALITY]: 'Quality',
  [EXPORT_PAGE_IMAGES_QUALITY_NOTE]: 'From 1 to 100. Higher keeps more detail and makes larger files.',
  // THE BOUNDS ARE IN THE MESSAGE, because a disabled button with no reason is a
  // control that looks broken.
  [EXPORT_PAGE_IMAGES_OUT_OF_BOUNDS]:
    'Resolution must be a whole number from {minDpi} to {maxDpi}, and quality from {minQuality} to {maxQuality}.',
  [EXPORT_PAGE_IMAGES_FILES]:
    'This document is not changed. One image for each page: {files, plural, one {# file} other {# files}} will be written.',
  // WHILE THE TYPED PAGES NAME NONE, there is no count to give, and the half of the line above that is still true keeps
  // the line from reading as a message that failed to arrive.
  [EXPORT_PAGE_IMAGES_UNCHANGED]: 'This document is not changed.',
  [EXPORT_TEXT_COMMAND_TITLE]: 'Export text…',
  [EXPORT_LAYOUT_TEXT_COMMAND_TITLE]: 'Export text with layout…',
  [INSERT_IMAGE_COMMAND_TITLE]: 'Insert images…',
  [INSERT_IMAGE_PROBLEM_TITLE]: 'That image could not be added',
  [INSERT_IMAGE_UNREADABLE]:
    'The file you chose is not a JPEG or PNG this app can read. Your document has not changed.',
  [INSERT_IMAGE_TOO_LARGE]:
    'That picture is {size}, and the most this app takes is {limit}. Your document has not changed. ' +
    'Save a smaller copy of the picture and choose that.',
  [INSERT_IMAGE_TOO_MANY_PIXELS]:
    'That picture has more than {megapixels} megapixels, which is the most this app will make a ' +
    'page from. Try a smaller copy of it. Your document has not changed.',
  [GROUP_CREATE]: 'Create',
  [NEW_FROM_MARKDOWN_COMMAND_TITLE]: 'New PDF from Markdown…',
  [APPEND_MARKDOWN_COMMAND_TITLE]: 'Insert from Markdown…',
  [NEW_FROM_CSV_COMMAND_TITLE]: 'New PDF table from CSV…',
  [NEW_FROM_IMAGES_COMMAND_TITLE]: 'New PDF from images…',
  [NEW_FROM_OFFICE_COMMAND_TITLE]: 'New PDF from Word, Excel or PowerPoint…',
  [OPEN_FROM_URL_COMMAND_TITLE]: 'Open from web address…',
  [NEW_FROM_CAMERA_COMMAND_TITLE]: 'New PDF from camera…',
  [CAMERA_CAPTURE_TITLE]: 'Take pictures',
  [CAMERA_CAPTURE_TAKE]: 'Take picture',
  [CAMERA_CAPTURE_DONE]: 'Make PDF',
  [CAMERA_CAPTURE_COUNT]: 'Pictures taken: {count}',
  [CAMERA_CAPTURE_PREVIEW]: 'What the camera sees',
  [CAMERA_CAPTURE_STARTING]: 'Starting the camera…',
  // THE REMEDY IS WINDOWS', not this app's: the camera is refused at the operating system
  // or by the person, and this app cannot grant itself one.
  [CAMERA_CAPTURE_DENIED]:
    'This app is not allowed to use the camera. Allow it in Windows camera privacy settings, then try again.',
  [CAMERA_CAPTURE_ABSENT]: 'No camera was found on this computer.',
  [CAMERA_CAPTURE_FAILED]: 'The camera could not be started. Another app may be using it.',
  // A WINDOWS N OR KN EDITION: the camera needs Media Foundation, which those editions add with the Media Feature Pack.
  [CAMERA_CAPTURE_NO_MEDIA_PACK]:
    'This edition of Windows needs the Media Feature Pack for the camera. Search Windows Settings for Optional features, add the Media Feature Pack, restart the computer, then try again.',
  [CAMERA_CAPTURE_FULL]: 'That is as many pictures as one PDF can take. Make the PDF, then start another.',
  [OPEN_FROM_URL_TITLE]: 'Open a PDF from a web address',
  [OPEN_FROM_URL_LABEL]: 'Address',
  [OPEN_FROM_URL_APPLY]: 'Open',
  [OPEN_FROM_URL_EMPTY]: 'Type the address of the PDF to open.',
  [OPEN_FROM_URL_TOO_LONG]: 'That address is too long.',
  // NAMES WHAT IS ACCEPTED, the link dialog's reason: the person is about to type again.
  [OPEN_FROM_URL_SCHEME]: 'Only secure addresses can be opened: start with https://.',
  [URL_OPEN_PROBLEM_TITLE]: 'The PDF could not be opened',
  [URL_OPEN_NOT_HTTPS]:
    'Only secure web addresses, starting with https://, can be opened — and that includes any address the website sends this app on to. Nothing was saved.',
  [URL_OPEN_CREDENTIALS]:
    'That address contains a user name or password, which this app will not send. Nothing was saved.',
  // THE REMEDY IS NOT "TRY AGAIN": the refusal is deliberate, and the sentence says what
  // the address points at so a person does not keep retrying a link someone sent them.
  [URL_OPEN_BLOCKED_ADDRESS]:
    'That address points inside your own computer or network, which this app will not open. Nothing was saved.',
  [URL_OPEN_UNRESOLVABLE]: 'That website could not be found. Check the address and try again.',
  [URL_OPEN_TOO_MANY_REDIRECTS]:
    'That address sent this app on to too many other addresses. Nothing was saved.',
  [URL_OPEN_HTTP_ERROR]: 'The website did not return a document at that address. Nothing was saved.',
  [URL_OPEN_UNREACHABLE]:
    'The website could not be reached, or stopped responding. Nothing was saved.',
  [URL_OPEN_TOO_LARGE]: 'That document is larger than this app can open. Nothing was saved.',
  [URL_OPEN_NOT_A_PDF]: 'That address did not return a PDF. Nothing was saved.',
  [URL_OPEN_CONTESTED]:
    'That file is open in this app, so nothing was written there. Close it, or choose another name.',
  [URL_OPEN_WRITE_FAILED]: 'The PDF could not be saved there. Nothing was opened.',
  [URL_OPEN_ABSENT]: 'The PDF was saved, but the file was gone before it could be opened.',
  [URL_OPEN_AT_CAPACITY]:
    'The PDF was saved, but there isn’t enough free disk space to open it. ' +
    'Free some space on this computer, then open the PDF from where you saved it.',
  // NOT "THAT MARKDOWN FILE": three imports open this dialog, and a title naming one
  // format told a person who picked a CSV or a folder of scans the wrong thing.
  [MARKDOWN_IMPORT_PROBLEM_TITLE]: 'The import did not finish',
  [MARKDOWN_IMPORT_UNREADABLE]: 'The file you chose could not be read. Nothing was imported.',
  [MARKDOWN_IMPORT_TOO_LARGE]:
    'That file is {size}, and the most this app imports in one go is {limit}. Nothing was imported. ' +
    'Split it into smaller files and import each one.',
  [MARKDOWN_IMPORT_NOT_UTF8]:
    'That file is not UTF-8 text, so it cannot be read as Markdown. Nothing was imported.',
  [MARKDOWN_IMPORT_NOTHING_TO_DRAW]: 'That file has no text to put on a page. Nothing was imported.',
  // THE REMEDY IS THE PERSON'S: close the document holding that file, or pick another
  // name. `saveCopy`'s contested sentence is the same situation.
  [MARKDOWN_IMPORT_CONTESTED]:
    'That file is open in this app, so nothing was written there. Close it, or choose another name.',
  [MARKDOWN_IMPORT_WRITE_FAILED]: 'The PDF could not be saved there. Nothing was imported.',
  [WORKBOOK_INCOMPLETE_TITLE]: 'Some rows are not in the PDF',
  [WORKBOOK_INCOMPLETE_SAID]:
    'The PDF is open, but these rows of the workbook are not in it. The converter could not convert them, even in smaller parts:',
  [WORKBOOK_INCOMPLETE_BLOCK]: 'Sheet “{sheet}”, rows {from, number} to {to, number}',
  [WORKBOOK_INCOMPLETE_MORE]: '{count, plural, one {And # more block of rows.} other {And # more blocks of rows.}}',
  [BOXED_CHARACTERS_TITLE]: 'Some characters are shown as boxes',
  [BOXED_CHARACTERS_SAID]:
    'The PDF is open. No font here can draw the characters below, so each one is shown as a box. The text is ' +
    'kept: copying it gives the characters as written.',
  [BOXED_CHARACTERS_AT]: '“{character}” ({code}), line {line, number}, column {column, number}',
  [BOXED_CHARACTERS_AT_LINE]: '“{character}” ({code}), in the block that starts on line {line, number}',
  [BOXED_CHARACTERS_MORE]: '{count, plural, one {And # more place.} other {And # more places.}}',
  [PAGES_LEFT_TITLE]: 'Some pages were left as they were',
  [PAGES_LEFT_SAID]:
    'Every other page was done. These pages show nothing, so nothing was added to them: {pages}.',
  [PAGES_LEFT_MORE]: '{count, plural, one {And # more page.} other {And # more pages.}}',
  [BOXED_CHARACTERS_SAID_EDIT]:
    'Your change is made. No font here can draw the characters below, so each one is shown as a box on the page. ' +
    'The text is kept: copying or searching it finds the characters as you typed them.',
  [BOXED_CHARACTERS_ON_PAGE]: '“{character}” ({code}), page {page, number}',
  [UNSEALED_COPIES_TITLE]: 'Some older copies could not be encrypted',
  [UNSEALED_COPIES_SAID]:
    'The password and permissions are set. These older copies could not be encrypted, perhaps because another ' +
    'program has one open, so they may still hold the document as it was. Close any program using them and protect ' +
    'the document again to finish.',
  [UNSEALED_UNDO_COPIES]:
    '{count, plural, one {# copy Monstera keeps for Undo} other {# copies Monstera keeps for Undo}}',
  [MARKDOWN_IMPORT_CONVERSION_FAILED]:
    'That file could not be turned into a PDF. It may be damaged, or not the kind of file its name says. ' +
    'Nothing was imported.',
  [MARKDOWN_IMPORT_MALFORMED_CSV]:
    'Line {line} is not valid CSV — a quote is out of place or never closed. Nothing was imported.',
  [MARKDOWN_IMPORT_MALFORMED_CSV_NO_LINE]:
    'The file is not valid CSV — a quote is out of place or never closed. Nothing was imported.',
  [MARKDOWN_IMPORT_ABSENT]:
    'The PDF was saved, but the file was gone before it could be opened.',
  [MARKDOWN_IMPORT_AT_CAPACITY]:
    'The PDF was saved, but there isn’t enough free disk space to open it. ' +
    'Free some space on this computer, then open the PDF from where you saved it.',
  [MARKDOWN_IMPORT_IMAGE_UNREADABLE]:
    '{file} could not be read as a JPEG or PNG picture. Nothing was imported.',
  [MARKDOWN_IMPORT_IMAGE_UNREADABLE_NO_FILE]:
    'One of the pictures could not be read as a JPEG or PNG. Nothing was imported.',
  // TWO BOUNDS, ONE SENTENCE: a PNG too large on its own and the one that takes the set
  // past its total have the same remedy — fewer or smaller pictures.
  [MARKDOWN_IMPORT_TOO_MANY_PIXELS]:
    '{file} is too large a picture, or takes the pictures past the most one import holds. ' +
    'Choose fewer or smaller pictures. Nothing was imported.',
  [MARKDOWN_IMPORT_TOO_MANY_PIXELS_NO_FILE]:
    'The pictures are larger than one import holds. Choose fewer or smaller pictures. ' +
    'Nothing was imported.',
  [MARKDOWN_IMPORT_TOO_MANY_IMAGES]:
    'You chose more than {limit} pictures, which is the most one import takes. Nothing was imported.',
  [MARKDOWN_IMPORT_IMAGES_TOO_LARGE]:
    'The pictures you chose come to {setMegabytes} MB together, and one import takes at most ' +
    '{limitMegabytes} MB. Nothing was imported. Split the pictures into at least {groups, plural, one {# group} other {# groups}} of up to ' +
    '{limitMegabytes} MB each, and make each group its own PDF.',
  [GENERATE_TOC_COMMAND_TITLE]: 'Table of contents',
  [GENERATE_TOC_TITLE]: 'Table of contents',
  [GENERATE_TOC_INTRO]:
    'These are the entries the contents page will list, taken from the document’s bookmarks. Change them as you like, then choose Insert. One Undo takes the page away.',
  [GENERATE_TOC_TOO_LONG]:
    'This document has {limit, plural, other {more than # bookmarks}}, or a bookmark longer than {characters, plural, other {# characters}}, which is more than can be edited here. Choose Insert to list its bookmarks as they are.',
  [GENERATE_TOC_PROBLEM_TITLE_LONG]: 'Entry {number}: shorten the title to {limit, plural, other {# characters}} or fewer.',
  [GENERATE_TOC_LIST]: 'Contents entries',
  [GENERATE_TOC_EMPTY]: 'This document has no bookmarks, so there are no entries yet. Add them below.',
  [GENERATE_TOC_TITLE_FIELD]: 'Title',
  [GENERATE_TOC_PAGE]: 'Page',
  [GENERATE_TOC_OUTDENT]: 'Move entry {number} out a level',
  [GENERATE_TOC_INDENT]: 'Move entry {number} in a level',
  [GENERATE_TOC_MOVE_UP]: 'Move entry {number} up',
  [GENERATE_TOC_MOVE_DOWN]: 'Move entry {number} down',
  [GENERATE_TOC_DELETE]: 'Delete entry {number}',
  [GENERATE_TOC_ADD]: 'Add entry',
  [GENERATE_TOC_ADD_TITLE]: 'Title of the new entry',
  [GENERATE_TOC_ADD_PAGE]: 'Page of the new entry',
  [GENERATE_TOC_APPLY]: 'Insert',
  [GENERATE_TOC_PROBLEM_TITLE_EMPTY]: 'Entry {number} has no title. Type one, or delete the entry.',
  [GENERATE_TOC_PROBLEM_PAGE]: 'Entry {number}: type a page from 1 to {last}, or leave the page empty.',
  [GENERATE_TOC_PROBLEM_NO_ROWS]: 'There are no entries. Add one, or choose Cancel.',
  [TOAST_TOC_STALE]: 'The document changed while the contents were open, so the page was not inserted. Choose Table of contents again.',
  [DOCUMENT_TOOLS_LABEL]: 'Float bar',
  [RIBBON_RAIL_LABEL]: 'Sections',
  // THE WORD THE RIBBON AND THE MENU ROW USE for what they fold, so the three folds read alike.
  [RAIL_MORE]: 'More',
  [RIBBON_TOOLS_LABEL]: 'Tools',
  // A WORD, not a bare ellipsis glyph: the button that holds the tools which did not fit is a named
  // control, and `⋯` alone would be an icon-only one needing a tooltip to say the same thing.
  [RIBBON_MORE]: 'More',
  // THE ROW'S OWN MORE, by its name for a screen reader: it begins with the word on its face (WCAG 2.5.3) and names
  // the groups it holds, which is what tells it from the last group's More beside it.
  [RIBBON_MORE_GROUPS]: 'More: {groups}',
  [SECTION_HOME]: 'Home',
  [SECTION_COMMENT]: 'Comment',
  [SECTION_EDIT]: 'Edit',
  [SECTION_ORGANIZE]: 'Organize',
  [SECTION_FORMS]: 'Forms',
  [SECTION_REVIEW]: 'Review',
  [SECTION_PROTECT]: 'Protect',
  [SECTION_TOOLS]: 'Tools',
  [MENU_BAR_LABEL]: 'Menu bar',
  [PAGE_LIST_LABEL]: 'Document pages',
  [MENU_FILE]: 'File',
  [MENU_VIEW]: 'View',
  [MENU_WINDOW]: 'Window',
  [MENU_HELP]: 'Help',
  [MENU_GROUP_LAYOUT]: 'Layout',
  [MENU_GROUP_THEME]: 'Theme',
  [MENU_GROUP_ZOOM]: 'Zoom',
  [MENU_GROUP_SHOW]: 'Show',
  [MENU_GROUP_PANELS]: 'Panels',
  [MENU_RECENT]: 'Recent',
  [MENU_RECENT_EMPTY]: 'No recent files',
  // THE RIBBON'S WORD for what it folds, so one row of chrome and the next say the same thing.
  [MENU_MORE]: 'More',
  // THE OWNER'S WORDS for the item (N3), the same as the start screen's own button over the cards.
  [CLEAR_RECENT_TITLE]: 'Clear recent files',
  [EDIT_CUT_TITLE]: 'Cut',
  [EDIT_COPY_TITLE]: 'Copy',
  [EDIT_PASTE_TITLE]: 'Paste',
  [EDIT_SELECT_ALL_TITLE]: 'Select all',
  [SELECT_ALL_MARKS_TITLE]: 'Select every comment on this page',
  [START_SCREEN_TITLE]: 'Start screen',
  [EXIT_TITLE]: 'Exit',
  [THEME_SYSTEM_COMMAND_TITLE]: 'Match the system theme',
  [THEME_LIGHT_COMMAND_TITLE]: 'Light theme',
  [THEME_DARK_COMMAND_TITLE]: 'Dark theme',
  [ACTUAL_SIZE_TITLE]: 'Actual size',
  [SHOW_PAGES_TITLE]: 'Pages panel',
  [SHOW_BOOKMARKS_TITLE]: 'Bookmarks panel',
  [SHOW_LAYERS_TITLE]: 'Layers panel',
  [SHOW_SEARCH_TITLE]: 'Search panel',
  [SHOW_ACCESSIBILITY_TITLE]: 'Accessibility panel',
  [SHOW_PROPERTIES_TITLE]: 'Properties panel',
  [CHECK_FOR_UPDATES_TITLE]: 'Check for updates',
  // THE STORE INSTALLS IT, so no word here says Monstera will (ADR-0018). The indicator names what exists.
  [UPDATE_AVAILABLE_TITLE]: 'Update available',
  [SECURITY_UPDATE_TITLE]: 'Important security update',
  [SECURITY_UPDATE_TEXT]:
    'Monstera {version} fixes a security problem. Please update from the Microsoft Store as soon as you can.',
  [SECURITY_UPDATE_OPEN_STORE]: 'Open Microsoft Store',
  [SECURITY_UPDATE_UNDERSTOOD]: 'I understand',
  // WHAT IS FETCHED AND WHAT IS SENT, as ADR-0018 requires the setting to say.
  [UPDATES_CHECK_TITLE]: 'Check for new versions',
  [UPDATES_CHECK_DESCRIPTION]:
    'Each time Monstera starts, it downloads a small file from monsterapdf.com that says which version is newest. Nothing about you or your documents is sent; like any website, it can see your internet address. The Microsoft Store installs updates, never Monstera itself.',
  [GROUP_FILE]: 'File',
  [GROUP_FIND]: 'Find',
  [GROUP_PAGES]: 'Pages',
  [GROUP_ENCRYPTION]: 'Encryption',
  [GROUP_REDACT]: 'Redact',
  [PROTECT_DOCUMENT_COMMAND_TITLE]: 'Password and permissions',
  [PROTECT_DOCUMENT_TITLE]: 'Password and permissions',
  [PROTECT_DOCUMENT_SCHEME]: 'Encryption',
  [PROTECT_DOCUMENT_SCHEME_NONE]: 'None — remove the password',
  [PROTECT_DOCUMENT_SCHEME_AES256]: 'AES-256 (recommended)',
  [PROTECT_DOCUMENT_SCHEME_AES128]: 'AES-128',
  [PROTECT_DOCUMENT_SCHEME_RC4128]: 'RC4 128-bit (old readers)',
  [PROTECT_DOCUMENT_SCHEME_RC440]: 'RC4 40-bit (very old readers)',
  [PROTECT_DOCUMENT_USER]: 'Password to open (optional)',
  [PROTECT_DOCUMENT_OWNER]: 'Password to change permissions (optional)',
  [PROTECT_DOCUMENT_PERMISSIONS]: 'Allow without the permissions password',
  [PROTECT_DOCUMENT_APPLY]: 'Protect document',
  [PROTECT_DOCUMENT_REMOVE]: 'Remove protection',
  [PROTECT_DOCUMENT_NEEDS_A_PASSWORD]: 'Set at least one password, or choose None.',
  [PROTECT_DOCUMENT_EXPLAINS]:
    'Protection is applied when the document is saved. Permissions are honoured by readers that choose to; they are not enforced by the file.',
  [PROTECT_DOCUMENT_REMOVES]:
    'Saving will write this document with no password and no permission limits.',
  [PERMISSION_PRINT]: 'Print',
  [PERMISSION_MODIFY]: 'Change the document',
  [PERMISSION_COPY]: 'Copy text and images',
  [PERMISSION_ANNOTATE]: 'Add comments and markup',
  [PERMISSION_FILL_FORMS]: 'Fill in form fields',
  [PERMISSION_ASSEMBLE]: 'Insert, delete and rotate pages',
  [PERMISSION_PRINT_HIGH_QUALITY]: 'Print at full resolution',

  [APPLY_REDACTIONS_COMMAND_TITLE]: 'Apply redactions',
  [APPLY_REDACTIONS_TITLE]: 'Apply redactions',
  // THE TITLE CAME OUT OF THIS SENTENCE when the checkbox below it arrived
  // (2026-09-21). It read "title, author and other properties are removed too",
  // which is a compound claim whose first clause the new control can falsify —
  // the half-true sentence nobody flags, in the one dialog where being wrong
  // about what is removed is the whole risk. The title is the checkbox's to
  // describe, and it does.
  // THE BOOKMARKS ARE NAMED because a person sees them go: a title of one can spell what a mark removes. Removing them
  // all is the default, and since the owner's correction of 2026-11-06 (ADR-0163) the box below keeps those on pages
  // nothing is redacted on, so the sentence says *unless you tick the box*. THE OWNER'S WORDS, 2026-11-06, with what
  // can stay in the file under a mark said plainly (ADR-0286 Decision 7, read in the saved file). A LETTER CROSSING A
  // MARK'S EDGE GOES WHOLE, the owner's sentence of 2026-11-06: text is removed by the glyph, never cut. The whole
  // picture that *Remove the whole image* takes is left out on purpose, since the person chooses it in this dialog.
  [APPLY_REDACTIONS_WARNS]:
    'The marked text, pictures and drawings are removed from the document, not just covered, along with comments and form fields under the marks. Everything else on the page stays, except that a letter crossing a mark’s edge goes whole. Gradients, patterns and transparency effects that reach under a mark can stay in the file, but nothing of them shows there. The author and other properties are removed too, and so are bookmarks unless you tick the box to keep some. Only Undo can bring this back, in this session.',
  // THE OWNER'S EXAMPLE, 2026-11-10: "5 marks on 3 pages will be removed".
  [APPLY_REDACTIONS_COUNT]:
    '{marks, plural, one {# mark} other {# marks}} on {pages, plural, one {# page} other {# pages}} will be removed.',
  // ONE MARK (the owner's request of 2026-12-19): the window says which one, and that the others are not touched.
  [APPLY_REDACTIONS_ONE]:
    'Only the one mark you chose, on page {page}, will be removed. {others, plural, =0 {There is no other mark in this document.} one {The other mark stays a mark, and nothing under it is removed.} other {The other # marks stay marks, and nothing under them is removed.}}',
  [APPLY_REDACTIONS_ONE_UNCOUNTED]: 'Only the one mark you chose, on page {page}, will be removed. Any other mark stays a mark.',
  [APPLY_REDACTION_MARK_COMMAND_TITLE]: 'Apply this mark',
  [APPLY_REDACTIONS_COVER]: 'Leave behind',
  [APPLY_REDACTIONS_COVER_SOLID]: 'A filled box',
  [APPLY_REDACTIONS_COVER_NONE]: 'Nothing',
  [APPLY_REDACTIONS_IMAGES]: 'Images under a mark',
  [APPLY_REDACTIONS_IMAGES_PIXELS]: 'Blank only the covered part',
  [APPLY_REDACTIONS_IMAGES_REMOVE]: 'Remove the whole image',
  // THE LABEL NAMES THE RISK, not the field. *Keep the title* describes a
  // setting; this describes a decision, which is what an off-by-default box
  // beside an irreversible act has to do.
  [APPLY_REDACTIONS_KEEP_TITLE]: 'Keep the document’s title',
  [APPLY_REDACTIONS_KEEP_TITLE_WARNS]:
    'A title can itself contain what you are redacting — or say it in other words. The author, subject and other properties are removed either way.',
  // BESIDE THE TITLE'S, and off (ADR-0163's correction of 2026-11-06). The owner's words.
  [APPLY_REDACTIONS_KEEP_BOOKMARKS]: 'Keep bookmarks on pages that aren’t redacted',
  [APPLY_REDACTIONS_KEEP_BOOKMARKS_WARNS]:
    'A bookmark’s name can still show what you are removing, even on another page. Bookmarks on redacted pages are always removed.',
  [APPLY_REDACTIONS_APPLY]: 'Apply redactions',
  // THE OWNER'S SENTENCE (2 October, item N1), with the count.
  [PENDING_REDACTIONS_TITLE]: 'Redactions not applied',
  // PLAIN WORDS (the owner's review, item 1c): what is still there, who can read it, what Apply does and how long it can
  // be undone, with no "applied" for a person to decode.
  [PENDING_REDACTIONS_QUESTION]:
    '{count, plural, one {One part of this document is marked for redaction, but it has not been removed yet.} other {# parts of this document are marked for redaction, but they have not been removed yet.}}',
  // WHY IT MATTERS, in the reader's terms: a mark is not yet a redaction. The second sentence is what Apply does — the
  // whole document, a solid cover, the properties removed — because Apply here asks nothing more.
  [PENDING_REDACTIONS_EXPLAINS]:
    'Anyone who opens the saved file can still read or copy what is under a mark. Apply removes it for good from every page, together with the document’s author, subject and other details. You can undo it until you close the document.',
  [PENDING_REDACTIONS_APPLY]: 'Apply',
  // THE MIDDLE ANSWER NAMES THE ACTION IT LETS GO AHEAD, so no answer depends on reading the question.
  [PENDING_REDACTIONS_WITHOUT_SAVE]: 'Save without applying',
  [PENDING_REDACTIONS_WITHOUT_CLOSE]: 'Close without applying',
  [PENDING_REDACTIONS_WITHOUT_EXPORT]: 'Export without applying',
  [PENDING_REDACTIONS_WITHOUT_PRINT]: 'Print without applying',
  [PENDING_REDACTIONS_WITHOUT_SEND]: 'Send without applying',
  [REDACT_MARK_LABEL]: 'Marked for redaction',

  [REDACT_MATCHES_COMMAND_TITLE]: 'Mark matches for redaction',
  [REDACT_MATCHES_TITLE]: 'Mark matches for redaction',
  [REDACT_MATCHES_LABEL]: 'Find',
  [REDACT_MATCHES_SCOPE]: 'Search',
  [REDACT_MATCHES_SCOPE_ALL]: 'Every page',
  [REDACT_MATCHES_SCOPE_PAGE]: 'Page {page}',
  [REDACT_MATCHES_EXPLAINS]:
    'Every match is marked. Nothing is removed until you choose Apply redactions, so you can check the marks and delete any you did not mean. The search ignores capitalisation.',
  [REDACT_MATCHES_EMPTY]: 'Type the text to mark.',
  [REDACT_MATCHES_TOO_LONG]: 'That is longer than this search will carry.',
  [REDACT_MATCHES_APPLY]: 'Mark matches',

  [SANITIZE_DOCUMENT_COMMAND_TITLE]: 'Sanitize document',
  [SANITIZE_DOCUMENT_TITLE]: 'Sanitize document',
  [SANITIZE_DOCUMENT_EXPLAINS]: 'Remove from this document:',
  [SANITIZE_DOCUMENT_EMPTY]: 'Choose at least one thing to remove.',
  [SANITIZE_DOCUMENT_APPLY]: 'Sanitize',
  [SANITIZE_PART_JAVASCRIPT]: 'Embedded JavaScript and automatic actions',
  [SANITIZE_PART_EMBEDDED_FILES]: 'Attached files',
  [SANITIZE_PART_EXTERNAL_ACTIONS]: 'Actions that submit or fetch data',
  [SANITIZE_PART_FLATTEN]: 'Form fields and comments, flattened into the page',
  [SANITIZE_PART_DOCUMENT_INFORMATION]: 'Document information: title, author, subject, keywords, dates and the programs that made it',
  // ADR-0283: the window's words. The dates are the PDF's own and it says so; Windows' file dates are never touched.
  [DOCUMENT_PROPERTIES_COMMAND_TITLE]: 'Document properties…',
  [DOCUMENT_PROPERTIES_TITLE]: 'Document properties',
  [DOCUMENT_PROPERTIES_TITLE_FIELD]: 'Title',
  [DOCUMENT_PROPERTIES_AUTHOR]: 'Author',
  [DOCUMENT_PROPERTIES_SUBJECT]: 'Subject',
  [DOCUMENT_PROPERTIES_KEYWORDS]: 'Keywords',
  [DOCUMENT_PROPERTIES_CREATED]: 'Created',
  [DOCUMENT_PROPERTIES_MODIFIED]: 'Modified',
  [DOCUMENT_PROPERTIES_DATE_HINT]: 'YYYY-MM-DD HH:MM',
  [DOCUMENT_PROPERTIES_BAD_DATE]: 'Write the date as year-month-day and the time, for example 2026-11-01 09:30.',
  [DOCUMENT_PROPERTIES_DATES_NOTE]: 'These are the dates written inside the PDF. The file’s dates in Windows are not changed.',
  [DOCUMENT_PROPERTIES_CREATOR]: 'Made with',
  [DOCUMENT_PROPERTIES_PRODUCER]: 'Saved as PDF by',
  [DOCUMENT_PROPERTIES_NOT_STATED]: 'Not stated',
  [DOCUMENT_PROPERTIES_VERSION]: 'PDF version',
  [DOCUMENT_PROPERTIES_PAGES_LABEL]: 'Pages',
  [DOCUMENT_PROPERTIES_PAGES]: '{count, plural, one {One page} other {# pages}}, the first {width} × {height} mm',
  [DOCUMENT_PROPERTIES_PAGES_NONE]: 'No pages',
  [DOCUMENT_PROPERTIES_SIZE]: 'Size now',
  [DOCUMENT_PROPERTIES_SIZE_NOTE]: 'Includes changes that are not saved yet, so it can differ from the size File Explorer shows.',
  [DOCUMENT_PROPERTIES_SECURITY]: 'Security',
  [DOCUMENT_PROPERTIES_OPEN]: 'Not encrypted.',
  [DOCUMENT_PROPERTIES_ENCRYPTED]: 'Encrypted ({method}).',
  [DOCUMENT_PROPERTIES_RESTRICTED]: 'Not allowed: {actions}.',
  [DOCUMENT_PROPERTIES_PERMISSION_PRINT]: 'printing',
  [DOCUMENT_PROPERTIES_PERMISSION_COPY]: 'copying',
  [DOCUMENT_PROPERTIES_PERMISSION_EDIT]: 'editing',
  [DOCUMENT_PROPERTIES_PERMISSION_ANNOTATE]: 'comments',
  [DOCUMENT_PROPERTIES_FONTS]: 'Fonts',
  [DOCUMENT_PROPERTIES_NO_FONTS]: 'None',
  [DOCUMENT_PROPERTIES_FONTS_MORE]: 'and more',
  [DOCUMENT_PROPERTIES_APPLY]: 'Apply',

  [GROUP_SIGNATURES]: 'Signatures',
  [SIGN_DOCUMENT_COMMAND_TITLE]: 'Sign with Certificate',
  [SIGN_DOCUMENT_TIP]:
    'A digital signature from your certificate, with no mark on the page. For a signature people can see, use Signature & Certificate.',
  [PLACE_SIGNATURE_TIP]:
    'Draw a box, then add your signature as a picture and sign with your certificate. For a certificate signature with no mark, use Sign with Certificate. A plain picture of a signature is Signature, under Comment.',
  [SIGNATURE_TIP]:
    'Places a picture of your signature on the page. It is not a digital signature: no certificate is used and nothing proves who signed.',
  [SIGN_DOCUMENT_TITLE]: 'Sign document',
  [SIGN_DOCUMENT_EXPLAINS]:
    'You will be asked for your certificate file (.p12 or .pfx) after this. The certificate never leaves this computer.',
  [SIGN_DOCUMENT_PASSPHRASE]: 'Certificate password (leave empty if it has none)',
  [SIGN_DOCUMENT_NAME]: 'Signed by (optional)',
  [SIGN_DOCUMENT_REASON]: 'Reason (optional)',
  [SIGN_DOCUMENT_LOCATION]: 'Location (optional)',
  [SIGN_DOCUMENT_CONTACT]: 'Contact (optional)',
  // NAMES THE FIELD (WCAG 3.3.1): "one of these" left a person to find it among six.
  [SIGN_DOCUMENT_TOO_LONG]: '“{field}” is longer than the document can carry. Shorten it to sign.',
  [SIGN_DOCUMENT_APPLY]: 'Choose certificate and sign',
  [SIGN_DOCUMENT_CERTIFY]: 'This signature says',
  [SIGN_DOCUMENT_CERTIFY_SIGNED]: 'I signed this. The document is already signed, and only its first signature can certify it.',
  [SIGN_DOCUMENT_CERTIFY_NONE]: 'I approve this document',
  [SIGN_DOCUMENT_CERTIFY_LOCKED]: 'I am the author — nothing may be changed',
  [SIGN_DOCUMENT_CERTIFY_FORMS]: 'I am the author — forms may be filled in',
  [SIGN_DOCUMENT_CERTIFY_COMMENTS]:
    'I am the author — forms may be filled in and comments added',
  [SIGN_DOCUMENT_TIMESTAMP]: 'Timestamp',
  [SIGN_DOCUMENT_TIMESTAMP_NONE]: 'No timestamp',
  [SIGN_DOCUMENT_TIMESTAMP_DIGICERT]: 'DigiCert',
  [SIGN_DOCUMENT_TIMESTAMP_GLOBALSIGN]: 'GlobalSign',
  [SIGN_DOCUMENT_TIMESTAMP_SECTIGO]: 'Sectigo',
  [SIGN_DOCUMENT_TIMESTAMP_NOTE]:
    'A timestamp proves when the document was signed. Only a fingerprint of the signature is sent to the service, never the document. These services are reached without encryption, so someone watching the network could see that a timestamp was requested.',
  [SIGN_PROBLEM_TITLE]: 'The document was not signed',
  [SIGN_PROBLEM_WRONG_PASSPHRASE]:
    'That password did not open the certificate. Nothing has been changed.',
  [SIGN_PROBLEM_UNREADABLE]:
    'That file is not a certificate this application can read. Nothing has been changed.',
  [SIGN_PROBLEM_IMAGE_UNREADABLE]:
    'That file could not be read. Choose a PNG or JPEG picture, or a scanned PDF of your signature. Nothing has been changed.',
  [SIGN_PROBLEM_SCAN_BLANK]:
    'No signature was found on the first page of that PDF. Nothing has been changed.',
  [SIGN_PROBLEM_SCAN_LOCKED]:
    'That PDF needs a password to be read. Choose a copy saved without one, or a picture of your signature. Nothing has been changed.',
  [SIGN_PROBLEM_IMAGE_TOO_LARGE]: 'That picture is too large to place. Nothing has been changed.',
  [SIGN_PROBLEM_SAVED_MISSING]:
    'That kept signature is no longer in your library. Choose another look and sign again. Nothing has been changed.',
  [SIGN_PROBLEM_ALREADY_SIGNED]:
    'This document is already signed, so it cannot be certified. Only the first signature can certify a document. Nothing has been changed.',
  [INSERT_IMAGE_ABSENT]: 'That stamp is no longer in your library, so nothing was added.',
  [SIGN_PROBLEM_SIGNATURE_TOO_LARGE]:
    'The signature is too large to fit in the document. A certificate with a long chain can cause this. Nothing has been changed.',
  [SIGN_PROBLEM_TIMESTAMP_UNREACHABLE]:
    'The timestamp service could not be reached, so the document was not signed. Try again, choose another service, or sign without a timestamp. Nothing has been changed.',
  [SIGN_PROBLEM_TIMESTAMP_REFUSED]:
    'The timestamp service refused the request, so the document was not signed. Choose another service or sign without a timestamp. Nothing has been changed.',
  [SIGN_PROBLEM_TIMESTAMP_UNVERIFIABLE]:
    'The timestamp service answered with a timestamp this application could not verify, so it was not used and the document was not signed. Nothing has been changed.',
  [SIGN_DOCUMENT_LOOK]: 'How the signature looks',
  [SIGN_DOCUMENT_LOOK_TYPED]: 'Type it',
  [SIGN_DOCUMENT_LOOK_DRAWN]: 'Draw it',
  [SIGN_DOCUMENT_LOOK_IMAGE]: 'Use a picture of it',
  [SIGN_DOCUMENT_LOOK_KEPT]: 'Use one of my signatures',
  [SIGN_DOCUMENT_KEEP]: 'Keep this signature for next time',
  [SIGN_DOCUMENT_KEPT_EMPTY]: 'Signatures you keep appear here. Tick “Keep this signature” when you type or draw one, or add a picture.',
  [SIGN_DOCUMENT_KEPT_ADD]: 'Add a picture…',
  [SIGN_DOCUMENT_KEPT_REMOVE]: 'Remove',
  [SIGN_DOCUMENT_KEPT_DRAWN]: 'Drawn signature {number}',
  [SIGN_DOCUMENT_TEXT]: 'Signature',
  [SIGN_DOCUMENT_PAD]: 'Draw your signature here',
  [SIGN_DOCUMENT_CLEAR]: 'Clear',
  [SIGN_DOCUMENT_IMAGE_NOTE]:
    'You will be asked for a picture or a scanned PDF of your signature first, then for your certificate.',
  [SIGN_DOCUMENT_MARK_MISSING]: 'Type or draw the signature first.',
  [SIGNATURE_TITLE]: 'Signature',
  [SIGNATURE_KEPT]: 'Your signatures',
  [SIGNATURE_KEPT_NOTE]: 'Choose one, then click where it goes.',
  [SIGNATURE_KEPT_USE]: 'Use your signature {number}',
  [SIGNATURE_MAKE]: 'New signature',
  [SIGNATURE_DRAW]: 'Draw',
  [SIGNATURE_TYPE]: 'Type',
  [SIGNATURE_UPLOAD]: 'Upload',
  [SIGNATURE_PAD_HINT]: 'Draw your signature above',
  [SIGNATURE_NAME]: 'Your name',
  [SIGNATURE_STYLE]: 'Style',
  [SIGNATURE_STYLE_CHOSEN]: 'Style: {face}',
  [SIGNATURE_PREVIEW]: 'Your signature, as it will be placed',
  [SIGNATURE_FACE_CANNOT_WRITE]: 'Cannot write {characters}',
  [SIGNATURE_CANNOT_WRITE]: 'This style cannot write {characters}. Choose another style, or draw or upload your signature.',
  [SIGNATURE_OUTLINE_TOO_LONG]: 'This name is too long to write in this style. Shorten it, or choose a plainer style.',
  [SIGNATURE_BLANK]: 'This name has nothing to draw. Type your name in letters.',
  [SIGNATURE_FACES_LOADING]: 'Preparing the styles…',
  [SIGNATURE_FACE_DANCING_SCRIPT]: 'Dancing Script',
  [SIGNATURE_FACE_GREAT_VIBES]: 'Great Vibes',
  [SIGNATURE_FACE_ALLURA]: 'Allura',
  [SIGNATURE_FACE_ALEX_BRUSH]: 'Alex Brush',
  [SIGNATURE_FACE_SACRAMENTO]: 'Sacramento',
  [SIGNATURE_FACE_PARISIENNE]: 'Parisienne',
  [SIGNATURE_FACE_PINYON_SCRIPT]: 'Pinyon Script',
  [SIGNATURE_FACE_MR_DAFOE]: 'Mr Dafoe',
  [SIGNATURE_FACE_HERR_VON_MUELLERHOFF]: 'Herr Von Muellerhoff',
  [SIGNATURE_FACE_LA_BELLE_AURORE]: 'La Belle Aurore',
  [SIGNATURE_FACE_CAVEAT]: 'Caveat',
  [SIGNATURE_FACE_GARAMOND_ITALIC]: 'EB Garamond Italic',
  [SIGNATURE_FACE_GARAMOND]: 'EB Garamond',
  [SIGNATURE_FACE_SOURCE_SANS]: 'Source Sans 3',
  [SIGNATURE_FACE_COURIER_PRIME]: 'Courier Prime',
  [SIGNATURE_TOO_LONG]: 'A name can be at most {limit} characters.',
  [SIGNATURE_UPLOAD_NOTE]: 'A PNG or JPEG picture of your signature, or a scanned PDF, shown here before you place it.',
  [SIGNATURE_PICTURE]: 'Picture',
  [SIGNATURE_UPLOAD_CHOOSE]: 'Choose picture…',
  [SIGNATURE_UPLOAD_CHOOSE_ANOTHER]: 'Choose another…',
  [SIGNATURE_PICTURE_SHOWN]: 'Your signature picture, {name}',
  [SIGNATURE_PICTURE_MISSING]: 'Choose a picture first.',
  [SIGNATURE_SAVE]: 'Save for reuse',
  [SIGNATURE_SAVE_NOTE]: 'Kept on this computer, ready to place again here or with Signature & Certificate.',
  [SIGNATURE_USE]: 'Use Signature',
  [SIGNATURE_PROBLEM_TITLE]: 'The signature was not placed',
  [SIGNATURE_PROBLEM_UNREADABLE]:
    'That file is not a PNG or JPEG picture, or a PDF, this app can read. Nothing was placed.',
  [SIGNATURE_PROBLEM_TOO_LARGE]:
    'That file is {size}, and the most this app takes is {limit}. Nothing was placed. Choose a smaller picture of the signature.',
  [SIGNATURE_PROBLEM_TOO_MANY_PIXELS]:
    'That picture has more pixels than this app can place. Nothing was placed. Save a smaller copy of it and choose that.',
  [SIGNATURE_PROBLEM_SCAN_BLANK]:
    'No signature was found on the first page of that PDF. Nothing was placed. Scan it on plain paper, or choose a picture of it.',
  [SIGNATURE_PROBLEM_SCAN_LOCKED]:
    'That PDF needs a password to be read. Nothing was placed. Choose a copy saved without one, or a picture of your signature.',
  [SIGNATURE_PROBLEM_ABSENT]: 'That saved signature has been removed. Nothing was placed.',
  [SIGNATURE_PROBLEM_CANNOT_WRITE]:
    'This signature style cannot write {characters}. Nothing was placed. Choose another style, or draw or upload your signature.',
  [SIGNATURE_PROBLEM_TOO_LONG]:
    'This name is too long to write in its style. Nothing was placed. Shorten it, or choose a plainer style.',
  [SIGNATURE_PROBLEM_BLANK]: 'This name has nothing to draw. Nothing was placed.',
  [TOAST_SIGNATURE_LIBRARY_FULL]: 'Signature placed. Your saved signatures are full, so this one was not kept.',
  [TOAST_SIGNATURE_NOT_KEEPABLE]: 'Signature placed. This picture could not be kept for reuse.',
  [PLACE_SIGNATURE_TOOL_TITLE]: 'Signature & Certificate',

  [SIGNATURES_COMMAND_TITLE]: 'Check signatures',
  [SIGNATURES_TITLE]: 'Signatures',
  [SIGNATURES_NONE]: 'This document is not signed.',
  [SIGNATURES_UNREADABLE]:
    'This document carries a signature this application could not read. That is not the same as an invalid one — nothing here can say whether it is good.',
  [SIGNATURES_INTACT]: 'Unchanged since it was signed',
  [SIGNATURES_CHANGED]: 'The document has changed since this signature was made',
  [SIGNATURES_CHECKING]: 'Checking whether the file still holds the version that was signed…',
  [SIGNATURES_KEPT_IN_FILE]:
    'Something was added or changed after this signature was made. The version that was signed is still in the file, unchanged',
  [SIGNATURES_FILE_CHANGED]:
    'Another program has changed this file since you opened it, so what is below describes the document as it was then. To check the file as it is now, close this document and open it again.',
  [SIGNATURES_APPENDED]:
    'Intact, but something was added to the document afterwards that this signature does not cover',
  [SIGNATURES_VALID_BETWEEN]: 'Valid from {from} to {to}',
  [SIGNATURES_SIGNER]: '{signer}',
  [SIGNATURES_SIGNER_OF]: '{signer} — {organisation}',
  [SIGNATURES_STATUS]: 'Status',
  [SIGNATURES_REASON]: 'Reason',
  [SIGNATURES_LOCATION]: 'Location',
  [SIGNATURES_CERTIFICATE]: 'Certificate',
  [SIGNATURES_NOT_TRUSTED]:
    'These checks compare the signature against the bytes it covers. They do not say whether the certificate itself is one you should trust.',
  [SIGNATURES_SAVE_SIGNED_VERSION]: 'Save this signed version…',
  [TOAST_SIGNED_VERSION_SAVED]: 'Signed version saved. It is the document exactly as this signature signed it.',
  [TOAST_SIGNED_VERSION_NOT_FOUND]:
    'This signature’s signed version could not be found in the file as it is saved, so nothing was written.',

  [GROUP_MARKS]: 'Marks',
  [GROUP_TEXT]: 'Text',
  [GROUP_PROOFING]: 'Proofing',
  [GROUP_MARKUP]: 'Markup',
  [GROUP_SHAPES]: 'Shapes',
  [GROUP_STAMPS]: 'Stamps',
  [GROUP_MEASURE]: 'Measure',
  [GROUP_LINKS]: 'Links',
  [GROUP_LANGUAGE]: 'Language',
  [SHOW_COMMENTS_TITLE]: 'Comments list',
  [SHOW_FIELDS_TITLE]: 'Fields list',
  [MOVE_PAGE_EARLIER_TITLE]: 'Move page up',
  [MOVE_PAGE_LATER_TITLE]: 'Move page down',
  [GROUP_FIELDS]: 'Fields',
  [GROUP_QUICK_TOOLS]: 'Quick tools',
  [RIBBON_SHARE]: 'Share',
  [RIBBON_OPEN]: 'Open',
  [RIBBON_SELECT]: 'Select',
  [RIBBON_HIGHLIGHT]: 'Highlight',
  [RIBBON_COMMENT]: 'Comment',
  [HAND_TOOL_TITLE]: 'Hand — drag to move the pages',
  [RIBBON_HAND]: 'Hand',
  [SELECT_TEXT_TITLE]: 'Select text',
  [RIBBON_TEXT]: 'Text',
  [RIBBON_COMPARE]: 'Compare',
  [RIBBON_FORM_DATA_EXPORT]: 'Export',
  [RIBBON_EXPORT_OFFICE]: 'Export',
  [RIBBON_FORM_DATA_IMPORT]: 'Import',
  [RIBBON_DETECT_FIELDS]: 'Detect',
  [RIBBON_FLATTEN_FORM]: 'Flatten',
  [GROUP_EXPORT]: 'Export',
  [GROUP_COMBINE]: 'Combine',
  [GROUP_ROTATE]: 'Rotate',
  [GROUP_ADJUST]: 'Adjust',
  [GROUP_MANAGE]: 'Manage',
  [GROUP_DATA]: 'Data',
  [GROUP_DISPLAY]: 'Display',
  [GROUP_APPLICATION]: 'Application',
  [GROUP_OCR]: 'OCR',
  [GROUP_CONVERT]: 'Convert',
  [GROUP_ACCESSIBILITY]: 'Accessibility',
  [WORD_COUNT_PROGRESS]: 'Counting words',
  [OCR_PROGRESS]: 'Recognising text',
  [EXPORT_EXCEL_READING]: 'Reading pages for Excel',
  // NAMES THE READ, which is what the bar actually counts: *looking for scans*.
  [ENHANCE_PROGRESS]: 'Looking for scanned pages',
  [STRAIGHTEN_PROGRESS]: 'Measuring each page’s tilt',
  [CROP_TO_PAPER_PROGRESS]: 'Looking for the paper on each page',
  // THE LABEL FIRST, so a screen reader announces what is running before the
  // numbers. "12 of 400" alone is the shape a progress region most often has
  // and the one that says least.
  [TASK_PROGRESS]: '{label} — {done} of {total}',
  [TASK_CANCEL]: 'Cancel',
  // WORK BEGUN whose size is not known yet: the label alone, never "0 of 0".
  [TASK_STARTED]: '{label}…',
  [CSV_CONVERTING]: 'Converting CSV to PDF',
  // ONE LINE PER CONVERSION, shown from the chosen input until the result (ADR-0234). Each names what is made from what.
  [MARKDOWN_CONVERTING]: 'Converting Markdown to PDF',
  [OFFICE_CONVERTING]: 'Converting the Office file to PDF',
  [IMAGES_CONVERTING]: 'Making a PDF from the pictures',
  [CAMERA_CONVERTING]: 'Making a PDF from the camera pictures',
  [URL_FETCHING]: 'Getting the PDF from the web address',
  [MARKDOWN_INSERTING]: 'Converting Markdown and adding its pages',
  [IMAGES_INSERTING]: 'Adding the pictures as pages',
  [EXPORTING_WORD]: 'Exporting to Word',
  [EXPORTING_POWERPOINT]: 'Exporting to PowerPoint',
  [EXPORTING_EXCEL]: 'Exporting tables to Excel',
  [EXPORTING_TEXT]: 'Exporting the text',
  [EXPORTING_PDFA]: 'Exporting to PDF/A',
  [CONVERTING_TO_CURVES]: 'Converting text to curves',
  [EXPORTING_PAGE_IMAGES]: 'Exporting pages as pictures',
  [EXPORTING_FORM_DATA]: 'Exporting form data',
  [EXPORTING_ANNOTATIONS]: 'Exporting comments',
  // "Not saved" and never "Save failed". Invariant 18's whole subject is that
  // the work survives a save that did not happen, and a title naming a failure
  // invites the reading that something was lost.
  [SAVE_PROBLEM_TITLE]: 'The document was not saved',
  // THE LOAD-BEARING SENTENCE, and it is the reason this dialog exists rather
  // than a toast. Invariant 18: *"never by a dialog whose only option discards
  // their edits"* — a user meeting a refusal needs to know first that their
  // work is still there, before anything about why.
  [SAVE_WORK_INTACT]: 'Your changes are still open and unsaved. Nothing has been lost.',
  [CLOSE_TAB_TITLE]: 'Close tab',
  [CLOSE_OTHERS_TITLE]: 'Close other tabs',
  // WHAT IT DOES, not where it puts it. *Open side by side* is the owner's
  // wording and it is also what a reader is asking for — the second pane is an
  // implementation of the request, not the request.
  [OPEN_SIDE_BY_SIDE_TITLE]: 'Open side by side',

  // RIBBON CAPTIONS. Each one abbreviates the title above it, and the title is
  // the tooltip — so the caption may be a word the sentence explains, and may
  // never be a word that contradicts it.
  [RIBBON_SAVE_COPY]: 'Save copy',
  [RIBBON_EXPORT_LAYOUT_TEXT]: 'Layout text',
  [RIBBON_EXPORT_WORD]: 'Word',
  [RIBBON_EXPORT_POWERPOINT]: 'PowerPoint',
  [RIBBON_EXPORT_EXCEL]: 'Excel',
  [RIBBON_EXPORT_PDFA]: 'PDF/A',
  [RIBBON_TEXT_TO_CURVES]: 'Text to curves',
  // WHAT IT DOES, not what it is called elsewhere: *Save a smaller copy* is the
  // sentence, and the one word for it is the one people search for.
  [RIBBON_OPTIMIZE]: 'Compress',
  [RIBBON_SNAPSHOT]: 'Snapshot',
  [RIBBON_STRIKEOUT]: 'Strikethrough',
  [RIBBON_REDACT_MARK]: 'Redact area',
  [RIBBON_REDACT_TEXT]: 'Redact text',
  [RIBBON_LINK_ADDRESS]: 'Web link',
  [RIBBON_LINK_PAGE]: 'Page link',
  [RIBBON_MEASURE_DISTANCE]: 'Distance',
  [RIBBON_MEASURE_AREA]: 'Area',
  [RIBBON_MEASURE_PERIMETER]: 'Perimeter',
  [RIBBON_PLACE_IMAGE]: 'Image',
  [RIBBON_OCR_REGION]: 'Recognise',
  [RIBBON_CLOUD_REGION]: 'Azure OCR',
  [RIBBON_CLAUDE_REGION]: 'Claude OCR',
  [RIBBON_EDIT_TEXT]: 'Edit text',
  [RIBBON_ROTATE_90]: 'Rotate 90°',
  [RIBBON_ROTATE_180]: 'Rotate 180°',
  [RIBBON_ROTATE_270]: 'Rotate 270°',
  [RIBBON_DESKEW]: 'Straighten',
  [RIBBON_PAGE_TRANSITION]: 'Transitions',
  [RIBBON_PLACE_BARCODE]: 'Barcode',
  [RIBBON_INSERT_BLANK]: 'Blank page',
  [RIBBON_INSERT_FROM_PDF]: 'Insert PDF',
  [RIBBON_GENERATE_TOC]: 'Contents',
  [RIBBON_PAGE_BACKGROUND]: 'Background',
  [RIBBON_HEADER_FOOTER]: 'Headers',
  [RIBBON_EXPORT_PAGE_IMAGES]: 'Image',
  [RIBBON_MERGE]: 'Merge',
  [RIBBON_IMPORT_LAYER]: 'As layer',
  [RIBBON_EDIT_EXTERNALLY]: 'External edit',
  [RIBBON_FIND_DUPLICATES]: 'Delete duplicates',
  [RIBBON_FORM_EXPORT_JSON]: 'Export JSON',
  [RIBBON_FORM_EXPORT_XFDF]: 'Export XFDF',
  [RIBBON_FORM_EXPORT_FDF]: 'Export FDF',
  [RIBBON_FORM_IMPORT_JSON]: 'Import JSON',
  [RIBBON_FORM_IMPORT_XFDF]: 'Import XFDF',
  [RIBBON_FORM_IMPORT_FDF]: 'Import FDF',
  [RIBBON_FIELD_TEXT]: 'Text field',
  [RIBBON_FIELD_CHECKBOX]: 'Tick box',
  [RIBBON_FIELD_RADIO]: 'Radio option',
  [RIBBON_FIELD_DROPDOWN]: 'Dropdown',
  [RIBBON_FIELD_LISTBOX]: 'List box',
  [RIBBON_FIELD_BUTTON]: 'Button',
  [RIBBON_FIELD_SIGNATURE]: 'Signature',
  [RIBBON_FIELD_DATE]: 'Date',
  [RIBBON_COMMENTS_IMPORT_XFDF]: 'Import XFDF',
  [RIBBON_COMMENTS_IMPORT_FDF]: 'Import FDF',
  [RIBBON_COMMENTS_IMPORT_JSON]: 'Import JSON',
  [RIBBON_COMMENTS_EXPORT_XFDF]: 'Export XFDF',
  [RIBBON_COMMENTS_EXPORT_FDF]: 'Export FDF',
  [RIBBON_COMMENTS_EXPORT_JSON]: 'Export JSON',
  [RIBBON_PROTECT_DOCUMENT]: 'Permissions',
  [RIBBON_REDACT_MATCHES]: 'Redact matches',
  [RIBBON_PLACE_SIGNATURE]: 'Signature & Certificate',
  [RIBBON_DIAGNOSTICS]: 'Diagnostics',
  [RIBBON_NEW_FROM_MARKDOWN]: 'From Markdown',
  [RIBBON_APPEND_MARKDOWN]: 'Insert Markdown',
  [RIBBON_NEW_FROM_CSV]: 'From CSV',
  [RIBBON_NEW_FROM_IMAGES]: 'From images',
  [RIBBON_NEW_FROM_OFFICE]: 'From Office',
  [RIBBON_OPEN_FROM_URL]: 'From URL',
  [RIBBON_NEW_FROM_CAMERA]: 'From camera',
  [RIBBON_OCR]: 'OCR pages',
  [RIBBON_OCR_EXPORT]: 'Searchable copy',
  [RIBBON_ENHANCE]: 'Clean up',
  [RIBBON_STRAIGHTEN_PHOTOS]: 'Crop to paper',
  [COPY_SELECTION_TITLE]: 'Copy',
  [HIGHLIGHT_SELECTION_TITLE]: 'Highlight',
  [UNDERLINE_SELECTION_TITLE]: 'Underline',
  [STRIKEOUT_SELECTION_TITLE]: 'Strikethrough',
  // ADD, because the item opens a box to write in rather than turning something on. "Comment"
  // alone reads as a state a person might be toggling off the second time they meet it.
  [COMMENT_SELECTION_TITLE]: 'Add comment',
  // MARK, and the word is the point: the words are still in the file until the burn-in runs, and a
  // label reading "Redact" would tell a reader they are gone.
  [REDACT_SELECTION_TITLE]: 'Mark for redaction',
  [SEARCH_SELECTION_TITLE]: 'Search for this',
  [CLOSE_UNSAVED_TITLE]: 'Unsaved changes',
  // THE DOCUMENT BY NAME, because quitting asks once per document and the name is what says
  // which one this is. The buttons name their actions, so no answer depends on reading this.
  [CLOSE_UNSAVED_QUESTION]: '“{name}” has changes that are not saved. Save them before closing?',
  [CLOSE_UNSAVED_SAVE]: 'Save',
  [CLOSE_UNSAVED_DISCARD]: 'Don’t save',
  // THE OWNER'S WORDS (ADR-0278): the editor's words were refused, so they are not in the document, and leaving would
  // lose them. The buttons name their actions.
  [WORDS_NOT_WRITTEN_TITLE]: 'Your words were not written',
  [WORDS_NOT_WRITTEN_QUESTION]: 'The words you typed are not in the document yet. Keep editing to change them, or discard them to put the page’s text back.',
  [WORDS_NOT_WRITTEN_KEEP]: 'Keep editing',
  [WORDS_NOT_WRITTEN_DISCARD]: 'Discard',
  // "Undo history" and not "history": the document's own history is what a
  // reader will assume, and this dialog is about neither the file nor its
  // contents.
  // SAID ONCE per document, after a change to a protected document that Monstera did not know the permissions password of
  // (ADR-0220). The change was made, and that is the first sentence.
  // ABOUT THE COMPUTER, NEVER THE FILE: the first thing a person needs to know is that their document is not the problem,
  // because every message this replaced ("could not be opened", "may be damaged") blamed it.
  [COMPONENT_CANNOT_START_TITLE]: 'A part of Monstera could not start',
  [COMPONENT_CANNOT_START_WHAT]:
    'A part of Monstera could not start on this computer, so what you asked for could not be done. Your document is not the problem, and nothing in it was changed.',
  [COMPONENT_CANNOT_START_DO]:
    'Restart Monstera and try again. If it happens again, repair or reinstall Monstera from the Microsoft Store. Help › Components shows which part is affected.',
  [PERMISSION_PASSWORD_REPLACED_TITLE]: 'The permissions password was replaced',
  [PERMISSION_PASSWORD_REPLACED_DONE]: 'Your change was made and your document is intact.',
  [PERMISSION_PASSWORD_REPLACED_WHAT]:
    'This document has a permissions password, the one that controls printing, copying and editing, and Monstera only knew the password you opened it with. The changed file uses a new permissions password that Monstera does not keep. It still opens with the same password and carries the same restrictions as before. If you ever need the original permissions password, it belongs to the original file.',
  [HISTORY_TRIMMED_TITLE]: 'Older undo steps were released',
  // THE SUCCESS FIRST. This dialog follows an operation that worked, so a body
  // opening with the loss would read as a failure report.
  [HISTORY_TRIMMED_APPLIED]: 'Your change was applied and your document is intact.',
  // The count is interpolated rather than described: whether to save now turns
  // on how much went, and "some older steps" cannot say.
  [HISTORY_TRIMMED_LOST]:
    'To stay within the memory this application is allowed, {dropped, plural, one {# older step} other {# older steps}} ' +
    'can no longer be undone. Everything more recent still can.',
  [DELETE_PAGES_TITLE]: 'Delete pages',
  [DELETE_PAGES_LABEL]: 'Pages to delete',
  // AN EXAMPLE, not a description of the grammar. "Comma-separated ranges"
  // makes a person work out what that means; "1-3, 5" is the same information
  // in a form they can copy.
  [DELETE_PAGES_HINT]: '1-3, 5',
  // NAMES WHAT IT DOES. "OK" on the one control in this build that removes
  // pages is a button a person presses without reading.
  [DELETE_PAGES_APPLY]: 'Delete pages',
  [DELETE_PAGES_EMPTY]: 'Type the pages to delete, for example 1-3, 5.',
  // THE OFFENDING PART IS QUOTED BACK. A message describing the class leaves a
  // person re-reading a whole expression to find which piece was wrong.
  [DELETE_PAGES_NOT_A_NUMBER]: '“{part}” is not a page or a page range.',
  [DELETE_PAGES_OUT_OF_RANGE]:
    '“{part}” is outside this document, which has {pageCount, plural, one {# page} other {# pages}}.',
  // The correction is named rather than performed: reading 5-3 as 3-5 would
  // delete three pages the user did not ask for.
  [DELETE_PAGES_BACKWARDS]: '“{part}” counts backwards. Write the lower page first.',
  [DELETE_PAGES_EVERYTHING]:
    'That is every page. A document with no pages cannot be opened — close it instead.',
  [DELETE_PAGES_COMMAND_TITLE]: 'Delete pages…',
  [CROP_PAGES_TITLE]: 'Crop pages',
  // THE UNIT IS IN EVERY LABEL, not in a note beside the fields. A person
  // typing 10 into a box marked "Top" has no way to know what ten of.
  [CROP_PAGES_TOP]: 'Top (points)',
  [CROP_PAGES_BOTTOM]: 'Bottom (points)',
  [CROP_PAGES_LEFT]: 'Left (points)',
  [CROP_PAGES_RIGHT]: 'Right (points)',
  [CROP_PAGES_APPLY]: 'Crop',
  [CROP_PAGES_NOT_A_NUMBER]: 'Margins are numbers of points. Leave an edge empty to keep it.',
  // NAMED SEPARATELY from the general refusal: "that is not a number" is
  // unhelpful about a string that plainly is one, and cropping by a negative
  // margin is growing the page — a different operation.
  [CROP_PAGES_NEGATIVE]: 'A margin cannot be negative. Cropping only takes away.',
  [CROP_PAGES_COMMAND_TITLE]: 'Crop pages…',
  [WATERMARK_PAGES_TITLE]: 'Watermark',
  [WATERMARK_PAGES_TEXT]: 'Text',
  [WATERMARK_PAGES_OPACITY]: 'Opacity (%)',
  [WATERMARK_PAGES_ROTATION]: 'Angle (degrees)',
  [WATERMARK_PAGES_SIZE]: 'Size (points)',
  [STAMP_FONT]: 'Font',
  [WATERMARK_PAGES_APPLY]: 'Add watermark',
  [WATERMARK_PAGES_NO_TEXT]: 'A watermark needs some text.',
  [WATERMARK_PAGES_NOT_A_NUMBER]:
    'Opacity, angle and size are numbers. Leave one empty to use its default.',
  [WATERMARK_PAGES_OPACITY_RANGE]: 'Opacity runs from 0 to 100 per cent.',
  [WATERMARK_PAGES_SIZE_RANGE]: 'Size is in points, above 0 and no more than 1000.',
  [WATERMARK_WITH]: 'Watermark with',
  [WATERMARK_PICTURE]: 'Picture',
  [WATERMARK_PICTURE_CHOOSE]: 'Choose a picture…',
  [WATERMARK_PICTURE_CHOOSE_ANOTHER]: 'Choose another…',
  [WATERMARK_PICTURE_NOTE]: 'A PNG or JPEG file.',
  // THE FILE'S OWN NAME, as the person knows it.
  [WATERMARK_PICTURE_CHOSEN]: '{name}',
  [WATERMARK_PICTURE_KEPT]: 'The picture already on the pages.',
  [WATERMARK_PICTURE_MISSING]: 'Choose the picture to use as the watermark.',
  [WATERMARK_PICTURE_SIZE]: 'Size (% of the page)',
  [WATERMARK_PICTURE_SIZE_RANGE]: 'Size is a percentage of the page, above 0 and no more than 400.',
  [PROBLEM_PICTURE_UNREADABLE]:
    'The picture could not be read, so nothing was changed. It may have been moved or deleted, or it may be damaged. Choose it again, or choose another picture.',
  [WATERMARK_PAGES_COMMAND_TITLE]: 'Watermark…',
  [HEADER_FOOTER_TITLE]: 'Headers and footers',
  [HEADER_FOOTER_HEADER]: 'Header',
  [HEADER_FOOTER_FOOTER]: 'Footer',
  [HEADER_FOOTER_LEFT]: 'Left',
  [HEADER_FOOTER_CENTRE]: 'Centre',
  [HEADER_FOOTER_RIGHT]: 'Right',
  [HEADER_FOOTER_TOKENS]: 'Type {page} for the page number and {count} for the page count.',
  [HEADER_FOOTER_SIZE]: 'Size (points)',
  [HEADER_FOOTER_MARGIN]: 'Margin (points)',
  [HEADER_FOOTER_APPLY]: 'Add',
  [HEADER_FOOTER_EMPTY]: 'Fill in at least one header or footer.',
  [HEADER_FOOTER_NOT_A_NUMBER]:
    'Size and margin are numbers of points. Size is at most 1000 and margin at most 500.',
  [HEADER_FOOTER_COMMAND_TITLE]: 'Headers and footers…',
  [BATES_NUMBER_TITLE]: 'Bates numbering',
  [BATES_NUMBER_PREFIX]: 'Prefix',
  [BATES_NUMBER_SUFFIX]: 'Suffix',
  [BATES_NUMBER_START]: 'Start at',
  [BATES_NUMBER_DIGITS]: 'Digits',
  [BATES_NUMBER_PREVIEW]: 'Fill in the fields to see it.',
  [BATES_NUMBER_FIRST]: 'First number',
  [BATES_NUMBER_EDGE]: 'Edge of the page',
  [BATES_NUMBER_SLOT]: 'Position on that edge',
  [BATES_NUMBER_EDGE_HEADER]: 'Top',
  [BATES_NUMBER_EDGE_FOOTER]: 'Bottom',
  [BATES_NUMBER_SLOT_LEFT]: 'Left',
  [BATES_NUMBER_SLOT_CENTRE]: 'Centre',
  [BATES_NUMBER_SLOT_RIGHT]: 'Right',
  [BATES_NUMBER_APPLY]: 'Number pages',
  [BATES_NUMBER_NOT_A_NUMBER]:
    'Start is a whole number and digits is between 1 and 12.',
  [BATES_NUMBER_COMMAND_TITLE]: 'Bates numbering…',
  [STAMP_COLOUR]: 'Colour',
  [STAMP_COLOUR_STANDARD]: 'Standard colour',
  [STAMP_COLOUR_CUSTOM]: 'Other colour',
  [STAMP_EDIT_APPLY]: 'Apply changes',
  [STAMP_EDIT_PAGES]: 'The change is made on every page that carries one.',
  [EDIT_WATERMARK_COMMAND_TITLE]: 'Edit watermark…',
  [REMOVE_WATERMARK_COMMAND_TITLE]: 'Remove watermark',
  [EDIT_HEADER_FOOTER_COMMAND_TITLE]: 'Edit headers and footers…',
  [REMOVE_HEADER_FOOTER_COMMAND_TITLE]: 'Remove headers and footers',
  [EDIT_BATES_COMMAND_TITLE]: 'Edit Bates numbers…',
  [REMOVE_BATES_COMMAND_TITLE]: 'Remove Bates numbers',
  [RIBBON_EDIT_MARKS]: 'Edit marks',
  [TEXT_JOIN_FAMILY_KEPT]:
    'Joined. Some of the words are now in the upper paragraph’s font, because Monstera can’t set text in the font they had.',
  [FORM_SCRIPTS_NOTICE_TITLE]: 'This form has scripts',
  [FORM_SCRIPTS_NOTICE_BODY]:
    'This form has calculations or checks written as scripts. To keep your computer safe, Monstera never runs scripts from documents, so these fields won’t update by themselves: {fields}.',
  [FORM_SCRIPTS_NOTICE_MORE]: '{fields}, and {count} more',
  [FORM_SCRIPTS_NOTICE_STANDARD]: 'Standard sums and formats still work.',
  [FORM_FIELD_SCRIPT_MARK]:
    'This field has a script. To keep your computer safe, Monstera never runs scripts from documents, so this field won’t update by itself.',
  [PAGE_MARKS_NOTICE_TITLE]: 'Marks',
  [PAGE_MARKS_NONE_WATERMARK]: 'This document has no watermark that Monstera can change or remove.',
  [PAGE_MARKS_NONE_HEADER_FOOTER]: 'This document has no headers or footers that Monstera can change or remove.',
  [PAGE_MARKS_NONE_BATES]: 'This document has no Bates numbers that Monstera can change or remove.',
  [PAGE_MARKS_OLDER]:
    '{count, plural, one {One page carries} other {# pages carry}} a mark added by an earlier version of Monstera. Monstera cannot tell safely whether it is a watermark, a header or a Bates number, so it was left as it is.',
  [PAGE_MARKS_INLINE]:
    '{count, plural, one {One page carries} other {# pages carry}} a mark of this kind written by another program into the content of the page itself. It was left as it is, because removing it could remove part of the page.',
  // NAMED FOR WHAT IT DOES, the owner's item 13g: the window deletes the extra copies, so it is not a search.
  [DUPLICATE_PAGES_TITLE]: 'Delete duplicate pages',
  // WHAT WAS COMPARED, in the user's terms rather than the format's. "Content
  // and resources" would be true and would leave a person unable to tell
  // whether their annotated copy counts as the same page — which is exactly the
  // question this sentence exists to answer.
  [DUPLICATE_PAGES_COMPARED]:
    'Pages are compared by what is drawn on them. Comments and form entries are not compared, ' +
    'and pages that look alike but were built separately are not listed.',
  [DUPLICATE_PAGES_NONE]: 'No duplicate pages were found.',
  [DUPLICATE_PAGES_GROUP]: 'Pages {pages}',
  // THE COUNT IS IN THE LABEL. "Remove duplicates" leaves a person pressing a
  // button without knowing how many pages go, which is the one thing they want
  // to know before a delete.
  [DUPLICATE_PAGES_REMOVE]: '{count, plural, one {Delete # duplicate page} other {Delete # duplicate pages}}',
  [DUPLICATE_PAGES_TRUNCATED]:
    'This list was cut short, so there may be more duplicates than are shown.',
  [FIND_DUPLICATES_COMMAND_TITLE]: 'Delete duplicate pages…',
  // Each reason says what the user can DO. "Contested" and "unverifiable" are
  // the kernel's words for a verdict; a person needs the next action.
  [SAVE_REFUSED_CONTESTED]: 'Another open document is writing to this file. Close it and try again.',
  [SAVE_REFUSED_ONTO_SOURCE]: 'A copy can’t replace the document it came from. Choose another name.',
  [SAVE_REFUSED_REPLACED]: 'The file on disk is not the one this document was opened from. Use Save As to write somewhere else.',
  [SAVE_REFUSED_TARGET_ABSENT]: 'The file this document came from is no longer there. Use Save As to write somewhere else.',
  [SAVE_REFUSED_UNVERIFIABLE]: 'Monstera could not confirm the file on disk is still the same one, so it did not overwrite it.',
  // NAMES THE TWO FORMATS THAT WORK, because the action here is choosing a
  // different one and a message saying only what failed leaves the reader
  // guessing which. XFDF is XML and XML has no way to write a control
  // character at all — not even escaped.
  [SAVE_REFUSED_UNREPRESENTABLE]: 'A field in this form holds a character XFDF cannot store. Export as FDF or JSON instead, which both keep it.',
  // NAMES NO CAUSE, because this is the sentence for a write whose cause could not be told: it read *open in another
  // application, or no room on the disk* until 2026-10-03, which sent a person with a read-only file to look for both.
  [SAVE_WRITE_FAILED]: 'The file could not be written there. Try again, or choose another place to save it.',
  [SAVE_WRITE_READ_ONLY]:
    'This file is read-only, so it could not be saved over. Save a copy… keeps your changes in a file you can save.',
  [SAVE_WRITE_HELD]:
    'Another program has this file open and does not let others change it, so it could not be saved over. Close it in that program and save again. Save a copy… keeps your changes in another file meanwhile.',
  [SAVE_WRITE_FOLDER_READ_ONLY]:
    'You do not have permission to save in the folder this file is in. Save a copy… keeps your changes in a folder you can save in.',
  [SAVE_WRITE_DISK_FULL]:
    'There is not enough room on the disk to save this file. Free some space and save again. Save a copy… can keep your changes on another disk.',
  [SAVE_LAYOUT_UNAVAILABLE]: 'Text with layout needs a component that is not installed with this copy of Monstera. Export text… still works.',
  [SAVE_LAYOUT_FAILED]: 'Monstera could not read the text with its layout, so no file was written. Export text… may still work.',
  [SAVE_NO_TABLES]: 'No tables with ruled lines were found in this document, so no file was written.',
  [SAVE_PDFA_UNAVAILABLE]: 'PDF/A export needs a component that is not installed with this copy of Monstera, so no file was written.',
  [SAVE_PDFA_FAILED]: 'Monstera could not convert this document to PDF/A, so no file was written. Save a copy… still works.',
  [SAVE_CURVES_UNAVAILABLE]:
    'Converting text to curves needs a component that is not installed with this copy of Monstera, so no file was written.',
  [SAVE_CURVES_FAILED]: 'Monstera could not convert this document’s text to curves, so no file was written. Save a copy… still works.',
  [SAVE_OPTIMIZE_UNAVAILABLE]: 'Saving a smaller copy needs a component that is not installed with this copy of Monstera, so no file was written.',
  [SAVE_OPTIMIZE_UNREADABLE]: 'This document could not be read to make a smaller copy — a password-protected document is one reason — so no file was written.',
  [SAVE_OPTIMIZE_CHANGED]: 'The document changed after its size was checked, so no file was written. Check the size again.',
  [SAVE_PRINT_UNAVAILABLE]: 'Printing needs the system print dialog, which this copy of Monstera cannot open here, so nothing was printed.',
  [SAVE_PRINT_NO_PRINTER]:
    'No printer is set up on this computer, so nothing was printed. Add one in Windows Settings, Bluetooth & devices, Printers & scanners. To keep a copy instead, use Save a copy.',
  [SAVE_PRINT_FAILED]: 'The printer did not accept the document, so it was cancelled and nothing more was sent. Check the printer, then print again.',
  [SAVE_EMAIL_UNAVAILABLE]: 'Emailing uses the Windows Share sheet, which this copy of Monstera cannot open here, so nothing was shared.',
  [SAVE_EMAIL_FAILED]: 'The Windows Share sheet could not be opened for this document, so nothing was shared. Save a copy… and attach it from your mail app instead.',
  [SAVE_REVIEW_CHANGED]: 'The document changed while its tables were being reviewed, so no file was written. Export tables to Excel… again to review the tables as they are now.',
  [SAVE_NO_TABLES_NO_TEXT]: 'No tables were found, so no file was written. Some pages are pictures of text with no text to read; recognise their text first with Tools › OCR, then export again.',
  // "Could not be done" and never "error". Every code below leaves the document
  // exactly as it was, so the title describes the operation and not the state.
  [PROBLEM_TITLE]: 'That could not be done',
  [PROBLEM_NOT_OPEN]: 'That document is no longer open.',
  [PROBLEM_BUSY]: 'The document is busy with something else. Try again in a moment.',
  // INVARIANT 18 CLAUSE (i)'s "tell the user", and the sentence carries its two
  // halves in the order that matters: the work is here, and here is what to do.
  // A poisoned document is refused precisely so the edits are STRANDED rather
  // than destroyed, and a message that only said "failed" would invite the user
  // to close the window — which is the one action that loses them.
  [PROBLEM_POISONED]:
    'Monstera can no longer work on this document. Your changes are still open and unsaved — save them somewhere else, or close and reopen the file to start again.',
  // THE DOCUMENT IS FINE, ONE ACTION IS NOT (ADR-0221): said in that order, because the first thing a person fears is the
  // loss of their changes. The action itself is named beside it by `PROBLEM_COMMAND_LABEL`.
  [PROBLEM_COMMAND_LOOPED]:
    'Monstera could not do this action on this document. It stopped working each time it tried, so it will not try again. The document is still open and your changes are safe. Everything else still works.',
  [PROBLEM_COMMAND_LABEL]: 'Action',
  // WHAT HAPPENED, THEN WHAT TO DO (ADR-0220): the document was opened with the password that controls printing and
  // editing, and the one that opens it for readers is not known, so the changed file could not be protected as it was.
  [PROBLEM_PROTECTION_NOT_REPRODUCIBLE]:
    'This change was not made, so nothing has changed. You opened this document with its permissions password, and Monstera does not know the password that opens it for readers, so it cannot protect the changed file the same way. Close the document, open it again with the password readers use, and try again.',
  // SAYS NOTHING CHANGED FIRST, then what to do. The person clicked delete on a
  // row and the row is still there, so the sentence they need is that the
  // document is untouched — not an explanation of versions, which is ours.
  [PROBLEM_STALE_TARGET]:
    'What you were looking at was out of date, so nothing was changed. The document moved on while it was open — have another look and try again.',
  // NAMES NO ENGINE AND ASKS FOR NOTHING. Which component is missing is main's
  // business, and the person reading this cannot install it — a Store build
  // ships what it ships. So the sentence says the document is safe, says the
  // feature is not available in this copy, and stops; an instruction the reader
  // cannot follow is worse than none.
  [PROBLEM_ENGINE_UNAVAILABLE]:
    'This copy of Monstera cannot edit text in place. Your document is unchanged, and everything else still works.',
  // AN ACTION THE READER CAN TAKE, which is exactly what separates this from the
  // one above it. That sentence stops because there is nothing a person can do
  // about a missing component; this one names zooming out, because the size the
  // renderer asked for is a consequence of the zoom and the reader controls it.
  [PROBLEM_RASTER_TOO_LARGE]:
    'This page is too large to draw with the other renderer at this zoom. Zoom out, or turn the setting off.',
  // WHAT CAN BE DONE, since the person chose these marks on purpose: which kinds do not travel,
  // and that the rest of a mixed selection still would.
  [PROBLEM_NOT_COPYABLE]:
    'These marks can’t be copied. Image stamps and some annotations from other applications don’t copy; comments, shapes, drawings and highlights do.',
  // KEPT, said first: the comment is longer than an edit can write back, and nothing about it has changed. What the
  // person can still do with the mark follows, because the editor they asked for is not coming.
  [PROBLEM_COMMENT_TOO_LONG]:
    'This comment is too long to edit here, so it has been kept as it is. You can still reply to it, copy it or delete it.',
  [PROBLEM_COPY_ABSENT]:
    'The copy was saved, but the file was gone before it could be opened, so the change was not made. The signed document has not changed.',
  [PROBLEM_COPY_AT_CAPACITY]:
    'The copy was saved, but there isn’t enough free disk space to open it, so the change was not made. Free some space on this computer, then open the copy from where you saved it. The signed document has not changed.',
  [PROBLEM_COPY_BUSY]:
    'The copy was saved, but another program is holding it and does not let others read it, so the change was not made. Close it there, then open the copy from where you saved it. The signed document has not changed.',
  [PROBLEM_COPY_DENIED]:
    'The copy was saved, but you do not have permission to read it, so the change was not made. Save the copy somewhere you can read, then try again. The signed document has not changed.',
  // A SERVICE'S ANSWER TO A REGION, each naming what the reader can do; out of credit is the
  // assistant's own sentence, because it is one account whichever door it was met from.
  [PROBLEM_SERVICE_NO_KEY]: 'No key is stored for this service. Add it in Settings; nothing was changed.',
  [PROBLEM_SERVICE_UNAUTHORISED]: 'The service did not accept the stored key. Check it in Settings; nothing was changed.',
  [PROBLEM_SERVICE_ADDRESS]:
    'The service address in Settings is not the service’s own HTTPS address, such as https://your-resource.cognitiveservices.azure.com. Nothing was sent or changed.',
  [PROBLEM_SERVICE_UNAVAILABLE]:
    'The service could not be reached or is busy. Nothing was changed — try again in a moment.',
  [PROBLEM_SERVICE_REFUSED]: 'The service did not read this area, so nothing was changed.',
  [COPY_ANNOTATIONS_TITLE]: 'Copy',
  [PASTE_ANNOTATIONS_TITLE]: 'Paste annotations',
  [PROBLEM_INTERNAL]: 'Monstera just encountered an error, your file is not changed.',
  // A label, not a sentence: the value beside it is an opaque id, and ADR-0009
  // §9 is why it is the only thing about the diagnostic that crosses.
  [PROBLEM_REFERENCE_LABEL]: 'Reference',
  // WHICH PART OF THE WORK REFUSED, never PDFium's own words, and each ends on the one thing the person needs: the
  // document is as it was. `read-back` is the owner's sentence. The step and the number go in the reference line.
  [EDIT_REFUSED_OPEN]: 'Monstera couldn’t open this document for editing, so nothing was changed.',
  [EDIT_REFUSED_PASSWORD]: 'This document is protected by a password, and Monstera can’t edit it yet, so nothing was changed.',
  [EDIT_REFUSED_PAGE]: 'Monstera couldn’t read this page for editing, so nothing was changed.',
  [EDIT_REFUSED_OBJECT]: 'Monstera couldn’t change that part of the page, so nothing was changed.',
  [EDIT_REFUSED_SET_TEXT]: 'Monstera couldn’t write that text onto the page, so nothing was changed.',
  [EDIT_REFUSED_MATRIX]: 'Monstera couldn’t put that part of the page in place, so nothing was changed.',
  [EDIT_REFUSED_GENERATE]: 'Monstera couldn’t rebuild the page with your change, so nothing was changed.',
  [EDIT_REFUSED_SAVE]: 'Monstera couldn’t save the edited page, so nothing was changed.',
  // THE OWNER'S ONE PLAIN LINE (R13, Q3 answered 2026-10-20): never a refusal for a font — the edited words are set in
  // the closest face — only for the rare page where neither writer can keep the rest of it, which is left as it was.
  [EDIT_REFUSED_READ_BACK]: 'Monstera couldn’t make this change without disturbing other text on the page, so nothing was changed.',
  [EDIT_REFUSED_MOVED_TEXT]: 'Monstera couldn’t move this text without disturbing other text on the page, so nothing was changed.',
  // THE ONE CASE AN ARRANGE CANNOT KEEP THE PAGE INTACT (ADR-0264 Decision 4), in one plain line.
  [EDIT_REFUSED_CROPPED]: 'This object would be cut off in that place, so nothing was changed.',
  // EACH SAYS WHAT STOPPED IT AND THAT NOTHING WAS CHANGED, and the three a person can fix say how.
  [FIELD_EDIT_NOT_FOUND]: 'That field has moved since the list was read, so nothing was changed. Select it again and try once more.',
  [FIELD_EDIT_NAME_TAKEN]: 'Another field already has that name, or a name that starts with it, so nothing was changed. Choose a different name.',
  [FIELD_EDIT_NAME_PARENT]: 'A name cannot have an empty part between its dots, so nothing was changed. Each part of a name needs a word.',
  [FIELD_EDIT_OPTIONS_COUNT]: 'The group has a different number of options than the values given, so nothing was changed.',
  [FIELD_EDIT_OPTIONS_DUPLICATE]: 'Two options have the same value, so nothing was changed. Give each option its own value.',
  [FIELD_EDIT_OPTIONS_RADIO_LABELS]: 'A radio group keeps only the value of each option, not a separate text to show, so nothing was changed.',
  [FIELD_EDIT_DUPLICATE_RADIO]: 'A radio option belongs to its group, so it cannot be copied on its own. Nothing was changed.',
  [FIELD_EDIT_DUPLICATE_SIGNATURE]: 'A signature field is signed once, so it cannot be copied. Nothing was changed.',
  [FIELD_EDIT_ENCRYPTED]: 'This document is encrypted, and form fields cannot be changed in an encrypted document. Nothing was changed.',
  [FIELD_EDIT_COMB_WITHOUT_LENGTH]:
    'A field shows one character per box only when it has a most number of characters. Set that first. Nothing was changed.',
  [FIELD_EDIT_COMB_EXCLUDES]:
    'A field with one character per box cannot also take several lines or hide what is typed. Turn the other off first. Nothing was changed.',
  [FIELD_EDIT_FAMILY_KIND]:
    'This kind of field can use Helvetica, Times or Courier only. Choose one of those. Nothing was changed.',
  [FIELD_EDIT_STYLE_KIND]: 'This kind of field does not take that setting. Nothing was changed.',
};
