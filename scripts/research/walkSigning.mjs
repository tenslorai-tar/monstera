// @ts-check
/**
 * Signing in a walk, with a certificate the walk makes itself: a self-signed one from node-forge under a password
 * generated here. It is a test credential for this application and nothing else, and no person's certificate is read.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { expect } from '@playwright/test';

const require = createRequire(import.meta.url);
/** @type {any} */
const forge = require('node-forge');

/** A walk's own self-signed certificate as a .p12 in `folder`, and its password. @param {string} folder */
export function walkCertificate(folder) {
  const password = randomBytes(9).toString('base64url');
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date(Date.now() - 86_400_000);
  cert.validity.notAfter = new Date(Date.now() + 86_400_000);
  cert.setSubject([{ name: 'commonName', value: 'Walk Certifier' }]);
  cert.setIssuer([{ name: 'commonName', value: 'Walk Certifier' }]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const der = forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], password, { algorithm: '3des' })).getBytes();
  const path = join(folder, 'walk-certificate.p12');
  writeFileSync(path, Buffer.from(der, 'binary'));
  return { path, password };
}

/**
 * Signs the document on show as the article says, then saves it, and waits for the FILE to carry the signature: the
 * status bar's "Saved" says so of the document as opened, before this save.
 *
 * @param {Pick<Awaited<ReturnType<typeof import('./liveWalk.mjs').startWalk>>, 'page' | 'pickFiles' | 'command'>} walk
 * @param {{ readonly path: string, readonly password: string }} certificate
 * @param {string} says the "This signature says" choice, as the window words it
 * @param {string} path the document's file
 */
export async function signAndSave({ page, pickFiles, command }, certificate, says, path) {
  const dialog = page.locator('.m-dialog:not(.m-palette)').last();
  await command('Sign with Certificate');
  await dialog.getByLabel('Certificate password (leave empty if it has none)').fill(certificate.password);
  await dialog.locator('[data-sign-certify]').selectOption({ label: says });
  await pickFiles([certificate.path]);
  await dialog.getByRole('button', { name: 'Choose certificate and sign', exact: true }).click();
  await expect(page.locator('.m-dialog:not(.m-palette)')).toHaveCount(0, { timeout: 60_000 });
  await page.keyboard.press('Control+S');
  await expect.poll(() => readFileSync(path).includes('/ByteRange'), { timeout: 60_000 }).toBe(true);
  await page.waitForTimeout(500);
}
