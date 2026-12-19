import { type ContractHandlers, SERVICE_PROBLEM_OF } from '@monstera/contract';
import { DocumentBusyError, DocumentNotOpenError, ProtectionNotReproducible, StaleTargetError } from '@monstera/kernel';
import { err, ok } from '@monstera/shared';

import {
  CommandLoopedError,
  type DocumentCommands,
  DocumentPoisonedError,
  SignaturesWouldBreakError,
  CertifiedChangeError,
  serviceReasonOf,
} from './documentCommands.js';
import { editRefusalOf } from './editRefusals.js';
import { outOfMemoryOf } from './outOfMemory.js';
import type { MintCommand } from './watermarkPicture.js';

/**
 * The first IPC handler, and the first code in this repository that answers
 * ADR-0009 §9 with something other than a promise to.
 *
 * ## What "sanitised" means here, stated because the trigger does not say it
 *
 * `kernel-error-path-sanitisation` fires on *"a handler reached
 * `DocumentService`"*, not on *"and its errors were sanitised"*. Satisfying it
 * means what this function does: return the §9 failure type. It does not mean
 * making the line go away.
 *
 * And the trap that trigger's own text names is worth repeating at the call
 * site, because this is where someone stands when they meet it: the mechanism
 * **looks finished**. `wrapHandler` already converts throws in one place, so a
 * developer arriving here finds an error boundary built and concludes the work
 * is done. It was not the conversion that was missing — it was that the thing
 * being converted carried `message`, `stack` and a recursed `cause`, and a
 * rethrown `EPERM` reads `EPERM: operation not permitted, stat '<absolute
 * path>'`.
 *
 * ## Three kinds of thing can go wrong and only two of them are outcomes
 *
 * - **A named outcome** — the document closed while this was in flight, its
 *   lane is saturated, or the supervisor has stopped rebuilding its engine
 *   session — becomes a declared code. Matched on the **class**, never
 *   on the message: wording changes silently, and the failure direction is an
 *   ordinary outcome reported to a user as an unexplained internal error.
 * - **Everything else is a defect** and is rethrown untouched. That is not
 *   laziness about error handling; it is the whole design. `wrapHandler` records
 *   the full diagnostic main-side — where the path is already known and
 *   discloses nothing — and hands the renderer `internal` plus the id of the log
 *   entry. Catching here to build a message would put the path back on the wire.
 *
 * Nothing in this file constructs an error message, and that is the property to
 * preserve. There is no free-text field in what it returns, so there is no
 * sanitiser that has to be right every time (B5).
 */
export function executeCommandHandler(
  commands: DocumentCommands,
  /** Puts a picked picture's bytes where the renderer sent its handle (ADR-0300); every other command passes through. */
  mint: MintCommand,
): ContractHandlers['document.execute'] {
  return async ({ docId, command: sent, breakSignatures, joinsStep }) => {
    try {
      const command = await mint(sent);
      // TWO SCALARS CROSS, and `Executed` still does not. An entry holds an
      // inverse or a checkpoint — a whole byte image — so what the bus produced
      // never leaves main. The version says the renderer's view is stale and the
      // byte length is what it rebuilds that view against, both the same size
      // for any document.
      const applied = await commands.execute(docId, command, {
        breakSignatures: breakSignatures === true,
        ...(joinsStep === undefined ? {} : { joinsStep }),
      });
      return ok(applied);
    } catch (thrown) {
      // A QUESTION FOR THE PERSON, not a fault (ADR-0149): the edit would break a signed document's signatures and
      // nothing changed. The count stays main-side; the dispatcher asks and sends the command again, or a copy.
      if (thrown instanceof SignaturesWouldBreakError) return err({ code: 'breaks-signatures' });
      // A CERTIFIED DOCUMENT'S LOCK (ADR-0291): nothing changed; the level and the certifier go to the person.
      if (thrown instanceof CertifiedChangeError) {
        return err({ code: 'certified', detail: { level: thrown.certification.level, signer: thrown.certification.signer } });
      }
      if (thrown instanceof DocumentNotOpenError) return err({ code: 'document-not-open' });
      if (thrown instanceof DocumentBusyError) return err({ code: 'document-busy' });
      // A COMMAND THE ENGINE WAS STOPPED ON THREE TIMES (ADR-0221): the document is open and intact, and the one thing
      // wrong is this action. Said by name, so the person is not left with an incident id for a working document.
      if (thrown instanceof CommandLoopedError) return err({ code: 'command-looped', detail: { command: thrown.command } });
      // A PROTECTED DOCUMENT WHOSE OPENING PASSWORD IS NOT KNOWN (ADR-0220): refused before any work, so nothing changed,
      // and the sentence says what to do. Matched on the class, which crossed the pipe under its own code.
      if (thrown instanceof ProtectionNotReproducible) return err({ code: 'protection-not-reproducible' });
      // A DECISION, not an inconsistency. The supervisor bounded a rebuild loop
      // and refused; reporting that as `internal` would hand the renderer an
      // unexplained defect for the one failure it can actually explain to a
      // user. The count in the message stays main-side with everything else.
      if (thrown instanceof DocumentPoisonedError) return err({ code: 'document-poisoned' });
      // A RACE, and the one refusal here the user can act on themselves
      // (ADR-0041 Decision 2). The renderer named a row of an answer the
      // document has moved past — an undo, or another surface's command,
      // between the read and the click. Reporting it as `internal` would tell
      // someone to quote an incident id for a document that is intact and a
      // list that has already refreshed.
      //
      // The two versions stay main-side with every other diagnostic. What the
      // renderer needs is that nothing changed and the list it is holding is
      // old, and neither number helps it say that.
      if (thrown instanceof StaleTargetError) return err({ code: 'stale-target' });
      // AN EDIT THE ENGINE REFUSED, or one this installation cannot make, each the person's to act on and none a
      // defect: `editRefusalOf` is the one rule, shared with the copy route (ADR-0169). The document is what it was.
      const refusal = editRefusalOf(thrown);
      if (refusal !== undefined) return err(refusal);
      // A SERVICE'S ANSWER, from a region recognition's pre-read — an Anthropic account out of
      // credit, a key the service refused, a service that is down. Each is the reader's to act
      // on, and `internal` would send them to an incident log for an application working as
      // built. The service's own sentence stays main-side; the code says which kind it was.
      const service = serviceReasonOf(thrown);
      if (service !== undefined) return err({ code: SERVICE_PROBLEM_OF[service] });
      // AN ENGINE HOST KILLED AT ITS MEMORY BUDGET during this command (ADR-0253): proven by main's own sampler, with the
      // computer's figures. Every other host ending falls through to `internal`, as it did.
      const memory = outOfMemoryOf(thrown);
      if (memory !== undefined) return err(memory);
      throw thrown;
    }
  };
}
