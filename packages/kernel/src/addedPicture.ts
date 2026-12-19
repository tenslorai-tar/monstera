import { zlibSync } from 'fflate';

import type { Image, PDFDocument, PDFObject } from './mupdfRaw.js';

/**
 * A picture this build places, added to the document and written COMPRESSED, with its soft mask (ADR-0287 Decision 7).
 *
 * **MuPDF writes a picture it decoded as raw samples**: a PNG has no filter a PDF can carry, so `addImage` stores the
 * pixels unfiltered, and the alpha as an unfiltered `/SMask` beside them, with an empty `/DecodeParms`. Measured
 * 2026-11-06: a 400 × 300 PNG with alpha saved 360,000 bytes of RGB and 120,000 of mask. Each stream with no `/Filter`
 * is deflated here and marked `/FlateDecode`; one that already has a filter (a JPEG's `/DCTDecode`) is left as it is.
 * The samples are the same, so the pixel size and the look do not change. Only the picture this command adds is
 * touched: a picture already in the document never passes through here, and MuPDF hands back the same object for the
 * same bytes, which this then finds already filtered.
 */
export function addedCompressed(document: PDFDocument, image: Image): PDFObject {
  const added = document.addImage(image);
  for (const stream of [added, added.get('SMask')]) {
    if (!stream.isIndirect() || !stream.isStream() || !stream.get('Filter').isNull()) continue;
    stream.writeRawStream(zlibSync(stream.readRawStream().asUint8Array(), { level: 6 }));
    stream.put('Filter', document.newName('FlateDecode'));
    stream.delete('DecodeParms');
  }
  return added;
}
