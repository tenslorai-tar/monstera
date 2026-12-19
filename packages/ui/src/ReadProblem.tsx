import { useLingui } from '@lingui/react';
import type { MessageKey } from '@monstera/shared';
import type { ReactElement } from 'react';

import { PROBLEM_REFERENCE_LABEL, VIEW_PROBLEM_RETRY } from './messages/en.js';

/**
 * A read of Monstera's own that did not answer, said where its result would have been, with the way to ask again.
 *
 * **The sentence never blames the document.** What fails here is Monstera's reading of it — an engine that ended, an
 * answer this build refused — and the same read asked again usually works. A document or a page that truly cannot be read
 * is said by the surface that knows it, in its own words.
 */
export function ReadProblem({
  message,
  onRetry,
  className,
  reference,
}: {
  readonly message: MessageKey;
  readonly onRetry: () => void;
  readonly className?: string;
  /** The incident the failure was recorded under, where there is one: what a person can quote. */
  readonly reference?: string | undefined;
}): ReactElement {
  const { _ } = useLingui();
  return (
    <p className={className} role="status">
      {_(message)}{' '}
      <button className="m-text-edit__promote" onClick={onRetry} type="button">
        {_(VIEW_PROBLEM_RETRY)}
      </button>
      {reference === undefined ? null : ` ${_(PROBLEM_REFERENCE_LABEL)}: ${reference}`}
    </p>
  );
}
