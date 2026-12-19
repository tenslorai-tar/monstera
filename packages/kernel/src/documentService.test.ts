import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

import { type DocId, type DocVersion, asDocId, asDocVersion, asFileHandle } from '@monstera/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { CapabilityRegistry } from './capabilityRegistry.js';
import type { Checkpoint, LogEntry } from './commandLog.js';
import type { CanonicalPath, FileIdentity } from './documentIdentity.js';
import { foldsCase } from './filesystemProbe.js';
import {
  DocumentBusyError,
  DocumentNotOpenError,
  DocumentService,
  type DocumentServiceOptions,
  type EngineSupervisor,
  type IdentityReader,
  type OpenOutcome,
  type CommandWriter,
  type RangeReader,
  type SaveWriter,
  accessOfRefusedOpen,
  saveWriteCause,
  sweepCheckpointDirectories,
} from './documentService.js';
import type { AtomicWriteFailure } from './atomicWrite.js';

/**
 * A service with a ceiling large enough not to be the thing under test.
 *
 * `documentBytesCeiling` has no default in production, on purpose — a number in
 * the kernel would be a second opinion about ADR-0007's budget. Tests still need
 * one, and every test that is not *about* capacity needs it to be irrelevant, so
 * it is generous and named. The capacity tests pass their own.
 */
const AMPLE_CEILING = 64 * 1024 * 1024;

/**
 * A FAKED IDENTITY IMPLIES FAKED BYTES, and that is one decision rather than
 * two.
 *
 * A test that supplies its own `readIdentity` is describing files that do not
 * exist — `C:\docs\a.pdf` and friends — so the real reader would `ENOENT` on
 * every one of them. Coupling the two here keeps that from being ten separate
 * remembering-to-do-its, and keeps the tests that DO use real files reading real
 * bytes, which is what makes them worth having.
 *
 * A caller that wants both faked its own way still can: an explicit `readBytes`
 * always wins.
 */
function newService(
  capabilities: CapabilityRegistry,
  options: Partial<DocumentServiceOptions> = {},
): DocumentService {
  const synthetic = options.readIdentity !== undefined && options.readBytes === undefined;
  return new DocumentService(capabilities, {
    documentBytesCeiling: AMPLE_CEILING,
    checkpointDirectory: checkpointRoot(),
    ...(synthetic ? { readBytes: () => Promise.resolve(new Uint8Array(0)) } : {}),
    ...options,
  });
}

/**
 * A `CommandWriter` for tests of the per-document state the bus writes.
 *
 * The counter and the log narrowed to a capability whose only production mint is
 * module-private to `commandBus.ts` (B3). These are `DocumentService` tests, so
 * the token is a **collaborator's capability being stubbed** rather than a guard
 * being bypassed — the same relationship `commandBus.test.ts` has to
 * `MupdfSession` when it forges one to prove the adapter refuses it.
 *
 * Declared once, named, and visible. The brand never made forgery impossible —
 * a cast produces one, here as for every brand in this kernel. What it makes
 * impossible is bumping **by accident**, and what it makes visible is any
 * production code that tries: a second one of these lines outside a test is a
 * diff nobody reads past.
 *
 * The alternative was measured rather than assumed. Driving these six tests
 * through a real `CommandBus` does **not** avoid the engine: `capture` and
 * `apply` come from the spec table, not from the writer registry, so a stub
 * writer still reaches `documentFor` and rejects with *"not produced by this
 * adapter"*. Bumping through the bus needs a real PDF and a real MuPDF session
 * — an engine, to exercise a counter.
 */
const COMMAND_WRITER_FOR_TEST = 'command-writer' as CommandWriter;

/**
 * The same relationship one capability along: {@link SaveWriter}'s only
 * production mint is module-private to `savePipeline.ts`, and these are
 * `DocumentService` tests, so this is a collaborator's capability being stubbed
 * rather than a guard being bypassed.
 *
 * The cases below are about the version counter — that a bump makes a document
 * dirty and a stamp makes it clean. Driving them through the real pipeline
 * would need a write-target verdict, a filesystem surface and an engine flush
 * to exercise an integer.
 */
const SAVE_WRITER_FOR_TEST = 'save-writer' as SaveWriter;

/** The same relationship again, for {@link RangeReader}: these cases read ranges as the renderer's transport does. */
const RANGE_READER_FOR_TEST = 'range-reader' as RangeReader;

/**
 * What carries the weight here, as in the identity tests, is the set of cases
 * that must **fail**.
 *
 * Every positive case below — "the same file twice is one document", "a lone
 * document may write" — is satisfied by an implementation that merges
 * everything, or by one whose write check returns `sole-writer` unconditionally.
 * The cases that distinguish a working service from that one are:
 *
 * - two copies of a document, matching on name, size and last-write time,
 *   opening as two documents;
 * - a document that must not be told it may write, because another open
 *   document reaches the same file or because the file was replaced;
 * - the write check refusing to answer at all when its own walk comes back
 *   empty.
 */

const WINDOWS = process.platform === 'win32';

let root = '';
const original = (): string => join(root, 'annual.pdf');
const hardLink = (): string => join(root, 'link.pdf');
const other = (): string => join(root, 'other.pdf');
const copy = (): string => join(root, 'backup', 'annual.pdf');
const checkpointRoot = (): string => join(root, 'checkpoints');

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'monstera-docservice-'));
  writeFileSync(original(), 'document bytes\n');
  writeFileSync(other(), 'a different document entirely\n');

  mkdirSync(join(root, 'backup'), { recursive: true });
  writeFileSync(copy(), 'document bytes\n');

  // The copy matches the original on every corroborating attribute: same
  // filename, same size, same last-write time. This is what a backup looks
  // like, and it is the pair a merge-by-attributes service would wrongly join.
  const when = new Date(1_700_000_000_000);
  utimesSync(original(), when, when);
  utimesSync(copy(), when, when);

  if (WINDOWS) {
    execFileSync('cmd', ['/c', 'mklink', '/H', hardLink(), original()], { stdio: 'ignore' });
  }
});

afterAll(() => {
  if (root !== '') rmSync(root, { recursive: true, force: true });
});

/** A constructed identity, for the cases that must not touch a filesystem. */
function identity(overrides: Partial<FileIdentity> = {}): FileIdentity {
  return {
    // Cast locally: `CanonicalPath` has one producer in production, which is
    // what makes row 1's `===` sound.
    canonicalPath: 'C:\\docs\\a.pdf' as CanonicalPath,
    dev: 1,
    ino: '100',
    size: 2048,
    modifiedMs: 1_700_000_000_000,
    changedMs: 1_700_000_000_000,
    ...overrides,
  };
}

/** A byte source of the right width whose output is fully determined. */
function bytesOf(fill: number): () => Uint8Array {
  return () => Uint8Array.from({ length: 32 }, () => fill);
}

/** Narrows an outcome that must have opened a new document. */
function mustOpen(outcome: OpenOutcome): DocId {
  if (outcome.kind !== 'opened') throw new Error(`expected 'opened', got '${outcome.kind}'`);
  return outcome.docId;
}

describe('DocumentService — minting a DocId', () => {
  it('mints from the byte source verbatim rather than deriving from the path', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry, {
      randomBytesSource: bytesOf(0x41),
      readIdentity: () => Promise.resolve(identity()),
    });

    const outcome = await service.open(registry.mint('C:\\docs\\a.pdf'));

    // 32 bytes of 0x41, base64url. Neither a hash of the path nor a counter can
    // produce this, which is the point: ADR-0009 §1 rejects both, the first
    // because it is the path in a lossy coat and the second because ids get
    // reused after close.
    expect(mustOpen(outcome)).toBe(Buffer.alloc(32, 0x41).toString('base64url'));
  });

  it('refuses a byte source that returns a short draw', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry, {
      randomBytesSource: () => new Uint8Array(4),
      readIdentity: () => Promise.resolve(identity()),
    });

    await expect(service.open(registry.mint('C:\\docs\\a.pdf'))).rejects.toThrow(
      /4 bytes, expected 32/,
    );
  });

  it('does not reuse an id after close — a counter would', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const handle = registry.mint(original());

    const first = mustOpen(await service.open(handle));
    await service.close(first);
    const second = mustOpen(await service.open(handle));

    // A counter reset on close hands out `first` again, and a late renderer
    // message naming it lands on a different document. That is invariant L10's
    // failure mode; a minted token makes it a lookup miss.
    expect(second).not.toBe(first);
  });
});

describe('DocumentService — the chat-history key (ADR-0093)', () => {
  it('is the digest of the CANONICAL path, so two spellings of one file find one conversation', async () => {
    const registry = new CapabilityRegistry();
    // THE OS'S ANSWER is the same file for both spellings; the key must follow it, not the spelling.
    const service = newService(registry, { readIdentity: () => Promise.resolve(identity()) });
    const docId = mustOpen(await service.open(registry.mint('c:\\DOCS\\A.PDF')));
    const canonical = createHash('sha256').update('C:\\docs\\a.pdf', 'utf8').digest('hex');
    expect(service.historyKeyOf(docId)).toBe(canonical);
    // CONTROL: the digest of the spelling the handle was minted from is a different key.
    expect(service.historyKeyOf(docId)).not.toBe(createHash('sha256').update('c:\\DOCS\\A.PDF', 'utf8').digest('hex'));
  });

  it('is undefined for a document that is not open', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry, { readIdentity: () => Promise.resolve(identity()) });
    const docId = mustOpen(await service.open(registry.mint('C:\\docs\\a.pdf')));
    await service.close(docId);
    expect(service.historyKeyOf(docId)).toBeUndefined();
  });
});

describe('DocumentService — a file beside the document (ADR-0259, Open a file)', () => {
  it('answers the named file in the folder the document was opened from, and nothing for a name that leaves it', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry, { readIdentity: () => Promise.resolve(identity()) });
    const opened = join(tmpdir(), 'forms', 'application.pdf');
    const docId = mustOpen(await service.open(registry.mint(opened)));
    expect(service.besidePath(docId, 'guide.pdf')).toBe(join(dirname(opened), 'guide.pdf'));
    // CONTROL: every name that would reach outside the folder answers nothing, beside the one above that is answered.
    for (const name of ['', '.', '..', '../secret.pdf', 'sub/guide.pdf', 'sub\\guide.pdf', 'C:guide.pdf']) {
      expect(service.besidePath(docId, name), name).toBeUndefined();
    }
    await service.close(docId);
    expect(service.besidePath(docId, 'guide.pdf')).toBeUndefined();
  });
});

describe('DocumentService — one file is one document', () => {
  it('opens a file and reports the version it starts at', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);

    const outcome = await service.open(registry.mint(original()));

    // 1, because 0 is reserved for "never" (ADR-0009 §5).
    expect(outcome).toMatchObject({ kind: 'opened', version: 1 });
    expect(service.size).toBe(1);
  });

  it('reports the file NAME, and nothing of the directory it sits in', async () => {
    // The renderer has no path to derive this from — invariant L2 — so main
    // states it. What must not cross is the rest of the path: a status bar
    // showing `C:\Users\someone\…` puts a user's directory layout into every
    // screenshot and screen share, which is the leak L2 prevents arriving as
    // text.
    const registry = new CapabilityRegistry();
    const service = newService(registry);

    const outcome = await service.open(registry.mint(original()));

    expect(outcome).toMatchObject({ kind: 'opened', name: 'annual.pdf' });
    // AND THE SEPARATING ASSERTION. `toMatchObject` above passes for a name
    // that happens to end correctly, and the fixture's directory is a temporary
    // path with no fixed spelling — so what is asserted is that no separator
    // survived, which only a basename satisfies.
    if (outcome.kind === 'opened') {
      expect(outcome.name).not.toMatch(/[\\/]/u);
      expect(original()).toContain(outcome.name);
    }
  });

  it('a second open by a different path form returns the same DocId', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);

    const first = mustOpen(await service.open(registry.mint(original())));
    const second = await service.open(registry.mint(original().toUpperCase()));

    // Probed, not assumed from `process.platform` — see filesystemProbe.ts.
    // Where the filesystem does not fold case the upper-cased spelling names a
    // file that does not exist, and the assertion worth making is the other
    // one: an absent path yields `absent`, never a second document over
    // nothing. That is the branch that was failing on ubuntu.
    if (!(await foldsCase(original()))) {
      expect(second).toStrictEqual({ kind: 'absent' });
      expect(service.size).toBe(1);
      return;
    }

    expect(second).toStrictEqual({ kind: 'already-open', docId: first });
    expect(service.size).toBe(1);
  });

  it("the 'already-open' outcome carries no state to build a second view from", async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);

    await service.open(registry.mint(original()));
    const second = await service.open(registry.mint(original()));

    // No version, no snapshot, nothing. "Render a second copy of an already-open
    // document" is not a bug to be caught here; it is a sentence with no words.
    expect(Object.keys(second).sort()).toStrictEqual(['docId', 'kind']);
  });

  it.runIf(WINDOWS)('a hard link is the same document', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);

    const first = mustOpen(await service.open(registry.mint(original())));
    const second = await service.open(registry.mint(hardLink()));

    // `realpath.native` cannot fold these — both names are equally canonical.
    // This case is the whole reason the identity rule has a second row.
    expect(second).toStrictEqual({ kind: 'already-open', docId: first });
  });

  it('CONTROL: a copy matching on name, size and mtime opens as a SECOND document', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);

    const first = mustOpen(await service.open(registry.mint(original())));
    const second = mustOpen(await service.open(registry.mint(copy())));

    expect(second).not.toBe(first);
    expect(service.size).toBe(2);
  });

  it('CONTROL: concurrent opens of one file cannot both mint', async () => {
    const registry = new CapabilityRegistry();

    // Identity reads are released by hand, so the interleaving is chosen rather
    // than raced for. Written first against the real filesystem, this case
    // passed with the lane REMOVED — the two `realpath`+`stat` pairs happened to
    // complete far enough apart that the second open saw the first's record. A
    // control that depends on I/O landing in a convenient order is not a
    // control; it is the vacuous proof of audit item 4.
    const pending: (() => void)[] = [];
    const service = newService(registry, {
      readIdentity: () =>
        new Promise((resolve) => {
          pending.push(() => {
            resolve(identity());
          });
        }),
    });

    const both = Promise.all([
      service.open(registry.mint('C:\\docs\\a.pdf')),
      service.open(registry.mint('C:\\DOCS\\A.PDF')),
    ]);

    // Release everything in flight together, repeatedly. Without the lane both
    // opens are in flight at the same time: both see an empty index in the same
    // release and both mint, which is the two-documents-over-one-file state the
    // check exists to prevent.
    for (let tick = 0; tick < 10; tick += 1) {
      for (const release of pending.splice(0)) release();
      await new Promise((resolve) => setImmediate(resolve));
    }

    const [a, b] = await both;
    expect(service.size).toBe(1);
    expect([a.kind, b.kind].sort()).toStrictEqual(['already-open', 'opened']);
  });

  it('a path with no file gets no identity, and mints nothing', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);

    const outcome = await service.open(registry.mint(join(root, 'absent.pdf')));

    expect(outcome).toStrictEqual({ kind: 'absent' });
    expect(service.size).toBe(0);
  });

  it('a failed open does not poison the lane for the next one', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);

    await expect(service.open(asFileHandle('never-minted'))).rejects.toThrow(/Unknown FileHandle/);
    // One bad handle must not turn into a dead service.
    await expect(service.open(registry.mint(original()))).resolves.toMatchObject({
      kind: 'opened',
    });
  });
});

describe('DocumentService — close removes the document before it tears down', () => {
  it('the index misses while teardown is still pending', async () => {
    const registry = new CapabilityRegistry();
    let release = (): void => undefined;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const service = newService(registry, { teardown: () => blocked });

    const docId = mustOpen(await service.open(registry.mint(original())));
    const closing = service.close(docId);

    // Nothing has been awaited yet: this is the state a message arriving during
    // teardown sees. It must be a lookup miss rather than a document mid-close,
    // which is what makes invariant L10 structural instead of a discipline
    // every handler has to remember.
    expect(service.isOpen(docId)).toBe(false);
    expect(service.size).toBe(0);

    release();
    await closing;
    expect(service.isOpen(docId)).toBe(false);
  });

  it('closing an unknown document is a no-op and tears nothing down', async () => {
    const registry = new CapabilityRegistry();
    let torn = 0;
    const service = newService(registry, {
      teardown: () => {
        torn += 1;
        return Promise.resolve();
      },
    });

    await service.close(asDocId('never-opened'));
    expect(torn).toBe(0);
  });

  it('a closed document reopens as a genuinely new document', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);

    const first = mustOpen(await service.open(registry.mint(original())));
    await service.close(first);

    expect(await service.open(registry.mint(original()))).toMatchObject({ kind: 'opened' });
  });
});

describe('DocumentService — the per-document lane', () => {
  /** A promise plus its resolver, for holding a lane entry open on purpose. */
  function deferred(): { promise: Promise<void>; release: () => void } {
    let release = (): void => undefined;
    const promise = new Promise<void>((resolve) => {
      release = resolve;
    });
    return { promise, release };
  }

  it('two entries on one document do not interleave', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));

    const first = deferred();
    const order: string[] = [];

    const a = service.run(docId, async () => {
      order.push('a:start');
      await first.promise;
      order.push('a:end');
      return 'a';
    });
    const b = service.run(docId, () => {
      order.push('b:start');
      return Promise.resolve('b');
    });

    // b must not have started. A save serialising a live engine session while a
    // command mutates it writes a byte image mixing pre- and post-command
    // state, and the atomic rename then promotes it over the user's file.
    await new Promise((resolve) => setImmediate(resolve));
    expect(order).toStrictEqual(['a:start']);

    first.release();
    await Promise.all([a, b]);
    expect(order).toStrictEqual(['a:start', 'a:end', 'b:start']);
  });

  it('hands work the version it runs at, and stamps a query with the same one', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));

    const result = await service.run(docId, (context) => Promise.resolve(context.version));

    // The stamp comes from the lane, not from the caller. There is no accessor
    // for a document's current version, so "read it after the await and stamp
    // the result with it" has no words.
    expect(result).toStrictEqual({ value: 1, version: 1 });
    expect('versionOf' in service).toBe(false);
  });

  it('CONTROL: a command that bumps is stamped with the version it PRODUCED', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));

    const result = await service.run(docId, (context) => {
      expect(context.version).toBe(1); // what the work operates against
      context.bumpVersion(COMMAND_WRITER_FOR_TEST);
      return Promise.resolve('mutated');
    });

    // Stamping the PRE-work version returns the version this command REPLACED.
    // That is §7's failure with the sign flipped: instead of a query stamped
    // too new, a command stamped too old — a fresh result the renderer's
    // staleness check reads as stale, and a later stale one it can read as
    // fresh. The two values are different and only one of them is the stamp.
    expect(result).toStrictEqual({ value: 'mutated', version: 2 });
  });

  it('CONTROL: a query queued behind a command sees the version the command produced', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));

    const held = deferred();
    const command = service.run(docId, async (context) => {
      await held.promise;
      context.bumpVersion(COMMAND_WRITER_FOR_TEST);
      return 'command';
    });
    const query = service.run(docId, (context) => Promise.resolve(context.version));

    held.release();
    expect(await command).toStrictEqual({ value: 'command', version: 2 });
    // Not 1. The lane is serial, so the query cannot observe the pre-bump
    // value — which is the same argument that makes reading the stamp after
    // the work exact for both kinds.
    expect(await query).toStrictEqual({ value: 2, version: 2 });
  });

  it('a freshly opened document is CLEAN — savedVersion seeds from the initial version', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));

    // Seeding savedVersion to 0 — the reading the old FIRST_VERSION comment
    // invited — makes every freshly opened document dirty, and closing one
    // prompts a user who changed nothing.
    await expect(
      service.run(docId, (context) => Promise.resolve(context.isDirty())),
    ).resolves.toStrictEqual({ value: false, version: 1 });
  });

  it('a bump makes it dirty, and markSaved makes it clean again', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));

    // isDirty is read live, not snapshotted at entry start, so work that bumps
    // and then asks gets the answer it just produced.
    const afterBump = await service.run(docId, (context) => {
      context.bumpVersion(COMMAND_WRITER_FOR_TEST);
      return Promise.resolve(context.isDirty());
    });
    expect(afterBump).toStrictEqual({ value: true, version: 2 });

    const afterSave = await service.run(docId, async (context) => {
      await context.markSaved(SAVE_WRITER_FOR_TEST);
      return context.isDirty();
    });
    expect(afterSave).toStrictEqual({ value: false, version: 2 });
  });

  it('CONTROL: dirty is dirty across lane entries, not just within one', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));

    await service.run(docId, (context) => {
      context.bumpVersion(COMMAND_WRITER_FOR_TEST);
      return Promise.resolve();
    });
    // Dirtiness is DOCUMENT state, not entry state. Confirmed by mutation:
    // re-seeding savedVersion at each lane entry — which looks harmless, since
    // every entry then starts "clean" — satisfies the case above and reports
    // clean here, so a document would go clean the moment anything else ran.
    await expect(
      service.run(docId, (context) => Promise.resolve(context.isDirty())),
    ).resolves.toMatchObject({ value: true });
  });

  it('EACH DOCUMENT HAS ITS OWN LOG — asserted against the service, not a stub', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const first = mustOpen(await service.open(registry.mint(original())));
    const second = mustOpen(await service.open(registry.mint(other())));

    const entry = (page: number): LogEntry => ({
      kind: 'invertible',
      command: { kind: 'rotatePages', pages: [page], quarterTurns: 1 },
      inverse: [{ page, prior: { present: false } }],
      read: undefined,
    });

    await service.run(first, (context) => {
      context.commandLog(COMMAND_WRITER_FOR_TEST).record(entry(0));
      return Promise.resolve();
    });

    // The log lives on the RECORD (ADR-0009's composition decision). Held by an
    // application-wide bus it would be one log across every open document, and
    // undo on one would walk the other's entries — the cross-document
    // corruption the per-document store rule makes unrepresentable by shape.
    //
    // This is asserted through the service because a context stub carries
    // whatever log the stub builds: a control that reads a double proves the
    // double is right.
    const counts = await Promise.all([
      service.run(first, (context) => Promise.resolve(context.log.entries.length)),
      service.run(second, (context) => Promise.resolve(context.log.entries.length)),
    ]);
    expect(counts.map((result) => result.value)).toStrictEqual([1, 0]);
  });

  it('and closing a document drops its log, with every checkpoint in it', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));

    await service.run(docId, (context) => {
      context.commandLog(COMMAND_WRITER_FOR_TEST).record({
        kind: 'invertible',
        command: { kind: 'rotatePages', pages: [0], quarterTurns: 1 },
        inverse: [{ page: 0, prior: { present: false } }],
        read: undefined,
      });
      return Promise.resolve();
    });
    await service.close(docId);

    // Lifetime by construction rather than by discipline: the log cannot
    // outlive the record, so a closed document's byte snapshots cannot either.
    // Reopening the same file mints a new record and therefore a fresh log.
    const reopened = mustOpen(await service.open(registry.mint(original())));
    await expect(
      service.run(reopened, (context) => Promise.resolve(context.log.entries.length)),
    ).resolves.toMatchObject({ value: 0 });
  });

  it('CONTROL: dirty is CONSERVATIVE — undo/redo back to saved content still reports dirty', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));

    const result = await service.run(docId, async (context) => {
      context.bumpVersion(COMMAND_WRITER_FOR_TEST); // a command      -> v2
      await context.markSaved(SAVE_WRITER_FOR_TEST); //  saved at  -> v2
      context.bumpVersion(COMMAND_WRITER_FOR_TEST); // undo           -> v3
      context.bumpVersion(COMMAND_WRITER_FOR_TEST); // redo           -> v4
      return context.isDirty();
    });

    // The content is byte-identical to the file and this says dirty. That is
    // the RIGHT TRADE and not an exact answer: it fails towards prompting for a
    // save nobody needed, never towards losing work. Asserted so the
    // approximation is a recorded property rather than a surprise — and so
    // nobody "fixes" it into cursor equality, which fails the other way.
    expect(result).toStrictEqual({ value: true, version: 4 });
  });

  it('the version is monotonic across undo and redo — it never goes backwards', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));

    const seen = await service.run(docId, (context) =>
      Promise.resolve([context.version, context.bumpVersion(COMMAND_WRITER_FOR_TEST), context.bumpVersion(COMMAND_WRITER_FOR_TEST)]),
    );

    // §5: bumped by every applied mutation INCLUDING undo and redo, never
    // reused. A late async result stamped with an old version is then
    // unambiguously stale.
    expect(seen.value).toStrictEqual([1, 2, 3]);
  });

  it('REENTRY: work cannot close its own document, and the index is untouched', async () => {
    const registry = new CapabilityRegistry();
    let torn = 0;
    const service = newService(registry, {
      teardown: () => {
        torn += 1;
        return Promise.resolve();
      },
    });
    const docId = mustOpen(await service.open(registry.mint(original())));

    // `run(A, async () => { await save(); await close(A); })` is the obvious
    // implementation of close-with-unsaved-changes, and it is the hang. Unlike
    // every other refusal here, this hazard punishes the CAREFUL caller —
    // `await close(A)` hangs while `void close(A)` behaves — so the person who
    // meets it is one whose fire-and-forget version already worked.
    await expect(service.run(docId, () => service.close(docId))).rejects.toThrow(
      /Cannot close a document from inside its own lane/,
    );

    // BOTH assertions are needed. The guard must be the FIRST statement in
    // `close`: placed after the removal it would refuse AND remove, handing the
    // caller an error with the index already mutated. A misplaced guard passes
    // the assertion above and fails only this one.
    expect(service.isOpen(docId)).toBe(true);
    expect(torn).toBe(0);

    // And closing from outside the lane — the correct flow — still works.
    await service.close(docId);
    expect(service.isOpen(docId)).toBe(false);
    expect(torn).toBe(1);
  });

  it('REENTRY: work cannot re-enter its own document lane', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));

    // The inner entry queues behind the outer while the outer awaits the inner.
    // Without the guard this test does not fail — it HANGS, which is why the
    // guard exists: a named error is debuggable in seconds, a hang is a bug
    // report.
    await expect(
      service.run(docId, () => service.run(docId, () => Promise.resolve('inner'))),
    ).rejects.toThrow(/Lane reentry/);

    // And the document still works afterwards.
    await expect(service.run(docId, () => Promise.resolve('after'))).resolves.toMatchObject({
      value: 'after',
    });
  });

  it('a failed entry does not poison the lane for the next one', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));

    await expect(service.run(docId, () => Promise.reject(new Error('boom')))).rejects.toThrow(
      /boom/,
    );
    // One bad command must not turn into a dead document.
    await expect(service.run(docId, () => Promise.resolve('fine'))).resolves.toMatchObject({
      value: 'fine',
    });
  });

  // -------------------------------------------------------------------------
  // THE CONTROLS.
  // -------------------------------------------------------------------------

  it('GET-OR-MISS: a closed document gets no lane, it gets a miss', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));
    await service.close(docId);

    // A lazily-filled Map<DocId, lane> would mint a lane here and run the work
    // against a torn-down document — the resurrection L10 forbids, arriving
    // through the structure meant to prevent it.
    // On the CLASS, not the message. A boundary has to tell this outcome from a
    // defect, and matching on wording is a check that stops working when
    // somebody rewords a sentence.
    await expect(service.run(docId, () => Promise.resolve('x'))).rejects.toThrow(
      DocumentNotOpenError,
    );
  });

  it('CLOSE SPLITS: removal is immediate, teardown waits for the lane to drain', async () => {
    const registry = new CapabilityRegistry();
    const held = deferred();
    const torn: string[] = [];
    const service = newService(registry, {
      teardown: () => {
        torn.push('teardown');
        return Promise.resolve();
      },
    });
    const docId = mustOpen(await service.open(registry.mint(original())));

    const running = service.run(docId, async () => {
      await held.promise;
      torn.push('command');
      return 'done';
    });

    const closing = service.close(docId);

    // Half 1: the index entry is already gone, with nothing awaited. This is
    // what makes invariant L10 a lookup miss.
    expect(service.isOpen(docId)).toBe(false);
    expect(torn).toStrictEqual([]);

    // Half 2: teardown has NOT run — it is queued behind the command. Tearing
    // an engine session down underneath a command still executing against it is
    // what §7's lane exists to prevent.
    await new Promise((resolve) => setImmediate(resolve));
    expect(torn).toStrictEqual([]);

    held.release();
    await Promise.all([running, closing]);
    expect(torn).toStrictEqual(['command', 'teardown']);
  });

  it('teardown still runs when the pending work failed', async () => {
    const registry = new CapabilityRegistry();
    let torn = 0;
    const service = newService(registry, {
      teardown: () => {
        torn += 1;
        return Promise.resolve();
      },
    });
    const docId = mustOpen(await service.open(registry.mint(original())));

    const failing = service.run(docId, () => Promise.reject(new Error('boom')));
    const closing = service.close(docId);

    await expect(failing).rejects.toThrow(/boom/);
    await closing;
    // A command that threw still leaves an engine session to release.
    expect(torn).toBe(1);
  });

  it('THE CAP: a saturated lane refuses with a named busy failure', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));

    // Drive the cap without a pathological loop — which is why the limit is 64
    // and not 1000. A cap no proof can reach is a vacuous check.
    const held = deferred();
    const queued = [service.run(docId, () => held.promise)];
    for (let i = 1; i < 64; i += 1) queued.push(service.run(docId, () => Promise.resolve()));

    await expect(service.run(docId, () => Promise.resolve())).rejects.toThrow(DocumentBusyError);

    held.release();
    await Promise.all(queued);

    // And the lane recovers: refusing is back-pressure, not a broken document.
    await expect(service.run(docId, () => Promise.resolve('after'))).resolves.toMatchObject({
      value: 'after',
    });
  });

  it('LANE ORDER: awaiting a document lane from inside the index lane is refused', async () => {
    const registry = new CapabilityRegistry();

    // It must be the SAME service on both sides. Written first with a second
    // DocumentService reaching into the first, this case passed while proving
    // nothing: the marker is per-instance, so one service's index lane is not
    // inside the other's — and two independent lanes do not deadlock either, so
    // there was nothing there to catch. The hazard is one service re-entering
    // its own lanes.
    const state: { doc?: DocId; attempt?: Promise<unknown> } = {};

    const service: DocumentService = newService(registry, {
      readIdentity: () => {
        // `checkWriteTarget` calls this from inside the index lane. A
        // service-wide saveAll or closeAll would reach for a document lane from
        // exactly here — and these are promise chains with no reentrancy, so it
        // would DEADLOCK silently rather than fail.
        if (state.doc !== undefined && state.attempt === undefined) {
          state.attempt = service.run(state.doc, () => Promise.resolve('x'));
        }
        return Promise.resolve(identity());
      },
    });

    const docId = mustOpen(await service.open(registry.mint('C:\\docs\\a.pdf')));
    state.doc = docId;

    await service.checkWriteTarget(docId);

    expect(state.attempt).toBeDefined();
    await expect(state.attempt).rejects.toThrow(/Lane ordering violation/);
  });
});

describe('DocumentService — a copy onto the document it came from (the owner, 2026-11-10)', () => {
  it('the copied document’s own file is `source`, not another document', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const a = mustOpen(await service.open(registry.mint(original())));

    expect(await service.checkCopyTarget(original(), a)).toStrictEqual({ kind: 'source' });
  });

  it('CONTROL: the same file checked for a copy with no source is `contested` by that document, as before', async () => {
    // WITHOUT THE SOURCE NAMED, the walk's answer is unchanged: this is the reading every copy gave before.
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const a = mustOpen(await service.open(registry.mint(original())));

    expect(await service.checkCopyTarget(original(), undefined)).toStrictEqual({ kind: 'contested', others: [a] });
  });

  it('CONTROL: another open document’s file is still `contested` for a copy of the first', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const a = mustOpen(await service.open(registry.mint(original())));
    const b = mustOpen(await service.open(registry.mint(other())));

    expect(await service.checkCopyTarget(other(), a)).toStrictEqual({ kind: 'contested', others: [b] });
  });

  it('CONTROL: a file nothing open reaches is `writable`', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const a = mustOpen(await service.open(registry.mint(original())));

    expect(await service.checkCopyTarget(join(root, 'never-opened-copy.pdf'), a)).toStrictEqual({ kind: 'writable' });
  });

  it('the source WINS where it and another document both reach the file', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const targetPath = join(root, 'source-wins-a.pdf');
    const rivalPath = join(root, 'source-wins-b.pdf');
    writeFileSync(targetPath, 'the source\n');
    writeFileSync(rivalPath, 'a rival document\n');
    const a = mustOpen(await service.open(registry.mint(targetPath)));
    const b = mustOpen(await service.open(registry.mint(rivalPath)));
    expect(b).not.toBe(a);
    // THE RIVAL'S NAME BECOMES A SECOND NAME FOR THE SOURCE'S FILE after both opened, `contested`'s own construction.
    unlinkSync(rivalPath);
    linkSync(targetPath, rivalPath);
    // CONTROL FIRST: with no source named, both are found, so the walk does see the two.
    const unnamed = await service.checkCopyTarget(targetPath, undefined);
    expect(unnamed.kind === 'contested' ? [...unnamed.others].sort() : unnamed).toStrictEqual([a, b].sort());

    expect(await service.checkCopyTarget(targetPath, a)).toStrictEqual({ kind: 'source' });
  });
});

describe('DocumentService — the write-target check', () => {
  it('a lone document is the sole writer of its file', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));

    expect(await service.checkWriteTarget(docId)).toStrictEqual({ kind: 'sole-writer' });
  });

  it('two genuinely distinct documents are each the sole writer of their own', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const a = mustOpen(await service.open(registry.mint(original())));
    const b = mustOpen(await service.open(registry.mint(other())));

    expect(await service.checkWriteTarget(a)).toStrictEqual({ kind: 'sole-writer' });
    expect(await service.checkWriteTarget(b)).toStrictEqual({ kind: 'sole-writer' });
  });

  it('refuses to answer for a document that is not open', async () => {
    const service = newService(new CapabilityRegistry());
    await expect(service.checkWriteTarget(asDocId('never-opened'))).rejects.toThrow(
      DocumentNotOpenError,
    );
  });

  // -------------------------------------------------------------------------
  // THE CONTROLS. Each is a case where `sole-writer` would permit a write that
  // destroys something.
  // -------------------------------------------------------------------------

  it.runIf(WINDOWS)('CONTESTED: a file hard-linked to another open document', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);

    const targetPath = join(root, 'contested-a.pdf');
    const rivalPath = join(root, 'contested-b.pdf');
    writeFileSync(targetPath, 'target\n');
    writeFileSync(rivalPath, 'a rival document\n');

    const a = mustOpen(await service.open(registry.mint(targetPath)));
    const b = mustOpen(await service.open(registry.mint(rivalPath)));
    // They were genuinely different when opened. Without this assertion the
    // case proves nothing: a service that merged them at open would also reach
    // the expectation below.
    expect(b).not.toBe(a);

    // Now the rival's path becomes a second name for the target's file. No
    // identity taken at open can see this; only re-reading can.
    unlinkSync(rivalPath);
    execFileSync('cmd', ['/c', 'mklink', '/H', rivalPath, targetPath], { stdio: 'ignore' });

    expect(await service.checkWriteTarget(a)).toStrictEqual({ kind: 'contested', others: [b] });
  });

  it('REPLACED: the file at this path is not the file that was opened', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);

    const path = join(root, 'replaced.pdf');
    writeFileSync(path, 'the file we opened\n');
    const docId = mustOpen(await service.open(registry.mint(path)));

    // Delete and recreate: same path, same name, different file. A sync client,
    // a git checkout, or another application's Save As does exactly this.
    const before = statSync(path);
    unlinkSync(path);
    writeFileSync(path, 'a different file wearing the same name\n');
    const after = statSync(path);

    // WHICH verdict is correct depends on the filesystem's allocator, so it is
    // measured here rather than assumed — this case asserted `replaced`
    // unconditionally and went red on an ubuntu runner whose tmpfs handed the
    // freed inode straight back. Both branches assert a specific verdict, and
    // neither is `sole-writer`: the write is refused either way, which is the
    // property that matters.
    if (before.dev === after.dev && before.ino === after.ino) {
      expect(await service.checkWriteTarget(docId)).toStrictEqual({
        kind: 'unverifiable',
        reason: 'index-reused-or-modified',
      });
      return;
    }
    expect(await service.checkWriteTarget(docId)).toStrictEqual({ kind: 'replaced' });
  });

  it('TARGET ABSENT is its own answer, never a quiet clear verdict', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);

    const path = join(root, 'vanishing.pdf');
    writeFileSync(path, 'here for now\n');
    const docId = mustOpen(await service.open(registry.mint(path)));
    unlinkSync(path);

    // The write would create rather than overwrite — and, the reason this is
    // not folded into `sole-writer`, the walk never ran, so nothing was
    // verified. "Had nothing to check" must not read as "checked and clear".
    expect(await service.checkWriteTarget(docId)).toStrictEqual({ kind: 'target-absent' });
  });

  it('CONTROL: with no file index, replacement is reported as unverifiable', async () => {
    const registry = new CapabilityRegistry();
    // A filesystem that supplies no index. `dev:ino` is the only evidence that
    // can answer "is this still the file we opened" once the path is held
    // fixed, so without it the honest answer is that the check could not
    // settle it — never a clear verdict, and never a claim of replacement.
    const service = newService(registry, {
      readIdentity: () => Promise.resolve({ ...identity(), dev: null, ino: null }),
    });

    const docId = mustOpen(await service.open(registry.mint('C:\\docs\\a.pdf')));
    expect(await service.checkWriteTarget(docId)).toStrictEqual({
      kind: 'unverifiable',
      reason: 'no-file-index',
    });
  });

  // ---------------------------------------------------------------------------
  // INODE REUSE (ADR-0009, 2026-08-19). A matching dev:ino is NOT evidence that
  // the file is the one that was opened — an inode number is a slot, and slots
  // are handed back out. Driven through the injected reader rather than through
  // a real unlink+create, because whether a filesystem reuses the slot is luck:
  // the ubuntu runner that found this reuses, this machine's NTFS did not in 40
  // attempts, and a defect that only reproduces on someone else's allocator is
  // one that gets closed as flaky.
  // ---------------------------------------------------------------------------

  /**
   * A reader answering with one identity at open and another afterwards.
   *
   * The first call is the open; every later call is the write-target check.
   */
  function readerThatChangesAfterOpen(
    atOpen: FileIdentity,
    afterwards: FileIdentity,
  ): IdentityReader {
    let reads = 0;
    return () => {
      reads += 1;
      return Promise.resolve(reads === 1 ? atOpen : afterwards);
    };
  }

  it('THE HOLE: a REUSED index with a fresh change time is not a clear verdict', async () => {
    const registry = new CapabilityRegistry();
    // Same dev, same ino, later ctime: exactly what unlink+create looks like
    // when the new file lands on the freed inode. This returned `sole-writer`
    // — the one verdict that PERMITS a write — until the ADR correction.
    const service = newService(registry, {
      readIdentity: readerThatChangesAfterOpen(
        identity({ changedMs: 1_700_000_000_000 }),
        identity({ changedMs: 1_700_000_005_000 }),
      ),
    });

    const docId = mustOpen(await service.open(registry.mint('C:\\docs\\a.pdf')));
    expect(await service.checkWriteTarget(docId)).toStrictEqual({
      kind: 'unverifiable',
      reason: 'index-reused-or-modified',
    });
  });

  it('CONTROL: an unchanged file still reports sole-writer', async () => {
    // Without this the case above is satisfied by a check that never permits a
    // write at all, which would be the same defect with the sign flipped — and
    // the one a user notices, so it would be found. This is the direction that
    // stays quiet.
    const registry = new CapabilityRegistry();
    const service = newService(registry, {
      readIdentity: () => Promise.resolve(identity()),
    });

    const docId = mustOpen(await service.open(registry.mint('C:\\docs\\a.pdf')));
    expect(await service.checkWriteTarget(docId)).toStrictEqual({ kind: 'sole-writer' });
  });

  it('a filesystem that reports no change time cannot corroborate a matching index', async () => {
    // The corroborator's own absence case. An absent value must not compare
    // equal to another absent value and read as "unchanged" — the same reason
    // dev and ino are nullable rather than zero.
    const registry = new CapabilityRegistry();
    const service = newService(registry, {
      readIdentity: () => Promise.resolve(identity({ changedMs: null })),
    });

    const docId = mustOpen(await service.open(registry.mint('C:\\docs\\a.pdf')));
    expect(await service.checkWriteTarget(docId)).toStrictEqual({
      kind: 'unverifiable',
      reason: 'no-change-time',
    });
  });

  it('a close landing mid-check refuses the write instead of reporting a verdict', async () => {
    const registry = new CapabilityRegistry();

    // `close` bypasses the index lane by design, so it can land inside this
    // check's first read. That is not an exotic race: it is what the
    // close-with-unsaved-changes flow will do routinely. Refusing to write a
    // document that is being closed is correct — what would be wrong is a
    // message sending the next reader after a filesystem race that never
    // happened.
    let releaseTargetRead = (): void => undefined;
    let reads = 0;
    const service = newService(registry, {
      readIdentity: () => {
        reads += 1;
        if (reads !== 2) return Promise.resolve(identity());
        return new Promise((resolve) => {
          releaseTargetRead = () => {
            resolve(identity());
          };
        });
      },
    });

    const docId = mustOpen(await service.open(registry.mint('C:\\docs\\a.pdf')));
    const checking = service.checkWriteTarget(docId);
    // Let the check reach its first read before closing; otherwise close wins
    // outright and the check fails at the record lookup instead, which is a
    // different branch.
    await new Promise((resolve) => setImmediate(resolve));
    await service.close(docId);
    releaseTargetRead();

    await expect(checking).rejects.toThrow(/CLOSED WHILE THIS CHECK WAS RUNNING/);
  });

  it('THE 4b CONTROL: refuses a verdict when its own walk comes back empty', async () => {
    const registry = new CapabilityRegistry();

    // The file answers the target read and is gone by the scan, so the walk
    // returns nothing. Every other way of breaking the walk — an empty index, a
    // mis-keyed map, a reader that fails on every path — produces this same
    // empty result, and the empty result is the one that permits the write.
    let reads = 0;
    const vanishingMidCheck: IdentityReader = () => {
      reads += 1;
      return Promise.resolve(reads <= 2 ? identity() : null);
    };
    const service = newService(registry, { readIdentity: vanishingMidCheck });

    const docId = mustOpen(await service.open(registry.mint('C:\\docs\\a.pdf')));
    await expect(service.checkWriteTarget(docId)).rejects.toThrow(
      /could not find this document at its own file/,
    );
  });
});

/**
 * A terminal log entry holding a checkpoint of `size` bytes.
 *
 * The brand is cast, for the reason the file header already gives about
 * `CommandWriter`: the only production mint is module-private to `commandBus.ts`
 * (B3), and these are `DocumentService` tests, so this is a collaborator's
 * capability being stubbed rather than a guard being bypassed.
 */
function terminalEntry(size: number): LogEntry {
  return {
    kind: 'terminal',
    command: { kind: 'rotatePages', pages: [0], quarterTurns: 1 },
    // A PATH NOTHING STORED: the service deletes only files it stored itself, so this is never touched.
    checkpoint: { path: join(root, 'no-such-checkpoint.pdf'), byteLength: size } as Checkpoint,
    reason: 'a checkpoint whose only property under test is its size',
    read: undefined,
    result: null,
  };
}

describe('the canonical image', () => {
  it('holds exactly one copy of an opened document, and its real bytes', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const size = statSync(original()).size;

    expect(service.residentDocumentBytes()).toBe(0);
    const outcome = await service.open(registry.mint(original()));

    expect(outcome.kind).toBe('opened');
    // Equal to the file, not merely non-zero. A reader that returned an empty
    // buffer, or one that read a different path, satisfies "something is held"
    // — which is the reassuring answer produced by a broken read.
    expect(service.residentDocumentBytes()).toBe(size);
  });

  it('releases it on close, so a closed document costs nothing', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const outcome = await service.open(registry.mint(original()));
    if (outcome.kind !== 'opened') throw new Error(`expected opened, got ${outcome.kind}`);

    expect(service.residentDocumentBytes()).toBeGreaterThan(0);
    await service.close(outcome.docId);

    // The record's lifetime IS the image's. This asserts the consequence rather
    // than the mechanism, because the mechanism is "there is no second place
    // holding it" and that is what a leak would disprove.
    expect(service.residentDocumentBytes()).toBe(0);
  });

  it('counts each open document separately', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);

    await service.open(registry.mint(original()));
    const oneDocument = service.residentDocumentBytes();
    await service.open(registry.mint(other()));

    // `other()` is a different document with a different length, so the total
    // could not be produced by counting one file twice — which a naive
    // implementation keyed on the wrong thing would do.
    expect(service.residentDocumentBytes()).toBe(oneDocument + statSync(other()).size);
  });

  it('OPENS a document past the ceiling, held in a file it serves ranges from, and holds nothing in memory (ADR-0165)', async () => {
    const registry = new CapabilityRegistry();
    const size = statSync(original()).size;
    // ITS OWN ROOT, so what is listed below is this case's alone.
    const storage = join(root, 'held-in-a-file');
    const service = newService(registry, { documentBytesCeiling: size - 1, checkpointDirectory: storage });

    const outcome = await service.open(registry.mint(original()));
    if (outcome.kind !== 'opened') throw new Error(`expected opened, got ${outcome.kind}`);

    expect(outcome.byteLength).toBe(size);
    expect(service.residentDocumentBytes()).toBe(0);
    // THE BYTES ARE THE FILE'S, read through the transport's own call, so a record that held a file of the wrong
    // length or no file at all fails here rather than at a page the renderer never reaches.
    const range = service.readRange(RANGE_READER_FOR_TEST, outcome.docId, outcome.version, 1, size - 1);
    if (range.kind !== 'bytes') throw new Error(`expected bytes, got ${range.kind}`);
    expect(Buffer.from(range.bytes).equals(readFileSync(original()).subarray(1, size - 1))).toBe(true);
    // THE COPY IS THE IMAGE, in a fresh directory under the root: the person's file can change while it is open, and
    // the image must not.
    const directories = readdirSync(storage);
    expect(directories).toHaveLength(1);
    expect(readdirSync(join(storage, directories[0] ?? ''))).toStrictEqual(['image-0.pdf']);

    // AND CLOSE REMOVES IT with the directory, as it removes a document's checkpoints.
    await service.close(outcome.docId);
    expect(readdirSync(storage)).toStrictEqual([]);
  });

  it('a byte-image command’s answer for a document held in a file STAYS in a file, by the open’s rule (QQQQQQQ-11)', async () => {
    const registry = new CapabilityRegistry();
    const size = statSync(original()).size;
    const service = newService(registry, { documentBytesCeiling: size - 1, checkpointDirectory: join(root, 'replaced-in-a-file') });
    const docId = mustOpen(await service.open(registry.mint(original())));
    expect(service.residentDocumentBytes()).toBe(0);

    // THE ANSWER A PDFium OR pdf-lib COMMAND GIVES: the whole new document, as bytes, past the ceiling as the original was.
    const answer = new Uint8Array(readFileSync(original()));
    const { value: length, version } = await service.run(docId, (context) =>
      context.replaceCanonicalImage(COMMAND_WRITER_FOR_TEST, answer),
    );

    expect(length).toBe(size);
    expect(service.residentDocumentBytes()).toBe(0);
    // AND THE FILE IS THE ANSWER: a range at the new version reads the answer's bytes.
    const range = service.readRange(RANGE_READER_FOR_TEST, docId, version, 0, size);
    if (range.kind !== 'bytes') throw new Error(`expected bytes, got ${range.kind}`);
    expect(Buffer.from(range.bytes).equals(Buffer.from(answer))).toBe(true);
    await service.close(docId);
  });

  it('CONTROL: the same answer for a document that FITS under the ceiling is held in memory, with no trip through a file', async () => {
    const registry = new CapabilityRegistry();
    const size = statSync(original()).size;
    let reads = 0;
    const service = newService(registry, {
      documentBytesCeiling: size,
      checkpointDirectory: join(root, 'replaced-in-memory'),
      readBytes: (path) => {
        reads += 1;
        return Promise.resolve(new Uint8Array(readFileSync(path)));
      },
    });
    const docId = mustOpen(await service.open(registry.mint(original())));
    expect(service.residentDocumentBytes()).toBe(size);
    const readsAtOpen = reads;
    const answer = new Uint8Array(readFileSync(original()));
    await service.run(docId, (context) => context.replaceCanonicalImage(COMMAND_WRITER_FOR_TEST, answer));
    expect(service.residentDocumentBytes()).toBe(size);
    // THE IMAGE BEING REPLACED IS NOT COUNTED beside its replacement: counted, the two together pass the ceiling, and the
    // answer is written to a file and read back into memory — the same residency, reached by a disk round trip.
    expect(reads).toBe(readsAtOpen);
    await service.close(docId);
  });

  it('holds the handle of a document it has open, and not once it is closed (MMMMMMM-4)', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const handle = registry.mint(original());
    // CONTROL: before the open, nothing holds it, so a check that answered yes for any handle fails here.
    expect(service.holdsHandle(handle)).toBe(false);
    const docId = mustOpen(await service.open(handle));
    expect(service.holdsHandle(handle)).toBe(true);
    await service.close(docId);
    expect(service.holdsHandle(handle)).toBe(false);
  });

  it('copies a document past the ceiling WITHOUT reading it into memory', async () => {
    const registry = new CapabilityRegistry();
    let reads = 0;
    const service = newService(registry, {
      documentBytesCeiling: 1,
      readBytes: (path) => {
        reads += 1;
        return Promise.resolve(new Uint8Array(statSync(path).size));
      },
    });

    const outcome = await service.open(registry.mint(original()));

    // THE POINT OF THE STAT-FIRST DECISION. Reading in order to decide where the image goes would allocate the very
    // image the decision exists to keep out of memory. Counting the reads is the only way to tell a decision made
    // before the read from one made after it, because both open the document.
    if (outcome.kind !== 'opened') throw new Error(`expected opened, got ${outcome.kind}`);
    expect(reads).toBe(0);
    // CLOSED, so its image file's descriptor is not left open in the shared root after the case.
    await service.close(outcome.docId);
  });

  it('a file that GREW past the ceiling between its stat and its read is released and held in a file instead', async () => {
    const registry = new CapabilityRegistry();
    const size = statSync(original()).size;
    const read: Uint8Array[] = [];
    const service = newService(registry, {
      documentBytesCeiling: size,
      // THE READ IS THE FACT: one byte longer than the stat said, which only the second decision can see.
      readBytes: () => {
        read.push(new Uint8Array(size + 1));
        return Promise.resolve(read[read.length - 1] ?? new Uint8Array(0));
      },
    });

    const outcome = await service.open(registry.mint(original()));
    if (outcome.kind !== 'opened') throw new Error(`expected opened, got ${outcome.kind}`);

    expect(service.residentDocumentBytes()).toBe(0);
    // RELEASED, not merely dropped: its backing store is detached, so it is not held until a collection.
    expect(read.map((bytes) => bytes.buffer.byteLength)).toStrictEqual([0]);
    // The image is the COPY, made after the read, so its length is the file's own.
    expect(outcome.byteLength).toBe(size);
    await service.close(outcome.docId);
  });

  it('NO ROOM ON THE DISK for the image file is at-capacity, naming what it needed, with nothing left behind', async () => {
    const registry = new CapabilityRegistry();
    const size = statSync(original()).size;
    const storage = join(root, 'no-room');
    const failingWith = (code: string): DocumentService =>
      newService(registry, {
        documentBytesCeiling: 1,
        checkpointDirectory: storage,
        // A PARTIAL COPY first, as a disk that fills mid-copy leaves one, so the clean-up is what removes it.
        copyImage: (_from, to) => {
          writeFileSync(to, 'part of a document');
          return Promise.reject(Object.assign(new Error(`${code}: no room, copyfile '${to}'`), { code }));
        },
      });

    for (const code of ['ENOSPC', 'EDQUOT']) {
      const outcome = await failingWith(code).open(registry.mint(original()));
      expect(outcome.kind).toBe('at-capacity');
      if (outcome.kind !== 'at-capacity') throw new Error('narrowing');
      expect(outcome.wouldHold).toBe(size);
      // THE PARTIAL COPY AND ITS DIRECTORY ARE GONE: the root the service made is all that is left.
      expect(readdirSync(storage)).toStrictEqual([]);
    }
    // A REFUSED SOURCE is the file's answer, as a refused read is.
    expect(await failingWith('EBUSY').open(registry.mint(original()))).toStrictEqual({ kind: 'busy' });
    // CONTROL: any other failure is a FAULT, never dressed up as a full disk.
    await expect(failingWith('EIO').open(registry.mint(original()))).rejects.toThrow(/EIO/u);
    expect(readdirSync(storage)).toStrictEqual([]);
  });

  it('a file ANOTHER PROGRAM HOLDS is answered busy, and one this account may not read denied, with nothing held (7a)', async () => {
    // THE FILE IS ON DISK, so only the read's refusal can make these outcomes: a service that ignored the read's error
    // code would throw, and one that read the disk its own way would open the file.
    const refusedWith = async (code: string): Promise<unknown> => {
      const registry = new CapabilityRegistry();
      const service = newService(registry, {
        readBytes: () => Promise.reject(Object.assign(new Error(`${code}: refused, open '${original()}'`), { code })),
      });
      const outcome = await service.open(registry.mint(original()));
      expect(service.residentDocumentBytes()).toBe(0);
      return outcome;
    };
    expect(await refusedWith('EBUSY')).toStrictEqual({ kind: 'busy' });
    // `EPERM` IS WINDOWS' ACCESS DENIED, as libuv maps it, and `EACCES` the same refusal elsewhere.
    expect(await refusedWith('EPERM')).toStrictEqual({ kind: 'denied' });
    expect(await refusedWith('EACCES')).toStrictEqual({ kind: 'denied' });
  });

  it('CONTROL: a read that fails for any other reason is a FAULT, never dressed up as the file’s answer', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry, {
      readBytes: () => Promise.reject(Object.assign(new Error('EIO: i/o error'), { code: 'EIO' })),
    });
    await expect(service.open(registry.mint(original()))).rejects.toThrow(/EIO/u);
  });

  it('ASKS THE FILE whether it can be saved over, at its own path and at every call, keeping nothing (7b)', async () => {
    const registry = new CapabilityRegistry();
    const asked: string[] = [];
    const answers = ['read-only', 'writable'] as const;
    const service = newService(registry, {
      probeAccess: (path) => {
        asked.push(path);
        return Promise.resolve(answers[asked.length - 1] ?? 'absent');
      },
    });
    const opened = await service.open(registry.mint(original()));
    if (opened.kind !== 'opened') throw new Error(`expected opened, got ${opened.kind}`);

    // TWO ANSWERS, because the answer changes under a document — a person clears the read-only box — and one kept from
    // the first ask would say the old thing for ever.
    expect(await service.fileAccess(opened.docId)).toBe('read-only');
    expect(await service.fileAccess(opened.docId)).toBe('writable');
    expect(asked).toStrictEqual([original(), original()]);
  });

  it('WHICH FILE IS NEWER is answered from each document’s own last-write time, either way round (8a, F-C3)', async () => {
    const older = join(root, 'older.pdf');
    const newer = join(root, 'newer.pdf');
    writeFileSync(older, 'the first version\n');
    writeFileSync(newer, 'the second version\n');
    utimesSync(older, new Date(1_700_000_000_000), new Date(1_700_000_000_000));
    utimesSync(newer, new Date(1_700_000_600_000), new Date(1_700_000_600_000));
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const a = await service.open(registry.mint(older));
    const b = await service.open(registry.mint(newer));
    if (a.kind !== 'opened' || b.kind !== 'opened') throw new Error('fixture did not open');

    // BOTH ORDERS, so the answer follows the files and not the argument positions.
    expect([service.newerOf(a.docId, b.docId), service.newerOf(b.docId, a.docId)]).toStrictEqual(['second', 'first']);
    // CONTROL: one document against itself is neither.
    expect(service.newerOf(a.docId, a.docId)).toBe('neither');
    expect(() => service.newerOf(a.docId, asDocId('doc-never-opened'))).toThrow(DocumentNotOpenError);
  });

  it('a file WRITTEN ELSEWHERE is one whose size or write time moved, and a save of this document’s own is not one', async () => {
    let now: FileIdentity | null = identity();
    const registry = new CapabilityRegistry();
    const service = newService(registry, { readIdentity: () => Promise.resolve(now) });
    const docId = mustOpen(await service.open(registry.mint(original())));
    const asked = async (next: FileIdentity | null): Promise<boolean> => {
      now = next;
      return service.fileWrittenElsewhere(docId);
    };
    expect(await asked(identity())).toBe(false);
    expect(await asked(identity({ size: 2049 }))).toBe(true);
    expect(await asked(identity({ modifiedMs: 1_700_000_000_001 }))).toBe(true);
    // CONTROLS: a permission or a name moved, which is what the save's own check refuses over; and a file gone.
    expect(await asked(identity({ changedMs: 1_700_000_000_999 }))).toBe(false);
    expect(await asked(null)).toBe(false);
    // OUR OWN SAVE is the file as this document left it.
    now = identity({ size: 4096, modifiedMs: 1_700_000_005_000 });
    await service.run(docId, (context) => context.markSaved(SAVE_WRITER_FOR_TEST));
    expect(await service.fileWrittenElsewhere(docId)).toBe(false);
    await expect(service.fileWrittenElsewhere(asDocId('doc-never-opened'))).rejects.toBeInstanceOf(DocumentNotOpenError);
  });

  it('a document that is not open has no file to ask about', async () => {
    const service = newService(new CapabilityRegistry());
    await expect(service.fileAccess(asDocId('doc-never-opened'))).rejects.toBeInstanceOf(DocumentNotOpenError);
  });

  it('THE DEFAULT PROBE opens the file for writing and writes nothing: writable, absent, and a fault for anything else', async () => {
    // ITS OWN FILE, because the case deletes it and puts a folder where it was.
    const probed = join(root, 'probed.pdf');
    writeFileSync(probed, 'document bytes\n');
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const opened = await service.open(registry.mint(probed));
    if (opened.kind !== 'opened') throw new Error(`expected opened, got ${opened.kind}`);
    const before = statSync(probed);

    expect(await service.fileAccess(opened.docId)).toBe('writable');
    // NOTHING WRITTEN: the open for writing leaves the bytes and the last-write time as they were.
    expect(readFileSync(probed, 'utf8')).toBe('document bytes\n');
    expect(statSync(probed).mtimeMs).toBe(before.mtimeMs);

    unlinkSync(probed);
    expect(await service.fileAccess(opened.docId)).toBe('absent');
  });

  it('a refused open for writing reads as the file’s state by libuv’s codes, and any other failure is a FAULT', () => {
    const refused = (code: string): unknown => accessOfRefusedOpen(Object.assign(new Error(code), { code }));
    // `EPERM` IS WINDOWS' read-only attribute and access denied alike, as libuv maps them; `EBUSY` its sharing
    // violation, a program holding the file against writers.
    expect(['EPERM', 'EACCES', 'EROFS', 'EBUSY', 'ENOENT'].map(refused)).toStrictEqual([
      'read-only',
      'read-only',
      'read-only',
      'held',
      'absent',
    ]);
    // CONTROL: a failure that is none of its answers is rethrown, never dressed up as the file's state.
    expect(() => refused('EIO')).toThrow(/EIO/u);
  });

  it('A SAVE NOT WRITTEN names its cause from the failure and the file — every cause from its own row (7b)', () => {
    const failed = (stage: AtomicWriteFailure['stage'], detail: string): AtomicWriteFailure => ({ stage, detail });
    const rows = [
      // THE FILE'S ACCESS DECIDES FIRST: on Windows a rename over a read-only file and over a held one are both
      // `EPERM`, so the failure alone would call the read-only file held.
      [failed('rename', 'EPERM'), 'read-only', 'read-only'],
      [failed('rename', 'EPERM'), 'held', 'held'],
      [failed('temp-write', 'ENOSPC'), 'writable', 'disk-full'],
      // REFUSED BEFORE THE RENAME is the folder's: the new contents go to a file beside the target first.
      [failed('temp-write', 'EACCES'), 'writable', 'folder-read-only'],
      [failed('backup', 'EPERM'), 'writable', 'folder-read-only'],
      // A RENAME REFUSED over a file that can be written is a program holding it against being replaced.
      [failed('rename', 'EPERM'), 'writable', 'held'],
      [failed('rename', 'EBUSY'), 'writable', 'held'],
      [failed('rename', 'EXDEV'), 'writable', 'unknown'],
      [failed('rename', 'ENOENT'), 'absent', 'unknown'],
    ] as const;
    for (const [failure, access, cause] of rows) expect([failure, access, saveWriteCause(failure, access)]).toStrictEqual([failure, access, cause]);
    // CONTROL: the rows separate every cause, so a resolver answering one constant fails four ways at least.
    expect(new Set(rows.map(([, , cause]) => cause)).size).toBe(5);
  });

  it('admits a document that exactly fills the ceiling', async () => {
    const registry = new CapabilityRegistry();
    const size = statSync(original()).size;
    const service = newService(registry, { documentBytesCeiling: size });

    const outcome = await service.open(registry.mint(original()));

    // CONTROL for the file-held cases above. A ceiling check written with the
    // comparison inverted, or one that sends everything to a file, holds this
    // one in a file too — and "large documents go to a file" and "every
    // document does" would be the same observation.
    expect(outcome.kind).toBe('opened');
    expect(service.residentDocumentBytes()).toBe(size);
  });

  // A CHECKPOINT IS A FILE (ADR-0121), so the memory figure `open` compares against no longer carries one. JJ-2's
  // point — the first checkpoint put a 1.00× image over a 1.5× budget — was true of a checkpoint in memory, and
  // counting a file here would refuse a document the process has room for.
  it('holds no checkpoint in memory, because a checkpoint is a file', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));

    const imageOnly = service.residentDocumentBytes();
    await service.run(docId, (context) => {
      context.commandLog(COMMAND_WRITER_FOR_TEST).record(terminalEntry(4096));
      return Promise.resolve();
    });

    expect(service.residentDocumentBytes()).toBe(imageOnly);
  });

  // THE DISK IS STILL BOUNDED BY THE CEILING: retention sheds against every image plus every OTHER document's
  // checkpoints. What separates it is the second document — a target that forgot the others' disk bytes would
  // keep this one's checkpoint, and so would a target that counted nothing.
  it('sheds a checkpoint when another document’s checkpoints fill the ceiling', async () => {
    const registry = new CapabilityRegistry();
    const images = statSync(original()).size + statSync(other()).size;
    const trimmedAt = async (ceiling: number): Promise<number> => {
      const service = newService(registry, { documentBytesCeiling: ceiling });
      const first = mustOpen(await service.open(registry.mint(original())));
      const second = mustOpen(await service.open(registry.mint(other())));
      await service.run(first, (context) => {
        context.commandLog(COMMAND_WRITER_FOR_TEST).record(terminalEntry(4096));
        return Promise.resolve();
      });
      const { value } = await service.run(second, (context) => {
        const log = context.commandLog(COMMAND_WRITER_FOR_TEST);
        log.record(terminalEntry(1));
        // The bus's order: the image includes the entry before retention runs, which never sheds past it (ADR-0115).
        log.imageIsCurrent();
        return Promise.resolve(context.enforceRetention(COMMAND_WRITER_FOR_TEST).droppedBytes);
      });
      await service.close(first);
      await service.close(second);
      return value;
    };

    expect(await trimmedAt(images + 4096)).toBe(1);
    // CONTROL: one byte more and both fit, so nothing is shed.
    expect(await trimmedAt(images + 4097)).toBe(0);
  });

  it('refuses a reader that returns a view it does not own', async () => {
    const registry = new CapabilityRegistry();
    const backing = new Uint8Array(1024);
    const service = newService(registry, {
      // The dangerous shape: a small view retaining a large allocation.
      readBytes: () => Promise.resolve(backing.subarray(0, 8)),
    });

    await expect(service.open(registry.mint(original()))).rejects.toThrow(
      /returned a VIEW rather than a buffer it owns/,
    );
  });

  it('CONTROL: an exactly-owned buffer is accepted, and so is the real reader', async () => {
    const owned = new CapabilityRegistry();
    const exact = newService(owned, { readBytes: () => Promise.resolve(new Uint8Array(8)) });
    expect((await exact.open(owned.mint(original()))).kind).toBe('opened');

    // And the DEFAULT reader satisfies it, which is the half that matters: a
    // requirement the production path cannot meet is a requirement that gets
    // relaxed. Measured — Node's readFile allocates exactly, no pool slice.
    const real = new CapabilityRegistry();
    expect((await newService(real).open(real.mint(original()))).kind).toBe('opened');
  });

  it('refuses to be constructed without a ceiling at run time as well as at compile time', () => {
    // The type makes the option required, which stops every caller inside this
    // repository. It does not stop a JavaScript caller, and it does not stop
    // `undefined` arriving from a config read — which is exactly how a bound
    // becomes unbounded without anyone deciding to remove it.
    expect(
      () =>
        new DocumentService(new CapabilityRegistry(), {
          documentBytesCeiling: Number.NaN,
          checkpointDirectory: checkpointRoot(),
        }),
    ).toThrow(/finite, non-negative/);
  });
});

/**
 * The supervisor's capability, stubbed for the same reason
 * {@link COMMAND_WRITER_FOR_TEST} is: this is a `DocumentService` test, so the
 * token is a collaborator's capability being stubbed rather than a guard being
 * bypassed. Its only production mint is module-private to
 * `apps/desktop/src/engineSessions.ts`.
 */
const SUPERVISOR_FOR_TEST = 'engine-supervisor' as EngineSupervisor;

describe('writeCanonicalImage', () => {
  /**
   * THE LOAD-BEARING PROPERTY, and it is about what the caller does NOT get.
   *
   * The method exists instead of an accessor, so the case that matters asserts
   * the destination received exactly the record's bytes while the return value
   * is a **count**. A version that handed the buffer back would satisfy any
   * assertion about content and would reintroduce the second reference the
   * whole shape exists to prevent.
   */
  it('writes the record’s bytes to the destination and returns only a count', async () => {
    const capabilities = new CapabilityRegistry();
    const bytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7]);
    /** @type {[string, Uint8Array][]} */
    const written: { destination: string; bytes: Uint8Array }[] = [];
    const documents = newService(capabilities, {
      readIdentity: () => Promise.resolve(identity()),
      readBytes: () => Promise.resolve(bytes),
      writeBytes: (destination, given) => {
        written.push({ destination, bytes: given });
        return Promise.resolve();
      },
    });

    const opened = await documents.open(capabilities.mint(original()));
    if (opened.kind !== 'opened') throw new Error(`expected opened, got ${opened.kind}`);

    const count = await documents.writeCanonicalImage(
      SUPERVISOR_FOR_TEST,
      opened.docId,
      'C:\\granted\\in-abc\\image',
    );

    expect(count).toBe(7);
    expect(written).toHaveLength(1);
    expect(written[0]?.destination).toBe('C:\\granted\\in-abc\\image');
    // THE SAME BUFFER, not a copy of it. `toBe` rather than `toEqual`, because
    // an implementation that copied on the way out would put a second full
    // image in main for the duration of the write — 1.00x becoming 2.00x
    // against a 1.5x ceiling, which is the number this method's shape exists
    // to protect.
    expect(written[0]?.bytes).toBe(bytes);
  });

  /**
   * THE RESIDENT TOTAL DOES NOT MOVE. The control for the case above, and the
   * one that would catch a copy the identity check above could not — a writer
   * that copied *before* pushing would still fail `toBe`, but an implementation
   * that retained a slice somewhere else would not, and this reads the number
   * the ceiling is actually compared against.
   */
  it('does not change what the service holds', async () => {
    const capabilities = new CapabilityRegistry();
    const bytes = new Uint8Array(4096);
    const documents = newService(capabilities, {
      readIdentity: () => Promise.resolve(identity()),
      readBytes: () => Promise.resolve(bytes),
      writeBytes: () => Promise.resolve(),
    });

    const opened = await documents.open(capabilities.mint(original()));
    if (opened.kind !== 'opened') throw new Error(`expected opened, got ${opened.kind}`);
    const before = documents.residentDocumentBytes();

    await documents.writeCanonicalImage(SUPERVISOR_FOR_TEST, opened.docId, 'anywhere');

    expect(documents.residentDocumentBytes()).toBe(before);
    expect(before).toBe(4096);
  });

  /**
   * GET-OR-MISS, like every other per-document operation. A supervisor opening
   * a session for a document that closed underneath it is racing a teardown,
   * and writing the image of a document nobody has open would leave a copy in a
   * directory whose removal is keyed to a session that will never exist.
   */
  it('refuses a document that is not open, having written nothing', async () => {
    const capabilities = new CapabilityRegistry();
    let writes = 0;
    const documents = newService(capabilities, {
      readIdentity: () => Promise.resolve(identity()),
      readBytes: () => Promise.resolve(new Uint8Array(8)),
      writeBytes: () => {
        writes += 1;
        return Promise.resolve();
      },
    });

    await expect(
      documents.writeCanonicalImage(SUPERVISOR_FOR_TEST, asDocId('deadbeef'.repeat(8)), 'nowhere'),
    ).rejects.toThrow(DocumentNotOpenError);
    expect(writes).toBe(0);
  });

  /**
   * AND AFTER A CLOSE, which is the reachable version of the case above. The
   * one before it uses a `DocId` that never existed; this one uses a real
   * document's, after teardown — the ordering a supervisor actually races.
   */
  it('refuses after the document has been closed', async () => {
    const capabilities = new CapabilityRegistry();
    const documents = newService(capabilities, {
      readIdentity: () => Promise.resolve(identity()),
      readBytes: () => Promise.resolve(new Uint8Array(8)),
      writeBytes: () => Promise.resolve(),
    });

    const opened = await documents.open(capabilities.mint(original()));
    if (opened.kind !== 'opened') throw new Error(`expected opened, got ${opened.kind}`);
    await documents.close(opened.docId);

    await expect(
      documents.writeCanonicalImage(SUPERVISOR_FOR_TEST, opened.docId, 'nowhere'),
    ).rejects.toThrow(DocumentNotOpenError);
  });
});

/**
 * THE IMAGE A PDFium READ IS HANDED ([ADR-0047](../../../docs/DECISIONS/0047-an-in-place-text-edit-is-a-byte-image-command.md)'s
 * correction of 2026-10-20, R11): the canonical image while the log says it holds every applied entry, and `null` — so
 * the read serialises the session — once an applied entry is past it.
 */
describe('writeCurrentImage', () => {
  it('writes the image while it is current, and answers null once an applied entry is past it — writing nothing', async () => {
    const capabilities = new CapabilityRegistry();
    const bytes = new Uint8Array([1, 2, 3, 4, 5]);
    const written: string[] = [];
    const documents = newService(capabilities, {
      readIdentity: () => Promise.resolve(identity()),
      readBytes: () => Promise.resolve(bytes),
      writeBytes: (destination) => {
        written.push(destination);
        return Promise.resolve();
      },
    });
    const opened = await documents.open(capabilities.mint(original()));
    if (opened.kind !== 'opened') throw new Error(`expected opened, got ${opened.kind}`);

    // CURRENT: the image as opened, and nothing applied.
    expect(await documents.writeCurrentImage(SUPERVISOR_FOR_TEST, opened.docId, 'before')).toBe(5);

    // A VIEW-MODEL COMMAND recorded, which the bus does not refresh the image for: the image is now behind.
    await documents.run(opened.docId, (context) => {
      context.commandLog(COMMAND_WRITER_FOR_TEST).record({
        kind: 'invertible',
        command: { kind: 'rotatePages', pages: [0], quarterTurns: 1 },
        inverse: [{ page: 0, prior: { present: false } }],
        read: undefined,
      });
      return Promise.resolve();
    });
    expect(await documents.writeCurrentImage(SUPERVISOR_FOR_TEST, opened.docId, 'behind')).toBeNull();

    // CURRENT AGAIN once the bus says the image holds it, as it does after replacing the image.
    await documents.run(opened.docId, (context) => {
      context.commandLog(COMMAND_WRITER_FOR_TEST).imageIsCurrent();
      return Promise.resolve();
    });
    expect(await documents.writeCurrentImage(SUPERVISOR_FOR_TEST, opened.docId, 'after')).toBe(5);

    // THE BEHIND CASE WROTE NOTHING: a read handed a stale image would ask about a document that is not the one shown.
    expect(written).toStrictEqual(['before', 'after']);
  });
});

/**
 * CHECKPOINTS AS FILES ([ADR-0121](../../../docs/DECISIONS/0121-main-never-holds-two-images.md)): stored in a
 * document's own directory, deleted when the log lets go of them, removed at close, swept at start.
 *
 * Every case reads the DISK, because what the decision changed is where the bytes are; a case that read the log
 * would pass for a service that kept its files for ever.
 */
describe('checkpoint files', () => {
  /** A terminal entry for a checkpoint the service stored. */
  function storedEntry(file: { readonly path: string; readonly byteLength: number }): LogEntry {
    return {
      kind: 'terminal',
      command: { kind: 'rotatePages', pages: [0], quarterTurns: 1 },
      checkpoint: file as Checkpoint,
      reason: 'a stored checkpoint',
      read: undefined,
      result: null,
    };
  }

  const writing =
    (content: string) =>
    (destination: string): Promise<number> => {
      writeFileSync(destination, content);
      return Promise.resolve(Buffer.byteLength(content));
    };

  it('stores one in a fresh hex directory under the root, holding what the writer wrote', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));

    const { value: file } = await service.run(docId, async (context) => {
      const stored = await context.storeCheckpoint(COMMAND_WRITER_FOR_TEST, writing('checkpoint bytes'));
      context.commandLog(COMMAND_WRITER_FOR_TEST).record(storedEntry(stored));
      return stored;
    });

    expect(file.byteLength).toBe(16);
    expect(readFileSync(file.path, 'utf8')).toBe('checkpoint bytes');
    expect(dirname(dirname(file.path))).toBe(checkpointRoot());
    expect(basename(dirname(file.path))).toMatch(/^[0-9a-f]{64}$/);
    await service.close(docId);
  });

  // CONTROL for the count: a writer whose answer disagrees with the file is refused, and the file it left goes with
  // the lane entry rather than staying where nothing knows about it.
  it('refuses a writer whose count disagrees with the file, and deletes what it wrote', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));
    let path = '';

    await expect(
      service.run(docId, (context) =>
        context.storeCheckpoint(COMMAND_WRITER_FOR_TEST, async (destination) => {
          path = destination;
          return (await writing('short')(destination)) + 1;
        }),
      ),
    ).rejects.toThrow(/answered 6 bytes and 5 are on disk/);
    expect(existsSync(path)).toBe(false);
    await service.close(docId);
  });

  it('deletes a stored checkpoint the log does not hold, after the lane entry', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));

    const { value } = await service.run(docId, async (context) => {
      const kept = await context.storeCheckpoint(COMMAND_WRITER_FOR_TEST, writing('kept'));
      const dropped = await context.storeCheckpoint(COMMAND_WRITER_FOR_TEST, writing('dropped'));
      context.commandLog(COMMAND_WRITER_FOR_TEST).record(storedEntry(kept));
      return { kept: kept.path, dropped: dropped.path };
    });

    expect(existsSync(value.dropped)).toBe(false);
    // CONTROL: the one the log holds stays, so this is not a service deleting everything it stored.
    expect(existsSync(value.kept)).toBe(true);
    await service.close(docId);
  });

  it('keeps and counts a checkpoint the cursor has stepped back over, because a redo needs it', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));

    const first = await service.run(docId, async (context) => {
      const held = await context.storeCheckpoint(COMMAND_WRITER_FOR_TEST, writing('the redo tail'));
      context.commandLog(COMMAND_WRITER_FOR_TEST).record(storedEntry(held));
      return held;
    });
    const second = await service.run(docId, async (context) => {
      const log = context.commandLog(COMMAND_WRITER_FOR_TEST);
      expect(log.undo()).toBeDefined();
      // A SWEEP IS PROVOKED IN THIS SAME ENTRY, so the redo tail is asked about rather than left alone.
      const stray = await context.storeCheckpoint(COMMAND_WRITER_FOR_TEST, writing('stray'));
      return { stray: stray.path, retained: log.retainedBytes() };
    });

    expect(existsSync(first.value.path)).toBe(true);
    expect(second.value.retained).toBe(first.value.byteLength);
    // CONTROL: the sweep ran, so the tail surviving it was a decision and not a sweep that never happened.
    expect(existsSync(second.value.stray)).toBe(false);
    await service.close(docId);
  });

  it('deletes a checkpoint the retention rule trimmed', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry, { documentBytesCeiling: statSync(original()).size });
    const docId = mustOpen(await service.open(registry.mint(original())));

    const { value: path } = await service.run(docId, async (context) => {
      const stored = await context.storeCheckpoint(COMMAND_WRITER_FOR_TEST, writing('over the ceiling'));
      const log = context.commandLog(COMMAND_WRITER_FOR_TEST);
      log.record(storedEntry(stored));
      log.imageIsCurrent();
      expect(context.enforceRetention(COMMAND_WRITER_FOR_TEST).droppedBytes).toBe(16);
      return stored.path;
    });

    expect(existsSync(path)).toBe(false);
    await service.close(docId);
  });

  it('restores by copying the file, and keeps the checkpoint for a redo', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));
    const destination = join(root, 'restored.pdf');

    const { value } = await service.run(docId, async (context) => {
      const stored = await context.storeCheckpoint(COMMAND_WRITER_FOR_TEST, writing('the earlier document'));
      context.commandLog(COMMAND_WRITER_FOR_TEST).record(storedEntry(stored));
      const written = await context.writeCheckpoint(COMMAND_WRITER_FOR_TEST, stored as Checkpoint, destination);
      return { written, path: stored.path };
    });

    expect(value.written).toBe(20);
    expect(readFileSync(destination, 'utf8')).toBe('the earlier document');
    expect(existsSync(value.path)).toBe(true);
    await service.close(docId);
  });

  it('removes the document’s directory at close', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));

    const { value: path } = await service.run(docId, async (context) => {
      const stored = await context.storeCheckpoint(COMMAND_WRITER_FOR_TEST, writing('held'));
      context.commandLog(COMMAND_WRITER_FOR_TEST).record(storedEntry(stored));
      return stored.path;
    });
    expect(existsSync(path)).toBe(true);

    await service.close(docId);

    expect(existsSync(dirname(path))).toBe(false);
  });

  it('sweeps the directories a service composes, and nothing else', () => {
    const swept = join(root, 'sweep');
    const leftover = join(swept, 'ab'.repeat(32));
    mkdirSync(leftover, { recursive: true });
    writeFileSync(join(leftover, '1.pdf'), 'a crash left this');
    // CONTROLS: a directory whose name a service never composes, and a FILE with a composed name.
    mkdirSync(join(swept, 'not-a-checkpoint'));
    writeFileSync(join(swept, 'cd'.repeat(32)), 'a file');

    expect(sweepCheckpointDirectories(swept)).toBe(1);
    expect(readdirSync(swept).sort()).toStrictEqual(['cd'.repeat(32), 'not-a-checkpoint']);
    expect(sweepCheckpointDirectories(join(root, 'never-made'))).toBe(0);
  });
});

/**
 * A NEW IMAGE FROM A FILE ([ADR-0121](../../../docs/DECISIONS/0121-main-never-holds-two-images.md) Decision 2): the
 * old image is let go before the new one is read, and ranges are served from the file in between.
 *
 * The moment that matters is INSIDE the read-back, so the cases observe it through the service's own reader: it is
 * the one call made while the new image is being read into memory.
 */
describe('replacing the image from a file', () => {
  const OLD = new TextEncoder().encode('the old image, as opened');
  const NEW = new TextEncoder().encode('the new image, longer than the old one was');

  /** A service holding `OLD`, whose reader runs `during` when it reads anything but the opened file. */
  async function holding(during: (service: DocumentService, docId: DocId) => void = () => undefined): Promise<{
    service: DocumentService;
    docId: DocId;
  }> {
    const registry = new CapabilityRegistry();
    // FILLED ONCE OPEN: the reader is built before the service it reads for, and runs `during` only afterwards.
    const at: { docId?: DocId } = {};
    const service = newService(registry, {
      readIdentity: () => Promise.resolve(identity()),
      readBytes: (path) => {
        if (at.docId === undefined) return Promise.resolve(new Uint8Array(OLD));
        during(service, at.docId);
        return Promise.resolve(new Uint8Array(readFileSync(path)));
      },
    });
    const docId = mustOpen(await service.open(registry.mint(original())));
    at.docId = docId;
    return { service, docId };
  }

  const fillWith =
    (bytes: Uint8Array) =>
    (destination: string): Promise<number> => {
      writeFileSync(destination, bytes);
      return Promise.resolve(bytes.byteLength);
    };

  it('holds nothing else while the new image is read, and serves ranges from the file meanwhile', async () => {
    const seen: { resident: number; atOld: string; atNew: string }[] = [];
    const { service, docId } = await holding((during, id) => {
      const read = (version: number): string => {
        const answer = during.readRange(RANGE_READER_FOR_TEST, id, asDocVersion(version), 4, 7);
        return answer.kind === 'bytes'
          ? new TextDecoder().decode(answer.bytes)
          : `${answer.kind} ${String(answer.version)} ${String(answer.byteLength)}`;
      };
      seen.push({ resident: during.residentDocumentBytes(), atOld: read(1), atNew: read(2) });
    });

    const { value } = await service.run(docId, (context) =>
      context.replaceCanonicalImageFrom(COMMAND_WRITER_FOR_TEST, fillWith(NEW)),
    );

    // THE POINT: during the read the old buffer is gone (0 held) and a range at the NEW version is the new image's,
    // from its file. A service that read before swapping would report the old image's length here and answer `old`.
    //
    // AND A RANGE AT THE OLD VERSION IS STALE, naming the new version and length (CR-DOC-01): the version moves with
    // the swap. Until 2026-10-04 this case asked at version 1 and expected the new bytes, which was the defect: a
    // renderer bound to the old document read the new one's bytes at the old one's offsets.
    expect(seen).toStrictEqual([{ resident: 0, atOld: `stale 2 ${String(NEW.byteLength)}`, atNew: 'new' }]);
    expect(value).toBe(NEW.byteLength);
    expect(service.residentDocumentBytes()).toBe(NEW.byteLength);
    const after = service.readRange(RANGE_READER_FOR_TEST, docId, asDocVersion(2), 0, NEW.byteLength);
    expect(after.kind === 'bytes' ? new TextDecoder().decode(after.bytes) : after.kind).toBe(
      new TextDecoder().decode(NEW),
    );
    await service.close(docId);
  });

  it('a command that replaces its image ends at ONE new version, the one ranges moved to at the swap (CR-DOC-01)', async () => {
    // THE OTHER HALF of the window: after the replacement returns, the bus still awaits the log and the refresh before
    // it bumps. A range at the old version there is stale too, and the bump that ends the command reports the version
    // the swap already moved to, so the renderer is told one version, never two.
    const { service, docId } = await holding();
    const { value } = await service.run(docId, async (context) => {
      await context.replaceCanonicalImageFrom(COMMAND_WRITER_FOR_TEST, fillWith(NEW));
      const between = service.readRange(RANGE_READER_FOR_TEST, docId, asDocVersion(1), 0, 3);
      return { between: between.kind, bumped: context.bumpVersion(COMMAND_WRITER_FOR_TEST) };
    });
    expect(value).toStrictEqual({ between: 'stale', bumped: asDocVersion(2) });

    // CONTROL: an entry that replaces nothing still moves the version once when it bumps.
    const { value: plain } = await service.run(docId, (context) =>
      Promise.resolve(context.bumpVersion(COMMAND_WRITER_FOR_TEST)),
    );
    expect(plain).toBe(asDocVersion(3));
    await service.close(docId);
  });

  it('removes the image file once it is in memory', async () => {
    const { service, docId } = await holding();
    let path = '';
    await service.run(docId, (context) =>
      context.replaceCanonicalImageFrom(COMMAND_WRITER_FOR_TEST, (destination) => {
        path = destination;
        return fillWith(NEW)(destination);
      }),
    );
    expect(path).not.toBe('');
    expect(existsSync(path)).toBe(false);
    await service.close(docId);
  });

  it('KEEPS SERVING FROM THE FILE a new image past the ceiling, and reads one that fits into memory (ADR-0165)', async () => {
    const registry = new CapabilityRegistry();
    const size = statSync(original()).size;
    const service = newService(registry, { documentBytesCeiling: size });
    const docId = mustOpen(await service.open(registry.mint(original())));
    expect(service.residentDocumentBytes()).toBe(size);

    const replaceWith = async (bytes: Uint8Array): Promise<{ path: string; version: DocVersion }> => {
      let path = '';
      const { value: version } = await service.run(docId, async (context) => {
        await context.replaceCanonicalImageFrom(COMMAND_WRITER_FOR_TEST, (destination) => {
          path = destination;
          return fillWith(bytes)(destination);
        });
        // The version the swap moved to, as a command's own bump reports it.
        return context.bumpVersion(COMMAND_WRITER_FOR_TEST);
      });
      return { path, version };
    };
    const rangeAt = (version: DocVersion, byteLength: number): string => {
      const answer = service.readRange(RANGE_READER_FOR_TEST, docId, version, 0, byteLength);
      return answer.kind === 'bytes' ? new TextDecoder().decode(answer.bytes) : answer.kind;
    };

    // ONE BYTE PAST THE CEILING: the read that would follow the swap is not made, and the file stays the image.
    const larger = new TextEncoder().encode('x'.repeat(size + 1));
    const kept = await replaceWith(larger);
    expect(service.residentDocumentBytes()).toBe(0);
    expect(existsSync(kept.path)).toBe(true);
    expect(rangeAt(kept.version, larger.byteLength)).toBe('x'.repeat(size + 1));

    // CONTROL in the same document: an image that fits is read into memory and the file it came from is removed, so
    // a rule that kept every replacement in a file fails here, and one that read every one fails above.
    const smaller = new TextEncoder().encode('a small image');
    const read = await replaceWith(smaller);
    expect(service.residentDocumentBytes()).toBe(smaller.byteLength);
    expect([existsSync(kept.path), existsSync(read.path)]).toStrictEqual([false, false]);
    expect(rangeAt(read.version, smaller.byteLength)).toBe('a small image');
    await service.close(docId);
  });

  // CONTROL for the count, and for "a failed fill changes nothing": the old image is still the one served.
  it('refuses a fill whose count disagrees with the file, and keeps the old image', async () => {
    const { service, docId } = await holding();
    let path = '';
    await expect(
      service.run(docId, (context) =>
        context.replaceCanonicalImageFrom(COMMAND_WRITER_FOR_TEST, async (destination) => {
          path = destination;
          return (await fillWith(NEW)(destination)) + 1;
        }),
      ),
    ).rejects.toThrow(/not made this document's image/);
    expect(existsSync(path)).toBe(false);
    expect(service.residentDocumentBytes()).toBe(OLD.byteLength);
    await service.close(docId);
  });

  // RELEASED, NOT DROPPED: a dropped buffer stays allocated until a collection, and the new image read meanwhile
  // overlaps it — measured as 2.00× during an undo. Detached is the observable that only a release produces.
  it('releases the replaced buffer at once, and not while a snapshot is still writing from it', async () => {
    const opened = new Uint8Array(OLD);
    let finishWrite: () => void = () => undefined;
    const registry = new CapabilityRegistry();
    let reads = 0;
    const service = newService(registry, {
      readIdentity: () => Promise.resolve(identity()),
      readBytes: (path) => {
        reads += 1;
        return Promise.resolve(reads === 1 ? opened : new Uint8Array(readFileSync(path)));
      },
      writeBytes: () =>
        new Promise((settle) => {
          finishWrite = settle;
        }),
    });
    const docId = mustOpen(await service.open(registry.mint(original())));

    // A SNAPSHOT IN FLIGHT from the opened image, then a replacement: the buffer must survive the write.
    const writing = service.writeCanonicalImage(SUPERVISOR_FOR_TEST, docId, join(root, 'in-flight.pdf'));
    await service.run(docId, (context) => context.replaceCanonicalImageFrom(COMMAND_WRITER_FOR_TEST, fillWith(NEW)));
    // CONTROL: not released under a write — a release that ignored the count would detach it here.
    expect(opened.buffer.detached).toBe(false);

    finishWrite();
    expect(await writing).toBe(OLD.byteLength);
    expect(opened.buffer.detached).toBe(true);
    await service.close(docId);
  });

  // A SNAPSHOT WRITTEN DURING THE READ copies from the file, and the file outlives the swap back until it finishes.
  it('lets a snapshot copy from the file while the image is read, and removes the file after both', async () => {
    const destination = join(root, 'snapshot-during-replace.pdf');
    let copied: Promise<number> | undefined;
    const { service, docId } = await holding((during, id) => {
      copied = during.writeCanonicalImage(SUPERVISOR_FOR_TEST, id, destination);
    });
    let path = '';
    await service.run(docId, (context) =>
      context.replaceCanonicalImageFrom(COMMAND_WRITER_FOR_TEST, (at) => {
        path = at;
        return fillWith(NEW)(at);
      }),
    );

    expect(await copied).toBe(NEW.byteLength);
    expect(readFileSync(destination, 'utf8')).toBe(new TextDecoder().decode(NEW));
    expect(existsSync(path)).toBe(false);
    await service.close(docId);
  });
});

describe('DocumentService.state, and a read that cannot move the version (ADR-0292)', () => {
  /** A promise and its resolver, holding a lane entry open on purpose. */
  function gate(): { promise: Promise<void>; release: () => void } {
    let release = (): void => undefined;
    const promise = new Promise<void>((resolve) => {
      release = resolve;
    });
    return { promise, release };
  }

  it('refuses each of the four mutators to a read entry', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));
    await expect(service.read(docId, (context) => Promise.resolve(context.bumpVersion(COMMAND_WRITER_FOR_TEST)))).rejects.toThrow(/only a write may/u);
    await expect(service.read(docId, (context) => context.markSaved(SAVE_WRITER_FOR_TEST))).rejects.toThrow(/only a write may/u);
    await expect(service.read(docId, (context) => context.replaceCanonicalImage(COMMAND_WRITER_FOR_TEST, new Uint8Array(4)))).rejects.toThrow(/only a write may/u);
    await expect(
      service.read(docId, (context) => context.replaceCanonicalImageFrom(COMMAND_WRITER_FOR_TEST, () => Promise.resolve(0))),
    ).rejects.toThrow(/only a write may/u);
    // NOTHING MOVED: still the version it opened at, and clean.
    expect(await service.state(docId, (state) => ({ version: state.version, dirty: state.isDirty() }))).toMatchObject({ value: { version: 1, dirty: false } });
    await service.close(docId);
  });

  it('CONTROL: a write entry still moves the version, and the question then reads it unsaved', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));
    const moved = await service.run(docId, (context) => Promise.resolve(context.bumpVersion(COMMAND_WRITER_FOR_TEST)));
    expect(moved.value).toBe(2);
    expect(await service.state(docId, (state) => state.isDirty())).toStrictEqual({ value: true, version: 2 });
    await service.close(docId);
  });

  it('answers whether a document is unsaved while a read is running, and after a running write', async () => {
    const registry = new CapabilityRegistry();
    const service = newService(registry);
    const docId = mustOpen(await service.open(registry.mint(original())));

    const reading = gate();
    const read = service.read(docId, () => reading.promise);
    await new Promise((resolve) => setTimeout(resolve, 0));
    // BESIDE THE READ, which has not ended.
    expect(await service.state(docId, (state) => state.isDirty())).toStrictEqual({ value: false, version: 1 });
    reading.release();
    await read;

    const writing = gate();
    const write = service.run(docId, async (context) => {
      await writing.promise;
      return context.bumpVersion(COMMAND_WRITER_FOR_TEST);
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    let answered = false;
    const asked = service.state(docId, (state) => state.isDirty()).then((value) => {
      answered = true;
      return value;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    // NEVER BESIDE A WRITE, whose stale answer would be clean.
    expect(answered).toBe(false);
    writing.release();
    await write;
    expect(await asked).toStrictEqual({ value: true, version: 2 });
    await service.close(docId);
  });
});
