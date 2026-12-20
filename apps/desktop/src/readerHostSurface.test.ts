import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { createEngineReaderChannel, type EngineReaderChannel } from './engineReaderChannel.js';
import { createHostPipe } from './enginePipeFactory.js';
import { createReaderHostSurface } from './readerHostSurface.js';
import { createWin32PipeSurface, currentUserSid, hostContainerSid } from './win32PipeSurface.js';

/**
 * A reader thread is kept for the next host's pipe when its own has ended (ADR-0023's correction of 2026-12-20), over
 * REAL named pipes and the real reader: that a second pipe is read whole by a thread that read another before it is a
 * fact about Windows' wait and koffi, which a stand-in would only restate.
 */

const directory = mkdtempSync(join(tmpdir(), 'monstera-reader-surface-'));
const sockets: Socket[] = [];
afterAll(() => {
  for (const socket of sockets) socket.destroy();
  rmSync(directory, { recursive: true, force: true });
});

/** One pipe with a reader on it, and what the reader said. */
interface Piped {
  readonly reader: EngineReaderChannel;
  readonly text: () => string;
  readonly ending: Promise<string>;
  /** Connects a client, as a host does. */
  readonly connect: () => Promise<Socket>;
}

let made = 0;

function piped(surface: ReturnType<typeof createReaderHostSurface>): Piped {
  const pipes = createWin32PipeSurface();
  const [user, container] = [currentUserSid(), hostContainerSid('monstera-reader-surface-test')];
  if (!user.ok || !container.ok) throw new Error('the SIDs could not be resolved');
  const name = `\\\\.\\pipe\\monstera-reader-surface-${String(process.pid)}-${String((made += 1))}`;
  const built = createHostPipe(pipes, name, user.value, container.value, 1);
  if (!built.ok) throw new Error(built.error.detail);
  const [pipe] = built.value.instances;
  if (pipe === undefined) throw new Error('no pipe instance');
  const started = createEngineReaderChannel(surface, pipe, 4096);
  if (!started.ok) throw new Error(started.error);
  const reader = started.value;
  let said = '';
  reader.channel.onChunk((bytes) => {
    said += Buffer.from(bytes).toString('utf8');
  });
  const ending = new Promise<string>((resolve) => {
    reader.channel.onEnded(resolve);
  });
  return {
    reader,
    text: () => said,
    ending,
    connect: () =>
      new Promise((resolve, reject) => {
        const socket = createConnection(name, () => {
          resolve(socket);
        });
        socket.once('error', reject);
        sockets.push(socket);
      }),
  };
}

describe.runIf(process.platform === 'win32')('a reader thread and the pipes it reads', () => {
  it('reads one host after another on ONE thread, each whole and neither the other’s; two at once take two', async () => {
    const surface = createReaderHostSurface();
    expect(surface.threads()).toBe(0);
    for (const said of ['the first host', 'the second host', 'the third host']) {
      const one = piped(surface);
      const socket = await one.connect();
      socket.write(said);
      await expect.poll(one.text, { timeout: 10_000 }).toBe(said);
      socket.destroy();
      expect(await one.ending).toBe('the host closed its end of the pipe');
      expect(surface.threads()).toBe(1);
    }
    // TWO AT ONCE, the case one thread cannot serve: and both are kept after it.
    const [left, right] = [piped(surface), piped(surface)];
    const [leftSocket, rightSocket] = [await left.connect(), await right.connect()];
    leftSocket.write('left');
    rightSocket.write('right');
    await expect.poll(() => [left.text(), right.text()], { timeout: 10_000 }).toStrictEqual(['left', 'right']);
    expect(surface.threads()).toBe(2);
    leftSocket.destroy();
    rightSocket.destroy();
    await Promise.all([left.ending, right.ending]);
    const after = piped(surface);
    expect(surface.threads()).toBe(2);
    after.reader.dispose(() => undefined);
    await after.ending;
  }, 60_000);

  it('a reader STOPPED before its host connected, or with a read outstanding, reads the next host whole', async () => {
    const surface = createReaderHostSurface();
    // PROCESS-WIDE, so what the case before kept is counted; nothing here may add to it.
    const kept = Math.max(surface.threads(), 1);
    const unconnected = piped(surface);
    unconnected.reader.channel.stop();
    expect(await unconnected.ending).toBe('stopped while waiting for the host to connect');

    const quiet = piped(surface);
    await quiet.connect();
    await new Promise<void>((resolve) => {
      quiet.reader.onConnected(resolve);
    });
    quiet.reader.channel.stop();
    expect(await quiet.ending).toBe('stopped while waiting for bytes');

    const next = piped(surface);
    const socket = await next.connect();
    const long = 'x'.repeat(20_000);
    socket.write(long);
    await expect.poll(() => next.text().length, { timeout: 10_000 }).toBe(long.length);
    expect(next.text()).toBe(long);
    expect(surface.threads()).toBe(kept);
    next.reader.dispose(() => undefined);
    await next.ending;
  }, 60_000);

  it('a thread that ENDS is told to the host it was reading and given to no other', async () => {
    const path = join(directory, 'ends.mjs');
    writeFileSync(
      path,
      ["import { workerData } from 'node:worker_threads';", "workerData.port.on('message', () => process.exit(3));", ''].join('\n'),
      'utf8',
    );
    const surface = createReaderHostSurface(path);
    for (let host = 0; host < 2; host += 1) {
      const one = piped(surface);
      expect(await one.ending).toBe('the reader thread exited with code 3 without reporting');
      expect(surface.threads()).toBe(0);
    }
  }, 60_000);

  it('CONTROL: an entry point that is not there starts nothing that stays', async () => {
    const surface = createReaderHostSurface(join(directory, 'absent.mjs'));
    expect(await piped(surface).ending).toMatch(/the reader thread threw/u);
    await expect.poll(surface.threads, { timeout: 10_000 }).toBe(0);
  }, 60_000);
});
