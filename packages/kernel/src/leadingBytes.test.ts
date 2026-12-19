import { PDFDocument } from '@cantoo/pdf-lib';
import forge from 'node-forge';
import { beforeAll, describe, expect, it } from 'vitest';

import type { ByteImage, MupdfSession } from './engineSeam.js';
import * as mupdf from './mupdfRaw.js';
import { mupdfWriter, signaturesKeptBySave, withDocument } from './mupdfWriter.js';
import { readSignatures } from './signatureRead.js';
import { applySignDocument } from './signpdfWriter.js';

/**
 * A signed file with bytes before `%PDF`, as a mail gateway or a download script leaves one, is appended to like any
 * other. Every offset in a PDF is counted from `%PDF`; both libraries that append here counted from the start of the
 * file, so the revision named places that were that many bytes out, and a reader had to rebuild the file to show it.
 */

const LEAD = Buffer.from('Delivered by a mail gateway\r\n\r\n');
let certificate: Uint8Array;
let unsigned: Uint8Array;

beforeAll(async () => {
  // A certificate this file makes for itself, and nobody's.
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date(Date.now() - 86_400_000);
  cert.validity.notAfter = new Date(Date.now() + 86_400_000);
  cert.setSubject([{ name: 'commonName', value: 'Monstera Test' }]);
  cert.setIssuer([{ name: 'commonName', value: 'Monstera Test' }]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const der = forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], 'pass', { algorithm: '3des' })).getBytes();
  certificate = Uint8Array.from(der, (character: string) => character.charCodeAt(0));
  const document = await PDFDocument.create();
  document.addPage([400, 600]);
  document.addPage([400, 600]);
  unsigned = await document.save();
}, 60_000);

const led = (bytes: Uint8Array): Uint8Array => Uint8Array.from(Buffer.concat([LEAD, bytes]));
const sign = (bytes: Uint8Array): Promise<ByteImage> =>
  applySignDocument(bytes, { kind: 'signDocument', bytes: certificate, passphrase: 'pass', name: 'Ada' });

/** The pages `bytes` reads, and whether a reader had to rebuild the file to find them. */
function readPlainly(bytes: ByteImage): { readonly pages: number; readonly rebuilt: boolean } {
  const document = mupdf.PDFDocument.openDocument(bytes, 'application/pdf');
  try {
    return { pages: document.countPages(), rebuilt: document instanceof mupdf.PDFDocument && document.wasRepaired() };
  } finally {
    document.destroy();
  }
}

const turned = (session: MupdfSession, angle: number): Promise<void> =>
  withDocument(session, (document) => {
    document.findPage(0).put('Rotate', angle);
  });

describe('a signed file with bytes before the PDF begins', () => {
  it('is signed with a revision that reads without a rebuild, the signature covering the whole file', async () => {
    const signed = await sign(led(unsigned));
    expect(Buffer.from(signed.subarray(0, LEAD.byteLength)).equals(LEAD)).toBe(true);
    expect(readPlainly(signed)).toStrictEqual({ pages: 2, rebuilt: false });
    const session = await mupdfWriter.open(signed);
    try {
      expect(await readSignatures(session, signed)).toMatchObject([{ coversDocument: true, coversWholeFile: true }]);
    } finally {
      await mupdfWriter.close(session);
    }
  });

  it('is saved twice by appending, each file read without a rebuild and the signature kept', async () => {
    const signed = await sign(led(unsigned));
    const session = await mupdfWriter.open(signed);
    try {
      expect(await signaturesKeptBySave(session)).toStrictEqual({ signatures: 1, kept: true });
      let earlier = signed;
      for (const angle of [90, 180]) {
        await turned(session, angle);
        const saved = await mupdfWriter.serialise(session, { append: 'saved' });
        expect(Buffer.from(saved.subarray(0, earlier.byteLength)).equals(Buffer.from(earlier))).toBe(true);
        expect(saved.byteLength).toBeGreaterThan(earlier.byteLength);
        expect(readPlainly(saved)).toStrictEqual({ pages: 2, rebuilt: false });
        const reopened = await mupdfWriter.open(saved);
        try {
          expect(await readSignatures(reopened, saved)).toMatchObject([{ coversDocument: true, coversWholeFile: false }]);
          expect(await withDocument(reopened, (document) => document.findPage(0).get('Rotate').asNumber())).toBe(angle);
        } finally {
          await mupdfWriter.close(reopened);
        }
        earlier = saved;
      }
    } finally {
      await mupdfWriter.close(session);
    }
  });

  it('CONTROL: the same append with its offsets counted from the start of the file reads only by a rebuild', async () => {
    const signed = await sign(led(unsigned));
    const raw = mupdf.PDFDocument.openDocument(signed, 'application/pdf');
    if (!(raw instanceof mupdf.PDFDocument)) throw new Error('the case expected a PDF');
    try {
      raw.findPage(0).put('Rotate', 90);
      expect(readPlainly(raw.saveToBuffer('incremental').asUint8Array().slice())).toStrictEqual({ pages: 2, rebuilt: true });
    } finally {
      raw.destroy();
    }
  });
});
