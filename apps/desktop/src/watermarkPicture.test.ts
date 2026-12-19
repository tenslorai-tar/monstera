import { MAX_IMAGE_BYTES, channels } from '@monstera/contract';
import { CapabilityRegistry, ImageDecodeRefused } from '@monstera/kernel';
import { asDocId, asDocVersion, asFileHandle } from '@monstera/shared';
import { describe, expect, it } from 'vitest';

import { executeCommandHandler } from './commandHandlers.js';
import type { DocumentCommands, ImageRead } from './documentCommands.js';
import { createCommandMint, pickWatermarkPictureHandler } from './watermarkPicture.js';

/**
 * Main's half of a picture watermark (ADR-0300 Decision 4): what crosses to the window, and how the renderer's command
 * becomes the one the engine runs.
 */

const PATH = 'C:/pictures/Team photo.png';
const PNG = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3);

/** A read answering `answers` in order, the last for ever after, and every path it was asked for. */
function reading(...answers: readonly ImageRead[]): { readonly read: (path: string) => Promise<ImageRead>; readonly asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    read: (path) => {
      const answer = answers[Math.min(asked.length, answers.length - 1)];
      asked.push(path);
      return answer === undefined ? Promise.reject(new Error('the case gave no answer')) : Promise.resolve(answer);
    },
  };
}

const LOOK = { opacity: 0.3, rotationDegrees: 0, scale: 0.5 } as const;

describe('watermark.pickPicture', () => {
  it('answers a handle and the file’s own name: no path, and no picture', async () => {
    const capabilities = new CapabilityRegistry();
    const { read } = reading({ kind: 'read', bytes: PNG });
    const answer = await pickWatermarkPictureHandler({ pick: () => Promise.resolve(PATH), read }, capabilities)({});
    if (!answer.ok || answer.value.kind !== 'picked') throw new Error('the pick was not answered');
    expect(Object.keys(answer.value).sort()).toStrictEqual(['handle', 'kind', 'name']);
    expect(answer.value.name).toBe('Team photo.png');
    expect(capabilities.resolve(answer.value.handle)).toBe(PATH);
    expect(channels['watermark.pickPicture'].result.safeParse(answer.value).success).toBe(true);
  });

  it('refuses BY ITS BYTES a file that only looks like a picture, says one past the bound, and mints nothing for either', async () => {
    const answerTo = async (picked: string | null, read: ImageRead): Promise<{ readonly kind: string; readonly minted: number }> => {
      const capabilities = new CapabilityRegistry();
      const answer = await pickWatermarkPictureHandler({ pick: () => Promise.resolve(picked), read: reading(read).read }, capabilities)({});
      return { kind: answer.ok ? answer.value.kind : 'failed', minted: capabilities.size };
    };
    expect(await answerTo('C:/pictures/renamed.png', { kind: 'read', bytes: new TextEncoder().encode('plain words') })).toStrictEqual({ kind: 'unreadable', minted: 0 });
    expect(await answerTo(PATH, { kind: 'unreadable' })).toStrictEqual({ kind: 'unreadable', minted: 0 });
    expect(await answerTo(PATH, { kind: 'too-large', byteLength: MAX_IMAGE_BYTES + 1 })).toStrictEqual({ kind: 'too-large', minted: 0 });
    expect(await answerTo(null, { kind: 'unreadable' })).toStrictEqual({ kind: 'cancelled', minted: 0 });
    // THE CONTROL: the same function answers a picture as picked, so the three above are its judgement of the file.
    expect(await answerTo(PATH, { kind: 'read', bytes: PNG })).toStrictEqual({ kind: 'picked', minted: 1 });
  });
});

describe('the renderer’s command made main’s', () => {
  it('the handle becomes the file’s bytes AS THEY ARE WHEN THE WATERMARK IS ADDED, and every other field is kept', async () => {
    const capabilities = new CapabilityRegistry();
    const picked = capabilities.mint(PATH);
    const { read, asked } = reading({ kind: 'read', bytes: PNG });
    const minted = await createCommandMint(capabilities, read)({ kind: 'watermarkPicture', pages: [[0, 3]], picked, ...LOOK, replace: true });
    expect(minted).toStrictEqual({ kind: 'watermarkPicture', pages: [[0, 3]], bytes: PNG, ...LOOK, replace: true });
    expect(asked).toStrictEqual([PATH]);
  });

  it('CONTROL: every other command passes through as it is, and no file is read', async () => {
    const { read, asked } = reading({ kind: 'unreadable' });
    const command = { kind: 'restyleWatermarkPicture', pages: 'all', ...LOOK } as const;
    expect(await createCommandMint(new CapabilityRegistry(), read)(command)).toBe(command);
    expect(asked).toStrictEqual([]);
  });

  it('a file gone since it was chosen, and a handle main never gave, reach the person as picture-unreadable with nothing run', async () => {
    const capabilities = new CapabilityRegistry();
    const picked = capabilities.mint(PATH);
    const mint = createCommandMint(capabilities, reading({ kind: 'unreadable' }).read);
    const ran: unknown[] = [];
    const commands = { execute: (...args: unknown[]) => Promise.resolve(ran.push(args)) } as unknown as DocumentCommands;
    for (const handle of [picked, asFileHandle('never-minted')]) {
      const answer = await executeCommandHandler(commands, mint)({
        docId: asDocId('doc-a'),
        command: { kind: 'watermarkPicture', pages: 'all', picked: handle, ...LOOK },
      });
      expect(answer).toStrictEqual({ ok: false, error: { code: 'picture-unreadable' } });
    }
    expect(ran).toStrictEqual([]);
  });

  it('the engine’s own refusal of the picture is the same one sentence', async () => {
    const capabilities = new CapabilityRegistry();
    const picked = capabilities.mint(PATH);
    const given: unknown[] = [];
    const commands = {
      execute: (_docId: unknown, command: unknown) => {
        given.push(command);
        return Promise.reject(new ImageDecodeRefused('the engine host could not decode the picture'));
      },
    } as unknown as DocumentCommands;
    const answer = await executeCommandHandler(commands, createCommandMint(capabilities, reading({ kind: 'read', bytes: PNG }).read))({
      docId: asDocId('doc-a'),
      command: { kind: 'watermarkPicture', pages: 'all', picked, ...LOOK },
      joinsStep: asDocVersion(1),
    });
    // WHAT REACHED THE ENGINE CARRIED THE BYTES, so the refusal is of the picture and not of a missing one.
    expect(given).toStrictEqual([{ kind: 'watermarkPicture', pages: 'all', bytes: PNG, ...LOOK }]);
    expect(answer).toStrictEqual({ ok: false, error: { code: 'picture-unreadable' } });
  });
});
