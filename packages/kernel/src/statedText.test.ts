import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import type { ByteImage } from './engineSeam.js';
import { mupdfWriter, withDocument } from './mupdfWriter.js';
import { applyAddAnnotation } from './pageAnnotations.js';
import { applyApplyRedactions } from './pageRedact.js';
import { statementsHeldTo, statementsOf } from './statedText.js';

/**
 * What a page's content SAYS about its words goes with the words a redaction takes: ADR-0163's correction of 2026-12-20,
 * read from the saved file, the bytes searched for the secret in every form it could be written in.
 */

const bytes = (text: string): Uint8Array => Uint8Array.from(Buffer.from(text, 'latin1'));
const text = (content: Uint8Array | undefined): string | undefined => (content === undefined ? undefined : Buffer.from(content).toString('latin1'));

describe('statementsHeldTo', () => {
  const line = (codes: string, said = '<FEFF004100420043>'): string => `BT /F 12 Tf /Span <</ActualText ${said}>> BDC <${codes}> Tj EMC ET`;

  it('cuts what is said to the characters still shown, where each was shown by a code of its own', () => {
    const before = statementsOf([bytes(line('000100020003'))]);
    expect(text(statementsHeldTo(bytes(line('00010003')), before))).toBe(line('00010003', '<FEFF00410043>'));
  });

  it('drops what is said where which character is left is not known, and the description with it', () => {
    // ONE GLYPH FOR TWO LETTERS, then a code shown twice.
    const ligature = 'BT /Span <</ActualText (fi) /Alt (a word) /Lang (en)>> BDC [<01> 20 <02>] TJ EMC ET';
    expect(text(statementsHeldTo(bytes(ligature.replace('<02>', '')), statementsOf([bytes(ligature)])))).toBe('BT /Span <<  /Lang (en)>> BDC [<01> 20 ] TJ EMC ET');
    const twice = line('000100010003');
    expect(text(statementsHeldTo(bytes(line('00010003')), statementsOf([bytes(twice)])))).toBe('BT /F 12 Tf /Span <<>> BDC <00010003> Tj EMC ET');
  });

  it('CONTROL: a sequence that shows what it showed is left as it was, however its strings are written', () => {
    const before = statementsOf([bytes(line('000100020003'))]);
    expect(statementsHeldTo(bytes(line('000100020003')), before)).toBeUndefined();
    expect(statementsHeldTo(bytes('/Span <</ActualText (\\376\\377\\000A\\000B\\000C)>> BDC [<0001> -3 <00020003>] TJ EMC'), before)).toBeUndefined();
  });
});

/** A page whose one line states its words, in its own content or in a form it draws. */
async function stating(where: 'page' | 'form'): Promise<ByteImage> {
  const made = await PDFDocument.create();
  const font = await made.embedFont(StandardFonts.Helvetica);
  const page = made.addPage([400, 400]);
  page.drawText(' ', { font, size: 12, x: 10, y: 10 });
  const key = page.node.newFontDictionary('F', font.ref).asString();
  const content = `BT ${key} 12 Tf 50 300 Td /Span <</ActualText (KEPTWORD SECRETNAME)>> BDC (KEPTWORD SECRETNAME) Tj EMC ET
BT ${key} 12 Tf 50 250 Td /Span <</ActualText (OTHERLINE)>> BDC (OTHERLINE) Tj EMC ET`;
  const context = made.context;
  if (where === 'page') {
    page.node.addContentStream(context.register(context.stream(content)));
  } else {
    const form = context.register(
      context.stream(content, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 400, 400], Resources: { Font: { [key.slice(1)]: font.ref } } }),
    );
    const name = page.node.newXObject('Fm', form);
    page.node.addContentStream(context.register(context.stream(`q ${name.asString()} Do Q`)));
  }
  return made.save({ useObjectStreams: false });
}

/** The saved file after the name is redacted: its bytes with every stream opened, and what its page reads. */
async function redacted(image: ByteImage): Promise<{ readonly raw: string; readonly read: string }> {
  const session = await mupdfWriter.open(image);
  let saved: ByteImage;
  try {
    // FROM BETWEEN THE TWO WORDS: the first is 73.3 points wide in Helvetica at 12.
    const width = 75;
    await applyAddAnnotation(session, {
      kind: 'addAnnotation',
      page: 0,
      stamp: { author: 'A. Tester', created: '2026-12-20T09:00:00.000Z' },
      annotation: { type: 'redact', over: 'region', rect: { x0: 50 + width, y0: 295, x1: 220, y1: 315 }, colour: [0, 0, 0], opacity: 1 },
    });
    await applyApplyRedactions(session, { kind: 'applyRedactions', pages: 'all', cover: 'none', images: 'pixels', keepTitle: false, keepBookmarks: false });
    saved = await mupdfWriter.serialise(session);
  } finally {
    await mupdfWriter.close(session);
  }
  const reopened = await mupdfWriter.open(saved);
  try {
    return await withDocument(reopened, (document) => {
      let raw = '';
      for (let number = 1; number < document.countObjects(); number += 1) {
        const object = document.newIndirect(number);
        raw += object.resolve().toString(true, true);
        if (object.isStream()) raw += Buffer.from(object.readStream().asUint8Array()).toString('latin1');
      }
      return { raw, read: document.loadPage(0).toStructuredText('').asText() };
    });
  } finally {
    await mupdfWriter.close(reopened);
  }
}

describe('a redaction takes what the content says as well as what it shows', () => {
  it.each(['page', 'form'] as const)('a line redacted in part says nothing of the part taken, in the %s’s own content', async (where) => {
    const { raw, read } = await redacted(await stating(where));
    expect(read).toContain('KEPTWORD');
    expect(read).toContain('OTHERLINE');
    expect(raw).not.toContain('SECRETNAME');
    // AND THE LINE NOTHING WAS TAKEN FROM still says its words: what is dropped is the changed sequence's alone.
    expect(raw).toContain('/ActualText(OTHERLINE)');
  });
});
