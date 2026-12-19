// @ts-check
/**
 * The steps of the owner's list of 2026-12-19, each driven in the running app with a real mouse and keyboard and read
 * back from the file it saved. ONE DEFINITION AND TWO CALLERS: the full walk runs every one of them
 * (`everyToolWalk.mjs`), and `releaseItemsWalk.mjs` runs the ones it is named, so a step tried while its feature is built
 * is the step the release is walked by.
 *
 * The documents and the pictures are made here; no user's file is read.
 */
import { existsSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

import { PDFDocument, PDFName, PDFRawStream, StandardFonts } from '@cantoo/pdf-lib';
import { expect } from '@playwright/test';

import { savedMarks, savedWords } from './savedPdf.mjs';

/** @typedef {Pick<Awaited<ReturnType<typeof import('./liveWalk.mjs').startWalk>>, 'app' | 'page' | 'output' | 'open' | 'saveTo' | 'command' | 'step'>} Walk */

/**
 * A PNG with its own alpha, `width` by `height`, each pixel as `pixel` says.
 *
 * @param {number} width @param {number} height @param {(x: number, y: number) => readonly [number, number, number, number]} pixel
 */
export function pngOf(width, height, pixel) {
  /** @param {string} type @param {Uint8Array} data */
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) raw.set(pixel(x, y), y * (width * 4 + 1) + 1 + x * 4);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** A document of `pages` pages, each saying which it is. @param {string} path @param {number} pages */
async function madeDocument(path, pages) {
  const made = await PDFDocument.create();
  const font = await made.embedFont(StandardFonts.Helvetica);
  for (let at = 1; at <= pages; at += 1) {
    made.addPage([400, 560]).drawText(`Quarterly figures, page ${String(at)}`, { font, size: 16, x: 40, y: 500 });
  }
  writeFileSync(path, await made.save());
}

/** How many copies of a picture with transparency a saved file holds, by pdf-lib: only such a picture has a soft mask. @param {string} path */
async function maskedPictures(path) {
  const document = await PDFDocument.load(await readFile(path), { updateMetadata: false });
  return document.context
    .enumerateIndirectObjects()
    .filter(([, object]) => object instanceof PDFRawStream && object.dict.has(PDFName.of('SMask'))).length;
}

/**
 * What the app's open file window is asked for, answered with `paths` in turn. @param {Walk} walk @param {readonly string[]} paths
 * @returns {Promise<() => Promise<{ filters: unknown }[]>>} what it was asked, so far
 */
async function answerOpenWindow({ app }, paths) {
  await app.evaluate(({ dialog }, answers) => {
    const left = [...answers];
    /** @type {{ filters: unknown }[]} */
    const asked = [];
    Reflect.set(globalThis, 'monsteraWalkAsked', asked);
    dialog.showOpenDialog = async (/** @type {unknown[]} */ ...args) => {
      const options = /** @type {{ filters?: unknown }} */ (args.at(-1));
      asked.push({ filters: options.filters });
      const next = left.shift();
      return next === undefined ? { canceled: true, filePaths: [] } : { canceled: false, filePaths: [next] };
    };
  }, paths);
  return () => app.evaluate(() => /** @type {{ filters: unknown }[]} */ (Reflect.get(globalThis, 'monsteraWalkAsked')));
}

/** The colour page `index` is drawn in on screen at a fraction of it. @param {Walk} walk @param {number} index @param {number} x @param {number} y */
async function shownColour({ page }, index, x, y) {
  const canvas = page.locator(`.m-page-list:visible canvas[data-page-canvas="${String(index)}"]`);
  await canvas.scrollIntoViewIfNeeded();
  return canvas.evaluate(
    (element, at) => {
      const drawn = /** @type {{ width: number, height: number, getContext: (kind: string) => { getImageData: (x: number, y: number, w: number, h: number) => { data: number[] } } | null }} */ (
        /** @type {unknown} */ (element)
      );
      const context = drawn.getContext('2d');
      if (context === null || drawn.width === 0) return 'undrawn';
      const [r = 0, g = 0, b = 0] = context.getImageData(Math.floor(at.x * drawn.width), Math.floor(at.y * drawn.height), 1, 1).data;
      if (r > 230 && g > 230 && b > 230) return 'white';
      return r > g + 60 && r > b + 60 ? 'red' : b > r + 60 && b > g + 60 ? 'blue' : `${String(r)},${String(g)},${String(b)}`;
    },
    { x, y },
  );
}

/** Saves the open document as a copy at `path` and waits until it is on disk. @param {Walk} walk @param {string} path */
async function saveCopy({ saveTo, command }, path) {
  await saveTo(path);
  await command('Save a copy…');
  await expect.poll(() => existsSync(path), { timeout: 30_000 }).toBe(true);
}

/**
 * A picture as the watermark (ADR-0300): chosen, added, changed, removed, each read from the saved file.
 *
 * The picture's left half is red, its right half blue and its top right quarter transparent, so what is on the page says
 * where it is, which way up, and whether its transparency came through.
 *
 * @param {Walk} walk
 */
export async function walkPictureWatermark(walk) {
  const { page, output, open, command, step } = walk;
  const original = join(output, 'input-picture-watermark.pdf');
  const picture = join(output, 'Company logo.png');
  const broken = join(output, 'Not a picture.png');
  const added = join(output, 'picture-watermark-added.pdf');
  const changed = join(output, 'picture-watermark-changed.pdf');
  const removed = join(output, 'picture-watermark-removed.pdf');
  await madeDocument(original, 2);
  writeFileSync(picture, pngOf(400, 200, (x, y) => (x < 200 ? [220, 0, 0, 255] : y < 100 ? [0, 0, 0, 0] : [0, 0, 220, 255])));
  writeFileSync(broken, 'plain words under a picture’s name');
  const window = () => page.getByRole('dialog', { name: 'Watermark', exact: true });

  await step('PICTURE WATERMARK: chosen in the file window, added on every page, drawn on both, saved, READ BACK as one picture', async () => {
    await open(original);
    const asked = await answerOpenWindow(walk, [broken, picture]);
    await command('Watermark…');
    await window().getByRole('button', { name: 'Picture', exact: true }).click();
    await window().getByRole('button', { name: 'Choose a picture…', exact: true }).click();
    // A FILE THAT IS NO PICTURE, whatever its name says, is SAID, and the window comes back on Picture.
    const problem = page.getByRole('dialog').filter({ hasText: 'is not a JPEG or PNG' });
    await expect(problem).toBeVisible({ timeout: 30_000 });
    const said = await problem.innerText();
    await page.keyboard.press('Escape');
    await window().getByRole('button', { name: 'Choose a picture…', exact: true }).click();
    await expect(window().getByText('Company logo.png')).toBeVisible({ timeout: 30_000 });
    await window().getByLabel('Opacity (%)', { exact: true }).fill('100');
    await window().getByLabel('Size (% of the page)', { exact: true }).fill('80');
    await window().getByRole('button', { name: 'All pages', exact: true }).click();
    await window().getByRole('button', { name: 'Add watermark', exact: true }).click();
    await expect(window()).toHaveCount(0, { timeout: 30_000 });

    // 80% OF 400 WIDE IS 320 x 160 about the middle: red left, blue low right, the page's white through the clear quarter.
    for (const index of [0, 1]) {
      await expect.poll(() => shownColour(walk, index, 0.3, 0.55), { timeout: 30_000 }).toBe('red');
      expect([await shownColour(walk, index, 0.7, 0.55), await shownColour(walk, index, 0.7, 0.45)]).toStrictEqual(['blue', 'white']);
    }
    await saveCopy(walk, added);
    const marks = (await savedMarks(added)).map((each) => each.marks);
    expect(marks).toStrictEqual([0, 1].map(() => [{ kind: 'Watermark', settings: { opacity: 1, rotationDegrees: 0, scale: 0.8 } }]));
    expect(await maskedPictures(added)).toBe(1);
    const filters = await asked();
    expect(filters).toStrictEqual([0, 1].map(() => ({ filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png'] }] })));
    return { said, marks, copies: 1 };
  });

  await step('PICTURE WATERMARK: the saved file REOPENED, its look changed with no file chosen, saved, READ BACK the same picture', async () => {
    await open(added);
    await answerOpenWindow(walk, []);
    await command('Edit watermark…');
    await expect(window().getByText('The picture already on the pages.')).toBeVisible({ timeout: 30_000 });
    await expect(window().getByLabel('Size (% of the page)', { exact: true })).toHaveValue('80');
    await window().getByLabel('Size (% of the page)', { exact: true }).fill('40');
    await window().getByLabel('Angle (degrees)', { exact: true }).fill('90');
    await window().getByRole('button', { name: 'Apply changes', exact: true }).click();
    await expect(window()).toHaveCount(0, { timeout: 30_000 });
    // SMALLER: where the larger one was red is the page again.
    await expect.poll(() => shownColour(walk, 0, 0.2, 0.55), { timeout: 30_000 }).toBe('white');
    await saveCopy(walk, changed);
    const marks = (await savedMarks(changed)).map((each) => each.marks);
    expect(marks).toStrictEqual([0, 1].map(() => [{ kind: 'Watermark', settings: { opacity: 1, rotationDegrees: 90, scale: 0.4 } }]));
    expect(await maskedPictures(changed)).toBe(1);
    return { marks };
  });

  await step('PICTURE WATERMARK: removed and saved, the picture is out of the file; Undo puts it back on the page', async () => {
    await open(changed);
    await command('Remove watermark');
    await expect.poll(() => shownColour(walk, 0, 0.5, 0.52), { timeout: 30_000 }).toBe('white');
    await saveCopy(walk, removed);
    expect((await savedMarks(removed)).map((each) => each.marks)).toStrictEqual([[], []]);
    expect(await maskedPictures(removed)).toBe(0);
    expect((await savedWords(removed)).every((words, at) => words.includes(`page ${String(at + 1)}`))).toBe(true);
    await page.keyboard.press('Control+z');
    await expect.poll(() => shownColour(walk, 0, 0.5, 0.52), { timeout: 30_000 }).not.toBe('white');
    return { copies: 0 };
  });
}

/**
 * One redaction mark of two applied from its own menu: the two overlap, so a burn-in that took every mark it touched
 * would take the second line as well.
 *
 * @param {Walk} walk
 */
export async function walkOneRedaction(walk) {
  const { page, output, open, command, step } = walk;
  const original = join(output, 'input-one-redaction.pdf');
  const saved = join(output, 'one-redaction-applied.pdf');
  const made = await PDFDocument.create();
  const font = await made.embedFont(StandardFonts.Helvetica);
  const sheet = made.addPage([400, 560]);
  sheet.drawText('Account ALPHA7731 closed', { font, size: 16, x: 40, y: 460 });
  sheet.drawText('Account BRAVO8842 open', { font, size: 16, x: 40, y: 430 });
  sheet.drawText('This line is under no mark', { font, size: 16, x: 40, y: 300 });
  made.setTitle('Accounts');
  made.setAuthor('Author of the accounts');
  writeFileSync(original, await made.save());

  await step('ONE REDACTION: the first of two overlapping marks applied from its menu; saved, READ BACK its words gone and the other mark still a mark', async () => {
    await open(original);
    const canvas = page.locator('.m-page-list:visible canvas[data-page-canvas="0"]');
    const box = await canvas.boundingBox();
    if (box === null) throw new Error('page 1 is not drawn');
    const scale = box.width / 400;
    /** @param {number} x @param {number} y */
    const at = (x, y) => ({ x: box.x + x * scale, y: box.y + (560 - y) * scale });
    /** @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 */
    const mark = async (x0, y0, x1, y1) => {
      const [from, to] = [at(x0, y0), at(x1, y1)];
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(800);
    };
    // THE TOOL STAYS ON for the second mark, as it does for a hand.
    await command('Mark an area for redaction');
    await mark(34, 480, 250, 448);
    // FROM INSIDE THE FIRST MARK'S LOWER EDGE, over the second line.
    await mark(150, 452, 260, 424);
    await expect(page.locator('[data-annotation-kind="redact"]')).toHaveCount(2, { timeout: 30_000 });
    // THE SECOND ONE SELECTED, AND THE FIRST PRESSED: the menu is the pressed one's.
    await command('Select annotations');
    const other = at(200, 432);
    await page.mouse.click(other.x, other.y);
    await page.waitForTimeout(800);
    const press = at(60, 466);
    await page.mouse.click(press.x, press.y, { button: 'right' });
    await page.getByRole('menuitem', { name: 'Apply this mark', exact: true }).click();
    const window = page.getByRole('dialog', { name: 'Apply redactions', exact: true });
    await expect(window).toContainText('Only the one mark you chose, on page 1, will be removed. The other mark stays a mark', { timeout: 30_000 });
    await window.getByRole('button', { name: 'Apply this mark', exact: true }).click();
    await expect(window).toHaveCount(0, { timeout: 30_000 });

    await walk.saveTo(saved);
    await command('Save a copy…');
    // ONE MARK IS STILL A MARK, so the save asks about it, and it is left.
    const pending = page.getByRole('dialog', { name: 'Redactions not applied', exact: true });
    await expect(pending).toContainText('One part of this document is marked', { timeout: 30_000 });
    await pending.getByRole('button', { name: 'Export without applying', exact: true }).click();
    await expect.poll(() => existsSync(saved), { timeout: 30_000 }).toBe(true);

    const words = (await savedWords(saved))[0] ?? '';
    expect(words).not.toContain('ALPHA7731');
    expect(words).toContain('BRAVO8842');
    expect(words).toContain('under no mark');
    const read = await PDFDocument.load(await readFile(saved), { updateMetadata: false });
    const left = read.getPage(0).node.Annots()?.asArray().length ?? 0;
    expect(left).toBe(1);
    expect([read.getTitle(), read.getAuthor()]).toStrictEqual([undefined, undefined]);
    await page.keyboard.press('Control+z');
    await expect.poll(() => page.locator('[data-text-layer="0"]:visible').innerText(), { timeout: 30_000 }).toContain('ALPHA7731');
    return { words, marksLeft: left };
  });
}

/** Every item's steps by the name `releaseItemsWalk.mjs` takes. @type {Readonly<Record<string, (walk: Walk) => Promise<void>>>} */
export const RELEASE_ITEMS = {
  'picture-watermark': walkPictureWatermark,
  'one-redaction': walkOneRedaction,
};
