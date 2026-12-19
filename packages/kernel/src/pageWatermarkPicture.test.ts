import { crc32, deflateSync } from 'node:zlib';

import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, StandardFonts, degrees } from '@cantoo/pdf-lib';
import type { CommandOfKind } from '@monstera/contract';
import { describe, expect, it } from 'vitest';

import { ImageDecodeRefused } from './imageDimensions.js';
import { appliedTo } from './mupdfAppliedBytes.js';
import { mupdfWriter, withDocument } from './mupdfWriter.js';
import { rasterisePageRgba } from './pageImages.js';
import { applyRemovePageMarks, readPageMarks } from './pageMarks.js';
import { applyRestyleWatermarkPicture, applyWatermarkPages, applyWatermarkPicture } from './pageWatermark.js';

/**
 * A picture as the watermark (ADR-0300), against the real engine. Where it lands and how it looks is read from the PIXELS
 * a page draws; how many copies the file holds is read by pdf-lib, a library that did not write it.
 *
 * The picture is 40 by 20: its left half red, its right half blue, and the top right quarter wholly transparent. So one
 * reading tells its place, its size, which way it was turned, whether it was mirrored, and whether its transparency came
 * through — a plain square would look right in every one of those mistakes.
 */
const WIDE = 40;
const TALL = 20;

function pngOf(width: number, height: number, pixel: (x: number, y: number) => readonly [number, number, number, number]): Uint8Array {
  const chunk = (type: string, data: Uint8Array): Buffer => {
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
  return new Uint8Array(Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array(0))]));
}

const LOGO = pngOf(WIDE, TALL, (x, y) => (x < WIDE / 2 ? [255, 0, 0, 255] : y < TALL / 2 ? [0, 0, 0, 0] : [0, 0, 255, 255]));

const PICTURE: CommandOfKind<'watermarkPicture'> = {
  kind: 'watermarkPicture',
  pages: 'all',
  bytes: LOGO,
  opacity: 1,
  rotationDegrees: 0,
  scale: 0.5,
};

const WORDS: CommandOfKind<'watermarkPages'> = {
  kind: 'watermarkPages',
  pages: 'all',
  text: 'DRAFT',
  opacity: 0.4,
  rotationDegrees: 30,
  fontSize: 48,
  family: 'Helvetica',
};

/** Three pages of different shapes, the last turned a quarter, each with words of its own. */
async function threePages(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (const size of [
    [200, 500],
    [400, 300],
    [300, 400],
  ] as const) {
    document.addPage([...size]).drawText('Own words', { font, size: 9, x: 4, y: 4 });
  }
  document.getPage(2).setRotation(degrees(90));
  document.setModificationDate(new Date(Date.UTC(2001, 0, 2, 3, 4, 5)));
  return document.save();
}

type Colour = 'red' | 'blue' | 'white' | 'other';

/** The colour page `index` shows at each point, from the displayed page's left and top, at one pixel a unit. */
async function coloursAt(bytes: Uint8Array, index: number, points: readonly (readonly [number, number])[]): Promise<readonly Colour[]> {
  const session = await mupdfWriter.open(bytes);
  try {
    const { rgba, width } = await rasterisePageRgba(session, index, 1);
    return points.map(([x, y]) => {
      const at = (y * width + x) * 4;
      const [r, g, b] = [rgba[at] ?? 0, rgba[at + 1] ?? 0, rgba[at + 2] ?? 0];
      if (r > 230 && g > 230 && b > 230) return 'white';
      if (r > 200 && g < 60 && b < 60) return 'red';
      return b > 200 && r < 60 && g < 60 ? 'blue' : 'other';
    });
  } finally {
    await mupdfWriter.close(session);
  }
}

/** How many copies of the picture a file holds: image streams with a soft mask, which only the picture has, by pdf-lib. */
async function copiesOf(bytes: Uint8Array): Promise<number> {
  const document = await PDFDocument.load(bytes);
  return document.context
    .enumerateIndirectObjects()
    .filter(([, object]) => object instanceof PDFRawStream && object.dict.has(PDFName.of('SMask'))).length;
}

/** The pages carrying a watermark, and the settings recorded on it. */
async function watermarksOf(bytes: Uint8Array): Promise<{ readonly pages: readonly number[]; readonly settings: unknown }> {
  const session = await mupdfWriter.open(bytes);
  try {
    const { watermark } = await withDocument(session, (document) => readPageMarks(document));
    return { pages: watermark.pages, settings: watermark.settings === null ? null : (JSON.parse(watermark.settings) as unknown) };
  } finally {
    await mupdfWriter.close(session);
  }
}

describe('a picture as the watermark (ADR-0300)', () => {
  it('is centred on EACH page as the reader sees it, at its own proportions, a share of the page, with its transparency', async () => {
    const stamped = await appliedTo(await threePages(), applyWatermarkPicture, PICTURE);

    // 200 x 500: five units a pixel fits the width, half of that is 100 x 50 about (100, 250).
    expect(await coloursAt(stamped, 0, [[75, 262], [125, 262], [125, 238], [45, 250], [155, 262], [75, 220]])).toStrictEqual([
      'red', 'blue', 'white', 'white', 'white', 'white',
    ]);
    // 400 x 300: ten units fit the width, half of that is 200 x 100 about (200, 150).
    expect(await coloursAt(stamped, 1, [[150, 175], [250, 175], [250, 125], [95, 150]])).toStrictEqual(['red', 'blue', 'white', 'white']);
    // 300 x 400 TURNED, so 400 x 300 as it is seen: the same picture in the same place, upright.
    expect(await coloursAt(stamped, 2, [[150, 175], [250, 175], [250, 125], [95, 150]])).toStrictEqual(['red', 'blue', 'white', 'white']);
  });

  it('turns counter-clockwise about its own middle, on an unturned page and on a turned one', async () => {
    const stamped = await appliedTo(await threePages(), applyWatermarkPicture, { ...PICTURE, rotationDegrees: 90 });
    // 200 x 100 turned a quarter is 100 wide and 200 tall about (200, 150): red below, blue above right, clear above left.
    const points = [[180, 200], [220, 200], [220, 100], [180, 100], [130, 150]] as const;
    expect(await coloursAt(stamped, 1, points)).toStrictEqual(['red', 'red', 'blue', 'white', 'white']);
    expect(await coloursAt(stamped, 2, points)).toStrictEqual(['red', 'red', 'blue', 'white', 'white']);
  });

  it('is drawn at its opacity — CONTROL: at 1 the same point is the picture’s own colour', async () => {
    const faint = await appliedTo(await threePages(), applyWatermarkPicture, { ...PICTURE, opacity: 0.5 });
    const session = await mupdfWriter.open(faint);
    const image = await rasterisePageRgba(session, 0, 1).finally(() => mupdfWriter.close(session));
    const at = (262 * image.width + 75) * 4;
    expect(image.rgba[at + 1]).toBeGreaterThan(110);
    expect(image.rgba[at + 1]).toBeLessThan(145);
    expect(await coloursAt(await appliedTo(await threePages(), applyWatermarkPicture, PICTURE), 0, [[75, 262]])).toStrictEqual(['red']);
  });

  it('is ONE copy in the file however many pages show it, and the same command writes the same bytes', async () => {
    const plain = await threePages();
    // CONTROL: the counter sees nothing in the document before, so one is the picture's.
    expect(await copiesOf(plain)).toBe(0);
    const stamped = await appliedTo(plain, applyWatermarkPicture, PICTURE);
    expect(await copiesOf(stamped)).toBe(1);
    expect(Buffer.from(await appliedTo(plain, applyWatermarkPicture, PICTURE)).equals(Buffer.from(stamped))).toBe(true);
  });

  it('records its look and not its bytes, and only on the pages it was asked for', async () => {
    const stamped = await appliedTo(await threePages(), applyWatermarkPicture, { ...PICTURE, pages: [1] });
    expect(await watermarksOf(stamped)).toStrictEqual({ pages: [1], settings: { opacity: 1, rotationDegrees: 0, scale: 0.5 } });
    expect(await coloursAt(stamped, 0, [[75, 262]])).toStrictEqual(['white']);
  });

  it('CHANGES ITS LOOK after a save and reopen with no file: the same one picture, drawn anew', async () => {
    const stamped = await appliedTo(await threePages(), applyWatermarkPicture, PICTURE);
    const restyled = await appliedTo(stamped, applyRestyleWatermarkPicture, {
      kind: 'restyleWatermarkPicture',
      pages: 'all',
      opacity: 1,
      rotationDegrees: 0,
      scale: 0.25,
    });
    // HALF THE SIZE IT WAS: a point the old one covered is white, one nearer the middle is the picture's.
    expect(await coloursAt(restyled, 1, [[110, 175], [175, 162], [225, 162], [225, 138]])).toStrictEqual(['white', 'red', 'blue', 'white']);
    expect(await copiesOf(restyled)).toBe(1);
    expect((await watermarksOf(restyled)).settings).toStrictEqual({ opacity: 1, rotationDegrees: 0, scale: 0.25 });
  });

  it('a picture REPLACES words and words replace a picture, and the picture leaves the file with its watermark', async () => {
    const words = await appliedTo(await threePages(), applyWatermarkPages, WORDS);
    const picture = await appliedTo(words, applyWatermarkPicture, { ...PICTURE, replace: true });
    expect((await watermarksOf(picture)).settings).toStrictEqual({ opacity: 1, rotationDegrees: 0, scale: 0.5 });
    expect(await copiesOf(picture)).toBe(1);

    const back = await appliedTo(picture, applyWatermarkPages, { ...WORDS, replace: true });
    expect((await watermarksOf(back)).settings).toMatchObject({ text: 'DRAFT' });
    expect(await copiesOf(back)).toBe(0);

    const removed = await appliedTo(picture, applyRemovePageMarks, { kind: 'removePageMarks', marks: 'watermark' });
    expect((await watermarksOf(removed)).pages).toStrictEqual([]);
    expect(await copiesOf(removed)).toBe(0);
  });

  it('REMOVAL keeps a picture something still on a page draws — another program’s copy of the stamp in the page’s own content', async () => {
    const stamped = await PDFDocument.load(await appliedTo(await threePages(), applyWatermarkPicture, PICTURE));
    const contents = stamped.getPage(0).node.Contents();
    if (!(contents instanceof PDFArray)) throw new Error('the stamped page has no content array');
    contents.push(stamped.context.register(stamped.context.stream('q 10 0 0 10 0 0 cm /MonsteraPicture1 Do Q')));
    const removed = await appliedTo(await stamped.save(), applyRemovePageMarks, { kind: 'removePageMarks', marks: 'watermark' });
    const read = await PDFDocument.load(removed);
    expect(read.getPage(0).node.Resources()?.lookup(PDFName.of('XObject'), PDFDict).has(PDFName.of('MonsteraPicture1'))).toBe(true);
    expect(await copiesOf(removed)).toBe(1);
  });

  it('a file the decoder refuses is REFUSED BY NAME and changes nothing, the watermark it would have replaced included', async () => {
    const words = await appliedTo(await threePages(), applyWatermarkPages, WORDS);
    const session = await mupdfWriter.open(words);
    try {
      const before = await mupdfWriter.serialise(session);
      await expect(
        applyWatermarkPicture(session, { ...PICTURE, replace: true, bytes: new TextEncoder().encode('not a picture at all') }),
      ).rejects.toBeInstanceOf(ImageDecodeRefused);
      expect(Buffer.from(await mupdfWriter.serialise(session)).equals(Buffer.from(before))).toBe(true);
    } finally {
      await mupdfWriter.close(session);
    }
  });
});
