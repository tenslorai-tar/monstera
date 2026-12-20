// @ts-check
/**
 * A page as a scanner gives it: one grey picture, with a paper tint and noise, and not a word of text in the file. What
 * recognition is proven on and walked with, made from a page drawn here.
 *
 * The caller has bound the native engine and has a current kernel build.
 */
import { PDFDocument, PDFName } from '@cantoo/pdf-lib';

import { NATIVE_ENGINE, refuseStaleBuild } from './buildFreshness.mjs';
import { repoRoot } from './gitScope.mjs';

const DPI = 200;

/**
 * Page 1 of `drawing` in grey at the recogniser's own resolution, tinted and speckled.
 *
 * @param {import('../../packages/kernel/dist/mupdfRaw.js').PDFDocument} drawing
 * @returns {Promise<{ samples: Uint8Array, width: number, height: number }>}
 */
export async function scannedSamples(drawing) {
  const { ColorSpace, Matrix } = await import('../../packages/kernel/dist/mupdfRaw.js');
  const pixmap = drawing.loadPage(0).toPixmap(Matrix.scale(DPI / 72, DPI / 72), ColorSpace.DeviceGray, false, true);
  const [width, height] = [pixmap.getWidth(), pixmap.getHeight()];
  const printed = new Uint8Array(pixmap.getPixels());
  pixmap.destroy();
  const samples = new Uint8Array(printed.length);
  // A FIXED SEQUENCE, so the noise is the same on every run and a failure can be looked at.
  let seed = 20261220;
  for (let at = 0; at < printed.length; at += 1) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    samples[at] = Math.max(0, Math.min(255, 22 + (printed[at] ?? 255) * 0.88 + (seed / 2147483648 - 0.5) * 16));
  }
  return { samples, width, height };
}

/**
 * A PDF of one upright page that is the picture of page 1 of `bytes`.
 *
 * @param {Uint8Array} bytes
 */
export async function scannedCopy(bytes) {
  refuseStaleBuild(repoRoot(), NATIVE_ENGINE, 1);
  const { mupdfWriter, withDocument } = await import('../../packages/kernel/dist/mupdfWriter.js');
  const session = await mupdfWriter.open(bytes);
  const { samples, width, height, size } = await withDocument(session, async (document) => {
    const [x0, y0, x1, y1] = document.loadPage(0).getBounds();
    return { ...(await scannedSamples(document)), size: /** @type {[number, number]} */ ([x1 - x0, y1 - y0]) };
  });
  await mupdfWriter.close(session);
  const scan = await PDFDocument.create({ updateMetadata: false });
  const page = scan.addPage(size);
  const picture = scan.context.register(
    scan.context.flateStream(samples, { Type: 'XObject', Subtype: 'Image', Width: width, Height: height, ColorSpace: 'DeviceGray', BitsPerComponent: 8 }),
  );
  page.node.set(PDFName.of('Resources'), scan.context.obj({ XObject: { Scan: picture } }));
  page.node.set(PDFName.of('Contents'), scan.context.register(scan.context.stream(`q ${String(size[0])} 0 0 ${String(size[1])} 0 0 cm /Scan Do Q`)));
  return scan.save({ useObjectStreams: false });
}
