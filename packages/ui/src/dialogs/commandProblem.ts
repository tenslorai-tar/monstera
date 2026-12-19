import { FAILURE_DETAIL_SCHEMAS, SERVICE_PROBLEMS } from '@monstera/contract';
import { lazy } from 'react';
import { z } from 'zod';

import { PROBLEM_TITLE } from '../messages/en.js';
import { declareDialog } from '../registries/dialogs.js';

/** The id a command opens when its answer is a failure. */
export const COMMAND_PROBLEM_DIALOG_ID = 'dialog.command-problem';

/**
 * What the user is told when a command was refused.
 *
 * ## The mapping from a code to a sentence, which is what was owed
 *
 * ADR-0009 §9's whole design is that a failure crossing to the renderer carries
 * a **code** and never a diagnostic — no message, no stack, no path. That is
 * only half a mechanism: a code nothing renders is a refusal the user meets as
 * a control that did nothing. The renderer's code → key mapping is the other
 * half, and it was owed from the day the first handler returned one.
 *
 * Every code here leaves the document exactly as it was, which is why the title
 * describes the operation rather than the state.
 *
 * ## `internal` carries its incident id, and only its id
 *
 * The diagnostic stays main-side. What crosses is an opaque reference, and
 * showing it is what makes it useful — a user can quote it and it names the log
 * entry that holds the real text. A dialog that swallowed it would leave the id
 * minted for nobody.
 *
 * The pair is `z.discriminatedUnion` rather than an optional field, so
 * `{code: 'document-busy', incident: '…'}` is unrepresentable: an id exists only
 * for the one code the boundary mints it for (B5).
 *
 * ## Invariant 18 clause (i)'s "tell the user"
 *
 * `document-poisoned` is the code that clause exists for. The supervisor has
 * stopped rebuilding, the command log and the canonical bytes are intact, and
 * refusing is what STRANDS the work rather than destroying it — so the sentence
 * has to say the changes are still there before it says anything else. A message
 * that only reported a failure would invite the user to close the window, which
 * is the single action that loses them.
 */
export const COMMAND_PROBLEM_DIALOG = declareDialog({
  id: COMMAND_PROBLEM_DIALOG_ID,
  title: PROBLEM_TITLE,
  informs: 'message',
  // `.strict()` ON EVERY MEMBER, and the case that asked for it is the reason
  // this comment exists. Without it zod STRIPS an unknown key rather than
  // refusing it, so `{code: 'document-busy', incident: '…'}` parsed cleanly and
  // the paragraph above — *an id exists only for the one code the boundary mints
  // it for* — was a claim the schema did not make. A union of literals looks
  // exhaustive and is not: what it closes is the set of codes, not the set of
  // fields beside them.
  props: z.discriminatedUnion('code', [
    z.object({ code: z.literal('document-not-open') }).strict(),
    z.object({ code: z.literal('document-busy') }).strict(),
    z.object({ code: z.literal('document-poisoned') }).strict(),
    // AN ACTION THE ENGINE WAS STOPPED ON THREE TIMES (ADR-0221): the document is open and its changes are kept; the
    // sentence says so, and the action is the reference.
    z.object({ code: z.literal('command-looped'), detail: FAILURE_DETAIL_SCHEMAS['command-looped'] }).strict(),
    // A PROTECTED DOCUMENT OPENED WITH ITS OWNER PASSWORD ALONE (ADR-0220): a change cannot be written protected as it was
    // without the password people open it with. Nothing was changed; the sentence says what to do.
    z.object({ code: z.literal('protection-not-reproducible') }).strict(),
    // A PICTURE CHOSEN FOR A WATERMARK THAT COULD NOT BE READ when it was added (ADR-0300): nothing was changed.
    z.object({ code: z.literal('picture-unreadable') }).strict(),
    z.object({ code: z.literal('stale-target') }).strict(),
    z.object({ code: z.literal('engine-unavailable') }).strict(),
    // A PAGE THE EDITING ENGINE REFUSED TO READ: the page's own failure, said by Edit text on the page and here for a
    // replacement that reads the same blocks.
    z.object({ code: z.literal('page-unreadable') }).strict(),
    z.object({ code: z.literal('raster-too-large') }).strict(),
    // A COPY OF MARKS THIS BUILD DOES NOT EXCHANGE — an image stamp, or a subtype it cannot name.
    // Said rather than swallowed, because a Copy that did nothing looks like one that worked
    // until the paste finds an empty clipboard.
    z.object({ code: z.literal('not-copyable') }).strict(),
    // A COMMENT LONGER THAN AN EDIT CAN WRITE BACK (`MAX_ANNOTATION_TEXT`), from another application: the editor does
    // not open on a slice of it, because saving the slice would cut the rest.
    z.object({ code: z.literal('comment-too-long') }).strict(),
    // AN IN-PLACE EDIT THE PAGE'S FONT CANNOT CARRY (ADR-0096). The editor says it beside the
    // words; this is the sentence for any other surface that writes a block. It names the characters
    // (ADR-0169), so the props take the contract's one schema for them.
    z.object({ code: z.literal('text-not-writable'), detail: FAILURE_DETAIL_SCHEMAS['text-not-writable'] }).strict(),
    // ONE OCCURRENCE NO SINGLE TEXT OBJECT HOLDS AT ITS POINT (ADR-0156): the spelling review says it beside the word;
    // this is the sentence for any other surface that sends `replaceTextAt`.
    z.object({ code: z.literal('text-not-in-place') }).strict(),
    // A REPLACEMENT THAT MATCHED NOTHING A TEXT OBJECT HOLDS, OR CHANGED NOTHING (ADR-0169 Decision 6): no new version.
    z.object({ code: z.literal('nothing-to-replace') }).strict(),
    // A REPLACEMENT THAT WOULD MOVE THE TEXT AFTER IT ON ITS LINE (`replaceLineRule.ts`): nothing written, no new version.
    z.object({ code: z.literal('replace-moves-line') }).strict(),
    // A BLOCK EDIT WHOSE BLOCKS ALREADY SAY ITS WORDS (ADR-0260): nothing written, no new version, the editor closed.
    z.object({ code: z.literal('text-unchanged') }).strict(),
    // AN EDIT PDFIUM REFUSED (ADR-0169): the sentence is the step's, and the step and PDFium's number are the reference,
    // where `internal` shows its incident id.
    z.object({ code: z.literal('edit-refused'), detail: FAILURE_DETAIL_SCHEMAS['edit-refused'] }).strict(),
    // A CHANGE TO A FORM FIELD THAT COULD NOT BE MADE (ADR-0193): the sentence is the reason's.
    z.object({ code: z.literal('field-edit-refused'), detail: FAILURE_DETAIL_SCHEMAS['field-edit-refused'] }).strict(),
    // A CERTIFIED DOCUMENT'S LOCK (ADR-0291), for a surface that has no copy to offer; the one dispatcher asks its own
    // window instead. The sentence is the level's, and the certifier is the reference.
    z.object({ code: z.literal('certified'), detail: FAILURE_DETAIL_SCHEMAS.certified }).strict(),
    // A COPY MADE FOR AN EDIT OF A SIGNED DOCUMENT (ADR-0149) that was written and could not be opened: gone before
    // the open, no free disk space to hold it in (ADR-0165), or its read refused — another program holding it, or no
    // permission. The file is where the person put it, without the edit.
    z.object({ code: z.literal('copy-absent') }).strict(),
    z.object({ code: z.literal('copy-at-capacity') }).strict(),
    z.object({ code: z.literal('copy-busy') }).strict(),
    z.object({ code: z.literal('copy-denied') }).strict(),
    // A SERVICE'S ANSWER to a region recognition — `SERVICE_PROBLEMS` in the contract.
    z.object({ code: z.enum(SERVICE_PROBLEMS) }).strict(),
    z.object({ code: z.literal('internal'), incident: z.string().min(1) }).strict(),
  ]),
  component: lazy(() => import('./CommandProblemBody.js')),
});
