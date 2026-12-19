import {
  ANSWER_TOO_LARGE,
  type ClientApi,
  type Command,
  type CommandOfKind,
  ENGINE_ANSWER_FILE_MAX_BYTES,
  type FormDataImportFormat,
  type AnnotationDataFormat,
  type AnnotationImportReport,
} from '@monstera/contract';
import type { ImportReport } from '../formData.js';

import type { CommandExecution, KindsRoutedTo } from '../commandSpecs.js';
import type { AccessibilitySpot, HUMAN_CHECKS } from '../accessibilityRules.js';
import type { FoundBarcode } from '../barcodeReader.js';
import type { CaptureResult, CommandPrior } from '../commandLog.js';
import { declaredCommands } from '../commandDeclarations.js';
import { type MupdfSession, NO_BOXES, type PreReadValue } from '../engineSeam.js';
import type { PageRuns } from '../operatorEdit.js';
import { BlockUnchangedError, EditRefusedError, TextNotWritableError } from '../textEditRefusals.js';
import type { DuplicatePageGroup } from '../pageDuplicates.js';
import type { PageGeometryReader } from '../pageGeometry.js';
import type { ReadSignature, SignatureFacts } from '../signatureRead.js';
import type { PdfLibHost } from '../pdfLibWriter.js';
import type { SignatureHost } from '../documentSign.js';
import {
  type EngineChannels,
  type MupdfWireCommand,
  isFileRouted,
  splitAsset,
  splitPlaceholderAsset,
  taggedPrior,
} from './engineChannels.js';
import { hostRefusalFor } from './hostRefusals.js';
import type { BoundedPageText } from './pageTextBound.js';
import { EngineSerialiseMismatch, type SessionAreaSurface, takeAnnounced } from './remoteLifecycle.js';
import type {
  HostDestinationsReader,
  HostAnnotationsReader,
  HostAnnotationRecordsReader,
  HostAnnotationWordsReader,
  HostButtonActionsReader,
  HostFieldPropertiesReader,
  HostFlatFieldsReader,
  HostFontsReader,
  HostDocumentInformationReader,
  HostFormFieldsReader,
  HostLayersReader,
  HostPageMarksReader,
  HostLinkAddressReader,
  HostOcrReader,
  HostPageFillsReader,
  HostScanTablesReader,
  HostPageAdjustmentReader,
  HostPageLinksReader,
  HostPageRewriteReader,
  HostPageTextReader,
  HostTextClipsReader,
  HostTextFacesReader,
  HostWordBoxesReader,
  HostBlockFacesReader,
} from './engineHandlers.js';

/**
 * Running commands against a session an engine host holds (ADR-0023 Decision
 * 10, second half).
 *
 * `localMupdfExecution` looks a spec up and calls it against a document in this
 * process. This one sends the command and the **host's** local execution
 * performs that same lookup against its own live session — one implementation
 * per command, executed where the session is, rather than two opinions about
 * what a command means (B3a).
 */

/** The host no longer holds this session. */
export class EngineSessionGone extends Error {
  override readonly name = 'EngineSessionGone';

  constructor(channel: string) {
    super(
      `The engine host does not hold this session (${channel}). A host that died and was ` +
        'rebuilt holds none of the sessions the previous one minted, so this is an outcome the ' +
        'supervisor answers with a rebuild rather than a defect.',
    );
  }
}

/** A call the host refused for a reason this side did not declare. */
export class EngineCallFailed extends Error {
  override readonly name = 'EngineCallFailed';
  /**
   * The refusal the host named, as a field rather than only inside the message:
   * a caller that must answer one refusal and let every other one through reads
   * this, never a substring.
   */
  readonly code: string;

  constructor(channel: string, code: string) {
    super(`The engine host refused ${channel}: ${code}`);
    this.code = code;
  }
}

/**
 * Main's side of session identity (ADR-0023 Decision 10b).
 *
 * **The host mints and owns the identity; main holds a token it cannot
 * dereference.** The wire handle lives in a `WeakMap` *beside* the token rather
 * than on it, which is `mupdfWriter`'s shape and for the same two reasons: a
 * structural `{ engine: 'mupdf' }` satisfies `MupdfSession`, so provenance has
 * to be map membership rather than a property; and a token that has been
 * released is still a valid token, which a brand cannot express and a map can.
 *
 * A main-side object carrying the handle as a field would be the alternative,
 * and it is the one Decision 10b names as wrong: two writers of one identity,
 * with main free to construct a handle the host never issued.
 */
export interface RemoteSessions {
  /**
   * Records a handle the host issued **and the area its bytes travel through**,
   * returning the token main holds.
   *
   * The area arrives here rather than being kept by whoever opened, because a
   * token stands for both halves and one registry has to own the pair
   * ([ADR-0030](../../../../docs/DECISIONS/0030-a-remote-writer-does-not-open-from-an-image.md)
   * Decision 2). `remoteMupdfLifecycle` kept it in a module-private `WeakMap`
   * populated only inside its own `open`, so a session opened anywhere else —
   * which is where every session now comes from — threw from `serialise` **and**
   * from `close`, each on its first statement.
   */
  readonly adopt: (handle: string, area: SessionArea) => MupdfSession;
  /** The handle behind a token this registry adopted and has not released. */
  readonly handleFor: (session: MupdfSession) => string;
  /** The granted directories behind that token. Same lifetime, same refusal. */
  readonly areaFor: (session: MupdfSession) => SessionArea;
  /**
   * The granted directories behind a HANDLE, for the one caller that holds a handle rather than a token: the host
   * client taking a file-routed answer, which sees only the params it sent (ADR-0125). The same entry `areaFor`
   * reads, released with it, so a handle this registry no longer holds has no area by either route.
   */
  readonly areaForHandle: (handle: string) => SessionArea | undefined;
  /** Forgets a token. A later call through it is refused rather than reusing a handle. */
  readonly release: (session: MupdfSession) => void;
}

/**
 * The per-session directories, from whoever creates and grants them.
 *
 * Injected as an interface rather than imported, and that is a boundary rather
 * than a preference: creating a directory with a DACL is Win32 work that lives
 * in `apps/desktop`, which `packages/kernel` may not import. It is also what
 * lets every case in this module's proof run against ordinary temp directories
 * with no container in sight.
 *
 * Declared here rather than beside the lifecycle that reads it, because the
 * registry above is what holds one now.
 */
export interface SessionArea {
  /** The directory the host may READ. Main writes the canonical image here. */
  readonly snapshotDirectory: string;
  /** The directory the host may MODIFY. It writes serialised bytes here. */
  readonly outputDirectory: string;
}

/**
 * Writing a command's asset into the directory the host reads, and taking it
 * away again
 * ([ADR-0044](../../../../docs/DECISIONS/0044-an-image-reaches-the-engine-the-way-the-document-does.md)).
 *
 * Injected for {@link SessionArea}'s reason and one more that is specific to
 * this: **the name has to satisfy a schema declared in this package and a
 * directory policy declared in `apps/desktop`**, and only one of those two can
 * be checked here. `sessionDirectoryName` already mints names that pass both,
 * so `name` is asked for rather than composed — a second minting rule here
 * would be a second opinion about what the host will accept (B3a), agreeing
 * with the first until one of them changes.
 *
 * `write` takes a directory and a name rather than a path for
 * `HostFilesystem.readSnapshot`'s reason on the other side of the pipe: the two
 * halves of an asset's address come from different places, and joining them is
 * the shell's job because the shell is where a path may be spelt.
 */
export interface SessionAssets {
  /** Writes bytes into a granted directory, under a name from {@link name}. */
  readonly write: (directory: string, name: string, bytes: Uint8Array) => Promise<void>;
  /** Removes one. Called from a `finally`, so it must not throw on absence. */
  readonly remove: (directory: string, name: string) => Promise<void>;
  /** A fresh name the engine host's own schema accepts. */
  readonly name: () => string;
}

/** A token whose handle this registry does not hold. */
export class UnknownRemoteSession extends Error {
  override readonly name = 'UnknownRemoteSession';

  constructor() {
    super(
      'This session token was not adopted by this registry, or it has already been released. ' +
        'Tokens are minted from a handle the host issued and are not transferable between hosts.',
    );
  }
}

/**
 * A handle the host issued while this registry already holds it (CR-SEC-10).
 *
 * The host mints the handle and is hostile by invariant 25, and the host's own `issue` refuses a collision
 * (`hostSessions.ts`). A second document adopted under the first's handle would point the first's lookups at the
 * second's directories — its prior-state parameters written where the other document's host reads, its answers read
 * from the other's output — and releasing either would strand the other. So it is refused, and the caller ends the
 * connection: a peer that issues one handle twice has stopped being one we understand.
 */
export class DuplicateRemoteSession extends Error {
  override readonly name = 'DuplicateRemoteSession';

  constructor() {
    super('The engine host issued a session handle this registry already holds, so the host is not to be believed.');
  }
}

/**
 * @returns a registry with no sessions in it.
 */
export function createRemoteSessions(): RemoteSessions {
  const held = new WeakMap<MupdfSession, { handle: string; area: SessionArea }>();
  // THE SAME ENTRIES, keyed the other way — set and cleared beside `held`, so the two lookups cannot disagree.
  const byHandle = new Map<string, SessionArea>();
  return {
    adopt: (handle, area) => {
      // A HANDLE ALREADY HELD IS REFUSED, before anything is set: overwriting `byHandle` is the aliasing itself.
      if (byHandle.has(handle)) throw new DuplicateRemoteSession();
      // The same mint `mupdfWriter.open` makes, and the same reason it is a cast
      // rather than a constructor: the brand exists so nothing outside an
      // adapter can produce one, and an exported mint would be exactly that.
      const session = { engine: 'mupdf' } as MupdfSession;
      held.set(session, { handle, area });
      byHandle.set(handle, area);
      return session;
    },
    areaForHandle: (handle) => byHandle.get(handle),
    handleFor: (session) => {
      const entry = held.get(session);
      if (entry === undefined) throw new UnknownRemoteSession();
      return entry.handle;
    },
    areaFor: (session) => {
      // ONE REFUSAL FOR ONE IDENTITY. A token whose handle this registry does
      // not hold has no area either, and the two answering differently is how a
      // session becomes valid for one operation and not another.
      const entry = held.get(session);
      if (entry === undefined) throw new UnknownRemoteSession();
      return entry.area;
    },
    release: (session) => {
      const entry = held.get(session);
      if (entry !== undefined) byHandle.delete(entry.handle);
      held.delete(session);
    },
  };
}

/**
 * Unwraps a `Result`, turning a declared failure into a named throw.
 *
 * At module scope because a **second** caller arrived — the geometry reader
 * below — and a private copy in each would be two opinions about which code the
 * supervisor may act on. `no-such-session` is the one the supervisor rebuilds
 * for (Decision 9), so the mapping from a code to a class is exactly the kind of
 * rule B3a says lives once with callers.
 *
 * @param channel the channel name, carried into the throw so a failure names
 *   what was asked rather than only what went wrong.
 */
function answered<T>(
  channel: string,
  result: { ok: true; value: T } | { ok: false; error: { code: string } },
): T {
  if (result.ok) return result.value;
  if (result.error.code === 'no-such-session') throw new EngineSessionGone(channel);
  throw new EngineCallFailed(channel, result.error.code);
}

// NO pdf-lib KIND READS A PAGE'S RUNS: `engine/applyPdfLib` carries an outline or a recognition and nothing else.
const _noPdfLibKindReadsRuns: Extract<(typeof declaredCommands)[KindsRoutedTo<'pdf-lib'>]['reads'], 'pageRuns'> extends never
  ? true
  : never = true;

/** Why a file-routed kind's capture records nothing: its route, which `engineChannels.ts` ties to a checkpoint undo. */
const FILE_ROUTED_CAPTURE =
  'a command carried by engine/apply-file is undone by its checkpoint, since engine/capture is framed and cannot carry it';

/**
 * A capture that answered `answer-too-large` (ADR-0125), as the bus's own outcome for a prior it cannot record.
 *
 * The prior state is larger than the ceiling a capture crosses under — a per-page prior over a selection near the
 * command's own bound, or a document carrying long strings where a prior reads them. That is a prior this build cannot
 * RECORD, and the bus already answers that with a checkpoint (`captured: false`), as it does for a `/Rotate` it cannot
 * read. Failing the command instead would refuse a person their edit because its undo record is large. Both remote
 * captures take this one function, so the two writers cannot answer the same outcome two ways (B3a).
 *
 * @returns the refusal to record, or `undefined` for any other answer — which the caller unwraps as it did before
 */
export function priorTooLargeToRecord(
  result: { ok: true } | { ok: false; error: { code: string } },
): { captured: false; reason: string } | undefined {
  return !result.ok && result.error.code === ANSWER_TOO_LARGE
    ? {
        captured: false,
        reason: `the prior state is larger than the ${String(ENGINE_ANSWER_FILE_MAX_BYTES)}-byte ceiling a capture crosses under`,
      }
    : undefined;
}

/**
 * Reading a session's page geometry from the process that holds it.
 *
 * A sibling of {@link remoteMupdfExecution} rather than a member of it, and the
 * split is ADR-0030 Decision 1's: a registered writer carries `serialise` plus
 * the command members **because those are what `CommandBus` calls**. Nothing in
 * the bus reads geometry — it is a query (§2, *"reads are queries"*) — so
 * putting it on the writer would widen the one type whose membership rule is
 * *the bus calls this*.
 *
 * @param client the engine host's channels, through the contract's own
 *   validating client — so a malformed answer is rejected at the boundary
 *   wrapper rather than by a second parse here (B3a).
 * @param sessions main's token registry.
 */
export function remoteMupdfGeometry(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
): PageGeometryReader {
  return async (session, pages) =>
    answered(
      'engine/page-geometry',
      await client['engine/page-geometry']({ session: sessions.handleFor(session), pages }),
    );
}

/**
 * Reading one page's structured text from the process that holds the session.
 *
 * {@link remoteMupdfGeometry}'s sibling, for the same reason and by the same
 * split: text is a query, so it does not belong on the writer whose membership
 * rule is *the bus calls this*.
 *
 * **It returns the JSON rather than a parsed page.** `parsePageText` runs here,
 * on a string the host produced, so there is exactly one reader of MuPDF's
 * format and no second format for its answer. (The Word export calls the same
 * reader inside the host, where it composes a file main moves unread — ADR-0072's
 * amendment of 2026-10-01.)
 *
 * @param client the engine host's channels, through the contract's own
 *   validating client — so a malformed answer is rejected at the boundary
 *   wrapper rather than by a second parse here (B3a).
 * @param sessions main's token registry.
 */
export function remoteMupdfPageText(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
): RemotePageTextReader {
  return async (session, page, read) =>
    answered(
      'engine/page-text',
      await client['engine/page-text']({ session: sessions.handleFor(session), page, read }),
    );
}

/**
 * THE TEXT LAYER'S READ over the boundary: one page's substrate JSON and its letters
 * ([ADR-0280](../../../../docs/DECISIONS/0280-the-text-layer-places-each-letter-where-the-engine-reads-it.md), its
 * second and fourth corrections).
 *
 * The round trip every file beside an answer takes: a name minted here, the channel told to write the letters there,
 * and the file taken back held to exactly the count the host announced (`takeAnnounced`), which reads it and removes
 * it. ON EVERY OTHER PATH IT IS REMOVED HERE: a call that fails or a host that ends mid-answer may have written it
 * before the answer was lost, an answer that names no letters leaves a file nobody would take, and a file of another
 * size is refused unread. `removeOutput` never throws on absence, so removing what was never written costs nothing.
 *
 * An answer with no letters is not an error: the host is hostile by invariant 25, and the page is placed as today.
 */
export function remoteMupdfPageTextLayer(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
  areas: Pick<SessionAreaSurface, 'mintName' | 'takeOutput' | 'removeOutput'>,
): RemotePageTextLayerReader {
  return async (session, page) => {
    const area = sessions.areaFor(session);
    const into = areas.mintName();
    let answer: BoundedPageText & { readonly letters?: { readonly bytes: number; readonly walked: number } };
    try {
      answer = answered(
        'engine/page-text',
        await client['engine/page-text']({ session: sessions.handleFor(session), page, read: 'substrate', letters: into }),
      );
    } catch (error) {
      await areas.removeOutput(area, into);
      throw error;
    }
    const { letters, ...text } = answer;
    if (letters === undefined) {
      await areas.removeOutput(area, into);
      return { ...text, letters: null };
    }
    try {
      return { ...text, letters: { bytes: await takeAnnounced(areas, area, into, letters.bytes), walked: letters.walked } };
    } catch (error) {
      await areas.removeOutput(area, into);
      throw error;
    }
  };
}

/** The text layer's read as the host answered it: the page's text, and its letters where the host wrote them. */
export type RemotePageTextLayerReader = (
  session: Parameters<HostPageTextReader>[0],
  page: number,
) => Promise<BoundedPageText & { readonly letters: { readonly bytes: Uint8Array; readonly walked: number } | null }>;

/**
 * One page's text as the host answered it: MuPDF's JSON, and whether it is the part of the page one answer carries
 * rather than the whole (`pageTextBound.ts`).
 */
export type RemotePageTextReader = (
  session: Parameters<HostPageTextReader>[0],
  page: number,
  read: Parameters<HostPageTextReader>[2],
) => Promise<BoundedPageText>;

/**
 * One page's links, over the boundary.
 *
 * The sibling of {@link remoteMupdfPageText}, and it returns the shape rather
 * than a string for the reason the channel gives: a link is not a format
 * anybody owns, so there is nothing to keep a second reader away from.
 *
 * @param client the engine host's channels, through the contract's own
 *   validating client — so a malformed answer is rejected at the boundary
 *   wrapper rather than by a second parse here (B3a).
 * @param sessions main's token registry.
 */
export function remoteMupdfPageLinks(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
): HostPageLinksReader {
  return async (session, page) =>
    answered(
      'engine/page-links',
      await client['engine/page-links']({ session: sessions.handleFor(session), page }),
    );
}

/**
 * One link's whole address, over the boundary (ADR-0167). The host's two refusals by name come back as the values
 * the local reader answers, so main decides on one shape whichever side read it.
 */
export function remoteMupdfLinkAddress(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
): HostLinkAddressReader {
  return async (session, page, index) => {
    const result = await client['engine/link-address']({ session: sessions.handleFor(session), page, index });
    if (!result.ok && result.error.code === 'no-such-link') return { kind: 'no-such-link' };
    if (!result.ok && result.error.code === 'address-too-long') return { kind: 'too-long' };
    return { kind: 'address', uri: answered('engine/link-address', result).uri };
  };
}

/**
 * One page's filled shapes, over the boundary — {@link remoteMupdfPageLinks}' shape, for its
 * reason: the host builds a shape this build owns, and the client's schema bounds it.
 */
export function remoteMupdfPageFills(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
): HostPageFillsReader {
  return async (session, page) =>
    answered(
      'engine/page-fills',
      await client['engine/page-fills']({ session: sessions.handleFor(session), page }),
    ).fills;
}

/** One scanned page's ruled tables, over the boundary (ADR-0233) — {@link remoteMupdfPageFills}' shape, for its reason. */
export function remoteMupdfScanTables(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
): HostScanTablesReader {
  return async (session, page) =>
    answered(
      'engine/scan-tables',
      await client['engine/scan-tables']({ session: sessions.handleFor(session), page }),
    ).tables;
}

/** What a page tool would do to one page, over the boundary (N3) — {@link remoteMupdfPageFills}' shape. */
export function remoteMupdfPageAdjustment(client: ClientApi<EngineChannels>, sessions: RemoteSessions): HostPageAdjustmentReader {
  return async (session, page, adjustment) =>
    answered(
      'engine/page-adjustment',
      await client['engine/page-adjustment']({ session: sessions.handleFor(session), page, adjustment }),
    ).outcome;
}

/** Which writer rewrites one page's text, over the boundary (ADR-0176 Decision 1) — {@link remoteMupdfPageFills}' shape. */
export function remoteMupdfPageRewrite(client: ClientApi<EngineChannels>, sessions: RemoteSessions): HostPageRewriteReader {
  return async (session, page) =>
    answered('engine/page-rewrite', await client['engine/page-rewrite']({ session: sessions.handleFor(session), page }))
      .rewrite;
}

/** One page's fonts' descriptor faces, over the boundary (ADR-0256) — {@link remoteMupdfPageRewrite}' shape. */
export function remoteMupdfTextFaces(client: ClientApi<EngineChannels>, sessions: RemoteSessions): HostTextFacesReader {
  return async (session, page) => answered('engine/text-faces', await client['engine/text-faces']({ session: sessions.handleFor(session), page }));
}

/** Which clip each text object of a page is drawn through, over the boundary (ADR-0281) — {@link remoteMupdfTextFaces}' shape. */
export function remoteMupdfTextClips(client: ClientApi<EngineChannels>, sessions: RemoteSessions): HostTextClipsReader {
  return async (session, page) => answered('engine/text-clips', await client['engine/text-clips']({ session: sessions.handleFor(session), page }));
}

/** A block's faces, over the boundary (ADR-0271 section 5) — {@link remoteMupdfTextFaces}' shape. */
export function remoteMupdfBlockFaces(client: ClientApi<EngineChannels>, sessions: RemoteSessions): HostBlockFacesReader {
  return async (session, at, runs) =>
    answered(
      'engine/block-faces',
      await client['engine/block-faces']({ session: sessions.handleFor(session), page: at.page, ...(at.form === undefined ? {} : { form: at.form }), runs }),
    );
}

/** One page's word boxes, over the boundary (ADR-0137) — {@link remoteMupdfPageFills}' shape, for its reason. */
export function remoteMupdfWordBoxes(client: ClientApi<EngineChannels>, sessions: RemoteSessions): HostWordBoxesReader {
  return async (session, page) =>
    answered('engine/word-boxes', await client['engine/word-boxes']({ session: sessions.handleFor(session), page }));
}

/**
 * One page's recognised text and word boxes, over the boundary.
 *
 * The sibling of {@link remoteMupdfPageText}, and it carries the **shape** for
 * that one's link reason: Tesseract's JSON is not a format anything else in this
 * application reads, so passing it through unparsed would put its only reader in
 * main and leave the wire describing a tree this build does not own. The host
 * parses it, converts the boxes into the page's own space, and what crosses is
 * the answer.
 *
 * **No raster crosses**, which is the whole reason this is a channel: the bitmap
 * is produced and consumed in the process that holds the parse. Measured, one A4
 * page at 200 dpi is 1.7 MB of PNG against about 20 KB of text and boxes.
 *
 * @param client the engine host's channels, through the contract's own
 *   validating client — so a malformed answer is rejected at the boundary
 *   wrapper rather than by a second parse here (B3a).
 * @param sessions main's token registry.
 */
export function remoteMupdfOcr(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
): HostOcrReader {
  return async (session, request) =>
    answered(
      'engine/ocr-page',
      await client['engine/ocr-page']({
        // A LITERAL, the one engine this channel carries: the network engines run in
        // main, and the local handwriting engine was removed (ADR-0085).
        engine: 'tesseract',
        session: sessions.handleFor(session),
        page: request.page,
        languages: request.languages,
        // SPREAD RATHER THAN `region: request.region`, because the channel's schema
        // is `.strict()` and an explicit `undefined` is a key present with no value —
        // which `exactOptionalPropertyTypes` refuses here and zod refuses on the wire.
        ...(request.region === undefined ? {} : { region: request.region }),
        modelDirectory: request.modelDirectory,
      }),
    );
}

/**
 * The document's outline, over the boundary.
 *
 * @param client the engine host's channels, through the contract's own
 *   validating client.
 * @param sessions main's token registry.
 */
export function remoteMupdfDestinations(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
): HostDestinationsReader {
  return async (session) =>
    answered(
      'engine/destinations',
      await client['engine/destinations']({ session: sessions.handleFor(session) }),
    );
}

/** The document's layers, over the boundary. See {@link remoteMupdfDestinations}. */
export function remoteMupdfLayers(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
): HostLayersReader {
  return async (session) =>
    answered(
      'engine/layers',
      await client['engine/layers']({ session: sessions.handleFor(session) }),
    );
}

/** Every font the document names, over the boundary. See {@link remoteMupdfLayers}. */
export function remoteMupdfFonts(client: ClientApi<EngineChannels>, sessions: RemoteSessions): HostFontsReader {
  return async (session) => answered('engine/fonts', await client['engine/fonts']({ session: sessions.handleFor(session) }));
}

/** The document's own information, over the boundary (ADR-0283). See {@link remoteMupdfFonts}. */
export function remoteMupdfDocumentInformation(client: ClientApi<EngineChannels>, sessions: RemoteSessions): HostDocumentInformationReader {
  return async (session) =>
    answered('engine/document-information', await client['engine/document-information']({ session: sessions.handleFor(session) }));
}

/** Where each kind of page stamp is, over the boundary (ADR-0246). See {@link remoteMupdfLayers}. */
export function remoteMupdfPageMarks(client: ClientApi<EngineChannels>, sessions: RemoteSessions): HostPageMarksReader {
  return async (session) => answered('engine/pageMarks', await client['engine/pageMarks']({ session: sessions.handleFor(session) }));
}

/**
 * The document's signatures, verified, over the boundary.
 *
 * **Main never sends the bytes**, which is what the two-parameter reader type
 * on the other side looks like from here: the host serialises its own session,
 * so this call carries a session id and nothing else. The `bytes` parameter
 * exists in `HostSignaturesReader` because the LOCAL reader takes one; the
 * remote shape is the boundary doing its job.
 */
export function remoteMupdfSignatures(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
): (session: MupdfSession) => Promise<readonly ReadSignature[]> {
  return async (session) =>
    answered(
      'engine/signatures',
      await client['engine/signatures']({ session: sessions.handleFor(session) }),
    ).signatures;
}

/**
 * Whether the next save keeps the document's signatures, over the boundary.
 * `signaturesKeptBySave` in the host.
 */
export function remoteMupdfSignaturesKept(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
): (session: MupdfSession) => Promise<SignatureFacts> {
  return async (session) =>
    answered(
      'engine/signatures-kept',
      await client['engine/signatures-kept']({ session: sessions.handleFor(session) }),
    );
}

/**
 * The document's annotations, over the boundary.
 *
 * Both halves are returned, unlike the duplicate reader below: the truncation
 * flag has one consumer here — the panel says so — so there is no reader shape
 * to strip it for.
 */
export function remoteMupdfAnnotations(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
): HostAnnotationsReader {
  return async (session) => {
    const answer = answered(
      'engine/annotations',
      await client['engine/annotations']({ session: sessions.handleFor(session) }),
    );
    return { annotations: answer.annotations, truncated: answer.truncated };
  };
}

/**
 * The clipboard's copy, over the boundary.
 *
 * **The reader's contract survives the pipe**: `HostAnnotationRecordsReader` throws a `RangeError`
 * for a handle past the walk, the host answers that as `no-such-annotation`, and this turns it back
 * into the same `RangeError`. Main then has one thing to catch whichever side of the pipe the
 * reader ran on — a local reader and a remote one that failed differently would be two contracts
 * behind one type, agreeing everywhere a selection is fresh.
 */
export function remoteMupdfAnnotationRecords(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
): HostAnnotationRecordsReader {
  return async (session, page, indices) => {
    const result = await client['engine/annotation-records']({
      session: sessions.handleFor(session),
      page,
      indices: [...indices],
    });
    if (!result.ok && result.error.code === 'no-such-annotation') {
      throw new RangeError(
        `An annotation on page ${String(page)} named by the copy is not in the walk any more.`,
      );
    }
    return answered('engine/annotation-records', result);
  };
}

/** One mark's whole words, over the boundary. {@link remoteMupdfAnnotationRecords}' `RangeError`, for its reason. */
export function remoteMupdfAnnotationWords(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
): HostAnnotationWordsReader {
  return async (session, page, index) => {
    const result = await client['engine/annotation-words']({ session: sessions.handleFor(session), page, index });
    if (!result.ok && result.error.code === 'no-such-annotation') {
      throw new RangeError(`Annotation ${String(index)} on page ${String(page)} is not in the walk any more.`);
    }
    return answered('engine/annotation-words', result);
  };
}

/**
 * The document's form fields, over the boundary.
 *
 * `remoteMupdfAnnotations`' shape and its reason: both halves come back,
 * because the truncation flag has one consumer — the panel says so — and there
 * is no reader shape here to strip it for.
 */
export function remoteMupdfFormFields(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
): HostFormFieldsReader {
  return async (session) => {
    const answer = answered(
      'engine/form-fields',
      await client['engine/form-fields']({ session: sessions.handleFor(session) }),
    );
    return { fields: answer.fields, truncated: answer.truncated };
  };
}

/**
 * One page's field candidates, over the boundary.
 *
 * `remoteMupdfFormFields`' shape with a page, and both halves come back for its
 * reason: the truncation flag has one consumer and there is no reader shape
 * here to strip it for.
 */
export function remoteMupdfFlatFields(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
): HostFlatFieldsReader {
  return async (session, page) => {
    const answer = answered(
      'engine/flat-fields',
      await client['engine/flat-fields']({ session: sessions.handleFor(session), page }),
    );
    return { candidates: answer.candidates, truncated: answer.truncated, alreadyFields: answer.alreadyFields };
  };
}

/** What the import plan answers over the boundary, or `unreadable` for a file that is not form data. */
export type RemoteImportPlan = ImportReport | 'unreadable';

export type RemoteAnnotationImportPlanner = (
  session: MupdfSession, bytes: Uint8Array, format: AnnotationDataFormat,
) => Promise<AnnotationImportReport | 'unreadable'>;

/** A comment file is parsed only in the contained host, on the session's asset route. */
export function remoteMupdfAnnotationImportPlan(
  client: ClientApi<EngineChannels>, sessions: RemoteSessions, assets: SessionAssets,
): RemoteAnnotationImportPlanner {
  return async (session, bytes, format) => {
    const area = sessions.areaFor(session);
    const asset = assets.name();
    await assets.write(area.snapshotDirectory, asset, bytes);
    try {
      const result = await client['engine/annotation-import-plan']({ session: sessions.handleFor(session), format, asset });
      if (!result.ok && result.error.code === 'plan-failed') return 'unreadable';
      return answered('engine/annotation-import-plan', result);
    } finally {
      await assets.remove(area.snapshotDirectory, asset);
    }
  };
}

/** Plans an import of a form data file in the host that holds the session. */
export type RemoteFormImportPlanner = (
  session: MupdfSession,
  bytes: Uint8Array,
  format: FormDataImportFormat,
) => Promise<RemoteImportPlan>;

/**
 * What a form data file would do to a document, planned in the engine host (ADR-0193's neighbour).
 *
 * The file crosses as an asset in the session's snapshot directory for the length of the call and is removed whatever
 * it did, `remotePdfLibHost`'s rule. A file the plan could not read answers `unreadable`, the file's fault and not the
 * host's; any other refusal is a defect and throws.
 */
export function remoteMupdfFormImportPlan(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
  assets: SessionAssets,
): RemoteFormImportPlanner {
  return async (session, bytes, format) => {
    const area = sessions.areaFor(session);
    const asset = assets.name();
    await assets.write(area.snapshotDirectory, asset, bytes);
    try {
      const result = await client['engine/form-import-plan']({ session: sessions.handleFor(session), format, asset });
      if (!result.ok && result.error.code === 'plan-failed') return 'unreadable';
      return answered('engine/form-import-plan', result);
    } finally {
      await assets.remove(area.snapshotDirectory, asset);
    }
  };
}

/** The named fields' properties, over the boundary (ADR-0193). */
export function remoteMupdfFieldProperties(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
): HostFieldPropertiesReader {
  return async (session, handles) => {
    const answer = answered(
      'engine/field-properties',
      await client['engine/field-properties']({ session: sessions.handleFor(session), fields: handles }),
    );
    return answer.fields;
  };
}

/** {@link remoteMupdfFieldProperties} for one push button's actions (ADR-0259). */
export function remoteMupdfButtonActions(client: ClientApi<EngineChannels>, sessions: RemoteSessions): HostButtonActionsReader {
  return async (session, handle) => {
    const answer = answered(
      'engine/button-actions',
      await client['engine/button-actions']({ session: sessions.handleFor(session), field: handle }),
    );
    return answer.steps;
  };
}

/**
 * The PDF/UA-1 object rules, over the boundary (ADR-0078) — the channel's answer as it arrived,
 * validated at the wrapper for `remoteMupdfGeometry`'s reason.
 */
export function remoteMupdfAccessibility(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
): (session: MupdfSession) => Promise<AccessibilityReportOnWire> {
  return async (session) =>
    answered(
      'engine/accessibility-check',
      await client['engine/accessibility-check']({ session: sessions.handleFor(session) }),
    );
}

/** What `engine/accessibility-check` answers, as main receives it. */
export interface AccessibilityReportOnWire {
  readonly rules: readonly {
    readonly clause: string;
    readonly test: number;
    readonly verdict: 'passed' | 'failed' | 'not-applicable' | 'not-determined';
    readonly count: number;
    readonly pages: readonly number[];
    readonly spots: readonly AccessibilitySpot[];
  }[];
  readonly humanChecks: readonly (typeof HUMAN_CHECKS)[number][];
}

/** One page's barcodes as main receives them: the list, and whether the wire's bound stopped it. */
export type BarcodeReport = (
  session: MupdfSession,
  page: number,
) => Promise<{ readonly barcodes: readonly FoundBarcode[]; readonly truncated: boolean }>;

/**
 * One page's barcodes, over the boundary.
 *
 * `remoteMupdfFlatFields`' shape and its reason: both halves come back, because the truncation
 * flag has one consumer — the list says so.
 */
export function remoteMupdfBarcodes(client: ClientApi<EngineChannels>, sessions: RemoteSessions): BarcodeReport {
  return async (session, page) => {
    const answer = answered(
      'engine/page-barcodes',
      await client['engine/page-barcodes']({ session: sessions.handleFor(session), page }),
    );
    return { barcodes: answer.barcodes, truncated: answer.truncated };
  };
}

/**
 * The document's duplicate pages, over the boundary.
 *
 * **The truncation flag is dropped here, deliberately**, and that is not a loss
 * of information: this returns the reader shape the composition point expects,
 * and the flag is the CHANNEL's. `DocumentCommands` reads it from the same
 * answer through `remoteMupdfDuplicateReport` below — one call, two consumers,
 * rather than a second round trip for a boolean.
 */
export function remoteMupdfDuplicateReport(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
): (session: MupdfSession) => Promise<{
  readonly groups: readonly DuplicatePageGroup[];
  readonly truncated: boolean;
}> {
  return async (session) => {
    const answer = answered(
      'engine/duplicate-pages',
      await client['engine/duplicate-pages']({ session: sessions.handleFor(session) }),
    );
    return { groups: answer.groups, truncated: answer.truncated };
  };
}

/**
 * @param client the engine host's channels, through the contract's own
 *   validating client — so a malformed answer is rejected at the boundary
 *   wrapper rather than by a second parse here (B3a).
 * @param sessions main's token registry.
 */
/**
 * What a hosted command tells the person beyond its result, as the caller that knows the document turns it into a notice
 * (ADR-0220). A callback per fact rather than a log of facts, so a host that sent one nobody listens to is a compile
 * error at the factory, not a silence.
 */
export interface HostNotices {
  /** A protected document's owner (permissions) password was not known and was replaced by one kept nowhere. */
  readonly permissionPasswordReplaced: () => void;
}

/**
 * A pdf-lib command, sent to the MuPDF host that holds `session` and run there, answering the new image STAGED in
 * the session's output directory ([ADR-0121](../../../../docs/DECISIONS/0121-main-never-holds-two-images.md)
 * Decision 3). The bus places it where `adopt` rebuilds the session from it; `main` never reads it.
 *
 * No pdf-lib kind carries bytes, so nothing crosses as an asset here (`_noPdfLibKindCarriesBytes` in
 * `engineChannels.ts` fails to compile the day one does).
 *
 * @param areas the output directory's surface, for placing and discarding what the host wrote
 */
export function remotePdfLibHost(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
  areas: Pick<SessionAreaSurface, 'mintName' | 'moveOutput' | 'removeOutput'>,
  notices: HostNotices,
): PdfLibHost {
  return async (session, command, reads) => {
    const area = sessions.areaFor(session);
    const into = areas.mintName();
    // A PAGE'S RUNS ARE A MuPDF WRITER'S PRE-READ (ADR-0176), and this channel carries pdf-lib's two. No pdf-lib kind
    // can declare it: `_noPdfLibKindReadsRuns` below fails to compile the day one does, so this cast is that
    // assertion's conclusion, which the checker cannot carry from a kind's declaration to the value the bus resolved.
    const carried = reads as Exclude<PreReadValue, PageRuns> | undefined;
    const result = await client['engine/applyPdfLib']({
      session: sessions.handleFor(session),
      command,
      reads: carried,
      into,
    });
    // A REFUSAL A PERSON CAN ACT ON comes back as the class it was thrown as (`hostRefusals.ts`).
    const refusal = result.ok ? undefined : hostRefusalFor(result.error.code);
    if (refusal !== undefined) throw refusal;
    const answer = answered('engine/applyPdfLib', result);
    const byteLength = answer.bytes;
    // TOLD AFTER THE ANSWER IS KNOWN TO BE ONE: the file is written, so the owner (permissions) password was replaced
    // whether or not the person goes on to keep the change (ADR-0220).
    if (answer.permissionPasswordReplaced === true) notices.permissionPasswordReplaced();
    return {
      byteLength,
      place: async (destination) => {
        const moved = await areas.moveOutput(area, into, destination);
        if (moved !== byteLength) throw new EngineSerialiseMismatch(byteLength, moved);
      },
      discard: () => areas.removeOutput(area, into),
    };
  };
}

/**
 * A signature's placeholder, prepared by the MuPDF host that holds `session`, and taken into `main` to be signed
 * ([ADR-0148](../../../../docs/DECISIONS/0148-signings-parse-runs-in-the-mupdf-host-and-main-keeps-only-the-key.md)).
 *
 * **COPIED into `main`'s own storage, never moved and never read whole** (ADR-0248). `main` signs this file, so it
 * leaves the host's area by the file taker before anything is done with it: a regular file of exactly the announced
 * size, copied from the handle that was checked into storage granted to no container, and the host's file removed
 * whatever happens. A host that writes to the name, or through a handle it kept, afterwards writes to nothing `main`
 * signs. `main` then reads the hole and the digest's ranges a part at a time and writes the signature in place. The
 * request carries no credential, and the picture crosses as an asset by {@link remotePdfLibHost}'s rule. A refusal a
 * person can act on comes back as the class it was thrown as.
 */
export function remoteSignatureHost(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
  areas: Pick<SessionAreaSurface, 'mintName' | 'takeOutputFile' | 'removeOutput'>,
  assets: SessionAssets,
): SignatureHost {
  return async (session, request) => {
    const area = sessions.areaFor(session);
    const into = areas.mintName();
    const split = splitPlaceholderAsset(request);
    const asset = split.asset === undefined ? undefined : assets.name();
    if (asset !== undefined && split.asset !== undefined) {
      await assets.write(area.snapshotDirectory, asset, split.asset);
    }
    let answer: { readonly bytes: number; readonly byteRange: readonly [number, number, number, number] };
    try {
      const result = await client['engine/prepareSignature']({
        session: sessions.handleFor(session),
        request: split.request,
        asset,
        into,
      });
      const refusal = result.ok ? undefined : hostRefusalFor(result.error.code);
      if (refusal !== undefined) throw refusal;
      answer = answered('engine/prepareSignature', result);
    } catch (error) {
      await areas.removeOutput(area, into);
      throw error;
    } finally {
      if (asset !== undefined) await assets.remove(area.snapshotDirectory, asset);
    }
    return { ...(await areas.takeOutputFile(area, into, answer.bytes)), byteRange: answer.byteRange };
  };
}

export function remoteMupdfExecution(
  client: ClientApi<EngineChannels>,
  sessions: RemoteSessions,
  assets: SessionAssets,
): CommandExecution<'mupdf'> {
  /**
   * Writes a command's asset where the host can read it, runs `call` with the
   * name, and removes it — whatever `call` did
   * ([ADR-0044](../../../../docs/DECISIONS/0044-an-image-reaches-the-engine-the-way-the-document-does.md)).
   *
   * **The `finally` is the whole of the lifetime.** A file that outlives the
   * call is one nothing holds a name for, in a directory whose other occupant
   * is the document, and the only thing that would eventually collect it is
   * closing the session.
   */
  const withAsset = async <T>(
    session: MupdfSession,
    command: CommandOfKind<KindsRoutedTo<'mupdf'>>,
    call: (wire: MupdfWireCommand, asset: string | undefined) => Promise<T>,
  ): Promise<T> => {
    const split = splitAsset(command);
    if (split.asset === undefined) return await call(split.command, undefined);

    const directory = sessions.areaFor(session).snapshotDirectory;
    const name = assets.name();
    await assets.write(directory, name, split.asset);
    try {
      return await call(split.command, name);
    } finally {
      await assets.remove(directory, name);
    }
  };

  return {
    // `reads` CROSSES ON `engine/apply-file` ONLY, the channel of the kinds that declare it (ADR-0176's note on
    // Decision 2). `engine/apply` still carries no slot for it, because no framed kind declares one: a framed kind that
    // did would reach the `reads !== undefined` refusal below rather than lose its pre-read on the way (ADR-0069).
    apply: async ({ session, command, sources, reads }) => {
      const split = splitAsset(command);
      if (isFileRouted(split.command)) {
        if (reads === undefined || split.asset !== undefined) {
          throw new Error(`"${split.command.kind}" is file-routed and must carry its pre-read and no asset.`);
        }
        const result = await client['engine/apply-file']({
          session: sessions.handleFor(session),
          command: split.command,
          sources: sources.map((source) => sessions.handleFor(source)),
          // THE ONE PRE-READ A MuPDF COMMAND DECLARES, so the value the bus resolved is a page's runs: the schema
          // the channel checks it against is the one it was checked against when the PDFium host answered it.
          reads: reads as PageRuns,
        });
        // THE TWO REFUSALS A PERSON IS TOLD ABOUT come back as the classes they were thrown as, so main turns them into
        // the sentence the PDFium writer's own refusals give.
        if (!result.ok && result.error.code === 'text-not-writable') throw new TextNotWritableError(result.error.detail.characters);
        if (!result.ok && result.error.code === 'edit-refused') {
          throw new EditRefusedError(result.error.detail.step, result.error.detail.engineError, 'the MuPDF host refused the operator edit');
        }
        if (!result.ok && result.error.code === 'text-unchanged') throw new BlockUnchangedError();
        // THE BOXES THE HOST CAPPED, passed on whole: the bus hands them to `document.execute` (ADR-0177 Decision 7).
        return answered('engine/apply-file', result);
      }
      if (reads !== undefined) throw new Error(`"${split.command.kind}" carries a pre-read, which engine/apply has no slot for.`);
      await withAsset(session, command, async (wire, asset) => {
        if (isFileRouted(wire)) throw new Error(`"${wire.kind}" is file-routed, and is applied above.`);
        const result = await client['engine/apply']({
          session: sessions.handleFor(session),
          command: wire,
          asset,
          // TRANSLATED TO HANDLES HERE, exactly as the target is. `handleFor`
          // is what turns main's session token into the host's, so a source
          // that main holds but the host does not is refused at the registry
          // rather than sent as a handle the peer would not recognise. Empty
          // for every command naming no other document.
          sources: sources.map((source) => sessions.handleFor(source)),
        });
        // A DRAWN OBJECT'S REFUSAL comes back as the class it was thrown as, `engine/apply-file`'s rule (ADR-0264).
        if (!result.ok && result.error.code === 'edit-refused') {
          throw new EditRefusedError(result.error.detail.step, result.error.detail.engineError, 'the MuPDF host refused the object edit');
        }
        // A PICTURE'S, by the one table both directions read (ADR-0300).
        const refusal = result.ok ? undefined : hostRefusalFor(result.error.code);
        if (refusal !== undefined) throw refusal;
        answered('engine/apply', result);
      });
      // NO KIND `engine/apply` CARRIES SETS TEXT, and its host refuses one that drew a box (`engineHandlers.ts`).
      return NO_BOXES;
    },

    capture: async <K extends KindsRoutedTo<'mupdf'>>(
      session: MupdfSession,
      command: CommandOfKind<K>,
    ): Promise<CaptureResult<CommandPrior[K]>> => {
      // A FILE-ROUTED KIND IS UNDONE BY ITS CHECKPOINT, which `engineChannels.ts` holds at compile time for every kind
      // `engine/apply-file` carries, so its capture is answered here: `engine/capture` is framed and cannot carry it.
      if (isFileRouted(splitAsset(command).command)) return { captured: false, reason: FILE_ROUTED_CAPTURE };
      const answer = await withAsset(session, command, async (wire, asset) => {
        if (isFileRouted(wire)) throw new Error(`"${wire.kind}" is file-routed, and its capture is answered above.`);
        const result = await client['engine/capture']({ session: sessions.handleFor(session), command: wire, asset });
        return priorTooLargeToRecord(result) ?? answered('engine/capture', result);
      });
      if (!answer.captured) return { captured: false, reason: answer.reason };

      // THE TAG CHECK, WRITTEN THE DAY ITS TRIGGER FIRED — 2026-09-03.
      //
      // This block used to say there was none, and said exactly why: `mupdf`
      // routed one kind, so a schema-valid response could only carry that tag,
      // lint reported the comparison as always false, and a disable would have
      // been a rule turned off to keep a check that checks nothing. It ended:
      // *the day a second command is routed to this writer, this line stops
      // compiling, and that is where the narrowing and its runtime tag check
      // get written.*
      //
      // `setLayerVisibility` is that second command and the line did stop
      // compiling. The deferral is recorded here rather than removed, because a
      // trigger that fired as written is the evidence the shape was right — and
      // the shape is the transferable part: state the condition, put it where
      // the compiler will raise it, and let it arrive when the path becomes
      // reachable rather than sitting green until then.
      //
      // The check is not a formality now. Two kinds can be tagged, so a peer
      // that answered the wrong one produces prior state of the wrong shape,
      // and the inverse built from it would restore something that was never
      // captured.
      // WIDENED TO READ ITS OWN TAG, and the reason arrived with the second
      // writer of record. `CommandOfKind<K>` is `Extract<Command, { kind: K }>`;
      // while `KindsRoutedTo<'mupdf'>` was every kind, the checker resolved that
      // far enough to expose `kind`, and now that it is a proper subset the
      // conditional stays deferred and the property is unreadable. Nothing about
      // the value changed — every `Command` carries a `kind` — so this restates
      // the constraint rather than escaping it.
      const { kind } = command as Command;
      if (answer.value.kind !== kind) {
        throw new Error(
          `engine/capture answered prior state tagged "${answer.value.kind}" for a ` +
            `"${kind}" command. The peer answered a different question, and prior state ` +
            `of the wrong shape would build an inverse that restores something nobody captured.`,
        );
      }

      // NARROWED BY THE CHECK ABOVE, which the checker cannot follow: the tag
      // and `K` are correlated through a comparison rather than through a
      // discriminant it can distribute over. The assertion is what that check
      // earns, and it is one line below the thing that establishes it.
      return { captured: true, prior: answer.value.prior as CommandPrior[K] };
    },

    invert: async <K extends KindsRoutedTo<'mupdf'>>(
      session: MupdfSession,
      kind: K,
      inverse: CommandPrior[K],
    ): Promise<void> => {
      answered(
        'engine/invert',
        await client['engine/invert']({
          session: sessions.handleFor(session),
          // THROUGH `taggedPrior` SINCE 2026-09-03, and the reason the object
          // literal stopped working is worth keeping.
          //
          // This used to say *no cast*: `kind` and `inverse` are bound to the
          // same `K`, and the wire schema's `.readonly()` made its inferred
          // type the one `CommandPrior` states, so the pair type-checked. Both
          // halves of that are still true and they are no longer sufficient —
          // with two kinds, `{ kind, prior }` is an object whose fields are
          // widened independently, and TypeScript cannot see that they came
          // from one `K`.
          //
          // The correlation is asserted in one place rather than here, which
          // is why this is a call and not a cast (see `taggedPrior`).
          inverse: taggedPrior(kind, inverse),
        }),
      );
    },
  };
}
