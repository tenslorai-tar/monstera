import { describe, expect, it } from 'vitest';

import {
  type ChannelMap,
  ENGINE_HOST_FRAME_MAX_BYTES,
  FRAME_HEADER_BYTES,
  encodeFrame,
  liftCredentials,
  replacementFieldsOf,
} from '@monstera/contract';

import { type ByteImage, type DrawnBoxes, type ImageSession, NO_BOXES } from '../engineSeam.js';
import {
  BlockUnchangedError,
  EditRefusedError,
  NothingToReplaceError,
  ReplaceMovesLineError,
  TextNotWritableError,
} from '../textEditRefusals.js';
import { TOKEN_BYTES } from '../token.js';
import type { HostArea } from './engineHandlers.js';
import { sessionFileAnswers } from './fileAnswers.js';
import { createHostSessions } from './hostSessions.js';
import { type HostByteStream, startEngineHost } from './hostBody.js';
import { pdfiumChannels } from './pdfiumChannels.js';
import { createPdfiumHandlers } from './pdfiumHandlers.js';

/**
 * The **PDFium** host's program, driven without a pipe, a container or a
 * library.
 *
 * ## What this asserts that `hostBody.test.ts` cannot
 *
 * That file drives the same body with MuPDF's channels and handlers, so
 * everything about framing, termination and session identity is already
 * covered. What is new here is the **byte-image protocol**, and it is a
 * different protocol rather than the same one with different names:
 *
 * - a write NAMES its input and its output file and answers a **count**, where
 *   a live-session write names neither and answers nothing;
 * - `engine/open` registers an area and keeps **no parse**;
 * - `engine/serialise` does not exist, because a host holding nothing has
 *   nothing to hand back (ADR-0048's correction of 2026-09-09).
 *
 * Every engine dependency below throws or is a stub with no PDFium in it, for
 * `hostBody.test.ts`'s reason: `packages/kernel` is the host body, and deciding
 * whether these handlers are correct must not need a native library. What the
 * library actually does is `proof:pdfiumcommand`'s subject.
 */

/** A stream whose two directions are both inspectable. `hostBody.test.ts`'s stub. */
function stubStream(): HostByteStream & {
  readonly sent: Uint8Array[];
  readonly feed: (bytes: Uint8Array) => void;
  readonly whenSent: (count: number, within?: number) => Promise<void>;
} {
  const sent: Uint8Array[] = [];
  const whenSent = (count: number, within = 2000): Promise<void> =>
    new Promise((resolve, reject) => {
      const started = Date.now();
      const poll = setInterval(() => {
        if (sent.length >= count) {
          clearInterval(poll);
          resolve();
        } else if (Date.now() - started > within) {
          clearInterval(poll);
          // A REJECTION, never a resolve-anyway: a body that answers nothing
          // and one that answers late are the same observation to a fixed
          // number of drains, and the reassuring answer for "it replied" is a
          // reply — so the not-yet outcome has to be the loud one.
          reject(
            new Error(
              `the PDFium host body wrote ${String(sent.length)} frame(s) in ` +
                `${String(within)}ms, expected ${String(count)}`,
            ),
          );
        }
      }, 5);
    });
  let data: (chunk: Uint8Array) => void = () => {
    throw new Error('bytes arrived before the body registered a sink');
  };

  return {
    sent,
    whenSent,
    write: (bytes) => sent.push(bytes),
    onData: (sink) => {
      data = sink;
    },
    onEnd: () => undefined,
    close: () => undefined,
    feed: (bytes) => {
      data(bytes);
    },
  };
}

/** What a stubbed filesystem holds, so a case can inspect what the host wrote. */
interface Files {
  readonly read: Map<string, Uint8Array>;
  readonly written: Map<string, Uint8Array>;
}

const AREA = { snapshotDirectory: 'C:\\snap', outputDirectory: 'C:\\out' };

/**
 * File names, in the shape the host's own schema demands.
 *
 * `outputNameSchema` is `/^[0-9a-f-]+$/`, because `sessionDirectoryName` mints
 * these and main is the only thing that names one. Readable words were the
 * first spelling here and every call after `engine/open` came back `internal`
 * — which is the boundary refusing a malformed message, correctly, and is why
 * the incident sink below records rather than discards: an `internal` withholds
 * its diagnostic by design, so a case reading only the wire cannot tell a
 * handler that threw from a message that never reached one.
 */
/**
 * Two runs as the reader answers them. Every field is away from its type's zero — the style's
 * colour and flags included — so a handler that dropped one would not pass by accident.
 */
const RUNS = [
  {
    index: 1,
    // A JOINED RUN, objects 1 to 2 (ADR-0130): a handler that dropped `last` would answer a run of one.
    last: 2,
    text: 'ONE',
    bottom: 229.9,
    top: 238.0,
    left: 72.5,
    right: 110.25,
    style: {
      size: 11,
      colour: { r: 12, g: 34, b: 56 },
      font: 'Georgia-Italic',
      serif: true,
      mono: false,
      italic: true,
      bold: false,
      orientation: 'upright' as const,
      baseline: 703.25,
    },
  },
  {
    index: 3,
    last: 3,
    text: 'TWO',
    bottom: 189.9,
    top: 198.0,
    left: 72.5,
    right: 104.75,
    style: {
      size: 9.5,
      colour: { r: 200, g: 0, b: 7 },
      font: 'Courier-Bold',
      serif: false,
      mono: true,
      italic: false,
      bold: true,
      orientation: 'turned' as const,
      baseline: 191.5,
    },
  },
];

const IN = 'deadbeef';
const OUT = 'cafe-01';

/**
 * What a handler handed the execution, as a case records it: the bytes, and the key only when one came — so a case
 * that sends none reads as it always did, and one that sends one sees the handler carried it (ADR-0171's addendum).
 */
function seen(session: ImageSession): string {
  const key = session.opensWith === undefined ? '' : `|key:${session.opensWith.reveal()}`;
  return `${[...session.bytes].join(',')}${key}`;
}

/**
 * @param files what `readSnapshot` will find, and where `writeOutput` records.
 * @param applied the image the stubbed execution's `apply` answers.
 * @param drawn the boxes it answers beside it (ADR-0174).
 */
function start(files: Files, applied: ByteImage = new Uint8Array([9, 9, 9]), drawn: DrawnBoxes = NO_BOXES) {
  const calls: string[] = [];
  // NAMED, as the entry names it: a file-routed answer is written into the area this table holds (ADR-0125).
  const areas = createHostSessions<HostArea>(() => new Uint8Array(TOKEN_BYTES).fill(7));
  const surface = {
    readSnapshot: (directory: string, name: string) => {
      const found = files.read.get(`${directory}|${name}`);
      if (found === undefined) return Promise.reject(new Error('no such file'));
      return Promise.resolve(found);
    },
    writeOutput: (directory: string, name: string, bytes: Uint8Array) => {
      files.written.set(`${directory}|${name}`, bytes);
      return Promise.resolve(bytes.length);
    },
    writeOutputStream: (): never => {
      throw new Error('the PDFium host streams no output');
    },
  };
  const handlers = createPdfiumHandlers({
    areas,
    execution: {
      apply: ({ session }) => {
        const image = session.bytes;
        // THE IMAGE THIS HANDLER READ, recorded so a case can assert the
        // handler passed the file's bytes rather than something else. A case
        // asserting only that `apply` ran would pass on a handler that read the
        // wrong file.
        calls.push(`apply:${seen(session)}`);
        // A SINGLE BYTE 0 IS A DOCUMENT THIS ENGINE CANNOT READ. The stub
        // refuses it the way the real execution does — by throwing out of a
        // parse — so the `engine-refused` case exercises the handler's catch
        // rather than a branch written for the test.
        if (image.length === 1) throw new Error('PDFium refused the document');
        // THREE BYTES ARE A PAGE WHOSE SAVE LOST TEXT, refused the way the adapter's `serialise` refuses it (ADR-0169).
        if (image.length === 3) throw new EditRefusedError('read-back', 0, 'the saved page lost text');
        // FOUR BYTES ARE A DOCUMENT HOLDING NOTHING THE REPLACEMENT WOULD CHANGE (ADR-0169 Decision 6).
        if (image.length === 4) throw new NothingToReplaceError();
        // FIVE BYTES ARE A REPLACEMENT THAT WOULD MOVE THE TEXT AFTER IT ON ITS LINE (`replaceLineRule.ts`).
        if (image.length === 5) throw new ReplaceMovesLineError();
        // SIX BYTES ARE A BLOCK EDIT WHOSE BLOCKS ALREADY SAY ITS WORDS (ADR-0260).
        if (image.length === 6) throw new BlockUnchangedError();
        return Promise.resolve({ image: applied, ...drawn });
      },
      capture: (session) => {
        calls.push(`capture:${seen(session)}`);
        if (session.bytes.length === 1) throw new Error('PDFium refused the document');
        return Promise.resolve({
          captured: true,
          prior: { page: 0, objects: [{ index: 2, text: 'WAS' }] },
        } as never);
      },
      invert: (session) => {
        calls.push(`invert:${seen(session)}`);
        // AN UNDO REGENERATES AS AN EDIT DOES, so it is refused at the same step with PDFium's number beside it.
        if (session.bytes.length === 3) throw new EditRefusedError('generate', 6, 'FPDFPage_GenerateContent failed');
        // SIX BYTES ARE A PAGE WHOSE FONT DOES NOT CARRY THE TEXT THE UNDO WRITES BACK (RRRRRRR-6).
        if (session.bytes.length === 6) throw new TextNotWritableError('A');
        return Promise.resolve({ image: applied, ...drawn });
      },
    },
    files: surface,
    probe: () =>
      Promise.resolve({
        positive: { kind: 'read', bytes: 64 },
        negative: { kind: 'refused', code: 'EACCES' },
        loopback: { kind: 'refused', code: 'ETIMEDOUT' },
      }),
    // ONE CALL FOR ALL ITS PAGES, recorded as one, so a handler asking once a page is seen as several opens.
    textRuns: (image, pages) => {
      calls.push(`text-runs:${pages.join(',')}:${seen(image)}`);
      // TWO FAILURES BY THE IMAGE'S ONE BYTE: PDFium refusing the page at its step, and anything else going wrong here.
      if (image.bytes.length === 1 && image.bytes[0] === 250) return Promise.reject(new EditRefusedError('page', 3, 'PDFium could not load page 0'));
      if (image.bytes.length === 1 && image.bytes[0] === 251) return Promise.reject(new Error('an invariant of ours did not hold'));
      return Promise.resolve(pages.map(() => ({
        runs: RUNS,
        truncated: false,
        // NON-ZERO IN THE FIXTURE, deliberately: the handler forwards this and a
        // stub answering 0 would let a handler that dropped the field pass, 0
        // being what an absent number reads as through a schema that defaults
        // nothing.
        unaddressable: 7,
        // A BOX NOTHING ELSE PRODUCES, for `unaddressable`'s reason: a handler that dropped it answers `undefined`, which
        // the schema refuses, and one that answered `null` would not read as these numbers.
        box: { x0: 3, y0: 5, x1: 611, y1: 787 },
        // A BULLET NOTHING ELSE PRODUCES, for the same reason: a handler that dropped the field answers none.
        markers: [{ x0: 76, y0: 618, x1: 81, y1: 623 }],
      })));
    },
    // ADR-0210: one page's own content. The blob is a value nothing else here produces, and the answer carries a frame,
    // a picture header and an opaque place, so a handler that dropped any of them fails a case.
    pageContent: (image, page) => {
      calls.push(`page-content:${String(page)}:${seen(image)}`);
      if (image.bytes.length === 1 && image.bytes[0] === 0) throw new Error('PDFium refused the document');
      return Promise.resolve({
        frame: { crop: { x0: 0, y0: 0, x1: 612, y1: 792 }, rotation: 90 as const },
        runs: RUNS.map((run) => ({ ...run, invisible: true, turn: null })),
        images: [
          {
            index: 3,
            matrix: [10, 0, 0, 10, 5, 5] as const,
            bounds: { left: 5, bottom: 5, right: 15, top: 15 },
            width: 2,
            height: 2,
            format: 'bgra' as const,
            offset: 0,
            length: 16,
          },
        ],
        paths: [],
        opaque: [{ index: 4, bounds: { left: 0, bottom: 0, right: 9, top: 9 } }],
        unaddressable: 0,
        truncated: false,
        blob: new Uint8Array(16).fill(9),
      });
    },
    renderPage: (image, page, width, height, withoutText) => {
      calls.push(
        `render:${String(page)}:${String(width)}x${String(height)}:${seen(image)}${withoutText ? ':without-text' : ''}`,
      );
      // THE SAME REFUSAL SHAPE the other stubs use: a one-byte document is one
      // this engine cannot read, so `engine-refused` exercises the handler's
      // catch rather than a branch written for the test.
      if (image.bytes.length === 1 && image.bytes[0] === 0) throw new Error('PDFium refused the document');
      // A BUFFER OF THE RIGHT LENGTH, filled with a value nothing else here
      // produces: main checks `width * height * 4` and refuses a short one, so a
      // stub answering an arbitrary length would fail for the right reason and
      // teach the case nothing about the handler.
      return Promise.resolve(new Uint8Array(width * height * 4).fill(7));
    },
    pageRuns: (image, page) => {
      calls.push(`page-runs:${String(page)}:${seen(image)}`);
      if (image.bytes.length === 1 && image.bytes[0] === 0) throw new Error('PDFium refused the document');
      // A RULE IS OBJECT 1, so text objects 0, 2, 3 and a run whose members skip it: the answer must cross as the reader
      // gave it, members and all.
      return Promise.resolve({
        textObjects: [0, 2, 3],
        runs: [{ index: 0, members: [0, 2], text: 'ab', left: 1, right: 9, bottom: 2, top: 8 }],
      });
    },
    pageObjects: (image, page) => {
      calls.push(`page-objects:${String(page)}:${seen(image)}`);
      return Promise.resolve({
        objects: [
          {
            index: 1,
            kind: 'text' as const,
            left: 30,
            bottom: 229.9,
            right: 87.8,
            top: 238,
            fill: { red: 0, green: 0, blue: 0, alpha: 255 },
          },
          // A FILL OF `null` IN THE FIXTURE, deliberately: PDFium declines to
          // describe some objects, and a stub that always answered a colour
          // would let a handler that dropped the nullability pass.
          { index: 2, kind: 'image' as const, left: 0, bottom: 0, right: 40, top: 40, fill: null },
        ],
        truncated: false,
      });
    },
  });

  const body = startEngineHost(
    stubStreamOf(),
    {
      channels: pdfiumChannels,
      handlers,
      // RECORDED, not discarded. An `internal` answer withholds its diagnostic
      // by design, so a case that only reads the wire cannot say why a handler
      // threw — and *the handler threw* is exactly the failure these cases are
      // most likely to produce while being written.
      incidents: (incident) => {
        calls.push(`incident:${incident.channel}:${JSON.stringify(incident.diagnostic)}`);
      },
      maxInFlight: 4,
      // THE ENTRY'S OWN RESOLUTION over the same table and filesystem, never a stub of it: the case below asserts where
      // the answer landed, and a stub here would only prove the stub.
      fileAnswers: sessionFileAnswers(areas, surface),
    },
    () => undefined,
  );
  return { body, calls };
}

/** The one stream every `start` in this file shares, so a case can feed it. */
let stream = stubStream();
function stubStreamOf(): HostByteStream {
  return stream;
}

/** The response inside one frame, with the header stripped by the contract's constant. */
function answerIn(frame: Uint8Array | undefined): unknown {
  if (frame === undefined) throw new Error('no frame was written');
  return JSON.parse(new TextDecoder().decode(frame.subarray(FRAME_HEADER_BYTES)));
}

/** The name main mints for a file-requested call's params in these cases. */
const PARAMS = 'feedc0de';

/**
 * One request, framed exactly as main frames it — with the answer's file name when the channel answers in one, and its
 * params written into the snapshot directory when the channel takes them in a file (ADR-0138). Which channels do is
 * read off the channel map, as `hostFileAnswers.ts` reads it, so this cannot frame a call main would route otherwise.
 */
function request(id: string, channel: string, params: unknown, answerInto?: string, files?: Files): Uint8Array {
  let carried: Record<string, unknown> = { params };
  // A channel the host does not declare frames inline: a case may ask for one to see it refused.
  const declared: ChannelMap = pdfiumChannels;
  if (declared[channel]?.request === 'file') {
    if (files === undefined) throw new Error(`"${channel}" takes its params in a file; hand the case's files`);
    // LIFTED AS MAIN LIFTS THEM (ADR-0171's correction): the key travels in the frame and the file never holds it.
    const { filed, credentials } = liftCredentials(params);
    const bytes = new TextEncoder().encode(JSON.stringify(filed));
    files.read.set(`${AREA.snapshotDirectory}|${PARAMS}`, bytes);
    const session = (params as { readonly session: string }).session;
    carried = { paramsFile: { session, name: PARAMS, bytes: bytes.byteLength, credentials } };
  }
  return encodeFrame(
    new TextEncoder().encode(
      JSON.stringify(answerInto === undefined ? { id, channel, ...carried } : { id, channel, ...carried, answerInto }),
    ),
    ENGINE_HOST_FRAME_MAX_BYTES,
  );
}

/** The name main mints for a file-routed answer in these cases. */
const ANSWER = 'a0b1c2d3';

/** Registers the area and returns the id the host minted. */
async function openArea(
  files: Files,
  drawn: DrawnBoxes = NO_BOXES,
): Promise<{ session: string; calls: string[]; body: ReturnType<typeof start>['body'] }> {
  const { calls, body } = start(files, undefined, drawn);
  stream.feed(
    request('o1', 'engine/open', {
      snapshotDirectory: AREA.snapshotDirectory,
      outputDirectory: AREA.outputDirectory,
    }),
  );
  await stream.whenSent(1);
  const opened = answerIn(stream.sent[0]) as { body: { ok: boolean; value: { session: string } } };
  expect(opened.body.ok, JSON.stringify(opened)).toBe(true);
  return { session: opened.body.value.session, calls, body };
}

function emptyFiles(): Files {
  return { read: new Map(), written: new Map() };
}

describe('the PDFium host body', () => {
  it('opens by registering an AREA, touching no file and parsing nothing', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session, calls } = await openArea(files);

    expect(session.length).toBeGreaterThan(0);
    // NOTHING RAN (ADR-0048's withdrawn Decision 3). The area is a transfer
    // buffer whose lifetime is the host's, and at this moment there is no
    // document — so an open that read or parsed anything would be doing work
    // for a document that has not been named.
    //
    // Asserted as an EMPTY call list rather than as *no parse call*, because
    // the second is satisfied by a handler that reads the file and throws the
    // bytes away.
    expect(calls).toStrictEqual([]);
    expect(files.read.size, 'the fixture holds no file, so a reading open would have failed').toBe(
      0,
    );
  });

  it('refuses a document the engine cannot read at the call that needed it, not at open', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session } = await openArea(files);
    // A FILE THAT EXISTS AND DOES NOT PARSE, which is the distinction this case
    // is about: a missing file answers `asset-missing` and is a different
    // outcome with a different owner. Using one here would pass against a host
    // that never reached the engine at all.
    files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([0]));

    stream.feed(
      request('a1', 'engine/apply', {
        session,
        // NONE, AND WRITTEN: a PDFium command names no other document, and the channel requires the list.
        sources: [],
        command: {
          kind: 'replaceTextObject',
          page: 0,
          ...replacementFieldsOf([{ index: 2, text: 'hi' }]),
          version: 1,
        },
        from: IN,
        password: null,
        into: OUT,
      }, undefined, files),
    );
    await stream.whenSent(2);

    expect(answerIn(stream.sent[1])).toMatchObject({
      body: { ok: false, error: { code: 'engine-refused' } },
    });
    // AND NOTHING WAS WRITTEN. A half-written output under a name main is about
    // to read is the state the write-outside-the-try ordering exists to
    // prevent, and asserting the code alone would pass without it.
    expect(files.written.size).toBe(0);
  });

  it('forwards a refusal at a step WITH the step and PDFium’s number, and writes nothing (ADR-0169)', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session } = await openArea(files);
    files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([1, 2, 3]));

    stream.feed(
      request('a1', 'engine/apply', {
        session,
        sources: [],
        command: { kind: 'replaceTextObject', page: 0, ...replacementFieldsOf([{ index: 2, text: 'hi' }]), version: 1 },
        from: IN,
        password: null,
        into: OUT,
      }, undefined, files),
    );
    stream.feed(
      request('a2', 'engine/invert', {
        session,
        inverse: { kind: 'replaceTextObject', prior: { page: 0, objects: [{ index: 2, text: 'WAS' }] } },
        from: IN,
        password: null,
        into: OUT,
      }, undefined, files),
    );
    await stream.whenSent(3);

    // THE STEP AND THE NUMBER, where until 2026-10-05 the handler discarded the cause and answered `engine-refused` —
    // which main turned into *Something went wrong*. The invert's differs from the apply's on purpose: a handler
    // answering one fixed detail would pass a case that checked one channel.
    expect(answerIn(stream.sent[1])).toMatchObject({
      body: { ok: false, error: { code: 'edit-refused', detail: { step: 'read-back', engineError: 0 } } },
    });
    expect(answerIn(stream.sent[2])).toMatchObject({
      body: { ok: false, error: { code: 'edit-refused', detail: { step: 'generate', engineError: 6 } } },
    });
    expect(files.written.size).toBe(0);
  });

  /**
   * AN UNDO A FONT CANNOT CARRY IS SAID BY NAME (RRRRRRR-6): `refusedBy` alone knew only a refusal at a step, so this
   * answered `engine-refused` and the person read *Something went wrong*. The channel must declare the code on the
   * invert as well, or the host's own outbound check turns the answer into `internal`.
   */
  it('answers an undo whose text a font cannot carry as text-not-writable, with the characters, and writes nothing', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session } = await openArea(files);
    files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([1, 2, 3, 4, 5, 6]));

    stream.feed(
      request('i1', 'engine/invert', {
        session,
        inverse: { kind: 'replaceTextObject', prior: { page: 0, objects: [{ index: 2, text: 'WAS' }] } },
        from: IN,
        password: null,
        into: OUT,
      }, undefined, files),
    );
    await stream.whenSent(2);

    expect(answerIn(stream.sent[1])).toMatchObject({
      body: { ok: false, error: { code: 'text-not-writable', detail: { characters: 'A' } } },
    });
    expect(files.written.size).toBe(0);
  });

  it('answers a replacement that would change nothing as nothing-to-replace, and writes nothing (ADR-0169)', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session, calls } = await openArea(files);
    files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([1, 2, 3, 4]));

    stream.feed(
      request('a1', 'engine/apply', {
        session,
        sources: [],
        command: { kind: 'replaceAllText', find: 'absent', replace: 'present' },
        from: IN,
        password: null,
        into: OUT,
      }, undefined, files),
    );
    await stream.whenSent(2);

    // ITS OWN CODE, where `engine-refused` would reach the person as *Something went wrong* for a document working as
    // made; and no output, since main reads no new version from a refusal.
    expect(answerIn(stream.sent[1])).toMatchObject({ body: { ok: false, error: { code: 'nothing-to-replace' } } });
    expect(files.written.size).toBe(0);
    // THE ENGINE WAS REACHED with the file's bytes, so the code is the handler's reading of its refusal and not a
    // request refused on the way in, which also writes nothing.
    expect(calls).toContain('apply:1,2,3,4');
    expect(calls.filter((entry) => entry.startsWith('incident:'))).toStrictEqual([]);
  });

  it('answers a block edit whose blocks already say its words as text-unchanged, never an incident (ADR-0260)', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session, calls } = await openArea(files);
    files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([1, 2, 3, 4, 5, 6]));

    stream.feed(
      request('a1', 'engine/apply', {
        session,
        sources: [],
        command: { kind: 'replaceAllText', find: 'same', replace: 'same' },
        from: IN,
        password: null,
        into: OUT,
      }, undefined, files),
    );
    await stream.whenSent(2);

    // ITS OWN CODE, where the plain error this was until ADR-0260 answered `engine-refused` and reached the person as
    // *internal* with the editor stuck open; no output, and no incident, since it is an answer.
    expect(answerIn(stream.sent[1])).toMatchObject({ body: { ok: false, error: { code: 'text-unchanged' } } });
    expect(files.written.size).toBe(0);
    expect(calls).toContain('apply:1,2,3,4,5,6');
    expect(calls.filter((entry) => entry.startsWith('incident:'))).toStrictEqual([]);
  });

  it('answers a replacement that would move its line as replace-moves-line, and writes nothing', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session, calls } = await openArea(files);
    files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([1, 2, 3, 4, 5]));

    stream.feed(
      request('a1', 'engine/apply', {
        session,
        sources: [],
        command: { kind: 'replaceAllText', find: 'narrow', replace: 'much wider' },
        from: IN,
        password: null,
        into: OUT,
      }, undefined, files),
    );
    await stream.whenSent(2);

    // ITS OWN CODE, for `nothing-to-replace`'s reason, and the engine was reached, so it is the handler's reading.
    expect(answerIn(stream.sent[1])).toMatchObject({ body: { ok: false, error: { code: 'replace-moves-line' } } });
    expect(files.written.size).toBe(0);
    expect(calls).toContain('apply:1,2,3,4,5');
    expect(calls.filter((entry) => entry.startsWith('incident:'))).toStrictEqual([]);
  });

  /**
   * THE BOXES TRAVEL WITH THE ANSWER, through the one cap (ADR-0174 Decision 2): seventy drawn, the first sixty-four
   * named in order and six counted. A handler that dropped them answers `boxed: []`, which the schema accepts and the
   * case below would not; one that sent all seventy is refused by the schema at the host's own outbound check.
   */
  it('answers the characters the apply drew as boxes, sixty-four named and the rest counted', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const drawn = Array.from({ length: 70 }, (_, at) => ({ character: String.fromCodePoint(0x4e00 + at), page: 0 }));
    // AND A WRITER DEFECT NOTED (ADR-0270), which crosses whole too.
    const noted = ['page 0: a note'];
    const { session } = await openArea(files, { boxed: drawn, more: 0, noted });
    files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([4, 5]));
    stream.feed(
      request('a1', 'engine/apply', {
        session,
        sources: [],
        command: { kind: 'replaceTextObject', page: 0, ...replacementFieldsOf([{ index: 2, text: 'hi' }]), version: 1 },
        from: IN,
        password: null,
        into: OUT,
      }, undefined, files),
    );
    await stream.whenSent(2);
    const answer = answerIn(stream.sent[1]) as {
      body: { ok: boolean; value: { boxed: unknown[]; more: number; noted: unknown[] } };
    };
    expect(answer.body.ok, JSON.stringify(answer)).toBe(true);
    expect(answer.body.value.boxed).toStrictEqual(drawn.slice(0, 64));
    expect(answer.body.value.more).toBe(6);
    expect(answer.body.value.noted).toStrictEqual(noted);
  });

  it('applies from the named file and writes the result into the granted directory', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session, calls } = await openArea(files);
    files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([4, 5]));

    stream.feed(
      request('a1', 'engine/apply', {
        session,
        // NONE, AND WRITTEN: a PDFium command names no other document, and the channel requires the list.
        sources: [],
        command: {
          kind: 'replaceTextObject',
          page: 0,
          ...replacementFieldsOf([{ index: 2, text: 'hi' }]),
          version: 1,
        },
        from: IN,
        password: null,
        into: OUT,
      }, undefined, files),
    );
    await stream.whenSent(2);

    // A COUNT, which is `engine/serialise`'s own answer — this handler is that
    // channel's job and this engine's apply in one call — and no box, stated (ADR-0174).
    expect(answerIn(stream.sent[1])).toMatchObject({ body: { ok: true, value: { bytes: 3, boxed: [], more: 0 } } });
    // AND THE BYTES LANDED IN THE GRANTED DIRECTORY, under the name main chose.
    // Asserting the count alone would pass on a handler that wrote nowhere.
    expect(files.written.get(`${AREA.outputDirectory}|${OUT}`)).toStrictEqual(
      new Uint8Array([9, 9, 9]),
    );
    // AND THE EXECUTION SAW THE FILE'S BYTES, not the ones the open read. A
    // handler that passed the opening image would produce the same count and
    // the same file, and every assertion above would still hold.
    expect(calls).toStrictEqual(['apply:4,5']);
    expect(calls.filter((entry) => entry.startsWith('incident:'))).toStrictEqual([]);
  });

  it('hands the execution and a read the password the frame carried, as the key of the image (ADR-0171)', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session, calls } = await openArea(files);
    files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([4, 5]));

    stream.feed(
      request('a1', 'engine/apply', {
        session,
        sources: [],
        command: { kind: 'replaceTextObject', page: 0, ...replacementFieldsOf([{ index: 2, text: 'hi' }]), version: 1 },
        from: IN,
        password: 'sample-only-0171',
        into: OUT,
      }, undefined, files),
    );
    await stream.whenSent(2);
    stream.feed(request('t1', 'engine/text-runs', { session, from: IN, password: 'sample-only-0171', page: 0, clips: null }, ANSWER));
    await stream.whenSent(3);

    // CONTROL: the apply case above sends `null` and records no key, so this separates a carried key from none.
    expect(calls).toStrictEqual(['apply:4,5|key:sample-only-0171', 'text-runs:0:4,5|key:sample-only-0171']);
    // AND THE PARAMS FILE NEVER HELD IT (ADR-0171's correction, RRRRRRR-1): the key the handler used came in the frame.
    const paramsFile = new TextDecoder().decode(files.read.get(`${AREA.snapshotDirectory}|${PARAMS}`));
    expect(paramsFile).toContain('"from"');
    expect(paramsFile).not.toContain('sample-only-0171');
  });

  it('refuses an apply whose input file is gone, as asset-missing rather than internal', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session } = await openArea(files);

    stream.feed(
      request('a1', 'engine/apply', {
        session,
        // NONE, AND WRITTEN: a PDFium command names no other document, and the channel requires the list.
        sources: [],
        command: {
          kind: 'replaceTextObject',
          page: 0,
          ...replacementFieldsOf([{ index: 2, text: 'hi' }]),
          version: 1,
        },
        // A WELL-FORMED NAME NOTHING WROTE. It has to satisfy the schema, or
        // the refusal under test would be the boundary's rather than the
        // handler's — the two produce different codes and only one of them is
        // this case's subject.
        from: 'fadedface',
        password: null,
        into: OUT,
      }, undefined, files),
    );
    await stream.whenSent(2);

    // OURS RATHER THAN THE DOCUMENT'S, and a declared code rather than a throw:
    // an `internal` would reach the supervisor as evidence of a sick host, and
    // main writing the image and losing it is a defect on our side of the pipe.
    expect(answerIn(stream.sent[1])).toMatchObject({
      body: { ok: false, error: { code: 'asset-missing' } },
    });
    expect(files.written.size, 'nothing may be written when the input was never read').toBe(0);
  });

  it('captures prior state from the named file and writes only its answer', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session, calls } = await openArea(files);
    // TWO BYTES, because the stubbed execution refuses a one-byte image as a
    // document it cannot parse. A fixture the engine would refuse is a fixture
    // this case's own subject cannot be observed through.
    files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([6, 6]));

    stream.feed(
      request(
        'c1',
        'engine/capture',
        {
          session,
          command: {
            kind: 'replaceTextObject',
            page: 0,
            ...replacementFieldsOf([{ index: 2, text: 'hi' }]),
            version: 1,
          },
          from: IN,
          password: null,
        },
        ANSWER,
        files,
      ),
    );
    await stream.whenSent(2);

    // THE PRIOR STATE CROSSES IN A FILE (ADR-0125's addendum): it grows with the pages a command touches.
    const written = files.written.get(`${AREA.outputDirectory}|${ANSWER}`);
    expect(written, 'the capture was written into the granted OUTPUT directory under the name main minted').toBeDefined();
    expect(answerIn(stream.sent[1])).toStrictEqual({ id: 'c1', answerFile: { bytes: written?.length, credentials: [] } });
    expect(JSON.parse(new TextDecoder().decode(written))).toMatchObject({
      ok: true,
      value: {
        captured: true,
        value: {
          kind: 'replaceTextObject',
          prior: { page: 0, objects: [{ index: 2, text: 'WAS' }] },
        },
      },
    });
    // A CAPTURE PRODUCES NO DOCUMENT BYTES, which is why its params carry no `into`: the answer is the one file.
    // Asserting the answer alone would pass on a handler that also wrote.
    expect([...files.written.keys()]).toStrictEqual([`${AREA.outputDirectory}|${ANSWER}`]);
    expect(calls).toStrictEqual(['capture:6,6']);
  });

  it('answers the page’s text runs, from the named file', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session, calls } = await openArea(files);
    files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([7]));

    stream.feed(request('t1', 'engine/text-runs', { session, from: IN, password: null, page: 3, clips: null }, ANSWER));
    await stream.whenSent(2);

    // THE ANSWER IS IN A FILE, and the frame says how many bytes (ADR-0125): a page drawing one object per glyph
    // answered 663,815 bytes against a 262,144-byte frame, and the host ended rather than send it.
    const written = files.written.get(`${AREA.outputDirectory}|${ANSWER}`);
    expect(written, 'the answer was written into the granted OUTPUT directory under the name main minted').toBeDefined();
    expect(answerIn(stream.sent[1])).toStrictEqual({ id: 't1', answerFile: { bytes: written?.length, credentials: [] } });
    expect(JSON.parse(new TextDecoder().decode(written))).toMatchObject({
      ok: true,
      // THE TEXT AND THE EXTENT CROSS, not merely the indices. The wire
      // carried numbers alone until 2026-09-09, and a `toMatchObject` on the
      // index would pass against a host that had dropped both — which is
      // exactly the answer the line grouping and the chooser need.
      value: {
        runs: RUNS,
        truncated: false,
        // THE COUNT CROSSES, and it is what tells a surface there is text on
        // this page no command can name — text inside a Form XObject, which
        // the object walk reports as one `form` and does not descend into.
        unaddressable: 7,
        // THE PAGE BOX CROSSES: the box a one-line block's column is taken from (ADR-0097 4a).
        box: { x0: 3, y0: 5, x1: 611, y1: 787 },
        // AND THE DRAWN BULLETS: what tells the grouping a line begins a list entry no character marks.
        markers: [{ x0: 76, y0: 618, x1: 81, y1: 623 }],
      },
    });
    // THE PAGE REACHED THE READER. Without this the case passes on a handler
    // that hard-codes a page, and the answer would be right for page 0 for ever.
    expect(calls).toStrictEqual(['text-runs:3:7']);
  });

  it('answers SEVERAL pages’ text runs from the image read once, each by the same reader, in the order asked', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session, calls } = await openArea(files);
    files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([7]));
    // EVERY READ OF THE IMAGE'S FILE, counted where the surface looks it up.
    let reads = 0;
    const get = files.read.get.bind(files.read);
    files.read.get = (key: string) => {
      if (key === `${AREA.snapshotDirectory}|${IN}`) reads += 1;
      return get(key);
    };

    stream.feed(request('t1', 'engine/text-runs-pages', { session, from: IN, password: null, pages: [4, 0, 2] }, ANSWER));
    await stream.whenSent(2);

    const written = files.written.get(`${AREA.outputDirectory}|${ANSWER}`);
    const answer = JSON.parse(new TextDecoder().decode(written)) as { ok: boolean; value: { pages: { runs: unknown; unaddressable: number }[] } };
    expect(answer.ok).toBe(true);
    // ONE ANSWER A PAGE, each the one-page read's own, so a reader of either gets the same thing for a page.
    expect(answer.value.pages).toHaveLength(3);
    expect(answer.value.pages.every((page) => JSON.stringify(page.runs) === JSON.stringify(RUNS) && page.unaddressable === 7)).toBe(true);
    // EACH PAGE REACHED THE READER, in the order asked, in ONE call — one open of the image — with its file read once.
    // Asked once a page, as until 2026-11-04, this read three calls: 200 opens on the 200-placement page, 1.06 to 1.23 s (timed in main, `af96d9c6`).
    expect(calls).toStrictEqual(['text-runs:4,0,2:7']);
    expect(reads).toBe(1);
  });

  it('rasterises a page into the granted OUTPUT directory, not onto the pipe', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session, calls } = await openArea(files);
    files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([9]));

    stream.feed(
      request('r1', 'engine/render-page', {
        session,
        from: IN,
        password: null,
        into: OUT,
        page: 2,
        width: 4,
        height: 3,
        withoutText: false,
      }),
    );
    await stream.whenSent(2);

    // THE ANSWER IS A COUNT, and the pixels are in a file. A page at device
    // scale is eight megabytes and this protocol frames a message per call, so
    // an answer carrying the bitmap would be the thing the granted area exists
    // to avoid.
    expect(answerIn(stream.sent[1])).toMatchObject({ body: { ok: true, value: { bytes: 48 } } });
    const written = files.written.get(`${AREA.outputDirectory}|${OUT}`);
    expect(written?.length).toBe(48);
    // THE SIZE AND THE PAGE REACHED THE RASTERISER. Without this the case passes
    // against a handler that hard-codes either, and the answer would be right
    // for page 0 at one size for ever.
    expect(calls).toStrictEqual(['render:2:4x3:9']);
  });

  it('writes NOTHING when the rasteriser refuses', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session } = await openArea(files);
    // A SINGLE BYTE IS A DOCUMENT THE STUB REFUSES, which is how every other
    // engine-refused case here is built — and the assertion is that main's
    // output name is left UNWRITTEN, because a partial file would decode as an
    // image with a torn edge rather than as a failure.
    files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([0]));

    stream.feed(
      request('r1', 'engine/render-page', {
        session,
        from: IN,
        password: null,
        into: OUT,
        page: 0,
        width: 2,
        height: 2,
        withoutText: false,
      }),
    );
    await stream.whenSent(2);

    expect(answerIn(stream.sent[1])).toMatchObject({
      body: { ok: false, error: { code: 'engine-refused' } },
    });
    expect(files.written.size).toBe(0);
  });

  it('asks for a page with no text only when told to, and the flag reaches the rasteriser (ADR-0210)', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session, calls } = await openArea(files);
    files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([9]));

    stream.feed(
      request('r1', 'engine/render-page', { session, from: IN, password: null, into: OUT, page: 1, width: 2, height: 2, withoutText: true }),
    );
    await stream.whenSent(2);

    // CONTROL: the case above asks `withoutText: false` and records no suffix, so a handler that hard-coded either value fails one of the two.
    expect(calls).toStrictEqual(['render:1:2x2:9:without-text']);
  });

  it('answers a page’s runs with their members and its text objects, from the named file, never truncated', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session, calls } = await openArea(files);
    files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([7]));
    stream.feed(request('p1', 'engine/page-runs', { session, from: IN, password: null, page: 2, clips: null }, ANSWER));
    await stream.whenSent(2);
    const written = files.written.get(`${AREA.outputDirectory}|${ANSWER}`);
    expect(answerIn(stream.sent[1])).toStrictEqual({ id: 'p1', answerFile: { bytes: written?.length, credentials: [] } });
    expect(JSON.parse(new TextDecoder().decode(written))).toStrictEqual({
      ok: true,
      value: { textObjects: [0, 2, 3], runs: [{ index: 0, members: [0, 2], text: 'ab', left: 1, right: 9, bottom: 2, top: 8 }] },
    });
    expect(calls).toStrictEqual(['page-runs:2:7']);
  });

  it('answers a page’s content in a file and writes the pictures beside it, into the OUTPUT directory (ADR-0210)', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session, calls } = await openArea(files);
    files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([7]));

    stream.feed(request('c1', 'engine/page-content', { session, from: IN, password: null, into: OUT, page: 4 }, ANSWER));
    await stream.whenSent(2);

    const answer = files.written.get(`${AREA.outputDirectory}|${ANSWER}`);
    const blob = files.written.get(`${AREA.outputDirectory}|${OUT}`);
    expect(answer, 'the metadata crossed in the answer file').toBeDefined();
    expect(blob?.length, 'the pictures were written to the name main minted').toBe(16);
    expect(blob?.every((byte) => byte === 9)).toBe(true);
    expect(JSON.parse(new TextDecoder().decode(answer))).toMatchObject({
      ok: true,
      value: {
        frame: { rotation: 90 },
        images: [{ index: 3, format: 'bgra', offset: 0, length: 16 }],
        opaque: [{ index: 4 }],
        // THE BYTES WRITTEN, from the write itself and not from the reader: a handler that answered the reader's own claim could say 16 and write nothing.
        imageBytes: 16,
      },
    });
    expect(calls).toStrictEqual(['page-content:4:7']);
  });

  it('tells PDFium refusing a PAGE from anything else going wrong, so only the first is said to be the page’s', async () => {
    for (const [byte, error] of [
      [250, { code: 'edit-refused', detail: { step: 'page', engineError: 3 } }],
      [251, { code: 'engine-refused' }],
    ] as const) {
      stream = stubStream();
      const files = emptyFiles();
      const { session } = await openArea(files);
      files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([byte]));
      stream.feed(request('t1', 'engine/text-runs', { session, from: IN, password: null, page: 0, clips: null }, ANSWER));
      await stream.whenSent(2);
      expect(answerIn(stream.sent[1])).toMatchObject({ body: { ok: false, error } });
    }
  });

  it('refuses the runs of a page the document cannot answer', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session } = await openArea(files);
    files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([0]));
    stream.feed(request('p1', 'engine/page-runs', { session, from: IN, password: null, page: 0, clips: null }, ANSWER));
    await stream.whenSent(2);
    expect(answerIn(stream.sent[1])).toMatchObject({ body: { ok: false, error: { code: 'engine-refused' } } });
  });

  it('writes NOTHING when the page cannot be read, so main reads no half-written picture blob', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session } = await openArea(files);
    files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([0]));

    stream.feed(request('c1', 'engine/page-content', { session, from: IN, password: null, into: OUT, page: 0 }, ANSWER));
    await stream.whenSent(2);

    expect(answerIn(stream.sent[1])).toMatchObject({ body: { ok: false, error: { code: 'engine-refused' } } });
    expect(files.written.size).toBe(0);
  });

  it('has NO engine/serialise, because a host holding nothing has nothing to hand back', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session } = await openArea(files);

    // A CHANNEL NOTHING DECLARES IS TERMINAL, which is the body's rule — so
    // this asserts the ABSENCE through the protocol rather than by reading the
    // map's keys, which `coreChannels.test.ts` already does. The two are
    // different claims: one is about what the object holds and this is about
    // what the running host refuses.
    stream.feed(request('s1', 'engine/serialise', { session, into: OUT }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(files.written.size).toBe(0);
  });

  it('forgets an area on close, and a later call through it is refused', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session } = await openArea(files);

    stream.feed(request('x1', 'engine/close', { session }));
    await stream.whenSent(2);
    expect(answerIn(stream.sent[1])).toMatchObject({ body: { ok: true } });

    stream.feed(request('t1', 'engine/text-runs', { session, from: IN, password: null, page: 0, clips: null }, ANSWER));
    await stream.whenSent(3);
    // ORDINARY, NOT TERMINAL: a rebuilt host holds none of the previous one's
    // areas, so an id it does not hold is an outcome the supervisor answers
    // rather than an opaque `internal`. A FAILURE STAYS IN THE FRAME even on a file-routed channel, and nothing is
    // written (ADR-0125).
    expect(answerIn(stream.sent[2])).toMatchObject({
      body: { ok: false, error: { code: 'no-such-session' } },
    });
    expect(files.written.size).toBe(0);
  });

  /**
   * THE TWO ENDS MUST AGREE ABOUT A CHANNEL'S ROUTE, and a request that disagrees ends the connection: a file-routed
   * channel asked with no name has nowhere to answer, and a framed channel asked with one is a peer declaring a
   * contract this build did not compile.
   */
  it('refuses a file-routed call that names no file, and a framed call that names one', async () => {
    stream = stubStream();
    const files = emptyFiles();
    const { session, body, calls } = await openArea(files);
    files.read.set(`${AREA.snapshotDirectory}|${IN}`, new Uint8Array([7]));

    stream.feed(request('t1', 'engine/text-runs', { session, from: IN, password: null, page: 0, clips: null }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(body.termination()?.code).toBe('malformed-request');
    // REFUSED BEFORE THE HANDLER: nothing was read, and nothing was answered or written.
    expect(calls).toStrictEqual([]);
    expect(stream.sent).toHaveLength(1);
    expect(files.written.size).toBe(0);

    stream = stubStream();
    const reopened = await openArea(emptyFiles());
    stream.feed(request('c1', 'engine/close', { session: reopened.session }, ANSWER));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reopened.body.termination()?.code).toBe('malformed-request');
    expect(stream.sent).toHaveLength(1);
  });
});
