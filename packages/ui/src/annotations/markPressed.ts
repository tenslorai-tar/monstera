import { pageSlotAt } from '../useVisiblePages.js';

/**
 * The redaction mark a press landed on: its place in the page's walk, or `undefined` for a press on none.
 *
 * ## Read from what is drawn, at the moment of the press
 *
 * `AnnotationLayer` draws every pending redaction as an element over its page, at the region the burn-in covers, whatever
 * tool is on. So the mark under the pointer is the element there, answered at once: a right press opens its menu in the
 * same event, and the select tool's own answer is a read of `main`.
 *
 * BY GEOMETRY and not by the event's target: the layer takes no pointer events, so a press on a mark lands on the text or
 * the overlay. THE LAST ONE, the one drawn on top, where two overlap: the one a person sees under the pointer.
 */
export function redactionMarkAt(press: { readonly target: EventTarget | null; readonly x: number; readonly y: number }): number | undefined {
  const marks = pageSlotAt(press.target)?.element.querySelectorAll<HTMLElement>('[data-annotation-kind="redact"]') ?? [];
  const under = [...marks].filter((mark) => {
    const box = mark.getBoundingClientRect();
    return press.x >= box.left && press.x <= box.right && press.y >= box.top && press.y <= box.bottom;
  });
  const index = Number(under.at(-1)?.dataset['annotationIndex'] ?? '-1');
  return Number.isInteger(index) && index >= 0 ? index : undefined;
}
