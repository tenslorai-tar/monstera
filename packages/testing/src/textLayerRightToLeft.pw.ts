import { PDFDocument } from '@cantoo/pdf-lib';
import { asDocId, asDocVersion } from '@monstera/shared';
import type { Page } from '@playwright/test';

import { paintedIn } from './agreementLetters.js';
import { bridge } from './pageBridge.js';
import { expect, test } from './renderedTest.js';
import { pageShown } from './settled.js';

/**
 * SELECTING A LINE WITH HEBREW IN IT (ADR-0280's correction of 2026-12-20): it begins at its right, so a hand drags from
 * there, and what is selected, shown, copied and marked is the line as typed.
 *
 * The lines are stated as the engine reports them, its backwards advances included, which is what a drag met before the
 * correction: every point of the line meant its first letter, and one line's drag selected to the page's end.
 */

const HEBREW = 'שם המטופלת נועה דוגמה';
const MIXED = 'קוד DEMO-2026 נשלח';
const ENGLISH = 'The word שלום means peace';
const LAST = 'Plain words below it';

/** Each line, and which way it runs where the kernel says so. */
const LINES = [
  { text: HEBREW, direction: 'rtl' },
  { text: MIXED, direction: 'rtl' },
  { text: ENGLISH, direction: 'ltr' },
  { text: LAST },
] as const;
const [X0, X1, SIZE] = [120, 420, 18];
const SIDE = 600;
const topOf = (index: number): number => 100 + index * 60;

/** Opens the page upright, or with its text running down the screen as a page turned a quarter has it. */
async function openLines(page: Page, sideways = false, observe?: (channel: string, params: unknown) => void): Promise<void> {
  await page.setViewportSize({ width: 1600, height: 1100 });
  const document = await PDFDocument.create();
  document.addPage([SIDE, SIDE]);
  const bytes = await document.save();
  const docId = asDocId('00000000-0000-4000-8000-0000000000f3');
  await bridge(
    page,
    {
      opens: [{ kind: 'opened', docId, version: asDocVersion(1), byteLength: bytes.byteLength, name: 'hebrew.pdf' }],
      documentBytes: new Map([[docId, bytes]]),
      viewModels: [{ pageCount: 1, rotations: [0] }],
      pageLinesPlaced: [
        LINES.map((line, index) => {
          const top = topOf(index);
          const step = Math.round(((X1 - X0) / line.text.length) * 100);
          const backwards = 'direction' in line && line.direction === 'rtl';
          const box = sideways ? { x0: SIDE - top - SIZE, y0: X0, x1: SIDE - top, y1: X1 } : { x0: X0, y0: top, x1: X1, y1: top + SIZE };
          const start = backwards ? X1 - step / 100 : X0;
          return {
            text: line.text,
            box,
            letters: {
              origin: sideways ? { x: SIDE - top - SIZE + 4, y: start } : { x: start, y: top + SIZE - 4 },
              direction: sideways ? { x: 0, y: 1 } : { x: 1, y: 0 },
              size: SIZE,
              advances: Array.from(line.text, () => (backwards ? -step : step)),
            },
            ...('direction' in line ? { direction: line.direction } : {}),
          };
        }),
      ],
    },
    observe,
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Open PDF…' }).click();
  await expect(page.locator('[data-text-layer="0"] [data-text-line]')).toHaveCount(LINES.length);
  await pageShown(page);
}

/** Where line `index`'s words are on screen: its text's extent, which the fit makes the box the engine stated. */
async function boxOf(page: Page, index: number): Promise<{ x: number; y: number; width: number; height: number }> {
  return page.locator(`[data-text-layer="0"] [data-text-line="${String(index)}"]`).evaluate((line) => {
    const range = document.createRange();
    range.selectNodeContents(line);
    const { x, y, width, height } = range.getBoundingClientRect();
    return { x, y, width, height };
  });
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<string> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 });
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  return page.evaluate(() => document.getSelection()?.toString() ?? '');
}

/** A painted shape's extent. */
const extent = (shape: readonly { x: number; y: number }[]): { left: number; right: number } => ({
  left: Math.min(...shape.map((point) => point.x)),
  right: Math.max(...shape.map((point) => point.x)),
});

for (const [index, name] of [[0, 'of Hebrew'], [1, 'of Hebrew with a code in it']] as const) {
  test(`a drag along a line ${name}, from its right end to its left, selects that line and paints it`, async ({ page }) => {
    await openLines(page);
    const box = await boxOf(page, index);
    const middle = box.y + box.height / 2;
    expect(await drag(page, { x: box.x + box.width - 1, y: middle }, { x: box.x + 1, y: middle })).toBe(LINES[index].text);
    const shapes = (await paintedIn(page, 'selection')).map(extent);
    const width = Math.max(...shapes.map((each) => each.right)) - Math.min(...shapes.map((each) => each.left));
    expect(Math.abs(width - box.width)).toBeLessThan(1);
    // PAST EACH END AS WELL: from the paper at its right to the paper at its left.
    expect(await drag(page, { x: box.x + box.width + 12, y: middle }, { x: box.x - 12, y: middle })).toBe(LINES[index].text);
  });
}

test('a drag begun in the middle of the line and taken to its left end selects from there to the line’s end, and no more', async ({ page }) => {
  await openLines(page);
  const box = await boxOf(page, 0);
  const middle = box.y + box.height / 2;
  const selected = await drag(page, { x: box.x + box.width / 2, y: middle }, { x: box.x - 10, y: middle });
  expect(selected.length).toBeGreaterThan(5);
  expect(selected.length).toBeLessThan(HEBREW.length - 5);
  expect(HEBREW.endsWith(selected)).toBe(true);
  const [shape] = await paintedIn(page, 'selection');
  const layer = await page.locator('[data-text-layer="0"]').boundingBox();
  // PAINTED ON THE LEFT HALF, where those words are.
  expect(extent(shape ?? []).left + (layer?.x ?? 0)).toBeLessThan(box.x + 2);
  expect(extent(shape ?? []).right + (layer?.x ?? 0)).toBeLessThan(box.x + box.width * 0.6);
});

test('a run that ends inside the code is painted as its two pieces, with the words between them left clear', async ({ page }) => {
  await openLines(page);
  await page.evaluate(() => {
    const text = document.querySelector('[data-text-line="1"]')?.firstChild;
    if (!(text instanceof Text)) throw new Error('no line');
    document.getSelection()?.setBaseAndExtent(text, 0, text, 'קוד DEMO'.length);
  });
  const shapes = (await paintedIn(page, 'selection')).map(extent).sort((a, b) => a.left - b.left);
  expect(shapes).toHaveLength(2);
  expect((shapes[1]?.left ?? 0) - (shapes[0]?.right ?? 0)).toBeGreaterThan(20);
});

test('a markup from a Hebrew selection goes from its right end to its left', async ({ page }) => {
  const sent: string[] = [];
  await openLines(page, false, (channel, params) => {
    if (channel === 'document.execute') sent.push(JSON.stringify(params));
  });
  const box = await boxOf(page, 0);
  const middle = box.y + box.height / 2;
  await drag(page, { x: box.x + box.width - 1, y: middle }, { x: box.x + 1, y: middle });
  await page.mouse.click(box.x + box.width / 2, middle, { button: 'right' });
  await page.getByRole('menu').getByRole('menuitem', { name: 'Highlight', exact: true }).click();
  await expect.poll(() => sent.length).toBe(1);
  const [from, to] = ['from', 'to'].map((end) => Number(new RegExp(`"${end}":\\{"x":([-\\d.]+)`, 'u').exec(sent[0] ?? '')?.[1]));
  expect(Math.abs((from ?? 0) - X1)).toBeLessThan(1);
  expect(Math.abs((to ?? 0) - X0)).toBeLessThan(1);
});

test('on a line of English the Hebrew word is selected by a double click and the line by a drag from its left', async ({ page }) => {
  await openLines(page);
  const box = await boxOf(page, 2);
  const middle = box.y + box.height / 2;
  expect(await drag(page, { x: box.x + 1, y: middle }, { x: box.x + box.width - 1, y: middle })).toBe(ENGLISH);
  const word = await page.evaluate(() => {
    const text = document.querySelector('[data-text-line="2"]')?.firstChild;
    if (!(text instanceof Text)) throw new Error('no line');
    const range = document.createRange();
    range.setStart(text, text.data.indexOf('שלום'));
    range.setEnd(text, text.data.indexOf('שלום') + 4);
    const rect = range.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  });
  await page.mouse.click(10, 10);
  await page.mouse.dblclick(word.x, word.y);
  expect((await page.evaluate(() => document.getSelection()?.toString() ?? '')).trim()).toBe('שלום');
});

test('CONTROL: the line with no Hebrew is still placed by its letters, with no direction of its own', async ({ page }) => {
  await openLines(page);
  expect(await page.locator('[data-text-line="3"]').getAttribute('dir')).toBeNull();
  const box = await boxOf(page, 3);
  expect(await drag(page, { x: box.x + 1, y: box.y + box.height / 2 }, { x: box.x + box.width - 1, y: box.y + box.height / 2 })).toBe(LAST);
});

test('on a page whose text runs down the screen, a drag from the line’s start to its end selects the line', async ({ page }) => {
  await openLines(page, true);
  const box = await boxOf(page, 0);
  expect(box.height).toBeGreaterThan(box.width * 5);
  const across = box.x + box.width / 2;
  // ITS RIGHT END IS AT THE FOOT, where a quarter turn with the clock takes it.
  expect(await drag(page, { x: across, y: box.y + box.height - 2 }, { x: across, y: box.y + 2 })).toBe(HEBREW);
});
