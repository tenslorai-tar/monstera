import type { ContractClient } from '@monstera/contract';
import type { DocId } from '@monstera/shared';

import { OPEN_PROBLEM_DIALOG_ID } from '../dialogs/openProblem.js';
import { READ_ONLY_FILE_DIALOG_ID, READ_ONLY_FILE_RESULT } from '../dialogs/readOnlyFile.js';
import { SAVE_PROBLEM_DIALOG_ID } from '../dialogs/saveProblem.js';
import { copyProblemOf } from './copyProblem.js';
import { askAppendRefused, reportProblem, sayTooDeep } from './documentCommands.js';
import type { ShowToast } from '../toasts.js';
import type { OpenedDocument } from './importMarkdown.js';

/**
 * Says, as a document a person opened appears, that its file cannot be saved over — read-only, or held by another
 * program — and offers a copy to work on (cloud-4 7b). Said before any edit, because the first Save is too late: by
 * then there are changes with nowhere to go.
 *
 * ## The copy OPENS, because Save a copy alone would not help here
 *
 * *Save a copy…* writes the document as it is and leaves it where it was, by design. Pressed at open, that would copy
 * the unchanged file while the person went on editing the one that cannot be saved. So the offer writes the copy and
 * opens it, and the edits made from there have a file to go to. The original stays open as it was; closing it is the
 * person's.
 *
 * ## Asked of the file, never decided from it
 *
 * Main answers what the file is now; nothing is kept. A save still tries the file itself, so a person who clears the
 * read-only box saves as usual.
 */
export async function sayWhenUnwritable(
  deps: {
    readonly client: ContractClient;
    readonly ask: (id: string, props: unknown) => Promise<unknown>;
    /** The copy, opened as a tab — the same callback every open takes. */
    readonly onOpened: (opened: OpenedDocument) => void;
    /** Where a copy without bookmarks, written when the document is too deep to save, is confirmed. */
    readonly toast: ShowToast;
  },
  docId: DocId,
): Promise<void> {
  const answer = await deps.client['document.fileAccess']({ docId });
  // NO ANSWER IS NO SENTENCE, whichever way it failed: a document closed first says nothing about its file, and a read of
  // Monstera's that went wrong is recorded by main and asked again by the next save, which tries the file itself. A window
  // over a document that has just opened well would blame it for a question the person never asked.
  if (!answer.ok) return;
  const { access } = answer.value;
  // `writable` needs no sentence, and `absent` is the next save's to say, which names it.
  if (access !== 'read-only' && access !== 'held') return;

  // A DISMISSAL ANSWERS NOTHING the schema accepts, and keeps reading this file (ADR-0038).
  const chosen = READ_ONLY_FILE_RESULT.safeParse(await deps.ask(READ_ONLY_FILE_DIALOG_ID, { access }));
  if (!chosen.success) return;

  await workOnCopy(deps, docId, false);
}

/**
 * Writes the copy to work on and opens it, saying any outcome but `opened`. `whole` where the person chose a whole copy
 * past an append the file could not take (ADR-0291 question 4), asked once: a whole copy appends nothing.
 */
async function workOnCopy(deps: Parameters<typeof sayWhenUnwritable>[0], docId: DocId, whole: boolean): Promise<void> {
  const copied = await deps.client['document.workOnCopy']({ docId, ...(whole ? { whole: true as const } : {}) });
  if (!copied.ok) {
    reportProblem(deps, copied.error);
    return;
  }
  const outcome = copied.value;
  switch (outcome.kind) {
    case 'opened':
      deps.onOpened({ docId: outcome.docId, version: outcome.version, byteLength: outcome.byteLength, name: outcome.name });
      return;
    // A person changing their mind.
    case 'cancelled':
      return;
    // THE COPY WAS NOT WRITTEN, said as Save a copy says it.
    case 'destination-contested':
    case 'onto-source':
    case 'write-failed':
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, { outcome: copyProblemOf(outcome.kind) });
      return;
    case 'too-deep':
      await sayTooDeep(deps, docId, outcome.bookmarks);
      return;
    // A SIGNED DOCUMENT'S COPY THAT COULD NOT TAKE THE APPEND (ADR-0291 question 4): a whole copy is offered, once.
    case 'append-refused':
      if (!whole && (await askAppendRefused(deps, docId, true)) === 'copy') await workOnCopy(deps, docId, true);
      return;
    // WRITTEN AND NOT OPENED, said as any open says it: the copy is where the person put it.
    case 'absent':
    case 'at-capacity':
    case 'busy':
    case 'denied':
      void deps.ask(OPEN_PROBLEM_DIALOG_ID, { reason: outcome.kind });
      return;
  }
}
