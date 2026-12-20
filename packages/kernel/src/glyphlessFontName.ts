/**
 * The name of the font Monstera's own recognition writes its invisible text in.
 *
 * **In a module that imports no library**, because the Word export reads it to tell recognised text from typed text and
 * sits in the MuPDF host's start graph, where `@cantoo/pdf-lib` — which `ocrTextLayer.ts` imports — must not be loaded
 * (`hostLoad.proof.mjs`). The layer writer and the readers take the name from here.
 */
export const GLYPHLESS_FONT_NAME = 'MonsteraGlyphless';

/**
 * The name of the font Monstera's recognition writes a line with RIGHT-TO-LEFT letters in (`ocrTypedLine.ts`), since
 * 2026-12-20. A name of its own, because it is how such a layer is told from an earlier version's: right-to-left letters
 * in {@link GLYPHLESS_FONT_NAME} were written backwards (ADR-0301 Decision 2).
 */
export const GLYPHLESS_TYPED_FONT_NAME = 'MonsteraGlyphlessTyped';

/** Whether `name`, with no subset tag, is a font MONSTERA's recognition wrote, and not another program's. */
export function isOwnLayerFont(name: string): boolean {
  return name === GLYPHLESS_FONT_NAME || name === GLYPHLESS_TYPED_FONT_NAME;
}
