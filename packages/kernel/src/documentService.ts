import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { closeSync, openSync, readSync, readdirSync, rmSync } from 'node:fs';
import { copyFile, mkdir, open, readFile, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import type { FileAccess, SaveWriteCause } from '@monstera/contract';
import {
  type Brand,
  type DocId,
  type DocVersion,
  type FileHandle,
  asDocId,
  asDocVersion,
} from '@monstera/shared';

import type { AtomicWriteFailure } from './atomicWrite.js';
import type { CapabilityRegistry } from './capabilityRegistry.js';
import {
  type Checkpoint,
  type CheckpointFile,
  CommandLog,
  type LogTrim,
  type ReadonlyCommandLog,
} from './commandLog.js';
import { type FileIdentity, isSameDocument, readFileIdentity } from './documentIdentity.js';
import { DocumentLane, type LaneEntryKind } from './documentLane.js';
// TYPE ONLY, and `import type` rather than an inline specifier: `engineSeam.ts`
// is types-plus-one-const, and the second spelling would emit
// `import {} from './engineSeam.js'` — a side-effect import (ADR-0026).
import type { ByteImage } from './engineSeam.js';
import { TOKEN_BYTES, type TokenBytesSource, cryptoBytes, mintToken } from './token.js';

/**
 * The registry of open documents: what is open, which file each one is, and
 * whether a write is about to land on a file some other document also owns.
 *
 * Main owns the document (invariant L1). The renderer holds a `DocId` and a
 * `DocVersion` and never a path, so this is the only place that knows which
 * file a document came from.
 *
 * ## The failure this class exists to prevent
 *
 * Two documents over one file means two command logs and two save pipelines,
 * and the second save silently discards the first's edits. That is data loss —
 * not a glitch — and it has two independent causes, each with its own
 * mechanism here:
 *
 * 1. **The same file opened twice under two names.** Closed by identity
 *    (`isSameDocument`) at open time. A second open returns the same `DocId`.
 * 2. **A file that becomes another document's file *after* both are open** —
 *    replaced, renamed, or hard-linked underneath us. No path-derived identity
 *    can cover this, so it is closed at the other end, by re-verifying against
 *    the actual file immediately before writing ({@link DocumentService.checkWriteTarget}).
 *
 * The second is not a backstop for the first. It is the mechanism that makes
 * the merge-only identity rule shippable ahead of the one filesystem shape
 * ADR-0009's correction could not measure: with it in place, a wrong identity
 * answer is a **caught error rather than a silent overwrite**.
 *
 * ## Two lanes, and the order between them is a rule
 *
 * There are two serial lanes here and they are not the same thing:
 *
 * - **`#indexLane`** is service-wide. It protects the open-document index
 *   itself, because `open` is check-then-insert across an `await`.
 * - **the per-document lane**, one per record, is ADR-0009 §7's: commands,
 *   queries, save and teardown for one `DocId` queue behind each other.
 *
 * **The only permitted direction is per-document lane → index lane.** Save runs
 * in a document's lane and calls {@link DocumentService.checkWriteTarget},
 * which enters the index lane; that is the sanctioned nesting.
 *
 * **Nothing may await a per-document lane from inside the index lane.** These
 * are promise chains with no reentrancy, so that direction self-deadlocks — the
 * index-lane entry waits for a document lane that cannot start until the index
 * lane frees. A service-wide `saveAll` or `closeAll` is the obvious future thing
 * that would do it, and a deadlock is the worst failure to ship because it is
 * silent.
 *
 * The rule is enforced rather than only written: {@link DocumentService.run}
 * refuses when it is called from inside the index lane's async context, so the
 * violation is a named error at the call site rather than a hang. A depth
 * counter was rejected for this — it cannot tell "called from inside the index
 * lane" from "called concurrently while an index-lane entry happens to be
 * mid-await", and a guard that rejects legitimate work is worse than the hazard.
 *
 * **Same-document reentry is refused for both `run` and `close`**, and it is the
 * worse hazard of the two kinds: a certain deadlock with no error and no stack.
 *
 * `close(A)` from inside `run(A)` is guarded despite having no call site today,
 * because of an **inversion the other guards do not have**. Every other refusal
 * here punishes the wrong shape. This one punishes the *careful* caller and
 * rewards the careless: `await close(A)` hangs while `void close(A)` behaves.
 * So the person who eventually meets it is someone whose fire-and-forget
 * version already worked, and a recorded hazard does not reach that person.
 * The flow that produces it is ordinary, not exotic —
 * `run(A, async () => { await save(); await close(A); })` is the obvious
 * implementation of close-with-unsaved-changes.
 *
 * It is refused with a **named error, not a conditional contract**. Making
 * `close`'s promise mean "teardown finished" everywhere except inside the lane,
 * where it would mean "teardown scheduled", is exactly the reasonable-looking
 * exception that gets cited later. The correct flow is available and simpler:
 * run the save in the lane, close outside it. Closing terminates the stream; it
 * is not an operation within it.
 *
 * ## One reentry hazard left OPEN, with the analysis rather than a guard
 *
 * **`run(A)` from inside `run(B)`.** Not a certain deadlock — the lanes are
 * independent, so it completes whenever B's work does not itself depend on A's.
 * It is a **lock-ordering hazard**: two documents' work each entering the
 * other's lane deadlocks the pair. Both forms fail the same way, so there is no
 * inversion to punish a careful caller, and there is no call site. The fix when
 * one arrives is a total order on `DocId`s acquired low-to-high, not a blanket
 * refusal — which is why the guard above is keyed on the `DocId` rather than on
 * "any nested run".
 */

/**
 * `DocVersion` starts at 1; 0 is reserved for "never" (ADR-0009 §5).
 *
 * **Nothing here can produce a 0, and `savedVersion` must never be seeded to
 * one.** §5 seeds `savedVersion` from the *initial* version, so an untouched
 * document is not dirty and closing it prompts nobody. Every document this
 * service opens comes from a file, so "never written" is unreachable through
 * any existing path.
 *
 * This comment previously justified the reservation by saying `savedVersion ===
 * 0` distinguishes a never-written document from one saved at its opening
 * version. That state does not exist, and the comment sits exactly where
 * someone seeding `savedVersion` looks — seeding to 0 on its authority would
 * make every freshly opened document dirty.
 *
 * The reservation is kept for the case that will exist: **File → New**, a
 * document with no file behind it, which cannot be opened here at all today
 * because a path with no file gets no identity.
 */
const FIRST_VERSION = 1;

/**
 * How many entries may be queued on one document's lane before work is refused.
 *
 * ADR-0009 §7 wants a runaway loop to surface as a busy failure rather than
 * unbounded growth. The value is chosen so a **proof can drive it without a
 * pathological loop** — a cap no test can reach is a vacuous check, and "set it
 * to 1000" is exactly that cap. 64 is also far above any legitimate depth: a
 * user producing 64 outstanding operations on one document is a stuck retry
 * loop, not a fast typist.
 */
const MAX_QUEUED = 64;

/**
 * Refusal because a document's lane is saturated.
 *
 * A distinct type rather than a message, because the correct response differs
 * from every other failure here: back off and retry, not surface an error to
 * the user. Errors cross boundaries structurally (`{name, message, stack,
 * cause}`), so the name is what survives the trip.
 */
export class DocumentBusyError extends Error {
  override readonly name = 'DocumentBusyError';

  constructor(docId: DocId, queued: number) {
    super(
      `Document lane is saturated: ${String(queued)} entries queued, limit ${String(MAX_QUEUED)}. ` +
        'Work is refused rather than queued, so a runaway loop surfaces as a busy failure ' +
        'instead of growing without bound. ' +
        `(document ${docId.slice(0, 8)}…)`,
    );
  }
}

/**
 * A read that named the version it is for, refused unrun because a write had replaced that version by the time it
 * started (ADR-0274 Decision 3). An ordinary race, not a defect: the asker reads again if it still wants the answer.
 */
export class StaleReadError extends Error {
  override readonly name = 'StaleReadError';

  constructor(docId: DocId, readonly named: DocVersion, readonly current: DocVersion) {
    super(
      `A read for version ${String(named)} of document ${docId.slice(0, 8)}… reached the lane at version ` +
        `${String(current)}, so its answer would describe a document already replaced; nothing ran.`,
    );
  }
}

/**
 * Refusal because the document is not in the index.
 *
 * A named type for the same reason {@link DocumentBusyError} is one, and the
 * argument is stronger here: this is the **ordinary** end of a document's life
 * seen from outside. A renderer holds a `DocId` and a command can be in flight
 * when the document closes, and §2's synchronous index removal is what turns
 * that race into a lookup miss rather than work landing in a torn-down document.
 * So the miss is expected, and the caller's correct response — report it as an
 * outcome, not as a defect — differs from every other throw here.
 *
 * **A plain `Error` forced the caller to match on message text**, which is the
 * shape that silently stops working when someone rewords a sentence. Everything
 * else this class throws is a genuine defect — lane-ordering violations, lane
 * reentry — and those stay plain `Error`s deliberately: the distinction a
 * boundary needs is *"is this a named outcome or a bug"*, and the type is now
 * what draws it.
 */
export class DocumentNotOpenError extends Error {
  override readonly name = 'DocumentNotOpenError';

  constructor(docId: DocId, attempted: string) {
    super(
      `Cannot ${attempted} for a document that is not open. Lookup is get-or-miss, never ` +
        'get-or-create: a lazily created record would run this work against a torn-down ' +
        `document. (document ${docId.slice(0, 8)}…)`,
    );
  }
}

/**
 * Proof that the holder is the `CommandBus` (rule B3).
 *
 * Declared here, beside the properties it guards, and **minted only inside
 * `commandBus.ts`** — that module-private line is what makes the bus the single
 * writer of record for the two properties ADR-0009 assigns it: the version
 * counter (§5) and the command log (§4).
 *
 * **Named for its holder, not for one of the properties.** B3 is about one
 * *component* being permitted to write, so a second token would say there are
 * two writers when there is one. It was `VersionWriter` for one commit, before
 * the log moved onto the record and needed the same guarantee.
 *
 * **What a brand buys, stated precisely rather than generously:** it does not
 * make forgery impossible — a cast produces one, here as for every brand in this
 * kernel. It makes writing **by accident** impossible, and it makes any
 * production code that tries **visible in a diff**. That is the whole difference
 * between a property with one writer and a property with a convention.
 *
 * A capability rather than a comment because the alternative was measured in
 * this project's own history: `bumpVersion` sat on the context reachable by any
 * lane entry, with the narrowing recorded as an intention in the ADR for three
 * commits. An intention is what a property has just before it acquires a second
 * writer.
 */
export type CommandWriter = Brand<'command-writer', 'CommandWriter'>;

/**
 * Proof that the holder is the engine session supervisor (rule B3).
 *
 * Declared here beside {@link CommandWriter} and for the same reason, and
 * **minted only inside the supervisor's module** — that module-private line is
 * what makes the supervisor the one component permitted to have this service
 * copy a canonical image out.
 *
 * ## Why a capability and not an accessor
 *
 * The question this answers is *what hands `record.bytes` to
 * `EngineWriter.open`*, and the tempting answer is a getter. It is the wrong
 * one: an accessor hands out a **reference**, and ADR-0021's own sentence is
 * that "a second copy anywhere in main is not a matter of taste" — measured, at
 * 2.00× of file size against a 1.5× ceiling. A getter makes the second
 * reference *discouraged*; this makes it **unrepresentable**, because nothing
 * ever receives the bytes.
 *
 * What crosses is a **destination**. The service writes; the caller says where.
 *
 * ## The B3 split, stated so two owners do not become two writers
 *
 * The supervisor owns the handed directory pair's **lifetime** — creating it,
 * and removing it on close. This service owns the **bytes**, and is the only
 * thing that can copy them out. Neither writes the other's concern, which is
 * what stops the pair having two owners and the image having two writers.
 *
 * As for `CommandWriter`, the brand does not make forgery impossible — a cast
 * produces one. It makes copying the image out **by accident** impossible, and
 * any production code that tries **visible in a diff**.
 */
export type EngineSupervisor = Brand<'engine-supervisor', 'EngineSupervisor'>;

/**
 * A file {@link DocumentContext.holdFile} keeps for one lane entry. Branded so the only way to name one is to have
 * been handed it — `writeHeld` cannot be pointed at an arbitrary path.
 */
export type HeldFile = Brand<{ readonly path: string; readonly byteLength: number }, 'HeldFile'>;

/**
 * Proof that the holder is the save pipeline (rule B3).
 *
 * The third of these, declared beside {@link CommandWriter} and
 * {@link EngineSupervisor} and minted the same way: one module-private line, in
 * `savePipeline.ts`. That line is what makes *"the file now holds this
 * version"* a claim the pipeline makes rather than one any lane entry can make.
 *
 * ## Why it was absent, and why that stopped being the right answer
 *
 * {@link DocumentContext.markSaved} carried no token until 2026-08-28, on the
 * stated grounds that a token with no minter is a method nobody can call. That
 * was correct while no pipeline existed and is not a general principle: the
 * narrowing was **deferred for want of a minter**, not rejected. The minter now
 * exists, so the parameter does.
 *
 * As for its two siblings, the brand does not make forgery impossible — a cast
 * produces one. It makes stamping a document saved **by accident** impossible,
 * and any production code that tries **visible in a diff**.
 */
export type SaveWriter = Brand<'save-writer', 'SaveWriter'>;

/**
 * Proof that the holder serves the renderer's byte-range reads (rule B3).
 *
 * The fourth of these, minted module-privately in `documentRanges.ts`.
 *
 * ## It receives bytes, and its three siblings exist so that nothing does
 *
 * {@link EngineSupervisor}'s whole argument is that an accessor hands out a
 * **reference** to the canonical image, so `writeCanonicalImage` takes a
 * destination instead and nothing ever receives the bytes. This one is the
 * exception and it is a narrow, stated one rather than a hole in that reasoning:
 *
 * - what it returns is a **copy of a bounded slice**, never the image. `subarray`
 *   would be a view onto the whole allocation — the exact defect
 *   `assertOwnsItsBuffer` exists for — so the slice is copied, and the copy's
 *   size is what the caller asked for and nothing else.
 * - the ask is bounded at the **boundary**, by the contract's own schema, before
 *   this is reached ([ADR-0031](../../../docs/DECISIONS/0031-the-renderer-reads-the-document-by-demand-paged-ranges.md)).
 *   So "the renderer asked for the whole document" is not a request this method
 *   has to refuse; it is a request that cannot be expressed.
 *
 * The brand does not make forgery impossible — a cast produces one. It makes
 * reading document bytes **by accident** impossible, and any production code
 * that tries **visible in a diff**.
 */
export type RangeReader = Brand<'range-reader', 'RangeReader'>;

/**
 * The answer to a byte-range read.
 *
 * `stale` is an **outcome, not a failure**. A transport is bound to one
 * `DocVersion` and a command may bump between its construction and its next
 * ask; the renderer's answer is to rebuild it, which is ordinary. It carries the
 * current version **and** the new length so that rebuilding costs no second
 * round trip.
 */
export type RangeOutcome =
  /**
   * `Uint8Array<ArrayBuffer>` rather than the default `ArrayBufferLike`, and it
   * is the type carrying the copy guarantee: a `SharedArrayBuffer`-backed view
   * is exactly the thing that would hand the renderer a window onto memory main
   * still owns.
   */
  | { readonly kind: 'bytes'; readonly bytes: Uint8Array<ArrayBuffer> }
  | {
      readonly kind: 'stale';
      readonly version: DocVersion;
      readonly byteLength: number;
    };

/**
 * Everything a lane entry is told about the document, **as of the moment it
 * actually runs**.
 *
 * The version is handed in rather than read, and that is the whole point
 * (ADR-0009 §7). A caller that read a version from a main-side field after an
 * await would stamp a result that executed at v3 with v4; the renderer's
 * staleness check then passes and it caches stale content as current. There is
 * no accessor for a document's current version, so that sentence cannot be
 * written.
 */
export interface DocumentContext {
  readonly docId: DocId;
  readonly path: string;
  /** The version the document is at **now**, which is what this work operates against. */
  readonly version: DocVersion;
  /**
   * Advances the document's version and returns the new value.
   *
   * ADR-0009 §5: monotonic, never reused, bumped by **every applied mutation
   * including undo and redo**, so a late async result stamped with an old
   * version is unambiguously stale. *Which* operations count as applied
   * mutations is the command log's to say; this is the only mechanism by which
   * a version can change, and it is reachable only from inside the lane, so a
   * bump cannot race a stamp.
   *
   * **Writer of record: the `CommandBus` (B3), and now by capability rather
   * than by intention.** The token is minted in one module-private line in
   * `commandBus.ts`, so a lane entry cannot bump without one — the same
   * mechanism `Checkpoint` uses to keep §4's *"never by a handler"* structural,
   * and the same one `MupdfSession` uses for provenance.
   *
   * The brand does not make forgery impossible; a cast could produce one, as it
   * could for any brand here. What it makes impossible is bumping **by
   * accident**, and forgery visible in a diff — which is the whole difference
   * between a property with one writer and a property with a convention.
   *
   * {@link markSaved} now carries {@link SaveWriter} for the same reason and by
   * the same mechanism. It deliberately kept no token while the save pipeline
   * did not exist, because a token with no minter is a method nobody can call —
   * a narrowing that reads as a decision and behaves as a deletion. The pipeline
   * exists and mints one, so the parameter is back.
   */
  bumpVersion(writer: CommandWriter): DocVersion;

  /**
   * Records that a command declaring `purpose: 'removal'` was applied — a redaction, Sanitize, a flatten, a protection
   * change — so the file on disk may hold what it removed until the next save
   * ([ADR-0139](../../../docs/DECISIONS/0139-a-removals-save-deletes-the-backups-monstera-made.md)).
   *
   * **The document's fact, not the engine session's.** The session carries a mark of its own for the one question
   * that is the engine's — whether its serialise collects (ADR-0045) — and a restore, an adopt or a host restart
   * builds a new session without it. The save asked that mark which save it was, and after any rebuild a redaction's
   * save backed up the unredacted file (the owner's review of 0.1.9.0). Here it lives on the record, which no rebuild
   * replaces.
   *
   * Guarded by {@link CommandWriter}: the bus is the one place that knows a command's declared purpose.
   */
  recordRemoval(writer: CommandWriter): void;

  /**
   * Whether a removal was recorded since the file was last written: what a save reads to keep no backup of the file
   * it replaces, and to delete the copies Monstera made. Cleared by {@link markSaved}, and by nothing else — an undo
   * does not clear it, because the file still holds what the person removed, and keeping no copy of that file is the
   * safe direction.
   */
  readonly removedSinceSave: boolean;

  /**
   * That the person agreed, for this open document, that an edit may break its signatures
   * ([ADR-0149](../../../docs/DECISIONS/0149-a-signature-is-appended-and-an-edit-that-breaks-one-is-asked-first.md)
   * Decision 6). Recorded by {@link agreeToBreakSignatures} when they answer *edit this document*; read by the edit
   * gate and by the save, so a removal's save does not ask the question a second time. It ends with the document: the
   * record is dropped at close, and nothing clears it before then.
   */
  readonly signaturesBreakAgreed: boolean;

  /** Records {@link signaturesBreakAgreed}. One-way for the life of the open document. */
  agreeToBreakSignatures(): void;

  /**
   * This document's command log (ADR-0009 §4), for the bus to record into.
   *
   * **Per document, and on the record rather than on the bus.** A log held by
   * an application-wide bus would be one log across every open document, so
   * undo on one would walk another's entries — the cross-document corruption
   * the per-document store rule makes unrepresentable by shape, reintroduced
   * one layer down. A `Map<DocId, log>` would be get-or-create, minting a log
   * for a closed `DocId`; that is the hazard that put the lane here too.
   *
   * Living on the record means its lifetime **is** the record's, dropped on
   * close by construction rather than by anyone remembering to.
   *
   * Guarded, because the log is a property of the document and §4 gives it one
   * writer. {@link CommandLog.entries} and the cursor predicates are readable
   * without a token through {@link log}; recording and moving the cursor are
   * not.
   */
  commandLog(writer: CommandWriter): CommandLog;

  /**
   * Sheds retained checkpoints until this document is back inside the service's
   * ceiling, and reports what the user lost (§4, invariant 18).
   *
   * ## Why it is here rather than at `open`, which is where it used to be
   *
   * The ceiling was consulted once, when a document arrived, and never again —
   * so checkpoints accumulated without limit for the whole life of a session
   * and the only thing ever refused was the *next* open. §4's budget was
   * measured and unenforced, which is the shape a green figure hides best: the
   * accounting was right and nothing acted on it.
   *
   * ## Behind the same capability as `commandLog`, and for the same reason
   *
   * It moves the cursor and discards entries, which is exactly what §4 gives
   * one writer. A lane entry that could trim would be a second component
   * deciding how much history the user keeps.
   *
   * ## No number crosses this seam
   *
   * The target is computed here from `documentBytesCeiling`, which §9.17 is the
   * writer of record for. The bus decides *when* to enforce — after an entry is
   * recorded, which is the only moment the log grows — and never *how much*.
   */
  enforceRetention(writer: CommandWriter): LogTrim;

  /**
   * Writes a checkpoint this document's log holds to a destination the session
   * supervisor granted, and reports the byte count
   * ([ADR-0037](../../../docs/DECISIONS/0037-checkpoint-restore-and-the-replay-that-is-not-needed.md)).
   *
   * ## The bytes do not pass through the supervisor, and that is the point
   *
   * {@link DocumentService.writeCanonicalImage} has the same shape for the same
   * reason: *"the only way anything outside this service can obtain a document's
   * bytes — and it does not obtain them"*. Undo of a terminal entry has to put a
   * checkpoint where a contained engine host can read it, and the supervisor is
   * what grants that directory — so it supplies a **destination** and receives a
   * count, exactly as it does at open.
   *
   * ## Why the service does not choose WHICH checkpoint
   *
   * It could: the log is on its own record, and reading `entries.at(-1)` here
   * would spare the caller a parameter. That is a **second opinion about which
   * entry undo is at** (B3a), and the two would agree right up until they did
   * not. The bus holds the applied cursor's meaning, so the bus names the
   * checkpoint and this writes it.
   *
   * The {@link Checkpoint} brand is what makes that safe to accept without a
   * check: the only mint is module-private to `commandBus.ts`, so nothing else
   * can produce an argument for this parameter.
   *
   * @param writer Proof the caller is the command bus. See {@link CommandWriter}.
   * @param checkpoint A terminal log entry's checkpoint — a file since ADR-0121, COPIED to the destination so its
   *   bytes never pass through `main` and it stays for a redo.
   * @param destination Where they go. The supervisor granted it.
   * @returns The number of bytes written.
   */
  writeCheckpoint(
    writer: CommandWriter,
    checkpoint: Checkpoint,
    destination: string,
  ): Promise<number>;

  /**
   * Keeps a checkpoint in this document's own directory and answers where and how long
   * ([ADR-0121](../../../docs/DECISIONS/0121-main-never-holds-two-images.md)).
   *
   * **The service names the file and `write` fills it** — the writer's `serialiseInto`, which moves the host's output
   * there without `main` reading it. The size on disk is checked against the count `write` answered, because a writer
   * that wrote nothing and one that said it wrote nothing are otherwise the same checkpoint. The bus brands what this
   * answers; nothing else can.
   *
   * @param writer Proof the caller is the command bus.
   * @param write Fills the file at the path it is given, and answers how many bytes it wrote.
   */
  storeCheckpoint(writer: CommandWriter, write: (destination: string) => Promise<number>): Promise<CheckpointFile>;

  /**
   * Keeps a file in this document's own directory for the rest of this lane entry, and answers it — a hosted
   * writer's result, moved out of the host's area before the session it came from is rebuilt
   * ([ADR-0121](../../../docs/DECISIONS/0121-main-never-holds-two-images.md) Decision 3).
   *
   * **Why this exists:** the host writes its result into the session's output directory, and rebuilding the session
   * removes that directory before it writes the new snapshot — measured by the composition-root case, which failed
   * with the rename's `ENOENT`. So the result is moved here first, and both the rebuild and the new image are made
   * from it. Deleted after the lane entry, by the same reconcile that deletes a checkpoint the log does not hold.
   */
  holdFile(writer: CommandWriter, fill: (destination: string) => Promise<number>): Promise<HeldFile>;

  /** Copies a {@link holdFile} file to `destination` and answers its length. `main` never reads it. */
  writeHeld(writer: CommandWriter, held: HeldFile, destination: string): Promise<number>;

  /**
   * Writes bytes a byte-image command produced to a destination the session
   * supervisor granted, and reports the count
   * ([ADR-0039](../../../docs/DECISIONS/0039-a-byte-image-writer-round-trips-the-live-session.md)).
   *
   * {@link writeCheckpoint}'s shape and its reason — the bytes do not pass
   * through the supervisor — with a different subject. They are two members
   * rather than one because a checkpoint carries the {@link Checkpoint} brand,
   * which is what makes accepting one safe without a check, and a command's
   * output has no brand to offer. Widening `writeCheckpoint`'s parameter to
   * `ByteImage` to serve both would have thrown that away for every caller.
   *
   * @param writer Proof the caller is the command bus.
   */
  writeImage(writer: CommandWriter, image: ByteImage, destination: string): Promise<number>;

  /**
   * Makes `image` this document's canonical image, and reports its length.
   *
   * ## Why a byte-image command may do this and a live-session one may not
   *
   * A live-session command's effect is in the engine's session and reaching it
   * would cost a full serialise per command — ADR-0032 measured 2.00× against a
   * 1.5× ceiling and rejected it. A byte-image `apply` **returns** the new
   * document, so the bytes are already here. §2 carries both halves of that.
   *
   * ## Held where the open's rule says, and never refused
   *
   * An image that fits under the documents' ceiling beside the others is a
   * reference assignment; one that does not is written to the document's file
   * and served from it, as a document past the ceiling is at open (ADR-0165).
   * Until 2026-10-17 every such image was made resident here, so a byte-image
   * command made a document held in a file resident in `main` (QQQQQQQ-11).
   * Never refused: the command has run and the live session has already been
   * rebuilt from these bytes, so refusing would leave the document's engine and
   * `main` disagreeing — the two-states failure this whole path exists to
   * avoid. {@link enforceRetention} runs immediately after and sheds
   * checkpoints, as before.
   *
   * @param writer Proof the caller is the command bus.
   * @returns The new canonical image's length.
   */
  replaceCanonicalImage(writer: CommandWriter, image: ByteImage): Promise<number>;

  /**
   * Makes the file `fill` writes this document's canonical image, without the old image and the new one ever being
   * in memory together, and reports its length
   * ([ADR-0121](../../../docs/DECISIONS/0121-main-never-holds-two-images.md) Decision 2).
   *
   * **The service names the file and `fill` puts the new image there** — the host's serialise, moved. Then, with no
   * await between them, the record starts serving ranges from that file and lets the old buffer go; the file is read
   * into memory; and the record moves back to serving from memory, with no await between those either. So `main`
   * holds one image at every moment, and a range read in between is answered from the file with the version it is
   * read with. {@link replaceCanonicalImage}'s reason for enforcing the ceiling afterwards holds here too.
   *
   * @param writer Proof the caller is the command bus.
   * @param fill Writes the new image at the path it is given and answers how many bytes; checked against the file.
   * @returns The new canonical image's length.
   */
  replaceCanonicalImageFrom(writer: CommandWriter, fill: (destination: string) => Promise<number>): Promise<number>;

  /**
   * A read-only view of the log, for work that needs to ask rather than change.
   *
   * "Is there anything to undo" is a query a lane entry may legitimately make.
   * Separating it from {@link commandLog} is what lets the mutating half stay
   * behind a capability without making the readable half useless.
   */
  readonly log: ReadonlyCommandLog;

  /**
   * How long the document's canonical image is, **right now**.
   *
   * ## Why a lane entry may read this, when it may not read the version
   *
   * There is deliberately no accessor for a document's current version outside
   * the lane, because a stamp read after an await would attribute one version's
   * work to another. This is the same value class and it is safe for the same
   * reason the version stamp on {@link Versioned} is: read inside the lane,
   * which is serial, so nothing can change it between the work finishing and
   * this being read.
   *
   * ## What needs it, and the state that is NOT yet true
   *
   * `document.open` already answers with a byte length, because the renderer
   * builds a `PDFDataRangeTransport` around one and PDF.js needs the total up
   * front. ADR-0031 argues staleness from *"answering a stale offset out of the
   * new bytes"*, so a renderer rebuilding a view after a command needs the new
   * total the same way.
   *
   * **There are no new bytes today, and this value is therefore constant**
   * (finding OOOOO-1, measured 2026-08-30). A record's `bytes` is `readonly` and
   * a command never replaces it: the mutation lands in the engine session, and
   * main's canonical image stays what was opened. So this reads correctly and
   * reads the same number before and after — which is the honest description of
   * a field whose purpose arrives with the refresh that does not exist yet.
   *
   * It is here rather than deferred because the alternative is a renderer that
   * rebinds on a version alone, which is wrong the moment the refresh lands and
   * wrong in a way nothing observes: a range past the end is a `RangeError` the
   * handler reports as `internal`, and one short of it is a truncated parse.
   */
  readonly byteLength: number;

  /**
   * Records that the document's current content is what the file now holds.
   *
   * Called by the save pipeline after the bytes land. Safe to read the current
   * version here rather than one captured earlier: the whole save is one lane
   * entry, so nothing can bump between serialising and this call.
   *
   * **After, and that ordering is invariant 18 rather than tidiness.** Stamped
   * before the write, a save whose rename then failed would leave a document
   * that believes the file holds its current version: the user closes it,
   * nothing prompts, and the work is gone — with every individual step correct.
   *
   * Writer of record: the save pipeline, by capability. See {@link SaveWriter}.
   *
   * **And it re-records which file this document now corresponds to.** A save
   * writes a temporary file and renames it over the target, so the file at the
   * path afterwards is a different file — a new index — from the one opened.
   * Left at the open's identity, the next save's {@link DocumentService.checkWriteTarget}
   * compared the document against the file it had itself replaced and refused as
   * `replaced`: a document could be saved once per opening (measured 2026-09-18,
   * a second Ctrl+S in the running application).
   */
  markSaved(writer: SaveWriter): Promise<DocVersion>;

  /**
   * Whether the document holds content the file does not.
   *
   * `savedVersion !== currentVersion` (ADR-0009 §5), read **live** rather than
   * snapshotted, so work that bumps and then asks gets the answer it just
   * produced.
   *
   * ## A conservative approximation, not an exact answer
   *
   * Save at v5, undo to v6, redo to v7: the content is byte-identical to the
   * file, and this reports dirty. That is the right trade — it fails towards
   * prompting for a save nobody needed, never towards losing work — but "right
   * trade" and "exact" are different claims and only the first is true here.
   * Recorded as an approximation so a later reader does not conclude a real
   * false-clean is impossible.
   *
   * Cursor equality is what this replaces, and it fails the other way: once a
   * new command truncates the redo tail the cursor can land back on the saved
   * index while the content differs, and the document renders clean while
   * holding unsaved work.
   *
   * ## Why there is no service-level `isDirty(docId)`
   *
   * Reading dirtiness beside a WRITE can race a command that bumps, and the
   * stale answer is **clean** — which closes a document without prompting and
   * loses work. That is the same reasoning that removed `versionOf`, with a
   * worse consequence, so dirtiness is asked inside the lane, or through
   * `DocumentService.state`, which waits for every write running or queued
   * before it and never for a read, since no read can move the version
   * (ADR-0292). Either way its result carries the version it was computed at.
   */
  isDirty(): boolean;
}

/**
 * A lane entry's result, stamped with the version it ran at.
 *
 * The stamp comes from the lane, not from the caller, so a late result is
 * recognisable rather than plausible.
 */
/**
 * What {@link DocumentService.state} hands a question: the version and whether it is unsaved, as `main` holds them.
 * NOTHING ELSE, so a question asked beside a running read cannot reach what that read is using (ADR-0292).
 */
export interface DocumentState {
  readonly version: DocVersion;
  /** {@link DocumentContext.isDirty}'s rule. */
  isDirty(): boolean;
}

/**
 * A read entry asked to move the version: refused, because {@link DocumentService.state} answers beside a running read
 * on the ground that no read moves it (ADR-0292 Decision 2).
 */
function readMovesNothing(docId: DocId, mutator: string): Error {
  return new Error(`A read of document ${docId.slice(0, 8)}… called ${mutator}, which only a write may: a read never moves the version.`);
}

export interface Versioned<T> {
  readonly value: T;
  /**
   * The version the document was at **when this work finished**.
   *
   * Read after the work, not before, and the distinction is not pedantic: they
   * are two different values wearing one name. The version handed to the work is
   * what it operated against; the version stamped on the result is what the
   * document is at now. For a query they are equal, because nothing bumps
   * during one. For a **command that bumps**, stamping the pre-work value
   * returns the version the command *replaced* — §7's failure with the sign
   * flipped: a fresh result that reads as stale, and a later stale one that can
   * read as fresh.
   *
   * Reading after is exact for both kinds precisely because the lane is serial:
   * nothing can bump between the work finishing and the read. That is the same
   * argument that makes the lane worth having.
   */
  readonly version: DocVersion;
}

/** What one open document is, from this service's side of the boundary. */
interface DocumentRecord {
  readonly docId: DocId;
  /** The capability the renderer used. Kept so close can reach the registry. */
  readonly handle: FileHandle;
  /** The path string the handle stands for, as minted — **not** canonicalised. */
  readonly path: string;
  /**
   * The file this document was opened from, or last saved to.
   *
   * This is **evidence of the last file this document read or wrote**, and it
   * has exactly one use: to detect that the file at {@link path} is no longer
   * that file. It is never used to decide who is who *now* — that question is
   * answered by re-reading, because a cached identity is correct precisely until
   * the file moves, and the cases the walk exists to catch are the ones where it
   * moved. Written at open and by `markSaved`, and by nothing else.
   */
  openedIdentity: FileIdentity;
  /**
   * The canonical image — **ARCHITECTURE §2's first clause**, and the reason
   * killing an engine host is a re-open rather than a loss.
   *
   * §2 states that per document this service owns "canonical bytes,
   * lazily-created engine handles …, the command log and checkpoints, and the
   * originating `FileHandle`". Four of the five were here; this is the fifth,
   * and until it arrived the seam only *enabled* the guarantee. A killed host
   * lost everything since the last save, because the only bytes anywhere were
   * the file on disk.
   *
   * Held on the record for the same reason the lane and the log are: its
   * lifetime **is** the record's. Dropping the record releases the image, by
   * construction rather than by a `delete` someone must remember on every close
   * path.
   *
   * One image per open document, and exactly one — measured. `npm run perf:gate`
   * reports `main` at 1.00x of file size holding one and 2.00x holding two,
   * which breaches ADR-0007's 1.5x on both content shapes. So a second copy
   * anywhere in main is not a matter of taste.
   *
   * **Mutable since 2026-09-04, and only through
   * {@link DocumentContext.replaceCanonicalImage}, inside the lane.** It was
   * `readonly`, and finding OOOOO-1 is what that produced: the image stayed
   * what was opened for the life of the document, so a command's effect could
   * never reach a renderer through bytes. That is still correct for every
   * live-session writer — a rotation reaches the screen through the view model
   * (§2) — and wrong for a byte-image one, whose `apply` **returns** the new
   * document
   * ([ADR-0039](../../../docs/DECISIONS/0039-a-byte-image-writer-round-trips-the-live-session.md)).
   *
   * The replacement swaps the **reference** and never writes into the buffer,
   * which is what keeps an off-lane reader safe — see
   * {@link DocumentService.writeCanonicalImage}.
   *
   * **In memory or in a file, since ADR-0121 Decision 2** — a union, so a reader cannot take a buffer that is not
   * there. It is a file only between a new image arriving and its read completing, inside the lane.
   */
  image: CanonicalImage;
  /** Mutable only through {@link DocumentContext.bumpVersion}, inside the lane. */
  version: DocVersion;
  /**
   * The version whose content the file holds.
   *
   * Seeded from the **initial version** at open, not from 0 (ADR-0009 §5): an
   * untouched document is not dirty, and closing it prompts nobody. Mutable
   * only through {@link DocumentContext.markSaved}, inside the lane.
   */
  savedVersion: DocVersion;
  /** {@link DocumentContext.removedSinceSave}: set by the bus, cleared by a save, inside the lane. */
  removedSinceSave: boolean;
  /** {@link DocumentContext.signaturesBreakAgreed}: set once, by the person's answer, for the life of the record. */
  signaturesBreakAgreed: boolean;
  /**
   * ADR-0009 §7's lane, **living on the record**.
   *
   * Not in a `Map<DocId, lane>` filled lazily, and the difference is not
   * stylistic: a lazily-filled map is get-or-**create**, so it happily mints a
   * lane for a `DocId` that was closed and runs the work against a torn-down
   * document — the resurrection invariant L10 forbids, arriving through the
   * structure meant to prevent it. Here the lane cannot outlive the record and
   * cannot exist without one, so "no record, no lane, miss" is the shape rather
   * than a check. It also cannot leak: dropping the record drops the lane.
   *
   * Its order is ADR-0274's: a queued write runs before a queued read (`DocumentLane`).
   */
  readonly lane: DocumentLane;
  /** Entries queued or running on {@link lane}, for the {@link MAX_QUEUED} cap. */
  queued: number;
  /**
   * ADR-0009 §4's log, **on the record for the same reason the lane is**.
   *
   * The alternative shapes both fail, and each is what somebody reaches for
   * first. A log held by an application-wide `CommandBus` is **one log across
   * every open document**, so undo on one walks another's entries — the
   * cross-document corruption the per-document store rule makes unrepresentable
   * by shape, arriving one layer down. A `Map<DocId, log>` is get-or-create, so
   * it mints a log for a closed `DocId`.
   *
   * Here the log's lifetime **is** the record's. Dropping the record drops the
   * log and every checkpoint in it, by construction rather than by discipline —
   * which is also what stops a closed document's byte snapshots outliving it.
   */
  readonly log: CommandLog;
  /**
   * This document's own checkpoint directory under the service's root, or `null` until its first checkpoint
   * ([ADR-0121](../../../docs/DECISIONS/0121-main-never-holds-two-images.md)).
   *
   * **Since checkpoints became files, the sentence above about the log is true of the log and not of the disk.**
   * Dropping the record drops the paths and leaves the files, so a closed document's snapshots WOULD outlive it —
   * which is why {@link DocumentService.close} removes this directory after the lane drains, and why every file
   * stored here is also in {@link checkpointFiles}.
   */
  checkpointDirectory: string | null;
  /**
   * Every checkpoint file stored for this document that has not been deleted — what reconciling against
   * `log.checkpointPaths()` after each lane entry compares, so a file the log let go of is found without reading
   * the directory.
   */
  readonly checkpointFiles: Set<string>;
  /** Names the next file in the directory — a checkpoint or an arriving image; never reused while it lives. */
  fileSerial: number;
}

/**
 * Where a document's canonical image is: a buffer this service solely owns, or a file in the document's directory,
 * either while it is being read into memory ([ADR-0121](../../../docs/DECISIONS/0121-main-never-holds-two-images.md)
 * Decision 2) or for good, when memory may not hold it beside the others
 * ([ADR-0165](../../../docs/DECISIONS/0165-a-document-past-mains-memory-ceiling-is-held-in-a-file.md)).
 *
 * The file state holds an open descriptor, because a range read is synchronous and must not open a file per call.
 *
 * **An image that is replaced is RELEASED, not merely dropped.** Dropping the last reference to a buffer leaves its
 * memory allocated until the next garbage collection, so a new image read straight after overlaps the old one —
 * measured 2026-09-29 as 2.00× the file during an undo, where the service's own count said one. Detaching the old
 * buffer frees it at once (199 MiB to 0, no collection), and removing the old file ends it on disk. `writes` counts
 * {@link DocumentService.writeCanonicalImage} calls still reading the image, which run off the lane: whichever of the
 * replacement and the last such write finishes second releases it, so a snapshot is never written from a freed buffer.
 */
type CanonicalImage =
  | { readonly kind: 'memory'; readonly bytes: Uint8Array; writes: number; retired: boolean }
  | {
      readonly kind: 'file';
      readonly path: string;
      readonly fd: number;
      readonly byteLength: number;
      writes: number;
      retired: boolean;
    };

/** Frees what a retired image holds, once nothing is still writing from it. */
function releaseIfIdle(image: CanonicalImage): void {
  if (!image.retired || image.writes > 0) return;
  if (image.kind === 'file') {
    rmSync(image.path, { force: true });
    return;
  }
  // DETACHED, which frees the backing store now rather than at a collection. The buffer is solely owned and never
  // shared (`requireSoleOwnership` refuses both), so no other view is reading it; the test is the checker's.
  const buffer = image.bytes.buffer;
  if (buffer instanceof ArrayBuffer) buffer.transfer(0);
}

/** The image's length, whichever state it is in. */
function lengthOf(image: CanonicalImage): number {
  return image.kind === 'memory' ? image.bytes.byteLength : image.byteLength;
}

/**
 * The result of opening.
 *
 * `already-open` carries **no state** — no version, no snapshot, nothing a
 * caller could build a second view from. That is deliberate (ADR-0009 §2):
 * "render a second copy of an already-open document" is not a bug to be caught,
 * it is a sentence that cannot be written down. The only thing a caller can do
 * with this variant is focus the document that is already there.
 */
export type OpenOutcome =
  | {
      readonly kind: 'opened';
      readonly docId: DocId;
      readonly version: DocVersion;
      /**
       * The canonical image's size, which a renderer needs before it can read
       * any of it: a `PDFDataRangeTransport` is constructed with the document's
       * length and asks for offsets inside it.
       *
       * **Bounded, and that is what keeps it out of L11's way.** A number is the
       * same size for a 2 KB document and a 2 GB one. It is here rather than on
       * a query of its own because the alternative — bootstrapping a transport
       * with a version it knows to be wrong, to be told the length by the stale
       * answer — is a round trip and a lie to make one field travel.
       *
       * Only on `opened`. `already-open` carries no state by design (ADR-0009
       * §2), and adding a length to it would be the second view this variant
       * exists to make unsayable.
       */
      readonly byteLength: number;
      /**
       * The file's name, for a surface to show — `report.pdf`, never the path.
       *
       * Here because it is the one thing about the file that a renderer both
       * needs and cannot have: invariant L2 keeps paths out of renderer-facing
       * types, so a name derived over there is a name derived from something
       * that must not be there. The `basename` is taken once, at the moment the
       * service is the only holder of the path.
       *
       * Only on `opened`, for `byteLength`'s reason: `already-open` carries no
       * state by design (ADR-0009 §2).
       */
      readonly name: string;
    }
  | { readonly kind: 'already-open'; readonly docId: DocId }
  | { readonly kind: 'absent' }
  /**
   * The file is there and its read was refused: `busy` where another program holds it open and lets nobody else read
   * it (`EBUSY` — Windows' sharing and lock violations), `denied` where this account may not read it (`EPERM` on
   * Windows, `EACCES` elsewhere). Facts about the file a person can act on, so outcomes and not faults (cloud-4 7a).
   */
  | { readonly kind: 'busy' }
  | { readonly kind: 'denied' }
  /**
   * There is no room for the canonical image: it is past what memory may hold beside the others, and the file it is
   * held in instead could not be made because the disk is full
   * ([ADR-0165](../../../docs/DECISIONS/0165-a-document-past-mains-memory-ceiling-is-held-in-a-file.md)). Until then a
   * document past {@link DocumentServiceOptions.documentBytesCeiling} was refused for its size alone.
   *
   * **An outcome, not a defect**: freeing disk space is what makes room, which the words a person reads say. Closing
   * another document frees its file only where that document was held in one, and frees nothing where it was held in
   * memory, so the words do not send the person to close one (QQQQQQQ-13).
   */
  | {
      readonly kind: 'at-capacity';
      /** The bytes the image needs. */
      readonly wouldHold: number;
      /** The bytes the volume reported free, or 0 where it could not be read. */
      readonly ceiling: number;
    };

/**
 * The result of asking whether a document may write to its own file.
 *
 * Exactly one variant permits the write. The other three are the three ways
 * ADR-0009 names for a path to stop meaning what it meant at open — replaced,
 * hard-linked to another open document, or gone.
 *
 * `target-absent` is a distinct answer rather than a quiet `sole-writer`
 * because the two are reached by different routes: one ran the check and found
 * nothing, the other had nothing to check. Collapsing them would make "the file
 * vanished" indistinguishable from "verified clear", which is the exact shape
 * audit item 4b exists to forbid.
 */
export type WriteTargetVerdict =
  /** Verified: this document, and only this document, reaches this file. */
  | { readonly kind: 'sole-writer' }
  /** Another open document reaches the same file. Writing loses its edits. */
  | { readonly kind: 'contested'; readonly others: readonly DocId[] }
  /** The file at this path is not the file this document was opened from. */
  | { readonly kind: 'replaced' }
  /** Nothing is at this path. The write would create rather than overwrite. */
  | { readonly kind: 'target-absent' }
  /**
   * The check ran and could not settle whether the file was replaced.
   *
   * `index-reused-or-modified` is the case ADR-0009's 2026-08-19 correction
   * added: the file index matches, and the inode's change time does not. That
   * is either a different file on a reused inode or the same file edited in
   * place by something else, and nothing available here separates them. Both
   * are states where writing discards something the user has not seen, so both
   * refuse — and the verdict says "could not tell" rather than claiming a
   * replacement it cannot demonstrate.
   */
  | {
      readonly kind: 'unverifiable';
      readonly reason: 'no-file-index' | 'no-change-time' | 'index-reused-or-modified';
    };

/**
 * Whether a chosen destination may receive a copy.
 *
 * Two members, against {@link WriteTargetVerdict}'s five, and the difference is
 * the question — see {@link DocumentService.checkCopyTarget}. A copy has no
 * prior identity to have been replaced, and an absent file is what it usually
 * writes.
 */
export type CopyTargetVerdict =
  /** Nothing open reaches this path. The write creates or overwrites it. */
  | { readonly kind: 'writable' }
  /** Another open document reaches this file. Writing loses its unsaved edits. */
  | { readonly kind: 'contested'; readonly others: readonly DocId[] }
  /**
   * The file is the one the document being copied was opened from. A copy cannot replace the document it came from,
   * and saying *another document* of it names a document the person cannot find.
   */
  | { readonly kind: 'source' };

/**
 * Releases whatever a document holds outside this index — the engine session,
 * above all.
 *
 * A seam rather than a future edit, because the ordering is the point: the
 * index entry is gone before this is awaited, so a message arriving during
 * teardown misses the index instead of racing it.
 */
export type DocumentTeardown = (docId: DocId) => Promise<void>;

/**
 * What {@link DocumentService.recycle} did, as a value rather than a throw.
 *
 * Three states and none of them is an error: recycling is an operation a caller
 * offers a moment to, and *"not now"* is an ordinary answer. A throw would make
 * the caller — whose whole job is picking harmless moments — handle exceptions
 * for the harmless case.
 *
 * `unavailable` and `refused` are separate for the reason every *could not look*
 * in this repository is separate from *looked and found nothing*: one is a graph
 * with no session supervisor in it, the other is a document that would lose work.
 * A caller that retried the second and not the first needs to tell them apart.
 */
export type RecycleOutcome =
  | { readonly kind: 'recycled' }
  | { readonly kind: 'refused'; readonly detail: string }
  | { readonly kind: 'unavailable'; readonly detail: string };

const noTeardown: DocumentTeardown = () => Promise.resolve();

/**
 * Whether the file behind a **fixed path** is still the one that was opened.
 *
 * This deliberately does **not** call `isSameDocument`, and the reason is the
 * kind of mistake that looks correct in review: the two functions take the same
 * pair of identities and ask opposite questions.
 *
 * `isSameDocument` asks "do these two *paths* name one document", and there an
 * equal canonical path is sufficient evidence — it is the first row of the
 * rule. Here the path is held constant on both sides, so canonical-path
 * equality is guaranteed and carries **no information at all**. Routing this
 * question through `isSameDocument` returns `true` for every replaced file,
 * which is `sole-writer` for a write that destroys a file the user never
 * opened. It was written that way first, and the proof caught it.
 *
 * So the primary evidence here is `dev:ino`, and where the filesystem supplies
 * none, replacement is undetectable — reported as such rather than as a clear
 * verdict. That case does not arise on NTFS; it is the unmeasured network-share
 * shape from ADR-0009's correction, and it degrades to the behaviour this
 * project already had, which is to say no detection.
 *
 * ## A MATCHING index is not sufficient, and that half was missing
 *
 * ADR-0009's 2026-08-19 correction, found by an ubuntu runner reporting
 * `sole-writer` — the one verdict that permits a write — for a file deleted and
 * recreated at the same path. An inode number is a slot, and slots are handed
 * back out: `unlink` then `create` can land the new file on the freed inode, and
 * then the pair matches for two different files.
 *
 * So the two directions are not symmetric. `dev:ino` **differing** settles
 * replacement. `dev:ino` **matching** is necessary and never sufficient, and it
 * needs a corroborator that a reused inode cannot fake. `ctime` is that: it is
 * set at creation and moves on any change to the inode, so a reused one always
 * carries a fresh value.
 *
 * `birthtime` is the field this obviously wants and is the one that lies —
 * measured on NTFS, file tunneling restores the previous file's creation time
 * for exactly the delete-and-recreate pattern. See the ADR for the table.
 *
 * What `ctime` cannot do is tell a reused inode from an in-place edit by another
 * application. Both mean the file is not in the state that was opened, so both
 * land in `unverifiable` — which refuses the write and, unlike `replaced`, does
 * not claim something it cannot demonstrate.
 */
function replacementVerdict(opened: FileIdentity, now: FileIdentity): WriteTargetVerdict {
  if (opened.dev === null || opened.ino === null || now.dev === null || now.ino === null) {
    return { kind: 'unverifiable', reason: 'no-file-index' };
  }
  if (opened.dev !== now.dev || opened.ino !== now.ino) return { kind: 'replaced' };

  // The index matches. That is where the old implementation returned
  // `sole-writer`, and where inode reuse made it wrong.
  if (opened.changedMs === null || now.changedMs === null) {
    return { kind: 'unverifiable', reason: 'no-change-time' };
  }
  if (opened.changedMs !== now.changedMs) {
    return { kind: 'unverifiable', reason: 'index-reused-or-modified' };
  }
  return { kind: 'sole-writer' };
}

/**
 * How this service learns what file is at a path.
 *
 * Injectable for the same reason `TokenBytesSource` is, and it is the same
 * argument: **a property no test can reach is a property the code is free to
 * lose.** {@link DocumentService.checkWriteTarget} is the last thing standing
 * between a stale identity and a silent overwrite, and its refusal branches —
 * above all the one that fires when the index walk finds nothing — cannot be
 * reached from outside the class through a real filesystem, because they
 * describe the filesystem changing underneath a single function. Untestable,
 * they are decoration.
 *
 * It is not a configuration seam. Production has no reason to pass one.
 */
export type IdentityReader = (path: string) => Promise<FileIdentity | null>;

/**
 * Reads a document's canonical image. Injected so tests need no filesystem.
 *
 * **It must return a buffer it solely owns**: `byteOffset` zero, spanning its
 * whole `ArrayBuffer`. Not a style preference — the accounting depends on it.
 * A reader returning `big.subarray(0, n)` retains all of `big` while reporting
 * `n`, so `residentDocumentBytes` under-reports **in the unsafe direction** and
 * the ceiling is satisfied by a service holding far more than it says.
 *
 * The obvious alternative — counting `buffer.byteLength` — trades one wrong
 * direction for another, because a pooled allocation would then over-report.
 * Requiring sole ownership keeps the exact figure and makes the ambiguous case
 * unrepresentable instead of estimated (B5).
 *
 * Measured, so the requirement is known to be satisfiable: Node's `readFile`
 * returns an exactly-sized, offset-zero buffer for both a 14-byte and a
 * 9,000-byte file — it does not hand out pool slices. A reader that cannot meet
 * this copies, which is a decision made where the buffer's provenance is known.
 */
export type BytesReader = (path: string) => Promise<Uint8Array>;

/**
 * Refuses a buffer the reader does not solely own.
 *
 * Thrown rather than reported as an outcome: `at-capacity` is something a user
 * did, and this is a caller supplying a reader that breaks its contract.
 */
function requireSoleOwnership(bytes: Uint8Array, path: string): void {
  // A SHARED buffer is reachable from another thread by construction, which is the same accounting defect as a view,
  // and it cannot be detached, so a replaced image could not be released (ADR-0121 Decision 2).
  if (!(bytes.buffer instanceof ArrayBuffer)) {
    throw new TypeError(`The BytesReader returned a view of a SharedArrayBuffer for ${path}; copy it into an owned one.`);
  }
  if (bytes.byteOffset === 0 && bytes.buffer.byteLength === bytes.byteLength) return;
  throw new TypeError(
    `The BytesReader returned a VIEW rather than a buffer it owns for ${path}: ` +
      `byteOffset ${String(bytes.byteOffset)}, view ${String(bytes.byteLength)} bytes of a ` +
      `${String(bytes.buffer.byteLength)}-byte allocation. The whole allocation stays reachable ` +
      `while only the view is counted, so the resident total would under-report by ` +
      `${String(bytes.buffer.byteLength - bytes.byteLength)} bytes — in the direction that ` +
      `satisfies the ceiling while breaching it. Copy the slice before returning it.`,
  );
}

/** The default: the file, whole, once. */
const readFileBytes: BytesReader = (path) => readFile(path);

/**
 * Answers the contract's {@link FileAccess} for a path, throwing for any failure that is not one of its answers.
 *
 * A seam for {@link DocumentServiceOptions}' reason: `held` needs another process holding the file with a share mode
 * nothing in a test can arrange.
 */
export type FileAccessProbe = (path: string) => Promise<FileAccess>;

/**
 * The default: the file OPENED FOR WRITING and closed at once, nothing written. The open is what Windows itself
 * decides a write on — the read-only attribute and the file's permissions answer `EPERM`, a program holding it with a
 * share mode that refuses writers answers `EBUSY` — which `fs.access` does not ask: on Windows it reads the read-only
 * attribute alone.
 */
const probeFileAccess: FileAccessProbe = async (path) => {
  try {
    await (await open(path, 'r+')).close();
    return 'writable';
  } catch (error) {
    return accessOfRefusedOpen(error);
  }
};

/**
 * What an open for writing that failed says about the file: `absent`, or `read-only` and `held` from
 * {@link readRefusalOf}'s one mapping. Any other failure is a fault and is rethrown, never read as the file's state.
 */
export function accessOfRefusedOpen(error: unknown): Exclude<FileAccess, 'writable'> {
  if ((error as { readonly code?: unknown } | null)?.code === 'ENOENT') return 'absent';
  const refused = readRefusalOf(error);
  if (refused === null) throw error;
  return refused === 'busy' ? 'held' : 'read-only';
}

/**
 * Why a save to a document's own file could not be written — THE ONE RESOLVER (B3a), from the failure and the file's
 * access read just after it.
 *
 * The access decides first, because on Windows the failure alone cannot: a rename over a read-only file and over one
 * another program holds both answer `EPERM`, which the rename ladder retries as a holder either way. Then the disk,
 * then a refusal before the rename — the new contents go to a file beside the target first, so a refusal there is the
 * folder's. A rename still refused over a file that can be written is a program holding it against being replaced.
 */
export function saveWriteCause(failure: AtomicWriteFailure, access: FileAccess): SaveWriteCause {
  if (access === 'read-only' || access === 'held') return access;
  if (failure.detail === 'ENOSPC') return 'disk-full';
  const refused = readRefusalOf({ code: failure.detail });
  if (refused !== null && failure.stage !== 'rename') return 'folder-read-only';
  if (refused !== null) return 'held';
  return 'unknown';
}

/**
 * Which refusal a failed read of a person's file is, or `null` for a failure that is not one.
 *
 * libuv's own mapping decides, because it is what Node reports: Windows' `ERROR_SHARING_VIOLATION` and
 * `ERROR_LOCK_VIOLATION` — another program holding the file and letting nobody else read it — arrive as `EBUSY`, and
 * `ERROR_ACCESS_DENIED` arrives as `EPERM`, where POSIX says `EACCES`.
 */
export function readRefusalOf(error: unknown): 'busy' | 'denied' | null {
  const code = (error as { readonly code?: unknown } | null)?.code;
  if (code === 'EBUSY') return 'busy';
  // `EROFS` too, which only a write meets: a read-only volume is this account not being let write the file.
  if (code === 'EPERM' || code === 'EACCES' || code === 'EROFS') return 'denied';
  return null;
}

/** Whether a write failed because the disk, or the account's share of it, is full: `ENOSPC` or `EDQUOT`. */
function noSpaceIn(error: unknown): boolean {
  const code = (error as { readonly code?: unknown } | null)?.code;
  return code === 'ENOSPC' || code === 'EDQUOT';
}

/**
 * The bytes the volume under `directory` reports free, for `at-capacity`'s figure. 0 where the volume cannot be asked:
 * the figure describes a refusal already decided by the failed write, so reading it is never what decides.
 */
async function freeBytesUnder(directory: string): Promise<number> {
  try {
    const volume = await statfs(directory);
    return volume.bavail * volume.bsize;
  } catch {
    return 0;
  }
}

/**
 * How a canonical image reaches a destination this service was handed.
 *
 * The mirror of {@link BytesReader}, and injectable for the same reason: a case
 * that needs to know *what was written where* should not need a filesystem, and
 * the production path should not be substitutable by accident.
 *
 * **It receives the record's buffer and must not retain it.** A writer that
 * kept a reference would hold a second copy of the document for as long as it
 * lived — the exact accounting failure `requireSoleOwnership` guards on the way
 * in, arriving on the way out where nothing counts it. Node's `writeFile`
 * consumes and returns.
 */
export type BytesWriter = (destination: string, bytes: Uint8Array) => Promise<void>;

/** The default: the bytes, whole, once. */
const writeFileBytes: BytesWriter = (destination, bytes) => writeFile(destination, bytes);

/** A document's checkpoint directory's name: {@link TOKEN_BYTES} of fresh randomness, as lower-case hex. */
const CHECKPOINT_DIRECTORY_NAME = new RegExp(`^[0-9a-f]{${String(TOKEN_BYTES * 2)}}$`);

/**
 * Removes the checkpoint directories a previous run left under `root`, and answers how many
 * ([ADR-0121](../../../docs/DECISIONS/0121-main-never-holds-two-images.md)).
 *
 * **Called once at start, before any document is open** — which is the whole of what makes it safe: a
 * {@link DocumentService} removes its documents' directories at close, so a directory present before the first open
 * belongs to a run that ended without closing, and there is only ever one run (the shell quits without the
 * single-instance lock). It removes only names a service composes, so a root pointed somewhere wrong loses nothing
 * else. A root that does not exist yet has nothing to sweep.
 *
 * **Synchronous, and that is the property rather than a convenience.** Unawaited, a sweep that listed the root
 * after a first checkpoint was stored would remove a live document's directory; finished before the composition is
 * built, there is no document for it to meet.
 */
export function sweepCheckpointDirectories(root: string): number {
  let entries;
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 0;
    throw error;
  }
  let removed = 0;
  for (const entry of entries) {
    if (!entry.isDirectory() || !CHECKPOINT_DIRECTORY_NAME.test(entry.name)) continue;
    rmSync(join(root, entry.name), { recursive: true, force: true });
    removed += 1;
  }
  return removed;
}

export interface DocumentServiceOptions {
  /**
   * Total canonical-image bytes this service may hold across every open
   * document.
   *
   * **Required, and there is no default. That is the whole design of this
   * option.** ADR-0007 states `main`'s budget, `docs/ARCHITECTURE.md` §9.17
   * carries it as the one machine-read line, and `scripts/lib/memoryBudgets.mjs`
   * is the single reader of it. The kernel cannot reach that module — it is
   * plain Node under `scripts/`, and the boundary is deliberate — so any number
   * written here would be **a second opinion about the budget** (B3a), correct
   * on the day it was typed and silently stale afterwards.
   *
   * A default would also be the specific kind this project distrusts most: the
   * one nobody revisits. `undefined` meaning "unbounded" would let retention
   * ship with no bound at all, which is the condition ADR-0007 exists to
   * prevent.
   *
   * So the composition root supplies it, derived from the invariant, and a
   * service constructed without it does not compile.
   */
  readonly documentBytesCeiling: number;
  /**
   * Where checkpoints are kept: one directory per document beneath it, each named by fresh lower-case hex
   * ([ADR-0121](../../../docs/DECISIONS/0121-main-never-holds-two-images.md)).
   *
   * **Required, for the ceiling's reason.** It is `main`'s own storage and granted to no container, and only the
   * composition root knows where that is; a default here would be a second answer to that question, and the one
   * that would quietly put a copy of the user's document somewhere nobody chose. The service creates a document's
   * directory at its first checkpoint and removes it at close; what a crash leaves is
   * {@link sweepCheckpointDirectories}' job, at start, before anything is open.
   */
  readonly checkpointDirectory: string;
  readonly teardown?: DocumentTeardown;
  /**
   * Drops what a document holds outside this index and builds it again, with
   * the record kept (invariant 22, ARCHITECTURE §2).
   *
   * Same shape as {@link teardown} and a different obligation: teardown ends a
   * document, this one ends only its **cache**. Supplied by the session
   * supervisor, because releasing and re-creating an engine session needs a host
   * and this package may not name one.
   *
   * Absent means recycling is unavailable and {@link DocumentService.recycle}
   * says so — not that it silently succeeds. A no-op default would make *the
   * handle was dropped* and *nothing happened* the same observation, which is
   * the whole failure this capability is supposed to make measurable.
   */
  readonly recycleHandle?: DocumentTeardown;
  readonly randomBytesSource?: TokenBytesSource;
  readonly readIdentity?: IdentityReader;
  readonly readBytes?: BytesReader;
  readonly writeBytes?: BytesWriter;
  /**
   * How a document past the ceiling is copied to its image file (ADR-0165): `fs.copyFile` otherwise, which copies
   * without the bytes passing through this process.
   */
  readonly copyImage?: (from: string, to: string) => Promise<void>;
  /** How {@link DocumentService.fileAccess} asks the filesystem; {@link FileAccessProbe}'s default otherwise. */
  readonly probeAccess?: FileAccessProbe;
}

/**
 * What the renderer calls a document: its file's name, never its path (invariant L2). The ONE rule, taken by the open's
 * answer and by {@link DocumentService.held}, so a window that loads again names each document as it was named.
 */
export function documentNameOf(path: string): string {
  return basename(path);
}

/** One open document as a window that has just loaded needs it ({@link DocumentService.held}). */
export interface HeldDocument {
  readonly docId: DocId;
  readonly version: DocVersion;
  readonly byteLength: number;
  readonly name: string;
  /** The version its file holds: equal to `version` where nothing is unsaved. */
  readonly savedVersion: DocVersion;
}

export class DocumentService {
  readonly #records = new Map<DocId, DocumentRecord>();
  /** {@link openedSoFar}'s count. */
  #openedSoFar = 0;
  readonly #capabilities: CapabilityRegistry;
  readonly #randomBytes: TokenBytesSource;
  readonly #teardown: DocumentTeardown;
  readonly #recycleHandle: DocumentTeardown | null;
  readonly #readIdentity: IdentityReader;
  readonly #readBytes: BytesReader;
  readonly #writeBytes: BytesWriter;
  readonly #copyImage: (from: string, to: string) => Promise<void>;
  readonly #probeAccess: FileAccessProbe;
  readonly #documentBytesCeiling: number;
  readonly #checkpointRoot: string;

  /**
   * Serialises everything that reads the index and then writes it.
   *
   * `open` is check-then-insert across an `await`, and two concurrent opens of
   * one file would both miss and both mint — producing exactly the two-documents
   * -over-one-file state the check exists to prevent. A lane makes that
   * interleaving unrepresentable rather than unlikely; opens are user-initiated
   * and rare, so serialising them costs nothing worth measuring.
   *
   * This is **not** ADR-0009 §7's per-document lane, which covers commands,
   * queries, save and close on one `DocId`. This one protects the index itself
   * and is service-wide.
   */
  #indexLane: Promise<void> = Promise.resolve();

  /**
   * Marks the async context of work running inside {@link #indexLane}.
   *
   * This is what makes the lane-ordering rule in the class comment enforced
   * rather than merely stated. `AsyncLocalStorage` propagates through awaits, so
   * it answers precisely the question that matters — *was this call made from
   * within an index-lane entry* — which a flag or a depth counter cannot: those
   * also fire for unrelated work that happens to run while an index-lane entry
   * is mid-await, and rejecting legitimate work is worse than the deadlock.
   */
  readonly #insideIndexLane = new AsyncLocalStorage<true>();

  /**
   * The document whose lane entry is currently executing, if any.
   *
   * Same mechanism as {@link #insideIndexLane}, closing the **worse** of the two
   * reentry hazards. `run(A, work)` where `work` calls `run(A, …)` cannot
   * complete: by then `record.lane` is a promise that settles only when the
   * outer work does, so the inner entry queues behind the outer while the outer
   * awaits the inner. Neither ever resolves — **no error, no timeout, no stack,
   * just a document that stops responding.** A named error is debuggable in
   * seconds; a hang is a bug report.
   *
   * Keyed on the `DocId`, not on "any nested run". Refusing all nesting is
   * stricter than the evidence supports — see the open hazards below.
   */
  readonly #executingDocument = new AsyncLocalStorage<DocId>();

  constructor(capabilities: CapabilityRegistry, options: DocumentServiceOptions) {
    if (!Number.isFinite(options.documentBytesCeiling) || options.documentBytesCeiling < 0) {
      throw new TypeError(
        `documentBytesCeiling must be a finite, non-negative byte count; received ` +
          `${String(options.documentBytesCeiling)}. There is no default, deliberately — see ` +
          `DocumentServiceOptions.`,
      );
    }
    this.#capabilities = capabilities;
    this.#documentBytesCeiling = options.documentBytesCeiling;
    this.#checkpointRoot = options.checkpointDirectory;
    this.#teardown = options.teardown ?? noTeardown;
    this.#recycleHandle = options.recycleHandle ?? null;
    this.#randomBytes = options.randomBytesSource ?? cryptoBytes;
    this.#readIdentity = options.readIdentity ?? readFileIdentity;
    this.#readBytes = options.readBytes ?? readFileBytes;
    this.#writeBytes = options.writeBytes ?? writeFileBytes;
    this.#copyImage = options.copyImage ?? ((from, to) => copyFile(from, to));
    this.#probeAccess = options.probeAccess ?? probeFileAccess;
  }

  /**
   * **Every document-scaled byte this service is holding IN MEMORY**, across every open document — the one place
   * that answers it, and what `open` compares against the ceiling.
   *
   * ## One term since ADR-0121, and the term that left is on disk, not gone
   *
   * This added the log's checkpoints to the images, because a checkpoint was a whole byte image held in memory for
   * as long as its entry lived — so with a 1.5× budget and a 1.00× image the first one put `main` over budget
   * while `open` still reported capacity. Checkpoints are files now
   * ([ADR-0121](../../../docs/DECISIONS/0121-main-never-holds-two-images.md)), so adding them here would count
   * bytes `main` does not hold, and `open` would refuse a document the process has room for.
   *
   * **They are still counted — by the retention rule**, which sheds against the same ceiling with every document's
   * checkpoint bytes included (`enforceRetention`), so undo still ends past the oldest checkpoint the budget keeps.
   * The disk is bounded by the ceiling the memory is; the memory no longer carries the disk's figure.
   */
  residentDocumentBytes(): number {
    let total = 0;
    // A FILE-BACKED IMAGE HOLDS NOTHING HERE: between a replacement's swap and its read, the old buffer is gone and
    // the new one not yet made (ADR-0121 Decision 2), and a document past the ceiling is served from its file for as
    // long as it is open (ADR-0165).
    for (const record of this.#records.values()) {
      if (record.image.kind === 'memory') total += record.image.bytes.byteLength;
    }
    return total;
  }

  /**
   * Every open document's current byte length, wherever its image is held — memory or file. What an engine-host call
   * can be handed is bounded by this, which is why a call's deadline is worked out from it (ADR-0023 §3, corrected
   * 2026-10-03). Not `residentDocumentBytes`, which counts only what `main` holds in memory.
   */
  openDocumentBytes(): number {
    let total = 0;
    for (const record of this.#records.values()) total += lengthOf(record.image);
    return total;
  }

  /** Every open document's checkpoint bytes, on disk — the retention rule's second term. */
  #checkpointBytes(): number {
    let total = 0;
    for (const record of this.#records.values()) total += record.log.retainedBytes();
    return total;
  }

  /**
   * Writes an open document's canonical image to a destination the caller
   * names, and returns how many bytes went.
   *
   * **The only way anything outside this service can obtain a document's
   * bytes** — and it does not obtain them. The image goes from the record to
   * the writer without passing through the caller, so the second reference
   * ADR-0021 costs at 2.00× of file size is not discouraged here, it is
   * unrepresentable (B5).
   *
   * ## What it is for
   *
   * ADR-0023 Decision 7: the engine host is handed a snapshot it may read, in a
   * directory main granted it. This is the step that puts the image there —
   * `EngineWriter.open` receives a path, never a buffer, and this is why it can.
   *
   * ## Guarded, and the token is the supervisor's
   *
   * See {@link EngineSupervisor}. The B3 split it records: the supervisor owns
   * the handed directory's **lifetime**, this service owns the **bytes**.
   *
   * ## No lane, and that is a decision rather than an omission
   *
   * The lane serialises work that reads the index and then writes it. This
   * reads one record's immutable buffer and writes elsewhere; it changes
   * nothing about the document, so taking the lane would make a snapshot write
   * wait behind an unrelated command and — worse — would let a supervisor
   * rebuilding a dead host deadlock against the lane entry that is waiting for
   * the host.
   *
   * The buffer it hands out is safe to read outside the lane, and **the reason
   * changed on 2026-09-04 while the conclusion did not** — which is the shape
   * worth reading carefully, because a stale half of a compound claim is the
   * one nobody flags. It used to be that a record's `bytes` is `readonly` and
   * replaced only by a new record. `replaceCanonicalImage` now replaces it in
   * place (ADR-0039), so that clause is dead.
   *
   * What holds instead: the replacement swaps the **reference** and never
   * writes into a buffer. This method reads `record.image` once, before its
   * first `await`, so it writes either the old image or the new one and both
   * are internally consistent. There is still no mutation for this read to
   * tear, and now there is a reason rather than an absence. **A file-backed
   * image (ADR-0121 Decision 2) is copied from its file**, which the swap back
   * does not remove while the copy runs.
   *
   * @param _supervisor Proof the caller is the session supervisor; its type is the whole check.
   * @param docId The open document.
   * @param destination Where the image goes. The caller granted it.
   * @returns The number of bytes written.
   * @throws DocumentNotOpenError when the document is closed or was never open.
   */
  async writeCanonicalImage(
    _supervisor: EngineSupervisor,
    docId: DocId,
    destination: string,
  ): Promise<number> {
    const record = this.#records.get(docId);
    if (record === undefined) {
      // THE SAME REFUSAL EVERY OTHER PER-DOCUMENT OPERATION MAKES. A supervisor
      // opening a session for a document that closed underneath it is racing a
      // teardown, and writing the image of a document nobody has open would put
      // a copy of it in a directory whose removal is keyed to a session that
      // will never exist.
      throw new DocumentNotOpenError(docId, 'write the canonical image');
    }
    // READ ONCE, BEFORE THE AWAIT, and that is the mechanism the doc comment
    // above rests on rather than a stylistic preference: `record.image` is
    // replaceable since ADR-0039, so reading it a second time after the write
    // could report the length of a different image from the one that landed.
    const image = record.image;
    const length = lengthOf(image);
    // COUNTED, so a replacement landing during this write does not release the image under it; whichever finishes
    // second releases it. From the file while a replacement is reading it into memory.
    image.writes += 1;
    try {
      if (image.kind === 'memory') await this.#writeBytes(destination, image.bytes);
      else await copyFile(image.path, destination);
    } finally {
      image.writes -= 1;
      releaseIfIdle(image);
    }
    return length;
  }

  /**
   * {@link writeCanonicalImage} when the canonical image is the document as it is NOW, and `null` when it is behind
   * ([ADR-0047](../../../docs/DECISIONS/0047-an-in-place-text-edit-is-a-byte-image-command.md)'s correction of
   * 2026-10-20): a PDFium read is handed this, and the session's serialise only on `null`.
   *
   * **The command log says which**, and nothing else may: it counts the applied entries the image holds
   * ([ADR-0115](../../../docs/DECISIONS/0115-a-rebuilt-session-replays-what-the-image-does-not-hold.md)), and the bus
   * moves that count whenever it replaces the image. A rule written here about which commands refresh the image would be
   * a second opinion about the bus's (B3a). Asked inside the document's lane, where every read that calls this runs, so
   * no command moves the log between the question and the write.
   *
   * @param supervisor Proof the caller holds the session supervisor's capability.
   * @param docId The open document.
   * @param destination Where the image goes. The caller granted it.
   * @returns The number of bytes written, or `null` when the image does not hold every applied entry.
   */
  async writeCurrentImage(supervisor: EngineSupervisor, docId: DocId, destination: string): Promise<number | null> {
    const record = this.#records.get(docId);
    if (record === undefined) throw new DocumentNotOpenError(docId, 'write the current image');
    if (record.log.imageHolds !== record.log.entries.length) return null;
    return this.writeCanonicalImage(supervisor, docId, destination);
  }

  /**
   * Serves one byte range of a document, or reports the version moved.
   *
   * ## SYNCHRONOUS, and NOT on the lane, and both are the design
   *
   * A demand-paged renderer issues tens of these to show one page — 42 requests
   * measured for page 1 of a 199 MB document. Queueing them behind the lane
   * would put every read behind whatever command is running, count each against
   * {@link MAX_QUEUED}, and serialise a reader against itself for no benefit:
   * a read mutates nothing. §2 says it in one line — mutations are commands,
   * reads are queries.
   *
   * That leaves the race `versionOf` was removed for: reading a version outside
   * the lane can answer with one a command has already replaced. It cannot here,
   * and the reason is the `async` keyword this method does not have. The lane
   * only ever mutates a record at an `await`, and there is no await between the
   * two reads below — so the version and the bytes are the same document's, by
   * the language's own scheduling rather than by a lock.
   *
   * **Add an `await` to this method and that argument is gone**, which is why it
   * is stated here rather than left to be re-derived from the absence of a
   * keyword.
   *
   * **And it is only half the argument.** Reading both in one step makes them the
   * record's at one moment; it does not make the record's version describe the
   * record's image. That needs the image's replacement to move the version in the
   * same step, which the lane's context does (CR-DOC-01). Until 2026-10-04 the bus
   * moved it at the end of a command, several awaits after the swap, and a range
   * at the old version in between was served from the new image.
   *
   * ## The slice is COPIED
   *
   * `subarray` returns a view that keeps the whole canonical image reachable —
   * the defect {@link assertOwnsItsBuffer} exists to catch, arriving through the
   * one method that is allowed to hand bytes out. A 64 KiB view of a 199 MB
   * document retains 199 MB. `slice` copies.
   *
   * @param _reader Proof the caller serves the renderer's reads; its type is the whole check. See {@link RangeReader}.
   * @param docId The open document.
   * @param expected The version the caller's transport is bound to.
   * @param begin First byte, inclusive.
   * @param end Last byte, exclusive.
   * @throws DocumentNotOpenError when the document is closed or was never open.
   * @throws RangeError when the range falls outside the document at `expected`.
   */
  readRange(
    _reader: RangeReader,
    docId: DocId,
    expected: DocVersion,
    begin: number,
    end: number,
  ): RangeOutcome {
    const record = this.#records.get(docId);
    if (record === undefined) throw new DocumentNotOpenError(docId, 'read a byte range');

    // Both reads, before anything can suspend. See the note above.
    const version = record.version;
    const image = record.image;
    const length = lengthOf(image);

    if (version !== expected) {
      return { kind: 'stale', version, byteLength: length };
    }

    // REFUSED RATHER THAN CLAMPED. A read past the end of a document is the
    // caller having got its arithmetic wrong, and a clamped answer is a short
    // read that a parser reports later as a corrupt document — the diagnosis
    // then lands nowhere near the mistake.
    if (begin < 0 || end < begin || end > length) {
      throw new RangeError(
        `Range [${String(begin)}, ${String(end)}) falls outside a ${String(length)}-byte ` +
          `document at version ${String(expected)}.`,
      );
    }

    // FROM THE FILE, SYNCHRONOUSLY, while a replacement reads it into memory (ADR-0121 Decision 2). `readSync` keeps
    // the argument above: nothing here suspends, so the file read is the one this version names.
    if (image.kind === 'file') {
      const fromFile = new Uint8Array(end - begin);
      let filled = 0;
      while (filled < fromFile.byteLength) {
        const read = readSync(image.fd, fromFile, filled, fromFile.byteLength - filled, begin + filled);
        if (read === 0) {
          throw new RangeError(
            `The image file ended at ${String(begin + filled)} bytes, inside a ${String(length)}-byte document.`,
          );
        }
        filled += read;
      }
      return { kind: 'bytes', bytes: fromFile };
    }
    const bytes = image.bytes;

    // Allocated and filled rather than `slice`d, because the allocation is what
    // the type above promises: `new Uint8Array(n)` owns a plain `ArrayBuffer`,
    // where `slice` on a view of unknown provenance carries that provenance
    // along. The `subarray` is transient and never leaves this expression.
    const copy = new Uint8Array(end - begin);
    copy.set(bytes.subarray(begin, end));
    return { kind: 'bytes', bytes: copy };
  }

  /**
   * Whether an image of `byteLength` bytes is held in memory: when it fits under the ceiling beside every image already
   * resident, and otherwise in a file. The one rule, at open and at every replacement
   * ([ADR-0165](../../../docs/DECISIONS/0165-a-document-past-mains-memory-ceiling-is-held-in-a-file.md)).
   */
  #heldInMemory(byteLength: number, replacing?: DocumentRecord): boolean {
    // THE IMAGE BEING REPLACED is not counted beside its replacement: it goes as the new one comes.
    const leaving = replacing?.image.kind === 'memory' ? replacing.image.bytes.byteLength : 0;
    return this.residentDocumentBytes() - leaving + byteLength <= this.#documentBytesCeiling;
  }

  /**
   * The person's file copied into a fresh document directory and held as the image, or why it could not be
   * ([ADR-0165](../../../docs/DECISIONS/0165-a-document-past-mains-memory-ceiling-is-held-in-a-file.md)).
   *
   * **The filesystem copies**, so the bytes never pass through `main`'s memory, and the copy is the image: the person's
   * own file can change while it is open, and a range answered from changed bytes is the two-document failure the
   * one-version rule exists for.
   */
  async #imageFileOf(
    path: string,
    size: number,
  ): Promise<{ readonly directory: string; readonly image: CanonicalImage } | OpenOutcome> {
    const noRoom = async (): Promise<OpenOutcome> => ({
      kind: 'at-capacity',
      wouldHold: size,
      ceiling: await freeBytesUnder(this.#checkpointRoot),
    });
    let directory: string;
    try {
      directory = await this.#newDirectory();
    } catch (error) {
      if (noSpaceIn(error)) return noRoom();
      throw error;
    }
    // `image-0`, BELOW the serial every later file takes (it starts at 1), so nothing this directory holds reuses it.
    const imagePath = join(directory, 'image-0.pdf');
    try {
      await this.#copyImage(path, imagePath);
    } catch (error) {
      await rm(directory, { recursive: true, force: true });
      if (noSpaceIn(error)) return noRoom();
      // A REFUSAL here is the person's file's: the destination is a directory this service made a moment ago, in
      // storage no other program is granted, so busy or denied is the source being held or not readable.
      const refused = readRefusalOf(error);
      if (refused !== null) return { kind: refused };
      throw error;
    }
    const byteLength = (await stat(imagePath)).size;
    return {
      directory,
      image: { kind: 'file', path: imagePath, fd: openSync(imagePath, 'r'), byteLength, writes: 0, retired: false },
    };
  }

  /**
   * Opens the file a handle stands for, or reports that it is already open.
   *
   * A path that does not exist yields `absent` rather than a new document.
   * There is no honest canonical form for a path with no file behind it, and
   * hand-folding case to invent one would reintroduce the fallible normaliser
   * deliberately kept out of `CapabilityRegistry` (ADR-0009 §2). Save As
   * establishes identity **after** the rename, when the OS can answer.
   */
  open(handle: FileHandle): Promise<OpenOutcome> {
    return this.#throughIndexLane(() => this.#openNow(handle));
  }

  async #openNow(handle: FileHandle): Promise<OpenOutcome> {
    const path = this.#capabilities.resolveOrThrow(handle);

    const identity = await this.#readIdentity(path);
    if (identity === null) return { kind: 'absent' };

    const existing = (await this.#documentsAt(identity))[0];
    if (existing !== undefined) return { kind: 'already-open', docId: existing };

    // WHERE THE IMAGE IS HELD IS DECIDED TWICE, and the first decision is the one that matters (ADR-0165).
    //
    // `identity.size` comes from the `stat` already performed, so a document past what memory may hold is copied to
    // a file **without being read**. Reading first would allocate the very image the decision exists to keep out of
    // memory: a 2 GB file would have to be held in order to be told where to go.
    let image: CanonicalImage | null = null;
    if (this.#heldInMemory(identity.size)) {
      // A READ THE FILE REFUSED is an answer about the file — another program holding it, or no permission — and the
      // person is told which. Any other failure is a fault and propagates.
      let bytes: Uint8Array;
      try {
        bytes = await this.#readBytes(path);
      } catch (error) {
        const refused = readRefusalOf(error);
        if (refused === null) throw error;
        return { kind: refused };
      }
      requireSoleOwnership(bytes, path);
      // The second decision is the CORRECT one, and it is not redundant. `stat` and the read are two observations of
      // a file anything may write between them, so the size above is evidence and the length read is fact. A file
      // that grew past what memory may hold is released and copied instead.
      if (this.#heldInMemory(bytes.byteLength)) image = { kind: 'memory', bytes, writes: 0, retired: false };
      else if (bytes.buffer instanceof ArrayBuffer) bytes.buffer.transfer(0);
    }
    let directory: string | null = null;
    if (image === null) {
      const filed = await this.#imageFileOf(path, identity.size);
      if (!('image' in filed)) return filed;
      ({ image, directory } = filed);
    }

    // Minted, never derived. A hash of the path is the path in a lossy coat and
    // changes when the file is renamed; a counter gets reused after close, so a
    // late renderer message naming document 3 lands on a *different* document
    // that now holds id 3 — which is the cross-document corruption invariant
    // L10 exists to prevent. A random token makes that a lookup miss.
    const docId = asDocId(mintToken('DocId', this.#randomBytes));
    const version = asDocVersion(FIRST_VERSION);
    this.#openedSoFar += 1;
    this.#records.set(docId, {
      docId,
      handle,
      path,
      openedIdentity: identity,
      image,
      version,
      // §5: seeded from the initial version, never from 0. A freshly opened
      // document is clean.
      savedVersion: version,
      // NOTHING REMOVED YET: the file and the document hold the same content at open.
      removedSinceSave: false,
      // NOTHING AGREED YET: a signed document's first breaking edit asks.
      signaturesBreakAgreed: false,
      lane: new DocumentLane(),
      queued: 0,
      log: new CommandLog(),
      // THE IMAGE FILE'S DIRECTORY when the image is a file, so its checkpoints share it and close removes both.
      checkpointDirectory: directory,
      checkpointFiles: new Set(),
      fileSerial: 0,
    });
    // `documentNameOf`, the ONE rule. Everything downstream of here holds a
    // name and no path, which is invariant L2 arriving as a value rather than
    // as a rule someone downstream has to remember.
    return { kind: 'opened', docId, version, byteLength: lengthOf(image), name: documentNameOf(path) };
  }

  /**
   * Every open document as a window that has just loaded needs it to show it again
   * ([ADR-0253](../../../docs/DECISIONS/0253-a-failure-is-called-out-of-memory-only-when-that-is-proven.md)): its id,
   * version, length and name, and the version its file holds. Each read in its own lane, so a version and the
   * length beside it are one moment's; a document closed meanwhile is left out. In the order the documents opened.
   */
  async held(): Promise<readonly HeldDocument[]> {
    const held: HeldDocument[] = [];
    for (const docId of this.openDocIds()) {
      try {
        // THE VERSION `run` READS AFTER THE WORK, in the lane, so it is the one the length beside it belongs to.
        const { value, version } = await this.run(docId, (context) => {
          // THE VERSION THE FILE HOLDS, read in the same lane entry, so it and `version` are one moment's: the renderer
          // compares the two, as it does for a document it opened (`OpenDocument.savedVersion`), and invents neither.
          const savedVersion = this.#records.get(docId)?.savedVersion;
          if (savedVersion === undefined) throw new DocumentNotOpenError(docId, 'read what a reloaded window holds');
          return Promise.resolve({ byteLength: context.byteLength, name: documentNameOf(context.path), savedVersion });
        });
        held.push({ docId, version, ...value });
      } catch (thrown) {
        if (thrown instanceof DocumentNotOpenError) continue;
        throw thrown;
      }
    }
    return held;
  }

  /**
   * Drops this document's engine handle and builds it again, keeping the record
   * (invariant 22, ARCHITECTURE §2).
   *
   * ## The operation, not the moment
   *
   * §2 leaves *"which moments those are"* open and requires only that **the
   * capability exists and is not wired solely to a pressure trigger**. So this
   * takes no schedule and has no caller inside this package: it is offered.
   *
   * A ceiling-keyed caller was considered and refused. The checkpoint budget
   * bounds what **main** holds — canonical bytes, and checkpoints on disk since ADR-0121 — and a
   * handle's memory is in the host under the job's own limit, so recycling
   * relieves neither of that budget's terms. Wiring it there would also be the
   * one wiring §2 names and rejects.
   *
   * ## It RUNS IN THE LANE, which is what makes it safe rather than lucky
   *
   * §7's per-document lane already serialises everything that touches a
   * document. Dropping a handle outside it would race a command mid-flight —
   * the session being ended underneath work that already resolved its
   * reference. Inside, the drop sits between commands by construction, which is
   * exactly the *"at any point between commands"* invariant 22 asks for.
   *
   * ## THE REFUSAL IS THE INTERESTING PART, and it is invariant 22's own
   * precondition asserted rather than assumed
   *
   * Invariant 22 is conditional: a handle may be dropped **because** *"no
   * mutation may exist only on the handle"* — the log holds the intent and
   * §2 says *"reopening replays the log"*.
   *
   * **Measured 2026-09-01: nothing replays the log.** `openEngineSession`
   * writes the canonical image and opens a session on it; there is no replay
   * anywhere in this repository, and `document.viewModel` reads page geometry
   * from the **session**. So a document with applied commands that have not been
   * saved would come back visibly older than the log says it is, and the service
   * and its session would disagree about the version.
   *
   * So this refuses a document whose log holds entries, and names the missing
   * replay in the refusal. That is fail-closed on a precondition the invariant
   * states and the tree does not yet meet — not a limitation of recycling. The
   * refusal disappears the day replay lands, and the case that pins it goes red
   * then, which is where somebody will be reading.
   *
   * @throws DocumentNotOpenError when the document is closed or was never open.
   */
  async recycle(docId: DocId): Promise<RecycleOutcome> {
    if (this.#recycleHandle === null) {
      return {
        kind: 'unavailable',
        detail:
          'No recycle surface was supplied to this service, so there is no handle to drop. ' +
          'Recycling releases and rebuilds an engine session, which needs a host this package ' +
          'may not name; the session supervisor supplies it.',
      };
    }

    // THE LANE, and `run` is get-or-miss on the record — so a document closed
    // between the caller's decision and this call is refused rather than
    // resurrected, which is the same property close and reopen already have.
    return this.run(docId, async (context) => {
      if (context.log.entries.length > 0 || context.log.redoDepth > 0) {
        return {
          kind: 'refused',
          detail:
            `This document holds ${String(context.log.entries.length)} applied and ` +
            `${String(context.log.redoDepth)} redoable command(s), and nothing replays the ` +
            `command log onto a rebuilt session. Invariant 22 permits dropping a handle ` +
            `because no mutation exists only on it; that is true of the LOG and not yet of ` +
            `the rebuild, so recycling here would return a session older than the document.`,
        } as const;
      }

      // `#recycleHandle` is re-read rather than captured above so the narrowing
      // is the compiler's rather than a comment's.
      await (this.#recycleHandle ?? noTeardown)(docId);
      return { kind: 'recycled' } as const;
    }).then((versioned) => versioned.value);
  }

  /**
   * Closes a document. **Two halves, and they are deliberately not symmetric.**
   *
   * ADR-0009 §2 requires the index entry to be gone before anything is awaited;
   * §7 requires close to run in the per-document lane. Read literally those
   * contradict, and resolving it by queueing the whole of close behind pending
   * commands would lose the §2 property — the document would be closing and
   * still findable, which is exactly the window `c86b434` shut. So close splits:
   *
   * 1. **Index removal is synchronous and outside every lane.** This is the part
   *    that must not wait. It turns invariant L10 — "an async result must not
   *    land in a closed document's state" — into a lookup miss rather than a
   *    discipline every commit path has to remember.
   * 2. **Teardown enters the document's lane** and runs after pending work
   *    drains. This is the part that must be serialised: tearing an engine
   *    session down underneath a command still executing against it is the
   *    failure §7 exists to prevent.
   *
   * The two halves compose safely because of the record-owned lane: once the
   * record is gone, {@link run} misses, so **nothing further can join the lane**.
   * The captured lane is therefore a closed set of already-accepted work, and
   * teardown is genuinely last. Teardown runs whether that work succeeded or
   * failed — a command that threw still leaves an engine session to release.
   *
   * The cost of the bypass is real and is paid where it should be. A close can
   * land inside a running {@link checkWriteTarget} for the same document, and
   * the check then finds nothing and refuses to report a verdict. Refusing to
   * write a document that is being closed is the correct outcome; the failure
   * message names this cause first among the three so nobody who hits it goes
   * hunting a filesystem race instead.
   */
  async close(docId: DocId): Promise<void> {
    // FIRST STATEMENT, before the removal. Placed after it, this would refuse
    // AND remove the document, handing the caller an error with the index
    // already mutated — worse than either outcome alone.
    if (this.#executingDocument.getStore() === docId) {
      throw new Error(
        'Cannot close a document from inside its own lane. The returned promise awaits a ' +
          'lane containing the work that called it, so awaiting this would hang. Closing ' +
          'terminates the stream; it is not an operation within it. Run the save in the ' +
          'lane and close outside it.',
      );
    }

    const record = this.#records.get(docId);
    if (record === undefined) return;

    // Half 1. Synchronous, before any await, outside every lane. `close` is
    // `async` only so the guard above rejects rather than throwing
    // synchronously; the body reaches this line without yielding.
    this.#records.delete(docId);

    // Half 2. The lane is captured after the removal, so it can only contain
    // work accepted while the document was open. The checkpoint directory goes
    // LAST and on either outcome of teardown: nothing can store or restore once
    // the lane has drained, and a teardown that failed still leaves copies of
    // the document on disk that nothing will ever read (ADR-0121).
    return record.lane
      .drained()
      .then(
        () => this.#teardown(docId),
        () => this.#teardown(docId),
      )
      .finally(() => this.#removeCheckpoints(record));
  }

  /**
   * Makes a checkpoint file for `record` and answers where it is and how long — `DocumentContext.storeCheckpoint`.
   *
   * The path is recorded BEFORE `write` runs, so a write that fails part-way leaves a file the reconcile after this
   * lane entry deletes rather than one nothing knows about.
   */
  async #storeCheckpoint(
    record: DocumentRecord,
    write: (destination: string) => Promise<number>,
  ): Promise<CheckpointFile> {
    const directory = await this.#documentDirectory(record);
    record.fileSerial += 1;
    const path = join(directory, `${String(record.fileSerial)}.pdf`);
    record.checkpointFiles.add(path);
    const written = await write(path);
    const { size } = await stat(path);
    if (size !== written) {
      throw new Error(
        `A checkpoint's writer answered ${String(written)} bytes and ${String(size)} are on disk. A restore from it ` +
          `would open a document other than the one this checkpoint records, so it is not kept.`,
      );
    }
    return { path, byteLength: size };
  }

  /** `record`'s own directory under the root, made at the first file it needs. */
  async #documentDirectory(record: DocumentRecord): Promise<string> {
    if (record.checkpointDirectory !== null) return record.checkpointDirectory;
    const directory = await this.#newDirectory();
    record.checkpointDirectory = directory;
    return directory;
  }

  /** A fresh document directory under the root. */
  async #newDirectory(): Promise<string> {
    // FRESH HEX, never the DocId: a DocId is base64url, whose case matters, on a filesystem where it does not.
    const directory = join(this.#checkpointRoot, Buffer.from(this.#randomBytes(TOKEN_BYTES)).toString('hex'));
    await mkdir(directory, { recursive: true });
    return directory;
  }

  /**
   * `DocumentContext.replaceCanonicalImageFrom` — see there for the ordering, which is the whole of it.
   *
   * A failed `fill` removes what it left and changes nothing. A failed read leaves the record serving from the file,
   * which is a correct state rather than a torn one: every range is answered and the next replacement retires it.
   */
  async #replaceFromFile(
    record: DocumentRecord,
    fill: (destination: string) => Promise<number>,
    imageMoved: () => void,
  ): Promise<number> {
    const directory = await this.#documentDirectory(record);
    record.fileSerial += 1;
    const path = join(directory, `image-${String(record.fileSerial)}.pdf`);
    let byteLength: number;
    try {
      const written = await fill(path);
      byteLength = (await stat(path)).size;
      if (byteLength !== written) {
        throw new Error(
          `A new image's writer answered ${String(written)} bytes and ${String(byteLength)} are on disk, so it is ` +
            `not made this document's image.`,
        );
      }
    } catch (error) {
      await rm(path, { force: true });
      throw error;
    }

    // THE SWAP, with no await before the read begins: from here ranges come from the file and the old buffer is
    // unreferenced, so `main` never holds both. The version moves in the same step, so a range asked at the old one
    // is answered stale rather than from these bytes; the swap back to memory below is the same bytes and moves nothing.
    this.#setImage(record, {
      kind: 'file',
      path,
      fd: openSync(path, 'r'),
      byteLength,
      writes: 0,
      retired: false,
    });
    imageMoved();

    // AND IT STAYS A FILE where memory may not hold it beside the others, by the rule open takes (ADR-0165).
    if (!this.#heldInMemory(byteLength)) return byteLength;
    const bytes = await this.#readBytes(path);
    requireSoleOwnership(bytes, path);
    if (bytes.byteLength !== byteLength) {
      throw new Error(
        `The new image read back ${String(bytes.byteLength)} bytes of a ${String(byteLength)}-byte file; the ` +
          `document keeps serving from the file.`,
      );
    }
    this.#setImage(record, { kind: 'memory', bytes, writes: 0, retired: false });
    return byteLength;
  }

  /**
   * Makes `next` the record's image, and releases the one it replaces now or when the last
   * {@link writeCanonicalImage} still reading it finishes — see {@link CanonicalImage}. Synchronous, so the swap is one
   * step with nothing between.
   */
  #setImage(record: DocumentRecord, next: CanonicalImage): void {
    const previous = record.image;
    record.image = next;
    if (previous.kind === 'file') closeSync(previous.fd);
    previous.retired = true;
    releaseIfIdle(previous);
  }

  /** Runs one lane entry's work, then deletes every checkpoint file `record`'s log no longer holds. */
  async #withReconciledCheckpoints<T>(record: DocumentRecord, work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } finally {
      if (record.checkpointFiles.size > 0) {
        const held = record.log.checkpointPaths();
        for (const path of [...record.checkpointFiles]) {
          if (held.has(path)) continue;
          await rm(path, { force: true });
          record.checkpointFiles.delete(path);
        }
      }
    }
  }

  /** Removes `record`'s directory, if it ever made one — its checkpoints and any image file it was serving from. */
  async #removeCheckpoints(record: DocumentRecord): Promise<void> {
    if (record.image.kind === 'file') closeSync(record.image.fd);
    if (record.checkpointDirectory === null) return;
    await rm(record.checkpointDirectory, { recursive: true, force: true });
    record.checkpointFiles.clear();
  }

  /**
   * Runs `work` in this document's serial lane (ADR-0009 §7).
   *
   * Commands, queries and save share one lane per `DocId`. They queue; they do
   * not interleave and are not rejected on contention, because rejecting loses
   * user intent and pushes a second scheduler into the UI. **A save that
   * serialised a live engine session while a command mutated it would write a
   * byte image mixing pre- and post-command state**, and the atomic rename would
   * then promote that over the user's file — which is why byte-producing reads
   * belong in the lane and not beside it.
   *
   * `work` is **handed** the version it is running at, and the result comes back
   * stamped with it. Nothing here exposes a document's current version, so a
   * caller cannot read one after an await and stamp a result that executed
   * earlier — the mistake that makes a renderer's staleness check pass on stale
   * content.
   *
   * `run` is a WRITE to the lane's order (ADR-0274): it runs before every read still queued when the running entry ends.
   * A query takes {@link read}.
   *
   * @throws `DocumentBusyError` when the lane is saturated ({@link MAX_QUEUED}).
   * @throws if the document is not open — **get-or-miss, never get-or-create**.
   * @throws if called from inside the index lane; see the class comment.
   */
  run<T>(docId: DocId, work: (context: DocumentContext) => Promise<T>): Promise<Versioned<T>> {
    return this.#enter(docId, 'write', undefined, work);
  }

  /**
   * Runs a QUERY in this document's lane: {@link run}'s guards and stamping, after every write queued before it starts
   * (ADR-0274). Where `forVersion` is given and the document is at another version when the read starts, nothing runs and
   * it throws {@link StaleReadError}: the asker's answer would describe a document a write has replaced.
   */
  read<T>(docId: DocId, work: (context: DocumentContext) => Promise<T>, forVersion?: DocVersion): Promise<Versioned<T>> {
    return this.#enter(docId, 'read', forVersion, work);
  }

  /**
   * Answers `ask` about the document's state in `main` ([ADR-0292](../../../docs/DECISIONS/0292-whether-a-document-is-unsaved-is-answered-beside-a-running-read.md)):
   * once no write is running and no write queued before this is waiting, and BESIDE A RUNNING READ, which it never waits
   * for. A write queued after it waits for it. `ask` is synchronous and holds {@link DocumentState} alone, so it cannot
   * reach a session, the image or the log; and no read can move the version (a read entry's context refuses the four
   * mutators), so what it reads beside a read is what the read leaves.
   *
   * @throws if the document is not open, if called from inside the index lane or from inside this document's own lane
   */
  state<T>(docId: DocId, ask: (state: DocumentState) => T): Promise<Versioned<T>> {
    if (this.#insideIndexLane.getStore() === true) {
      throw new Error('Lane ordering violation: a document\'s state was asked from inside the index lane, which waits on its writes.');
    }
    if (this.#executingDocument.getStore() === docId) {
      throw new Error('Lane reentry: work running in a document\'s lane asked its state, which would wait on the work that asked.');
    }
    const record = this.#records.get(docId);
    if (record === undefined) throw new DocumentNotOpenError(docId, 'answer its state');
    return record.lane.afterWrites(() => {
      const version = record.version;
      const value = ask({ version, isDirty: () => record.savedVersion !== record.version });
      return { value, version };
    });
  }

  async #enter<T>(
    docId: DocId,
    kind: LaneEntryKind,
    forVersion: DocVersion | undefined,
    work: (context: DocumentContext) => Promise<T>,
  ): Promise<Versioned<T>> {
    if (this.#insideIndexLane.getStore() === true) {
      throw new Error(
        'Lane ordering violation: a per-document lane was awaited from inside the index ' +
          'lane. The only permitted direction is per-document lane -> index lane. These ' +
          'are promise chains with no reentrancy, so this would have deadlocked silently ' +
          'rather than failed. A service-wide saveAll or closeAll is the usual cause.',
      );
    }

    if (this.#executingDocument.getStore() === docId) {
      throw new Error(
        'Lane reentry: work running in a document\'s lane asked to run more work in the ' +
          'same lane. The inner entry would queue behind the outer while the outer awaits ' +
          'the inner, and neither would ever resolve — a silent hang rather than a ' +
          'failure. Whatever the inner work does belongs in the outer entry, or after it.',
      );
    }

    const record = this.#records.get(docId);
    if (record === undefined) {
      // Get-or-miss. A lazily created lane would run this work against a
      // torn-down document, which is the resurrection L10 forbids.
      throw new DocumentNotOpenError(docId, 'run work');
    }

    if (record.queued >= MAX_QUEUED) throw new DocumentBusyError(docId, record.queued);
    record.queued += 1;

    const started = record.lane.enter(kind, () =>
      this.#executingDocument.run(docId, async () => {
        // Read here, when the work actually runs — not when it was queued.
        const version = record.version;
        // A READ FOR A VERSION A WRITE HAS REPLACED runs nothing (ADR-0274 Decision 3).
        if (forVersion !== undefined && forVersion !== version) throw new StaleReadError(docId, forVersion, version);
        // THE VERSION MOVES WITH THE IMAGE (CR-DOC-01). `readRange` answers whatever image the record holds at the
        // version the record holds, and the bus bumps the version at the END of a command, after awaits that follow
        // the replacement: the whole-file read below the swap, the log, the window's refresh. A range asked at the old
        // version in between was served from the new image, a document made of two. So a replacement moves the
        // version in the same synchronous step as the swap, and `bumpVersion` then reports that version rather than
        // moving it again.
        let movedSinceBump = false;
        const imageMoved = (): void => {
          record.version = asDocVersion(record.version + 1);
          movedSinceBump = true;
        };
        // RECONCILED AFTER EVERY ENTRY, whatever it did and whether it threw (ADR-0121): a checkpoint leaves the log
        // by a trim, by a redo tail a new command discarded, or by a command that failed after its checkpoint was
        // stored, and one rule here covers all three rather than a deletion at each place an entry can go.
        const value = await this.#withReconciledCheckpoints(record, () => work({
          docId: record.docId,
          path: record.path,
          version,
          // The token is not read. Its whole job is being unobtainable outside
          // `commandBus.ts`, which is a compile-time property — checking it at
          // runtime would be the guard B5 says to prefer a type over.
          bumpVersion: () => {
            if (kind === 'read') throw readMovesNothing(docId, 'bumpVersion');
            if (movedSinceBump) {
              movedSinceBump = false;
              return record.version;
            }
            record.version = asDocVersion(record.version + 1);
            return record.version;
          },
          recordRemoval: () => {
            record.removedSinceSave = true;
          },
          // A GETTER, for `byteLength`'s reason below: a save reads it after the bus has run in the same entry.
          get removedSinceSave() {
            return record.removedSinceSave;
          },
          get signaturesBreakAgreed() {
            return record.signaturesBreakAgreed;
          },
          agreeToBreakSignatures: () => {
            record.signaturesBreakAgreed = true;
          },
          // Same treatment, same reason: the token is not read, because being
          // unobtainable outside `commandBus.ts` is a compile-time property and
          // checking it here would be the runtime guard B5 says to prefer a
          // type over.
          commandLog: () => record.log,
          // The ceiling is THIS service's and the log is the record's, so the
          // arithmetic that joins them belongs here and in one place: the
          // target is whatever the ceiling has left once every other document's
          // image and log are accounted for. A target computed in the bus would
          // be a second opinion about a budget §9.17 owns (B3a). Every image
          // and every OTHER document's checkpoints: the figure it had when
          // checkpoints were in memory, kept when they moved to disk (ADR-0121).
          enforceRetention: () =>
            record.log.trimTo(
              Math.max(
                0,
                this.#documentBytesCeiling -
                  (this.residentDocumentBytes() + this.#checkpointBytes() - record.log.retainedBytes()),
              ),
            ),
          // The token is not read, for `commandLog`'s reason. What confines
          // this is the `Checkpoint` brand on the second parameter: the only
          // mint is module-private to `commandBus.ts`. A COPY of the file, so
          // the checkpoint's bytes reach the host's snapshot without passing
          // through `main` (ADR-0121), and the checkpoint stays for a redo.
          writeCheckpoint: async (_writer, checkpoint, destination) => {
            await copyFile(checkpoint.path, destination);
            // THE LOG'S LENGTH, which follows a file a protect resealed in place (ADR-0171 Decision 8).
            return record.log.bytesOf(checkpoint);
          },
          storeCheckpoint: (_writer, write) => this.#storeCheckpoint(record, write),
          // THE SAME STORE, a different brand: a held file is in the log's set only by accident of never being
          // recorded, so the reconcile after this entry deletes it — which is its whole lifetime.
          holdFile: async (_writer, fill) => (await this.#storeCheckpoint(record, fill)) as HeldFile,
          writeHeld: async (_writer, held, destination) => {
            await copyFile(held.path, destination);
            return held.byteLength;
          },
          // The token is not read, for `commandLog`'s reason. What confines
          // this one is that a `CommandWriter` cannot be minted outside
          // `commandBus.ts` — there is no brand on `ByteImage` to lean on, so
          // the capability is the whole of it.
          writeImage: async (_writer, image, destination) => {
            await this.#writeBytes(destination, image);
            return image.byteLength;
          },
          replaceCanonicalImage: async (_writer, image) => {
            if (kind === 'read') throw readMovesNothing(docId, 'replaceCanonicalImage');
            requireSoleOwnership(image, record.path);
            // BY THE RULE OPEN TAKES (ADR-0165), at this replacement as at every other: an image that fits under the
            // ceiling is held in memory, and one that does not is written to the document's file and served from it,
            // so a byte-image command's answer does not make a document held in a file resident in `main` (QQQQQQQ-11).
            if (!this.#heldInMemory(image.byteLength, record)) {
              return this.#replaceFromFile(
                record,
                async (destination) => {
                  await this.#writeBytes(destination, image);
                  return image.byteLength;
                },
                imageMoved,
              );
            }
            this.#setImage(record, { kind: 'memory', bytes: image, writes: 0, retired: false });
            imageMoved();
            return image.byteLength;
          },
          replaceCanonicalImageFrom: (_writer, fill) => {
            if (kind === 'read') throw readMovesNothing(docId, 'replaceCanonicalImageFrom');
            return this.#replaceFromFile(record, fill, imageMoved);
          },
          log: record.log,
          // A GETTER, so it answers about the image the document has NOW rather
          // than the one it had when this entry started. A command rewrites the
          // canonical bytes, and the caller that needs this reads it after the
          // bus returns — a value captured at entry would be the length of the
          // document the command replaced, which is `Versioned`'s own hazard
          // wearing a different field name.
          get byteLength() {
            return lengthOf(record.image);
          },
          markSaved: async () => {
            if (kind === 'read') throw readMovesNothing(docId, 'markSaved');
            record.savedVersion = record.version;
            // THE FILE NOW HOLDS THE DOCUMENT, removal included, so nothing on disk holds what was removed.
            record.removedSinceSave = false;
            // THE FILE THE SAVE JUST RENAMED INTO PLACE, read inside the lane straight
            // after the rename. The window between the two is the one place an outside
            // writer could be recorded as ours; it is the same width as the gap every
            // check-then-write has, and without this read every second save is refused.
            // A file gone by now keeps the old identity, and the next check says so.
            const written = await this.#readIdentity(record.path);
            if (written !== null) record.openedIdentity = written;
            return record.savedVersion;
          },
          isDirty: () => record.savedVersion !== record.version,
        }));
        // Read AGAIN, after the work, still inside the lane. See `Versioned`.
        return { value, version: record.version };
      }),
    );

    // The lane carries no failures forward (`DocumentLane.enter`). Without that, one command that threw would reject
    // every command after it on that document — turning a single bad operation into a dead document, a worse failure
    // than the one being reported. Same reasoning as the index lane.
    try {
      return await started;
    } finally {
      record.queued -= 1;
    }
  }

  /**
   * Whether this document may write to its own file — verified against the
   * filesystem now.
   *
   * ## The two questions
   *
   * 1. **Which open documents currently resolve to this file?** Read fresh from
   *    the filesystem, because a cached answer is stale exactly when it matters.
   *    The answer must contain this document, and should contain nothing else.
   * 2. **Is the file at this path still the file we opened?** Answered against
   *    the identity recorded at open, which is the only thing that can answer it
   *    — a re-read alone cannot tell "the same file" from "a different file
   *    wearing the same name". See {@link replacementVerdict} for why this is
   *    not `isSameDocument`.
   *
   * The first catches renamed and hard-linked; the second catches replaced.
   * ADR-0009 names all three, and only both questions together cover them.
   *
   * ## The positive control is inside the instrument, not only in its proof
   *
   * This is a search, and a search has one output for every way it can be
   * broken: **found nothing**. An empty index, a mis-keyed map, an identity
   * read that fails on every path — all of them report the same clean result as
   * a genuine all-clear, and "no conflicts" is the answer everyone hopes for,
   * so nothing about it prompts a second look (audit item 4b).
   *
   * So the walk must locate something it is known to be able to find, on every
   * run, and here that is **this document itself**: its own record is in the
   * index and its own path is the target, so the walk reaches it or something
   * is wrong. Three things can be wrong, and they are not equally exotic:
   *
   * - the index is not being walked at all;
   * - the file moved between the target read and the scan;
   * - **the document was closed while this check was running.** {@link close}
   *   removes from the index without waiting for the lane, by design, so it can
   *   land inside this method's first `await`. This is the ordinary one, and it
   *   is the case the close-with-unsaved-changes flow will produce routinely.
   *
   * None is "all clear", so all three throw. Whether the third deserves an
   * outcome of its own rather than a throw is a design question for when that
   * flow exists; refusing to write a document that is being closed is the right
   * answer either way, and `sole-writer` is what permits the write.
   *
   * A stale `contested` — a document closing while this scan runs — is possible
   * and deliberately tolerated: it fails towards a caught error, never towards
   * a silent overwrite.
   *
   * Save As to a *different* path is a different question with no such control,
   * and it is not answered here. It gets its own check when Save As exists.
   *
   * @throws if `docId` is not open, or if the walk cannot find this document at
   * its own file.
   */
  checkWriteTarget(docId: DocId): Promise<WriteTargetVerdict> {
    return this.#throughIndexLane(() => this.#checkWriteTargetNow(docId));
  }

  /**
   * Which of two open documents' files was written later, by the last-write time each was opened from or last saved
   * to — `neither` when the times are equal (cloud-4 8a, F-C3). An answer, never a time, so nothing about a file
   * crosses but which of two the person has open is the later.
   *
   * @throws {DocumentNotOpenError} if either is not open.
   */
  newerOf(first: DocId, second: DocId): 'first' | 'second' | 'neither' {
    const a = this.#records.get(first);
    if (a === undefined) throw new DocumentNotOpenError(first, 'compare its file’s age');
    const b = this.#records.get(second);
    if (b === undefined) throw new DocumentNotOpenError(second, 'compare its file’s age');
    const [was, is] = [a.openedIdentity.modifiedMs, b.openedIdentity.modifiedMs];
    return was === is ? 'neither' : was > is ? 'first' : 'second';
  }

  /**
   * Whether this document's own file could be written over NOW (cloud-4 7b) — asked of the file at each call and never
   * kept, because the answer changes under the document: the person clears the read-only box, closes the program that
   * held it. So it is something to TELL a person, never a reason to refuse a save, which tries the file itself.
   *
   * @throws {DocumentNotOpenError} if `docId` is not open.
   */
  fileAccess(docId: DocId): Promise<FileAccess> {
    const record = this.#records.get(docId);
    if (record === undefined) return Promise.reject(new DocumentNotOpenError(docId, 'read its file access'));
    return this.#probeAccess(record.path);
  }

  /**
   * Whether another program has WRITTEN this document's file since it was opened here or last saved from here, by the
   * file's size and last-write time against the ones recorded then: what Check signatures has to say, because it reads the
   * document as it is open. Not {@link checkWriteTarget}, which keys on the change time and is right to: that one moves
   * when only a name, a permission or an attribute does, and refusing a save over it is safe where telling a person
   * their file was changed would be false. A file that is gone, or on a disk that keeps no such time, answers no.
   *
   * @throws {DocumentNotOpenError} if `docId` is not open.
   */
  async fileWrittenElsewhere(docId: DocId): Promise<boolean> {
    const record = this.#records.get(docId);
    if (record === undefined) throw new DocumentNotOpenError(docId, 'compare it with its file');
    const now = await this.#readIdentity(record.path);
    const { size, modifiedMs } = record.openedIdentity;
    return now !== null && (now.size !== size || now.modifiedMs !== modifiedMs);
  }

  async #checkWriteTargetNow(docId: DocId): Promise<WriteTargetVerdict> {
    const record = this.#records.get(docId);
    if (record === undefined) {
      throw new DocumentNotOpenError(docId, 'verify a write target');
    }

    const target = await this.#readIdentity(record.path);
    // Nothing on disk to contest. The write re-creates the file, and there is
    // no identity for another document to share — but this is reported as its
    // own outcome rather than as a clear verdict, because the control below did
    // not run.
    if (target === null) return { kind: 'target-absent' };

    const reaching = await this.#documentsAt(target);

    // THE CONTROL. See the doc comment: this must find this document, because
    // this document is in the index and this is its own path.
    if (!reaching.includes(docId)) {
      throw new Error(
        'Write-target check could not find this document at its own file. Three ' +
          'causes, and the third is the ordinary one: (1) the open-document index is ' +
          'not being walked; (2) the file moved between the two reads; (3) THE ' +
          'DOCUMENT WAS CLOSED WHILE THIS CHECK WAS RUNNING — `close` removes from ' +
          'the index without waiting for the lane, by design, so it can land during ' +
          "this check's first read. Do not go hunting a filesystem race before ruling " +
          'that out. Refusing to report a verdict either way: a search that finds ' +
          'nothing looks identical whether it is working or broken, and here ' +
          '"nothing" is the answer that permits the write.',
      );
    }

    // `contested` outranks `replaced` when both hold. Two writers over one file
    // is the loss this class exists to prevent and it names the other party;
    // a replaced file is an external modification the user can still see. Both
    // refuse the write, so the order decides the message, not the outcome.
    const others = reaching.filter((found) => found !== docId);
    if (others.length > 0) return { kind: 'contested', others };

    return replacementVerdict(record.openedIdentity, target);
  }

  /**
   * Whether a destination the user chose is safe to write a copy to.
   *
   * ## Why this is not {@link checkWriteTarget} with a path parameter
   *
   * That check answers *may this document overwrite the file it was opened
   * from*, and three of its five verdicts are about **replacement** — whether
   * what is on disk is still the file this document was read from. A
   * destination the user has just chosen in a save dialog has no such history:
   * it is either a new file or one the user knowingly picked to overwrite, and
   * the dialog already asked them about the second. Reporting `replaced` for a
   * file this document was never opened from would be a refusal with no
   * meaning.
   *
   * **What survives is `contested`, and it survives because it is the one
   * verdict about US.** Another open document reaching the destination means
   * writing loses that document's unsaved edits — invariant 18's *"a failed
   * save never loses work"* read from the other side, since the work lost
   * belongs to a tab the user is not looking at. Nothing outside this service
   * can answer it: the open-document index is here.
   *
   * ## Absence is a PERMISSION here and a refusal there
   *
   * `checkWriteTarget` reports `target-absent` as a refusal — a save whose file
   * has vanished has lost the thing it was going to overwrite. For a copy,
   * nothing at the destination is the ordinary case and the write creates it.
   * The same reading, opposite verdicts, because the question is different.
   *
   * ## The document being copied is not ANOTHER document
   *
   * The walk finds every open document reaching the file, the copy's own source among them when the person chose the
   * file the document was opened from. That is still refused, since the copy would replace the original, but it is
   * `source` rather than `contested`, and it wins over any other document reaching the same file: the reason the
   * person can act on is that the name is the original's.
   *
   * @param destination the path the picker returned
   * @param source the document being copied, where the copy has one; a document composed from nothing has none
   */
  async checkCopyTarget(destination: string, source?: DocId): Promise<CopyTargetVerdict> {
    return this.#throughIndexLane(async () => {
      const target = await this.#readIdentity(destination);
      // NOTHING THERE, so nothing to contest. A new file cannot hold anybody's
      // unsaved work.
      if (target === null) return { kind: 'writable' } as const;

      const reaching = await this.#documentsAt(target);
      // NO CONTROL IS POSSIBLE HERE, and that is the difference from
      // `checkWriteTarget`, which requires the search to find the document
      // whose own file it is reading. This destination need not be any open
      // document's file, so an empty result is the ordinary answer rather than
      // a broken walk — the one place in this service where *found nothing* is
      // permitted to mean nothing was there.
      //
      // What keeps it honest is that the walk is the same `#documentsAt` the
      // controlled caller uses, so a broken walk turns that check red first.
      if (source !== undefined && reaching.includes(source)) return { kind: 'source' } as const;
      return reaching.length > 0
        ? ({ kind: 'contested', others: reaching } as const)
        : ({ kind: 'writable' } as const);
    });
  }

  /**
   * The document's file NAME, or `undefined` when it is not open.
   *
   * ## A name is not a path, and that is the whole of why this may exist
   *
   * Invariant L2 keeps paths out of renderer-facing types. This returns the
   * basename, which `open` already answers with for the tab title, so nothing
   * new crosses — a caller learns what the file is called and not where it is.
   *
   * ## Off the lane, for `writeCanonicalImage`'s reason
   *
   * It reads one field and changes nothing. Taking the lane would put a
   * filename read behind whatever command is running, and the value cannot
   * tear: `path` is set when the record is made and never reassigned.
   */
  nameOf(docId: DocId): string | undefined {
    const record = this.#records.get(docId);
    return record === undefined ? undefined : documentNameOf(record.path);
  }

  /**
   * The path of the file called `name` in the folder this document was opened from, for a push button's Open a file
   * (ADR-0259), or `undefined` where the document is not open or `name` is not ONE file name. Checked here as well as
   * by the contract's schema, since this is where a name becomes a path: a separator of either platform, a drive's
   * colon, `.` or `..` would reach outside the folder. Off the lane, for {@link nameOf}'s reason.
   */
  besidePath(docId: DocId, name: string): string | undefined {
    const record = this.#records.get(docId);
    if (record === undefined || name === '' || name === '.' || name === '..' || /[/\\:]/u.test(name)) return undefined;
    return join(dirname(record.path), name);
  }

  /**
   * A key that finds this FILE's saved assistant conversation again next session, or `undefined`
   * when it is not open (ADR-0093).
   *
   * A SHA-256 of the canonical path this service already computes for identity, so the store names
   * no path and the rule for *which string is this file* stays {@link readFileIdentity}'s — no case
   * fold, for the reasons `CanonicalPath` records. Off the lane, for {@link nameOf}'s reason.
   */
  historyKeyOf(docId: DocId): string | undefined {
    const record = this.#records.get(docId);
    return record === undefined
      ? undefined
      : createHash('sha256').update(record.openedIdentity.canonicalPath, 'utf8').digest('hex');
  }

  /** Whether this service currently holds the document. */
  isOpen(docId: DocId): boolean {
    return this.#records.has(docId);
  }

  /**
   * Whether an open document holds `handle`: what an open that failed asks before it withdraws the handle it was
   * given, since minting is one handle per path and a second open of an open document's path is handed that document's
   * own (MMMMMMM-4).
   */
  holdsHandle(handle: FileHandle): boolean {
    for (const record of this.#records.values()) if (record.handle === handle) return true;
    return false;
  }

  /**
   * Every document this holds, in insertion order.
   *
   * ## Why this is a list and not a count, and why it is safe where
   * `versionOf` is not
   *
   * The note below refuses a `versionOf(docId)` because a value read after an
   * await and stamped onto a result is a lie the type cannot catch. An id is
   * not that: a `DocId` is issued once and never reused within a run, so a
   * stale one names a document that is closed rather than a different one, and
   * every operation taking one already refuses a document it cannot find.
   *
   * **Snapshotted into an array rather than exposing the map**, for
   * `EngineSessions.documentIds`' reason: the only caller iterates it while
   * closing, which mutates the index under a live collection.
   *
   * The caller is application shutdown — closing what is open before the
   * process ends. Nothing about that is derivable from `isOpen`, which answers
   * about a document you already have the id of.
   */
  openDocIds(): readonly DocId[] {
    return [...this.#records.keys()];
  }

  /**
   * The document whose lane entry the CALLER is running inside, or `undefined` outside every lane.
   *
   * The engine host client asks this as each call is made, so a host's ending counts against the document whose call
   * the host was running (ADR-0023's correction of 2026-10-03). It answers from the same record that refuses lane
   * reentry, so *whose work is this* has one authority rather than a second map kept beside the lanes. Read through
   * `AsyncLocalStorage`, which follows the caller's awaits: work another lane does meanwhile is not the caller's.
   */
  executingDocument(): DocId | undefined {
    return this.#executingDocument.getStore();
  }

  // There is deliberately NO `versionOf(docId)`.
  //
  // It existed, and it was ADR-0009 §7's warned-about main-side field with a
  // public accessor on it. Anything that reads a version after an await and
  // stamps a result with it produces a result that executed at v3 carrying v4;
  // the renderer's staleness check passes and it caches stale content as
  // current. The version is handed to `run`'s work and returned stamped, so the
  // read-then-stamp sentence has no words — rather than being a rule somebody
  // has to remember while there is a convenient getter sitting next to it.

  /** Number of open documents. */
  get size(): number {
    return this.#records.size;
  }

  /**
   * How many documents have opened in this service's life, counted up and never down: what tells a window that has held
   * a document since it last loaded from one that has not (ADR-0252). A count rather than a flag, so a reader compares it
   * with the number it read before and no second writer has to reset anything.
   */
  get openedSoFar(): number {
    return this.#openedSoFar;
  }

  /**
   * Every open document whose file is `identity`, read from the filesystem now.
   *
   * Identities are re-read rather than cached on the record. A cached identity
   * is correct exactly until the file moves, and the cases this walk exists to
   * catch are the ones where it moved.
   */
  async #documentsAt(identity: FileIdentity): Promise<DocId[]> {
    const found: DocId[] = [];
    for (const record of this.#records.values()) {
      // Sequential on purpose: the number of open documents is the number of
      // tabs, and a stat storm is not worth the concurrency.
      const theirs = await this.#readIdentity(record.path);
      if (theirs !== null && isSameDocument(identity, theirs)) found.push(record.docId);
    }
    return found;
  }

  /** Runs `work` after every previously queued lane entry, whatever their fate. */
  #throughIndexLane<T>(work: () => Promise<T>): Promise<T> {
    // The work runs inside the marked async context, so anything it calls —
    // however deep — can be told it is inside the index lane. See `run`.
    const run = this.#indexLane.then(() => this.#insideIndexLane.run(true, work));
    // The lane carries no failures forward. Without this, one open that threw
    // would reject every open after it — turning a single bad path into a dead
    // service, which is a worse failure than the one being reported.
    this.#indexLane = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}
