import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFOperator,
  PDFOperatorNames,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFString,
  StandardFonts,
  TextRenderingMode,
  concatTransformationMatrix,
  decodePDFRawStream,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setTextRenderingMode,
} from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import type { MupdfSession } from './engineSeam.js';
import { mupdfWriter, withDocument } from './mupdfWriter.js';
import { applyApplyRedactions } from './pageRedact.js';

/**
 * The redaction leak corpus: seven places a redacted secret can survive a burn-in.
 *
 * ## Read back by a DIFFERENT reader
 *
 * MuPDF writes the burn-in, so MuPDF reading it back shares every blind spot it has.
 * pdf-lib parses the serialised bytes here and walks every indirect object, decoding
 * each stream it can and REFUSING one it cannot — a stream this reader cannot decode
 * is *could not look*, never *found nothing*.
 *
 * ## Every fixture has a control that runs the SAME pipeline
 *
 * The mark is placed away from the secret, the same burn-in runs, the same serialise
 * rewrites the page, and the reader must find the secret. Without that, a secret the
 * reader cannot see after MuPDF's rewrite — a string split by kerning, a re-encoded
 * image — would pass as removed.
 */

const SECRET = 'Salary 91000 GBP';
const PAGE: readonly [number, number] = [612, 792];

/** Where the secret sits, in PDF user space, and the same box in MuPDF's page space. */
const SECRET_BOX = { x: 72, y: 690, width: 300, height: 30 } as const;
/** A region of the same page with nothing in it. */
const EMPTY_BOX = { x: 72, y: 100, width: 300, height: 30 } as const;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A `/Redact` over `box`, given in PDF user space, converted to MuPDF's y-down page space. */
function mark(session: MupdfSession, box: Box): Promise<void> {
  return withDocument(session, (document) => {
    const page = document.loadPage(0);
    const annotation = page.createAnnotation('Redact');
    const top = PAGE[1] - (box.y + box.height);
    annotation.setRect([box.x, top, box.x + box.width, top + box.height]);
    annotation.update();
  });
}

/** Opens `bytes`, marks `box`, burns in, and answers the serialised result. */
async function burnIn(bytes: Uint8Array, box: Box, keepTitle = false): Promise<Uint8Array> {
  const session = await mupdfWriter.open(bytes);
  try {
    await mark(session, box);
    await applyApplyRedactions(session, {
      kind: 'applyRedactions',
      pages: [0],
      cover: 'solid',
      images: 'pixels',
      keepTitle,
      keepBookmarks: false,
    });
    return await mupdfWriter.serialise(session);
  } finally {
    await mupdfWriter.close(session);
  }
}

const HEX = [...new TextEncoder().encode(SECRET)]
  .map((byte) => byte.toString(16).padStart(2, '0'))
  .join('');

/** Every place the secret's text is spelt anywhere in the file, by pdf-lib. */
async function secretSites(bytes: Uint8Array): Promise<string[]> {
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  const sites: string[] = [];

  const visit = (value: unknown, path: string): void => {
    if (value instanceof PDFString || value instanceof PDFHexString) {
      if (value.decodeText().includes(SECRET)) sites.push(`string ${path}`);
    } else if (value instanceof PDFName) {
      // A NAME SPELLS TEXT TOO, decoded from its `#20` escapes: a named destination is one, as a value and as a key.
      if (value.decodeText().includes(SECRET)) sites.push(`name ${path}`);
    } else if (value instanceof PDFArray) {
      value.asArray().forEach((item, at) => { visit(item, `${path}[${String(at)}]`); });
    } else if (value instanceof PDFDict) {
      for (const [key, item] of value.entries()) {
        if (key.decodeText().includes(SECRET)) sites.push(`key ${path}${key.asString()}`);
        visit(item, `${path}${key.asString()}`);
      }
    }
  };

  for (const [ref, object] of document.context.enumerateIndirectObjects()) {
    const at = `${String(ref.objectNumber)} 0 R`;
    if (object instanceof PDFStream) {
      visit(object.dict, at);
      if (!(object instanceof PDFRawStream)) throw new Error(`${at}: a stream this reader cannot decode`);
      const decoded = new TextDecoder('latin1').decode(decodePDFRawStream(object).decode());
      const spelt = decoded.toLowerCase();
      if (decoded.includes(SECRET) || spelt.includes(HEX)) sites.push(`stream ${at}`);
    } else {
      visit(object, at);
    }
  }
  return sites;
}

async function fixture(build: (document: PDFDocument) => Promise<void> | void): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  document.addPage([...PAGE]);
  await build(document);
  return document.save({ useObjectStreams: false });
}

const onPage = (document: PDFDocument) => document.getPage(0);

/** THE TEXT LAYER: the secret drawn as ordinary text. */
const textLayer = () =>
  fixture(async (document) => {
    const font = await document.embedFont(StandardFonts.Helvetica);
    onPage(document).drawText(SECRET, { font, size: 18, x: 76, y: 698 });
  });

/** AN OCR LAYER: the same text in render mode 3, which is how a recognised scan carries it. */
const ocrLayer = () =>
  fixture(async (document) => {
    const font = await document.embedFont(StandardFonts.Helvetica);
    const page = onPage(document);
    page.pushOperators(setTextRenderingMode(TextRenderingMode.Invisible));
    page.drawText(SECRET, { font, size: 18, x: 76, y: 698 });
  });

/** A FORM FIELD whose value is the secret, with its widget under the mark. */
const formValue = () =>
  fixture((document) => {
    const field = document.getForm().createTextField('salary');
    field.setText(SECRET);
    field.addToPage(onPage(document), { ...SECRET_BOX });
  });

/** THE OTHER FIELD SHAPE: one dictionary that is both the field and its widget. */
const mergedFormValue = () =>
  fixture((document) => {
    const { context } = document;
    const field = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Widget',
        FT: 'Tx',
        T: PDFString.of('salary'),
        V: PDFString.of(SECRET),
        Rect: [SECRET_BOX.x, SECRET_BOX.y, SECRET_BOX.x + SECRET_BOX.width, SECRET_BOX.y + SECRET_BOX.height],
      }),
    );
    onPage(document).node.addAnnot(field);
    document.catalog.set(PDFName.of('AcroForm'), context.obj({ Fields: [field] }));
  });

/**
 * AN ANNOTATION THE MARK ONLY HALF COVERS (KKKKKK-3).
 *
 * The fixtures above put the annotation exactly under the mark, which a removal keyed on
 * *contains* would also pass. This one hangs below the mark by half its height, so only an
 * overlap test takes it — and a person who marked part of a comment asked for the comment's
 * text to go, not for the part they drew over.
 */
const partlyCoveredAnnotation = () =>
  fixture((document) => {
    const { context } = document;
    const note = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Square',
        Rect: [
          SECRET_BOX.x + SECRET_BOX.width / 2,
          SECRET_BOX.y - SECRET_BOX.height / 2,
          SECRET_BOX.x + SECRET_BOX.width * 1.5,
          SECRET_BOX.y + SECRET_BOX.height / 2,
        ],
        Contents: PDFString.of(SECRET),
      }),
    );
    onPage(document).node.addAnnot(note);
  });

/**
 * A LINK under the mark whose address carries the secret — the class `getAnnotations()`
 * hides, so the burn-in reaches it by a separate call.
 */
const linkAddress = () =>
  fixture((document) => {
    const { context } = document;
    const link = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [SECRET_BOX.x, SECRET_BOX.y, SECRET_BOX.x + SECRET_BOX.width, SECRET_BOX.y + SECRET_BOX.height],
        A: { S: 'URI', URI: PDFString.of(`https://example.invalid/?q=${SECRET}`) },
      }),
    );
    onPage(document).node.addAnnot(link);
  });

/** AN ANNOTATION under the mark whose contents are the secret. */
const annotationContents = () =>
  fixture((document) => {
    const { context } = document;
    const note = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Square',
        Rect: [SECRET_BOX.x, SECRET_BOX.y, SECRET_BOX.x + SECRET_BOX.width, SECRET_BOX.y + SECRET_BOX.height],
        Contents: PDFString.of(SECRET),
      }),
    );
    onPage(document).node.addAnnot(note);
  });

/** XMP AND INFO: the secret in the document's metadata, beside the same text on the page. */
const metadata = () =>
  fixture(async (document) => {
    const font = await document.embedFont(StandardFonts.Helvetica);
    onPage(document).drawText('Payroll', { font, size: 18, x: 76, y: 698 });
    document.setSubject(SECRET);
    const xmp =
      '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/">' +
      '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" ' +
      `xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:description>${SECRET}</dc:description>` +
      '</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>';
    const stream = document.context.register(
      document.context.stream(xmp, { Type: 'Metadata', Subtype: 'XML' }),
    );
    document.catalog.set(PDFName.of('Metadata'), stream);
  });

/**
 * AN ANNOTATION UNDER THE MARK THAT THE STRUCTURE TREE NAMES (ADR-0163). Deleting it from the page was not removing
 * it: the element's object reference kept it alive through the collection, `/Contents` and all.
 */
const taggedAnnotation = () =>
  fixture((document) => {
    const { context } = document;
    const page = onPage(document);
    const note = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Square',
        Rect: [SECRET_BOX.x, SECRET_BOX.y, SECRET_BOX.x + SECRET_BOX.width, SECRET_BOX.y + SECRET_BOX.height],
        Contents: PDFString.of(SECRET),
        StructParent: 0,
      }),
    );
    page.node.addAnnot(note);
    const structure = context.nextRef();
    const element = context.register(
      context.obj({ Type: 'StructElem', S: 'Annot', P: structure, Pg: page.ref, K: { Type: 'OBJR', Obj: note } }),
    );
    context.assign(
      structure,
      context.obj({ Type: 'StructTreeRoot', K: [element], ParentTree: context.obj({ Nums: [0, element] }) }),
    );
    document.catalog.set(PDFName.of('StructTreeRoot'), structure);
  });

describe('the redaction leak corpus', () => {
  const textCases = [
    ['an annotation under the mark that the structure tree names', taggedAnnotation],
    ['the text layer', textLayer],
    ['an OCR layer in render mode 3', ocrLayer],
    ['a form field value under the mark', formValue],
    ['a field merged with its widget, under the mark', mergedFormValue],
    ['annotation contents under the mark', annotationContents],
    ['an annotation the mark only half covers', partlyCoveredAnnotation],
    ['a link address under the mark', linkAddress],
  ] as const;

  for (const [name, build] of textCases) {
    describe(name, () => {
      it('CONTROL: a mark elsewhere on the page, through the same burn-in, leaves the secret readable', async () => {
        const sites = await secretSites(await burnIn(await build(), EMPTY_BOX));
        expect(sites.length).toBeGreaterThan(0);
      });

      it('a mark over it leaves the secret nowhere in the file', async () => {
        const sites = await secretSites(await burnIn(await build(), SECRET_BOX));
        expect(sites).toStrictEqual([]);
      });
    });
  }
});

describe('a page that also carries a TEXT MARKUP', () => {
  /**
   * The fixture: the secret, and a highlight over the line above it.
   *
   * A `/Highlight` has no `/Rect` — MuPDF answers `getRect` on one with *"Highlight annotations
   * have no Rect property"* and throws — so the burn-in's own sweep for objects under a mark threw
   * on any page carrying one. Found by a live run on 2026-09-20: the command answered `internal`
   * and the renderer said *Something went wrong inside Monstera*, naming nothing.
   */
  async function withHighlight(overSecret: boolean): Promise<Uint8Array> {
    const bytes = await fixture(async (document) => {
      const font = await document.embedFont(StandardFonts.Helvetica);
      const page = document.getPages()[0];
      page?.drawText(SECRET, { font, size: 18, x: SECRET_BOX.x, y: SECRET_BOX.y });
      page?.drawText('Ordinary paragraph text', { font, size: 18, x: 72, y: 300 });
    });
    const session = await mupdfWriter.open(bytes);
    try {
      await withDocument(session, (document) => {
        const page = document.loadPage(0);
        const highlight = page.createAnnotation('Highlight');
        // In MuPDF's y-down page space, as `mark` converts: over the secret, or over the other line.
        const top = PAGE[1] - (overSecret ? SECRET_BOX.y + 20 : 320);
        highlight.addQuadPoint([72, top, 380, top, 72, top + 20, 380, top + 20]);
        highlight.setColor([1, 0.9, 0.2]);
        highlight.update();
      });
      return await mupdfWriter.serialise(session);
    } finally {
      await mupdfWriter.close(session);
    }
  }

  /** How many annotations of each type the page carries, read back through MuPDF. */
  async function typesOn(bytes: Uint8Array): Promise<readonly string[]> {
    const session = await mupdfWriter.open(bytes);
    try {
      return await withDocument(session, (document) =>
        document.loadPage(0).getAnnotations().map((annotation) => annotation.getType()),
      );
    } finally {
      await mupdfWriter.close(session);
    }
  }

  it('BURNS IN AT ALL, where asking a markup for a rectangle used to throw', async () => {
    // The live failure, as a case: the mark is over the secret and the page also holds a highlight.
    // Before the fix this rejected, so the assertion is that it resolves AND removed the secret —
    // a version that swallowed the throw would leave the words in the file.
    const burned = await burnIn(await withHighlight(true), SECRET_BOX);
    expect(await secretSites(burned)).toStrictEqual([]);
  });

  it('takes the markup that sits UNDER the mark, as it takes every other covered object', async () => {
    const burned = await burnIn(await withHighlight(true), SECRET_BOX);
    expect(await typesOn(burned)).toStrictEqual([]);
  });

  it('CONTROL: a markup ELSEWHERE on the page survives the same burn-in', async () => {
    // Without this, "the markup is gone" would be satisfied by a burn-in that deletes every
    // annotation on the page — which is a different command from the one being tested.
    const burned = await burnIn(await withHighlight(false), SECRET_BOX);
    expect(await typesOn(burned)).toStrictEqual(['Highlight']);
  });
});

describe('the redaction leak corpus: XMP and Info metadata', () => {
  // NO REGION CAN BE MATCHED TO METADATA, so a burn-in anywhere removes it whole
  // (ADR-0079) and a mark elsewhere is not a control here: its control is a serialise
  // that burns nothing in, which must keep both copies.
  it('CONTROL: a serialise that burns nothing in keeps the secret in both', async () => {
    const session = await mupdfWriter.open(await metadata());
    try {
      const sites = await secretSites(await mupdfWriter.serialise(session));
      expect(sites.some((site) => site.endsWith('/Subject'))).toBe(true);
      expect(sites.some((site) => site.startsWith('stream'))).toBe(true);
    } finally {
      await mupdfWriter.close(session);
    }
  });

  it('a burn-in removes the XMP packet and the Info dictionary', async () => {
    expect(await secretSites(await burnIn(await metadata(), SECRET_BOX))).toStrictEqual([]);
  });

  // KEEPING THE TITLE IS THE OWNER'S OPTION (ADR-0079, answered 2026-09-21), and it is
  // the one choice here that can carry a secret out — so it gets the corpus's own
  // treatment: what survives is asserted by NAME, not by a count.
  const titled = () =>
    fixture(async (document) => {
      const font = await document.embedFont(StandardFonts.Helvetica);
      onPage(document).drawText('Payroll', { font, size: 18, x: 76, y: 698 });
      document.setTitle('The 2026 pay review');
      document.setAuthor('A. Clerk');
      document.setSubject(SECRET);
      document.setKeywords([SECRET]);
    });

  /** The Info dictionary's entries after a burn-in, as keys. */
  async function infoKeys(bytes: Uint8Array): Promise<readonly string[]> {
    const document = await PDFDocument.load(bytes, { updateMetadata: false });
    const info = document.context.lookup(document.context.trailerInfo.Info);
    if (!(info instanceof PDFDict)) return [];
    return [...info.keys()].map((key) => key.asString()).sort();
  }

  it('KEEPS ONLY THE TITLE when asked, and takes author, subject and keywords with it', async () => {
    const burned = await burnIn(await titled(), SECRET_BOX, true);
    // THE SET, not just the presence of Title. A version that kept the original Info and
    // pruned the fields it knows about would pass an assertion that Title survives, and
    // would carry every entry this build has never heard of straight through.
    expect(await infoKeys(burned)).toStrictEqual(['/Title']);
    const document = await PDFDocument.load(burned, { updateMetadata: false });
    expect(document.getTitle()).toBe('The 2026 pay review');
    // AND THE SECRET IS STILL GONE. The title is the only thing kept, so a subject and
    // keywords carrying it must not survive on the back of the option.
    expect(await secretSites(burned)).toStrictEqual([]);
  });

  it('CONTROL: with the box off, the same document keeps no title at all', async () => {
    // Without this the case above cannot separate *the option worked* from *the title
    // survives a burn-in anyway*, which is what a removal that had quietly stopped
    // running would look like.
    const burned = await burnIn(await titled(), SECRET_BOX, false);
    expect(await infoKeys(burned)).toStrictEqual([]);
    expect(await secretSites(burned)).toStrictEqual([]);
  });

  it('keeps NOTHING when the document has no title, rather than an empty one', async () => {
    // `metadata()` sets a subject and no title. An Info dictionary written to hold a
    // value it does not have is a difference a reader would have to explain.
    expect(await infoKeys(await burnIn(await metadata(), SECRET_BOX, true))).toStrictEqual([]);
  });
});

/** A PAGE THUMBNAIL: a picture of the page before the burn-in, whatever it shows. */
const thumbnail = () =>
  fixture((document) => {
    const { context } = document;
    const image = context.register(
      context.stream(new Uint8Array([200, 30, 30]), {
        Width: 1,
        Height: 1,
        ColorSpace: 'DeviceRGB',
        BitsPerComponent: 8,
      }),
    );
    onPage(document).node.set(PDFName.of('Thumb'), image);
  });

async function hasThumbnail(bytes: Uint8Array): Promise<boolean> {
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  return document.getPage(0).node.has(PDFName.of('Thumb'));
}

describe('the redaction leak corpus: a page thumbnail', () => {
  it('CONTROL: the thumbnail survives a serialise that burns nothing in', async () => {
    const session = await mupdfWriter.open(await thumbnail());
    try {
      expect(await hasThumbnail(await mupdfWriter.serialise(session))).toBe(true);
    } finally {
      await mupdfWriter.close(session);
    }
  });

  it('a burn-in on the page drops the thumbnail that still pictures what was removed', async () => {
    expect(await hasThumbnail(await burnIn(await thumbnail(), SECRET_BOX))).toBe(false);
  });
});

/** An IMAGE under a black rectangle: the cover somebody drew, and the pixels beneath it. */
const PATTERN = [0x5a, 0xa5, 0x3c] as const;
const IMAGE_BOX = { x: 72, y: 500, width: 200, height: 100 } as const;

const coveredImage = () =>
  fixture((document) => {
    const { context } = document;
    const [width, height] = [40, 20];
    const samples = new Uint8Array(width * height * 3);
    for (let at = 0; at < samples.length; at += 3) samples.set(PATTERN, at);
    const image = context.register(
      context.flateStream(samples, {
        Type: 'XObject',
        Subtype: 'Image',
        Width: width,
        Height: height,
        ColorSpace: 'DeviceRGB',
        BitsPerComponent: 8,
      }),
    );
    const page = onPage(document);
    const name = page.node.newXObject('Im', image);
    page.pushOperators(
      pushGraphicsState(),
      concatTransformationMatrix(IMAGE_BOX.width, 0, 0, IMAGE_BOX.height, IMAGE_BOX.x, IMAGE_BOX.y),
      drawObject(name),
      popGraphicsState(),
    );
    page.drawRectangle({ ...IMAGE_BOX, color: rgb(0, 0, 0) });
  });

/** How many samples of the pattern any image in the file still holds. */
async function patternPixels(bytes: Uint8Array): Promise<number> {
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  let found = 0;
  for (const [ref, object] of document.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFStream)) continue;
    if (object.dict.get(PDFName.of('Subtype'))?.toString() !== '/Image') continue;
    if (!(object instanceof PDFRawStream)) throw new Error(`${String(ref.objectNumber)} 0 R: undecodable image`);
    const filter = object.dict.get(PDFName.of('Filter'))?.toString() ?? '';
    if (/DCT|JPX|JBIG2|CCITT/u.test(filter)) {
      throw new Error(`${String(ref.objectNumber)} 0 R is ${filter}, whose samples this reader cannot compare`);
    }
    const samples = decodePDFRawStream(object).decode();
    for (let at = 0; at + 2 < samples.length; at += 3) {
      if (samples[at] === PATTERN[0] && samples[at + 1] === PATTERN[1] && samples[at + 2] === PATTERN[2]) {
        found += 1;
      }
    }
  }
  return found;
}

describe('the redaction leak corpus: an image under a vector cover', () => {
  it('CONTROL: a mark elsewhere leaves every pixel of the image in the file', async () => {
    expect(await patternPixels(await burnIn(await coveredImage(), EMPTY_BOX))).toBe(40 * 20);
  });

  it('a mark over it leaves none of the covered pixels', async () => {
    expect(await patternPixels(await burnIn(await coveredImage(), IMAGE_BOX))).toBe(0);
  });
});

/** `text` drawn on `page` inside a marked-content sequence tagged `tag` with the property list `properties`. */
function markedText(
  page: ReturnType<PDFDocument['getPage']>,
  font: Awaited<ReturnType<PDFDocument['embedFont']>>,
  text: string,
  tag: string,
  properties: PDFDict | PDFName,
): void {
  // A DICTIONARY AS ITS OWN SERIALISED FORM: pdf-lib's operand type has no dictionary, though `BDC` takes one, and a
  // string operand is written verbatim.
  const operand = properties instanceof PDFDict ? properties.toString() : properties;
  page.pushOperators(PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [PDFName.of(tag), operand]));
  page.drawText(text, { font, size: 18, x: 76, y: 698 });
  page.pushOperators(PDFOperator.of(PDFOperatorNames.EndMarkedContent));
}

const KEPT_DESCRIPTION = 'A chart of the year';

/**
 * A TAGGED DOCUMENT OF TWO PAGES (ADR-0163). Page 1 carries the secret as tagged text whose element, and that
 * element's section, restate it in `/Alt`, `/ActualText`, `/E` and `/T`, beside a named property list carrying it as
 * `/ActualText`; page 2 carries a figure whose description has nothing to do with it. MuPDF edits the element's
 * strings as it removes the text, and writes the edited `/ActualText` into `/Alt`, so the original stayed.
 */
const taggedText = () =>
  fixture(async (document) => {
    const { context } = document;
    const font = await document.embedFont(StandardFonts.Helvetica);
    const first = onPage(document);
    const second = document.addPage([...PAGE]);
    const secret = PDFString.of(SECRET);
    markedText(first, font, SECRET, 'P', context.obj({ MCID: 0 }));
    first.node.set(PDFName.of('Resources'), first.node.Resources() ?? context.obj({}));
    first.node.Resources()?.set(PDFName.of('Properties'), context.obj({ MC0: { ActualText: secret } }));
    markedText(first, font, 'x', 'Span', PDFName.of('MC0'));
    markedText(second, font, 'Figure', 'Figure', context.obj({ MCID: 0 }));
    first.node.set(PDFName.of('StructParents'), context.obj(0));
    second.node.set(PDFName.of('StructParents'), context.obj(1));

    const structure = context.nextRef();
    const section = context.nextRef();
    const paragraph = context.register(
      context.obj({ Type: 'StructElem', S: 'P', P: section, Pg: first.ref, K: 0, Alt: secret, ActualText: secret, E: secret, T: secret }),
    );
    context.assign(section, context.obj({ Type: 'StructElem', S: 'Sect', P: structure, K: [paragraph], ActualText: secret }));
    const figure = context.register(
      context.obj({ Type: 'StructElem', S: 'Figure', P: structure, Pg: second.ref, K: 0, Alt: PDFString.of(KEPT_DESCRIPTION) }),
    );
    context.assign(
      structure,
      context.obj({ Type: 'StructTreeRoot', K: [section, figure], ParentTree: context.obj({ Nums: [0, [paragraph], 1, [figure]] }) }),
    );
    document.catalog.set(PDFName.of('StructTreeRoot'), structure);
    document.catalog.set(PDFName.of('MarkInfo'), context.obj({ Marked: true }));
  });

/** The `/Alt` of every element whose role is `role`, read back by pdf-lib. */
async function altsOf(bytes: Uint8Array, role: string): Promise<readonly string[]> {
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  const alts: string[] = [];
  for (const [, object] of document.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict) || object.get(PDFName.of('S'))?.toString() !== `/${role}`) continue;
    const alt = object.get(PDFName.of('Alt'));
    if (alt instanceof PDFString || alt instanceof PDFHexString) alts.push(alt.decodeText());
  }
  return alts;
}

/** Serialises `bytes` through MuPDF with nothing burned in: the control for a copy no region maps to. */
async function untouched(bytes: Uint8Array): Promise<Uint8Array> {
  const session = await mupdfWriter.open(bytes);
  try {
    return await mupdfWriter.serialise(session);
  } finally {
    await mupdfWriter.close(session);
  }
}

/**
 * The secret drawn on page 1 inside a named property list carrying it as `/ActualText`, with page 2 drawing something
 * else, and the resources then moved by `place`: the property list's dictionary is one page 1 READ, which MuPDF's
 * filter replaces on page 1 with a dictionary of its own and leaves where it was for every other reader.
 */
const propertiesReadThrough = (place: (document: PDFDocument, resources: PDFDict) => void, outlined = false) => async () => {
  const drawn = await fixture(async (document) => {
    const font = await document.embedFont(StandardFonts.Helvetica);
    const first = onPage(document);
    first.node.set(PDFName.of('Resources'), first.node.Resources() ?? document.context.obj({}));
    first.node.Resources()?.set(PDFName.of('Properties'), document.context.obj({ MC0: { ActualText: PDFString.of(SECRET) } }));
    if (outlined) {
      // TEXT DRAWN AS OUTLINES, its words carried by the list: the filter holds a tag until something inside it is
      // written (`pdf_filter_EMC`, `pdf-op-filter.c` 1.28.0), and a painted path the mark covers never is, so the tag
      // is dropped and its list is not copied into the page's new resources.
      first.pushOperators(
        PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [PDFName.of('Span'), PDFName.of('MC0')]),
        PDFOperator.of(PDFOperatorNames.MoveTo, [76, 698].map((n) => document.context.obj(n))),
        PDFOperator.of(PDFOperatorNames.LineTo, [360, 698].map((n) => document.context.obj(n))),
        PDFOperator.of(PDFOperatorNames.LineTo, [360, 716].map((n) => document.context.obj(n))),
        PDFOperator.of(PDFOperatorNames.FillNonZero),
        PDFOperator.of(PDFOperatorNames.EndMarkedContent),
      );
    } else {
      markedText(first, font, SECRET, 'Span', PDFName.of('MC0'));
    }
    document.addPage([...PAGE]).drawText('Payroll', { font, size: 18, x: 76, y: 698 });
  });
  const document = await PDFDocument.load(drawn, { updateMetadata: false });
  const resources = document.getPage(0).node.Resources();
  if (resources === undefined) throw new Error('the fixture drew page 1 with no resources');
  place(document, resources);
  return document.save({ useObjectStreams: false });
};

/** THE RESOURCES ON `/Pages`, inherited by both pages, neither holding any of its own (QQQQQQQ-9). */
const inheritedProperties = propertiesReadThrough((document, resources) => {
  document.catalog.Pages().set(PDFName.of('Resources'), resources);
  for (const page of document.getPages()) page.node.delete(PDFName.of('Resources'));
});

/** THE SAME, around text drawn as outlines: a list the filter does not carry into the burned page's resources. */
const inheritedOutlinedProperties = propertiesReadThrough((document, resources) => {
  document.catalog.Pages().set(PDFName.of('Resources'), resources);
  for (const page of document.getPages()) page.node.delete(PDFName.of('Resources'));
}, true);

/** ONE RESOURCES OBJECT, which both pages name: the shape a producer that shares its resources writes (QQQQQQQ-9). */
const sharedResources = propertiesReadThrough((document, resources) => {
  const shared = document.context.register(resources);
  for (const page of document.getPages()) page.node.set(PDFName.of('Resources'), shared);
});

/**
 * TAGGED TEXT INSIDE A FORM XOBJECT (QQQQQQQ-9). The form carries its own `/StructParents`, which is how the format maps
 * marked content in a form to its elements, and a named property list; the element names the form as its content's
 * stream (`/Stm`). Page 2 draws a form of its own, tagged as a figure with a description that is not the secret.
 *
 * Measured 2026-10-05 against MuPDF 1.28.0: the filter writes the burned page a filtered copy of the form, keeping its
 * `/StructParents` and its marked-content operators, with the property list copied in unchanged; and the original form,
 * secret and all, stays in the file, kept alive by the element's `/Stm`.
 */
const taggedForm = () =>
  fixture(async (document) => {
    const { context } = document;
    const font = await document.embedFont(StandardFonts.Helvetica);
    const secret = PDFString.of(SECRET);
    const drawForm = (
      page: ReturnType<PDFDocument['getPage']>,
      parents: number,
      content: string,
      extra: Record<string, unknown>,
    ): PDFRef => {
      const form = context.register(
        context.stream(content, {
          Type: 'XObject',
          Subtype: 'Form',
          BBox: [0, 0, ...PAGE],
          Resources: { Font: { F1: font.ref }, ...extra },
          StructParents: parents,
        }),
      );
      page.node.set(PDFName.of('Resources'), page.node.Resources() ?? context.obj({}));
      page.node.Resources()?.set(PDFName.of('XObject'), context.obj({ Fm0: form }));
      page.pushOperators(drawObject('Fm0'));
      return form;
    };
    const text = (tag: string, words: string): string => `${tag} BDC BT /F1 18 Tf 76 698 Td (${words}) Tj ET EMC`;
    const first = onPage(document);
    const second = document.addPage([...PAGE]);
    const firstForm = drawForm(first, 0, `${text('/P <</MCID 0>>', SECRET)} ${text('/Span /MC0', 'x')}`, {
      Properties: { MC0: { ActualText: secret } },
    });
    const secondForm = drawForm(second, 1, text('/Figure <</MCID 0>>', 'Figure'), {});

    const structure = context.nextRef();
    const paragraph = context.register(
      context.obj({ Type: 'StructElem', S: 'P', P: structure, Pg: first.ref, K: { Type: 'MCR', MCID: 0, Stm: firstForm }, Alt: secret, ActualText: secret }),
    );
    const figure = context.register(
      context.obj({
        Type: 'StructElem',
        S: 'Figure',
        P: structure,
        Pg: second.ref,
        K: { Type: 'MCR', MCID: 0, Stm: secondForm },
        Alt: PDFString.of(KEPT_DESCRIPTION),
      }),
    );
    context.assign(
      structure,
      context.obj({ Type: 'StructTreeRoot', K: [paragraph, figure], ParentTree: context.obj({ Nums: [0, [paragraph], 1, [figure]] }) }),
    );
    document.catalog.set(PDFName.of('StructTreeRoot'), structure);
    document.catalog.set(PDFName.of('MarkInfo'), context.obj({ Marked: true }));
  });

/**
 * ONE FORM DRAWN ON BOTH PAGES, tagged by one element with a content reference on each, and the secret drawn on page 1
 * beside it. Burning page 1 gives it a filtered copy of the form; page 2 still draws the original.
 */
const formOnBothPages = () =>
  fixture(async (document) => {
    const { context } = document;
    const font = await document.embedFont(StandardFonts.Helvetica);
    const form = context.register(
      context.stream('/Figure <</MCID 0>> BDC BT /F1 18 Tf 76 300 Td (Logo) Tj ET EMC', {
        Type: 'XObject',
        Subtype: 'Form',
        BBox: [0, 0, ...PAGE],
        Resources: { Font: { F1: font.ref } },
        StructParents: 0,
      }),
    );
    const pages = [onPage(document), document.addPage([...PAGE])];
    for (const page of pages) {
      page.node.set(PDFName.of('Resources'), page.node.Resources() ?? context.obj({}));
      page.node.Resources()?.set(PDFName.of('XObject'), context.obj({ Fm0: form }));
      page.pushOperators(drawObject('Fm0'));
    }
    onPage(document).drawText(SECRET, { font, size: 18, x: 76, y: 698 });
    const structure = context.nextRef();
    const logo = context.register(
      context.obj({
        Type: 'StructElem',
        S: 'Figure',
        P: structure,
        K: pages.map((page) => ({ Type: 'MCR', Pg: page.ref, MCID: 0, Stm: form })),
      }),
    );
    context.assign(structure, context.obj({ Type: 'StructTreeRoot', K: [logo], ParentTree: context.obj({ Nums: [0, [logo]] }) }));
    document.catalog.set(PDFName.of('StructTreeRoot'), structure);
  });

/** The stream each of the element of role `role`'s content references names, in order. */
async function referencedStreams(bytes: Uint8Array, role: string): Promise<string[]> {
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  for (const [, object] of document.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict) || object.get(PDFName.of('S'))?.toString() !== `/${role}`) continue;
    const kids = object.lookup(PDFName.of('K'), PDFArray);
    return kids.asArray().map((kid) => String(document.context.lookup(kid, PDFDict).get(PDFName.of('Stm'))));
  }
  throw new Error(`no element of role ${role}`);
}

/** The form page `page` draws, by reference. */
async function drawnForm(bytes: Uint8Array, page: number): Promise<string> {
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  const xobjects = document.getPage(page).node.Resources()?.lookup(PDFName.of('XObject'), PDFDict);
  const [only, ...more] = xobjects?.values() ?? [];
  if (only === undefined || more.length > 0) throw new Error(`page ${String(page)} draws ${String(more.length + 1)} forms, not one`);
  return String(only);
}

/** The stream each structure element of role `role` names as its content's, and the form page `page` draws as `Fm*`. */
async function streamsOf(bytes: Uint8Array, role: string, page: number): Promise<{ named: string[]; drawn: string[] }> {
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  const named: string[] = [];
  for (const [, object] of document.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict) || object.get(PDFName.of('S'))?.toString() !== `/${role}`) continue;
    const kid = object.get(PDFName.of('K'));
    if (kid instanceof PDFDict) named.push(String(kid.get(PDFName.of('Stm'))));
  }
  const xobjects = document.getPage(page).node.Resources()?.lookup(PDFName.of('XObject'), PDFDict);
  const drawn = xobjects === undefined ? [] : xobjects.values().map(String);
  return { named, drawn };
}

describe('the redaction leak corpus: the structure tree (ADR-0163)', () => {
  it('CONTROL: a serialise that burns nothing in keeps every copy the tags carry', async () => {
    const sites = await secretSites(await untouched(await taggedText()));
    for (const key of ['/Alt', '/ActualText', '/E', '/T']) expect(sites.some((site) => site.endsWith(key)), key).toBe(true);
    expect(sites.some((site) => site.includes('/Properties/MC0/ActualText'))).toBe(true);
  });

  it('a burn-in takes the text alternates of every element on the page, and of its ancestors', async () => {
    expect(await secretSites(await burnIn(await taggedText(), SECRET_BOX))).toStrictEqual([]);
  });

  it('CONTROL: the figure on the page nothing was burned on keeps its description', async () => {
    // Without this, the case above is satisfied by a burn-in that strips every element in the document — which is
    // the removal of the tags' text a mark on one page does not ask for.
    expect(await altsOf(await burnIn(await taggedText(), SECRET_BOX), 'Figure')).toStrictEqual([KEPT_DESCRIPTION]);
  });

  describe('the copies a burned page reads through somebody else’s dictionary (QQQQQQQ-9)', () => {
    const cases = [
      ['a property list in resources the page inherits from /Pages', inheritedProperties],
      ['the list of text drawn as outlines, in resources the page inherits', inheritedOutlinedProperties],
      ['a property list in one resources object two pages share', sharedResources],
      ['tagged text in a Form XObject, its element, its property list and the form itself', taggedForm],
    ] as const;
    for (const [name, build] of cases) {
      it(`CONTROL: a serialise that burns nothing in keeps ${name}`, async () => {
        expect((await secretSites(await untouched(await build()))).length).toBeGreaterThan(0);
      });

      it(`a burn-in takes ${name}`, async () => {
        expect(await secretSites(await burnIn(await build(), SECRET_BOX))).toStrictEqual([]);
      });
    }

    it('the element of tagged text in a form NAMES THE FORM THE PAGE NOW DRAWS, so the tags still lead to content', async () => {
      // THE DECISION, not the end state: dropping the element's content reference would also leave no secret, and would
      // leave the paragraph pointing at nothing.
      const burned = await burnIn(await taggedForm(), SECRET_BOX);
      const { named, drawn } = await streamsOf(burned, 'P', 0);
      expect(drawn).toHaveLength(1);
      expect(named).toStrictEqual(drawn);
    });

    it('a form drawn on both pages: the burned page’s reference moves to its copy, and the other page’s stays', async () => {
      // THE OTHER PAGE'S REFERENCE names a form the burned page no longer draws, as the burned page's does; only the page
      // the reference is on tells them apart, so a burn-in that ignored it would point page 2's tags at page 1's copy.
      const burned = await burnIn(await formOnBothPages(), SECRET_BOX);
      const [first, second] = [await drawnForm(burned, 0), await drawnForm(burned, 1)];
      expect(first).not.toBe(second);
      expect(await referencedStreams(burned, 'Figure')).toStrictEqual([first, second]);
    });

    it('CONTROL: the figure in the form on the page nothing was burned on keeps its description and its stream', async () => {
      const burned = await burnIn(await taggedForm(), SECRET_BOX);
      expect(await altsOf(burned, 'Figure')).toStrictEqual([KEPT_DESCRIPTION]);
      const { named, drawn } = await streamsOf(burned, 'Figure', 1);
      expect(named).toStrictEqual(drawn);
    });
  });
});

/** AN OUTLINE whose title restates what is on the page. */
const outline = () =>
  fixture(async (document) => {
    const { context } = document;
    const font = await document.embedFont(StandardFonts.Helvetica);
    const page = onPage(document);
    page.drawText(SECRET, { font, size: 18, x: 76, y: 698 });
    const outlines = context.nextRef();
    const item = context.register(context.obj({ Title: PDFString.of(SECRET), Parent: outlines, Dest: [page.ref, 'Fit'] }));
    context.assign(outlines, context.obj({ Type: 'Outlines', First: item, Last: item, Count: 1 }));
    document.catalog.set(PDFName.of('Outlines'), outlines);
    document.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
  });

/** PRIVATE APPLICATION DATA, on the burned page, on the catalogue, and on a second page nothing is burned on. */
const pieceInfo = () =>
  fixture((document) => {
    const { context } = document;
    const data = (text: string) => context.obj({ Editor: { LastModified: PDFString.of('D:20261004'), Private: { Text: PDFString.of(text) } } });
    onPage(document).node.set(PDFName.of('PieceInfo'), data(SECRET));
    document.catalog.set(PDFName.of('PieceInfo'), data(SECRET));
    document.addPage([...PAGE]).node.set(PDFName.of('PieceInfo'), data('kept'));
  });

describe('the redaction leak corpus: the outline and private data (ADR-0163)', () => {
  // NO REGION MAPS TO EITHER, so a mark elsewhere is not a control: a serialise that burns nothing must keep them.
  it('CONTROL: a serialise that burns nothing in keeps the outline title and both private copies', async () => {
    const sites = await secretSites(await untouched(await outline()));
    expect(sites.some((site) => site.endsWith('/Title'))).toBe(true);
    expect((await secretSites(await untouched(await pieceInfo()))).filter((site) => site.includes('/PieceInfo'))).toHaveLength(2);
  });

  it('a burn-in removes the outline, and the page mode that opens it', async () => {
    const burned = await burnIn(await outline(), SECRET_BOX);
    expect(await secretSites(burned)).toStrictEqual([]);
    const document = await PDFDocument.load(burned, { updateMetadata: false });
    expect(document.catalog.has(PDFName.of('Outlines'))).toBe(false);
    expect(document.catalog.has(PDFName.of('PageMode'))).toBe(false);
  });

  it('a burn-in removes the burned page’s and the catalogue’s private data, and keeps the other page’s', async () => {
    const burned = await burnIn(await pieceInfo(), SECRET_BOX);
    expect(await secretSites(burned)).toStrictEqual([]);
    const document = await PDFDocument.load(burned, { updateMetadata: false });
    // THE CONTROL INSIDE THE CASE: a burn-in that dropped every page's private data would pass the line above.
    expect(document.getPage(1).node.has(PDFName.of('PieceInfo'))).toBe(true);
  });
});

/**
 * NAMED DESTINATIONS that spell the secret, aimed at page 2 and named from page 1 by a link's `/Dest`, a link's GoTo
 * action and the document's open action. The links sit below the mark, so the burn-in does not remove them as covered
 * objects.
 *
 * **One store per fixture.** `dictionary` is the catalogue's `/Dests`, keyed by names; `tree` is the `/Names` tree's,
 * keyed by strings. MuPDF 1.28.0's `pdf_lookup_dest` reads `/Dests` alone whenever it exists and never falls back to
 * the tree (measured 2026-10-05: in a document holding both, a tree name resolved to no page), so a fixture holding
 * both could not show a tree name still landing.
 */
const namedDestinations = (store: 'dictionary' | 'tree') =>
  fixture(async (document) => {
    const { context } = document;
    const font = await document.embedFont(StandardFonts.Helvetica);
    const page = onPage(document);
    page.drawText(SECRET, { font, size: 18, x: 76, y: 698 });
    const target = document.addPage([...PAGE]);
    const named = () => (store === 'dictionary' ? PDFName.of(SECRET) : PDFString.of(SECRET));
    const link = (rect: number[], entries: Record<string, unknown>) =>
      context.register(context.obj({ Type: 'Annot', Subtype: 'Link', Rect: rect, Border: [0, 0, 0], ...entries }));
    page.node.set(
      PDFName.of('Annots'),
      context.obj([
        link([72, 600, 200, 620], { Dest: named() }),
        link([72, 560, 200, 580], { A: { S: 'GoTo', D: named() } }),
      ]),
    );
    if (store === 'dictionary') {
      const dests = context.obj({});
      dests.set(PDFName.of(SECRET), context.obj([target.ref, 'Fit']));
      document.catalog.set(PDFName.of('Dests'), dests);
    } else {
      document.catalog.set(PDFName.of('Names'), context.obj({ Dests: { Names: [named(), context.obj([target.ref, 'Fit'])] } }));
    }
    document.catalog.set(PDFName.of('OpenAction'), context.obj({ S: 'GoTo', D: named() }));
  });

/** Where each of page 1's links lands, and where the open action's name lands, by MuPDF's own resolution (B3a). */
async function landings(bytes: Uint8Array): Promise<{ links: number[]; opens: number }> {
  const session = await mupdfWriter.open(bytes);
  try {
    return await withDocument(session, (document) => {
      const links = document
        .loadPage(0)
        .getLinks()
        .map((each) => document.resolveLink(each));
      const opened = document.getTrailer().get('Root').get('OpenAction').get('D');
      const name = opened.isName() ? opened.asName() : opened.asString();
      return { links, opens: document.resolveLink(`#nameddest=${encodeURIComponent(name)}`) };
    });
  } finally {
    await mupdfWriter.close(session);
  }
}

describe('the redaction leak corpus: named destinations (ADR-0163, the owner’s answer)', () => {
  for (const store of ['dictionary', 'tree'] as const) {
    it(`CONTROL: a serialise that burns nothing in keeps the secret in every ${store} name, and every link lands on page 2`, async () => {
      const kept = await untouched(await namedDestinations(store));
      // THE SCAN SEES THE NAMES, or the case below would pass on a scan that cannot look: the link's `/Dest`, the
      // action's `/D`, the open action's, and the store's own key.
      const sites = await secretSites(kept);
      expect(sites.filter((site) => /\/Dest$|\/A\/D$|\/OpenAction\/D$/u.test(site))).toHaveLength(3);
      expect(sites.some((site) => (store === 'dictionary' ? site.startsWith('key ') : site.includes('/Names/Dests')))).toBe(true);
      expect(await landings(kept)).toStrictEqual({ links: [1, 1], opens: 1 });
    });

    it(`a burn-in leaves the secret in no ${store} name, and every link still lands on page 2`, async () => {
      const burned = await burnIn(await namedDestinations(store), SECRET_BOX);
      expect(await secretSites(burned)).toStrictEqual([]);
      // THE DECISION, not the end state: deleting the destinations would also leave no secret, and every link dead.
      expect(await landings(burned)).toStrictEqual({ links: [1, 1], opens: 1 });
    });
  }
});

describe('the redaction leak corpus: what the content SAYS beside what it shows (ADR-0163’s correction of 2026-12-20)', () => {
  // THIS PINNED THE LEAK until 2026-12-20, as MuPDF's and out of reach: it keeps an inline property list as it arrived.
  // `statedText.ts` reads the content itself; `statedText.test.ts` holds a line redacted in part, and a form's.
  it('an inline /ActualText in the content stream goes with the text it replaces', async () => {
    const inline = await fixture(async (document) => {
      const font = await document.embedFont(StandardFonts.Helvetica);
      markedText(onPage(document), font, 'xxxx', 'Span', document.context.obj({ ActualText: PDFString.of(SECRET) }));
    });
    // CONTROL: before the burn-in the secret is in the content, so nothing left is the burn-in's doing.
    expect((await secretSites(inline)).some((site) => site.startsWith('stream '))).toBe(true);
    expect(await secretSites(await burnIn(inline, SECRET_BOX))).toStrictEqual([]);
  });
});
