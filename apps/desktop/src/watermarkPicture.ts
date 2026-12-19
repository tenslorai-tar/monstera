import { basename } from 'node:path';

import { type Command, type ContractHandlers, MAX_IMAGE_BYTES, type RenderableCommand } from '@monstera/contract';
import { type CapabilityRegistry, ImageDecodeRefused } from '@monstera/kernel';
import { ok } from '@monstera/shared';

import type { ImageSource, PickImage } from './documentCommands.js';
import { pictureTypeOf } from './personalLibrary.js';

/**
 * The picture a watermark is made from, between the choice and the click
 * ([ADR-0300](../../../docs/DECISIONS/0300-a-watermark-may-be-a-picture.md) Decision 4).
 *
 * ## Main remembers which file, never what is in it
 *
 * The file is read once when it is chosen, so one that is too large or is not a picture is said where the person is
 * looking, and what was read is let go. The window is answered a handle and a name. When the watermark is added the file
 * is read again, so nothing the size of a picture is held while a window stays open.
 */

/** Where a watermark's picture comes from: the open dialog, and the bounded read every picked picture takes. */
export interface WatermarkPictureSource {
  readonly pick: PickImage;
  readonly read: ImageSource['read'];
}

/** `watermark.pickPicture`: the file a person picked, checked by its own bytes, as a handle and a name. */
export function pickWatermarkPictureHandler(
  source: WatermarkPictureSource,
  capabilities: CapabilityRegistry,
): ContractHandlers['watermark.pickPicture'] {
  return async () => {
    const picked = await source.pick();
    if (picked === null) return ok({ kind: 'cancelled' } as const);
    const read = await source.read(picked);
    if (read.kind === 'too-large') return ok({ kind: 'too-large', limitBytes: MAX_IMAGE_BYTES, fileBytes: read.byteLength } as const);
    // THE LIBRARY'S OWN RULE for what a picture is, read from the bytes: the extension is a hint to the picker.
    if (read.kind === 'unreadable' || pictureTypeOf(read.bytes) === null) return ok({ kind: 'unreadable' } as const);
    return ok({ kind: 'picked', handle: capabilities.mint(picked), name: basename(picked) } as const);
  };
}

/** A command as a renderer sends it, made the command main runs. */
export type MintCommand = (command: RenderableCommand) => Promise<Command>;

/**
 * Puts a picked picture's bytes where the renderer's command has its handle; every other command is already whole.
 *
 * A file that has gone, grown past the bound or stopped being a picture since it was chosen throws `ImageDecodeRefused`,
 * the class the engine's own refusal arrives as, so both are the one sentence a person can act on.
 */
export function createCommandMint(capabilities: CapabilityRegistry, read: ImageSource['read']): MintCommand {
  return async (command) => {
    if (command.kind !== 'watermarkPicture') return command;
    const { picked, ...rest } = command;
    const path = capabilities.resolve(picked);
    if (path === undefined) throw new ImageDecodeRefused('a watermark names a picture main did not pick in this run');
    const found = await read(path);
    if (found.kind !== 'read') throw new ImageDecodeRefused(`the picture chosen as a watermark is ${found.kind} now`);
    return { ...rest, bytes: found.bytes };
  };
}
