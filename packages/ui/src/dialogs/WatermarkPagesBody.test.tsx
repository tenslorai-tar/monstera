// @vitest-environment happy-dom
import { asFileHandle } from '@monstera/shared';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { InDialog } from './inDialog.js';
import WatermarkPagesBody from './WatermarkPagesBody.js';
import { WATERMARK_ANSWERS, type WatermarkDraft, type WatermarkRecord } from './watermarkPagesResult.js';

/** The Watermark window's two kinds (ADR-0300). Every answer is parsed by the dialog's own schema, as `resolve` parses it. */
afterEach(() => {
  cleanup();
});

function opened(props: {
  readonly editing?: WatermarkRecord;
  readonly picked?: { readonly handle: ReturnType<typeof asFileHandle>; readonly name: string };
  readonly draft?: WatermarkDraft;
} = {}): ReturnType<typeof vi.fn> {
  const resolve = vi.fn();
  render(
    <InDialog>
      <WatermarkPagesBody pages={[3]} {...props} resolve={resolve} update={vi.fn()} />
    </InDialog>,
  );
  return resolve;
}

const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }));
};
const type = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
};
const answerOf = (resolve: ReturnType<typeof vi.fn>): unknown => {
  expect(resolve).toHaveBeenCalledTimes(1);
  return WATERMARK_ANSWERS.parse(resolve.mock.calls[0]?.[0]);
};

const PICKED = { handle: asFileHandle('picked-1'), name: 'Logo.png' };

describe('the Watermark window', () => {
  it('opens on Text, and Picture shows a picture’s fields and not the font, the colour or the words', () => {
    opened();
    expect(screen.getByRole('button', { name: 'Text' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByLabelText('Size (points)')).not.toBeNull();
    press('Picture');
    expect(screen.queryByRole('button', { name: 'Choose a picture…' })).not.toBeNull();
    expect(screen.queryByLabelText('Size (% of the page)')).not.toBeNull();
    for (const gone of ['Size (points)', 'Text']) expect(screen.queryByLabelText(gone)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Standard colour' })).toBeNull();
  });

  it('adding with no picture chosen says so and answers nothing; nothing is said before the press', () => {
    const resolve = opened();
    press('Picture');
    expect(screen.queryByText('Choose the picture to use as the watermark.')).toBeNull();
    press('Add watermark');
    expect(screen.queryByText('Choose the picture to use as the watermark.')).not.toBeNull();
    expect(resolve).not.toHaveBeenCalled();
  });

  it('CHOOSE answers with everything typed, and the window opened again with that shows it and the file’s name', () => {
    const resolve = opened();
    type('Text', 'DRAFT');
    press('Picture');
    type('Size (% of the page)', '80');
    type('Angle (degrees)', '-15');
    press('This page');
    press('Choose a picture…');
    const answer = answerOf(resolve) as { pick: WatermarkDraft };
    cleanup();

    const again = opened({ draft: answer.pick, picked: PICKED });
    expect(screen.queryByText('Logo.png')).not.toBeNull();
    press('Add watermark');
    // PERCENTAGES TYPED, FRACTIONS ANSWERED, through the window's one conversion; 30 is the default left alone.
    expect(answerOf(again)).toStrictEqual({ pages: [3], opacity: 0.3, rotationDegrees: -15, scale: 0.8, picked: PICKED.handle });
    // AND THE WORDS ARE STILL THERE under Text.
    press('Text');
    expect(screen.getByLabelText<HTMLInputElement>('Text').value).toBe('DRAFT');
  });

  it('a size past the bound is said as typed and disables the action — CONTROL: the bound itself is taken', () => {
    const resolve = opened({ picked: PICKED });
    press('Picture');
    type('Size (% of the page)', '401');
    expect(screen.queryByText('Size is a percentage of the page, above 0 and no more than 400.')).not.toBeNull();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add watermark' }).disabled).toBe(true);
    type('Size (% of the page)', '400');
    press('Add watermark');
    expect(answerOf(resolve)).toMatchObject({ scale: 4 });
  });

  it('EDIT of a picture opens on it with its look, says the picture is kept, and answers no picture until another is chosen', () => {
    const editing = { opacity: 0.45, rotationDegrees: 20, scale: 0.75 };
    const resolve = opened({ editing });
    expect(screen.queryByText('The picture already on the pages.')).not.toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('Size (% of the page)').value).toBe('75');
    press('Apply changes');
    expect(answerOf(resolve)).toStrictEqual({ pages: 'all', ...editing });
    cleanup();

    const replaced = opened({ editing, picked: PICKED });
    press('Apply changes');
    expect(answerOf(replaced)).toStrictEqual({ pages: 'all', ...editing, picked: PICKED.handle });
  });

  it('EDIT of words switched to Picture needs one chosen: there is no picture on the pages to keep', () => {
    const resolve = opened({ editing: { text: 'DRAFT', opacity: 0.4, rotationDegrees: 30, family: 'Helvetica', fontSize: 48 } });
    press('Picture');
    press('Apply changes');
    expect(resolve).not.toHaveBeenCalled();
    expect(screen.queryByText('Choose the picture to use as the watermark.')).not.toBeNull();
  });
});
