import { useLingui } from '@lingui/react';
import type { ContractClient, ReviewQuestion } from '@monstera/contract';
import { type ReactElement, useEffect, useId, useRef, useState } from 'react';

import { rateOnStore } from '../commands/rateUs.js';
import {
  REVIEW_POSTED_AGAIN,
  REVIEW_POSTED_MESSAGE,
  REVIEW_POSTED_YES,
  REVIEW_PROMPT_LATER,
  REVIEW_PROMPT_MESSAGE,
  REVIEW_PROMPT_NEVER,
  REVIEW_PROMPT_RATE,
  REVIEW_PROMPT_REVIEWED,
  REVIEW_THANKS,
} from '../messages/en.js';
import { Button } from '../primitives/Button.js';
import { REVIEW_PROMPTS_SETTING } from '../settings/privacy.js';
import type { SettingsStore } from '../settingsStore.js';
import type { ShowToast } from '../toasts.js';
import { ASK_MAIN_MS, MOMENT_CHECK_MS, isCalm } from './reviewMoment.js';
import { isTypingField } from './shortcuts.js';

/**
 * The note that asks for a Store review (ADR-0299, over the founding record's E3).
 *
 * ## Main decides which question is due, this window decides when
 *
 * Main's engagement record keeps the schedule, and a question it answers is already counted as shown. So this asks it
 * only at a calm moment (`reviewMoment.ts`), looks again while the window runs, and draws what it is told; a second
 * opinion here about whether a request is due would be B3a's shape. An answer that arrives when the moment has passed is
 * held back rather than drawn: main gives the same request again, uncounted, at the next calm one.
 *
 * ## Not a toast and not a dialog
 *
 * A toast times out, and `Toast.tsx` says what that means: a message that vanishes cannot hold a choice. A dialog is
 * modal, which E3 forbids. So this is a region at the foot of the window that stays until it is answered, takes no focus
 * when it arrives, and traps nothing. There is no ×: *Later* is the answer that means it.
 *
 * ## Two questions, one region
 *
 * The invitation, and — at the request after the Store was opened for this person — whether they posted a review.
 * *Don't ask again* is on both, and turns off the Settings switch through this window's settings store, which is that
 * value's one writer.
 */
export function ReviewPrompt({
  client,
  settings,
  toast,
  busy,
  storeOpens,
}: {
  readonly client: ContractClient;
  readonly settings: SettingsStore;
  /** Thanks the person, and says when the Store did not open. */
  readonly toast: ShowToast;
  /** Whether the window is in the middle of something: a dialog, the palette, a close, or a tool that writes. */
  readonly busy: boolean;
  /** How many times *Rate Us* has opened the Store: a note on screen when it does has been answered, and goes. */
  readonly storeOpens: number;
}): ReactElement | null {
  const { _ } = useLingui();
  const [shown, setShown] = useState<{ readonly asks: ReviewQuestion; readonly storeOpens: number } | undefined>(undefined);
  const message = useId();
  // READ BY THE TIMER, which is set once: the values of the moment it fires, never of the render that set it.
  const busyNow = useRef(busy);
  const opensNow = useRef(storeOpens);
  useEffect(() => {
    busyNow.current = busy;
    opensNow.current = storeOpens;
  }, [busy, storeOpens]);

  const asks = shown?.storeOpens === storeOpens ? shown.asks : 'nothing';
  const onScreen = asks !== 'nothing';

  const input = useRef<{ last: number | undefined; pressed: boolean }>({ last: undefined, pressed: false });
  useEffect(() => {
    const heard = (event: Event): void => {
      // A control losing the focus is heard here as well, and a press causes that while it is still held.
      if (event.type === 'blur' && event.target instanceof Node) return;
      input.current = { last: Date.now(), pressed: event.type === 'keydown' ? input.current.pressed : event.type === 'pointerdown' };
    };
    // `blur` TOO: a button let go outside the window is not heard as released, and the window lost the focus with it.
    const kinds = ['keydown', 'pointerdown', 'pointerup', 'pointercancel', 'blur'] as const;
    for (const kind of kinds) window.addEventListener(kind, heard, { passive: true, capture: true });
    return (): void => {
      for (const kind of kinds) window.removeEventListener(kind, heard, { capture: true });
    };
  }, []);

  const nextAsk = useRef(0);
  useEffect(() => {
    // ONE NOTE AT A TIME: while one is on screen nothing is asked, so nothing is counted.
    if (onScreen) return undefined;
    let ended = false;
    const calm = (): boolean =>
      isCalm({
        busy: busyNow.current,
        pressed: input.current.pressed,
        inField: isTypingField(document.activeElement),
        lastInput: input.current.last,
        now: Date.now(),
      });
    const look = (): void => {
      if (Date.now() < nextAsk.current || !calm()) return;
      nextAsk.current = Date.now() + ASK_MAIN_MS;
      client['app.reviewPrompt']({}).then(
        (answer) => {
          if (ended || !answer.ok || answer.value.asks === 'nothing') return;
          if (calm()) setShown({ asks: answer.value.asks, storeOpens: opensNow.current });
          // THE MOMENT PASSED while main answered. It holds the request as shown and unanswered, so the next calm moment
          // is given the same one.
          else nextAsk.current = 0;
        },
        () => {
          // NO ANSWER IS "NOTHING DUE": the note is a courtesy, and an error raised for a question nobody asked would be
          // worse than its absence.
        },
      );
    };
    look();
    const timer = setInterval(look, MOMENT_CHECK_MS);
    return (): void => {
      ended = true;
      clearInterval(timer);
    };
  }, [client, onScreen]);

  if (!onScreen) return null;

  const answer = (action: 'reviewed' | 'later'): void => {
    setShown(undefined);
    // THANKED AT ONCE: the person's answer is what is being thanked, not main's record of it.
    if (action === 'reviewed') toast('done', REVIEW_THANKS);
    // A LOST ANSWER IS NOT REPORTED. It leaves main's record holding this request as shown and unanswered, so the person
    // is asked again a gap later and loses nothing they chose. The Store answers differ: they promise a page on screen.
    client['app.review']({ action }).then(
      () => undefined,
      () => undefined,
    );
  };
  const openStore = (): void => {
    setShown(undefined);
    void rateOnStore(client, toast);
  };
  const never = (
    <Button
      label={REVIEW_PROMPT_NEVER}
      onClick={() => {
        setShown(undefined);
        settings.set(REVIEW_PROMPTS_SETTING.id, false);
      }}
    />
  );
  const reviewed = (label: typeof REVIEW_PROMPT_REVIEWED, variant?: 'primary'): ReactElement => (
    <Button
      label={label}
      {...(variant === undefined ? {} : { variant })}
      onClick={() => {
        answer('reviewed');
      }}
    />
  );

  return (
    <section aria-labelledby={message} className="m-review-prompt">
      <p className="m-review-prompt__message" id={message}>
        {_(asks === 'posted' ? REVIEW_POSTED_MESSAGE : REVIEW_PROMPT_MESSAGE)}
      </p>
      {asks === 'posted' ? (
        <div className="m-review-prompt__actions">
          {reviewed(REVIEW_POSTED_YES, 'primary')}
          <Button label={REVIEW_POSTED_AGAIN} onClick={openStore} />
          {never}
        </div>
      ) : (
        <div className="m-review-prompt__actions">
          <Button label={REVIEW_PROMPT_RATE} icon="Star" variant="primary" onClick={openStore} />
          {reviewed(REVIEW_PROMPT_REVIEWED)}
          <Button
            label={REVIEW_PROMPT_LATER}
            onClick={() => {
              answer('later');
            }}
          />
          {never}
        </div>
      )}
    </section>
  );
}
