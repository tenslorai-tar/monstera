// @vitest-environment happy-dom
import { I18nProvider } from '@lingui/react';
import { asDocVersion } from '@monstera/shared';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import type { BlockCommit } from '../commands/documentCommands.js';
import { NO_BLOCK_FACES } from '../commands/documentCommands.js';
import { pointOf } from '../editorKit/dom.js';
import { formatOpenEditor } from '../editorKit/openEditor.js';
import { activateCatalogue, i18n } from '../i18n.js';
import { EN, TEXT_EDIT_FORMS_DEEPER, TEXT_EDIT_FORMS_MORE, TEXT_EDIT_FORMS_UNNAMED, TEXT_EDIT_HELD, TEXT_EDIT_ROOM_TIP, TEXT_EDIT_TRUNCATED } from '../messages/en.js';
import type { TextBlock } from '../textBlock.js';
import type { PatchArea } from './AreaPatch.js';
import type { PageBlocks, PageUnread } from './editing.js';
import { EditTextLayer, stackingOf } from './EditTextLayer.js';

const STYLE = { size: 11, colour: { r: 0, g: 0, b: 0 }, serif: false, mono: false, italic: false, bold: false };
const box = (x0: number, y0: number, x1: number, y1: number) => ({ x0, y0, x1, y1 });
const BLOCK: TextBlock = {
  box: box(72, 686, 300, 700),
  lines: [{ runs: [{ index: 1, text: 'Garden club', style: STYLE }], box: box(72, 686, 300, 700), soft: false, baseline: 689 }],
  style: STYLE,
  shape: { align: 'left', firstIndent: 0 },
};
const OTHER: TextBlock = {
  ...BLOCK,
  box: box(72, 600, 300, 614),
  lines: [{ runs: [{ index: 2, text: 'Second', style: STYLE }], box: box(72, 600, 300, 614), soft: false, baseline: 603 }],
};

/** The element, or a failure naming what was missing. */
function must<T>(found: T | null | undefined, what: string): T {
  if (found === null || found === undefined) throw new Error(`no ${what}`);
  return found;
}
const BLOCKS: PageBlocks = {
  version: asDocVersion(3),
  blocks: [BLOCK, OTHER],
  truncated: false,
  formsLeft: { deeper: false, more: false, unnamed: false },
  unaddressable: 0,
  rewrite: 'objects',
};
const GEOMETRY = { crop: [0, 0, 612, 792] as const, rotation: 0, zoom: 1 };

beforeAll(() => {
  activateCatalogue('en', EN);
});
afterEach(() => {
  cleanup();
});

function layer(commit: (text: string, formatting: unknown) => Promise<BlockCommit> = () => Promise.resolve('written'), blocks: PageBlocks = BLOCKS) {
  const onCommit = vi.fn((_block: TextBlock, text: string, _read: unknown, formatting: unknown) => commit(text, formatting));
  const onLeave = vi.fn();
  const view = render(
    <I18nProvider i18n={i18n}>
      <EditTextLayer
        blocks={blocks}
        geometry={{ ...GEOMETRY, crop: [...GEOMETRY.crop] }}
        onCommit={onCommit}
        onLeave={onLeave}
        page={0}
        paperAt={() => undefined}
        blockFaces={() => Promise.resolve(NO_BLOCK_FACES)}
      />
    </I18nProvider>,
  );
  const outline = (at: number) => {
    const found = view.container.querySelector<HTMLElement>(`[data-text-block="${String(at)}"]`);
    if (found === null) throw new Error(`no outline ${String(at)}`);
    return found;
  };
  const frame = () => view.container.querySelector<HTMLElement>('[data-kit-frame]');
  const surface = () => {
    const found = view.container.querySelector<HTMLElement>('[data-kit-surface]');
    if (found === null) throw new Error('no surface');
    return found;
  };
  return { view, onCommit, onLeave, outline, frame, surface };
}

describe('a page whose text the read could not give', () => {
  const noted = (unread: PageUnread | undefined, blocks: PageBlocks | undefined, onReadAgain: () => void = () => undefined) =>
    render(
      <I18nProvider i18n={i18n}>
        <EditTextLayer
          blocks={blocks}
          {...(unread === undefined ? {} : { unread })}
          onReadAgain={onReadAgain}
          geometry={{ ...GEOMETRY, crop: [...GEOMETRY.crop] }}
          onCommit={() => Promise.resolve('written')}
          onLeave={() => undefined}
          page={0}
          paperAt={() => undefined}
          blockFaces={() => Promise.resolve(NO_BLOCK_FACES)}
        />
      </I18nProvider>,
    ).container.textContent;

  it('says so in the owner’s words, and makes no claim about other pages', () => {
    const said = noted({ unread: 'page' }, undefined);
    expect(said).toContain('This page’s text is not readable, so it can’t be edited here.');
    expect(said).not.toContain('Other pages');
    expect(said).not.toContain('Try again');
  });

  it('a failure of MONSTERA’S says it is Monstera’s, with its reference and a way to try again, and never blames the page', () => {
    let read = 0;
    const said = noted({ unread: 'monstera', incident: 'incident-page' }, undefined, () => {
      read += 1;
    });
    expect(said).toContain('Something went wrong in Monstera');
    expect(said).toContain('Reference: incident-page');
    expect(said).not.toContain('not readable');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(read).toBe(1);
  });

  it('CONTROL: a page that was read says nothing of the kind', () => {
    expect(noted(undefined, BLOCKS)).not.toMatch(/not readable|went wrong/u);
  });
});

/** Types `text` at a model position, as the browser's input would arrive. */
function typeAt(surface: HTMLElement, text: string, at: { paragraph: number; offset: number }): void {
  surface.focus();
  const point = pointOf(surface, at);
  if (point === undefined) throw new Error('no point');
  surface.ownerDocument.getSelection()?.setBaseAndExtent(point.node, point.offset, point.node, point.offset);
  surface.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: text, bubbles: true, cancelable: true }));
}

describe('Edit text on the editor kit (ADR-0271)', () => {
  it('outlines every block, and a first press SELECTS THE BOX — a frame, no caret, the words unpainted', () => {
    const { outline, frame } = layer();
    expect(frame()).toBeNull();
    fireEvent.click(outline(0), { detail: 1 });
    expect(frame()?.dataset['kitMode']).toBe('box');
    expect(frame()?.ownerDocument.activeElement).toBe(frame());
    // OPENING CHANGES NOTHING VISIBLE: the paragraph is laid out over the page's own pixels, not drawn.
    expect(frame()?.querySelector('.m-kit__paragraph--as-drawn')).not.toBeNull();
    expect(frame()?.querySelectorAll('.m-kit-cover')).toHaveLength(0);
  });

  it('a second press inside the box puts the caret in the words; Enter does so at their end', () => {
    const { outline, frame, surface } = layer();
    fireEvent.click(outline(0), { detail: 1 });
    act(() => {
      surface().dispatchEvent(new MouseEvent('mousedown', { detail: 1, bubbles: true, cancelable: true }));
    });
    expect(frame()?.dataset['kitMode']).toBe('text');
    cleanup();
    const second = layer();
    fireEvent.click(second.outline(0), { detail: 1 });
    act(() => {
      fireEvent.keyDown(must(second.frame(), 'frame'), { key: 'Enter' });
    });
    expect(second.frame()?.dataset['kitMode']).toBe('text');
    expect(second.surface().ownerDocument.activeElement).toBe(second.surface());
  });

  it('Escape WRITES what was typed, ONCE, as the existing wire', async () => {
    const { outline, frame, surface, onCommit } = layer();
    fireEvent.click(outline(0), { detail: 1 });
    act(() => {
      typeAt(surface(), ' news', { paragraph: 0, offset: 11 });
    });
    // THE CHANGED PARAGRAPH IS DRAWN, over the page's paper.
    expect(frame()?.querySelector('.m-kit__paragraph--as-drawn')).toBeNull();
    await act(async () => {
      fireEvent.keyDown(surface(), { key: 'Escape' });
      await Promise.resolve();
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0]?.[1]).toBe('Garden club news');
    // NO FORMATTING, and the one-line block's reach (`oneLineReach`): its changed words wrap where they were laid out.
    expect(onCommit.mock.calls[0]?.[3]).toStrictEqual({ place: { reach: expect.any(Number) as number } });
  });

  it('with the box selected, a format applies to the whole block and is written as a mark over all of it', async () => {
    const { outline, frame, onCommit } = layer();
    fireEvent.click(outline(0), { detail: 1 });
    act(() => {
      formatOpenEditor({ kind: 'toggle', property: 'bold' });
    });
    await act(async () => {
      fireEvent.keyDown(must(frame(), 'frame'), { key: 'Escape' });
      await Promise.resolve();
    });
    expect(onCommit.mock.calls[0]?.[3]).toStrictEqual({ marks: [{ from: 0, to: 11, set: { bold: true } }] });
  });

  it('ONE WRITE PER FINISH: a format, typing and a handle drag write nothing, and the finish writes all three at once', async () => {
    const { outline, frame, surface, onCommit } = layer();
    fireEvent.click(outline(0), { detail: 1 });
    act(() => {
      formatOpenEditor({ kind: 'toggle', property: 'bold' });
    });
    expect(onCommit).not.toHaveBeenCalled();
    act(() => {
      fireEvent.keyDown(must(frame(), 'frame'), { key: 'Enter' });
    });
    act(() => {
      typeAt(surface(), ' news', { paragraph: 0, offset: 11 });
    });
    expect(onCommit).not.toHaveBeenCalled();
    const handle = must(frame()?.querySelector<HTMLElement>('[data-handle="e"]'), 'width handle');
    // POINTER CAPTURE IS THE BROWSER'S, which happy-dom does not keep; the drag reads only the pointer's coordinates.
    handle.setPointerCapture = vi.fn();
    handle.releasePointerCapture = vi.fn();
    act(() => {
      fireEvent.pointerDown(handle, { clientX: 300, clientY: 690, pointerId: 1 });
      fireEvent.pointerMove(handle, { clientX: 340, clientY: 690, pointerId: 1 });
      fireEvent.pointerMove(handle, { clientX: 360, clientY: 690, pointerId: 1 });
      fireEvent.pointerUp(handle, { clientX: 360, clientY: 690, pointerId: 1 });
    });
    // THE DECISION: three changes and no write among them.
    expect(onCommit).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.keyDown(surface(), { key: 'Escape' });
      await Promise.resolve();
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0]?.[1]).toBe('Garden club news');
    const formatting = onCommit.mock.calls[0]?.[3] as { marks?: unknown[]; place?: { width?: number } } | undefined;
    // ALL THREE IN THE ONE COMMAND: the bold, the words and the width the handle gave.
    expect(JSON.stringify(formatting?.marks)).toContain('"bold":true');
    expect(formatting?.place?.width).toBeGreaterThan(228);
  });

  it('THE ROOM TIP: an open block says to widen it before typing, and the first typed letter takes the line away', () => {
    const { outline, frame, surface } = layer();
    const tip = () => frame()?.querySelector('[data-kit-tip]')?.textContent;
    fireEvent.click(outline(0), { detail: 1 });
    expect(tip()).toBe(EN[TEXT_EDIT_ROOM_TIP]);
    // CONTROL: the caret going into the words changes no word, so the advice still stands.
    act(() => {
      fireEvent.keyDown(must(frame(), 'frame'), { key: 'Enter' });
    });
    expect(tip()).toBe(EN[TEXT_EDIT_ROOM_TIP]);
    act(() => {
      typeAt(surface(), 'x', { paragraph: 0, offset: 11 });
    });
    expect(tip()).toBeUndefined();
  });

  it('THE ROOM TIP is only for a ONE-LINE block, whose words wrap at its reach; a paragraph says nothing (review of 2026-11-17)', () => {
    const paragraph: TextBlock = {
      ...BLOCK,
      box: box(72, 672, 300, 700),
      lines: [
        { runs: [{ index: 1, text: 'Garden club', style: STYLE }], box: box(72, 686, 300, 700), soft: false, baseline: 689 },
        { runs: [{ index: 3, text: 'meets on Tuesday', style: STYLE }], box: box(72, 672, 300, 686), soft: false, baseline: 675 },
      ],
    };
    const { outline, frame } = layer(undefined, { ...BLOCKS, blocks: [paragraph, OTHER] });
    fireEvent.click(outline(0), { detail: 1 });
    expect(frame()).not.toBeNull();
    expect(frame()?.querySelector('[data-kit-tip]')).toBeNull();
    // CONTROL: the one-line block beside it, opened in the same layer, still carries it.
    cleanup();
    const one = layer();
    fireEvent.click(one.outline(0), { detail: 1 });
    expect(one.frame()?.querySelector('[data-kit-tip]')?.textContent).toBe(EN[TEXT_EDIT_ROOM_TIP]);
  });

  it('THE ROOM TIP goes once a side handle has widened the box, the advice taken', () => {
    const { outline, frame } = layer();
    fireEvent.click(outline(0), { detail: 1 });
    expect(frame()?.querySelector('[data-kit-tip]')).not.toBeNull();
    const handle = must(frame()?.querySelector<HTMLElement>('[data-handle="e"]'), 'width handle');
    handle.setPointerCapture = vi.fn();
    handle.releasePointerCapture = vi.fn();
    act(() => {
      fireEvent.pointerDown(handle, { clientX: 300, clientY: 690, pointerId: 1 });
      fireEvent.pointerMove(handle, { clientX: 360, clientY: 690, pointerId: 1 });
      fireEvent.pointerUp(handle, { clientX: 360, clientY: 690, pointerId: 1 });
    });
    expect(frame()?.querySelector('[data-kit-tip]')).toBeNull();
  });

  it('a press OUTSIDE finishes and keeps the changes', async () => {
    const { outline, surface, onCommit } = layer();
    fireEvent.click(outline(0), { detail: 1 });
    act(() => {
      typeAt(surface(), 'The ', { paragraph: 0, offset: 0 });
    });
    await act(async () => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      await Promise.resolve();
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0]?.[1]).toBe('The Garden club');
  });

  it('a REFUSAL keeps the editor and the words with its sentence, and Escape then puts them back', async () => {
    const { outline, frame, surface, onCommit } = layer(() => Promise.resolve({ refused: { code: 'internal', incident: 'test' } }));
    fireEvent.click(outline(0), { detail: 1 });
    act(() => {
      typeAt(surface(), '!', { paragraph: 0, offset: 11 });
    });
    await act(async () => {
      fireEvent.keyDown(surface(), { key: 'Escape' });
      await Promise.resolve();
    });
    expect(frame()?.querySelector('[role="alert"]')).not.toBeNull();
    expect(surface().textContent).toBe('Garden club!');
    act(() => {
      fireEvent.keyDown(surface(), { key: 'Escape' });
    });
    expect(frame()).toBeNull();
    // CONTROL: the put-back wrote nothing more.
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it('A SIGNED DOCUMENT LEFT AS IT WAS keeps the editor and the words with its sentence, a press away asks nothing again, and Escape puts them back (ADR-0149)', async () => {
    const { outline, frame, surface, onCommit } = layer(() => Promise.resolve('held'));
    fireEvent.click(outline(0), { detail: 1 });
    act(() => {
      typeAt(surface(), '!', { paragraph: 0, offset: 11 });
    });
    await act(async () => {
      fireEvent.keyDown(surface(), { key: 'Escape' });
      await Promise.resolve();
    });
    // THE SIGNED DOCUMENT'S OWN SENTENCE, not a refusal's: the person chose to leave the signatures verifying.
    expect(frame()?.querySelector('[role="alert"]')?.textContent).toBe(EN[TEXT_EDIT_HELD]);
    expect(surface().textContent).toBe('Garden club!');
    // A PRESS AWAY, which finishes an editor anywhere else, asks nothing again: the question is once per finish.
    await act(async () => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      await Promise.resolve();
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(frame()).not.toBeNull();
    // AND ESCAPE PUTS THE WORDS BACK, writing nothing.
    act(() => {
      fireEvent.keyDown(surface(), { key: 'Escape' });
    });
    expect(frame()).toBeNull();
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it('a page with no text offers to RECOGNISE it, and the button calls onRecognise; a page with blocks does not (ADR-0181)', () => {
    const onRecognise = vi.fn();
    const empty: PageBlocks = { ...BLOCKS, blocks: [] };
    const view = render(
      <I18nProvider i18n={i18n}>
        <EditTextLayer
          blocks={empty}
          geometry={{ ...GEOMETRY, crop: [...GEOMETRY.crop] }}
          onCommit={() => Promise.resolve('unchanged')}
          onLeave={() => undefined}
          onRecognise={onRecognise}
          page={0}
          paperAt={() => undefined}
          blockFaces={() => Promise.resolve(NO_BLOCK_FACES)}
        />
      </I18nProvider>,
    );
    const offer = must(view.container.querySelector<HTMLButtonElement>('.m-text-edit__promote'), 'recognise button');
    fireEvent.click(offer);
    expect(onRecognise).toHaveBeenCalledTimes(1);
    cleanup();
    // CONTROL: the same layer over a page WITH blocks makes no offer.
    const { view: withBlocks } = layer();
    expect(withBlocks.container.querySelector('.m-text-edit__promote')).toBeNull();
  });

  // TEXT IN FORMS PAST THE WALK'S BOUNDS is said by its reason (ADR-0269's correction of 2026-10-30): too deep, and too
  // many, each its own sentence, and neither is the page-cut sentence. CONTROL: a page with nothing left says neither.
  it('says text in forms too deep and text in forms too many in a sentence each', () => {
    const notesFor = (formsLeft: PageBlocks['formsLeft']): string => {
      const view = render(
        <I18nProvider i18n={i18n}>
          <EditTextLayer
            blocks={{ ...BLOCKS, formsLeft }}
            geometry={{ ...GEOMETRY, crop: [...GEOMETRY.crop] }}
            onCommit={() => Promise.resolve('unchanged')}
            onLeave={() => undefined}
            page={0}
            paperAt={() => undefined}
            blockFaces={() => Promise.resolve(NO_BLOCK_FACES)}
          />
        </I18nProvider>,
      );
      const text = view.container.textContent;
      cleanup();
      return text;
    };
    const [deeper, more, cut] = [EN[TEXT_EDIT_FORMS_DEEPER], EN[TEXT_EDIT_FORMS_MORE], EN[TEXT_EDIT_TRUNCATED]];
    const tooDeep = notesFor({ deeper: true, more: false, unnamed: false });
    expect(tooDeep).toContain(deeper);
    expect(tooDeep).not.toContain(more);
    expect(tooDeep).not.toContain(cut);
    const tooMany = notesFor({ deeper: false, more: true, unnamed: false });
    expect(tooMany).toContain(more);
    expect(tooMany).not.toContain(deeper);
    expect(tooMany).not.toContain(cut);
    const both = notesFor({ deeper: true, more: true, unnamed: false });
    expect(both).toContain(deeper);
    expect(both).toContain(more);
    const none = notesFor({ deeper: false, more: false, unnamed: false });
    expect(none).not.toContain(deeper);
    expect(none).not.toContain(more);
    // A FORM WHOSE NAME NO PATH CARRIES (BBBBBBBBB-23): its own sentence, and neither of the others. The control is `none`
    // above, which says it nowhere.
    const unnamed = EN[TEXT_EDIT_FORMS_UNNAMED];
    const unreachable = notesFor({ deeper: false, more: false, unnamed: true });
    expect(unreachable).toContain(unnamed);
    expect(unreachable).not.toContain(deeper);
    expect(unreachable).not.toContain(more);
    expect(none).not.toContain(unnamed);
  });

  it('a written editor lets go when its AREA is drawn at the new version, and the area goes once the page is drawn there', async () => {
    const drawnAt: { finish?: () => void } = {};
    const patch = vi.fn<PatchArea>(
      (_after, area) =>
        new Promise((resolve) => {
          drawnAt.finish = () => {
            resolve({ version: asDocVersion(4), at: area });
          };
        }),
    );
    const props = (drawn: number) => (
      <I18nProvider i18n={i18n}>
        <EditTextLayer
          blocks={BLOCKS}
          drawn={asDocVersion(drawn)}
          geometry={{ ...GEOMETRY, crop: [...GEOMETRY.crop] }}
          onCommit={() => Promise.resolve('written')}
          onLeave={vi.fn()}
          page={0}
          paperAt={() => undefined}
          patch={patch}
          blockFaces={() => Promise.resolve(NO_BLOCK_FACES)}
        />
      </I18nProvider>
    );
    const view = render(props(3));
    const frame = () => view.container.querySelector<HTMLElement>('[data-kit-frame]');
    fireEvent.click(must(view.container.querySelector<HTMLElement>('[data-text-block="0"]'), 'outline'), { detail: 1 });
    act(() => {
      typeAt(must(view.container.querySelector<HTMLElement>('[data-kit-surface]'), 'surface'), '!', { paragraph: 0, offset: 11 });
    });
    await act(async () => {
      fireEvent.keyDown(must(view.container.querySelector<HTMLElement>('[data-kit-surface]'), 'surface'), { key: 'Escape' });
      await Promise.resolve();
    });
    // ASKED FOR THE AREA OVER THE READ IT WAS MADE AT, holding the block as placed (72, 92 to 300, 106 at zoom 1).
    expect(patch).toHaveBeenCalledTimes(1);
    const [after, area] = patch.mock.calls[0] ?? [];
    expect(after).toBe(BLOCKS.version);
    expect(area !== undefined && area.left <= 72 && area.top <= 92 && area.left + area.width >= 300 && area.top + area.height >= 106).toBe(true);
    // CONTROL: until it is drawn, the written editor stays over the words.
    expect(frame()).not.toBeNull();
    await act(async () => {
      drawnAt.finish?.();
      await Promise.resolve();
    });
    // THE DECISION: the editor let go, and the patch shows in the same render.
    expect(frame()).toBeNull();
    expect(view.container.querySelector('[data-kit-patch="drawn"]')).not.toBeNull();
    view.rerender(props(4));
    expect(view.container.querySelector('[data-kit-patch]')).toBeNull();
  });

  it.each([
    ['REFUSES', () => Promise.reject(new Error('the area could not be drawn'))],
    ['has NO NEWER VIEW to draw from', () => Promise.resolve(undefined)],
  ] as const)('where the area draw %s, the written editor WAITS for the page’s own read at the new version (the owner’s decision, ADR-0271)', async (_how, answer) => {
    const patch = vi.fn<PatchArea>(answer);
    const props = (blocks: PageBlocks) => (
      <I18nProvider i18n={i18n}>
        <EditTextLayer
          blockFaces={() => Promise.resolve(NO_BLOCK_FACES)}
          blocks={blocks}
          drawn={blocks.version}
          geometry={{ ...GEOMETRY, crop: [...GEOMETRY.crop] }}
          onCommit={() => Promise.resolve('written')}
          onLeave={vi.fn()}
          page={0}
          paperAt={() => undefined}
          patch={patch}
        />
      </I18nProvider>
    );
    const view = render(props(BLOCKS));
    const frame = () => view.container.querySelector<HTMLElement>('[data-kit-frame]');
    const surface = () => must(view.container.querySelector<HTMLElement>('[data-kit-surface]'), 'surface');
    fireEvent.click(must(view.container.querySelector<HTMLElement>('[data-text-block="0"]'), 'outline'), { detail: 1 });
    act(() => {
      typeAt(surface(), '!', { paragraph: 0, offset: 11 });
    });
    await act(async () => {
      fireEvent.keyDown(surface(), { key: 'Escape' });
      await Promise.resolve();
      await Promise.resolve();
    });
    // THE DRAW WAS ASKED FOR AND CAME TO NOTHING, and the editor holds the written words over the page meanwhile.
    expect(patch).toHaveBeenCalledTimes(1);
    expect(frame()).not.toBeNull();
    expect(surface().textContent).toBe('Garden club!');
    expect(view.container.querySelector('[data-kit-patch="drawn"]')).toBeNull();
    // THE PAGE'S OWN READ AT THE NEW VERSION, as `EditTextPage` hands it down once the page is drawn from it: now it lets go.
    await act(async () => {
      view.rerender(props({ ...BLOCKS, version: asDocVersion(4) }));
      await Promise.resolve();
    });
    expect(frame()).toBeNull();
  });

  it('Escape with no block open leaves the mode', () => {
    const { view, onLeave } = layer();
    fireEvent.keyDown(must(view.container.querySelector('[data-text-edit-layer]'), 'layer'), { key: 'Escape' });
    expect(onLeave).toHaveBeenCalledTimes(1);
  });
});

describe('an open editor among outlines that overlap it', () => {
  // A SMALL BLOCK INSIDE A LARGE ONE'S BOX, which an edit of a line with a gap leaves: the page's own numbers in `operatorEdit`.
  const large: TextBlock = { ...BLOCK, box: box(72, 640, 340, 700) };
  const small: TextBlock = { ...OTHER, box: box(160, 688, 280, 700) };
  const opened = (at: number) => {
    const view = render(
      <I18nProvider i18n={i18n}>
        <EditTextLayer
          blocks={{ ...BLOCKS, blocks: [large, small] }}
          geometry={{ ...GEOMETRY, crop: [...GEOMETRY.crop] }}
          onCommit={() => Promise.resolve('written')}
          onLeave={() => undefined}
          page={0}
          paperAt={() => undefined}
          blockFaces={() => Promise.resolve(NO_BLOCK_FACES)}
        />
      </I18nProvider>,
    );
    fireEvent.click(must(view.container.querySelector(`[data-text-block="${String(at)}"]`), 'outline'), { detail: 1 });
    const frame = must(view.container.querySelector<HTMLElement>('[data-kit-frame]'), 'frame');
    const other = must(view.container.querySelector<HTMLElement>('[data-text-block]'), 'the other outline');
    return { frame: Number(frame.style.zIndex), other: Number(other.style.zIndex) };
  };

  it('the small block’s editor stands above the large block’s outline, so the press meant for its words reaches them', () => {
    const { frame, other } = opened(1);
    expect(frame).toBeGreaterThan(other);
  });

  it('CONTROL: the large block’s editor stands under the small block’s outline, so that block can still be pressed', () => {
    const { frame, other } = opened(0);
    expect(frame).toBeLessThan(other);
  });
});

describe('stackingOf, the outlines’ order', () => {
  /** A block with only a box, which is all the order reads. */
  const boxed = (width: number, height: number): TextBlock => ({ box: { x0: 0, y0: 0, x1: width, y1: height } }) as TextBlock;

  it('puts each outline one above the number of larger blocks, ties level, as counting every pair did', () => {
    // SIZES WITH TIES, in no order: equal areas are where a sort and a count could differ by one.
    const blocks = [boxed(10, 10), boxed(40, 5), boxed(5, 20), boxed(300, 300), boxed(10, 10), boxed(1, 1), boxed(20, 10)];
    const counted = blocks.map((block) => 1 + blocks.filter((other) => other.box.x1 * other.box.y1 > block.box.x1 * block.box.y1).length);
    expect(stackingOf(blocks)).toStrictEqual(counted);
    // CONTROL: the order is not trivially flat, so the comparison above separates something.
    expect(new Set(counted).size).toBeGreaterThan(3);
  });
});
