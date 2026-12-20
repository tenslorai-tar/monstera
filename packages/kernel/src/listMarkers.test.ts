import { LIST_ENTRY } from '@monstera/shared';
import { describe, expect, it } from 'vitest';

import { type MarkerRow, listMarkerOf, listMarkersOf } from './listMarkers.js';

/**
 * A bullet told from a letter by its shape. The rows are drawn here pixel by pixel, at the size a 12-point line has at
 * the recogniser's 200 pixels an inch (an x-height of 17), so each case says exactly what ink stood where; the engine's
 * own answers over real pages are `ocrRecognise.proof.mjs`'.
 */

const X_HEIGHT = 17;
const BASELINE = 40;
const START = 60;

/** A white raster and a pen: `ink(x, y)` true paints the pixel, sampled four by four so edges are grey, as a scan's are. */
function raster(paint: (ink: (inside: (x: number, y: number) => boolean, shade?: number) => void) => void) {
  const [width, height] = [260, 60];
  const grey = new Uint8Array(width * height).fill(255);
  paint((inside, shade = 0) => {
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let covered = 0;
        for (let sy = 0; sy < 4; sy += 1) for (let sx = 0; sx < 4; sx += 1) if (inside(x + (sx + 0.5) / 4, y + (sy + 0.5) / 4)) covered += 1;
        if (covered > 0) grey[y * width + x] = Math.min(grey[y * width + x] ?? 255, Math.round(255 - ((255 - shade) * covered) / 16));
      }
    }
  });
  return { grey, width, height };
}

type Inside = (x: number, y: number) => boolean;
const disc = (cx: number, cy: number, r: number): Inside => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
const box = (x0: number, y0: number, x1: number, y1: number): Inside => (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
const less = (a: Inside, b: Inside): Inside => (x, y) => a(x, y) && !b(x, y);
const any = (...shapes: readonly Inside[]): Inside => (x, y) => shapes.some((shape) => shape(x, y));
/** The words of the row, as bars where letters stand, well clear of the mark. */
const WORDS = any(...Array.from({ length: 8 }, (_, at) => box(START + 40 + at * 14, BASELINE - X_HEIGHT, START + 48 + at * 14, BASELINE)));
const MIDDLE = BASELINE - 10;

/** An `e`: a round bowl, its bar, and the gap that opens it. */
const E = (x: number): Inside => {
  const [cx, cy, r] = [x + 8, BASELINE - 8.5, 8.5];
  return less(any(less(disc(cx, cy, r), disc(cx, cy, r - 3)), box(cx - r + 1, cy - 1.2, cx + r, cy + 1.2)), box(cx + 1, cy + 1.2, cx + r + 1, cy + 4.5));
};

const row = (first: number, last: number): MarkerRow => ({ from: 0, start: first, end: last, top: MIDDLE - 6, foot: MIDDLE + 6, baseline: BASELINE, xHeight: X_HEIGHT });

describe('listMarkerOf', () => {
  it.each([
    ['a disc', disc(START + 6, MIDDLE, 5.5), '•'],
    ['a large disc', disc(START + 9, MIDDLE, 9), '•'],
    ['a small disc', disc(START + 4, MIDDLE, 3.6), '•'],
    ['a square', box(START, MIDDLE - 5, START + 10, MIDDLE + 5), '▪'],
    ['a large square', box(START, MIDDLE - 8, START + 17, MIDDLE + 9), '■'],
    ['a diamond', (x: number, y: number) => Math.abs(x - START - 9) + Math.abs(y - MIDDLE) <= 9, '◆'],
    [
      'a hollow diamond standing on the baseline',
      less((x, y) => Math.abs(x - START - 9) + Math.abs(y - BASELINE + 9) <= 9, (x, y) => Math.abs(x - START - 9) + Math.abs(y - BASELINE + 9) <= 6),
      '◇',
    ],
    ['a triangle', (x: number, y: number) => x >= START && Math.abs(y - MIDDLE) <= 7 * (1 - (x - START) / 13), '‣'],
    ['a ring', less(disc(START + 6, MIDDLE, 6), disc(START + 6, MIDDLE, 4)), '◦'],
    ['a hollow square', less(box(START, MIDDLE - 6, START + 12, MIDDLE + 6), box(START + 2, MIDDLE - 4, START + 10, MIDDLE + 4)), '▫'],
    ['a hollow box', less(box(START, BASELINE - 18, START + 18, BASELINE), box(START + 2, BASELINE - 16, START + 16, BASELINE - 2)), '□'],
  ])('reads %s, whatever character the engine answered for it', (_name, shape, character) => {
    const page = raster((ink) => {
      ink(shape);
      ink(WORDS);
    });
    const found = listMarkerOf(page, row(START, START + 12));
    expect(found?.character).toBe(character);
    expect(found?.leftOut).toBe(false);
    // AND IT BEGINS A LIST ENTRY for the grouping, the editor and the writer, which read the one rule.
    expect(LIST_ENTRY.test(`${character} Water the bed`)).toBe(true);
  });

  it.each([
    ['an e', E(START)],
    ['a ¢, an e with a stroke through it', any(E(START), box(START + 7, BASELINE - 23, START + 9.5, BASELINE + 5))],
    ['an o, which stands on the baseline', less(disc(START + 8, BASELINE - 8.5, 8.5), disc(START + 8, BASELINE - 8.5, 5.5))],
    ['a 7', any(box(START, BASELINE - 24, START + 15, BASELINE - 21), (x, y) => Math.abs(x - START - 13 + (y - BASELINE + 22) * 0.4) < 1.8 && y > BASELINE - 22 && y < BASELINE)],
    ['an l', box(START, BASELINE - 24, START + 3, BASELINE)],
    ['a T', any(box(START, BASELINE - 24, START + 19, BASELINE - 21), box(START + 8, BASELINE - 24, START + 11, BASELINE))],
    ['a dash', box(START, BASELINE - 9, START + 14, BASELINE - 6)],
    ['a full stop', disc(START + 2, BASELINE - 2, 2)],
    ['an apostrophe', box(START, BASELINE - 25, START + 4, BASELINE - 18)],
    ['a plus', any(box(START, MIDDLE - 1.5, START + 14, MIDDLE + 1.5), box(START + 5.5, MIDDLE - 7, START + 8.5, MIDDLE + 7))],
  ])('leaves %s as the engine read it', (_name, shape) => {
    const page = raster((ink) => {
      ink(shape);
      ink(WORDS);
    });
    expect(listMarkerOf(page, row(START, START + 16))).toBeNull();
  });

  it('a round letter part of a WORD is no bullet: nothing stands clear after it', () => {
    const page = raster((ink) => {
      ink(disc(START + 6, MIDDLE, 5.5));
      ink(box(START + 14, BASELINE - 17, START + 20, BASELINE));
      ink(WORDS);
    });
    expect(listMarkerOf(page, row(START, START + 22))).toBeNull();
  });

  it('finds a bullet the engine LEFT OUT in the clear space before the words, and none outside the rectangle read', () => {
    const page = raster((ink) => {
      ink(disc(START + 6, MIDDLE, 5.5));
      ink(WORDS);
    });
    const words = row(START + 40, START + 140);
    expect(listMarkerOf(page, words)).toMatchObject({ character: '•', leftOut: true, box: { x0: START + 1, x1: START + 11 } });
    expect(listMarkerOf(page, { ...words, from: START + 20 })).toBeNull();
  });

  it('A LIST SPEAKS FOR A ROW that is not clear, and a letter at the same place is still a letter', () => {
    // FIVE ROWS OF ONE LIST, forty pixels apart: discs on three, a mark too broken to read on the fourth, an e on the fifth.
    const at = (index: number) => index * 60;
    const tall = { width: 260, height: 300, grey: new Uint8Array(260 * 300).fill(255) };
    const place = (index: number, shape: Inside) => {
      const drawn = raster((ink) => {
        ink(shape);
        ink(WORDS);
      });
      tall.grey.set(drawn.grey, at(index) * 260);
    };
    const round = disc(START + 6, MIDDLE, 5.5);
    for (const index of [0, 1, 2]) place(index, round);
    place(3, less(round, any(box(START + 5, MIDDLE - 6, START + 7, MIDDLE + 6), box(START, MIDDLE - 1, START + 12, MIDDLE + 1))));
    place(4, E(START));
    const rowAt = (index: number, top: number, foot: number, end: number): MarkerRow => ({
      ...row(START + 1, end),
      top: at(index) + top,
      foot: at(index) + foot,
      baseline: at(index) + BASELINE,
    });
    const broken = rowAt(3, MIDDLE - 5, MIDDLE + 5, START + 11);
    const rows = [...[0, 1, 2].map((index) => rowAt(index, MIDDLE - 5, MIDDLE + 5, START + 11)), broken, rowAt(4, BASELINE - 17, BASELINE, START + 16)];
    // THE PREMISE: the fourth row's own shape is none, so what it answers below is the list's.
    expect(listMarkerOf(tall, broken)).toBeNull();
    expect(listMarkersOf(tall, rows).map((marker) => marker?.character)).toStrictEqual(['•', '•', '•', '•', undefined]);
    // CONTROL: beside ONE other bullet it is nobody's list, and the engine's answer stands.
    expect(listMarkersOf(tall, [rows[0] ?? null, broken]).map((marker) => marker?.character)).toStrictEqual(['•', undefined]);
  });

  describe('a row that reads right to left', () => {
    const WIDTH = 260;
    const turned = (shape: Inside): Inside => (x, y) => shape(WIDTH - x, y);
    const right = (first: number, last: number, read = ''): MarkerRow => ({ ...row(WIDTH - first, WIDTH - last), from: WIDTH, rightToLeft: true, read });
    /** A boxy last letter of a word, as ם is in bold: hollow, upright, at the word's LEFT end, with the next word clear of it. */
    const MEM = less(box(0, BASELINE - 17, 17, BASELINE), box(3, BASELINE - 14, 14, BASELINE - 3));
    const heading = raster((ink) => {
      ink((x, y) => MEM(x - 110, y));
      ink(any(box(134, BASELINE - 17, 142, BASELINE), box(148, BASELINE - 17, 156, BASELINE)));
      ink(any(box(60, BASELINE - 17, 68, BASELINE), box(74, BASELINE - 17, 82, BASELINE)));
    });

    it('finds its bullet at the RIGHT, its box where it stands, beside another row’s of its own list', () => {
      const page = raster((ink) => {
        ink(turned(disc(START + 6, MIDDLE, 5.5)));
        ink(turned(WORDS));
      });
      const [answered, left] = listMarkersOf(page, [right(START, START + 12, '*'), right(START + 40, START + 140, 'מים')]);
      expect(answered).toMatchObject({ character: '•', leftOut: false, box: { x0: WIDTH - START - 11, x1: WIDTH - START - 1 } });
      expect(left).toMatchObject({ character: '•', leftOut: true });
      // ROWS OF THE TWO DIRECTIONS ARE TWO LISTS, so one of each is nobody's list.
      expect(listMarkersOf(page, [row(START, START + 12), right(START + 40, START + 140)])).toStrictEqual([null, null]);
    });

    it('the boxy letter its first word ENDS in is no bullet, and a row read from its left takes it for one', () => {
      const first = { ...row(110, 156), top: BASELINE - 17, foot: BASELINE };
      expect(listMarkerOf(heading, first)?.character).toBe('□');
      expect(listMarkersOf(heading, [{ ...first, from: WIDTH, start: 156, end: 110, rightToLeft: true, read: 'סיכום' }])).toStrictEqual([null]);
    });

    it('a hollow mark the engine read as a letter of a script with boxy letters stays that letter; a solid one is a bullet', () => {
      const square = less(box(START, BASELINE - 18, START + 18, BASELINE), box(START + 2, BASELINE - 16, START + 16, BASELINE - 2));
      const page = raster((ink) => {
        ink(square);
        ink(WORDS);
      });
      for (const read of ['口', 'ロ', 'ㅁ']) expect(listMarkerOf(page, { ...row(START, START + 18), read })).toBeNull();
      expect(listMarkerOf(page, { ...row(START, START + 18), read: 'O' })?.character).toBe('□');
      const solid = raster((ink) => {
        ink(disc(START + 6, MIDDLE, 5.5));
        ink(WORDS);
      });
      expect(listMarkerOf(solid, { ...row(START, START + 12), read: '口' })?.character).toBe('•');
    });
  });

  it('a mark the engine left out is a bullet only beside ANOTHER row’s, and a speck alone is dirt', () => {
    const page = raster((ink) => {
      ink(disc(START + 6, MIDDLE, 5.5));
      ink(WORDS);
    });
    const words = row(START + 40, START + 140);
    expect(listMarkersOf(page, [words, null])).toStrictEqual([null, null]);
    expect(listMarkersOf(page, [words, words]).map((marker) => marker?.character)).toStrictEqual(['•', '•']);
  });

  it('reads a coloured bullet beside black words, and says nothing of a row too faint to tell ink from paper', () => {
    const coloured = raster((ink) => {
      ink(disc(START + 6, MIDDLE, 5.5), 165);
      ink(WORDS);
    });
    expect(listMarkerOf(coloured, row(START, START + 12))?.character).toBe('•');
    const faint = raster((ink) => {
      ink(disc(START + 6, MIDDLE, 5.5), 225);
      ink(WORDS, 225);
    });
    expect(listMarkerOf(faint, row(START, START + 12))).toBeNull();
  });
});
