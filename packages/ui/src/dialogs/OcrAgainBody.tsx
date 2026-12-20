import { useLingui } from '@lingui/react';
import type { ReactElement } from 'react';

import { OCR_AGAIN_ALL, OCR_AGAIN_EARLIER, OCR_AGAIN_EXPLAINS, OCR_AGAIN_FRESH, OCR_AGAIN_NEW } from '../messages/en.js';
import { Button } from '../primitives/Button.js';
import { DialogFooter } from '../primitives/Dialog.js';
import type { DialogAnswering } from '../registries/dialogs.js';
import type { OcrAgainAnswer } from './ocrAgain.js';

/**
 * How many pages are recognised already, and the two ways on.
 *
 * **Only the new pages is primary where there are any**: it is the shorter and changes no reading a person may have
 * checked. Where every page has been read, reading again is the one thing left to do and the one button.
 *
 * A default export because `declareDialog` takes a `lazy()` component.
 */
export default function OcrAgainBody({
  recognised,
  fresh,
  earlier,
  resolve,
}: { readonly recognised: number; readonly fresh: number; readonly earlier: boolean } & DialogAnswering<OcrAgainAnswer>): ReactElement {
  const { _ } = useLingui();
  return (
    <div className="m-sign-again">
      <p>{_(OCR_AGAIN_EXPLAINS, { count: recognised })}</p>
      {fresh > 0 ? <p>{_(OCR_AGAIN_FRESH, { count: fresh })}</p> : null}
      {earlier ? <p>{_(OCR_AGAIN_EARLIER)}</p> : null}
      <DialogFooter>
        <Button
          label={OCR_AGAIN_ALL}
          variant={fresh > 0 ? 'default' : 'primary'}
          onClick={() => {
            resolve('again');
          }}
        />
        {fresh > 0 ? (
          <Button
            label={OCR_AGAIN_NEW}
            variant="primary"
            onClick={() => {
              resolve('new');
            }}
          />
        ) : null}
      </DialogFooter>
    </div>
  );
}
