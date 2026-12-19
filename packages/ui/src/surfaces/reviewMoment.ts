/**
 * When the review note may appear: at a calm moment, never while a person is typing or drawing, while a dialog is open,
 * or while the application is closing ([ADR-0299](../../../../docs/DECISIONS/0299-a-store-review-is-asked-for-twice-a-week-until-a-person-answers.md)
 * Decision 3).
 *
 * The window is where all of these are known. Whether a request is DUE is main's, and is asked only once this says yes,
 * because main counts a question as shown the moment it gives one.
 */

/** How long after the last key or press the hands count as away. */
export const HANDS_AWAY_MS = 5_000;

/** The same while a text field has the focus: a pause of a few seconds in a field is a person thinking what to type. */
export const FIELD_AWAY_MS = 60_000;

/** How often a running window looks for a calm moment. */
export const MOMENT_CHECK_MS = 5_000;

/** How long after main said nothing is due before it is asked again. The gap is days, so minutes late is on time. */
export const ASK_MAIN_MS = 600_000;

/** What the rule reads, each as of now. */
export interface Moment {
  /** A dialog or the palette is open, a close is under way, or a tool that writes on the page is on. */
  readonly busy: boolean;
  /** A pointer button is down: a drag or a stroke. */
  readonly pressed: boolean;
  /** A text field has the focus. */
  readonly inField: boolean;
  /** When a key or a pointer button last went down, or `undefined` where none has since the window loaded. */
  readonly lastInput: number | undefined;
  readonly now: number;
}

/** Whether the note may appear now. */
export function isCalm(moment: Moment): boolean {
  if (moment.busy || moment.pressed) return false;
  if (moment.lastInput === undefined) return true;
  return moment.now - moment.lastInput >= (moment.inField ? FIELD_AWAY_MS : HANDS_AWAY_MS);
}
