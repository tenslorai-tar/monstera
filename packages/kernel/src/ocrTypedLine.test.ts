import { createHash } from 'node:crypto';

import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  type PDFPage,
  PDFRawStream,
  TextRenderingMode,
  beginText,
  decodePDFRawStream,
  degrees,
  endText,
  popGraphicsState,
  pushGraphicsState,
  setCharacterSqueeze,
  setFontAndSize,
  setTextMatrix,
  setTextRenderingMode,
  showText,
} from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { drawnOrder } from './bidiOrder.js';
import type { ByteImage } from './engineSeam.js';
import { mupdfWriter, withDocument } from './mupdfWriter.js';
import type { RecognisedLine } from './ocrRecognise.js';
import { applyOcrPage, glyphlessFont, writeRecognisedText } from './ocrTextLayer.js';
import { applyAddAnnotation } from './pageAnnotations.js';
import { ownLayerOf, pageKindOf } from './pageKind.js';
import { applyApplyRedactions, applyMarkMatchesForRedaction, everyMatchOn } from './pageRedact.js';
import { findInPages } from './textSearch.js';
import { type PageText, STEXT_OPTION_STRING, linesOf, pageTextJsonOf, parsePageText } from './textStructure.js';

/**
 * Hebrew and Arabic as the recogniser writes them, read back by MuPDF as a person would type them (ADR-0301). PDFium's
 * half, Chrome's and Edge's viewer, is `rtlRecognition.proof.mjs`.
 */

/** Every shape a line takes: a word, phrases, marks, a date, a code, a number, brackets, and either script inside the other. */
const LINES = [
  'כתף',
  'נועה דוגמה',
  'אחת שתיים שלוש',
  'שָׁלוֹם עוֹלָם',
  'תאריך 15/06/2026 קוד',
  'קוד DEMO-2026-001 נשלח.',
  'קוד DEMO-2026-001.',
  'מספר 123456789',
  '(כתף ימין) טלפון: 12',
  'בן-גוריון, 3.5 ק"מ',
  'שלום Monstera PDF עולם',
  'The word שלום means peace',
  'مرحبا بالعالم 2026',
  'كتابٌ جديد',
  'Plain English, with 12 words (more or less).',
] as const;

const SIDE = 612;
type Box = [number, number, number, number];

/**
 * `typed` as a recogniser answers it: its words as typed, each boxed WHERE IT STANDS on the page, from x 60 at `foot`.
 * The letters have unequal widths, as a scan's do, so no two words share a pitch.
 */
function lineOf(typed: string, foot: number): RecognisedLine {
  const words = typed.split(' ');
  const same = (text: string): string => Array.from(text, (c) => ('()'.includes(c) ? '(' : c)).sort().join('');
  const boxes = new Map<number, Box>();
  let x = 60;
  for (const each of drawnOrder(typed).split(' ')) {
    const at = words.findIndex((word, index) => !boxes.has(index) && same(word) === same(each));
    const width = Array.from(each).reduce((sum, c) => sum + (/\p{M}/u.test(c) ? 0 : 5 + ((c.codePointAt(0) ?? 0) % 5)), 0);
    boxes.set(at, [x, foot, x + width, foot + 11]);
    x += width + 4;
  }
  return {
    text: typed,
    box: [60, foot, x - 4, foot + 11],
    words: words.map((text, at) => {
      const box = boxes.get(at);
      if (box === undefined) throw new Error(`no place for ${text}`);
      return { text, box, confidence: 90 };
    }),
  };
}

/** A box on an upright page, where it is on one turned by `turn` so that it stands at the same place on screen. */
function turned([x0, y0, x1, y1]: readonly [number, number, number, number], turn: number): Box {
  if (turn === 90) return [SIDE - y1, x0, SIDE - y0, x1];
  if (turn === 180) return [SIDE - x1, SIDE - y1, SIDE - x0, SIDE - y0];
  if (turn === 270) return [y0, SIDE - x1, y1, SIDE - x0];
  return [x0, y0, x1, y1];
}

/** A page that is a picture, as a scan is, with `write` run on it. */
async function scan(write: (page: PDFPage, document: PDFDocument) => void, turn = 0): Promise<ByteImage> {
  const document = await PDFDocument.create({ updateMetadata: false });
  const page = document.addPage([SIDE, SIDE]);
  page.setRotation(degrees(turn));
  const picture = document.context.register(
    document.context.stream(new Uint8Array(64 * 64).fill(230), { Type: 'XObject', Subtype: 'Image', Width: 64, Height: 64, ColorSpace: 'DeviceGray', BitsPerComponent: 8 }),
  );
  const name = page.node.newXObject('Im', picture);
  page.node.addContentStream(document.context.register(document.context.stream(`q ${String(SIDE)} 0 0 ${String(SIDE)} 0 0 cm ${name.toString()} Do Q`)));
  write(page, document);
  return document.save({ useObjectStreams: false });
}

const rows = (typed: readonly string[]): readonly RecognisedLine[] => typed.map((each, row) => lineOf(each, 560 - row * 26));

/** The page's text as the application reads it. */
async function read(image: ByteImage): Promise<PageText> {
  const session = await mupdfWriter.open(image);
  try {
    return await withDocument(session, (document) => parsePageText(pageTextJsonOf(document.loadPage(0).toStructuredText(STEXT_OPTION_STRING))));
  } finally {
    await mupdfWriter.close(session);
  }
}
const typedOf = (page: PageText): string[] => linesOf(page).map((line) => line.text);
function found(page: PageText, query: string): number {
  const matches = findInPages([page], query, { limit: 50 });
  if (!matches.ok) throw new Error(`${query} could not be searched for`);
  return matches.value.length;
}

/** A layer as every version before 2026-12-20 wrote it: each word in the order typed, left to right across its box. */
function writeAsBefore(page: PDFPage, document: PDFDocument, lines: readonly RecognisedLine[]): void {
  const name = page.node.newFontDictionary('MonsteraGlyphless', glyphlessFont(document));
  const shown = lines.flatMap((line) =>
    line.words.flatMap(({ text, box }) => {
      const advancing = Array.from(text).filter((c) => !/\p{M}/u.test(c)).length;
      const size = box[3] - box[1];
      const hex = Array.from({ length: text.length }, (_, at) => text.charCodeAt(at).toString(16).padStart(4, '0')).join('');
      return [
        setFontAndSize(name, size),
        setCharacterSqueeze(((box[2] - box[0]) / (advancing * size)) * 100),
        setTextMatrix(1, 0, 0, 1, box[0], box[1]),
        showText(PDFHexString.of(hex)),
      ];
    }),
  );
  page.pushOperators(pushGraphicsState(), beginText(), setTextRenderingMode(TextRenderingMode.Invisible), ...shown, endText(), popGraphicsState());
}

describe('a recognised right-to-left line', () => {
  it.each([0, 90, 180, 270])('reads as it was typed, every shape of line, on a page turned %i degrees, each where it stands', async (turn) => {
    const upright = rows(LINES);
    const image = await scan((page, document) => {
      writeRecognisedText(
        page,
        glyphlessFont(document),
        upright.map((line) => ({ ...line, box: turned(line.box, turn), words: line.words.map((word) => ({ ...word, box: turned(word.box, turn) })) })),
      );
    }, turn);
    const page = await read(image);
    expect(typedOf(page)).toStrictEqual([...LINES]);
    for (const [at, line] of linesOf(page).entries()) {
      const box = upright[at]?.box ?? [0, 0, 0, 0];
      // ON SCREEN, WHERE THE WORDS ARE: two points at most, for a full stop placed after the word it ends.
      expect(Math.abs(line.box.topLeft.x - box[0]), LINES[at]).toBeLessThan(2);
      expect(Math.abs(line.box.bottomRight.x - box[2]), LINES[at]).toBeLessThan(2);
    }
  });

  it('is found by the words a person types, a word and a phrase; the reversed word is not', async () => {
    const page = await read(await scan((sheet, document) => void writeRecognisedText(sheet, glyphlessFont(document), rows(['נועה דוגמה', 'כאב בכתף', 'مرحبا بالعالم']))));
    expect([found(page, 'נועה דוגמה'), found(page, 'דוגמה'), found(page, 'כתף'), found(page, 'مرحبا بالعالم')]).toStrictEqual([1, 1, 1, 1]);
    expect([found(page, 'דוגמה נועה'), found(page, 'המגוד'), found(page, 'ףתכ'), found(page, 'ابحرم')]).toStrictEqual([0, 0, 0, 0]);
  });

  it('CONTROL: the order every earlier version wrote finds the reversed word and not the typed one', async () => {
    const page = await read(await scan((sheet, document) => { writeAsBefore(sheet, document, rows(['כתף', 'نص'])); }));
    expect([found(page, 'כתף'), found(page, 'ףתכ')]).toStrictEqual([0, 1]);
  });

  /**
   * A page's content streams, decoded and joined: what writing a recognition puts on it.
   *
   * WHY NOT THE WHOLE FILE, which this case pinned first: the layer's font lists every combining mark the RUNTIME's Unicode
   * knows, as it always has, so the same writer saves other bytes under Electron's Node, whose Unicode is newer (measured
   * 2026-12-20: U+1ACF to U+1ADD among the marks there and not under Node 24). The font is built by `glyphlessFont`, which
   * this change does not touch; what it touches is what the page draws.
   */
  const contentOf = async (bytes: Uint8Array): Promise<string> => {
    const saved = await PDFDocument.load(bytes, { updateMetadata: false });
    const contents = saved.getPage(0).node.Contents();
    const streams = contents instanceof PDFArray ? contents.asArray().map((ref) => saved.context.lookup(ref)) : [contents];
    return streams.map((stream) => (stream instanceof PDFRawStream ? Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1') : '')).join('\n');
  };

  it.each([
    [0, '03d8c3f2b023998bf50e527d530cbf08815ff1b567f0dc68465b9f98f33774f2'],
    [90, '5185fd5f001cdc10bc3ba8fd47b7815f1fd7d666e03d71dd4881b5d778f75bdc'],
    [180, 'a94ac3a2a0a542843949457b7a9a0cbf14bd505ef24a28bd540df6bca0e5d070'],
    [270, '5fe22435bceeb6de2b0d5ad0cf11ca6e3d5373282186f443077d1d7b610ef7aa'],
  ])('a page with no such letter draws what it always drew, turned %i degrees', async (turn, content) => {
    const document = await PDFDocument.create({ updateMetadata: false });
    const page = document.addPage([SIDE, SIDE]);
    if (turn !== 0) page.setRotation(degrees(turn));
    writeRecognisedText(page, glyphlessFont(document), rows(['Plain English, with 12 words (more or less).', 'Монстера', '• An item', '龍脈 x', 'मोन्स e •']));
    // THE WHOLE FILE WAS READ FROM THE CODE BEFORE THIS CHANGE (1f7a0afe) on these five lines under Node 24, run beside the
    // code after it, 2026-12-20, and was equal; the content pinned is that same file's, read the same day.
    const bytes = await document.save({ useObjectStreams: false });
    expect(createHash('sha256').update(await contentOf(bytes)).digest('hex')).toBe(content);
  });
});

const reading = (lines: readonly RecognisedLine[], languages = ['heb'] as const): { readonly lines: readonly RecognisedLine[]; readonly confidence: number; readonly languages: typeof languages } => ({ lines, confidence: 90, languages });
const COMMAND = { kind: 'ocrPage' as const, page: 0, languages: ['heb'] as const, engine: 'tesseract' as const };

describe('a page an earlier version recognised', () => {
  const typed = ['נועה דוגמה', 'כאבים בכתף ימין', 'מספר 123456789'];

  it('is a picture still, says an earlier version wrote it backwards, and is put right by reading it again', async () => {
    const old = await scan((page, document) => { writeAsBefore(page, document, rows(typed)); });
    const before = await read(old);
    expect([pageKindOf(before), ownLayerOf(before)]).toStrictEqual(['image-only', 'earlier']);
    expect([found(before, 'נועה דוגמה'), found(before, 'כתף')]).toStrictEqual([0, 0]);

    const again = await read(await applyOcrPage(old, COMMAND, reading(rows(typed))));
    expect(typedOf(again)).toStrictEqual(typed);
    expect([pageKindOf(again), ownLayerOf(again)]).toStrictEqual(['image-only', 'current']);
    // EACH WORD ONCE: the old layer went as the new one came.
    expect([found(again, 'נועה דוגמה'), found(again, 'כתף'), found(again, '123456789'), found(again, 'ףתכ')]).toStrictEqual([1, 1, 1, 0]);
  });

  it('after a redaction has rewritten the page as one stream, its layer is still taken off and nothing else is', async () => {
    const session = await mupdfWriter.open(await scan((page, document) => {
      writeAsBefore(page, document, rows(typed));
      // ANOTHER PROGRAM'S HIDDEN TEXT, in a font of its own: the document's, and never ours to take.
      const other = page.node.newFontDictionary('Scanner', glyphlessFont(document));
      const fonts = page.node.Resources()?.lookup(PDFName.of('Font'), PDFDict);
      fonts?.lookup(other, PDFDict).set(PDFName.of('BaseFont'), PDFName.of('GlyphLessFont'));
      page.pushOperators(beginText(), setTextRenderingMode(TextRenderingMode.Invisible), setFontAndSize(other, 10), setTextMatrix(1, 0, 0, 1, 60, 100), showText(PDFHexString.of('004f00740068006500720073')), endText());
    }));
    let image: ByteImage;
    try {
      await applyAddAnnotation(session, {
        kind: 'addAnnotation',
        page: 0,
        stamp: { author: 'A. Tester', created: '2026-12-20T09:00:00.000Z' },
        annotation: { type: 'redact', over: 'region', rect: { x0: 400, y0: 20, x1: 500, y1: 60 }, colour: [0, 0, 0], opacity: 1 },
      });
      await applyApplyRedactions(session, { kind: 'applyRedactions', pages: 'all', cover: 'solid', images: 'pixels', keepTitle: false, keepBookmarks: false });
      image = await mupdfWriter.serialise(session);
    } finally {
      await mupdfWriter.close(session);
    }
    const again = await read(await applyOcrPage(image, COMMAND, reading(rows(typed))));
    expect([found(again, 'נועה דוגמה'), found(again, '123456789'), found(again, 'המגוד')]).toStrictEqual([1, 1, 0]);
    expect(found(again, 'Others')).toBe(1);
  });

  it('CONTROL: real words on the page, and another program’s hidden ones, still make it a page of text', async () => {
    const words = await PDFDocument.create();
    const page = words.addPage([SIDE, SIDE]);
    for (let row = 0; row < 20; row += 1) page.drawText('Real words of the document, not recognised ones.', { x: 60, y: 560 - row * 20, size: 12 });
    const own = await read(await words.save());
    expect([pageKindOf(own), ownLayerOf(own)]).toStrictEqual(['text', 'none']);
  });
});

describe('redacting a name in a recognised right-to-left line', () => {
  it('marks it ONCE, over all of it and nothing beside it, where the engine answers a box a letter', async () => {
    const image = await scan((page, document) => void writeRecognisedText(page, glyphlessFont(document), rows(['שם: נועה דוגמה טלפון', 'קוד DEMO-1 נשלח', 'נועה דוגמה'])));
    const session = await mupdfWriter.open(image);
    try {
      // THE CONTROL: what the engine alone answers for the name.
      const alone = await withDocument(session, (document) => document.loadPage(0).search('נועה דוגמה', 500).map((hit) => hit.length));
      expect(alone).toStrictEqual([10, 10]);
      for (const query of ['נועה דוגמה', 'קוד DEMO-1']) await applyMarkMatchesForRedaction(session, { kind: 'markMatchesForRedaction', pages: 'all', query });
      const marks = await withDocument(session, (document) => document.loadPage(0).getAnnotations().map((each) => each.getRect().map(Math.round)));
      expect(marks).toHaveLength(3);
      const line = lineOf('שם: נועה דוגמה טלפון', 0);
      const name = line.words.slice(1, 3).map((word) => word.box);
      const [x0 = 0, , x1 = 0] = marks[0] ?? [];
      expect(Math.abs(x0 - Math.min(...name.map((box) => box[0])))).toBeLessThanOrEqual(2);
      expect(Math.abs(x1 - Math.max(...name.map((box) => box[2])))).toBeLessThanOrEqual(2);
    } finally {
      await mupdfWriter.close(session);
    }
  });

  it('asks the engine for more room until some is left, since it counts boxes and stops without a word', () => {
    const nine: [number, number, number, number, number, number, number, number][] = Array.from({ length: 9 }, () => [0, 0, 1, 0, 0, 1, 1, 1]);
    const asked: number[] = [];
    /** A page with `matches` matches of nine boxes each, filled and cut as `fz_search_stext_page` does. */
    const page = (matches: number) => ({
      search: (_query: string, room: number) => {
        asked.push(room);
        const boxes = Array.from({ length: matches }, () => nine);
        return boxes.slice(0, Math.ceil(room / 9)).map((hit, at) => hit.slice(0, Math.max(0, room - at * 9)));
      },
    });
    expect(everyMatchOn(page(1000), 'x')).toHaveLength(1000);
    expect(asked).toStrictEqual([4096, 8192, 16384]);
    // CONTROL: an ordinary page is asked once.
    asked.length = 0;
    expect(everyMatchOn(page(3), 'x')).toHaveLength(3);
    expect(asked).toStrictEqual([4096]);
  });

  it('leaves nothing of it in the file: not shown, not stated, and not spelt by the font’s own table', async () => {
    const image = await scan((page, document) => void writeRecognisedText(page, glyphlessFont(document), rows(['שם: נועה דוגמה טלפון', 'כתף ימין'])));
    const session = await mupdfWriter.open(image);
    let saved: ByteImage;
    try {
      await applyMarkMatchesForRedaction(session, {
        kind: 'markMatchesForRedaction',
        pages: 'all',
        query: 'נועה דוגמה',
      });
      await applyApplyRedactions(session, { kind: 'applyRedactions', pages: 'all', cover: 'none', images: 'pixels', keepTitle: false, keepBookmarks: false });
      saved = await mupdfWriter.serialise(session);
    } finally {
      await mupdfWriter.close(session);
    }
    const page = await read(saved);
    expect([found(page, 'נועה'), found(page, 'דוגמה'), found(page, 'כתף ימין'), found(page, 'טלפון')]).toStrictEqual([0, 0, 1, 1]);
    const reopened = await mupdfWriter.open(saved);
    try {
      const raw = await withDocument(reopened, (document) => {
        let all = '';
        for (let number = 1; number < document.countObjects(); number += 1) {
          const object = document.newIndirect(number);
          all += object.resolve().toString(true, true);
          if (object.isStream()) all += Buffer.from(object.readStream().asUint8Array()).toString('latin1');
        }
        return all.toLowerCase();
      });
      const codes = (text: string): string[] => Array.from(text, (c) => (c.codePointAt(0) ?? 0).toString(16).padStart(4, '0'));
      for (const word of ['נועה', 'דוגמה']) {
        expect(raw).not.toContain(codes(word).join(''));
        // THE FONT'S TABLE, one row a character: the word's characters in order would be rows one after another.
        expect(raw.replaceAll(/<[0-9a-f]{4}> <([0-9a-f]{4})>\s*/gu, '$1')).not.toContain(codes(word).join(''));
      }
      // CONTROL: the words that were kept are there to be found, in the very form searched for.
      expect(raw).toContain(codes('כתף').join(''));
    } finally {
      await mupdfWriter.close(reopened);
    }
  });
});
