import { MAX_SIGNATURE_FIELD, MAX_SIGNATURES } from '@monstera/contract';
import { lazy } from 'react';
import { z } from 'zod';

import { SIGNATURES_TITLE } from '../messages/en.js';
import { declareDialog } from '../registries/dialogs.js';

/** The id the Protect ribbon's verification command opens. */
export const SIGNATURES_DIALOG_ID = 'dialog.signatures';

/**
 * What a document's signatures say, shown to a person.
 *
 * ## It answers ONE THING
 *
 * What a person mostly does here is decide whether to trust the document, and
 * that is a judgement rather than a command. The one thing it answers, since
 * ADR-0291 Decision 7, is which signature's signed version to save as a copy,
 * offered where the file holds more than that signature signed.
 *
 * ## The props are the channel's answer, restated
 *
 * A dialog's props go through a zod schema, so the shape is declared again
 * rather than imported — the one copy this build keeps, for `declareDialog`'s
 * own reason: props are validated at the open call, and a schema that deferred
 * to another module's would be a validation with nothing to validate against.
 */
const shownSignatureSchema = z.object({
  signer: z.string().max(MAX_SIGNATURE_FIELD),
  organisation: z.string().max(MAX_SIGNATURE_FIELD),
  reason: z.string().max(MAX_SIGNATURE_FIELD),
  location: z.string().max(MAX_SIGNATURE_FIELD),
  notBefore: z.string().max(MAX_SIGNATURE_FIELD),
  notAfter: z.string().max(MAX_SIGNATURE_FIELD),
  coversDocument: z.boolean(),
  coversWholeFile: z.boolean(),
  signedThrough: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
});

/** Where a signature's signed bytes end, which names its signed version. */
const signedThroughSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);

/**
 * The one answer: *Save this signed version…* for the signature whose signed bytes end at `signedThrough`
 * (ADR-0291 Decision 7). Closing the window answers nothing, which is reading it.
 */
export const SIGNATURES_RESULT = z.object({ signedThrough: signedThroughSchema }).strict();

/**
 * The window's one report: it is SHOWN, so the opener may now check each signed version and reply with the ones that
 * verify (ADR-0158). The checks start after the window opens, never before it, so it opens as fast as it did.
 */
export const SIGNATURES_SHOWN = z.object({ shown: z.literal(true) }).strict();

/**
 * One row of the signature list, as the body renders it.
 *
 * **Named from the schema rather than from the entry**, because the entry's
 * type is inferred from its own `props` and a type reaching back into it is a
 * circular reference the compiler refuses. The schema is the thing both take.
 */
export type ShownSignature = z.infer<typeof shownSignatureSchema>;

export const SIGNATURES_DIALOG = declareDialog({
  id: SIGNATURES_DIALOG_ID,
  title: SIGNATURES_TITLE,
  props: z.object({
    signatures: z.array(shownSignatureSchema).max(MAX_SIGNATURES),
    /** Whether a signature was there and could not be read. */
    unreadable: z.boolean(),
    /** Whether another program changed the file on disk while it is open here, so this describes what was opened. */
    fileChanged: z.boolean(),
    /**
     * Where each signature ends that has been checked against the file, whatever the check found. A signature that does
     * not verify over the document as it is open may still be whole in the file (a long tail after it makes the document
     * one the engine rebuilds), so until its check has answered the window says it is checking and never *changed*.
     */
    checked: z.array(signedThroughSchema).max(MAX_SIGNATURES),
    /**
     * Where each signature ends whose signed version main checked and found (ADR-0291 Decision 7): only these offer *Save
     * this signed version…*. Empty when the window opens; the opener's replies fill it as each check passes.
     */
    verified: z.array(signedThroughSchema).max(MAX_SIGNATURES),
  }),
  // IT ANSWERS ONE THING since ADR-0291 Decision 7: which signed version to save. Everything else it shows is read. And
  // it REPORTS one, that it is shown, which is when the checks behind that answer start.
  result: z.union([SIGNATURES_RESULT, SIGNATURES_SHOWN]),
  component: lazy(() => import('./SignaturesBody.js')),
});
