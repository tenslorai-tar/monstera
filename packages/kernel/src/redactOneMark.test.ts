import { PDFDocument, PDFRawStream, decodePDFRawStream } from '@cantoo/pdf-lib';
import type { AnnotationRect, CommandOfKind } from '@monstera/contract';
import { asDocVersion } from '@monstera/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { ByteImage, MupdfSession } from './engineSeam.js';
import * as mupdf from './mupdfRaw.js';
import { mupdfWriter, withDocument } from './mupdfWriter.js';
import { applyAddAnnotation } from './pageAnnotations.js';
import { rasterisePageRgba } from './pageImages.js';
import { applyApplyRedactionMark, applyApplyRedactions } from './pageRedact.js';

/**
 * One redaction mark applied, every other left a mark (the owner's request of 2026-12-19), read from the SAVED file.
 *
 * ## The page is arranged so the marks meet
 *
 * 612 by 792. Three lines of words and one photograph with a line drawn across it. FIRST covers the first line. OVERLAP
 * reaches into FIRST's box and over the second line's words, so a build that burned in every mark touching the one
 * chosen would take the second line too. INSIDE lies wholly within FIRST, so one that took the objects under the chosen
 * mark would take that mark with them. LEFT and RIGHT cover a half of the photograph each, and the line runs through both.
 */
const FIRST: AnnotationRect = { x0: 60, y0: 690, x1: 330, y1: 720 };
const OVERLAP: AnnotationRect = { x0: 300, y0: 640, x1: 560, y1: 705 };
const INSIDE: AnnotationRect = { x0: 100, y0: 695, x1: 140, y1: 715 };
const LEFT: AnnotationRect = { x0: 110, y0: 360, x1: 180, y1: 460 };
const RIGHT: AnnotationRect = { x0: 220, y0: 360, x1: 290, y1: 460 };
/** In walk order, which is the order they are added in. */
const MARKS = [FIRST, OVERLAP, INSIDE, LEFT, RIGHT] as const;

const STAMP = { author: 'A. Tester', created: '2026-12-19T09:00:00.000Z' } as const;
const CHOICES = { cover: 'none', images: 'pixels', keepTitle: false, keepBookmarks: false } as const;

/** The document: the page above, a title and an author, a bookmark, and a comment under each of FIRST and OVERLAP. */
async function document(): Promise<ByteImage> {
  const made = new mupdf.PDFDocument();
  let plain: ByteImage;
  try {
    // ONE FLAT RED, 400 by 200, as a JPEG: drawn at (100, 350), 200 wide and 120 tall.
    const pixels = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, 400, 200], false);
    const samples = new Uint8Array(400 * 200 * 3);
    for (let at = 0; at < samples.length; at += 3) samples[at] = 210;
    pixels.setPixels(samples);
    const photo = made.addImage(new mupdf.Image(pixels.asJPEG(92)));
    const font = made.addSimpleFont(new mupdf.Font('Helvetica'));
    const resources = made.addObject({ Font: { F: font }, XObject: { P: photo } });
    const words = (text: string, x: number, y: number): string => `BT /F 14 Tf ${String(x)} ${String(y)} Td (${text}) Tj ET`;
    const content = [
      words('ALPHASECRET first', 72, 700),
      words('BRAVOSECRET second', 400, 660),
      words('CHARLIEKEPT third', 72, 560),
      'q 200 0 0 120 100 350 cm /P Do Q',
      'q 0 0 1 RG 6 w 90 410 m 320 410 l S Q',
    ].join('\n');
    made.insertPage(-1, made.addPage([0, 0, 612, 792], 0, resources, content));
    const info = made.addObject({ Title: made.newString('The ALPHASECRET title'), Author: made.newString('An author') });
    made.getTrailer().put('Info', info);
    const outlines = made.addObject({ Type: made.newName('Outlines'), Count: 1 });
    const item = made.addObject({ Title: made.newString('A bookmark'), Parent: outlines });
    outlines.put('First', item);
    outlines.put('Last', item);
    made.getTrailer().get('Root').put('Outlines', outlines);
    plain = made.saveToBuffer('garbage').asUint8Array().slice();
  } finally {
    made.destroy();
  }
  return onSession(plain, async (session) => {
    const add = (annotation: CommandOfKind<'addAnnotation'>['annotation']): Promise<void> =>
      applyAddAnnotation(session, { kind: 'addAnnotation', page: 0, stamp: STAMP, annotation });
    for (const rect of MARKS) await add({ type: 'redact', over: 'region', rect, colour: [0, 0, 0], opacity: 1 });
    // AFTER THE MARKS, so each mark's place in the walk is its place in `MARKS`.
    await add({ type: 'square', rect: { x0: 200, y0: 700, x1: 230, y1: 712 }, colour: [0, 0.5, 0], opacity: 1, borderWidth: 1 });
    await add({ type: 'square', rect: { x0: 500, y0: 650, x1: 530, y1: 662 }, colour: [0, 0.5, 0], opacity: 1, borderWidth: 1 });
    return mupdfWriter.serialise(session);
  });
}

async function onSession<T>(bytes: ByteImage, work: (session: MupdfSession) => Promise<T>): Promise<T> {
  const session = await mupdfWriter.open(bytes);
  try {
    return await work(session);
  } finally {
    await mupdfWriter.close(session);
  }
}

/** The document with one mark applied, saved. */
const applied = (bytes: ByteImage, index: number, choices: Partial<typeof CHOICES> | Readonly<Record<string, unknown>> = {}): Promise<ByteImage> =>
  onSession(bytes, async (session) => {
    await applyApplyRedactionMark(session, { kind: 'applyRedactionMark', page: 0, index, version: asDocVersion(1), ...CHOICES, ...choices });
    return mupdfWriter.serialise(session);
  });

/**
 * Whether `text` is anywhere in the saved file, read by pdf-lib: in any stream once decoded, or in any other object, as
 * letters or as the two hexadecimal spellings a string may be written in.
 */
async function holds(bytes: ByteImage, text: string): Promise<boolean> {
  const spellings = [text, Buffer.from(text, 'latin1').toString('hex'), Buffer.from(text, 'latin1').toString('hex').toUpperCase()];
  const read = await PDFDocument.load(bytes, { updateMetadata: false });
  const bodies = read.context.enumerateIndirectObjects().map(([, object]) => {
    if (!(object instanceof PDFRawStream)) return object.toString();
    try {
      return object.dict.toString() + new TextDecoder('latin1').decode(decodePDFRawStream(object).decode());
    } catch {
      // A JPEG IS NOT A FILTER pdf-lib undoes: its own bytes are searched as they are.
      return object.dict.toString() + new TextDecoder('latin1').decode(object.contents);
    }
  });
  return bodies.some((body) => spellings.some((spelling) => body.includes(spelling)));
}

/** Each redact mark left on page 1, as its dictionary is written. */
const marksLeft = (bytes: ByteImage): Promise<readonly string[]> =>
  onSession(bytes, (session) =>
    withDocument(session, (opened) =>
      opened
        .loadPage(0)
        .getAnnotations()
        .filter((annotation) => annotation.getType() === 'Redact')
        .map((annotation) => {
          // ITS OWN ENTRIES, every reference followed and the appearance by its stream's bytes: what is compared is the
          // mark, and the numbers its objects are kept under are a save's to give.
          const object = annotation.getObject();
          const appearance = object.get('AP').get('N');
          const entries: string[] = [];
          object.forEach((value, key) => {
            if (key !== 'P' && key !== 'AP' && key !== 'Popup') entries.push(`${String(key)}=${value.resolve().toString()}`);
          });
          return `${entries.sort().join(' ')} AP=${appearance.isStream() ? appearance.readStream().asString() : 'none'}`;
        }),
    ),
  );

/** The colour the saved page draws at a point of user space, annotations included. */
async function drawnAt(bytes: ByteImage, x: number, y: number): Promise<readonly [number, number, number]> {
  const { rgba, width } = await onSession(bytes, (session) => rasterisePageRgba(session, 0, 1));
  const at = ((792 - y) * width + x) * 4;
  return [rgba[at] ?? 0, rgba[at + 1] ?? 0, rgba[at + 2] ?? 0];
}

/** The photograph as the saved file holds it, at a point of user space: its own pixels, whatever lies over them. */
function photoAt(bytes: ByteImage, x: number, y: number): readonly number[] {
  const opened = mupdf.PDFDocument.openDocument(bytes, 'application/pdf');
  if (!(opened instanceof mupdf.PDFDocument)) throw new Error('the case expected a PDF');
  try {
    const found: mupdf.PDFObject[] = [];
    for (let number = 1; number < opened.countObjects(); number += 1) {
      const object = opened.newIndirect(number);
      if (object.isStream() && String(object.get('Subtype')) === '/Image') found.push(object);
    }
    if (found.length !== 1) throw new Error(`the saved file holds ${String(found.length)} pictures, and the case reads one`);
    const pixmap = opened.loadImage(found[0] as mupdf.PDFObject).toPixmap();
    const [column, row] = [Math.floor(((x - 100) / 200) * pixmap.getWidth()), Math.floor((1 - (y - 350) / 120) * pixmap.getHeight())];
    const start = row * pixmap.getStride() + column * 3;
    return [...pixmap.getPixels().slice(start, start + 3)];
  } finally {
    opened.destroy();
  }
}

const isRed = ([r = 0, g = 0, b = 0]: readonly number[]): boolean => r > 180 && g < 60 && b < 60;
const isBlue = ([r = 0, g = 0, b = 0]: readonly number[]): boolean => b > 180 && r < 80 && g < 80;

describe('one redaction mark applied (applyRedactionMark)', () => {
  let marked: ByteImage;
  let before: readonly string[];
  beforeAll(async () => {
    marked = await document();
    before = await marksLeft(marked);
  });
  afterAll(() => {
    marked = new Uint8Array(0) as ByteImage;
  });

  it('CONTROL: the marked document holds every secret, all five marks, and both readers see them', async () => {
    for (const text of ['ALPHASECRET', 'BRAVOSECRET', 'CHARLIEKEPT', 'An author', 'A bookmark']) expect(await holds(marked, text), text).toBe(true);
    expect(before).toHaveLength(5);
    expect(isRed(photoAt(marked, 145, 380))).toBe(true);
  });

  it('removes what is under THAT mark from the saved file, and every other mark stays exactly as it was', async () => {
    const saved = await applied(marked, 0);
    expect(await holds(saved, 'ALPHASECRET')).toBe(false);
    // OVERLAP REACHES INTO THE BOX JUST APPLIED, and what is under it alone is still there: it is still a mark.
    expect(await holds(saved, 'BRAVOSECRET')).toBe(true);
    expect(await holds(saved, 'CHARLIEKEPT')).toBe(true);
    // FOUR LEFT, INSIDE among them, each with every entry and its own drawing as they were.
    expect(await marksLeft(saved)).toStrictEqual(before.slice(1));
  });

  it('takes the comment under that mark and leaves the one under another', async () => {
    const squares = (bytes: ByteImage): Promise<readonly number[]> =>
      onSession(bytes, (session) =>
        withDocument(session, (opened) =>
          opened
            .loadPage(0)
            .getAnnotations()
            .filter((annotation) => annotation.getType() === 'Square')
            .map((annotation) => Math.round(annotation.getRect()[0])),
        ),
      );
    const all = await squares(marked);
    expect(all).toHaveLength(2);
    expect(await squares(await applied(marked, 0))).toStrictEqual(all.slice(1));
    expect(await squares(await applied(marked, 1))).toStrictEqual(all.slice(0, 1));
  });

  it('blanks the photograph and cuts the line under that mark only: the half under the other is still whole', async () => {
    const saved = await applied(marked, 3);
    // THE PICTURE'S OWN PIXELS in the file, and not what is drawn over them.
    expect(isRed(photoAt(saved, 145, 380))).toBe(false);
    expect(isRed(photoAt(saved, 255, 380))).toBe(true);
    // THE LINE, read with the marks themselves taken off so their hatching is not what is seen.
    const bare = await onSession(saved, async (session) => {
      await withDocument(session, (opened) => {
        const page = opened.loadPage(0);
        for (const annotation of page.getAnnotations()) page.deleteAnnotation(annotation);
      });
      return mupdfWriter.serialise(session);
    });
    expect(isBlue(await drawnAt(bare, 145, 410))).toBe(false);
    expect(isBlue(await drawnAt(bare, 255, 410))).toBe(true);
    expect(isBlue(await drawnAt(bare, 310, 410))).toBe(true);
  });

  it('a second mark applied afterwards finishes the job, and applying all of them at once still takes every one', async () => {
    const second = await applied(await applied(marked, 0), 0);
    expect(await holds(second, 'BRAVOSECRET')).toBe(false);
    expect(await marksLeft(second)).toStrictEqual(before.slice(2));

    const all = await onSession(marked, async (session) => {
      await applyApplyRedactions(session, { kind: 'applyRedactions', pages: 'all', ...CHOICES });
      return mupdfWriter.serialise(session);
    });
    for (const text of ['ALPHASECRET', 'BRAVOSECRET']) expect(await holds(all, text), text).toBe(false);
    expect(await holds(all, 'CHARLIEKEPT')).toBe(true);
    expect(await marksLeft(all)).toStrictEqual([]);
  });

  it('does with the title, the author and the bookmarks what applying them all does', async () => {
    const gone = await applied(marked, 0);
    for (const text of ['ALPHASECRET title', 'An author', 'A bookmark']) expect(await holds(gone, text), text).toBe(false);
    // KEPT WHEN ASKED, and the author still goes.
    const kept = await applied(marked, 0, { keepTitle: true });
    expect(await holds(kept, 'ALPHASECRET title')).toBe(true);
    expect(await holds(kept, 'An author')).toBe(false);
  });

  it('REFUSES a handle that is a comment and not a mark, and changes nothing', async () => {
    await onSession(marked, async (session) => {
      const untouched = await mupdfWriter.serialise(session);
      await expect(
        applyApplyRedactionMark(session, { kind: 'applyRedactionMark', page: 0, index: 5, version: asDocVersion(1), ...CHOICES }),
      ).rejects.toThrow(/not a redaction mark/u);
      expect(await marksLeft(await mupdfWriter.serialise(session))).toStrictEqual(before);
      expect(await holds(untouched, 'ALPHASECRET')).toBe(true);
    });
  });
});
