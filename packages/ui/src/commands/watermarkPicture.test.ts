import { type AnnotationStamp, type ContractClient, type PageMarksRead, clientOver } from '@monstera/contract';
import { asDocId, asDocVersion, asFileHandle, ok } from '@monstera/shared';
import { describe, expect, it } from 'vitest';

import type { WatermarkDraft } from '../dialogs/watermarkPagesResult.js';
import type { CommandContext } from '../registries/commands.js';
import { type SignedEditing, editPageMarksCommand, watermarkPagesCommand } from './documentCommands.js';

/**
 * The UI half of ADR-0300's wired pair: what the Watermark command asks main for when the window answers *Choose a
 * picture…*, and which command each answer becomes. `pageWatermarkPicture.test.ts` is the kernel's half.
 */

const DOC = asDocId('doc-1');
const CONTEXT: CommandContext = {
  selectedPages: [],
  docId: DOC,
  version: asDocVersion(1),
  dirty: false,
  page: 3,
  pageCount: 10,
  openDocuments: [{ docId: DOC, version: asDocVersion(1), byteLength: 20, name: 'This one' }],
};
const FONTS = { listed: true, families: [], more: 0 } as const;
const stamp = (): AnnotationStamp => ({ author: 'A. Tester', created: '2026-12-19T09:00:00.000Z' });
const signatures: SignedEditing = {
  warn: () => true,
  reread: () => undefined,
  onOpened: () => {
    throw new Error('a case opened a copy for an edit without asking for one');
  },
};

const NONE = { pages: null, settings: null, others: 0, inline: 0 } as const;
const LOOK = { opacity: 0.3, rotationDegrees: 0, scale: 0.5 };

/** The window as it stood when the picture was asked for, every field off its default so a lost one is seen. */
const DRAFT: WatermarkDraft = {
  kind: 'picture',
  text: 'half typed',
  family: 'Courier',
  words: { opacity: '20', rotationDegrees: '10', size: '7' },
  picture: { opacity: '60', rotationDegrees: '5', size: '8' },
  everyPage: false,
};

type Pick = Awaited<ReturnType<ContractClient['watermark.pickPicture']>> extends infer R ? (R extends { ok: true; value: infer V } ? V : never) : never;

/** A client answering each pick in turn, and every other call as the command needs it. */
function recording(picks: readonly Pick[], recorded?: object): { readonly client: ContractClient; readonly sent: { id: string; params: unknown }[] } {
  const sent: { id: string; params: unknown }[] = [];
  const left = [...picks];
  const marks: PageMarksRead = {
    watermark: recorded === undefined ? NONE : { pages: [[0, 1], 5], settings: JSON.stringify(recorded), others: 0, inline: 0 },
    headerFooter: NONE,
    bates: NONE,
    older: 0,
  };
  const client = clientOver((id, params) => {
    sent.push({ id, params });
    if (id === 'watermark.pickPicture') return Promise.resolve(ok(left.shift()));
    if (id === 'document.pageMarks') return Promise.resolve(ok({ version: asDocVersion(1), marks }));
    if (id === 'app.fontFamilies') return Promise.resolve(ok(FONTS));
    return Promise.resolve(ok({ version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }));
  });
  return { client, sent };
}

/** An `ask` answering `answers` in turn, and every asking it saw. */
function asking(answers: readonly unknown[]): { readonly ask: (id: string, props: unknown) => Promise<unknown>; readonly asked: { id: string; props: unknown }[] } {
  const asked: { id: string; props: unknown }[] = [];
  const left = [...answers];
  return {
    asked,
    ask: (id, props) => {
      asked.push({ id, props });
      return Promise.resolve(left.shift());
    },
  };
}

const deps = (client: ContractClient, ask: (id: string, props: unknown) => Promise<unknown>) => ({
  client,
  stamp,
  signatures,
  onApplied: () => undefined,
  ask,
});

const commandsSent = (sent: readonly { id: string; params: unknown }[]): unknown[] =>
  sent.filter(({ id }) => id === 'document.execute').map(({ params }) => (params as { command: unknown }).command);

describe('a picture chosen for a watermark', () => {
  it('asks main to pick, opens the window again AS IT WAS with the picture’s name, and sends the handle — never a picture', async () => {
    const handle = asFileHandle('picked-1');
    const { client, sent } = recording([{ kind: 'picked', handle, name: 'Logo.png' }]);
    const { ask, asked } = asking([{ pick: DRAFT }, { pages: [3], picked: handle, ...LOOK }]);
    await watermarkPagesCommand(deps(client, ask)).run(CONTEXT);

    expect(asked).toStrictEqual([
      { id: 'dialog.watermark-pages', props: { pages: [3], fonts: FONTS } },
      { id: 'dialog.watermark-pages', props: { pages: [3], fonts: FONTS, picked: { handle, name: 'Logo.png' }, draft: DRAFT } },
    ]);
    expect(commandsSent(sent)).toStrictEqual([{ kind: 'watermarkPicture', pages: [3], picked: handle, ...LOOK }]);
  });

  it('a picker closed keeps the picture chosen before it; one refused is SAID, then the window comes back', async () => {
    const handle = asFileHandle('picked-1');
    const { client, sent } = recording([
      { kind: 'picked', handle, name: 'Logo.png' },
      { kind: 'cancelled' },
      { kind: 'unreadable' },
      { kind: 'too-large', limitBytes: 64, fileBytes: 65 },
    ]);
    const { ask, asked } = asking([{ pick: DRAFT }, { pick: DRAFT }, { pick: DRAFT }, undefined, { pick: DRAFT }, undefined, undefined]);
    await watermarkPagesCommand(deps(client, ask)).run(CONTEXT);

    expect(asked.map(({ id }) => id)).toStrictEqual([
      'dialog.watermark-pages',
      'dialog.watermark-pages',
      'dialog.watermark-pages',
      'dialog.insert-image-problem',
      'dialog.watermark-pages',
      'dialog.insert-image-problem',
      'dialog.watermark-pages',
    ]);
    expect(asked[3]?.props).toStrictEqual({ reason: 'unreadable' });
    expect(asked[5]?.props).toMatchObject({ reason: 'too-large' });
    for (const at of [2, 4, 6]) expect(asked[at]?.props).toMatchObject({ picked: { handle, name: 'Logo.png' }, draft: DRAFT });
    // CLOSED AT THE END, so nothing was applied.
    expect(commandsSent(sent)).toStrictEqual([]);
  });
});

describe('Edit of a watermark that is a picture', () => {
  it('opens filled with its recorded look, and a look changed alone keeps the picture: three numbers and no file', async () => {
    const { client, sent } = recording([], LOOK);
    const { ask, asked } = asking([{ pages: 'all', ...LOOK, opacity: 0.8 }]);
    await editPageMarksCommand('watermark')(deps(client, ask)).run(CONTEXT);
    expect(asked).toStrictEqual([{ id: 'dialog.watermark-pages', props: { pages: [3], fonts: FONTS, editing: LOOK } }]);
    expect(commandsSent(sent)).toStrictEqual([{ kind: 'restyleWatermarkPicture', pages: [[0, 1], 5], ...LOOK, opacity: 0.8 }]);
  });

  it('another picture REPLACES it, and words replace it, each on the pages it was on', async () => {
    const handle = asFileHandle('picked-2');
    const first = recording([{ kind: 'picked', handle, name: 'New.jpg' }], LOOK);
    await editPageMarksCommand('watermark')(deps(first.client, asking([{ pick: DRAFT }, { pages: 'all', picked: handle, ...LOOK }]).ask)).run(CONTEXT);
    expect(commandsSent(first.sent)).toStrictEqual([{ kind: 'watermarkPicture', pages: [[0, 1], 5], picked: handle, ...LOOK, replace: true }]);

    const words = { text: 'DRAFT', opacity: 0.3, rotationDegrees: 45, family: 'Times', fontSize: 48 };
    const second = recording([], LOOK);
    await editPageMarksCommand('watermark')(deps(second.client, asking([{ pages: 'all', ...words }]).ask)).run(CONTEXT);
    expect(commandsSent(second.sent)).toStrictEqual([{ kind: 'watermarkPages', pages: [[0, 1], 5], ...words, replace: true }]);
  });
});
