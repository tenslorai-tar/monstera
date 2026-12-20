// @ts-check
/**
 * The steps of the owner's list of 2026-12-19, each driven in the running app with a real mouse and keyboard and read
 * back from the file it saved. ONE DEFINITION AND TWO CALLERS: the full walk runs every one of them
 * (`everyToolWalk.mjs`), and `releaseItemsWalk.mjs` runs the ones it is named, so a step tried while its feature is built
 * is the step the release is walked by.
 *
 * The documents and the pictures are made here; no user's file is read.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, StandardFonts, beginText, endText, rgb, setFontAndSize, setTextMatrix, setTextRenderingMode, showText } from '@cantoo/pdf-lib';
import { expect } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import sharp from 'sharp';

import { SCAN_LINES, SCAN_NAME, SCAN_TABLE_CELLS, rtlScan, writeLayerAsBefore } from '../lib/rtlScan.mjs';
import { RTL_RECOGNITION, refuseStaleBuild } from '../lib/buildFreshness.mjs';
import { bindNativeEngine } from '../lib/nativeEngine.mjs';
import { scannedCopy } from '../lib/scannedCopy.mjs';
import { pdfiumLibrary } from '../provision/pdfium.mjs';
import { root, startWalk, writesDone, writesLanded } from './liveWalk.mjs';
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
    await expect(page.locator('[data-annotation-kind="redact"]:visible')).toHaveCount(2, { timeout: 30_000 });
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
  refuseStaleBuild(root, RTL_RECOGNITION, 10);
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
  const told = () => recognitionTold(walk);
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
    await expect(page.locator('[data-annotation-kind="redact"]:visible')).toHaveCount(2, { timeout: 30_000 });
    await command('Apply redactions');
    const ask = page.getByRole('dialog', { name: 'Apply redactions', exact: true });
    await ask.getByRole('button', { name: 'Apply redactions', exact: true }).click({ timeout: 30_000 });
    await expect(page.locator('[data-annotation-kind="redact"]:visible')).toHaveCount(0, { timeout: 60_000 });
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

/** What the Recognition window says once it has read, with the window answered. @param {Walk} walk */
async function recognitionTold({ page }) {
  const window = page.getByRole('dialog', { name: 'Recognition', exact: true });
  await expect(window).toBeVisible({ timeout: 180_000 });
  const said = (await window.innerText()).replaceAll(/\s+/gu, ' ');
  await window.getByRole('button', { name: 'OK', exact: true }).click();
  await expect(window).toHaveCount(0);
  return said;
}

/**
 * A scanned list: its bullets read as bullets, kept through an edit and in Word; and the font its words are named in,
 * which is a font a person has and never the recognition layer's own.
 *
 * @param {Walk} walk
 */
export async function walkScannedList(walk) {
  const { page, output, open, command, saveTo, step } = walk;
  const items = ['Water the bed early', 'Order seeds in March', 'Check every label'];
  const saved = join(output, 'list-recognised.pdf');
  const { openPdfium, pageText, pdfiumWriter } = await import('../../packages/kernel/dist/pdfiumFfi.js');
  refuseStaleBuild(root, RTL_RECOGNITION, 10);
  bindNativeEngine(root);
  openPdfium(pdfiumLibrary(root));
  /** Page 1's lines as PDFium reads the saved file. @param {string} path */
  const linesOf = async (path) => {
    const session = await pdfiumWriter.open(new Uint8Array(readFileSync(path)));
    try {
      return (await pageText(session, 0)).split(/\r?\n/u).map((line) => line.trim()).filter((line) => line !== '');
    } finally {
      await pdfiumWriter.close(session);
    }
  };

  await step('SCANNED LIST: recognised and saved; READ BACK each item beginning with its bullet, and a line that begins with e kept', async () => {
    const drawn = await PDFDocument.create();
    const font = await drawn.embedFont(StandardFonts.Helvetica);
    const sheet = drawn.addPage([420, 300]);
    sheet.drawText('Garden plan', { font, size: 18, x: 40, y: 250 });
    items.forEach((words, at) => {
      sheet.drawCircle({ x: 45, y: 214 - at * 26, size: 2.6, color: rgb(0, 0, 0) });
      sheet.drawText(words, { font, size: 14, x: 60, y: 210 - at * 26 });
    });
    sheet.drawText('each visit ends at noon', { font, size: 14, x: 40, y: 110 });
    const path = join(output, 'input-list.pdf');
    writeFileSync(path, await scannedCopy(await drawn.save()));
    await open(path);
    await command('Make scanned pages searchable');
    const window = page.getByRole('dialog', { name: 'Recognise text', exact: true });
    await window.locator('[data-ocr-language="eng"]').check();
    for (const language of await window.locator('[data-ocr-language]:checked').evaluateAll((all) => all.map((each) => each.getAttribute('data-ocr-language')))) {
      if (language !== 'eng') await window.locator(`[data-ocr-language="${String(language)}"]`).uncheck();
    }
    await window.getByRole('button', { name: 'Recognise', exact: true }).click();
    await recognitionTold(walk);
    await saveCopy(walk, saved);
    const lines = await linesOf(saved);
    expect(lines).toStrictEqual(['Garden plan', ...items.map((words) => `• ${words}`), 'each visit ends at noon']);
    return { lines };
  });

  await step('SCANNED LIST: an item edited in the editor, which names a font a person has; saved, READ BACK its new words and every bullet', async () => {
    await open(saved);
    await command('Edit text on the page');
    const line = page.locator('[data-text-layer="0"]:visible [data-text-line]', { hasText: items[1] ?? '' }).first();
    await expect(page.locator('[data-text-edit-layer="0"] [data-text-block]').first()).toBeVisible({ timeout: 60_000 });
    const box = await line.boundingBox();
    if (box === null) throw new Error('the item is not drawn');
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height / 2);
    const surface = page.locator('[data-kit-surface]');
    await expect(surface).toBeVisible({ timeout: 30_000 });
    // ONE PRESS OPENS THE BLOCK AS A BOX; Enter puts the caret in its words, at the end of the line the press was on.
    if ((await page.locator('[data-kit-frame]').getAttribute('data-kit-mode')) !== 'text') await page.mouse.dblclick(box.x + box.width * 0.6, box.y + box.height / 2);
    await page.keyboard.press('End');
    await page.keyboard.type(' and April');
    // THE FONT THE PANEL NAMES: a family a person has, and the recognition layer's own in no field of it.
    const properties = page.locator('[data-text-properties]');
    await expect(properties.getByRole('button', { name: /^Font: (?!As on the page)/u }).first()).toBeVisible({ timeout: 30_000 });
    const fields = await properties.evaluate((panel) => [panel, ...panel.querySelectorAll('input, select, button')].map((each) => `${each.getAttribute('aria-label') ?? ''} ${String(Reflect.get(each, 'value') ?? '')} ${each === panel ? '' : (each.textContent ?? '')}`.trim()).filter((each) => each !== '').join(' | '));
    expect(fields).toMatch(/Arial|Helvetica|Arimo|Calibri|Times|Carlito|Liberation/u);
    expect(fields).not.toMatch(/glyph-?less/iu);
    const before = await writesDone(page);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await writesLanded(page, before);
    await command('Edit text on the page');
    const edited = join(output, 'list-edited.pdf');
    await saveCopy(walk, edited);
    const lines = await linesOf(edited);
    // THE NEW WORDS WRAP UNDER THEIR OWN ITEM, whose box is as wide as it was, and each item keeps its one bullet.
    const said = lines.map((each) => each.replaceAll(/\s+/gu, ' '));
    expect(said.filter((each) => each.startsWith('•')).sort()).toStrictEqual(['• Check every label', '• Order seeds in March', '• Water the bed early']);
    expect(said).toContain('and April');
    return { lines, fields: fields.slice(0, 500) };
  });

  await step('SCANNED LIST: exported to Word; READ BACK each item with its bullet, in a font Word has', async () => {
    await open(saved);
    const path = join(output, 'list.docx');
    await saveTo(path);
    await command('Export to Word…');
    await page.getByRole('dialog').getByRole('button', { name: 'Choose where to save…', exact: true }).click();
    await expect.poll(() => existsSync(path) && readFileSync(path).length > 0, { timeout: 120_000 }).toBe(true);
    await page.waitForTimeout(1000);
    const text = officeText(path);
    expect(items.filter((words) => !text.includes(`• ${words}`))).toStrictEqual([]);
    const raw = Object.values(unzipSync(new Uint8Array(readFileSync(path)))).map((part) => strFromU8(part, true)).join('');
    expect(raw).not.toMatch(/glyph-?less/iu);
    return { items: items.length };
  });
}

/**
 * *Save a smaller copy* at a size a person types: one the file can be, one it cannot, and one that is no size.
 *
 * @param {Walk} walk
 */
export async function walkChosenSize(walk) {
  const { page, output, open, command, saveTo, step } = walk;
  const original = join(output, 'input-photograph.pdf');
  const window = () => page.getByRole('dialog', { name: 'Save a smaller copy', exact: true });
  /** The window open, the size typed in kilobytes, measured, and what it says. @param {string} amount */
  const measured = async (amount) => {
    await command('Save a smaller copy…');
    await window().getByLabel('A size I choose', { exact: true }).check();
    await window().getByRole('radio', { name: 'KB', exact: true }).or(window().getByRole('button', { name: 'KB', exact: true })).first().click();
    await window().getByLabel('Size', { exact: true }).fill(amount);
    await window().getByRole('button', { name: 'Check the size', exact: true }).click();
    const said = window().getByRole('status');
    await expect(said).toBeVisible({ timeout: 180_000 });
    return (await said.innerText()).trim();
  };
  /** Saves what was measured and answers its size and its pictures. @param {string} path */
  const savedAt = async (path) => {
    await saveTo(path);
    await window().getByRole('button', { name: 'Choose where to save…', exact: true }).click();
    await expect.poll(() => existsSync(path) && statSync(path).size > 0, { timeout: 60_000 }).toBe(true);
    await page.waitForTimeout(800);
    const held = await PDFDocument.load(await readFile(path), { updateMetadata: false });
    const pictures = held.context.enumerateIndirectObjects().filter(([, each]) => each instanceof PDFRawStream && each.dict.get(PDFName.of('Subtype')) === PDFName.of('Image')).length;
    return { bytes: statSync(path).size, pictures, words: ((await savedWords(path))[0] ?? '').trim() };
  };

  await step('A SIZE I CHOOSE: 300 KB asked of a large photograph; the copy saved, READ BACK no larger, its picture and words in it', async () => {
    const made = await PDFDocument.create();
    const font = await made.embedFont(StandardFonts.Helvetica);
    let seed = 7;
    // A PHOTOGRAPH, kept as one: smooth light with grain, in a JPEG. A picture stored without loss stays so, whatever size
    // is asked for (`mz_rewrite_images`), and would say nothing about this window.
    const photograph = await made.embedJpg(await sharp(
      pngOf(1600, 1200, (x, y) => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        const grain = (seed / 2147483648 - 0.5) * 30;
        const light = (/** @type {number} */ base) => Math.max(0, Math.min(255, Math.round(base + grain)));
        return [light(90 + x / 12), light(120 + y / 14), light(200 - (x + y) / 24), 255];
      }),
    ).jpeg({ quality: 97, chromaSubsampling: '4:4:4' }).toBuffer());
    const sheet = made.addPage([612, 792]);
    sheet.drawImage(photograph, { x: 56, y: 320, width: 500, height: 375 });
    sheet.drawText('The garden in spring', { font, size: 16, x: 56, y: 280 });
    writeFileSync(original, await made.save());
    const before = statSync(original).size;
    expect(before).toBeGreaterThan(1024 * 1024);
    await open(original);
    const said = await measured('300');
    expect(said).toMatch(/% smaller\./u);
    const copy = await savedAt(join(output, 'photograph-300kb.pdf'));
    expect(copy.bytes).toBeLessThanOrEqual(300 * 1024);
    expect([copy.pictures, copy.words]).toStrictEqual([1, 'The garden in spring']);
    expect(statSync(original).size).toBe(before);
    return { before, said, ...copy };
  });

  await step('A SIZE I CHOOSE: 2 KB, which the file cannot be: the smallest it can go is said, offered and saved; no size at all is refused in words', async () => {
    await open(original);
    const said = await measured('2');
    expect(said).toContain('The smallest this file can go is');
    const copy = await savedAt(join(output, 'photograph-smallest.pdf'));
    expect(copy.bytes).toBeGreaterThan(2 * 1024);
    expect(copy.bytes).toBeLessThan(statSync(original).size / 4);
    expect([copy.pictures, copy.words]).toStrictEqual([1, 'The garden in spring']);
    await command('Save a smaller copy…');
    await window().getByLabel('A size I choose', { exact: true }).check();
    await window().getByLabel('Size', { exact: true }).fill('soon');
    await expect(window()).toContainText('Type a size from');
    await expect(window().getByRole('button', { name: 'Check the size', exact: true })).toBeDisabled();
    await page.keyboard.press('Escape');
    return { said, ...copy };
  });
}

/**
 * The note that asks for a Store review, in copies of the app started over a record that is due: the invitation, then
 * *did you post it* once the Store was opened, then nothing. The Store itself is never opened: the copy's one way to it is
 * answered here and what it was asked for kept.
 *
 * @param {Walk} walk
 */
export async function walkReviewNote(walk) {
  const { output, step } = walk;
  const appData = join(output, 'review-app-data');
  const file = join(appData, 'engagement.json');
  const DAY = 86_400_000;
  mkdirSync(appData, { recursive: true });
  writeFileSync(file, JSON.stringify({ installDate: Date.now() - 10 * DAY, sessions: 4, lastPromptAt: null, promptCount: 0, storeOpenedAt: null, reviewedAt: null }));
  const record = () => JSON.parse(readFileSync(file, 'utf8'));
  /** Four days later, as the record says it: every date moved back. */
  const later = () => {
    const held = record();
    const moved = Object.fromEntries(Object.entries(held).map(([key, value]) => [key, key.endsWith('At') || key === 'installDate' ? (value === null ? null : value - 4 * DAY) : value]));
    writeFileSync(file, JSON.stringify(moved));
  };
  /** A copy of the app over that record, its way to the Store answered. */
  const started = async () => {
    const copy = await startWalk('release-items-review', { appData });
    await copy.app.evaluate(({ shell }) => {
      /** @type {string[]} */
      const opened = [];
      Reflect.set(globalThis, 'monsteraWalkOpened', opened);
      shell.openExternal = async (/** @type {string} */ address) => {
        opened.push(address);
      };
    });
    return { ...copy, note: copy.page.locator('.m-review-prompt'), opened: () => copy.app.evaluate(() => /** @type {string[]} */ (Reflect.get(globalThis, 'monsteraWalkOpened'))) };
  };

  await step('REVIEW NOTE: due, it stands at the foot of the window and takes nothing over; Rate now opens the Store’s review page and it goes', async (photograph) => {
    const copy = await started();
    try {
      await expect(copy.note).toBeVisible({ timeout: 60_000 });
      const said = (await copy.note.innerText()).replaceAll(/\s+/gu, ' ');
      expect(said).toContain('a short review in the Microsoft Store');
      // THE WINDOW STILL WORKS BEHIND IT: no dialog, and the Open button takes a press.
      await expect(copy.page.getByRole('dialog')).toHaveCount(0);
      await photograph(copy.page);
      await copy.note.getByRole('button', { name: 'Rate now', exact: true }).click();
      await expect(copy.note).toHaveCount(0);
      await expect.poll(copy.opened, { timeout: 10_000 }).toHaveLength(1);
      const [address = ''] = await copy.opened();
      // THE STORE'S PAGE FOR MONSTERA: its review page in a Store install, the same product's web page in this build.
      expect(address).toMatch(/^(?:ms-windows-store:\/\/review\/\?ProductId=|https:\/\/apps\.microsoft\.com\/detail\/)9NHV3B1PV3XS$/u);
      await expect.poll(() => record().storeOpenedAt, { timeout: 10_000 }).not.toBeNull();
      return { said, address };
    } finally {
      await copy.app.close();
    }
  });

  await step('REVIEW NOTE: four days on it asks whether the review was posted; Yes is thanked, and four days after that nothing is asked', async (photograph) => {
    later();
    const copy = await started();
    try {
      await expect(copy.note).toContainText('Did you post your review?', { timeout: 60_000 });
      await photograph(copy.page);
      await copy.note.getByRole('button', { name: 'Yes', exact: true }).click();
      await expect(copy.page.getByText('Thank you! We won’t ask again.')).toBeVisible({ timeout: 10_000 });
      await expect.poll(() => record().reviewedAt, { timeout: 10_000 }).not.toBeNull();
      expect(await copy.opened()).toStrictEqual([]);
    } finally {
      await copy.app.close();
    }
    later();
    const last = await started();
    try {
      // LONGER THAN THE WINDOW'S OWN LOOK FOR A CALM MOMENT, twice over.
      await last.page.waitForTimeout(12_000);
      await expect(last.note).toHaveCount(0);
      return { reviewed: record().reviewedAt !== null };
    } finally {
      await last.app.close();
    }
  });
}

/**
 * Monstera's own failure said as its own, in a copy of the app whose layers are answered with one: the list says what went
 * wrong and whose fault it is, and *Try again* reads it.
 *
 * @param {Walk} walk
 */
export async function walkFailureWords(walk) {
  const { output, step } = walk;
  await step('A FAILURE OF MONSTERA’S: a list it could not read says so as its own failure, and Try again reads it', async (photograph) => {
    const path = join(output, 'input-failure.pdf');
    await madeDocument(path, 1);
    const copy = await startWalk('release-items-failure', { appData: join(output, 'failure-app-data') });
    /** @param {unknown} answer */
    const layersAnswer = (answer) =>
      copy.app.evaluate(({ ipcMain }, given) => {
        ipcMain.removeHandler('document.layers');
        ipcMain.handle('document.layers', () => given);
      }, answer);
    try {
      await copy.open(path);
      await layersAnswer({ ok: false, error: { code: 'internal', incident: 'i-walk' } });
      await copy.command('Layers panel');
      const list = copy.page.getByRole('region', { name: 'Layers', exact: true }).or(copy.page.locator('.m-layers'));
      await expect(list.first()).toContainText('Something went wrong in Monstera, so the layers aren’t shown.', { timeout: 30_000 });
      const said = (await list.first().innerText()).replaceAll(/\s+/gu, ' ');
      await photograph(copy.page);
      await layersAnswer({ ok: true, value: { version: 1, layers: [{ index: 0, name: 'Measurements', visible: true }], next: null, truncated: false } });
      await list.first().getByRole('button', { name: 'Try again', exact: true }).click();
      await expect(list.first()).toContainText('Measurements', { timeout: 30_000 });
      return { said };
    } finally {
      await copy.app.close();
    }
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
  'scanned-list': walkScannedList,
  'chosen-size': walkChosenSize,
  'review-note': walkReviewNote,
  'failure-words': walkFailureWords,
};
