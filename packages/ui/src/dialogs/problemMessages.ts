import type { SERVICE_PROBLEMS } from '@monstera/contract';
import {
  type CertificationLevel,
  type EditStep,
  type FailureDetails,
  type FieldEditReason,
  type MessageKey,
  PDFIUM_PASSWORD_ERROR,
} from '@monstera/shared';

import {
  ANTHROPIC_OUT_OF_CREDIT,
  CERTIFIED_BY_LABEL,
  CERTIFIED_FORM_FILL,
  CERTIFIED_FORM_FILL_AND_ANNOTATE,
  CERTIFIED_NO_CHANGES,
  EDIT_REFUSED_GENERATE,
  EDIT_REFUSED_MATRIX,
  EDIT_REFUSED_CROPPED,
  EDIT_REFUSED_OBJECT,
  EDIT_REFUSED_OPEN,
  EDIT_REFUSED_PAGE,
  EDIT_REFUSED_PASSWORD,
  EDIT_REFUSED_READ_BACK,
  EDIT_REFUSED_MOVED_TEXT,
  EDIT_REFUSED_SAVE,
  EDIT_REFUSED_SET_TEXT,
  FIELD_EDIT_DUPLICATE_RADIO,
  FIELD_EDIT_DUPLICATE_SIGNATURE,
  FIELD_EDIT_ENCRYPTED,
  FIELD_EDIT_COMB_WITHOUT_LENGTH,
  FIELD_EDIT_COMB_EXCLUDES,
  FIELD_EDIT_FAMILY_KIND,
  FIELD_EDIT_STYLE_KIND,
  FIELD_EDIT_NAME_PARENT,
  FIELD_EDIT_NAME_TAKEN,
  FIELD_EDIT_NOT_FOUND,
  FIELD_EDIT_OPTIONS_COUNT,
  FIELD_EDIT_OPTIONS_DUPLICATE,
  FIELD_EDIT_OPTIONS_RADIO_LABELS,
  NOTHING_TO_REPLACE,
  REPLACE_MOVES_LINE,
  TEXT_UNCHANGED,
  PROBLEM_SERVICE_ADDRESS,
  PROBLEM_SERVICE_NO_KEY,
  PROBLEM_SERVICE_REFUSED,
  PROBLEM_SERVICE_UNAUTHORISED,
  PROBLEM_SERVICE_UNAVAILABLE,
  PROBLEM_BUSY,
  PROBLEM_PICTURE_UNREADABLE,
  PROBLEM_PROTECTION_NOT_REPRODUCIBLE,
  PROBLEM_COMMAND_LABEL,
  PROBLEM_COMMAND_LOOPED,
  PROBLEM_COMMENT_TOO_LONG,
  PROBLEM_COPY_ABSENT,
  PROBLEM_COPY_AT_CAPACITY,
  PROBLEM_COPY_BUSY,
  PROBLEM_COPY_DENIED,
  PROBLEM_ENGINE_UNAVAILABLE,
  PROBLEM_RASTER_TOO_LARGE,
  PROBLEM_NOT_COPYABLE,
  PROBLEM_INTERNAL,
  PROBLEM_NOT_OPEN,
  PROBLEM_POISONED,
  PROBLEM_REFERENCE_LABEL,
  PROBLEM_STALE_TARGET,
  TEXT_EDIT_CHARACTERS_LABEL,
  TEXT_EDIT_NOT_WRITABLE,
  TEXT_EDIT_UNREADABLE,
  TEXT_NOT_IN_PLACE,
} from '../messages/en.js';

/** Every failure code a document command can hand a renderer. */
export type CommandProblem =
  | { readonly code: 'document-not-open' }
  | { readonly code: 'document-busy' }
  | { readonly code: 'document-poisoned' }
  | { readonly code: 'command-looped'; readonly detail: FailureDetails['command-looped'] }
  | { readonly code: 'protection-not-reproducible' }
  | { readonly code: 'picture-unreadable' }
  | { readonly code: 'stale-target' }
  | { readonly code: 'engine-unavailable' }
  | { readonly code: 'page-unreadable' }
  | { readonly code: 'raster-too-large' }
  | { readonly code: 'not-copyable' }
  | { readonly code: 'comment-too-long' }
  | { readonly code: 'text-not-writable'; readonly detail: FailureDetails['text-not-writable'] }
  | { readonly code: 'text-not-in-place' }
  | { readonly code: 'nothing-to-replace' }
  | { readonly code: 'replace-moves-line' }
  | { readonly code: 'text-unchanged' }
  | { readonly code: 'edit-refused'; readonly detail: FailureDetails['edit-refused'] }
  | { readonly code: 'field-edit-refused'; readonly detail: FailureDetails['field-edit-refused'] }
  | { readonly code: 'certified'; readonly detail: FailureDetails['certified'] }
  | { readonly code: 'copy-absent' }
  | { readonly code: 'copy-at-capacity' }
  | { readonly code: 'copy-busy' }
  | { readonly code: 'copy-denied' }
  | { readonly code: (typeof SERVICE_PROBLEMS)[number] }
  | { readonly code: 'internal'; readonly incident: string };

/**
 * The sentence for a problem — the ONE reader, called by the problem dialog and by a surface that says a refusal in its
 * own place (the spelling panel, ADR-0156 Decision 5), so a refusal reads the same wherever it is said.
 *
 * A FUNCTION, because one code's sentence is not the code's: `edit-refused` says which step refused (ADR-0169
 * Decision 5), and at `open` PDFium's password number says the document is protected.
 *
 * Its own module rather than the dialog body's, because the body is loaded lazily and a surface that imported this
 * from it would load the body with it.
 */
export function problemMessage(problem: CommandProblem): MessageKey {
  if (problem.code === 'field-edit-refused') return FIELD_EDIT_MESSAGE[problem.detail.reason];
  if (problem.code === 'certified') return CERTIFIED_MESSAGE[problem.detail.level];
  if (problem.code !== 'edit-refused') return CODE_MESSAGE[problem.code];
  const { step, engineError } = problem.detail;
  return step === 'open' && engineError === PDFIUM_PASSWORD_ERROR ? EDIT_REFUSED_PASSWORD : STEP_MESSAGE[step];
}

/**
 * What a person can read or quote beside a problem's sentence, where it has something: the incident `internal` was
 * withheld into, the step and PDFium's number an edit was refused at, or the characters a font cannot show
 * (ADR-0169). Read by every surface that says a problem, so the dialog and the editor show the same thing.
 */
export function problemParticulars(
  problem: CommandProblem,
): { readonly label: MessageKey; readonly value: string } | undefined {
  if (problem.code === 'internal') return { label: PROBLEM_REFERENCE_LABEL, value: problem.incident };
  if (problem.code === 'edit-refused') {
    // A MOVED TEXT RUN'S FONT is said in words alone (ADR-0240 Decision 4): nothing about it is unknown to quote. Nor
    // is an arrange its new place would crop (ADR-0264 Decision 4).
    if (problem.detail.step === 'moved-text' || problem.detail.step === 'cropped') return undefined;
    return { label: PROBLEM_REFERENCE_LABEL, value: `${problem.detail.step} ${String(problem.detail.engineError)}` };
  }
  if (problem.code === 'command-looped') {
    return { label: PROBLEM_COMMAND_LABEL, value: commandWords(problem.detail.command) };
  }
  if (problem.code === 'text-not-writable') {
    // NOTHING TO NAME, NOTHING SHOWN (RRRRRRR-16): `main` forwards only characters the person typed, so a refusal can
    // arrive naming none, and a label over an empty value reads as a list that failed to load. The sentence stands alone.
    if (problem.detail.characters === '') return undefined;
    // ONE CHARACTER AT A TIME, a space between: an accent and a letter, or two marks, read as one smudge run together.
    const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(problem.detail.characters);
    return { label: TEXT_EDIT_CHARACTERS_LABEL, value: Array.from(graphemes, (part) => part.segment).join(' ') };
  }
  // THE CERTIFIER, where a name could be read (ADR-0291); a certification naming nobody says its sentence alone.
  if (problem.code === 'certified') return problem.detail.signer === '' ? undefined : { label: CERTIFIED_BY_LABEL, value: problem.detail.signer };
  return undefined;
}

/**
 * One sentence per certification level (ADR-0291), each saying what the certifier allows and that nothing was changed:
 * the problem dialog's, and the certified window's above its offer of a copy.
 */
export const CERTIFIED_MESSAGE: Readonly<Record<CertificationLevel, MessageKey>> = {
  'no-changes': CERTIFIED_NO_CHANGES,
  'form-fill': CERTIFIED_FORM_FILL,
  'form-fill-and-annotate': CERTIFIED_FORM_FILL_AND_ANNOTATE,
};

/** One sentence per reason a change to a form field was refused (ADR-0193), each saying nothing was changed. */
const FIELD_EDIT_MESSAGE: Readonly<Record<FieldEditReason, MessageKey>> = {
  'not-found': FIELD_EDIT_NOT_FOUND,
  'name-taken': FIELD_EDIT_NAME_TAKEN,
  'name-parent': FIELD_EDIT_NAME_PARENT,
  'options-count': FIELD_EDIT_OPTIONS_COUNT,
  'options-duplicate': FIELD_EDIT_OPTIONS_DUPLICATE,
  'options-radio-labels': FIELD_EDIT_OPTIONS_RADIO_LABELS,
  'duplicate-radio': FIELD_EDIT_DUPLICATE_RADIO,
  'duplicate-signature': FIELD_EDIT_DUPLICATE_SIGNATURE,
  encrypted: FIELD_EDIT_ENCRYPTED,
  'comb-without-length': FIELD_EDIT_COMB_WITHOUT_LENGTH,
  'comb-excludes': FIELD_EDIT_COMB_EXCLUDES,
  'family-kind': FIELD_EDIT_FAMILY_KIND,
  'style-kind': FIELD_EDIT_STYLE_KIND,
};

/**
 * A command kind in plain words: `watermarkPages` is read as *watermark pages*. The kind is the contract's one name for the
 * action (ADR-0221), so the words are derived from it and no second table of labels can drift from the commands.
 */
function commandWords(kind: string): string {
  return kind
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/^./, (first) => first.toUpperCase());
}

/** One sentence per step of a PDFium rewrite, each ending in *so nothing was changed*. */
const STEP_MESSAGE: Readonly<Record<EditStep, MessageKey>> = {
  open: EDIT_REFUSED_OPEN,
  page: EDIT_REFUSED_PAGE,
  object: EDIT_REFUSED_OBJECT,
  'set-text': EDIT_REFUSED_SET_TEXT,
  matrix: EDIT_REFUSED_MATRIX,
  generate: EDIT_REFUSED_GENERATE,
  save: EDIT_REFUSED_SAVE,
  'read-back': EDIT_REFUSED_READ_BACK,
  'moved-text': EDIT_REFUSED_MOVED_TEXT,
  cropped: EDIT_REFUSED_CROPPED,
};

/**
 * The sentence for each code whose sentence is the code's.
 *
 * A `Record` keyed by the code, for the reason `SaveProblemBody` uses one: the
 * union comes from the **channels**, so it grows in a file nobody editing this
 * one will open, and a missing key must land on the table rather than on a
 * return path that quietly yields `undefined`.
 */
const CODE_MESSAGE: Readonly<Record<Exclude<CommandProblem['code'], 'edit-refused' | 'field-edit-refused' | 'certified'>, MessageKey>> = {
  'document-not-open': PROBLEM_NOT_OPEN,
  'document-busy': PROBLEM_BUSY,
  'document-poisoned': PROBLEM_POISONED,
  'command-looped': PROBLEM_COMMAND_LOOPED,
  'protection-not-reproducible': PROBLEM_PROTECTION_NOT_REPRODUCIBLE,
  'picture-unreadable': PROBLEM_PICTURE_UNREADABLE,
  'stale-target': PROBLEM_STALE_TARGET,
  'engine-unavailable': PROBLEM_ENGINE_UNAVAILABLE,
  'page-unreadable': TEXT_EDIT_UNREADABLE,
  'raster-too-large': PROBLEM_RASTER_TOO_LARGE,
  'not-copyable': PROBLEM_NOT_COPYABLE,
  'comment-too-long': PROBLEM_COMMENT_TOO_LONG,
  'text-not-writable': TEXT_EDIT_NOT_WRITABLE,
  'text-not-in-place': TEXT_NOT_IN_PLACE,
  'nothing-to-replace': NOTHING_TO_REPLACE,
  'replace-moves-line': REPLACE_MOVES_LINE,
  'text-unchanged': TEXT_UNCHANGED,
  'copy-absent': PROBLEM_COPY_ABSENT,
  'copy-at-capacity': PROBLEM_COPY_AT_CAPACITY,
  'copy-busy': PROBLEM_COPY_BUSY,
  'copy-denied': PROBLEM_COPY_DENIED,
  'service-no-key': PROBLEM_SERVICE_NO_KEY,
  'service-unauthorised': PROBLEM_SERVICE_UNAUTHORISED,
  'service-address': PROBLEM_SERVICE_ADDRESS,
  'service-out-of-credit': ANTHROPIC_OUT_OF_CREDIT,
  'service-unavailable': PROBLEM_SERVICE_UNAVAILABLE,
  'service-refused': PROBLEM_SERVICE_REFUSED,
  internal: PROBLEM_INTERNAL,
};
