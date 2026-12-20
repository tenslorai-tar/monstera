// @ts-check
/**
 * A recognised line of Hebrew or Arabic is read as it was typed by PDFium, which is the viewer in Chrome and Edge, and by
 * the two readers of ours that take PDFium's word (ADR-0301, the owner's item 9 of 2026-12-20).
 *
 * MuPDF's half is `ocrTypedLine.test.ts`, which runs everywhere; PDFium is not in the unit tests, and it is the engine
 * that cannot be satisfied by the order of the glyphs at all: it puts a line's pieces in the order they stand.
 *
 * ## Two halves: what a recognition is written as, and what a recogniser answers
 *
 * Most cases hand the shipped writer a line as a recogniser answers it: its words as typed, each with the box it stands
 * in. The last ones recognise a PICTURE of Hebrew with the real engine (`rtlScan.mjs`), because the order it answers the
 * words in, the marks it puts round a code, and what the bullet reader makes of the line are facts about it and not us.
 *
 * ## The control is the writer every version before 2026-12-20 had
 *
 * One word a piece, its characters as typed and left to right: PDFium must then give back the mirror image, or this proof
 * could pass over a reader that mends every order by itself.
 *
 *   node scripts/proofs/rtlRecognition.proof.mjs
 *
 * Needs PDFium, the bundled fonts, the Hebrew and English models and a current build of the kernel.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { PDFDocument, degrees } from '@cantoo/pdf-lib';

import { drawnOrder } from '../../packages/kernel/dist/bidiOrder.js';
import { mupdfWriter } from '../../packages/kernel/dist/mupdfWriter.js';
import { recognisePage } from '../../packages/kernel/dist/ocrRecognise.js';
import { applyOcrPage, glyphlessFont, writeRecognisedText } from '../../packages/kernel/dist/ocrTextLayer.js';
import { openPdfium, pageText, pdfiumWriter, textRuns } from '../../packages/kernel/dist/pdfiumFfi.js';
import { blockableOf, groupIntoBlocks } from '../../packages/kernel/dist/textLines.js';
import { composeWordDocument } from '../../packages/kernel/dist/wordPictures.js';
import { lineText } from '../../packages/shared/dist/index.js';
import { strFromU8, unzipSync } from 'fflate';
import { RTL_RECOGNITION, refuseStaleBuild } from '../lib/buildFreshness.mjs';
import { repoRoot } from '../lib/gitScope.mjs';
import { bindNativeEngine } from '../lib/nativeEngine.mjs';
import { createRoster } from '../lib/passRoster.mjs';
import { formatError } from '../lib/reportError.mjs';
import { SCAN_LINES, SCAN_TABLE_CELLS, rtlScan, writeLayerAsBefore } from '../lib/rtlScan.mjs';
import { pdfiumLibrary } from '../provision/pdfium.mjs';
import { tessdataDirectory } from '../provision/tessdata.mjs';

const ROOT = repoRoot();
bindNativeEngine(ROOT);
refuseStaleBuild(ROOT, RTL_RECOGNITION, 10);

const CASES = /** @type {const} */ ([
  'CONTROL: the writer of every earlier version gives PDFium the mirror image of each word',
  'PDFium reads every line as typed: a word, phrases, marks, a date, codes, a number, either script inside the other',
  'and at every rotation of the page',
  'a left-to-right line on the same page is read as it always was',
  'the one thing PDFium turns round is a bracket between two right-to-left words, and nothing else of that line',
  'Edit text offers each line as typed, in one block or several',
  'the Word export writes each line as typed',
  'a picture of Hebrew, recognised by the engine: every line as printed, its code, date, list and table cells, with no direction mark',
  'and at every rotation of the page',
]);

/** @type {string[]} */
const failures = [];
const roster = createRoster(failures, { cases: 9 });

/** @param {string} label @param {boolean} condition @param {string} detail */
function check(label, condition, detail) {
  const mark = roster.mark();
  if (!condition) failures.push(`${label}\n      ${detail}`);
  roster.record(mark, label);
}

const TYPED = [
  'כתף',
  'נועה דוגמה',
  'אחת שתיים שלוש',
  'שָׁלוֹם עוֹלָם',
  'תאריך 15/06/2026 קוד',
  'קוד DEMO-2026-001 נשלח.',
  'מספר 123456789',
  'בן-גוריון, 3.5 ק"מ',
  'שלום Monstera PDF עולם',
  'The word שלום means peace',
  'مرحبا بالعالم 2026',
];
const PLAIN = 'Plain English, with 12 words (more or less).';
const BRACKETS = '(כתף ימין) טלפון: 12';
const LINES = [...TYPED, PLAIN, BRACKETS];
const SIDE = 612;

/** @typedef {[number, number, number, number]} Box */

/** A line as a recogniser answers it: its words as typed, each boxed where it stands. @param {string} typed @param {number} foot */
function lineOf(typed, foot) {
  const words = typed.split(' ');
  const same = (/** @type {string} */ text) => Array.from(text, (c) => ('()'.includes(c) ? '(' : c)).sort().join('');
  /** @type {Map<number, Box>} */
  const boxes = new Map();
  let x = 60;
  for (const each of drawnOrder(typed).split(' ')) {
    const at = words.findIndex((word, index) => !boxes.has(index) && same(word) === same(each));
    const width = Array.from(each).reduce((sum, c) => sum + (/\p{M}/u.test(c) ? 0 : 5 + ((c.codePointAt(0) ?? 0) % 5)), 0);
    boxes.set(at, [x, foot, x + width, foot + 11]);
    x += width + 4;
  }
  return {
    text: typed,
    box: /** @type {Box} */ ([60, foot, x - 4, foot + 11]),
    words: words.map((text, at) => ({ text, box: boxes.get(at) ?? /** @type {Box} */ ([0, 0, 0, 0]), confidence: 90 })),
  };
}

/** A box where it is on a page turned by `turn`, so that it stands at the same place on screen. @param {Box} box @param {number} turn @returns {Box} */
function turned([x0, y0, x1, y1], turn) {
  if (turn === 90) return [SIDE - y1, x0, SIDE - y0, x1];
  if (turn === 180) return [SIDE - x1, SIDE - y1, SIDE - x0, SIDE - y0];
  if (turn === 270) return [y0, SIDE - x1, y1, SIDE - x0];
  return [x0, y0, x1, y1];
}

/** @param {number} turn @param {'now' | 'before'} writer */
async function recognised(turn, writer) {
  const document = await PDFDocument.create();
  const page = document.addPage([SIDE, SIDE]);
  page.setRotation(degrees(turn));
  const lines = LINES.map((typed, row) => lineOf(typed, 560 - row * 26)).map((line) => ({
    ...line,
    box: turned(line.box, turn),
    words: line.words.map((word) => ({ ...word, box: turned(word.box, turn) })),
  }));
  const font = glyphlessFont(document);
  if (writer === 'now') {
    writeRecognisedText(page, font, lines);
    return document.save();
  }
  writeLayerAsBefore(page, font, lines);
  return document.save();
}

/** PDFium's reading of page 1, line by line. @param {Uint8Array} bytes */
async function pdfiumLines(bytes) {
  const session = await pdfiumWriter.open(bytes);
  try {
    return (await pageText(session, 0)).split(/\r?\n/u);
  } finally {
    await pdfiumWriter.close(session);
  }
}

try {
  openPdfium(pdfiumLibrary(ROOT));

  const before = (await pdfiumLines(await recognised(0, 'before'))).join('\n');
  check(CASES[0], before.includes('ףתכ') && before.includes('העונ') && !before.includes('כתף'), before);

  const upright = await recognised(0, 'now');
  const read = await pdfiumLines(upright);
  check(CASES[1], TYPED.every((typed, at) => read[at] === typed), JSON.stringify(read));

  /** @type {string[]} */
  const wrong = [];
  for (const turn of [90, 180, 270]) {
    const lines = await pdfiumLines(await recognised(turn, 'now'));
    TYPED.forEach((typed, at) => {
      if (lines[at] !== typed) wrong.push(`${String(turn)}: ${typed} read ${String(lines[at])}`);
    });
  }
  check(CASES[2], wrong.length === 0, wrong.join('\n      '));
  check(CASES[3], read[TYPED.length] === PLAIN, String(read[TYPED.length]));
  const bracketed = read[TYPED.length + 1] ?? '';
  check(CASES[4], bracketed !== BRACKETS && bracketed.replaceAll(/[()]/gu, '|') === BRACKETS.replaceAll(/[()]/gu, '|'), bracketed);

  const runs = await (async () => {
    const session = await pdfiumWriter.open(upright);
    try {
      return (await textRuns(session, 0)).runs;
    } finally {
      await pdfiumWriter.close(session);
    }
  })();
  const offered = groupIntoBlocks(runs.map((each) => blockableOf(each))).flatMap((block) => block.lines.map((line) => lineText(line.runs)));
  check(CASES[5], [...TYPED, PLAIN].every((typed) => offered.some((line) => line.trim() === typed)), JSON.stringify(offered));

  const session = await mupdfWriter.open(upright);
  try {
    /** @type {Uint8Array[]} */
    const parts = [];
    for await (const chunk of composeWordDocument(session, 'rich', [0]).chunks) parts.push(chunk);
    const body = strFromU8(unzipSync(new Uint8Array(Buffer.concat(parts)))['word/document.xml'] ?? new Uint8Array());
    const said = [...body.matchAll(/<w:p>.*?<\/w:p>/gsu)].map(([paragraph]) => [...paragraph.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/gu)].map((match) => match[1]).join('')).join('\n').replaceAll('&quot;', '"');
    check(CASES[6], TYPED.every((typed) => said.includes(typed)), said);
  } finally {
    await mupdfWriter.close(session);
  }

  const models = tessdataDirectory(ROOT);
  if (!existsSync(join(models, 'heb.traineddata.gz')) || !existsSync(join(models, 'eng.traineddata.gz'))) {
    // COULD NOT LOOK, said as that: `ocrRecognise.proof.mjs`' rule, for its reason.
    for (const label of CASES.slice(7)) roster.record(roster.mark(), label, false);
    process.stdout.write(`  no heb and eng models under ${models}, so no picture is recognised. Run node scripts/provision/tessdata.mjs\n`);
  } else {
    const printed = [...SCAN_LINES.map((line) => ('bullet' in line ? `• ${line.typed}` : line.typed)), ...SCAN_TABLE_CELLS.flat()];
    /** The picture recognised, its layer written, and PDFium's reading of it. @param {0 | 90 | 180 | 270} turn */
    const ofPicture = async (turn) => {
      const { bytes } = await rtlScan(ROOT, turn);
      const held = await mupdfWriter.open(bytes);
      const languages = /** @type {const} */ (['heb', 'eng']);
      const answer = await recognisePage(held, { page: 0, languages, modelDirectory: models });
      await mupdfWriter.close(held);
      const read = (await pdfiumLines(await applyOcrPage(bytes, { kind: 'ocrPage', page: 0, languages, engine: 'tesseract' }, answer))).join('\n');
      return { read, missing: printed.filter((typed) => !read.includes(typed)) };
    };
    const upright = await ofPicture(0);
    const directionMarks = /[\u{200E}\u{200F}\u{202A}-\u{202E}\u{2066}-\u{2069}]/u;
    check(CASES[7], upright.missing.length === 0 && !directionMarks.test(upright.read), `missing ${JSON.stringify(upright.missing)} from ${JSON.stringify(upright.read)}`);
    /** @type {string[]} */
    const lost = [];
    for (const turn of /** @type {const} */ ([90, 180, 270])) {
      const { read, missing } = await ofPicture(turn);
      if (missing.length > 0) lost.push(`${String(turn)}: missing ${JSON.stringify(missing)} from ${JSON.stringify(read)}`);
    }
    check(CASES[8], lost.length === 0, lost.join('\n      '));
  }

  if (failures.length > 0) {
    process.stderr.write(`\nRight-to-left recognition — ${String(failures.length)} failure(s):\n\n${failures.map((failure) => `  - ${failure}`).join('\n\n')}\n\n`);
    process.exit(1);
  }
  process.stdout.write(`\n${roster.format('right-to-left recognition case')}`);
} catch (error) {
  process.stderr.write(`\n${formatError(error)}\n`);
  process.exitCode = 1;
}
