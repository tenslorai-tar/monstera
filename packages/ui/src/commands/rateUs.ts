import type { ContractClient } from '@monstera/contract';

import { RATE_US_DIALOG_ID, type RateUsAnswer } from '../dialogs/rateUs.js';
import { RATE_US_COMMAND_TITLE, REVIEW_STORE_NOT_OPENED } from '../messages/en.js';
import { type UiCommand, VISIBLE } from '../registries/commands.js';
import type { ShowToast } from '../toasts.js';

/**
 * Opens the Store's review page, and says so when it did not open.
 *
 * **The one way this window asks for a rating**, taken by *Rate Us* and by the prompt's *Rate now* alike, so
 * the two cannot disagree about what a failure looks like (B3a). A press that opens nothing and says nothing
 * is the display-only defect, and each of three things means the page is not on screen: the call rejected,
 * main refused it, or main answered that it opened nothing.
 *
 * @returns whether the page opened
 */
export async function rateOnStore(client: ContractClient, toast: ShowToast): Promise<boolean> {
  const answer = await client['app.review']({ action: 'rate' }).catch(() => undefined);
  const opened = answer !== undefined && answer.ok && answer.value.opened;
  if (!opened) toast('problem', REVIEW_STORE_NOT_OPENED);
  return opened;
}

/**
 * *Rate Us* — the violet button beside *Donate* at the centre of the menu row (v5-01 and v5-02 drew both in the
 * title bar; the owner moved them on 2026-09-27, ADR-0113).
 *
 * **It opens a dialog first, never the Store** (the owner's order, 2026-10-07): the dialog thanks the person and says
 * where *Go to Microsoft Store* sends them, and *Not now* — or dismissing it — leaves everything as it was, the Donate
 * command's rule. Only `open` goes on.
 *
 * **Through `app.review`, the review note's own channel**, so a Store opened from here and one opened from the note are
 * the same fact in main's record (ADR-0299): the next request, days later, asks whether a review was posted. Main opens
 * the Store's review page (the Store application's in a Store build, the web listing otherwise); the page names no
 * address. `onOpened` tells the window, whose note is answered by it.
 */
export function rateUsCommand(deps: {
  readonly client: ContractClient;
  readonly toast: ShowToast;
  readonly onOpened: () => void;
  readonly ask: (id: string, props: unknown) => Promise<unknown>;
}): UiCommand {
  return {
    id: 'app.rate',
    // THE STORE OPENS on the review; only a Store that did not open is said.
    feedback: VISIBLE,
    icon: 'Star',
    title: RATE_US_COMMAND_TITLE,
    placements: [
      { surface: 'menu-bar-commands', tone: 'violet', order: 2 },
      { surface: 'menu-bar', menu: 'help', group: 1, order: 20 },
    ],
    run: async (): Promise<void> => {
      const answer = (await deps.ask(RATE_US_DIALOG_ID, {})) as RateUsAnswer | undefined;
      // `later` AND DISMISSAL ARE ONE ANSWER: anything but `open` records nothing and opens nothing.
      if (answer !== 'open') return;
      if (await rateOnStore(deps.client, deps.toast)) deps.onOpened();
    },
  };
}
