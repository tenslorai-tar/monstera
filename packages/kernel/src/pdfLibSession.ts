import { PDFDocument, ParseSpeeds } from '@cantoo/pdf-lib';

import type { ByteImage } from './engineSeam.js';

/**
 * The one way a byte-image command opens a document with `@cantoo/pdf-lib`.
 *
 * ## `updateMetadata: false`, and it is what makes `reproducible: true` TRUE
 *
 * pdf-lib defaults to `updateMetadata: true`, which rewrites `/ModDate` and
 * `/Producer` on every save. A command that declares `reproducible: true` and
 * loads with the default is **mis-declared**: re-running it against the same
 * document produces different bytes, and §3a's replay reads that declaration.
 *
 * Measured 2026-09-07 with two applies separated by 1.1 seconds:
 *
 * | command | same bytes | `/ModDate` |
 * |---|---|---|
 * | `generateToc` (unpinned) | **no** | `172400Z` → `172401Z` |
 * | `insertImagePage` (unpinned; the command was removed 2026-10-17) | **no** | `172401Z` → `172402Z` |
 * | `watermarkPages` (pinned) | yes | `172402Z` → `172402Z` |
 *
 * ## Why a function rather than a rule, and a rule as well
 *
 * The knowledge was already in this repository and had already been paid for:
 * `docs/FEATURES.md`'s watermark row records that `updateMetadata: false` is
 * what makes its `reproducible: true` true, and that **the byte-equality case
 * cannot see the stamp**, because two saves normally land inside one clock
 * tick. Four call sites had the flag and two did not — the class was left while
 * the instance was fixed, which is Rule 0's *fix the class, not the instance*.
 *
 * So the choice is a name rather than a paragraph somebody has to read and
 * reject (QQQ-3), and `monstera/no-unpinned-pdf-load` makes the bare form
 * unavailable rather than discouraged — because a helper sitting beside a legal
 * inline call is the same trap one step on.
 *
 * ## Loaded for an incremental update (ADR-0127)
 *
 * A command's result is its input with one revision appended, written by
 * {@link appendRevision}: a whole rewrite of a 127,082-object document costs
 * 192–239 s where the append costs a fraction of the load, and ADR-0008's
 * conditions 2, 3 and 5 were executed before it was allowed. `commit()` refuses a
 * document not loaded this way, so the two helpers are one route.
 *
 * ## Parsed without a timer wait every 100 objects
 *
 * `parseSpeed` defaults to `ParseSpeeds.Slow`, a zero-delay timer per hundred objects parsed — the reading half of
 * {@link WITHOUT_YIELDS}' mechanism. Pinned for the measurement `monstera/no-unpinned-pdf-load` carries.
 */
export async function openForWriting(image: ByteImage): Promise<PDFDocument> {
  const lead = bytesBeforePdf(image);
  // NO EXEMPTION AND NO DISABLE. This call pins the flag, so it passes the rule
  // on its own merits — unlike `geometry.ts` under `no-bare-y-flip`, where the
  // legal spelling is textually identical to the banned one and a file
  // exemption is the only thing that separates them.
  const document = await PDFDocument.load(lead === 0 ? image : image.slice(lead), {
    updateMetadata: false,
    forIncrementalUpdate: true,
    parseSpeed: ParseSpeeds.Fastest,
  });
  if (lead > 0) leads.set(document, image.slice(0, lead));
  return document;
}

/** The bytes that stood before `%PDF` in a document {@link openForWriting} opened, where there were any. */
const leads = new WeakMap<PDFDocument, Uint8Array>();

/** How far into a file a reader looks for `%PDF-`: MuPDF's own 1,024 (`pdf-xref.c`, `pdf_load_version`). */
const HEADER_WINDOW = 1024;

/**
 * How many bytes stand before `%PDF-`, as a mail gateway or a download script leaves them; 0 where none do, or where
 * there is no header to find.
 *
 * EVERY OFFSET IN A PDF IS COUNTED FROM THE HEADER, and pdf-lib counts the ones it writes from the first byte it was
 * given. So it is given the document without them, and {@link appendRevision} puts them back in front: measured
 * 2026-12-19, a file with 31 such bytes got a revision whose offsets were 31 out, which a reader could show only by
 * rebuilding the file, and whose next save then broke the signature in it.
 */
function bytesBeforePdf(image: ByteImage): number {
  const at = Buffer.from(image.buffer, image.byteOffset, Math.min(image.byteLength, HEADER_WINDOW)).indexOf('%PDF-', 0, 'latin1');
  return Math.max(at, 0);
}


/**
 * The one way a pdf-lib command writes its result: the input, byte for byte, with one revision appended (ADR-0127).
 *
 * ## A form is the caller's to refresh
 *
 * `save()` regenerates the appearance of every field a command changed; the incremental route turns that off
 * (pdf-lib forces `updateFieldAppearances: false` there), so a command that creates or changes a field calls the
 * form's `updateFieldAppearances()` before this. A command that never asks for the form has nothing to refresh, and
 * asking for it here would create an `/AcroForm` in every document.
 *
 * @param options `useObjectStreams: false` where a reader of the result needs a classic cross-reference table
 */
export async function appendRevision(document: PDFDocument, options: { readonly useObjectStreams?: boolean } = {}): Promise<Uint8Array> {
  const written = await document.commit({ ...(options.useObjectStreams === undefined ? {} : { useObjectStreams: options.useObjectStreams }), ...WITHOUT_YIELDS });
  const lead = leads.get(document);
  if (lead === undefined) return written;
  const whole = new Uint8Array(lead.byteLength + written.byteLength);
  whole.set(lead);
  whole.set(written, lead.byteLength);
  return whole;
}

/**
 * pdf-lib writes WITHOUT handing the event loop back every 50 objects (`objectsPerTick`, its default 50).
 *
 * Each hand-back is a `setTimeout(0)`, and on Windows a timer is not due before the clock's next tick: measured on the
 * Windows build machine (KKKKKKKK-2, 2026-10-15), 7,178 objects saved in 3,963–4,194 ms with the default and in
 * 129–138 ms without it, about 28 ms a wait. Everything that writes with pdf-lib here runs in a host process or a test,
 * where no screen waits on the loop between two objects, so the waits are pure cost; a large CSV import paid it on every
 * part it composed. Spread into every pdf-lib serialisation, which `pdfLibSession.test.ts` holds to this module.
 */
const WITHOUT_YIELDS = { objectsPerTick: Number.POSITIVE_INFINITY } as const;

/**
 * The one way a pdf-lib document is written WHOLE — a new document a host composed, or a test's fixture — without
 * the timer yields ({@link WITHOUT_YIELDS}). A command's result is {@link appendRevision}'s instead.
 */
export function wholeFile(document: PDFDocument, options: { readonly useObjectStreams?: boolean } = {}): Promise<Uint8Array> {
  return document.save({ ...(options.useObjectStreams === undefined ? {} : { useObjectStreams: options.useObjectStreams }), ...WITHOUT_YIELDS });
}
