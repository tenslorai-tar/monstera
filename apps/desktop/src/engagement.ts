import type { ReviewQuestion } from '@monstera/contract';

import type { SettingsSurface } from './settingsFile.js';

/**
 * When to ask for a Store review, and which question is due — the founding record's E3 as
 * [ADR-0299](../../../docs/DECISIONS/0299-a-store-review-is-asked-for-twice-a-week-until-a-person-answers.md)
 * amends it, in main.
 *
 * ## The rule
 *
 * The first request comes no sooner than 3 days after install and after two sessions. Each later one comes at least
 * three and a half days after the last, with no limit on how many. Three things end them for good: the person says they
 * have reviewed, says they posted the review the Store was opened for, or turns the requests off.
 *
 * **Opening the Store is not a review.** It is recorded as what it is, and the next request asks whether one was posted.
 *
 * ## What is recorded, and what is NOT
 *
 * `installDate` (the first run this record saw), `sessions`, `lastPromptAt`, `promptCount`, `storeOpenedAt`,
 * `reviewedAt`. **The opt-out is not here**: the Settings switch is its one home, read through `enabled`, and *Don't ask
 * again* writes that switch. A copy in this record would be a second writer of one choice (B3).
 *
 * *"The Store cannot be queried for review status"* (E3), so `reviewedAt` means *this person said so*. A record an older
 * build wrote also holds it for a Store that only opened; nothing in it tells the two apart, so both are left alone.
 */

/** The first request waits this long after install. */
export const FIRST_REQUEST_DAYS = 3;
/** Real use first — this many sessions, the one running included. */
export const MIN_SESSIONS = 2;
/** Each later request waits at least this long after the last one, or after the answer that restarted the clock. */
export const REQUEST_GAP_DAYS = 3.5;

/** The record's file name inside `userData`. */
export const ENGAGEMENT_FILE = 'engagement.json';

const DAY_MS = 86_400_000;

/** What the handlers need. */
export interface Engagement {
  /**
   * Which question to ask now. Anything but `nothing` is recorded as a request shown, since the window shows it on this
   * answer. A question shown in this run and not yet answered is given again, uncounted: the window's renderer may have
   * reloaded itself under it (ADR-0252).
   */
  asks(): ReviewQuestion;
  /** The person said they have reviewed: never ask again. */
  reviewed(): void;
  /** The Store opened: the next request, a gap from now, asks whether a review was posted. */
  storeOpened(): void;
  /** The Store did not open: the request has been answered, and nothing else is known. */
  storeNotOpened(): void;
  /** The person said *Later*: the gap starts again from now. */
  later(): void;
}

/** What the two channels need: which question is due, and what an answer does. */
export interface ReviewPrompt {
  asks(): ReviewQuestion;
  /** Records the answer; for *rate*, opens the Store's review page and answers whether it opened. */
  answer(action: 'rate' | 'reviewed' | 'later'): Promise<boolean>;
}

/**
 * The prompt over the record and the one way this build opens the Store's review page.
 *
 * **Rate records the Store only when the page opened.** A build with no address, or a platform that refused, sent the
 * person nowhere, and asking them later whether they posted a review would be asking about a page they never saw.
 */
export function reviewPrompt(engagement: Engagement, openReview: () => Promise<boolean>): ReviewPrompt {
  return {
    asks: () => engagement.asks(),
    answer: async (action) => {
      if (action === 'later') {
        engagement.later();
        return false;
      }
      if (action === 'reviewed') {
        engagement.reviewed();
        return false;
      }
      const opened = await openReview();
      if (opened) engagement.storeOpened();
      else engagement.storeNotOpened();
      return opened;
    },
  };
}

/** A prompt that asks nothing and opens nothing: a graph with no engagement record — every unit test's. */
export const NO_REVIEW_PROMPT: ReviewPrompt = {
  asks: () => 'nothing',
  answer: () => Promise.resolve(false),
};

/**
 * The engagement record over a JSON document, counting this launch as a session.
 *
 * @param file the document, from `createJsonFile`, for `SettingsSurface`'s reason
 * @param deps `now`, injected so a case can move the clock; `enabled`, the Settings switch's value
 */
export function createEngagement(
  file: SettingsSurface,
  deps: { readonly now: () => Date; readonly enabled: () => boolean },
): Engagement {
  const stored = file.read();
  const at = (key: string): number | null => {
    const value = stored[key];
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  };
  const count = (key: string): number => {
    const value = stored[key];
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
  };
  // A RECORD NOBODY WROTE starts today: the first run this build saw is the honest install date it has.
  const state = {
    installDate: at('installDate') ?? deps.now().getTime(),
    sessions: count('sessions') + 1,
    lastPromptAt: at('lastPromptAt'),
    promptCount: count('promptCount'),
    storeOpenedAt: at('storeOpenedAt'),
    reviewedAt: at('reviewedAt'),
  };
  const persist = (): void => {
    file.write({ ...state });
  };
  // THIS LAUNCH IS A SESSION, counted as the record is read, so two launches are two whatever else happens.
  persist();

  /** The question this run has shown and nobody has answered. Not in the record: a new run starts by the schedule. */
  let shown: ReviewQuestion = 'nothing';

  const daysSince = (then: number): number => (deps.now().getTime() - then) / DAY_MS;

  /** The question the schedule allows now. The first-request rule is the invitation's alone: a Store visit is real use. */
  const scheduled = (): ReviewQuestion => {
    if (state.lastPromptAt !== null && daysSince(state.lastPromptAt) < REQUEST_GAP_DAYS) return 'nothing';
    if (state.storeOpenedAt !== null) return 'posted';
    if (state.sessions < MIN_SESSIONS || daysSince(state.installDate) < FIRST_REQUEST_DAYS) return 'nothing';
    return 'review';
  };

  return {
    asks: () => {
      if (!deps.enabled() || state.reviewedAt !== null) {
        shown = 'nothing';
        return shown;
      }
      if (shown !== 'nothing') return shown;
      shown = scheduled();
      if (shown === 'nothing') return shown;
      state.lastPromptAt = deps.now().getTime();
      state.promptCount += 1;
      persist();
      return shown;
    },
    reviewed: () => {
      shown = 'nothing';
      state.reviewedAt = deps.now().getTime();
      persist();
    },
    storeOpened: () => {
      shown = 'nothing';
      const now = deps.now().getTime();
      state.storeOpenedAt = now;
      state.lastPromptAt = now;
      persist();
    },
    storeNotOpened: () => {
      shown = 'nothing';
    },
    later: () => {
      shown = 'nothing';
      state.lastPromptAt = deps.now().getTime();
      persist();
    },
  };
}
