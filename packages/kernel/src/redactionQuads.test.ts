import { describe, expect, it } from 'vitest';

import type * as mupdf from './mupdfRaw.js';
import { type GlyphLine, heldToItsLine, joinedOnTheirLines } from './redactionQuads.js';

/**
 * The quad rule's edges, on boxes written out. The burn-in itself, over MuPDF's own boxes and text extraction, is
 * `redactionLeading.test.ts`; these are the cases a real page does not reach on demand.
 *
 * Boxes are in MuPDF's displayed frame, y growing down, and already shrunk as the redaction filter shrinks them.
 */
const rect = (x0: number, y0: number, x1: number, y1: number): mupdf.Quad => [x0, y0, x1, y0, x0, y1, x1, y1];

/** A line of glyphs ten wide, from x 0, between y0 and y1 (their shrunk boxes). */
function line(count: number, y0: number, y1: number, offset = 0): GlyphLine {
  const glyphs = Array.from({ length: count }, (_unused, at) => ({ x0: offset + at * 10 + 1, y0, x1: offset + at * 10 + 9, y1 }));
  return { box: { x0: offset, y0, x1: offset + count * 10, y1 }, glyphs };
}

describe('joinedOnTheirLines', () => {
  type Quad = Parameters<typeof joinedOnTheirLines>[0][number];
  const at = (x0: number, x1: number, y = 100): Quad => [x0, y, x1, y, x0, y + 10, x1, y + 10];
  const glyph = (x0: number, x1: number) => ({ box: { x0, y0: 100, x1, y1: 110 }, glyphs: [{ x0, y0: 101, x1, y1: 109 }] });

  it('makes a right-to-left word’s letters one box, in whatever order they came', () => {
    expect(joinedOnTheirLines([at(60, 66), at(54, 60), at(47, 53)], [])).toStrictEqual([at(47, 66)]);
    expect(joinedOnTheirLines([at(60, 66), at(47, 53), at(54, 60)], [])).toStrictEqual([at(47, 66)]);
  });

  it('keeps a gap that holds a glyph of the page, one wider than half a line, and a line apart', () => {
    expect(joinedOnTheirLines([at(60, 66), at(52, 57)], [glyph(57.5, 59.5)])).toHaveLength(2);
    expect(joinedOnTheirLines([at(60, 66), at(52, 57)], [glyph(80, 86)])).toHaveLength(1);
    expect(joinedOnTheirLines([at(60, 66), at(47, 54)], [])).toHaveLength(2);
    expect(joinedOnTheirLines([at(60, 66), at(54, 60, 114)], [])).toHaveLength(2);
  });

  it('joins along a line that runs up the page', () => {
    const up = (y0: number, y1: number): Quad => [100, y0, 100, y1, 110, y0, 110, y1];
    expect(joinedOnTheirLines([up(60, 54), up(66, 60)], [])).toStrictEqual([up(66, 54)]);
  });
});

describe('heldToItsLine', () => {
  it('lifts the bottom above the next line’s glyphs and lowers the top beneath the line above’s', () => {
    const above = line(5, 0, 12);
    const own = line(5, 10, 22);
    const below = line(5, 20, 32);
    const held = heldToItsLine(rect(0, 9, 50, 23), [above, own, below]);
    // BETWEEN THE NEIGHBOURS' GLYPHS, by the clearance.
    expect(held[1]).toBeCloseTo(12.01, 5);
    expect(held[5]).toBeCloseTo(19.99, 5);
    // AND STILL ACROSS ITS OWN GLYPHS (10 to 22), so the burn-in still removes them.
    expect(held[1]).toBeLessThanOrEqual(22);
    expect(held[5]).toBeGreaterThanOrEqual(10);
  });

  it('CONTROL: a quad that touches no other line is answered unchanged', () => {
    const quad = rect(0, 10, 50, 22);
    expect(heldToItsLine(quad, [line(5, 0, 8), line(5, 10, 22), line(5, 30, 40)])).toBe(quad);
  });

  it('a neighbour beside the quad but not across from it is not a reason to narrow it', () => {
    // THE NEXT LINE STARTS AT x 100, past where this quad ends: overlapping heights, no common column.
    const quad = rect(0, 10, 50, 22);
    expect(heldToItsLine(quad, [line(5, 10, 22), line(5, 20, 32, 100)])).toBe(quad);
  });

  it('where lines overlap so far no height keeps one and removes the other, it KEEPS REMOVING its own line', () => {
    // THE NEIGHBOUR'S GLYPHS reach up past the middle of this line's: holding the quad off them would leave it
    // touching none of its own, and a redaction that left its words is the worse failure.
    // Here the neighbour's glyphs (9 to 30) start above this line's (10 to 22), so a bottom above them would be above
    // every glyph of this line too.
    const own = line(5, 10, 22);
    const below = line(5, 9, 30);
    const held = heldToItsLine(rect(0, 10, 50, 22), [own, below]);
    // HELD AT THE LAST HEIGHT THAT STILL MEETS ITS OWN GLYPHS, their top edge, and no further.
    expect(held[1]).toBe(10);
    expect(held[5]).toBe(10);
  });

  it('a quad on turned text is passed through as MuPDF made it', () => {
    const turned: mupdf.Quad = [0, 0, 10, 10, 5, -5, 15, 5];
    expect(heldToItsLine(turned, [line(5, 0, 12), line(5, 10, 22)])).toBe(turned);
  });
});
