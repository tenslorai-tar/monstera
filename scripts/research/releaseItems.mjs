// @ts-check
/**
 * The steps of the owner's list of 2026-12-19, each driven in the running app with a real mouse and keyboard and read
 * back from the file it saved. ONE DEFINITION AND TWO CALLERS: the full walk runs every one of them
 * (`everyToolWalk.mjs`), and `releaseItemsWalk.mjs` runs the ones it is named, so a step tried while its feature is built
 * is the step the release is walked by.
 *
 * The documents and the pictures are made here; no user's file is read.
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, StandardFonts, beginText, endText, setFontAndSize, setTextMatrix, setTextRenderingMode, showText } from '@cantoo/pdf-lib';
import { expect } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';

import { SCAN_LINES, SCAN_NAME, SCAN_TABLE_CELLS, rtlScan, writeLayerAsBefore } from '../lib/rtlScan.mjs';
import { bindNativeEngine } from '../lib/nativeEngine.mjs';
import { pdfiumLibrary } from '../provision/pdfium.mjs';
import { root, writesDone, writesLanded } from './liveWalk.mjs';
import { savedMarks, savedWords } from './savedPdf.mjs';
import { signAndSave, walkCertificate } from './walkSigning.mjs';

/** @typedef {Pick<Awaited<ReturnType<typeof import('./liveWalk.mjs').startWalk>>, 'app' | 'page' | 'output' | 'open' | 'saveTo' | 'pickFiles' | 'command' | 'step'>} Walk */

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

/**
 * Signed documents: an export leaves nothing in the file, a file with bytes before the PDF is saved with its signature
 * kept, and Check signatures says what was added after a signature, however much and however it came to be there.
 *
 * The certificate is one the walk makes; no person's is read.
 *
 * @param {Walk} walk
 */
export async function walkSignedDocuments(walk) {
  const { page, output, open, command, saveTo, step } = walk;
  const certificate = walkCertificate(output);
  const signed = join(output, 'input-signed.pdf');
  /**
   * What the Signatures window says, once `says` is in it, and that it offers the signed version or does not.
   * @param {string} says @param {0 | 1} offered
   */
  const checked = async (says, offered) => {
    await command('Check signatures');
    const window = page.getByRole('dialog', { name: 'Signatures', exact: true });
    await expect(window).toContainText(says, { timeout: 60_000 });
    await expect(window.getByRole('button', { name: 'Save this signed version…', exact: true })).toHaveCount(offered, { timeout: 60_000 });
    const said = (await window.innerText()).replaceAll(/\s+/gu, ' ');
    await page.keyboard.press('Escape');
    await expect(window).toHaveCount(0);
    return said;
  };
  /** How many revisions a file holds, by the marks each one ends in. @param {string} path */
  const revisions = (path) => readFileSync(path).toString('latin1').split('startxref').length - 1;
  /** Draws a rectangle on page 1 with its corner `down` pixels from the top, and waits for it to be in. @param {number} down */
  const rectangle = async (down) => {
    await command('Rectangle');
    const before = await writesDone(page);
    const box = await page.locator('.m-page-list:visible canvas[data-page-canvas="0"]').boundingBox();
    if (box === null) throw new Error('page 1 is not drawn');
    await page.mouse.move(box.x + 120, box.y + down);
    await page.mouse.down();
    await page.mouse.move(box.x + 220, box.y + down + 50, { steps: 8 });
    await page.mouse.up();
    await writesLanded(page, before);
    // THE TOOL PUT DOWN, so the next time it is chosen turns it on and not off.
    await command('Select annotations');
  };

  await step('SIGNED: exported with a change that is then undone, and saved; READ BACK one revision after the signature, the signature kept', async () => {
    await madeDocument(signed, 2);
    await open(signed);
    await signAndSave(walk, certificate, 'I approve this document', signed);
    const before = readFileSync(signed);
    const exported = join(output, 'signed-exported.pdf');
    await rectangle(200);
    await saveCopy(walk, exported);
    const undoing = await writesDone(page);
    await page.keyboard.press('Control+z');
    await writesLanded(page, undoing);
    await rectangle(300);
    await page.keyboard.press('Control+S');
    await expect.poll(() => readFileSync(signed).length, { timeout: 30_000 }).toBeGreaterThan(before.length);
    await page.waitForTimeout(500);
    // THE SIGNED BYTES ARE THE FILE'S FIRST ONES, and one revision follows: the export added none of its own.
    expect(readFileSync(signed).subarray(0, before.length).equals(before)).toBe(true);
    const after = { signed: Buffer.from(before).toString('latin1').split('startxref').length - 1, saved: revisions(signed) };
    expect(after.saved).toBe(after.signed + 1);
    /** Where page 1's rectangles are, from the top edge each one has. @param {string} path */
    const squares = async (path) => {
      const document = await PDFDocument.load(await readFile(path), { updateMetadata: false });
      const each = document.getPage(0).node.Annots()?.asArray().map((ref) => document.context.lookup(ref, PDFDict)) ?? [];
      return each.filter((one) => one.lookup(PDFName.of('Subtype')) === PDFName.of('Square')).map((one) => Math.round(one.lookup(PDFName.of('Rect'), PDFArray).lookup(3, PDFNumber).asNumber()));
    };
    // THE EXPORT HOLDS THE UNDONE RECTANGLE and the file holds the other: the control that the export was of that change.
    const [kept, saved] = [await squares(exported), await squares(signed)];
    expect([kept.length, saved.length]).toStrictEqual([1, 1]);
    expect(kept[0]).toBeGreaterThan(saved[0] ?? 0);
    return { ...after, said: await checked('Intact, but something was added to the document afterwards', 1) };
  });

  await step('SIGNED: a signed file with bytes before the PDF is changed and saved with no question; READ BACK its signature kept', async () => {
    // SIGNED AS ANOTHER PROGRAM LEAVES IT, by the kernel as built: this app's own signing writes the file anew without them.
    const { applySignDocument } = await import('../../packages/kernel/dist/signpdfWriter.js');
    const plain = join(output, 'input-led.pdf');
    await madeDocument(plain, 2);
    const led = Uint8Array.from(Buffer.concat([Buffer.from('Delivered by a mail gateway\r\n\r\n'), readFileSync(plain)]));
    const bytes = await applySignDocument(led, { kind: 'signDocument', bytes: Uint8Array.from(readFileSync(certificate.path)), passphrase: certificate.password, name: 'Walk Certifier' });
    writeFileSync(plain, bytes);
    await open(plain);
    await checked('Unchanged since it was signed', 0);
    await rectangle(200);
    await page.keyboard.press('Control+S');
    await expect.poll(() => readFileSync(plain).length, { timeout: 30_000 }).toBeGreaterThan(bytes.length);
    expect(readFileSync(plain).subarray(0, bytes.length).equals(Buffer.from(bytes))).toBe(true);
    return { said: await checked('Intact, but something was added to the document afterwards', 1) };
  });

  await step('SIGNED: a file changed on disk while it is open is said to have changed, and said no longer once it is opened again', async () => {
    const path = join(output, 'input-tail.pdf');
    await madeDocument(path, 1);
    await open(path);
    await signAndSave(walk, certificate, 'I approve this document', path);
    expect(await checked('Unchanged since it was signed', 0)).not.toContain('Another program has changed this file');
    appendFileSync(path, '% added by another program\n');
    const told = await checked('Another program has changed this file since you opened it', 0);
    const again = join(output, 'input-tail-short.pdf');
    writeFileSync(again, readFileSync(path));
    await open(again);
    const short = await checked('Intact, but something was added to the document afterwards', 1);
    expect(short).not.toContain('Another program has changed this file');
    // MORE THAN A READER LOOKS BACK FOR, so the document is rebuilt: the version that was signed is still there, and said so.
    const long = join(output, 'input-tail-long.pdf');
    writeFileSync(long, Buffer.concat([readFileSync(path), Buffer.from(`% ${'y'.repeat(3000)}\n`)]));
    await open(long);
    const rebuilt = await checked('The version that was signed is still in the file, unchanged', 1);
    const version = join(output, 'signed-version.pdf');
    await saveTo(version);
    await command('Check signatures');
    const window = page.getByRole('dialog', { name: 'Signatures', exact: true });
    await window.getByRole('button', { name: 'Save this signed version…', exact: true }).click({ timeout: 60_000 });
    await expect.poll(() => existsSync(version), { timeout: 30_000 }).toBe(true);
    await open(version);
    await checked('Unchanged since it was signed', 0);
    return { told, short, rebuilt };
  });
}

/**
 * Hebrew recognised and read in the order it was typed (ADR-0301), by the app and by PDFium, which is the viewer in Chrome
 * and Edge; and a file an earlier version recognised read again, beside pages whose text is not Monstera's to replace.
 *
 * @param {Walk} walk
 */
export async function walkRightToLeftRecognition(walk) {
  const { app, page, output, open, command, saveTo, step } = walk;
  const { openPdfium, pageText, pdfiumWriter } = await import('../../packages/kernel/dist/pdfiumFfi.js');
  const { glyphlessFont } = await import('../../packages/kernel/dist/ocrTextLayer.js');
  bindNativeEngine(root);
  openPdfium(pdfiumLibrary(root));
  const printed = [...SCAN_LINES.map((line) => ('bullet' in line ? `• ${line.typed}` : line.typed)), ...SCAN_TABLE_CELLS.flat()];
  const backwards = Array.from(SCAN_NAME.split(' ')[1] ?? '').reverse().join('');

  /** Every page's text as PDFium reads the saved file. @param {string} path */
  const readByPdfium = async (path) => {
    const session = await pdfiumWriter.open(new Uint8Array(readFileSync(path)));
    try {
      const pages = (await PDFDocument.load(readFileSync(path), { updateMetadata: false })).getPageCount();
      const texts = [];
      for (let at = 0; at < pages; at += 1) texts.push((await pageText(session, at)).replaceAll('\r', ''));
      return texts;
    } finally {
      await pdfiumWriter.close(session);
    }
  };
  /** @param {string} text @param {string} words */
  const times = (text, words) => text.split(words).length - 1;
  /** The recognition's window with Hebrew and English chosen, and its way on pressed. */
  const recognise = async () => {
    const window = page.getByRole('dialog', { name: 'Recognise text', exact: true });
    await expect(window).toBeVisible({ timeout: 30_000 });
    for (const language of ['heb', 'eng']) await window.locator(`[data-ocr-language="${language}"]`).check();
    await window.getByRole('button', { name: 'Recognise', exact: true }).click();
  };
  /** What the app says once it has read, with the window answered. */
  const told = async () => {
    const window = page.getByRole('dialog', { name: 'Recognition', exact: true });
    await expect(window).toBeVisible({ timeout: 180_000 });
    const said = (await window.innerText()).replaceAll(/\s+/gu, ' ');
    await window.getByRole('button', { name: 'OK', exact: true }).click();
    await expect(window).toHaveCount(0);
    return said;
  };
  /** The find bar's count for `words` across the document. @param {string} words */
  const found = async (words) => {
    await page.keyboard.press('Control+F');
    await page.locator('[data-find-input]').fill(words);
    await page.getByRole('button', { name: 'Search all pages', exact: true }).click();
    const said = page.locator('.m-find-bar').getByText(/in this document/u).first();
    await expect(said).toBeVisible({ timeout: 60_000 });
    const text = await said.innerText();
    await page.keyboard.press('Escape');
    return /Nothing/u.test(text) ? 0 : Number.parseInt(text.replaceAll(/\D/gu, ''), 10);
  };
  const saved = join(output, 'hebrew-recognised.pdf');

  await step('HEBREW: a scan recognised and saved; READ BACK every line as printed, its name twice, its bullets at the right', async () => {
    const scan = join(output, 'input-hebrew.pdf');
    writeFileSync(scan, (await rtlScan(root)).bytes);
    await open(scan);
    await command('Make scanned pages searchable');
    await recognise();
    await told();
    await saveCopy(walk, saved);
    const [text = ''] = await readByPdfium(saved);
    expect(printed.filter((typed) => !text.includes(typed))).toStrictEqual([]);
    expect([times(text, SCAN_NAME), times(text, backwards)]).toStrictEqual([2, 0]);
    return { text };
  });

  await step('HEBREW: the saved file reopened; its words found, a line selected and copied as typed, Edit text offers it as typed', async () => {
    await open(saved);
    expect([await found(SCAN_NAME), await found('15/06/2026'), await found(backwards)]).toStrictEqual([2, 1, 0]);
    const line = page.locator('[data-text-layer="0"]:visible [data-text-line]', { hasText: `שם: ${SCAN_NAME}` }).first();
    await line.scrollIntoViewIfNeeded();
    const box = await line.boundingBox();
    if (box === null) throw new Error('the line is not drawn');
    await app.evaluate(({ clipboard }) => clipboard.writeText('nothing copied'));
    // FROM ITS RIGHT END TO ITS LEFT, as a hand selects a line of Hebrew.
    await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 1, box.y + box.height / 2, { steps: 15 });
    await page.mouse.up();
    await page.keyboard.press('Control+C');
    const clipboard = () => app.evaluate(({ clipboard: held }) => held.readText());
    await expect.poll(clipboard, { timeout: 10_000 }).not.toBe('nothing copied');
    const copied = (await clipboard()).trim();
    expect(copied).toBe(`שם: ${SCAN_NAME}`);
    // THE BLOCK UNDER THAT LINE opened in the editor, which shows the words it was given.
    await command('Edit text on the page');
    const blocks = page.locator('[data-text-edit-layer="0"] [data-text-block]');
    await expect(blocks.first()).toBeVisible({ timeout: 60_000 });
    await page.mouse.click(box.x + box.width - 20, box.y + box.height / 2);
    const surface = page.locator('[data-kit-surface]');
    await expect(surface).toBeVisible({ timeout: 30_000 });
    const offered = (await surface.innerText()).replaceAll(/\s+/gu, ' ');
    await page.keyboard.press('Escape');
    await expect(surface).toHaveCount(0, { timeout: 30_000 });
    await command('Edit text on the page');
    expect([offered.includes(`שם: ${SCAN_NAME}`), offered.includes(backwards)]).toStrictEqual([true, false]);
    return { copied, offered };
  });

  await step('HEBREW: exported to Word, PowerPoint and Excel; READ BACK the name, the list and the table’s cells as typed', async () => {
    await open(saved);
    /** @type {Record<string, number>} */
    const held = {};
    for (const [title, name] of /** @type {const} */ ([['Export to Word…', 'hebrew.docx'], ['Export to PowerPoint…', 'hebrew.pptx']])) {
      const path = join(output, name);
      await saveTo(path);
      await command(title);
      await page.getByRole('dialog').getByRole('button', { name: 'Choose where to save…', exact: true }).click();
      await expect.poll(() => existsSync(path) && readFileSync(path).length > 0, { timeout: 120_000 }).toBe(true);
      await page.waitForTimeout(1000);
      const text = officeText(path);
      held[name] = times(text, SCAN_NAME);
      expect([name, times(text, SCAN_NAME), times(text, backwards), text.includes('לשתות הרבה מים')]).toStrictEqual([name, 2, 0, true]);
    }
    const sheet = join(output, 'hebrew.xlsx');
    await saveTo(sheet);
    await command('Export tables to Excel…');
    const window = page.getByRole('dialog', { name: 'Export tables to Excel' });
    await expect(window).toBeVisible({ timeout: 30_000 });
    await window.getByRole('button', { name: 'Choose where to save…' }).click();
    await expect.poll(() => existsSync(sheet) && readFileSync(sheet).length > 0, { timeout: 120_000 }).toBe(true);
    await page.waitForTimeout(1000);
    const cells = officeText(sheet);
    expect(SCAN_TABLE_CELLS.flat().filter((cell) => !cells.includes(cell))).toStrictEqual([]);
    return held;
  });

  await step('HEBREW: the name marked by search and burned in; READ BACK neither copy in the text, the rest of its lines kept', async () => {
    await open(saved);
    await command('Mark matches for redaction');
    const window = page.getByRole('dialog', { name: 'Mark matches for redaction', exact: true });
    await window.getByLabel('Find', { exact: true }).fill(SCAN_NAME);
    await window.getByRole('button', { name: 'Mark matches', exact: true }).click();
    // TWO NAMES, TWO MARKS, each over its whole name.
    await expect(page.locator('[data-annotation-kind="redact"]')).toHaveCount(2, { timeout: 30_000 });
    await command('Apply redactions');
    const ask = page.getByRole('dialog', { name: 'Apply redactions', exact: true });
    await ask.getByRole('button', { name: 'Apply redactions', exact: true }).click({ timeout: 30_000 });
    await expect(page.locator('[data-annotation-kind="redact"]')).toHaveCount(0, { timeout: 60_000 });
    const path = join(output, 'hebrew-redacted.pdf');
    await saveCopy(walk, path);
    const [text = ''] = await readByPdfium(path);
    expect([text.includes('דנה'), times(text, 'לדוגמה'), text.includes('הסכום עבור'), text.includes('15/06/2026')]).toStrictEqual([false, 1, true, true]);
    // AND THE PICTURE: recognised afresh, it holds no name to be read.
    await command('Make scanned pages searchable');
    await recognise();
    await page.getByRole('dialog', { name: 'Pages already recognised', exact: true }).getByRole('button', { name: 'Read all again', exact: true }).click({ timeout: 60_000 });
    await told();
    const again = join(output, 'hebrew-redacted-read-again.pdf');
    await saveCopy(walk, again);
    const [picture = ''] = await readByPdfium(again);
    // THE WORD AFTER THE SECOND NAME is still read beside the black box, so the picture was read at all.
    expect([picture.includes('דנה'), picture.includes('שולם')]).toStrictEqual([false, true]);
    return { text, picture };
  });

  await step('EARLIER LAYER: a file an earlier version recognised says so once; its pages read again and READ BACK as typed, each word once, and no other page’s text touched', async () => {
    const path = join(output, 'input-hebrew-earlier.pdf');
    const { bytes, lines } = await rtlScan(root);
    const document = await PDFDocument.load(bytes, { updateMetadata: false });
    const picture = document.getPage(0);
    // FOUR PAGES: one an earlier version read, one of real text, one another program gave hidden text, and a scan not read.
    const helvetica = await document.embedFont(StandardFonts.Helvetica);
    document.addPage([612, 792]).drawText('Real text of the document', { font: helvetica, size: 16, x: 60, y: 700 });
    const [other, fresh] = await document.copyPages(await PDFDocument.load(bytes, { updateMetadata: false }), [0, 0]);
    if (other === undefined || fresh === undefined) throw new Error('the scan was not copied');
    document.addPage(other);
    document.addPage(fresh);
    other.pushOperators(...hiddenWords(other, helvetica, OTHERS));
    writeLayerAsBefore(picture, glyphlessFont(document), lines);
    writeFileSync(path, await document.save({ useObjectStreams: false }));
    // THE CONTROL: what the file says before anything is done to it.
    const [before = ''] = await readByPdfium(path);
    expect([times(before, SCAN_NAME), times(before, backwards) > 0]).toStrictEqual([0, true]);

    await open(path);
    const said = page.getByText(/was recognised by an earlier version of Monstera/u);
    await expect(said).toHaveCount(1, { timeout: 60_000 });
    await page.getByRole('button', { name: 'Recognise again…', exact: true }).click();
    await recognise();
    const question = page.getByRole('dialog', { name: 'Pages already recognised', exact: true });
    await expect(question).toContainText('One scanned page has not been read yet', { timeout: 60_000 });
    const asked = (await question.innerText()).replaceAll(/\s+/gu, ' ');
    await question.getByRole('button', { name: 'Read all again', exact: true }).click();
    const outcome = await told();
    const read = join(output, 'hebrew-earlier-read-again.pdf');
    await saveCopy(walk, read);
    const [first = '', real = '', hidden = '', last = ''] = await readByPdfium(read);
    for (const text of [first, last]) expect([times(text, SCAN_NAME), times(text, backwards), times(text, '15/06/2026')]).toStrictEqual([2, 0, 1]);
    expect([real.trim(), hidden.trim()]).toStrictEqual(['Real text of the document', OTHERS.join('\n')]);
    // OPENED AGAIN, it has nothing left to say.
    await open(read);
    await page.waitForTimeout(3000);
    await expect(said).toHaveCount(0);
    return { asked, outcome };
  });
}

/** A page's worth of words, since a few over a picture are a photograph with a caption and not a page that has its text. */
const OTHERS = Array.from({ length: 18 }, (_, row) => `Hidden words of another program, line ${String(row + 1)} of its page`);

/** `rows` written on a page as another program's recognition leaves them: in its own font, neither filled nor stroked. @param {import('@cantoo/pdf-lib').PDFPage} page @param {import('@cantoo/pdf-lib').PDFFont} font @param {readonly string[]} rows */
function hiddenWords(page, font, rows) {
  const name = page.node.newFontDictionary('Hidden', font.ref);
  return [beginText(), setTextRenderingMode(3), setFontAndSize(name, 14), ...rows.flatMap((words, row) => [setTextMatrix(1, 0, 0, 1, 60, 740 - row * 36), showText(font.encodeText(words))]), endText()];
}

/** The text of every part of an office file, each paragraph or cell on its own line. @param {string} path */
function officeText(path) {
  return Object.entries(unzipSync(new Uint8Array(readFileSync(path))))
    .filter(([name]) => name.endsWith('.xml'))
    .map(([, part]) => strFromU8(part).replaceAll(/<\/(?:w:p|a:p|si|c)>/gu, '\n').replaceAll(/<[^>]+>/gu, ''))
    .join('\n');
}

/** Every item's steps by the name `releaseItemsWalk.mjs` takes. @type {Readonly<Record<string, (walk: Walk) => Promise<void>>>} */
export const RELEASE_ITEMS = {
  'picture-watermark': walkPictureWatermark,
  'one-redaction': walkOneRedaction,
  'signed-documents': walkSignedDocuments,
  'right-to-left-recognition': walkRightToLeftRecognition,
};
