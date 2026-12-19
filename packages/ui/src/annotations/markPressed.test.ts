// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';

import { redactionMarkAt } from './markPressed.js';

/** Which redaction mark a right press is on. The boxes are given, since happy-dom lays nothing out. */
afterEach(() => {
  document.body.replaceChildren();
});

function element(attributes: Readonly<Record<string, string>>, parent: HTMLElement, box?: readonly [number, number, number, number]): HTMLElement {
  const made = document.createElement('div');
  for (const [name, value] of Object.entries(attributes)) made.setAttribute(name, value);
  if (box !== undefined) made.getBoundingClientRect = () => new DOMRect(box[0], box[1], box[2] - box[0], box[3] - box[1]);
  parent.append(made);
  return made;
}

describe('redactionMarkAt', () => {
  it('answers the mark under the press, the one drawn on top where two overlap, and none beside them', () => {
    const page = element({ 'data-page': '2' }, document.body);
    const text = element({}, page);
    element({ 'data-annotation-kind': 'redact', 'data-annotation-index': '4' }, page, [0, 0, 100, 20]);
    element({ 'data-annotation-kind': 'redact', 'data-annotation-index': '7' }, page, [50, 10, 150, 40]);
    // THE TARGET IS THE TEXT, which is what a press on a mark lands on: the layer takes none.
    const at = (x: number, y: number): number | undefined => redactionMarkAt({ target: text, x, y });
    expect(at(10, 5)).toBe(4);
    expect(at(70, 15)).toBe(7);
    expect(at(10, 35)).toBeUndefined();
  });

  it('is asked of the pressed page alone, and of a redaction mark alone', () => {
    const page = element({ 'data-page': '0' }, document.body);
    const other = element({ 'data-page': '1' }, document.body);
    element({ 'data-annotation-kind': 'redact', 'data-annotation-index': '0' }, other, [0, 0, 100, 100]);
    element({ 'data-annotation-kind': 'square', 'data-annotation-index': '1' }, page, [0, 0, 100, 100]);
    expect(redactionMarkAt({ target: page, x: 5, y: 5 })).toBeUndefined();
    // CONTROL: the same press, on the page that holds the mark.
    expect(redactionMarkAt({ target: other, x: 5, y: 5 })).toBe(0);
    expect(redactionMarkAt({ target: document.body, x: 5, y: 5 })).toBeUndefined();
  });
});
