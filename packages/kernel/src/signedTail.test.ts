import { PDFDocument } from '@cantoo/pdf-lib';
import forge from 'node-forge';
import { beforeAll, describe, expect, it } from 'vitest';

import type { ByteImage } from './engineSeam.js';
import { mupdfWriter } from './mupdfWriter.js';
import { type ReadSignature, readSignatures } from './signatureRead.js';
import { applySignDocument } from './signpdfWriter.js';

/**
 * What is read of a signature when bytes were added to the file after it.
 *
 * The long tail is the one that was said wrongly until 2026-12-19: a reader looks for a file's end in its last bytes, so
 * more than a kilobyte after it makes the engine rebuild the document, and the rebuilt document is not what was signed.
 * The FILE still holds what was signed, which is what `document.signedVersionVerifies` finds and the window waits for.
 */

let signed: ByteImage;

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
  const p12 = forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], 'pass', { algorithm: '3des' })).getBytes();
  const credential = Uint8Array.from(p12, (character: string) => character.charCodeAt(0));
  const document = await PDFDocument.create();
  document.addPage([400, 600]);
  signed = await applySignDocument(await document.save(), { kind: 'signDocument', bytes: credential, passphrase: 'pass', name: 'Ada' });
}, 60_000);

async function readOver(bytes: Uint8Array): Promise<ReadSignature> {
  const session = await mupdfWriter.open(bytes);
  try {
    const [first] = await readSignatures(session, await mupdfWriter.serialise(session));
    if (first === undefined) throw new Error('the fixture carries no signature');
    return first;
  } finally {
    await mupdfWriter.close(session);
  }
}

const withTail = (tail: string): Uint8Array => {
  const bytes = new Uint8Array(signed.byteLength + tail.length);
  bytes.set(signed);
  bytes.set(new TextEncoder().encode(tail), signed.byteLength);
  return bytes;
};

describe('bytes added after the signature', () => {
  it('CONTROL: nothing added is the whole file, and intact', async () => {
    expect(await readOver(signed)).toMatchObject({ coversDocument: true, coversWholeFile: true, signedThrough: signed.byteLength });
  });

  it.each([
    ['a comment', '% added later\n'],
    ['a line break alone', '\n'],
    ['bytes that are no PDF syntax', 'x'.repeat(40)],
  ])('%s is intact, with something after it', async (_name, tail) => {
    expect(await readOver(withTail(tail))).toMatchObject({ coversDocument: true, coversWholeFile: false, signedThrough: signed.byteLength });
  });

  it('a LONG tail does not verify over the rebuilt document, and the file cut where the signature ends does', async () => {
    const bytes = withTail(`% ${'y'.repeat(3000)}\n`);
    const read = await readOver(bytes);
    expect(read).toMatchObject({ coversDocument: false, signedThrough: signed.byteLength });
    expect(await readOver(bytes.slice(0, read.signedThrough))).toMatchObject({ coversDocument: true, coversWholeFile: true });
  });
});
