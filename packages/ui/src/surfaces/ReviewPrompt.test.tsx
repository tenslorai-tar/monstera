// @vitest-environment happy-dom
import { I18nProvider } from '@lingui/react';
import { type ContractClient, type ReviewQuestion, clientOver } from '@monstera/contract';
import { type MessageKey, ok } from '@monstera/shared';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { activateCatalogue, i18n } from '../i18n.js';
import { EN, REVIEW_STORE_NOT_OPENED, REVIEW_THANKS } from '../messages/en.js';
import type { ToastKind } from '../primitives/Toast.js';
import { SettingsRegistry } from '../registries/settings.js';
import { ALL_SETTINGS } from '../settings/all.js';
import { REVIEW_PROMPTS_SETTING } from '../settings/privacy.js';
import { SettingsStore } from '../settingsStore.js';
import { ReviewPrompt } from './ReviewPrompt.js';
import { ASK_MAIN_MS, FIELD_AWAY_MS, HANDS_AWAY_MS, MOMENT_CHECK_MS, isCalm } from './reviewMoment.js';

/**
 * The review note, the page half. `engagement.test.ts` holds the schedule and what each answer records; this file asserts
 * that the page asks main only at a calm moment, draws only the question it was given, and that each button sends exactly
 * its own answer — the calls, because a note that disappears on every button looks the same whether or not it told main
 * anything.
 */

interface Drawn {
  readonly sent: { id: string; params: unknown }[];
  readonly said: { kind: ToastKind; message: MessageKey }[];
  readonly settings: SettingsStore;
  readonly again: (props: { readonly busy?: boolean; readonly storeOpens?: number }) => void;
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.replaceChildren();
});

/** Renders the note over a main that answers `asks()`, read at each question so a case can change it. */
async function drawn(asks: () => ReviewQuestion, opened = true, busy = false): Promise<Drawn> {
  activateCatalogue('en', EN);
  const sent: { id: string; params: unknown }[] = [];
  const said: { kind: ToastKind; message: MessageKey }[] = [];
  const settings = new SettingsStore(new SettingsRegistry(ALL_SETTINGS));
  const client: ContractClient = clientOver((id, params) => {
    sent.push({ id, params });
    if (id === 'app.reviewPrompt') return Promise.resolve(ok({ asks: asks() }));
    if (id === 'app.review') return Promise.resolve(ok({ opened }));
    throw new Error(`this case does not answer ${id}`);
  });
  const toast = (kind: ToastKind, message: MessageKey): void => {
    said.push({ kind, message });
  };
  const at = (props: { readonly busy?: boolean; readonly storeOpens?: number }) => (
    <I18nProvider i18n={i18n}>
      <ReviewPrompt client={client} settings={settings} toast={toast} busy={props.busy ?? false} storeOpens={props.storeOpens ?? 0} />
    </I18nProvider>
  );
  const view = render(at({ busy }));
  await pass(0);
  return {
    sent,
    said,
    settings,
    again: (props) => {
      view.rerender(at(props));
    },
  };
}

/** Lets `ms` go by, with every timer and answer in it. */
async function pass(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function press(name: string): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
    await vi.advanceTimersByTimeAsync(0);
  });
}

const buttons = (): (string | null)[] => screen.getAllByRole('button').map((button) => button.textContent);
const noteShown = (): boolean => screen.queryByRole('region') !== null;

describe('the note', () => {
  it('draws NOTHING when main says nothing is due, having asked once', async () => {
    const { sent } = await drawn(() => 'nothing');

    expect(sent).toStrictEqual([{ id: 'app.reviewPrompt', params: {} }]);
    // CONTROL is the next case: the same question answered `review` draws the region.
    expect(noteShown()).toBe(false);
  });

  it('draws a named, non-modal region that says Monstera is free, with its four answers', async () => {
    await drawn(() => 'review');

    const region = screen.getByRole('region', { name: /Monstera is free/u });
    expect(region.getAttribute('aria-modal')).toBeNull();
    expect(buttons()).toStrictEqual(['Rate now', 'I’ve already reviewed', 'Later', 'Don’t ask again']);
    // IT TAKES NO FOCUS: E3's *never interrupts editing*, and focus moving to it would be exactly that.
    expect(region.contains(document.activeElement)).toBe(false);
  });

  it('asks whether a review was POSTED when that is the question, with that question’s three answers', async () => {
    await drawn(() => 'posted');

    expect(screen.getByRole('region', { name: 'Did you post your review?' })).toBeTruthy();
    expect(buttons()).toStrictEqual(['Yes', 'Open the Store again', 'Don’t ask again']);
  });

  it('each answer sends ITS OWN action, thanks only for a review, and takes the note away', async () => {
    for (const [question, name, action, thanked] of [
      ['review', 'Rate now', 'rate', false],
      ['review', 'I’ve already reviewed', 'reviewed', true],
      ['review', 'Later', 'later', false],
      ['posted', 'Yes', 'reviewed', true],
      ['posted', 'Open the Store again', 'rate', false],
    ] as const) {
      const { sent, said, settings } = await drawn(() => question);
      await press(name);

      expect(sent.slice(1, 2), name).toStrictEqual([{ id: 'app.review', params: { action } }]);
      expect(said, name).toStrictEqual(thanked ? [{ kind: 'done', message: REVIEW_THANKS }] : []);
      expect(noteShown(), name).toBe(false);
      // None of these is the opt-out, whose one writer is the settings store.
      expect(settings.get(REVIEW_PROMPTS_SETTING.id), name).toBe(true);
      cleanup();
    }
    expect(EN[REVIEW_THANKS]).toBe('Thank you! We won’t ask again.');
  });

  it('*Don’t ask again* turns off the Settings switch on either question and tells main nothing', async () => {
    for (const question of ['review', 'posted'] as const) {
      const { sent, settings } = await drawn(() => question);
      await press('Don’t ask again');

      expect(settings.get(REVIEW_PROMPTS_SETTING.id), question).toBe(false);
      // ASSERT THE CALL NOT MADE: one that also sent `later` would restart a clock main no longer reads, and one that
      // sent `reviewed` would record a review nobody gave.
      expect(sent, question).toStrictEqual([{ id: 'app.reviewPrompt', params: {} }]);
      expect(noteShown(), question).toBe(false);
      cleanup();
    }
  });

  it('a Store that did not open is SAID, from either question, and no other answer says it', async () => {
    for (const [question, name] of [
      ['review', 'Rate now'],
      ['posted', 'Open the Store again'],
    ] as const) {
      const { said } = await drawn(() => question, false);
      await press(name);
      expect(said, name).toStrictEqual([{ kind: 'problem', message: REVIEW_STORE_NOT_OPENED }]);
      cleanup();
    }
    // AGAINST THE SAME `opened: false`, so an answer that toasted on it reads here.
    const later = await drawn(() => 'review', false);
    await press('Later');
    expect(later.said).toStrictEqual([]);
  });

  it('*Rate Us* opening the Store takes a note on screen away, since it has been answered', async () => {
    const { again } = await drawn(() => 'review');
    again({ busy: true });
    // CONTROL: a dialog opening over it does not — the note was there first, and nobody has answered it.
    expect(noteShown()).toBe(true);
    again({ storeOpens: 1 });
    expect(noteShown()).toBe(false);
  });
});

describe('when it asks', () => {
  it('an application LEFT OPEN asks main again, and draws the request the day it comes due', async () => {
    let question: ReviewQuestion = 'nothing';
    const { sent } = await drawn(() => question);
    await pass(ASK_MAIN_MS - 1);
    expect(sent).toHaveLength(1);

    question = 'review';
    await pass(MOMENT_CHECK_MS + 1);
    expect(sent).toHaveLength(2);
    expect(noteShown()).toBe(true);
  });

  it('asks nothing while a note is on screen, so a request is never counted twice', async () => {
    const { sent } = await drawn(() => 'review');
    await pass(ASK_MAIN_MS * 20);
    expect(sent).toHaveLength(1);
    expect(noteShown()).toBe(true);
  });

  it('does not ask main while the window is BUSY, and asks when it no longer is', async () => {
    // MAIN SAYS YES THROUGHOUT, so the only thing holding the note back is the moment.
    const { sent, again } = await drawn(() => 'review', true, true);
    await pass(MOMENT_CHECK_MS * 10);
    expect(sent).toStrictEqual([]);
    expect(noteShown()).toBe(false);

    again({ busy: false });
    await pass(MOMENT_CHECK_MS);
    expect(noteShown()).toBe(true);
  });

  it('does not appear while a person TYPES, nor in a pause with the field still focused', async () => {
    let question: ReviewQuestion = 'nothing';
    const { sent } = await drawn(() => question);
    const field = document.body.appendChild(document.createElement('textarea'));
    field.focus();
    question = 'review';
    // A KEY EVERY SECOND for longer than main is left alone, so a question is owed throughout.
    for (let at = 0; at < ASK_MAIN_MS + MOMENT_CHECK_MS; at += 1_000) {
      fireEvent.keyDown(field, { key: 'a' });
      await pass(1_000);
    }
    expect(sent).toHaveLength(1);
    await pass(FIELD_AWAY_MS - MOMENT_CHECK_MS * 2);
    expect(noteShown()).toBe(false);
    await pass(MOMENT_CHECK_MS * 4);
    expect(noteShown()).toBe(true);
  });

  it('does not appear while a pointer is held down, however still it is', async () => {
    let question: ReviewQuestion = 'nothing';
    const { sent } = await drawn(() => question);
    fireEvent.pointerDown(document.body);
    question = 'review';
    await pass(ASK_MAIN_MS * 2);
    expect(sent).toHaveLength(1);
    fireEvent.pointerUp(document.body);
    await pass(HANDS_AWAY_MS + MOMENT_CHECK_MS);
    expect(noteShown()).toBe(true);
  });

  it('a pointer let go outside the window is not held for ever, and a control losing the focus does not release one', async () => {
    let question: ReviewQuestion = 'nothing';
    await drawn(() => question);
    fireEvent.pointerDown(document.body);
    fireEvent.blur(document.body);
    question = 'review';
    await pass(ASK_MAIN_MS * 2);
    expect(noteShown()).toBe(false);
    fireEvent.blur(window);
    await pass(HANDS_AWAY_MS + MOMENT_CHECK_MS);
    expect(noteShown()).toBe(true);
  });

  it('an answer that arrives after the moment has passed is HELD BACK and asked for again', async () => {
    let settle: (value: unknown) => void = () => undefined;
    let first = true;
    activateCatalogue('en', EN);
    const client: ContractClient = clientOver((id) => {
      if (id !== 'app.reviewPrompt') throw new Error(`this case does not answer ${id}`);
      if (!first) return Promise.resolve(ok({ asks: 'review' }));
      first = false;
      return new Promise((resolve) => {
        settle = resolve;
      });
    });
    const settings = new SettingsStore(new SettingsRegistry(ALL_SETTINGS));
    render(
      <I18nProvider i18n={i18n}>
        <ReviewPrompt client={client} settings={settings} toast={() => undefined} busy={false} storeOpens={0} />
      </I18nProvider>,
    );
    fireEvent.pointerDown(document.body);
    settle(ok({ asks: 'review' }));
    await pass(0);
    expect(noteShown()).toBe(false);
    fireEvent.pointerUp(document.body);
    // WELL INSIDE THE MINUTES main is usually left alone for.
    await pass(HANDS_AWAY_MS + MOMENT_CHECK_MS);
    expect(noteShown()).toBe(true);
  });
});

describe('isCalm', () => {
  const calm = { busy: false, pressed: false, inField: false, lastInput: undefined, now: 1_000_000 } as const;

  it('is true in a window nobody has touched, and each condition alone makes it false', () => {
    expect(isCalm(calm)).toBe(true);
    expect(isCalm({ ...calm, busy: true })).toBe(false);
    expect(isCalm({ ...calm, pressed: true })).toBe(false);
    expect(isCalm({ ...calm, lastInput: calm.now - HANDS_AWAY_MS + 1 })).toBe(false);
    expect(isCalm({ ...calm, lastInput: calm.now - HANDS_AWAY_MS })).toBe(true);
    expect(isCalm({ ...calm, inField: true, lastInput: calm.now - HANDS_AWAY_MS })).toBe(false);
    expect(isCalm({ ...calm, inField: true, lastInput: calm.now - FIELD_AWAY_MS })).toBe(true);
  });
});
