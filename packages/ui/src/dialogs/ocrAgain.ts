import { lazy } from 'react';
import { z } from 'zod';

import { OCR_AGAIN_TITLE } from '../messages/en.js';
import { declareDialog } from '../registries/dialogs.js';

/** The id *All pages* opens when some of them already carry the text Monstera's own recognition wrote. */
export const OCR_AGAIN_DIALOG_ID = 'dialog.ocr-again';

/** Read every scanned page again, or only those with no recognised text yet. Cancelling is the dismissal: nothing is read. */
export const OCR_AGAIN_RESULT = z.enum(['again', 'new']);

export type OcrAgainAnswer = z.infer<typeof OCR_AGAIN_RESULT>;

/**
 * Asked before a recognition of every page reads pages Monstera has read already
 * ([ADR-0301](../../../../docs/DECISIONS/0301-a-recognised-right-to-left-line-states-its-words-and-a-page-monstera-recognised-can-be-read-again.md)
 * Decision 4). Such a page can always be read again, and the new reading replaces the old one; doing it to four hundred
 * pages unasked is an hour nobody chose, and passing over them unasked left a person no way to put a bad reading right.
 */
export const OCR_AGAIN_DIALOG = declareDialog({
  id: OCR_AGAIN_DIALOG_ID,
  title: OCR_AGAIN_TITLE,
  props: z
    .object({
      /** How many pages Monstera has recognised already. */
      recognised: z.number().int().positive(),
      /** How many scanned pages carry no recognised text yet. */
      fresh: z.number().int().nonnegative(),
      /** Whether an earlier version wrote Hebrew or Arabic backwards on one of them, which is a reason to read again. */
      earlier: z.boolean(),
    })
    .strict(),
  result: OCR_AGAIN_RESULT,
  component: lazy(() => import('./OcrAgainBody.js')),
});
