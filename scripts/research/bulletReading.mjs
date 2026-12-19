// @ts-check
/**
 * What recognition reads a list's bullets as, by shape and size, and whether the language model knows the character.
 *
 * Reported 2026-11-19: text recognition reads bullets as "e" or "¢". Three places could do it — the picture the
 * recogniser is given, the language data, or our handling of its answer — and this separates them: it prints the model's
 * own character set beside what each drawn bullet came back as, with the recogniser's box for it, and lines that really
 * begin with "e" and with "¢" beside them.
 *
 * Read before the fix (2026-12-19, `06eb8676`): the model holds `e ¢ ° « © * -` and none of `• ■ ▪ ◦ ○ ●`, so the same
 * disc came back as `¢` at 9 pt, `e` at 10.5 to 18 pt and `@` when larger, a square as `=`, a diamond as `©`. Run on a
 * build with `listMarkers.ts`, each shape row answers its bullet and each letter row its letter.
 *
 * Usage: node scripts/research/bulletReading.mjs
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';

import { mupdfWriter } from '../../packages/kernel/dist/mupdfWriter.js';
import { recognisePage } from '../../packages/kernel/dist/ocrRecognise.js';
import { SCAN_BULLETS, refuseStaleBuild } from '../lib/buildFreshness.mjs';
import { repoRoot } from '../lib/gitScope.mjs';
import { bindNativeEngine } from '../lib/nativeEngine.mjs';
import { tessdataDirectory } from '../provision/tessdata.mjs';

const ROOT = repoRoot();
bindNativeEngine(ROOT);
refuseStaleBuild(ROOT, SCAN_BULLETS, 10);
const MODELS = tessdataDirectory(ROOT);

// THE MODEL'S OWN CHARACTER SET, as it is stored in the trained data: one character a line, in UTF-8.
const packed = readFileSync(join(MODELS, 'eng.traineddata.gz'));
const model = gunzipSync(packed).toString('utf8');
for (const character of ['e', '¢', '•', '°', '«', '■', '▪', '◦', '○', '●', '©', '*', '-']) {
  process.stdout.write(`${character} ${new RegExp(`\\n${character.replace(/[*]/u, '\\*')} \\d`, 'u').test(model) ? 'is' : 'is NOT'} in the model's character set\n`);
}

const WORDS = ['Water the bed early', 'Order seeds in March', 'Check every label', 'Bring your own gloves'];
/** @type {Record<string, (page: import('@cantoo/pdf-lib').PDFPage, x: number, y: number, size: number, font: import('@cantoo/pdf-lib').PDFFont) => void>} */
const SHAPES = {
  glyph: (page, x, y, size, font) => page.drawText('•', { x, y, size, font }),
  disc: (page, x, y, size) => page.drawCircle({ x: x + size * 0.18, y: y + size * 0.3, size: size * 0.16 }),
  large: (page, x, y, size) => page.drawCircle({ x: x + size * 0.25, y: y + size * 0.34, size: size * 0.26 }),
  square: (page, x, y, size) => page.drawRectangle({ x, y: y + size * 0.16, width: size * 0.34, height: size * 0.34 }),
  ring: (page, x, y, size) => page.drawCircle({ x: x + size * 0.2, y: y + size * 0.32, size: size * 0.17, borderWidth: size * 0.05, borderColor: rgb(0, 0, 0) }),
  'hollow sq': (page, x, y, size) => page.drawRectangle({ x, y: y + size * 0.14, width: size * 0.36, height: size * 0.36, borderWidth: size * 0.05, borderColor: rgb(0, 0, 0) }),
  triangle: (page, x, y, size) => page.drawSvgPath(`M 0 0 L ${String(size * 0.42)} ${String(size * 0.22)} L 0 ${String(size * 0.44)} Z`, { x, y: y + size * 0.52, color: rgb(0, 0, 0) }),
  coloured: (page, x, y, size) => page.drawCircle({ x: x + size * 0.18, y: y + size * 0.3, size: size * 0.17, color: rgb(0.9, 0.45, 0.1) }),
  'letter o': (page, x, y, size, font) => page.drawText('o', { x, y, size, font }),
  'number 7': (page, x, y, size, font) => page.drawText('7', { x, y, size, font }),
  'dash -': (page, x, y, size, font) => page.drawText('-', { x, y, size, font }),
  'star *': (page, x, y, size, font) => page.drawText('*', { x, y, size, font }),
  diamond: (page, x, y, size) => page.drawSvgPath(`M 0 ${String(size * 0.2)} L ${String(size * 0.2)} 0 L ${String(size * 0.4)} ${String(size * 0.2)} L ${String(size * 0.2)} ${String(size * 0.4)} Z`, { x, y: y + size * 0.5, color: rgb(0, 0, 0) }),
  'hollow dia': (page, x, y, size) => page.drawSvgPath(`M 0 ${String(size * 0.2)} L ${String(size * 0.2)} 0 L ${String(size * 0.4)} ${String(size * 0.2)} L ${String(size * 0.2)} ${String(size * 0.4)} Z`, { x, y: y + size * 0.5, borderColor: rgb(0, 0, 0), borderWidth: size * 0.05 }),
  'letter e': (page, x, y, size, font) => page.drawText('e', { x, y, size, font }),
  'sign ¢': (page, x, y, size, font) => page.drawText('¢', { x, y, size, font }),
};

for (const family of [StandardFonts.Helvetica, StandardFonts.TimesRoman]) {
  for (const size of [9, 10.5, 12, 14, 18]) {
    for (const [name, draw] of Object.entries(SHAPES)) {
      const document = await PDFDocument.create();
      const font = await document.embedFont(family);
      const page = document.addPage([420, 300]);
      WORDS.forEach((words, at) => {
        const y = 240 - at * size * 1.6;
        draw(page, 40, y, size, font);
        page.drawText(words, { x: 40 + size * 1.5, y, size, font });
      });
      const session = await mupdfWriter.open(await document.save());
      const read = await recognisePage(session, { page: 0, languages: ['eng'], modelDirectory: MODELS });
      await mupdfWriter.close(session);
      const firsts = read.lines.map((line) => {
        const [first] = line.words;
        return first === undefined ? '(none)' : `${JSON.stringify(first.text)} ${first.confidence.toFixed(0)} ${(first.box[2] - first.box[0]).toFixed(1)}x${(first.box[3] - first.box[1]).toFixed(1)}`;
      });
      process.stdout.write(`${family.padEnd(12)} ${String(size).padStart(4)}pt ${name.padEnd(9)} ${firsts.join(' | ')}\n`);
    }
  }
}
