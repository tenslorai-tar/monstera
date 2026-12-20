import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { MessageChannel, Worker } from 'node:worker_threads';

import type { ReaderMessage, ReaderPipe, ReaderWorkerData } from '@monstera/nodemode';

import type { ReaderHostSurface, ReaderWorkerHandle } from './engineReaderChannel.js';
import { createWin32ReaderControl } from './win32PipeSurface.js';

/**
 * The Win32 and worker calls `engineReaderChannel.ts` declares.
 *
 * ## Why this is its own module
 *
 * It composes two things that are not the same boundary: the Win32 event
 * operations, which belong to `win32PipeSurface.ts` because they are the same
 * native boundary as the pipe, and starting a `worker_threads` Worker, which is
 * Node rather than Win32 and has no business inside a koffi adapter. Neither
 * belongs to the ordering, so both arrive through here.
 *
 * ## The reader is resolved THROUGH THE PACKAGE
 *
 * `@monstera/nodemode` names its entry in `exports`, and the reader sits beside
 * it in that package's `dist`. Walking relative directories out of this file's
 * own build output would encode the distance between two packages — a number
 * that is correct until either of them moves, and this one already moved once
 * when ADR-0024 made execution mode a placement axis.
 *
 * `createRequire` rather than `__dirname`: this package is `"type": "module"`
 * and the build emits ESM. Written the other way in a harness first, and it
 * rejected with exactly that message.
 *
 * ## A thread is KEPT when its pipe ends
 *
 * A thread that has called Win32 through koffi leaves 3 MB behind when it ends
 * (ADR-0023's correction of 2026-12-20), and one ended with every document closed. So
 * a reader whose pipe has ended waits, and the next host's pipe goes to a waiting one
 * before a new one is started: as many threads as there were ever hosts at once.
 *
 * ## Nothing else here decides anything
 *
 * Every ordering question — the event before the worker, one ending, what
 * `stop` may and may not do — is in `engineReaderChannel.ts` and is exercised
 * without any of this. What is here is the part a unit test cannot reach, kept
 * as small as it can be for that reason.
 */

/** Where the reader's entry point sits, resolved through the package. */
export function readerEntryPath(): string {
  const entry = createRequire(import.meta.url).resolve('@monstera/nodemode');
  return join(dirname(entry), 'readerWorker.js');
}

/** What a thread tells the pipe it is reading. */
interface Reading {
  readonly message: (message: ReaderMessage) => void;
  readonly error: (error: Error) => void;
  readonly exit: (code: number) => void;
}

/** A reader thread, and the pipe it is reading, or none while it waits. */
interface ReaderThread {
  readonly read: (pipe: ReaderPipe, reading: Reading) => void;
}

/** The threads waiting for a pipe, per entry point and process-wide, as the sampler's one is. */
const waiting = new Map<string, ReaderThread[]>();
/** How many threads run per entry point, waiting or reading. */
const running = new Map<string, number>();

/** Starts a thread on `entryPath`. `null` where it could not start. */
function startThread(entryPath: string): ReaderThread | null {
  const { port1, port2 } = new MessageChannel();
  const wakeBuffer = new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT);
  const wake = new Int32Array(wakeBuffer);
  const data: ReaderWorkerData = { port: port2, wake: wakeBuffer };
  let worker: Worker;
  try {
    worker = new Worker(entryPath, { workerData: data, transferList: [port2] });
  } catch {
    // A REFUSAL, not a throw. The ordering above treats `null` as *the
    // thread could not be started* and closes the stop event on its way
    // out; an exception escaping here would skip that and leave a handle
    // behind on the one path nobody exercises.
    port1.close();
    return null;
  }
  port1.unref();
  running.set(entryPath, (running.get(entryPath) ?? 0) + 1);

  let reading: Reading | null = null;
  const thread: ReaderThread = {
    read: (pipe, next) => {
      reading = next;
      // WHILE IT READS, it keeps the process alive, as a reader always did: a host is at the other end.
      worker.ref();
      port1.postMessage(pipe);
      Atomics.store(wake, 0, 1);
      Atomics.notify(wake, 0);
    },
  };
  worker.on('message', (message: ReaderMessage) => {
    const of = reading;
    if (message.kind === 'ended') {
      // WAITING BEFORE IT IS TOLD, so a host started in answer to this ending takes this thread.
      reading = null;
      worker.unref();
      waiting.set(entryPath, [...(waiting.get(entryPath) ?? []), thread]);
    }
    of?.message(message);
  });
  worker.on('error', (error: Error) => {
    reading?.error(error);
  });
  worker.on('exit', (code: number) => {
    // A THREAD THAT IS GONE is given to no host, whether it was reading or waiting.
    running.set(entryPath, (running.get(entryPath) ?? 1) - 1);
    waiting.set(entryPath, (waiting.get(entryPath) ?? []).filter((each) => each !== thread));
    const of = reading;
    reading = null;
    port1.close();
    of?.exit(code);
  });
  return thread;
}

/**
 * @param entryPath The reader's built entry point. Defaults to
 *   {@link readerEntryPath}; taken as a parameter so a probe can drive a
 *   deliberately absent one and see the refusal rather than an exception.
 */
export function createReaderHostSurface(entryPath: string = readerEntryPath()): ReaderHostSurface & {
  /** How many reader threads run for this entry point now, waiting or reading. */
  readonly threads: () => number;
} {
  const control = createWin32ReaderControl();

  return {
    threads: () => running.get(entryPath) ?? 0,
    createStopEvent: control.createStopEvent,
    signal: control.signal,
    closeEvent: control.closeEvent,
    addressOf: control.addressOf,
    lastError: control.lastError,

    startWorker: (pipe: ReaderPipe): ReaderWorkerHandle | null => {
      const idle = waiting.get(entryPath) ?? [];
      const thread = idle.at(-1) ?? startThread(entryPath);
      if (thread === null) return null;
      waiting.set(entryPath, idle.filter((each) => each !== thread));

      // REGISTERED BEFORE ANYTHING CAN ARRIVE: the caller wires its sinks in the turn this answers in, and a thread's
      // messages are delivered in a later one.
      let onMessage: ((message: ReaderMessage) => void) | null = null;
      let onError: ((error: Error) => void) | null = null;
      let onExit: ((code: number) => void) | null = null;
      thread.read(pipe, {
        message: (message) => onMessage?.(message),
        error: (error) => onError?.(error),
        exit: (code) => onExit?.(code),
      });
      return {
        onMessage: (sink): void => {
          onMessage = sink;
        },
        onError: (sink): void => {
          onError = sink;
        },
        onExit: (sink): void => {
          onExit = sink;
        },
      };
    },
  };
}
