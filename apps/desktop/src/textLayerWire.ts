import type { ChannelResult } from '@monstera/contract';
import type { TextLayerLine } from '@monstera/kernel';

/**
 * One line of a page's text layer as `document.pageTextLayer` answers it, REBUILT FIELD BY FIELD, as `searchPageHandler`
 * rebuilds a match: the kernel's shape and the channel's are two declarations that happen to agree today, and spreading one
 * into the other is how a field added kernel-side crosses without anyone deciding it should.
 *
 * AND A FIELD NOBODY NAMED HERE DOES NOT COMPILE. Left to a reader it was dropped in silence: the kernel said which way a
 * Hebrew line runs, the window laid it out by that, each half was proven, and the line reached the window without it
 * (2026-12-20, found in the running app).
 */
export function textLayerLineOnTheWire(line: TextLayerLine): ChannelResult<'document.pageTextLayer'>['lines'][number] {
  const { text, box, letters, direction, ...unnamed } = line;
  unnamed satisfies Record<PropertyKey, never>;
  return {
    text,
    box: { x0: box.x0, y0: box.y0, x1: box.x1, y1: box.y1 },
    // Absent for a line placed as before (ADR-0280, Decision 2).
    ...(letters === undefined
      ? {}
      : {
          letters: {
            origin: { x: letters.origin.x, y: letters.origin.y },
            direction: { x: letters.direction.x, y: letters.direction.y },
            size: letters.size,
            advances: [...letters.advances],
          },
        }),
    ...(direction === undefined ? {} : { direction }),
  };
}
