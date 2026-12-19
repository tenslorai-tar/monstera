import type { AnnotationDataFormat, ClientApi, EncodedFormDataFormat, FormPath, FormsLeftOut, PageSet, WordMode } from '@monstera/contract';

import type { ByteImage, LockedReason, MupdfSession, SerialiseOptions } from '../engineSeam.js';
import type { PageImageRequest } from '../pageImages.js';
import type { RegionRequest, RegionSnapshot } from '../pageSnapshot.js';
import { AppendRefused } from '../appendRefused.js';
import { StructureTooDeep } from '../saveDepth.js';
import { type StagedImage, placeStaged } from '../savePipeline.js';
import type { WorkingFile } from './announcedOutput.js';
import type { EngineChannels } from './engineChannels.js';
import type { RemoteSessions, SessionArea } from './remoteEngine.js';

/**
 * `EngineWriter`'s three lifecycle methods against a session an engine host
 * holds (ADR-0023 Decision 10, and Decision 7's verb split).
 *
 * `remoteEngine.ts` is the other half — running a command against a session
 * that already exists. This is how one comes to exist, how its bytes come back,
 * and how it stops existing.
 *
 * ## The images never touch the pipe
 *
 * `open(image)` writes the bytes into a directory the host may **read** and
 * hands over the path; `serialise` asks the host to write into a directory it
 * may **modify** and reads the file back. What crosses the pipe is a path, a
 * name and a count — which is Decision 7 in its own words: *intent and handles
 * cross, document images do not.*
 *
 * Invariant 11 is why this is not negotiable. A 20,000-page document's image is
 * hundreds of megabytes, and a `serialise` per checkpoint is a checkpoint per
 * operation — so the pipe would carry document-scaled bytes per operation. It
 * is not a rarity argument that saves this; it is that nothing crosses.
 *
 * ## Nothing the host says is joined to a path
 *
 * Main mints the output file name and sends it in the request, so the only
 * things arriving from the host are a session id and a byte count. A host that
 * could name the file main reads back could have main open an arbitrary path
 * and take the bytes as the user's document.
 *
 * ## The directories are created before the image is written, and removed on close
 *
 * Their lifetime is the session's, and the failure this closes is not subtle: a
 * snapshot that outlives its session is a copy of the user's document sitting
 * in a directory the contained host can read. `open` removes what it made if
 * anything after the creation fails, and `close` removes them whether or not
 * the host answered — a host that has gone away is exactly the case where the
 * files would otherwise be left.
 */

/** Why a remote lifecycle call failed. */
export class EngineOpenFailed extends Error {
  override readonly name = 'EngineOpenFailed';

  constructor(detail: string) {
    super(
      `The engine host could not open the handed image: ${detail}. This is the DOCUMENT's ` +
        'failure rather than the host\'s — a file that will never parse must not be counted as ' +
        'evidence that the host is unhealthy, or a rebuild-and-retry loop follows.',
    );
  }
}

/**
 * The host refused the open because the document is encrypted.
 *
 * **Its own class rather than an {@link EngineOpenFailed} with a different
 * detail string, and the distinction is the whole feature**: `EngineOpenFailed`
 * means *this document will never parse*, and the supervisor answers it by
 * poisoning the document without a second attempt. An encrypted document parses
 * perfectly as soon as somebody types a password, so poisoning it would refuse
 * every command against a file whose only problem is that nobody has been
 * asked yet — and close-and-reopen, the documented way to clear a poisoning,
 * would produce the identical refusal for ever.
 *
 * Carries the reason and **never the password**
 * ([ADR-0055](../../../../docs/DECISIONS/0055-a-password-crosses-into-the-host-and-unlocking-is-an-open.md)):
 * an error is the value most likely to be logged whole.
 */
export class EngineDocumentLocked extends Error {
  override readonly name = 'EngineDocumentLocked';

  readonly reason: LockedReason;

  constructor(reason: LockedReason) {
    super(
      reason === 'needs-password'
        ? 'The engine host reports the document is encrypted and no password was supplied.'
        : 'The engine host reports the password supplied did not open the document.',
    );
    this.reason = reason;
  }
}

export class EngineSerialiseFailed extends Error {
  override readonly name = 'EngineSerialiseFailed';

  constructor(detail: string) {
    super(`The engine host could not serialise the session: ${detail}.`);
  }
}

/** Whether a staged copy keeps the document's outline or leaves it out (*Save a copy without bookmarks*). */
export type StagedOutline = 'kept' | 'left-out';

/**
 * Whether a staged copy's placed signatures, pictures and barcodes are drawn by the page (`engraved`, a file a person
 * keeps) or left as the session holds them (`as-held`, a copy the application reads back itself), ADR-0287.
 */
export type StagedMarks = 'as-held' | 'engraved';

/**
 * Whether a staged copy keeps the document's certification (`kept`) or is written without it (`removed`), the copy a
 * certified document's change is made on (ADR-0291 Decision 5).
 */
export type StagedCertification = 'kept' | 'removed';

/**
 * How a signed document's staged bytes are written: `SerialiseOptions.append`'s three words, and `when-signed` for its
 * absence (appended, the session left as it was, refused where the file cannot take it, so a person can be asked).
 */
export type StagedAppend = 'when-signed' | NonNullable<SerialiseOptions['append']>;

/** What a staged copy is: every part REQUIRED, so no caller writes a file without saying which (ADR-0287 Decision 6). */
export interface Staging {
  readonly outline: StagedOutline;
  readonly marks: StagedMarks;
  readonly certification: StagedCertification;
  readonly append: StagedAppend;
}

/** The staging an undo checkpoint, a refreshed image and a host's own copy take: the session exactly as held. */
export const AS_HELD: Staging = { outline: 'kept', marks: 'as-held', certification: 'kept', append: 'or-whole' };

/** The staging a file that leaves the application takes, with its outline: an upload, a form's POST, a cloud's copy. */
export const KEPT_FILE: Staging = { outline: 'kept', marks: 'engraved', certification: 'kept', append: 'or-whole' };

/** The document's own SAVE, the one write a signed document's session goes on from. */
export const SAVED_FILE: Staging = { ...KEPT_FILE, append: 'saved' };

/** A file a person keeps, written WHOLE: what they chose past a refused append, knowing it breaks the signature. */
export const KEPT_FILE_WHOLE: Staging = { ...KEPT_FILE, append: 'never' };

/**
 * The host's refusal of a serialise as `main` throws it: the document's depth as the same {@link StructureTooDeep} a
 * local writer throws (`saveDepth.ts`), so a save answers it one way whichever side of the pipe measured; anything else
 * as {@link EngineSerialiseFailed}.
 */
function serialiseRefusal(code: string): Error {
  if (code === 'outline-too-deep' || code === 'structure-too-deep') return new StructureTooDeep(code === 'outline-too-deep');
  // AN APPEND THE FILE COULD NOT TAKE, as the local writer throws it (ADR-0291 question 4).
  if (code === 'append-refused') return new AppendRefused('the engine host found it would not read back');
  return new EngineSerialiseFailed(code);
}

/**
 * The host refused to build a document from the pages it was given.
 *
 * Its own class rather than {@link EngineSerialiseFailed}, and for the reason
 * that class exists at all: the two are distinguishable failures of two
 * operations, and a caller that could not tell them apart would report *this
 * document cannot be written* for a page list the document never had. Both are
 * the DOCUMENT's failure rather than the host's, which is what keeps a
 * rebuild-and-retry loop from following.
 */
/** `engine/form-pages` refused: the page's forms could not be read as pages. */
export class EngineFormPagesFailed extends Error {
  override readonly name = 'EngineFormPagesFailed';

  constructor(detail: string) {
    super(`The engine host could not read the page's forms as pages: ${detail}.`);
  }
}

export class EngineExtractFailed extends Error {
  override readonly name = 'EngineExtractFailed';

  constructor(detail: string) {
    super(`The engine host could not extract the named pages: ${detail}.`);
  }
}

/**
 * The host could not rasterise the region.
 *
 * Its own class for {@link EngineExtractFailed}'s reason: a region with no
 * extent, a scale outside its bounds and a page that displays nothing are all
 * refusals about the REQUEST, and a caller that could not tell them from a save
 * failure would report the document as unwritable.
 */
export class EngineSnapshotFailed extends Error {
  override readonly name = 'EngineSnapshotFailed';

  constructor(detail: string) {
    super(`The engine host could not snapshot that region: ${detail}.`);
  }
}

/**
 * The host could not export a page as an image.
 *
 * Its own class for {@link EngineSnapshotFailed}'s reason: a page the document
 * lacks, a scale or quality outside its bounds and a page past the pixel bound
 * are refusals about the request, not a document that cannot be written.
 */
export class EnginePageImageFailed extends Error {
  override readonly name = 'EnginePageImageFailed';

  constructor(detail: string) {
    super(`The engine host could not export that page as an image: ${detail}.`);
  }
}

/** The host could not write the document as a Word file. `detail` is the host's own code. */
export class EngineWordFailed extends Error {
  override readonly name = 'EngineWordFailed';

  constructor(detail: string) {
    super(`The engine host could not write the document as a Word file: ${detail}.`);
  }
}

/**
 * The host could not write the form's data out.
 *
 * `detail` is the host's own code, so a caller can separate the one refusal
 * with an action attached — `unrepresentable`, meaning XFDF cannot carry a
 * value the other two formats carry — from every other failure. Folding them
 * would tell the user the export failed and nothing they could act on.
 */
export class EngineFormDataExportFailed extends Error {
  override readonly name = 'EngineFormDataExportFailed';

  constructor(readonly detail: string) {
    super(`The engine host could not write the form data out: ${detail}.`);
  }
}

/** An annotation export the host refused, with its code — {@link EngineFormDataExportFailed}'s reason. */
export class EngineAnnotationDataExportFailed extends Error {
  override readonly name = 'EngineAnnotationDataExportFailed';

  constructor(readonly detail: string) {
    super(`The engine host could not write the annotations out: ${detail}.`);
  }
}

/** The host wrote a different number of bytes than the file main read back. */
export class EngineSerialiseMismatch extends Error {
  override readonly name = 'EngineSerialiseMismatch';

  constructor(claimed: number, read: number) {
    super(
      `The host reported writing ${String(claimed)} bytes and the file holds ${String(read)}. ` +
        'These are compared because they fail differently: a host that wrote nothing and a read ' +
        'that found nothing produce the same empty buffer, and only one of them is this side\'s ' +
        'problem.',
    );
  }
}

/**
 * What the host wrote under `name`, as many bytes as it announced and no other number — the ONE way a host's output is
 * taken back. The surface refuses a file of another size before reading it; the length is checked again here, so a
 * surface that did not would still be refused, and no caller spells the comparison of its own. A host that wrote
 * nothing and a read that found nothing are otherwise the same empty buffer, and only one is this side's problem.
 */
export async function takeAnnounced(
  areas: Pick<SessionAreaSurface, 'takeOutput'>,
  area: SessionArea,
  name: string,
  announced: number,
): Promise<ByteImage> {
  const bytes = await areas.takeOutput(area, name, announced);
  if (bytes.length !== announced) throw new EngineSerialiseMismatch(announced, bytes.length);
  return bytes;
}

/**
 * The per-session directories, from whoever creates and grants them.
 *
 * `SessionArea` moved to `remoteEngine.ts` on 2026-08-28: the registry that
 * mints a token holds one now (ADR-0030 Decision 2), so the type belongs beside
 * the registry rather than beside a reader of it.
 */

/**
 * What this adapter needs from the host of the two directories.
 *
 * **`create` and `writeSnapshot` are gone**, and their absence is the decision.
 * Creating the pair and putting the document in it is the supervisor's, through
 * `writeCanonicalImage(supervisor, docId, destination)` — ADR-0023 Decision 14,
 * which refused an accessor on `DocumentService` because a second reference to
 * the image in main is 2.00× of file size against a 1.5× ceiling, measured.
 * This module used to call `writeSnapshot(area, name, image)`, which is that
 * route, and it predates the decision that refused it.
 *
 * What is left is what a *reader* of an existing session needs.
 */
export interface SessionAreaSurface {
  /**
   * Reads back what the host wrote, then deletes it — held to `announced`, the count the host's answer carries, BEFORE
   * anything is read (`readAnnounced`, which the application's surface is). A file of another size is refused unread,
   * because the host is hostile by invariant 25's premise and reading first let it choose what `main` allocates.
   * Callers take it through {@link takeAnnounced}.
   */
  readonly takeOutput: (area: SessionArea, name: string, announced: number) => Promise<ByteImage>;
  /**
   * Copies what the host wrote into `main`'s own storage, held to `announced` as `takeOutput` is, removes the host's
   * file, and answers the copy to be worked on in place a range at a time (`copyAnnounced`, ADR-0248): for output
   * `main` must change but should not hold whole, which is a signature's prepared file.
   */
  readonly takeOutputFile: (area: SessionArea, name: string, announced: number) => Promise<WorkingFile>;
  /**
   * Moves what the host wrote to `destination`, which `main` chose, and answers its size — never reading it
   * ([ADR-0121](../../../docs/DECISIONS/0121-main-never-holds-two-images.md)): a checkpoint is the host's serialise,
   * and reading it into `main` only to write it out again is the second image the budget exists to refuse.
   */
  readonly moveOutput: (area: SessionArea, name: string, destination: string) => Promise<number>;
  /** Removes what the host wrote under `name`, if it is still there. Never throws on absence. */
  readonly removeOutput: (area: SessionArea, name: string) => Promise<void>;
  /** Removes both directories and everything under them. Must not throw. */
  readonly remove: (area: SessionArea) => Promise<void>;
  /**
   * A fresh name for a file inside a granted directory.
   *
   * Injected so a proof can make it deterministic, and because *what a handed
   * name may look like* is a rule the directory factory already owns — a second
   * spelling of it here would be the B3a defect (see `hostDacl.ts`'s note on
   * one resolver, two callers).
   */
  readonly mintName: () => string;
}

/**
 * What a session that already EXISTS supports: its bytes back, and its end.
 *
 * **No `open`.** A registered writer supplies `serialise` and the command
 * members and nothing else (ADR-0030 Decision 1), because those are what
 * `CommandBus` calls; a session comes into existence through the supervisor, in
 * the process that can create a contained host. Typing this as
 * `EngineWriter<MupdfSession>` is what forced an `open(image)` here that could
 * only be implemented the one way ADR-0023 Decision 14 had already refused.
 */
export interface RemoteMupdfLifecycle {
  /** The canonical bytes for the session's current state; with `marks: 'engraved'`, a file a person keeps (ADR-0287). */
  readonly serialise: (session: MupdfSession, options?: SerialiseOptions) => Promise<ByteImage>;
  /**
   * The session's current bytes at `destination`, moved there from the host's output and never read by `main`
   * (ADR-0121) — what a checkpoint is made from. The count is the host's, checked against the file that moved.
   */
  readonly serialiseInto: (session: MupdfSession, destination: string) => Promise<number>;
  /**
   * The session's current bytes, serialised by the host and LEFT in its output directory until placed or discarded
   * (ADR-0121's addendum) — what a save flushes, so an engine failure is heard before the disk is touched.
   */
  readonly stage: (session: MupdfSession, staging: Staging) => Promise<StagedImage>;
  /**
   * The document as a Word file, composed by the host and LEFT in its output directory until placed or discarded —
   * {@link stage}'s shape, so `main` moves the package and never reads it (ADR-0072's amendment of 2026-10-01).
   */
  readonly word: (session: MupdfSession, mode: WordMode, pages: PageSet) => Promise<StagedImage>;
  /**
   * The bytes of a NEW document made of the named pages.
   *
   * **Not lifecycle**, and it sits here anyway because the machinery is
   * `serialise`'s exactly: mint an output name, ask the host, read the file
   * back out of the granted area, and refuse a count that disagrees with what
   * arrived. A second module would be a second copy of that four-step dance
   * (B3a), and the alternative — reaching into `areas` from somewhere else —
   * is the one thing that would make the granted directory reachable from two
   * places.
   *
   * The source document is not modified; this produces a second document's
   * bytes and hands them to main, which writes them where the user chose.
   */
  readonly extract: (session: MupdfSession, pages: PageSet, marks: StagedMarks) => Promise<ByteImage>;
  /**
   * One page's form placements that show text, as a document of one page per placement and each placement's path
   * (ADR-0269), {@link extract}'s route: built in the host, taken from its output directory by count. A page with none
   * answers no bytes and no path.
   */
  readonly formPages: (session: MupdfSession, page: number) => Promise<{ readonly bytes: ByteImage; readonly paths: readonly FormPath[]; readonly left: FormsLeftOut }>;
  /**
   * The PNG bytes of a region of one page.
   *
   * {@link extract}'s reason for being here, one step stronger: a raster must
   * not cross the pipe at all, so the four-step dance through the granted area
   * is not merely convenient — it is the mechanism that keeps §9.17's *no
   * raster crosses* true while a snapshot exists.
   */
  readonly snapshot: (
    session: MupdfSession,
    request: RegionRequest,
  ) => Promise<RegionSnapshot>;
  /**
   * The form's data, encoded.
   *
   * The third caller of the same four-step dance, and the reason is the first
   * one's: the bytes are built where the engine is, land in the granted area,
   * and are read back out with the count checked.
   */
  readonly exportFormData: (
    session: MupdfSession,
    format: EncodedFormDataFormat,
    /** The fields a submission names; every field where absent (ADR-0259 Decision 6). */
    fields?: readonly string[],
  ) => Promise<ByteImage>;
  /** The annotations, encoded — the form data's dance (ADR-0077). */
  readonly exportAnnotationData: (session: MupdfSession, format: AnnotationDataFormat) => Promise<ByteImage>;
  /**
   * One whole page, encoded as an image.
   *
   * The fourth caller of the same dance, for the snapshot's reason: a raster
   * never crosses the pipe.
   */
  readonly pageImage: (session: MupdfSession, request: PageImageRequest) => Promise<ByteImage>;
  /** Ends the session on the host and removes its granted pair. */
  readonly close: (session: MupdfSession) => Promise<void>;
}

/**
 * @param client the engine host's channels, through the contract's own
 *   validating client.
 * @param sessions main's token registry — the same one `remoteMupdfExecution`
 *   uses, so a token minted there is one this can read an area for.
 * @param areas how the granted directories are reached and removed.
 */
export function remoteMupdfLifecycle(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
  areas: SessionAreaSurface,
): RemoteMupdfLifecycle {
  /**
   * The host serialises into its output directory and answers a count; the bytes stay there until placed. Placing
   * moves them and checks the count against what moved; discarding removes them if they were never placed — a whole
   * copy of the document where the contained host may read it, otherwise.
   */
  const stage = async (session: MupdfSession, { outline, marks, certification, append }: Staging): Promise<StagedImage> => {
    const area = sessions.areaFor(session);
    const into = areas.mintName();
    const answer = await client['engine/serialise']({
      session: sessions.handleFor(session),
      into,
      ...(outline === 'left-out' ? { outline } : {}),
      ...(marks === 'engraved' ? { marks } : {}),
      ...(certification === 'removed' ? { certification } : {}),
      ...(append === 'when-signed' ? {} : { append }),
    });
    if (!answer.ok) throw serialiseRefusal(answer.error.code);
    const byteLength = answer.value.bytes;
    return {
      byteLength,
      place: async (destination) => {
        const moved = await areas.moveOutput(area, into, destination);
        if (moved !== byteLength) throw new EngineSerialiseMismatch(byteLength, moved);
      },
      discard: () => areas.removeOutput(area, into),
    };
  };

  return {
    serialise: async (session, options) => {
      const area = sessions.areaFor(session);
      const into = areas.mintName();
      const answer = await client['engine/serialise']({
        session: sessions.handleFor(session),
        into,
        ...(options?.outline === undefined ? {} : { outline: options.outline }),
        ...(options?.marks === undefined ? {} : { marks: options.marks }),
        ...(options?.certification === undefined ? {} : { certification: options.certification }),
        ...(options?.append === undefined ? {} : { append: options.append }),
      });
      if (!answer.ok) throw serialiseRefusal(answer.error.code);
      return takeAnnounced(areas, area, into, answer.value.bytes);
    },

    // `serialise`'s dance with a MOVE where it reads, and the same count check against what moved.
    stage: (session, staging) => stage(session, staging),

    // `stage`'s dance with a different producer: the host composes the package into its output directory.
    word: async (session, mode, pages) => {
      const area = sessions.areaFor(session);
      const into = areas.mintName();
      const answer = await client['engine/word']({ session: sessions.handleFor(session), mode, into, pages });
      if (!answer.ok) throw new EngineWordFailed(answer.error.code);
      const byteLength = answer.value.bytes;
      return {
        byteLength,
        place: async (destination) => {
          const moved = await areas.moveOutput(area, into, destination);
          if (moved !== byteLength) throw new EngineSerialiseMismatch(byteLength, moved);
        },
        discard: () => areas.removeOutput(area, into),
      };
    },
    // A CHECKPOINT IS THE SESSION AS HELD: undo rebuilds the session from it (ADR-0287's routes).
    serialiseInto: async (session, destination) => placeStaged(await stage(session, AS_HELD), destination),

    extract: async (session, pages, marks) => {
      const area = sessions.areaFor(session);
      const into = areas.mintName();
      const answer = await client['engine/extract']({
        session: sessions.handleFor(session),
        // COPIED, so the request holds its own array and not the caller's.
        pages: [...pages],
        into,
        ...(marks === 'engraved' ? { marks } : {}),
      });
      if (!answer.ok) throw new EngineExtractFailed(answer.error.code);
      return takeAnnounced(areas, area, into, answer.value.bytes);
    },

    formPages: async (session, page) => {
      const area = sessions.areaFor(session);
      const into = areas.mintName();
      const answer = await client['engine/form-pages']({ session: sessions.handleFor(session), page, into });
      if (!answer.ok) throw new EngineFormPagesFailed(answer.error.code);
      // NOTHING WRITTEN where the page draws no form showing text, so nothing to take.
      if (answer.value.paths.length === 0) return { bytes: new Uint8Array(), paths: [], left: answer.value.left };
      return { bytes: await takeAnnounced(areas, area, into, answer.value.bytes), paths: answer.value.paths, left: answer.value.left };
    },

    snapshot: async (session, request) => {
      const area = sessions.areaFor(session);
      const into = areas.mintName();
      const answer = await client['engine/snapshotRegion']({
        session: sessions.handleFor(session),
        page: request.page,
        ...(request.rect === undefined ? {} : { rect: request.rect }),
        scale: request.scale,
        into,
      });
      if (!answer.ok) throw new EngineSnapshotFailed(answer.error.code);
      // HELD TO THE COUNT like every output, and worth more here: a PNG main never looks inside is one whose truncation
      // nothing else would notice until somebody opened the file.
      return {
        png: await takeAnnounced(areas, area, into, answer.value.bytes),
        crop: answer.value.crop,
        rotation: answer.value.rotation,
        origin: answer.value.origin,
      };
    },

    exportFormData: async (session, format, fields) => {
      const area = sessions.areaFor(session);
      const into = areas.mintName();
      const answer = await client['engine/exportFormData']({
        session: sessions.handleFor(session),
        format,
        ...(fields === undefined ? {} : { fields }),
        into,
      });
      if (!answer.ok) throw new EngineFormDataExportFailed(answer.error.code);
      return takeAnnounced(areas, area, into, answer.value.bytes);
    },

    exportAnnotationData: async (session, format) => {
      const area = sessions.areaFor(session);
      const into = areas.mintName();
      const answer = await client['engine/exportAnnotations']({
        session: sessions.handleFor(session),
        format,
        into,
      });
      if (!answer.ok) throw new EngineAnnotationDataExportFailed(answer.error.code);
      return takeAnnounced(areas, area, into, answer.value.bytes);
    },

    pageImage: async (session, request) => {
      const area = sessions.areaFor(session);
      const into = areas.mintName();
      const answer = await client['engine/pageImage']({
        session: sessions.handleFor(session),
        page: request.page,
        format: request.format,
        scale: request.scale,
        quality: request.quality,
        into,
      });
      if (!answer.ok) throw new EnginePageImageFailed(answer.error.code);
      return takeAnnounced(areas, area, into, answer.value.bytes);
    },

    close: async (session) => {
      // READ BEFORE THE CALL, because `release` below makes it unreadable and
      // the `finally` needs it. This is also the statement that used to throw
      // for every session the composition root opened — `close` read the
      // adapter's private map as its FIRST statement exactly as `serialise`
      // did, and the first write-up of that finding named `serialise` and
      // stopped there (ADR-0030 Decision 2).
      const area = sessions.areaFor(session);
      try {
        // The ANSWER is not checked, and that is deliberate: there is nothing
        // this side would do differently for a session the host has already
        // forgotten or a host that has died — both hold nothing.
        //
        // The `try` is not about the answer. It is about the CALL, which is a
        // different failure with a different shape: a handler that throws is
        // caught by `wrapHandler` and comes back as a Result, but a transport
        // that has gone — a dead host, a closed pipe, a call that will never be
        // answered — REJECTS. That is the only path between here and the
        // cleanup below, and it is precisely the case where the files would
        // otherwise be left on disk.
        await client['engine/close']({ session: sessions.handleFor(session) });
      } finally {
        sessions.release(session);
        await areas.remove(area);
      }
    },
  };
}
