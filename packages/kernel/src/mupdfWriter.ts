import * as mupdf from './mupdfRaw.js';

import type {
  ByteImage,
  DocumentAccess,
  EngineWriter,
  MupdfSession,
  SavePurpose,
  SerialiseOptions,
} from './engineSeam.js';
import { docMdpOf, savedUncertified } from './docMdp.js';
import { DocumentLocked } from './engineSeam.js';
import { AppendRefused } from './appendRefused.js';
import { openPdfFile, pagesWithoutRepair } from './mupdfOpen.js';
import { savedEngraved } from './engraveOnSave.js';
import { appendedBuffer, FULL_SAVE_TERMS, savedBuffer, savedWithoutOutline, withoutOutline } from './saveDepth.js';
import { signatureValues } from './signatureFields.js';
import { DOCUMENT_ACCESS_VALUES } from '@monstera/contract/host';

/**
 * The structural writer of record, behind the engine seam.
 *
 * MuPDF is the writer of record for page-tree work because invariant L6 needs
 * the tree rewritten **in place** through its own `PDFObject` API — rebuilding
 * into a new document drops `/AcroForm`, `/Outlines`, `/Names` and
 * `/OCProperties`, which ADR-0006 measured rather than assumed.
 *
 * **THIS HEADER SAID *the one adapter behind the engine seam today* AND *the
 * byte-image side of the seam has no adapter*, and both were false by
 * 2026-09-09** — `pdfLibWriter.ts` under ADR-0039, and `pdfiumFfi.ts` on that
 * date. Neither commit opened this file, which is why nothing caught it: a
 * range-scoped sweep reads the diffs a range produced, and a *count of one*
 * stated in a neighbouring module goes stale from outside.
 *
 * The lesson is cheap and general enough to keep: **a comment that counts its
 * siblings expires whenever a sibling arrives**, and it names no file the new
 * sibling's author would grep for. Say what this module IS, not how many of it
 * there are.
 */

/**
 * A live MuPDF session's native document.
 *
 * The native document is held **beside** the token in a `WeakMap`, not on it.
 * Two things follow, and neither is available from a property on the object:
 *
 * - **Provenance is unforgeable.** `MupdfSession` is structural, so
 *   `{ engine: 'mupdf' }` satisfies it; a duck-typed check for a `document`
 *   property would accept any object carrying one, and hand it to a native
 *   call. Map membership can only come from `open`.
 * - **A closed session stays closed.** `close` deletes the entry, so closing
 *   twice is a named error rather than a second `destroy()` on a freed native
 *   document.
 *
 * The map is weak, so a session the kernel drops without closing does not pin
 * the entry — the native document still leaks until GC runs its finaliser,
 * which is why `DocumentService` calls `close` in its teardown rather than
 * relying on this.
 */
const documents = new WeakMap<MupdfSession, mupdf.PDFDocument>();

/**
 * What the password that opened this session bought.
 *
 * Beside the document map rather than re-asked, because **re-asking is the one
 * thing that breaks the session**: every call that answers this question in
 * MuPDF is an authentication attempt, and an attempt that fails destroys the
 * key (ADR-0055). So the answer is recorded at the single moment it is safe to
 * obtain — the open — and read from here afterwards.
 *
 * Weak and keyed on the session for `documents`' reasons, and deliberately a
 * second map rather than a field on a record: a session's identity is the token
 * and nothing may hang off the token itself, or `{ engine: 'mupdf' }` would
 * start carrying state a forged one could carry too.
 */
const accesses = new WeakMap<MupdfSession, DocumentAccess>();

/**
 * The password this session was opened with, where it was opened with one.
 *
 * HERE, in the contained host's memory beside the key it derived, and nowhere else: it is what lets a pdf-lib command
 * write its result protected as the document was, without main (which holds the password for its own reopens,
 * ADR-0171) being asked for it on every command. It is dropped with the session, and no call returns it but
 * {@link heldPasswordOf}, whose one caller composes an option string and logs nothing.
 */
const heldPasswords = new WeakMap<MupdfSession, string>();

/**
 * What the password that opened `session` bought — 1 unencrypted, 2 user,
 * 4 owner, 6 both.
 *
 * Stage 7's permission rows read this. It throws for a session this adapter did
 * not open, matching every other lookup here: map membership is the provenance.
 */
/**
 * Whether the engine's answer is one of the four this build names.
 *
 * DERIVED from `DOCUMENT_ACCESS_VALUES`, and this is a case where deriving is
 * right in both directions: the danger is a value the set does not carry, so a
 * hand-written list here would be a second opinion about the same bitfield the
 * channel schema validates (B3a, and 4c's question asked rather than assumed).
 */
function isDocumentAccess(value: number): value is DocumentAccess {
  return (DOCUMENT_ACCESS_VALUES as readonly number[]).includes(value);
}

export function accessFor(session: MupdfSession): DocumentAccess {
  const access = accesses.get(session);
  if (access === undefined) {
    throw new Error('This session was not opened by the MuPDF adapter, or has been closed.');
  }
  return access;
}

/**
 * Runs synchronous engine work as a promise, turning a **throw into a
 * rejection**.
 *
 * MuPDF's binding is synchronous; the seam is async because other writers are
 * not. Without this the two disagree in the worst way: a caller writing
 * `.catch()` around a call that throws before returning a promise does not
 * catch it. `async` would do the same job, but it reads as "there is an await
 * here" and the linter is right that there is not — this says what is actually
 * happening. It is the same trap `DocumentService.run` closed by being `async`.
 *
 * @template T
 * @param {() => T} work
 * @returns {Promise<T>}
 */
function promised<T>(work: () => T): Promise<T> {
  try {
    return Promise.resolve(work());
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error(String(error)));
  }
}

/**
 * A MuPDF buffer's bytes, owned by the caller, with the buffer released.
 *
 * ## ONE COPY, and it is the binding's
 *
 * `ByteImage` is the document's canonical bytes, held by the service across
 * commands and written to disk by the save pipeline, so it must never be a window
 * onto the engine's memory. The native binding's `asUint8Array()` reads the
 * buffer into a fresh array (`mupdfRaw.ts`, `memory.readU8`, ADR-0124), and
 * `mupdfWriter.test.ts` asserts that ownership on the engine's own answer. Under
 * the WASM engine the same call answered a subarray of the heap, which a later
 * heap growth detached, so this function copied a second time; since ADR-0124
 * that second copy was a whole extra document per serialise, guarded by nothing
 * (the stage audit's YYYYYY-1), and it is gone.
 *
 * The buffer is dropped rather than left to a finaliser, for `pageLinks.ts`'
 * reason: MuPDF's objects hold native memory whose finaliser runs on its own
 * schedule.
 */
export function bufferBytes(buffer: mupdf.Buffer): ByteImage {
  try {
    return buffer.asUint8Array();
  } finally {
    buffer.destroy();
  }
}

/** The document behind a session this adapter opened and has not closed. */
function documentFor(session: MupdfSession): mupdf.PDFDocument {
  const document = documents.get(session);
  if (document === undefined) {
    throw new Error(
      'This MuPDF session was not produced by this adapter, or it has already been closed. ' +
        'Sessions are opened from the canonical bytes and are not transferable.',
    );
  }
  return document;
}

/**
 * Runs `work` against the native document behind a session.
 *
 * The single door between a session token and a `PDFDocument`, and the reason
 * it is here rather than on the seam: `documentFor` is the provenance check, so
 * routing every reader through this keeps *"only this adapter turns a token
 * into a document"* true no matter how many command handlers exist. A getter
 * returning the document would be the same thing with the check optional.
 *
 * Command handlers are the callers. They live in their own modules because a
 * boundary adapter that also implements `rotatePages` is two concerns in one
 * file, and the next command would make it three.
 *
 * @template T
 */
export function withDocument<T>(
  session: MupdfSession,
  work: (document: mupdf.PDFDocument) => T,
): Promise<T> {
  return promised(() => work(documentFor(session)));
}

/**
 * Sessions a removal-purpose command has been applied to.
 *
 * **What it decides since 2026-10-03 is the append, not the collection**
 * ([ADR-0151](../../../docs/DECISIONS/0151-every-full-save-collects-and-a-deleted-page-takes-its-fields.md)):
 * every full save collects, and a session in this set is never saved by
 * appending, because an appended save keeps the prior revision whole. The
 * reasoning below for holding it as state is unchanged.
 *
 * ## Why the state is here and not a parameter on `serialise`
 *
 * [ADR-0045](../../../docs/DECISIONS/0045-a-removals-garbage-collection-belongs-to-the-command.md).
 * MuPDF collects at write time and has no in-session equivalent, so the objects
 * a removal unlinks stay in this document until the session closes — which
 * makes *a removal has happened here* a property of the session rather than of
 * the moment somebody asks for bytes. `CommandBus.execute` serialises **before**
 * apply to mint a checkpoint, so a live-session removal's own execution never
 * asks for bytes at all, and there is no single call site a purpose could ride
 * in on.
 *
 * A `WeakSet` because the key is the session token and the entry must not keep
 * one alive: `close` drops the document, and a session that has been closed can
 * never be serialised again.
 *
 * ## It is one-way, and that is the safe direction
 *
 * Nothing removes a session from this set. A document that has had content
 * removed does not stop having had it — a later ordinary command does not make
 * the orphans safe — so the only transition is *ordinary → removal*, and the
 * absent transition is the one whose bug is a leak.
 */
const removals = new WeakSet<MupdfSession>();

/**
 * The encryption terms a session's serialised bytes are to carry.
 *
 * {@link removals}' shape and its reasoning, with one difference that matters.
 * Measured 2026-09-12: a plain save of a document opened from encrypted bytes
 * **keeps** its encryption, so protection is a property of the write rather
 * than of the page tree, and there is no in-session call that sets it.
 *
 * **Unlike `removals` this is NOT one-way**, and the direction is the point:
 * removing a password is a thing a person does on purpose, so the map holds
 * whichever terms the last protection command asked for — `encrypt=none`
 * included. A `WeakSet`'s *once true, always true* would make removal
 * unsayable.
 *
 * **The values are passwords.** They live here, in the contained host, beside
 * the plaintext the same process is holding, and they reach nothing else: main
 * never sees this map and the capture of the command that wrote it is a refusal
 * (ADR-0055).
 */
const protections = new WeakMap<MupdfSession, { readonly options: string; readonly userPassword: string | undefined }>();

/**
 * Records the MuPDF save terms this session's bytes are to be written with.
 *
 * Takes a composed option string rather than the command, so this module holds
 * no opinion about what protection means — `documentProtection.ts` owns that,
 * including the `/P` arithmetic, and this owns when a serialise applies it.
 *
 * `documentFor` first, so a forged session is refused before anything is
 * recorded — the same provenance check every other member here makes.
 */
export function protectSession(session: MupdfSession, options: string, userPassword?: string): Promise<void> {
  return promised(() => {
    documentFor(session);
    // THE PASSWORD THAT OPENS IT is kept beside the terms, not parsed back out of them: a pdf-lib command reads the
    // document as it will be written, and opening that copy needs it (ADR-0220).
    protections.set(session, { options, userPassword });
  });
}

/**
 * The protection a session stands with: the terms a protection command recorded on it, if any, and whether the
 * session's document is encrypted now, read from its trailer (an owner-only password included, which no password
 * question can see).
 *
 * **Now, not as opened.** Measured 2026-10-05 on this build's MuPDF, a generated document: a serialise with encryption
 * terms installs that encryption in the session's own document, so its trailer gains `/Encrypt` and a later save with
 * no terms keeps the NEW key, not the one the file was opened with. So recording no terms restores nothing once a
 * protect has drawn, and an undo of a protect must say what it wants ({@link restoreSessionProtection}).
 */
export function sessionProtection(
  session: MupdfSession,
): Promise<{ readonly terms: SessionProtectionTerms | undefined; readonly encrypted: boolean }> {
  return promised(() => {
    const document = documentFor(session);
    return { terms: protections.get(session), encrypted: document.getTrailer().get('Encrypt').isDictionary() };
  });
}

/**
 * What a session records of a protection: the writer's options, and the password that opens the result, kept beside the
 * options and not parsed back out of them (ADR-0220). One record, for the protect's undo (ADR-0171) and for a pdf-lib
 * command's re-protection alike, so the two cannot hold different opinions of what a session was protected with (B3a).
 */
export interface SessionProtectionTerms {
  readonly options: string;
  readonly userPassword: string | undefined;
}

/**
 * Puts a session's protection back to `terms`, or to none recorded, which every later serialise then reads: an undo of
 * a protect. `documentFor` first, {@link protectSession}'s reason.
 */
export function restoreSessionProtection(session: MupdfSession, terms: SessionProtectionTerms | undefined): Promise<void> {
  return promised(() => {
    documentFor(session);
    if (terms === undefined) protections.delete(session);
    else protections.set(session, terms);
  });
}

/**
 * Runs `work` and records that this session has had content removed.
 *
 * {@link withDocument}'s shape for a command declaring `purpose: 'removal'`.
 * Separate rather than a flag, so the call reads as what it is at the one place
 * a reviewer meets it, and so the ordinary helper cannot be given a `true` by a
 * caller who has not thought about it.
 *
 * **What stops a future removal command from using the wrong one is not this
 * name.** It is `removalCollects.test.ts`, whose roster is derived from
 * `declaredCommands` — every kind declaring `purpose: 'removal'` owes a case
 * proving its serialised bytes no longer carry what it removed. A command added
 * to that axis arrives owing evidence rather than inheriting this one's.
 *
 * @template T
 */
export function withDocumentRemoving<T>(
  session: MupdfSession,
  work: (document: mupdf.PDFDocument) => T,
): Promise<T> {
  return promised(() => {
    const answer = work(documentFor(session));
    // MARKED AFTER THE WORK, so a mutation that threw does not leave a session
    // collecting for a removal that never happened. `documentFor` refuses an
    // unknown token first, which is what keeps a forged session out of the set.
    removals.add(session);
    return answer;
  });
}

/**
 * Runs `work` against the native documents behind **two** sessions.
 *
 * ## Why this exists rather than nesting {@link withDocument}
 *
 * ADR-0040's cross-document commands need both documents live at once — a
 * graft reads the source while writing the target, so neither can be resolved,
 * used and released before the other. Nesting would work at runtime and types
 * as `Promise<Promise<T>>`, which every caller then has to flatten; and it puts
 * the provenance check for the two sessions at two nesting levels, where one of
 * them is easy to write without.
 *
 * The **same** `documentFor` runs for both, which is the property that matters:
 * *only this adapter turns a token into a document* stays true for the second
 * token as much as the first, so a forged or closed source session is refused
 * exactly as a target one is.
 *
 * ## The two parameters are named, and the order is the command's
 *
 * `target` first, `source` second, matching `Apply`'s
 * `(session, command, source)`. Both are `MupdfSession`, so a transposition is
 * **not** a type error — `engineSeam.ts` says so at `Apply` and it is why the
 * bus passes them positionally from a map keyed by `DocId` rather than by role.
 * Naming them here is what makes a transposed call readable at the one place it
 * could happen.
 *
 * @template T
 */
export function withDocuments<T>(
  target: MupdfSession,
  source: MupdfSession,
  work: (target: mupdf.PDFDocument, source: mupdf.PDFDocument) => T,
): Promise<T> {
  return promised(() => work(documentFor(target), documentFor(source)));
}

/**
 * {@link withDocuments} for a command naming SEVERAL other documents, in its order
 * ([ADR-0152](../../../docs/DECISIONS/0152-a-merge-takes-several-documents-in-one-command.md)): every token is
 * turned into its document by the same `documentFor`, before `work` runs, so a closed or forged one refuses the whole
 * command rather than the part after it.
 *
 * @template T
 */
export function withDocumentList<T>(
  target: MupdfSession,
  sources: readonly MupdfSession[],
  work: (target: mupdf.PDFDocument, sources: readonly mupdf.PDFDocument[]) => T,
): Promise<T> {
  return promised(() =>
    work(
      documentFor(target),
      sources.map((source) => documentFor(source)),
    ),
  );
}

/**
 * A blank PDF, for an operation whose output is a document that did not exist.
 *
 * **Not a session**, and that distinction is the whole reason this is here
 * rather than beside `open`. A `MupdfSession` is a document the kernel owns and
 * an adapter must close; this is a transient the caller serialises and drops
 * within one call. Minting a session for it would put an entry in the
 * provenance map that nothing ever closes.
 *
 * Exported so `pageExtract.ts` can build one without a second
 * `import * as mupdf` — every value import of the binding in this package is a
 * place invariant 20 has to be argued about, and one is enough.
 */
export function newDocument(): mupdf.PDFDocument {
  return new mupdf.PDFDocument();
}

/**
 * Decodes image bytes a person picked.
 *
 * Exported for {@link newDocument}'s reason — one value import of the binding
 * in this package — and it is the second caller that reason anticipated.
 *
 * **The format is SNIFFED here rather than declared by the caller**, which is
 * the opposite of `addImagePage` (`pageImage.ts`), and the difference is which library does
 * the work: `@cantoo/pdf-lib` offers `embedJpg` and `embedPng` as two calls, so
 * something must choose; MuPDF's `Image` takes bytes and decides. A media type
 * carried alongside would be a second opinion about a question this constructor
 * already answers (B3a), and it would be the weaker of the two — a caller reads
 * a file extension, and this reads the bytes.
 *
 * **The decode happens in the engine host**, which is where a hostile image
 * should meet a decoder: invariant 25's containment is exactly what a malformed
 * JPEG is for. It throws on anything it cannot read, and that throw is what
 * validates the file rather than a check anywhere upstream.
 */
export function decodedImage(bytes: Uint8Array): mupdf.Image {
  return new mupdf.Image(bytes);
}

/**
 * What a protected document's writing needs from this module, which owns the maps that hold it (ADR-0220): the terms the
 * session was last asked to protect with, the password that opened it, and the document's bytes with the protection off.
 * `documentProtection.ts` composes what a protected document is written with; none of these maps leaves this file.
 */
export function protectionTermsOf(
  session: MupdfSession,
): { readonly options: string; readonly userPassword: string | undefined } | undefined {
  documentFor(session);
  return protections.get(session);
}

/** The password this session was opened with, or `undefined` where it was opened with none (an empty one included). */
export function heldPasswordOf(session: MupdfSession): string | undefined {
  documentFor(session);
  return heldPasswords.get(session);
}

/**
 * `image`, a protected document's bytes, written readable, in memory, with the password that opens it.
 *
 * **Takes bytes and a password and never a session**, and that is the design: MuPDF writing a document with its
 * encryption off replaces the key of the document it wrote (measured 2026-10-08, the session's `/Encrypt` was gone from
 * its trailer afterwards), so doing it to a live session would leave that session writing every later save unprotected.
 * Here the document is opened, written and destroyed, and nothing a session holds is touched. Its two callers are a
 * pdf-lib command, whose result is protected again before it leaves this process, and a signature on a protected
 * document ({@link appendedUnderKey}), which relies on the copy keeping every object's number: `garbage` alone frees what
 * nothing references and renumbers nothing.
 */
export function unprotectedImage(image: ByteImage, password: string | undefined): Promise<ByteImage> {
  return promised(() => {
    const { document, access } = openPdfFile(image, password);
    try {
      if (!(document instanceof mupdf.PDFDocument)) throw new Error('Opened document is not a PDF, so no PDF writer may act on it.');
      if (access === 0) throw new DocumentLocked(password === undefined ? 'needs-password' : 'wrong-password');
      // NOT {@link FULL_SAVE_TERMS}: a copy that never reaches a file as it is. A pdf-lib result is protected again and
      // saved by the session, which compresses; a signature's revision is appended to the protected file, and a signed
      // document's appended bytes are not to move.
      return bufferBytes(savedBuffer(document, 'garbage,encrypt=none'));
    } finally {
      document.destroy();
    }
  });
}

/**
 * One revision another library wrote on a protected document's readable copy: its bytes, the numbers of the objects it
 * wrote, and the largest number the copy had before it, so a number above it is an object the revision created.
 */
export interface ReadableRevision {
  readonly bytes: ByteImage;
  readonly written: readonly number[];
  readonly existing: number;
}

/**
 * `image`, a protected document's bytes, with one revision appended UNDER ITS OWN KEY: the revision `revise` writes on
 * the readable copy, re-written by MuPDF incrementally
 * ([ADR-0227](../../../docs/DECISIONS/0227-a-signature-on-a-protected-document-is-appended-under-the-files-own-key.md)).
 *
 * **The readable copy is {@link unprotectedImage}'s, and it must keep every object's number**, or an object the revision
 * changed would land on another object here. It does: its `garbage` is MuPDF's first level, which frees what nothing
 * references and renumbers nothing (`pdf-write.c` renumbers from `garbage=compact` up). A signed protected file serialises
 * by appending, so a gap another program left is still there when it is signed, and `protectedSign.test.ts` holds that
 * case.
 *
 * **A created object gets a NEW number here** rather than the one the revision gave it. The readable copy has no
 * `/Encrypt` object, so the revision's next free number can be this file's `/Encrypt`, and writing over it would drop the
 * protection.
 *
 * **`pretty`** is the token shape `@signpdf` reads (ADR-0054 Decision 3): MuPDF's default prints
 * `/ByteRange[0/**********…]` and `/Contents<…>`, which neither `findByteRange` (it splits on spaces) nor `SignPdf.sign`
 * (it searches for `/Contents ` with a space) can find; `pretty` prints both with spaces. MuPDF writes a signature
 * dictionary's `/Contents` in clear and every other string of the revision encrypted (`pdf-crypt.c`, `is_signature`).
 *
 * The two readable images exist only in this process's memory. What this answers is protected.
 */
export async function appendedUnderKey(
  image: ByteImage,
  password: string | undefined,
  revise: (readable: ByteImage) => Promise<ReadableRevision>,
): Promise<ByteImage> {
  const revision = await revise(await unprotectedImage(image, password));
  return promised(() => {
    const target = openedWith(image, password);
    const source = mupdf.PDFDocument.openDocument(revision.bytes, 'application/pdf');
    try {
      if (!(source instanceof mupdf.PDFDocument)) throw new Error('The revised readable copy is not a PDF.');
      // A FILE MUPDF REPAIRED ON OPENING has no intact original to append to. `image` is this build's own serialise, so
      // reaching here is a defect in that serialise rather than something the document did.
      if (!target.canBeSavedIncrementally()) throw new Error('The protected image cannot be appended to.');
      const created = new Map<number, number>();
      for (const number of revision.written) {
        if (number > revision.existing) created.set(number, target.createObject().asIndirect());
      }
      const renumbered = (number: number): number => created.get(number) ?? number;
      for (const number of revision.written) {
        const from = source.newIndirect(number);
        const into = target.newIndirect(renumbered(number));
        into.writeObject(copiedInto(target, from.resolve(), renumbered));
        // RAW, with its own `/Filter`: the bytes are what the revision wrote, and MuPDF encrypts them on the way out.
        if (from.isStream()) into.writeRawStream(from.readRawStream());
      }
      return bufferBytes(appendedBuffer(target, true));
    } finally {
      source.destroy();
      target.destroy();
    }
  });
}

/** `image` opened with `password`, refused as {@link mupdfWriter}'s open refuses one. */
function openedWith(image: ByteImage, password: string | undefined): mupdf.PDFDocument {
  const { document, access } = openPdfFile(image, password);
  if (!(document instanceof mupdf.PDFDocument)) {
    document.destroy();
    throw new Error('Opened document is not a PDF, so no PDF writer may act on it.');
  }
  if (access === 0) {
    document.destroy();
    throw new DocumentLocked(password === undefined ? 'needs-password' : 'wrong-password');
  }
  return document;
}

/**
 * `from`, a direct object of another document, rebuilt in `into`, with every reference renumbered. A dictionary keeps its
 * keys in their order, which `@signpdf` relies on: it takes the first `/Contents ` after the `/ByteRange` it found.
 */
function copiedInto(into: mupdf.PDFDocument, from: mupdf.PDFObject, renumbered: (number: number) => number): mupdf.PDFObject {
  if (from.isIndirect()) return into.newIndirect(renumbered(from.asIndirect()));
  if (from.isDictionary()) {
    const dictionary = into.newDictionary();
    from.forEach((value, key) => {
      dictionary.put(String(key), copiedInto(into, value, renumbered));
    });
    return dictionary;
  }
  if (from.isArray()) {
    const array = into.newArray();
    from.forEach((value) => {
      array.push(copiedInto(into, value, renumbered));
    });
    return array;
  }
  if (from.isName()) return into.newName(from.asName());
  if (from.isString()) return into.newByteString(from.asByteString());
  if (from.isInteger()) return into.newInteger(from.asNumber());
  if (from.isReal()) return into.newReal(from.asNumber());
  if (from.isBoolean()) return into.newBoolean(from.asBoolean());
  return into.newNull();
}

/**
 * THE ONE PLACE A SAVE'S TERMS ARE DECIDED (B3): whether `serialise` appends, the option string it hands MuPDF where it
 * writes whole, and what that means for the document's signatures — which {@link signaturesKeptBySave} answers from the same decision, so *will this save keep
 * the signatures* can never disagree with what the save then writes.
 */
function saveTermsOf(session: MupdfSession): {
  readonly document: mupdf.PDFDocument;
  /** The terms of a WHOLE save of this session: every save that does not append, and the copies written whole anyway. */
  readonly whole: string;
  readonly signatures: number;
  readonly appends: boolean;
  readonly purpose: SavePurpose;
} {
  const document = documentFor(session);
  // EXHAUSTIVE OVER THE UNION rather than an `if`, so a third purpose is a
  // compile error here instead of an option string silently defaulting to the
  // one that keeps what a command removed.
  //
  // BOTH COLLECT (ADR-0151). A plain save wrote every object in the
  // cross-reference table, so a deleted page, a deleted field and its answer
  // went into the file whatever the purpose; measured 2026-10-03, and a
  // collecting save re-encodes a foreign annotation exactly as the plain one
  // did. What the purpose still decides is below: a removal never appends.
  // AND BOTH COMPRESS ({@link FULL_SAVE_TERMS}): a stream this build wrote new is not written raw.
  const options: Record<SavePurpose, string> = { ordinary: FULL_SAVE_TERMS, removal: FULL_SAVE_TERMS };
  const purpose: SavePurpose = removals.has(session) ? 'removal' : 'ordinary';
  // COMPOSED, and the protection goes LAST so a reader of the string meets
  // the purpose first. The two are independent terms of one option list —
  // `garbage` decides what is written, `encrypt=` decides how — and joining
  // them here is what keeps this the one place a save's terms are decided (B3).
  //
  // Absent, the string is exactly what it was: an unprotected document saves
  // with no encryption term, and a document opened from encrypted bytes keeps
  // its encryption by MuPDF's own default. So a session nothing protected is
  // unaffected by this line.
  const protection = protections.get(session)?.options;
  // ADR-0008 RULE 2 — ALWAYS INCREMENTAL WHEN A SIGNATURE MUST SURVIVE — built 2026-09-28. A plain save
  // re-serialises the file and moves the bytes a PKCS#7 signature covers: measured that day, a freshly signed document
  // flushed as a save flushes came back with different bytes and a signature that no longer covered it, so Sign then
  // Save broke the signature just made. An incremental save of the same document returned the SAME bytes, and with a
  // mark added it appended 658 bytes and the signature still covered its revision (`documentSign.test.ts`).
  //
  // ONLY FOR AN ORDINARY SAVE WITH NO PROTECTION CHANGE: a removal must leave no prior revision (rule 1, which wins),
  // and a change of encryption re-encrypts every object — both rewrite the file, and so break a signature by the
  // format's own rule. And only where MuPDF says it can append: a document it repaired on opening has no intact
  // original to append to.
  const signatures = signatureValues(document).length;
  const appends =
    purpose === 'ordinary' && protection === undefined && signatures > 0 && document.canBeSavedIncrementally();
  const whole = [options[purpose], protection ?? ''].filter((term) => term !== '').join(',');
  return { document, whole, signatures, appends, purpose };
}

/**
 * The document's file with its changes appended, checked as another application would read it, the document left as it
 * was.
 *
 * **LEFT AS IT WAS because most of what writes a document is not a save.** An export, a print, a reading of its
 * signatures and main's refreshed image each wrote the changes as a revision of the open document until 2026-12-19, so a
 * signed document that had only been exported carried a revision its owner never saved, with whatever the page held at
 * that moment in it for good. The write is MuPDF's snapshot, which keeps no mark of itself.
 *
 * CHECKED WITH THE SESSION'S PASSWORD: a protected file's page tree may sit in an encrypted object stream, which reads
 * no pages without it (`pagesWithoutRepair`, measured 2026-11-12), and every save of such a file was refused. A document
 * with nothing to append is its own file, and there is nothing to check.
 *
 * @throws {AppendRefused} where the file the append made does not read back as the document
 */
function appendedBytes(session: MupdfSession, document: mupdf.PDFDocument, write: () => mupdf.Buffer): ByteImage {
  const changed = document.hasUnsavedChanges();
  const bytes = bufferBytes(write());
  if (!changed) return bytes;
  const pages = pagesWithoutRepair(bytes, heldPasswords.get(session));
  if (pages !== document.countPages()) throw new AppendRefused(`its own chain reads ${String(pages)} pages`);
  return bytes;
}

/**
 * Makes the bytes a SAVE just appended the session's document, so the next save appends to THEM: the file a person
 * saved is kept byte for byte by the one after it, and each save is a revision of its own.
 *
 * **The mechanism that made this necessary, measured 2026-11-06 on MuPDF 1.28.0** (`appendedSave.test.ts`): after an incremental save into a
 * buffer, MuPDF takes the cross-reference section it just wrote, at its offset in THAT output, as the document's last
 * one, while the next incremental save is still appended to the bytes the document was opened from. So the second save's
 * new section names as its `/Prev` an offset of a file that is not there: on a signed two-page document, the first save's
 * section sat at 18,351 with `/Prev 17922` and opened; the second's sat at 18,352 with `/Prev 18351` and opened with no
 * page tree; the third's had `/Prev 18352`, its own offset, the shape `mupdfOpen.ts` repairs at open. A reader that does
 * not repair it sees a file with no pages.
 *
 * MuPDF's model is that the saved file IS the document after an incremental save (it saves over the file it opened); a
 * save into memory leaves the base behind. Reopening the session from the bytes just written puts the two back together:
 * each save appends to the last, and every earlier one, the signed one included, stays byte for byte. The write no longer
 * leaves the base behind ({@link appendedBytes}), and a save still reopens, because the next is to be a revision of the
 * file this one wrote and not of the one before it. With the password the session was opened with, since a
 * protected document keeps its key across an appended save.
 *
 * **A reopen that fails is a save that failed.** The bytes are not handed out, because a file this build cannot open
 * again is the fault this exists to stop.
 */
function rebasedOn(session: MupdfSession, previous: mupdf.PDFDocument, bytes: ByteImage): void {
  const { document, access } = openPdfFile(bytes, heldPasswords.get(session));
  if (!(document instanceof mupdf.PDFDocument) || access === 0 || document.countPages() !== previous.countPages()) {
    document.destroy();
    throw new AppendRefused('this build cannot open it again with its pages');
  }
  documents.set(session, document);
  previous.destroy();
}

/**
 * How many signatures the document carries, and whether the next save keeps them — Part F's *warn before a
 * signature-breaking save* (`BUILD-PROMPT.md`:618). A save keeps a signature only by appending; so it breaks them
 * exactly where there are any and {@link saveTermsOf} chose not to append — a removal, a change of protection, or a
 * document MuPDF repaired.
 *
 * **NOT whether the save keeps a backup.** That answered from {@link removals} until 2026-10-02, a mark on THIS
 * session, and a restore, an adopt or a host restart builds a new session without it — so a redaction's save backed
 * up the unredacted file (the owner's review of 0.1.9.0). Which save keeps no backup is the document's fact in main
 * ([ADR-0139](../../../docs/DECISIONS/0139-a-removals-save-deletes-the-backups-monstera-made.md)); the mark here
 * answers only whether this session's serialise collects.
 */
export function signaturesKeptBySave(session: MupdfSession): Promise<NextSave> {
  return promised(() => {
    const { signatures, appends } = saveTermsOf(session);
    return { signatures, kept: signatures === 0 || appends };
  });
}

/** What the next save of a session does to its signatures, as {@link signaturesKeptBySave} answers it. */
export interface NextSave {
  readonly signatures: number;
  /** Whether the document's signatures survive it. */
  readonly kept: boolean;
}

export const mupdfWriter: EngineWriter<MupdfSession> = {
  /**
   * Parses `image` into a session.
   *
   * The MIME type is stated rather than sniffed. A filename never selects
   * native code here (invariant 23): the shim names the entry point it wants,
   * and MuPDF's extension-driven writer dispatch — which reaches Tesseract for
   * a path ending `.ocr` — is exactly what that rule keeps closed.
   *
   * The dispatcher's own symbol is deliberately not written here. Invariant 23
   * bans that family from shipped code, the advisory register's reachability
   * walk is a text search that cannot tell a comment from a call, and it
   * expired this verdict when an earlier draft of this line named it. The
   * instrument was right: a comment in a shipped file is shipped text.
   */
  // Every method is `async` so a failure is a REJECTION, never a synchronous
  // throw. The interface promises one; MuPDF throws the other, and a caller
  // writing `.catch()` around a call that throws before returning a promise
  // does not catch it. Mixing the two is the trap `DocumentService.run` closed
  // the same way.
  open(image: ByteImage, password?: string): Promise<MupdfSession> {
    return promised(() => {
      // THE CHAIN'S ONE RULE (`mupdfOpen.ts`), which makes the one password attempt the comment below describes.
      const opened = openPdfFile(image, password);
      const { document } = opened;
      if (!(document instanceof mupdf.PDFDocument)) {
        // `openDocument` is typed as returning the base Document. A non-PDF
        // that parsed would otherwise reach page-tree code assuming PDF objects.
        throw new Error('Opened document is not a PDF, so no PDF writer may act on it.');
      }
      // THE ONE ATTEMPT, and it is made whether or not the document is
      // encrypted — which is what lets this module never call `needsPassword`.
      //
      // `authenticatePassword` answers `1` for a document with no `/Encrypt`
      // dictionary at all, so the unencrypted path is the same call and the
      // same branch rather than a second one guarded by a question. The
      // question is the banned one: `needsPassword()` IS
      // `pdf_authenticate_password(doc, "")`, so asking it here would be this
      // attempt made twice, the second one discarding the first's key
      // (ADR-0055, measured 2026-09-12).
      // TYPED AS THE ENGINE'S NUMBER, narrowed below. `DocumentAccess` does not
      // include `0` on purpose — a refusal produces no session, so no caller
      // can ever hold that value — and declaring the call as it would make the
      // one branch that must exist look like dead code.
      const access: number = opened.access;
      if (access === 0) {
        // Destroyed rather than kept: after a refused attempt the crypt holds
        // a key derived from the wrong password, and the next attempt arrives
        // as a fresh open. Keeping it would be the session ADR-0055 exists to
        // make unreachable.
        document.destroy();
        throw new DocumentLocked(password === undefined ? 'needs-password' : 'wrong-password');
      }
      if (!isDocumentAccess(access)) {
        // AN ANSWER THE ENGINE IS NOT DOCUMENTED TO GIVE. Refused rather than
        // widened: `DocumentAccess` is what the permission rows read, and a
        // value nobody has measured reaching them as a number would be worse
        // than a refusal — a bit this build cannot name is a permission it
        // cannot honestly report.
        document.destroy();
        throw new Error(
          `The engine answered an access this build does not know: ${String(access)}.`,
        );
      }
      // The one place a MupdfSession is minted. Keeping this cast unexported is
      // what makes the brand mean "this adapter produced it".
      const session = { engine: 'mupdf' } as MupdfSession;
      documents.set(session, document);
      accesses.set(session, access);
      if (password !== undefined && password !== '') heldPasswords.set(session, password);
      return session;
    });
  },

  /**
   * The canonical bytes for the session's current state, for a stated purpose.
   *
   * ## The adapter is TOLD the purpose; it does not choose one
   *
   * This comment used to say save mode belongs to the pipeline and *"an adapter
   * that quietly chose one would be a second writer of that concern"*. That
   * sentence is still the rule and this is not a departure from it: the choice
   * is the **command's**, declared once in `commandDeclarations.ts`, and what
   * happens here is the translation of a purpose into one engine's option
   * string — which is the one thing only this module can do
   * ([ADR-0045](../../../docs/DECISIONS/0045-a-removals-garbage-collection-belongs-to-the-command.md)).
   *
   * What changed is where §4's removal row is applied. It read as the disk
   * save's business until it was measured: `bake(false, true)` unlinks nine
   * widgets and the empty option string writes all nine back out, the object
   * count **growing** 49 to 55, so the orphans are in the canonical image long
   * before any file is written.
   *
   * ## Why `garbage` and not `garbage=deduplicate`
   *
   * Measured 2026-09-07, all three of MuPDF's levels leave **zero** widget and
   * field dictionaries: `garbage` and `garbage=compact` answer 22 objects and
   * `garbage=deduplicate` answers 21. The removal is complete at the first
   * level, and the extra levels buy a smaller file rather than a cleaner one —
   * so this asks for exactly what invariant 19 requires and nothing that would
   * make a save's output depend on a size decision nobody took.
   *
   * ## And every full save collects since 2026-10-03
   *
   * ([ADR-0151](../../../docs/DECISIONS/0151-every-full-save-collects-and-a-deleted-page-takes-its-fields.md).)
   * The class was never a removal's: a deleted page, a deleted field and its
   * answer were all written out by the plain save. So no empty option string is
   * left; an appended save, a signed document's, is the one write that does not
   * collect, because collecting would rewrite what a signature covers.
   */
  serialise(session: MupdfSession, options?: SerialiseOptions): Promise<ByteImage> {
    // INSIDE `promised`, as the lookup always was: a session from elsewhere is refused as a REJECTION, never a
    // synchronous throw from a method that answers a promise (the writer's CONTROL cases).
    return promised(() => {
      const { document, whole, appends } = saveTermsOf(session);
      const leftOut = options?.outline === 'left-out';
      // MEASURED BEFORE A COLLECTING SAVE, and refused in words where it would pass the engine's stack (`saveDepth.ts`).
      const writtenWhole = (): mupdf.Buffer => (leftOut ? savedWithoutOutline(document, whole) : savedBuffer(document, whole));
      // A COPY WRITTEN UNCERTIFIED (ADR-0291 Decision 5) is a WHOLE save, never an appended one: an earlier revision
      // would still hold the certification. Only where there is one to take out; otherwise the save is as held.
      const uncertified = options?.certification === 'removed' && docMdpOf(document) !== null;
      const inFull = (): ByteImage => {
        const save = (): mupdf.Buffer => (uncertified ? savedUncertified(document, writtenWhole) : writtenWhole());
        // A FILE A PERSON KEEPS draws Monstera's placed marks by the page (ADR-0287), and the session is put back after.
        return bufferBytes(options?.marks === 'engraved' ? savedEngraved(document, save).saved : save());
      };
      // AND A PERSON WHO CHOSE TO SAVE PAST A REFUSED APPEND (ADR-0291 question 4) is written whole too.
      if (!appends || uncertified || options?.append === 'never') return inFull();
      let bytes: ByteImage;
      try {
        // NOT ENGRAVED: an append exists to keep a signature, and page content changed after one is reported by every
        // validator (Decision 5), so a signed document's marks stay layers.
        bytes = appendedBytes(session, document, () =>
          leftOut ? withoutOutline(document, () => appendedBuffer(document)) : appendedBuffer(document),
        );
      } catch (error) {
        // WRITTEN WHOLE for a reader of the pages, which an append the file could not take is no reason to refuse.
        if (error instanceof AppendRefused && options?.append === 'or-whole') return inFull();
        throw error;
      }
      // ONLY A SAVE GOES ON FROM WHAT IT WROTE: see {@link rebasedOn}.
      if (options?.append === 'saved') rebasedOn(session, document, bytes);
      return bytes;
    });
  },

  /**
   * Releases the native document.
   *
   * Called by `DocumentService`'s teardown, which runs inside the per-document
   * lane after pending work drains — so this cannot land underneath a command
   * still executing against the session.
   */
  close(session: MupdfSession): Promise<void> {
    return promised(() => {
      const document = documentFor(session);
      // Removed BEFORE destroying, so a second close is a named error rather
      // than a second `destroy()` on a freed native document.
      documents.delete(session);
      // The access goes with it, so a closed session cannot be asked what its
      // password bought — the same refusal, from the same cause.
      accesses.delete(session);
      heldPasswords.delete(session);
      document.destroy();
    });
  },
};
