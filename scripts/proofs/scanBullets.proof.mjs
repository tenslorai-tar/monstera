// @ts-check
/**
 * A bulleted list in a scan comes back as bullets, read by the real recogniser (item 4 of the owner's list of
 * 2026-12-19, *text recognition reads bullets as "e" or "¢"*).
 *
 * The cause is the language data: no model holds a bullet, so the engine answers the nearest character it has. The fix
 * reads the mark's SHAPE from the raster (`listMarkers.ts`), so what has to be proven is both halves — that every shape
 * a list uses comes back, at the sizes and through the damage a scan has, and that a line really beginning with `e`,
 * `¢`, `o` or a number keeps it.
 *
 * ## The page is a SCAN, and not drawn text read back
 *
 * Each fixture is drawn, rasterised at 150 dots an inch, given a paper tint, noise and a slight blur, and put in a PDF
 * as one picture. A clean page is the easy shape: its bullets have edges a scanner never gives them.
 *
 * ## And what is WRITTEN is read by the readers a person meets
 *
 * The recognised layer is written by the shipped writer, then read by the Word export and by Edit text's own read and
 * grouping (PDFium's runs, `groupIntoBlocks`): a bullet that reached neither would be a fix nobody sees.
 *
 *   node scripts/proofs/scanBullets.proof.mjs
 *
 * Needs the English model (`node scripts/provision/tessdata.mjs --only=eng`), PDFium and a current build of the kernel.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import { PDFDocument, PDFName, StandardFonts, rgb } from '@cantoo/pdf-lib';
import { strFromU8, unzipSync } from 'fflate';

import { ColorSpace, Matrix } from '../../packages/kernel/dist/mupdfRaw.js';
import { mupdfWriter, withDocument } from '../../packages/kernel/dist/mupdfWriter.js';
import { recognisePage } from '../../packages/kernel/dist/ocrRecognise.js';
import { applyOcrPage } from '../../packages/kernel/dist/ocrTextLayer.js';
import { openPdfium, pdfiumWriter, textRuns } from '../../packages/kernel/dist/pdfiumFfi.js';
import { blockableOf, groupIntoBlocks } from '../../packages/kernel/dist/textLines.js';
import { composeWordDocument } from '../../packages/kernel/dist/wordPictures.js';
import { LIST_ENTRY, lineText } from '../../packages/shared/dist/index.js';
import { SCAN_BULLETS, refuseStaleBuild } from '../lib/buildFreshness.mjs';
import { repoRoot } from '../lib/gitScope.mjs';
import { bindNativeEngine } from '../lib/nativeEngine.mjs';
import { createRoster } from '../lib/passRoster.mjs';
import { formatError } from '../lib/reportError.mjs';
import { pdfiumLibrary } from '../provision/pdfium.mjs';
import { tessdataDirectory } from '../provision/tessdata.mjs';

const ROOT = repoRoot();
bindNativeEngine(ROOT);
refuseStaleBuild(ROOT, SCAN_BULLETS, 10);
const MODELS = tessdataDirectory(ROOT);

const CASES = /** @type {const} */ ([
  'CONTROL: the English model’s own character set holds e and ¢ and no bullet, so the engine alone cannot answer one',
  'every bullet shape on a scan is read as its bullet, at 9, 11 and 16 points, in two faces',
  'CONTROL: lines that really begin with e, ¢, o, 7, a dash and a star keep what they say',
  'a bullet the engine answered nothing for is added where the list has others at its place, and one speck is not',
  'the words after each bullet are the words printed, none lost to the bullet’s box',
  'the Word export carries the bullets, beside the words they begin',
  'Edit text reads each item as a list entry that begins with its bullet',
  'a recognised word of ONE character reaches Edit text, between words and at the end of its line',
]);

/** @type {string[]} */
const failures = [];
const roster = createRoster(failures, { cases: 8 });

/** @param {string} label @param {boolean} condition @param {string} detail */
function check(label, condition, detail) {
  const mark = roster.mark();
  if (!condition) failures.push(`${label}\n      ${detail}`);
  roster.record(mark, label);
}

const ITEMS = ['Water the bed early', 'Order seeds in March', 'Check every label', 'Bring your own gloves'];
const BLACK = rgb(0, 0, 0);

/** @typedef {(page: import('@cantoo/pdf-lib').PDFPage, x: number, y: number, size: number, font: import('@cantoo/pdf-lib').PDFFont) => void} Draw */
/** Each bullet a word processor draws, and the character it is read as. */
const BULLETS = /** @type {Record<string, { draw: Draw, reads: string }>} */ ({
  'the font’s own bullet': { draw: (page, x, y, size, font) => page.drawText('•', { x, y, size, font }), reads: '•' },
  'a disc': { draw: (page, x, y, size) => page.drawCircle({ x: x + size * 0.2, y: y + size * 0.3, size: size * 0.17, color: BLACK }), reads: '•' },
  'a large disc': { draw: (page, x, y, size) => page.drawCircle({ x: x + size * 0.25, y: y + size * 0.34, size: size * 0.25, color: BLACK }), reads: '•' },
  'a coloured disc': { draw: (page, x, y, size) => page.drawCircle({ x: x + size * 0.2, y: y + size * 0.3, size: size * 0.18, color: rgb(0.85, 0.35, 0.1) }), reads: '•' },
  'a square': { draw: (page, x, y, size) => page.drawRectangle({ x, y: y + size * 0.14, width: size * 0.36, height: size * 0.36, color: BLACK }), reads: '▪' },
  'a ring': { draw: (page, x, y, size) => page.drawCircle({ x: x + size * 0.22, y: y + size * 0.34, size: size * 0.18, borderColor: BLACK, borderWidth: size * 0.06 }), reads: '◦' },
});
const PLAIN = ['e', '¢', 'o', '7', '-', '*'];

/**
 * A page of `rows`, each a mark and its words, as a scanner gives it: one grey picture with tint, noise and blur.
 *
 * @param {StandardFonts} family @param {number} size @param {readonly { mark: Draw | null, words: string }[]} rows
 * @param {readonly [number, number][]} [specks] round specks of dirt, in points
 */
async function scanOf(family, size, rows, specks = []) {
  const drawn = await PDFDocument.create();
  const font = await drawn.embedFont(family);
  const page = drawn.addPage([420, 260]);
  rows.forEach(({ mark, words }, at) => {
    const y = 215 - at * size * 1.7;
    mark?.(page, 40, y, size, font);
    page.drawText(words, { x: 40 + size * 1.5, y, size, font });
  });
  for (const [x, y] of specks) page.drawCircle({ x, y, size: size * 0.17, color: BLACK });
  const session = await mupdfWriter.open(await drawn.save());
  const grey = await withDocument(session, (document) => {
    const pixmap = document.loadPage(0).toPixmap(Matrix.scale(150 / 72, 150 / 72), ColorSpace.DeviceGray, false, true);
    const [width, height] = [pixmap.getWidth(), pixmap.getHeight()];
    const ink = new Uint8Array(pixmap.getPixels());
    const scanned = new Uint8Array(ink.length);
    // A FIXED SEQUENCE, so the noise is the same on every run and a failure can be looked at.
    let seed = 20261219;
    const noise = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return (seed / 2147483648 - 0.5) * 28;
    };
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const at = (/** @type {number} */ dx, /** @type {number} */ dy) => ink[Math.min(height - 1, Math.max(0, y + dy)) * width + Math.min(width - 1, Math.max(0, x + dx))] ?? 255;
        const blurred = (at(0, 0) * 4 + at(-1, 0) + at(1, 0) + at(0, -1) + at(0, 1)) / 8;
        scanned[y * width + x] = Math.max(0, Math.min(255, 26 + blurred * 0.86 + noise()));
      }
    }
    return { scanned, width, height };
  });
  await mupdfWriter.close(session);
  // THE GREY SAMPLES AS THE PICTURE'S OWN STREAM: a pixmap's `getPixels` answers a COPY here, so samples written into one
  // are not in the picture it encodes, and the first version of this fixture read other fixtures' memory back.
  const scan = await PDFDocument.create();
  const sheet = scan.addPage([420, 260]);
  const picture = scan.context.register(
    scan.context.flateStream(grey.scanned, { Type: 'XObject', Subtype: 'Image', Width: grey.width, Height: grey.height, ColorSpace: 'DeviceGray', BitsPerComponent: 8 }),
  );
  sheet.node.set(PDFName.of('Resources'), scan.context.obj({ XObject: { Scan: picture } }));
  sheet.node.set(PDFName.of('Contents'), scan.context.register(scan.context.stream('q 420 0 0 260 0 0 cm /Scan Do Q')));
  return scan.save({ useObjectStreams: false });
}

/** @param {Uint8Array} bytes */
async function recognise(bytes) {
  const session = await mupdfWriter.open(bytes);
  try {
    return await recognisePage(session, { page: 0, languages: ['eng'], modelDirectory: MODELS });
  } finally {
    await mupdfWriter.close(session);
  }
}

/** @param {Awaited<ReturnType<typeof recognise>>} read */
const rowsOf = (read) => read.lines.map((line) => line.words.map((word) => word.text).join(' '));

try {
  if (!existsSync(join(MODELS, 'eng.traineddata.gz'))) {
    // COULD NOT LOOK, said as that: `ocrRecognise.proof.mjs`' rule, for its reason.
    for (const label of CASES) roster.record(roster.mark(), label, false);
    process.stdout.write(`  no eng model under ${MODELS}, so nothing here can be measured. Run node scripts/provision/tessdata.mjs --only=eng\n`);
    process.stdout.write(`\n${roster.format('scanned-bullet case')}`);
    process.exit(0);
  }
  openPdfium(pdfiumLibrary(ROOT));

  // THE MODEL'S OWN CHARACTER LIST, stored one a line in the trained data. The day a model holds a bullet this is red, and
  // the shape reader has a second answer to agree with.
  const model = gunzipSync(readFileSync(join(MODELS, 'eng.traineddata.gz'))).toString('utf8');
  const holds = (/** @type {string} */ character) => model.includes(`\n${character} `);
  check(
    CASES[0],
    holds('e') && holds('¢') && !['•', '▪', '■', '◦', '○', '●'].some(holds),
    `e ${String(holds('e'))}, ¢ ${String(holds('¢'))}, and of the bullets it holds [${['•', '▪', '■', '◦', '○', '●'].filter(holds).join(' ')}]`,
  );

  /** @type {string[]} */
  const wrongBullets = [];
  /** @type {string[]} */
  const wrongWords = [];
  let read = 0;
  for (const family of [StandardFonts.Helvetica, StandardFonts.TimesRoman]) {
    for (const size of [9, 11, 16]) {
      for (const [name, { draw, reads }] of Object.entries(BULLETS)) {
        const rows = rowsOf(await recognise(await scanOf(family, size, ITEMS.map((words) => ({ mark: draw, words })))));
        read += rows.length;
        const said = `${family} ${String(size)} pt, ${name}: ${JSON.stringify(rows)}`;
        if (rows.length !== ITEMS.length || rows.some((row) => !row.startsWith(`${reads} `))) wrongBullets.push(said);
        if (rows.some((row, at) => row.slice(reads.length + 1) !== ITEMS[at])) wrongWords.push(said);
      }
    }
  }
  check(CASES[1], read === 2 * 3 * 6 * 4 && wrongBullets.length === 0, `${String(read)} rows read; wrong: ${wrongBullets.join(' · ')}`);

  /** @type {string[]} */
  const changed = [];
  for (const size of [9, 11, 16]) {
    for (const mark of PLAIN) {
      const rows = rowsOf(
        await recognise(await scanOf(StandardFonts.Helvetica, size, ITEMS.map((words) => ({ mark: (page, x, y, at, font) => page.drawText(mark, { x, y, size: at, font }), words })))),
      );
      // NO ROW GAINS A BULLET. The engine may read one of these letters otherwise on a noisy row, and that is its answer;
      // what this fix may never do is put a bullet where a letter was printed.
      if (rows.length !== ITEMS.length || rows.some((row) => LIST_ENTRY.test(row) && !/^[-*]/u.test(row))) changed.push(`${String(size)} pt ${mark}: ${JSON.stringify(rows)}`);
      if ((mark === 'e' || mark === '¢') && rows.some((row) => !row.startsWith(`${mark} `))) changed.push(`${String(size)} pt ${mark} was not kept: ${JSON.stringify(rows)}`);
    }
  }
  check(CASES[2], changed.length === 0, changed.join(' · '));

  // A RING IS THE SHAPE THE ENGINE LEAVES OUT. One row's words with no mark, and one speck beside plain paragraphs.
  const ring = BULLETS['a ring']?.draw ?? null;
  const mixed = rowsOf(await recognise(await scanOf(StandardFonts.Helvetica, 12, ITEMS.map((words, at) => ({ mark: at === 2 ? null : ring, words })))));
  const speck = rowsOf(await recognise(await scanOf(StandardFonts.Helvetica, 12, ITEMS.map((words) => ({ mark: null, words })), [[44, 218.5]])));
  check(
    CASES[3],
    JSON.stringify(mixed.map((row) => row.startsWith('◦ '))) === JSON.stringify([true, true, false, true]) && speck.filter((row) => LIST_ENTRY.test(row)).length <= 1,
    `the list read ${JSON.stringify(mixed)}; the page with one speck ${JSON.stringify(speck)}`,
  );
  check(CASES[4], wrongWords.length === 0, wrongWords.join(' · '));

  const scan = await scanOf(StandardFonts.Helvetica, 12, ITEMS.map((words) => ({ mark: BULLETS['a disc']?.draw ?? null, words })));
  const layered = await applyOcrPage(scan, { kind: 'ocrPage', page: 0, languages: ['eng'], engine: 'tesseract' }, await recognise(scan));
  const session = await mupdfWriter.open(layered);
  /** @type {Uint8Array[]} */
  const parts = [];
  try {
    for await (const chunk of composeWordDocument(session, 'rich', [0]).chunks) parts.push(chunk);
  } finally {
    await mupdfWriter.close(session);
  }
  const body = strFromU8(unzipSync(new Uint8Array(Buffer.concat(parts)))['word/document.xml'] ?? new Uint8Array());
  const said = [...body.matchAll(/<w:p>.*?<\/w:p>/gsu)].map(([paragraph]) => [...paragraph.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/gu)].map((match) => match[1]).join('')).join('\n');
  check(CASES[5], ITEMS.every((words) => said.includes(`• ${words}`)), `the document says ${JSON.stringify(said)}`);

  const edited = await pdfiumWriter.open(layered);
  const { runs } = await textRuns(edited, 0);
  await pdfiumWriter.close(edited);
  const lines = groupIntoBlocks(runs.map((run) => blockableOf(run))).flatMap((block) => block.lines.map((line) => lineText(line.runs)));
  check(
    CASES[6],
    lines.length === ITEMS.length && lines.every((line, at) => LIST_ENTRY.test(line) && line.startsWith('•') && line.slice(1).trim() === ITEMS[at]),
    `Edit text's lines are ${JSON.stringify(lines)}`,
  );

  // ONE CHARACTER ALONE in a piece has no width PDFium can read off this font, so it was left out of the page's text: a
  // bullet, a dash, a currency sign, a word of one letter. In the middle of a line, and as its last word.
  const lone = ['—', '€', '“', 'и', '中'];
  const blank = await PDFDocument.create();
  blank.addPage([420, 260]);
  /** @type {(text: string, x0: number, x1: number, y: number) => { text: string, box: readonly [number, number, number, number], confidence: number }} */
  const word = (text, x0, x1, y) => ({ text, box: /** @type {const} */ ([x0, y, x1, y + 9]), confidence: 90 });
  const single = await applyOcrPage(await blank.save(), { kind: 'ocrPage', page: 0, languages: ['eng'], engine: 'tesseract' }, {
    lines: lone.map((text, at) => {
      const y = 220 - at * 20;
      return { text: `one ${text} two ${text}`, box: /** @type {const} */ ([40, y, 150, y + 9]), words: [word('one', 40, 60, y), word(text, 64, 70, y), word('two', 74, 94, y), word(text, 98, 104, y)] };
    }),
    confidence: 90,
    languages: ['eng'],
  });
  const onePage = await pdfiumWriter.open(single);
  const oneRuns = (await textRuns(onePage, 0)).runs;
  await pdfiumWriter.close(onePage);
  const oneLines = groupIntoBlocks(oneRuns.map((run) => blockableOf(run))).flatMap((block) => block.lines.map((line) => lineText(line.runs).trim()));
  check(CASES[7], JSON.stringify(oneLines) === JSON.stringify(lone.map((text) => `one ${text} two ${text}`)), `Edit text's lines are ${JSON.stringify(oneLines)}`);

  if (failures.length > 0) {
    process.stderr.write(`\nScanned bullets — ${String(failures.length)} failure(s):\n\n${failures.map((failure) => `  - ${failure}`).join('\n\n')}\n\n`);
    process.exit(1);
  }
  process.stdout.write(`\n${roster.format('scanned-bullet case')}`);
} catch (error) {
  process.stderr.write(`\n${formatError(error)}\n`);
  process.exitCode = 1;
}
