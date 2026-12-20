import { channels } from '@monstera/contract';
import type { TextLayerLine } from '@monstera/kernel';
import { asDocVersion } from '@monstera/shared';
import { describe, expect, it } from 'vitest';

import { textLayerLineOnTheWire } from './textLayerWire.js';

describe('textLayerLineOnTheWire', () => {
  const WHOLE: Required<TextLayerLine> = {
    text: 'שם',
    box: { x0: 1, y0: 2, x1: 3, y1: 4 },
    letters: { origin: { x: 3, y: 4 }, direction: { x: 1, y: 0 }, size: 12, advances: [-600, -600] },
    direction: 'rtl',
  };

  it('carries every field a line has, and what it answers is what the channel takes', () => {
    const line = textLayerLineOnTheWire(WHOLE);
    expect(line).toStrictEqual(WHOLE);
    const answer = { version: asDocVersion(1), lines: [line], truncated: false, kind: 'text', ownLayer: 'none' };
    expect(channels['document.pageTextLayer'].result.parse(answer)).toStrictEqual(answer);
  });

  it('a line with neither letters nor a direction carries neither, not an undefined', () => {
    const line = textLayerLineOnTheWire({ text: 'Plain', box: WHOLE.box });
    expect(Object.keys(line)).toStrictEqual(['text', 'box']);
  });
});
