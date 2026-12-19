import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';

import { strFromU8, unzipSync } from 'fflate';
import { tmpdir } from 'node:os';
import { basename, dirname, join, sep } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFString,
  ReadingDirection,
  StandardFonts,
  decodePDFRawStream,
  rgb,
} from '@cantoo/pdf-lib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { type FoundBarcode, type StagedImage, type Staging, placeStaged } from '@monstera/kernel';
import {
  type AiModel,
  type Command,
  channels,
  type Incident,
  wrapHandler,
  IncidentLog,
  MAX_ASK_ATTACHMENTS,
  MAX_ASK_CONTEXT,
  askShareOf,
  MAX_MARKDOWN_BYTES,
  MAX_CSV_BYTES,
  MAX_OFFICE_IMPORT_BYTES,
  MAX_IMAGE_BYTES,
  MAX_PAGE_IMAGE_BYTES,
  MAX_LIBRARY_PICTURE_BYTES,
  MAX_IMPORT_IMAGES,
  MAX_IMPORT_IMAGE_BYTES,
  type OutlinedSignatureMark,
  outlineOpCodes,
  type PageSet,
  type WordMode,
  type CertificationLevel,
} from '@monstera/contract';
import {
  type AtomicWriteSurface,
  AzureRecognitionRefused,
  ClaudeRecognitionRefused,
  CapabilityRegistry,
  CommandBus,
  DocumentNotOpenError,
  type PageImageRequest,
  type PageContent,
  type PageStructure,
  DocumentService,
  EngineCallFailed,
  EngineSessionGone,
  type FileAccessProbe,
  type MupdfSession,
  nodeFileSurface,
  parsePageStructure,
  parsePageTables,
  readDocumentRange,
  readFileIdentity,
  type PlacedTables,
  type RecognisedTable,
  type RegisteredWriter,
  SignatureAppearanceRefusedError,
  SignatureCredentialRefusedError,
  SignatureTooLargeError,
  TimestampRefusedError,
  sealCopy,
  TimestampUnreachableError,
  UrlFetchRefused,
  serialiseIntoFile,
  stagedBytes,
  siblingNames,
  StaleTargetError,
  parsePageText,
} from '@monstera/kernel';
// See the note in `engineSessions.test.ts`: a local engine in main's process is
// the pre-host arrangement, and `/engine` is what makes that import say so
// (ADR-0026).
import {
  copyAnnotationData,
  findDuplicatePages,
  readAnnotationWords,
  readAnnotations,
  readFormFields,
  localMupdfWriter,
  localPdfLibWriter,
  mupdfWriter,
  readPageGeometry,
  readDestinations,
  extractPages,
  readLayers,
  readLinkAddress,
  readPageLinks,
  readPageText,
  readPageTextJson,
  readPageTextWithLetters,
  readPageAdjustment,
  readPageWordBoxes,
  detectFlatFields,
  readButtonActions,
  readFieldProperties,
  readFormImportPlan,
  readInterchangeAnnotations,
  serialiseAnnotationData,
  checkAccessibility,
  readPageBarcodes,
  readFormData,
  serialiseFormData,
  rasterisePageImage,
  snapshotRegion,
  signatureFacts,
  readSignatures,
  applySignDocument,
  withDocument,
  composeWordDocument,
  DocumentLocked,
  accessFor,
  localMupdfExecution,
  openCopy,
  readDocumentFonts,
  readDocumentInformation,
  readPageMarksOf,
  applyWatermarkPages,
} from '@monstera/kernel/engine';
import { type DocId, type DocVersion, asDocId, asDocVersion, asFileHandle } from '@monstera/shared';

/** Large enough that capacity is never what these tests are measuring. */
const AMPLE_CEILING = 64 * 1024 * 1024;
/** What a case passes as *Save a copy*'s answer to mean the document's own file, which no real path spells. */
const ITS_OWN_FILE = 'the document’s own file';
/** The same file spelt otherwise, with a `.` segment in its folder: a different string that names the same file. */
const ITS_OWN_FILE_SPELT_OTHERWISE = 'the document’s own file, spelt otherwise';

/** The name every conversion here runs under (ADR-0234); a case about the name itself mints its own. */
const WORK = 'work-under-test';

/** Where this file's services keep checkpoints (ADR-0121): its own, by process, removed after the file. */
const CHECKPOINTS = join(tmpdir(), `monstera-commands-checkpoints-${String(process.pid)}`);

import { executeCommandHandler } from './commandHandlers.js';
import { createCommandMint } from './watermarkPicture.js';
import { createAssistant } from './assistant.js';
import { noDocumentHistory } from './documentHistory.js';
import { unconfiguredCloud } from './cloudSession.js';
import { NO_ATTACHMENTS } from './askAttachments.js';
import { createContractHandlers } from './contractHandlers.js';
import { createRecentFiles } from './recentFiles.js';
import { NO_RECENT_PICTURES } from './recentPictures.js';
import { type HeldPicture, NO_HELD_PICTURE, createHeldPicture } from './heldPicture.js';
import type { ScanSignature, SignaturePictureSource } from './signaturePicture.js';
import { createPersonalLibrary, memoryPictureFiles, unusedLibrarySurface } from './personalLibrary.js';
import { NO_REVIEW_PROMPT } from './engagement.js';
import { NO_MEMORY_RELEASE } from './memoryRelease.js';
import { NO_RENDERER_ENDING } from './rendererEnding.js';
import { type BackupProvenance, createBackupProvenance } from './backupLedger.js';
import { createEphemeralSettings } from './settingsFile.js';
import {
  DocumentCommands,
  NetworkKeyMissing,
  type DocumentCommandsParts,
  type DocumentGeometry,
  type DocumentDestinationsReader,
  type DocumentOcrReader,
  type DocumentPageRunsReader,
  type DocumentExtractReader,
  type DocumentPageImageReader,
  type DocumentWordExport,
  pageImageName,
  suggestedTextName,
  type PickDirectory,
  type DocumentLayersReader,
  type DocumentFontsReader,
  type DocumentInformationReader,
  type DocumentPageMarksReader,
  type DocumentPageLinksReader,
  type DocumentWordBoxesReader,
  type CopySource,
  type CertificateSource,
  type LibraryReader,
  type ImageFilesSource,
  type ImageSource,
  type ImportSource,
  type CsvPartsComposer,
  type DocumentAnnotationsReader,
  type DocumentAnnotationCopyReader,
  type DocumentAnnotationWordsReader,
  type DocumentLinkAddressReader,
  type DocumentFlatFieldsReader,
  type DocumentBarcodesReader,
  type AnnotationDataSource,
  type BarcodeWriter,
  lazyBarcodeWriter,
  type DocumentTextBlocksReader,
  type DocumentPageObjectsReader,
  type DocumentPresentationReader,
  type DocumentPageRasteriser,
  type DocumentBlockFacesReader,
  EngineUnavailableError,
  suggestedComposedName,
  suggestedUrlName,
  type DocumentFormFieldsReader,
  type DocumentDuplicatesReader,
  type DocumentPageText,
  type DocumentPageTextLayer,
  type DocumentPageStructure,
  type DocumentPageTables,
  type DocumentPageAdjustment,
  PageOutOfRangeError,
  type ExcelReview,
  type NetworkTableReader,
  type AskPictureReader,
  PageTooLargeToPicture,
  type OptimizeSource,
  CommandLoopedError,
  DocumentPoisonedError,
  type DocumentRestore,
  type DocumentFlush,
  MissingSessionError,
  type FormDataSource,
  type SaveSource,
  type SnapshotSource,
  SignaturesWouldBreakError,
  CertifiedChangeError,
  CertifyingSignedDocumentError,
  type EngineSessionSource,
  type ProtectedCopies,
  type Applied,
} from './documentCommands.js';
import { DocusignOutcomeRefused, type DocusignSession } from './docusignSession.js';
import { EngineSessions, canonicalImageWrite } from './engineSessions.js';
import { EDIT_QUIET_MS, type EditWatchSurface } from './externalEditWatch.js';
import { LayoutTextFailedError, type LayoutTextSource } from './layoutText.js';
import { OfficeConversionFailedError } from './officeConversion.js';
import { type PdfaSource, PdfaFailedError } from './pdfaConversion.js';
import { type CountedKept, type CurvesSource, CurvesFailedError, type KeptCounter } from './textToCurves.js';
import { type PrintDestination, PrintFailedError } from './printing.js';
import { type ShareDestination, ShareFailedError, type ShareOffer } from './sharing.js';
import { nodeEditWatchSurface } from './nodeEditWatch.js';

/**
 * The composition point and the first handler, driven end to end against a real
 * engine.
 *
 * Every collaborator here is the production one — a real `DocumentService` over
 * a real file, a real `CommandBus` with the real MuPDF adapter, a real
 * `wrapHandler`. The one thing that is not is the **session lookup**, because
 * nothing owns engine session lifetime yet (ADR-0009 §8's open question, held
 * behind its own trigger). That is a seam this unit deliberately does not fill,
 * not a collaborator being avoided.
 */

let directory: string;
let file: string;
let service: DocumentService;
let docId: DocId;
let openedBytes: number;
let session: MupdfSession;

/** The rotation MuPDF currently reports for a page, or `null` if it has none. */
async function ownRotation(page: number): Promise<number | null> {
  return withDocument(session, (document) => {
    const own = document.loadPage(page).getObject().get('Rotate');
    return own.isNull() ? null : own.asNumber();
  });
}

async function openDocument(): Promise<void> {
  const registry = new CapabilityRegistry();
  service = new DocumentService(registry, { documentBytesCeiling: AMPLE_CEILING, checkpointDirectory: CHECKPOINTS });
  const outcome = await service.open(registry.mint(file));
  if (outcome.kind !== 'opened') throw new Error(`Fixture did not open: ${outcome.kind}`);
  docId = outcome.docId;
  // KEPT, so a command's answer can be compared against the document it
  // replaced. Without this the only available assertion is "greater than zero",
  // which a length captured before the command satisfies too.
  openedBytes = outcome.byteLength;
  session = await mupdfWriter.open(await pdfBytes());
}

async function pdfBytes(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  for (let index = 0; index < 3; index += 1) document.addPage([612, 792]);
  return document.save();
}

beforeAll(async () => {
  directory = mkdtempSync(join(tmpdir(), 'monstera-compose-'));
  file = join(directory, 'fixture.pdf');
  writeFileSync(file, await pdfBytes());
});

afterAll(() => {
  rmSync(directory, { recursive: true, force: true });
  rmSync(CHECKPOINTS, { recursive: true, force: true });
});

/**
 * The production bus, with the one adapter that exists.
 *
 * `localMupdfWriter` rather than `mupdfWriter` since ADR-0023 Decision 10: a
 * registered writer is a session lifecycle **and** the execution of commands
 * against one of its sessions, and the local assembly is what a process holding
 * the session registers.
 */
function bus(): CommandBus {
  return new CommandBus({ mupdf: localMupdfWriter });
}

/**
 * The production supervisor state, holding this document's session.
 *
 * The real component rather than an inline lookup: an arrow that answers
 * `{ mupdf: session }` is a second implementation of get-or-miss, and it would
 * keep passing after the real one stopped agreeing with it.
 */
function engine(): EngineSessions {
  const held = new EngineSessions();
  held.hold(docId, { mupdf: session });
  return held;
}

/** The same component holding nothing — the miss path, not a stub of it. */
function noSessions(): EngineSessions {
  return new EngineSessions();
}

const rotateOnce: Command = { kind: 'rotatePages', pages: [0], quarterTurns: 1 };

/**
 * A save source for the cases that are not about saving.
 *
 * Every member REFUSES rather than returning something plausible. These cases
 * exercise `execute` and `undo`, and a save source that quietly worked would let
 * one of them reach the filesystem without any case saying it should — the
 * failure being that nothing would ever report it. A throw names the file.
 */
const noSaving: SaveSource = {
  deps: {
    checkWriteTarget: () => Promise.reject(new Error('this case does not save')),
    surface: {
      write: () => Promise.reject(new Error('this case does not save')),
      writeStream: () => Promise.reject(new Error('this case does not save')),
      sync: () => Promise.reject(new Error('this case does not save')),
      rename: () => Promise.reject(new Error('this case does not save')),
      copy: () => Promise.reject(new Error('this case does not save')),
      remove: () => Promise.reject(new Error('this case does not save')),
      exists: () => Promise.reject(new Error('this case does not save')),
    },
    names: (target) => ({ temp: `${target}.tmp`, previous: `${target}.previous`, backups: [`${target}.bak`], retired: [] }),
    wait: () => Promise.resolve(),
  },
  flush: () => Promise.reject(new Error('this case does not save')),
  deliver: () => Promise.reject(new Error('this case does not save')),
  stage: () => Promise.reject(new Error('this case does not save')),
  provenance: {
    made: () => Promise.reject(new Error('this case does not save')),
    deleteIfMade: () => Promise.reject(new Error('this case does not save')),
    rewriteIfMade: () => Promise.reject(new Error('this case protects nothing')),
    wasMade: () => Promise.reject(new Error('this case moves no old backup')),
    owed: () => [],
    retryOwed: () => Promise.reject(new Error('this case does not save')),
  },
};

/**
 * Which backups Monstera made (ADR-0139), held for one case: the product's provenance over a record in memory, the
 * kernel's real identity reader, and a permanent delete — so a case that saves to disk records and deletes as the
 * product does, and one that saves to a fake surface records nothing, since its paths have no identity.
 */
function ledger(): BackupProvenance {
  return createBackupProvenance(createEphemeralSettings(), {
    identity: readFileIdentity,
    remove: (path) => rm(path, { force: true }),
    wait: () => Promise.resolve(),
  });
}

/**
 * A fake's `flush`, staged as bytes in hand — what `stagedBytes` does for a session that is bytes in `main`. The
 * host's move is `remoteLifecycle.test.ts`' and the composition-host test's; these cases are about what is saved.
 */
function stagingFrom(flush: DocumentFlush): SaveSource['stage'] {
  return async (docId, sessions) => stagedBytes(await flush(docId, sessions));
}

/**
 * The flush a command declared `'image'` now calls (ADR-0084): the document's real MuPDF bytes.
 *
 * Not {@link noSaving}'s refusal, because a command whose effect PDF.js draws makes the session's
 * bytes main's image before its version moves — so running one IS a flush, and a case that
 * refused it would be refusing the renderer its document.
 */
const sessionFlush: DocumentFlush = (_docId, sessions) => {
  const session: MupdfSession | undefined = sessions.mupdf;
  if (session === undefined) throw new Error('the fixture holds a MuPDF session');
  return mupdfWriter.serialise(session);
};

/**
 * A geometry source for the cases that are not about the view model.
 *
 * Refuses for the same reason {@link noSaving} does: a reader that quietly
 * worked would let a case reach the engine's page tree without any case saying
 * it should, and nothing would ever report it.
 */
const noGeometry: DocumentGeometry = () =>
  Promise.reject(new Error('this case does not read the view model'));

/**
 * The production composition of the geometry read, assembled the way
 * `composition.ts` assembles it — a session lookup and `readPageGeometry`.
 *
 * The real reader rather than a stub returning a plausible array: what the
 * view-model cases below claim is that the number a renderer would draw with is
 * the one the ENGINE holds after a command, and a stub is the one thing that
 * cannot say so.
 */
const localGeometry: DocumentGeometry = (id, sessions, pages) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  return readPageGeometry(held, pages);
};

/** Refuses, for {@link noGeometry}'s reason: a case must say it reads text. */
const noPageText: DocumentPageText = () =>
  Promise.reject(new Error('this case does not read page text'));

/** Refuses, for {@link noGeometry}'s reason: a case must say it reads the text layer. */
const noPageTextLayer: DocumentPageTextLayer = () =>
  Promise.reject(new Error('this case does not read the text layer'));

const noPageStructure: DocumentPageStructure = () =>
  Promise.reject(new Error('this case does not read page structure'));

const noPageTables: DocumentPageTables = () =>
  Promise.reject(new Error('this case does not read page tables'));

const noPageAdjustment: DocumentPageAdjustment = () =>
  Promise.reject(new Error('this case does not read a page tool’s outcome'));

const noPageLinks: DocumentPageLinksReader = () =>
  Promise.reject(new Error('this case does not read page links'));

const noWordBoxes: DocumentWordBoxesReader = () => Promise.reject(new Error('this case does not read word boxes'));

const noDestinations: DocumentDestinationsReader = () =>
  Promise.reject(new Error('this case does not read the outline'));

const noOcr: DocumentOcrReader = () =>
  Promise.reject(new Error('this case does not recognise a page'));

const noPageRuns: DocumentPageRunsReader = () =>
  Promise.reject(new Error('this case does not read which objects a page’s runs are'));

const noLayers: DocumentLayersReader = () =>
  Promise.reject(new Error('this case does not read the layers'));

const noFonts: DocumentFontsReader = () => Promise.reject(new Error('this case does not read the fonts'));
const noPageMarks: DocumentPageMarksReader = () => Promise.reject(new Error('this case does not read the stamps'));

/**
 * A restore that refuses, for every case whose log holds no terminal entry.
 *
 * Rejecting rather than resolving, like every stub above it: a quiet one would
 * let a bus that restored on **every** undo pass this whole file, and the
 * undo cases here are the only thing standing between that mutation and green.
 */
const noRestore: DocumentRestore = () =>
  Promise.reject(new Error('this case undoes nothing terminal and must not restore'));

/** Refuses, for {@link noGeometry}'s reason: a case must say it walks the pages. */
const noDuplicates: DocumentDuplicatesReader = () =>
  Promise.reject(new Error('this case does not look for duplicate pages'));

/**
 * A copy source neither member of which any case here reaches.
 *
 * Both REFUSE, for {@link noGeometry}'s reason and with more at stake: a picker
 * that answered with a path would let a case write a real file, and a
 * `checkTarget` that answered `writable` would make a contested destination
 * look safe. A case that writes a copy supplies its own.
 */
const noCopying: CopySource = {
  pick: () => Promise.reject(new Error('this case does not write a copy')),
  checkTarget: () => Promise.reject(new Error('this case does not check a copy target')),
};

/**
 * An image source neither member of which any case here reaches.
 *
 * {@link noCopying}'s shape and its reason, with the read mattering as much as
 * the picker: a `read` that answered with bytes would let a case insert a page
 * into a document another case then measures, and every count downstream would
 * be one out for a reason nothing names. A case that inserts an image supplies
 * its own.
 */
const noImages: ImageSource = {
  pick: () => Promise.reject(new Error('this case does not insert an image')),
  read: () => Promise.reject(new Error('this case does not read an image')),
};

/** A signature picture source no member of which a case reaches unless it supplies its own. */
const noSignaturePicture: SignaturePictureSource = {
  pick: () => Promise.reject(new Error('this case picks no signature picture')),
  read: () => Promise.reject(new Error('this case reads no signature picture')),
  scan: () => Promise.reject(new Error('this case reads no signature PDF')),
};

/** An import source neither member of which a case reaches unless it supplies its own. */
const noImportFile: ImportSource = {
  pick: () => Promise.reject(new Error('this case does not import a file')),
  read: () => Promise.reject(new Error('this case does not read an imported file')),
};

/** An image import source none of whose members any case here reaches unless it supplies one. */
const noImageFiles: ImageFilesSource = {
  pick: () => Promise.reject(new Error('this case does not import images')),
  size: () => Promise.reject(new Error('this case does not size an image')),
  read: () => Promise.reject(new Error('this case does not read an imported image')),
};

/** A certificate source neither member of which any case here reaches. */
const noCertificates: CertificateSource = {
  pick: () => Promise.reject(new Error('this case does not sign')),
  read: () => Promise.reject(new Error('this case does not read a certificate')),
};

/**
 * The production composition of the extract, the way `composition.ts` assembles
 * it — a session lookup and `extractPages`.
 *
 * The real builder rather than a stub answering plausible bytes, for
 * {@link localDuplicates}' reason: what an extract case claims is that the
 * written file is a document made of THOSE pages, and a stub is the one thing
 * that cannot say so.
 */
/**
 * The folder picker, refusing. {@link noCopying}'s shape and its reason: a case
 * that splits supplies its own, and every other case reaching this is a command
 * asking for a folder it had no business asking for.
 */
const noDirectory: PickDirectory = () =>
  Promise.reject(new Error('this case does not split into a directory'));

const localExtract: DocumentExtractReader = (id, sessions, pages, marks) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  return extractPages(held, pages, marks);
};

/**
 * The production composition of the snapshot, and a picker that refuses.
 *
 * {@link localExtract} for the reader and {@link noCopying} for the picker,
 * each for its own reason: the raster is the real one because a case claiming
 * a PNG describes THIS page cannot be satisfied by a stub, and the dialog
 * refuses because a case that writes one supplies its own.
 */
const localSnapshot: SnapshotSource = {
  pick: () => Promise.reject(new Error('this case does not write a snapshot')),
  region: async (id, sessions, request) => {
    const held = sessions.mupdf;
    if (held === undefined) throw new MissingSessionError(id, 'mupdf');
    // THE PNG ALONE, as the composition root's own does: the frame that travels
    // with a snapshot is for the OCR path, and a source that handed it on here
    // would be answering a different shape from the one this seam declares.
    return (await snapshotRegion(held, request)).png;
  },
};

/** The form-data source composed the way `composition.ts` composes it. */
const localFormData: FormDataSource = {
  pick: () => Promise.reject(new Error('this case does not write a form data file')),
  encode: async (id, sessions, format) => {
    const held = sessions.mupdf;
    if (held === undefined) throw new MissingSessionError(id, 'mupdf');
    return serialiseFormData(await readFormData(held), format);
  },
  // BOTH REFUSE, for `noCopying`'s reason: a picker answering a path would let
  // a case read a real file, and a `read` answering bytes would let one import
  // into a document another case then measures.
  open: () => Promise.reject(new Error('this case does not pick a form data file')),
  read: () => Promise.reject(new Error('this case does not read a form data file')),
};

/** {@link localFormData}'s shape for the annotations, with the real reader and encoder. */
const localAnnotationData: AnnotationDataSource = {
  plan: async (id, sessions, bytes, format) => {
    const held = sessions.mupdf;
    if (held === undefined) throw new MissingSessionError(id, 'mupdf');
    const { readAnnotationImportPlan } = await import('../../../packages/kernel/src/annotationInterchange.js');
    try {
      return await readAnnotationImportPlan(held, bytes, format);
    } catch {
      // Models the remote planner's declared plan-failed outcome for an unreadable file.
      return 'unreadable';
    }
  },
  pick: () => Promise.reject(new Error('this case does not write an annotation file')),
  encode: async (id, sessions, format) => {
    const held = sessions.mupdf;
    if (held === undefined) throw new MissingSessionError(id, 'mupdf');
    return serialiseAnnotationData(await readInterchangeAnnotations(held), format);
  },
  open: () => Promise.reject(new Error('this case does not pick an annotation file')),
  read: () => Promise.reject(new Error('this case does not read an annotation file')),
};

/**
 * The page image composed the way `composition.ts` composes it: the real
 * rasteriser, for {@link localSnapshot}'s reason — a case claiming an image
 * shows THIS page cannot be satisfied by a stub.
 */
const localPageImage: DocumentPageImageReader = (id, sessions, request) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  return rasterisePageImage(held, request);
};

/**
 * The Word export composed the way the MuPDF host composes it — the real composer, run in this process — and staged
 * as bytes in hand, which is what `stagedBytes` is for a session held in `main`.
 */
const localWord: DocumentWordExport = async (id, sessions, mode, pages) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  const parts: Uint8Array[] = [];
  for await (const chunk of composeWordDocument(held, mode, pages).chunks) parts.push(chunk);
  return stagedBytes(Buffer.concat(parts));
};

/** Every page of the two-page text fixture and the three-page tables fixture, as a person's *Every page* sends it. */
const TWO_PAGES: PageSet = [[0, 1]];
const THREE_PAGES: PageSet = [[0, 2]];

/**
 * The production composition of the duplicate report, the way `composition.ts`
 * assembles it — a session lookup and `findDuplicatePages`.
 *
 * The real finder rather than a stub answering plausible groups: what the cases
 * below claim is that the report describes THIS document, and a stub is the one
 * thing that cannot say so.
 */
const noAnnotations: DocumentAnnotationsReader = () =>
  Promise.reject(new Error('this case does not list annotations'));

/**
 * The production composition of the annotation list, the way `composition.ts`
 * assembles it — a session lookup and `readAnnotations`.
 *
 * The real reader rather than a stub answering plausible rows, for
 * `localDuplicates`' reason: what a case claims is that the list describes THIS
 * document, and a stub is the one thing that cannot say so.
 */
const localAnnotations: DocumentAnnotationsReader = (id, sessions) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  return readAnnotations(held);
};

const noAnnotationCopy: DocumentAnnotationCopyReader = () =>
  Promise.reject(new Error('this case does not copy annotations'));

/**
 * The production composition of the clipboard's copy — a session lookup and `copyAnnotationData`,
 * the way `composition.ts` assembles it — for `localAnnotations`' reason: what a case claims is
 * that the clipboard holds THIS document's marks.
 */
const localAnnotationCopy: DocumentAnnotationCopyReader = (id, sessions, page, indices) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  return copyAnnotationData(held, page, indices);
};

const noAnnotationWords: DocumentAnnotationWordsReader = () =>
  Promise.reject(new Error('this case reads no mark’s words'));

/** `localAnnotationCopy`'s composition and its reason, for one mark's whole words. */
const localAnnotationWords: DocumentAnnotationWordsReader = (id, sessions, page, index) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  return readAnnotationWords(held, page, index);
};

const noLinkAddress: DocumentLinkAddressReader = () => Promise.reject(new Error('this case follows no link'));

/** `localAnnotationWords`' composition and its reason, for one link's whole address (ADR-0167). */
const localLinkAddress: DocumentLinkAddressReader = (id, sessions, page, index) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  return readLinkAddress(held, page, index);
};

const noFormFields: DocumentFormFieldsReader = () =>
  Promise.reject(new Error('this case does not list form fields'));

/** The annotation list's composition, over the widget walk. */
const localFormFields: DocumentFormFieldsReader = (id, sessions) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  return readFormFields(held);
};

const noFlatFields: DocumentFlatFieldsReader = () =>
  Promise.reject(new Error('this case does not propose flat fields'));

/**
 * The reader an installation with no PDFium supplies.
 *
 * It REFUSES with the shipped class rather than with a bare `Error`, unlike
 * every other `no…` here, and the difference is the point: those absences are
 * *no case exercises this*, and this one is a state the product ships in — the
 * composition root builds exactly this when `pdfiumPlatform` is `null`. A case
 * that reached it and saw a bare `Error` would be reading a fixture; seeing
 * `EngineUnavailableError` it is reading the boundary's own input.
 */
const noTextBlocks: DocumentTextBlocksReader = () =>
  Promise.reject(new EngineUnavailableError('reading a page’s text'));

/** {@link noTextBlocks}' sibling on the object read, and for its reason. */
const noPageObjects: DocumentPageObjectsReader = () =>
  Promise.reject(new EngineUnavailableError('reading a page’s objects'));

/** The same on the raster, which needs both a PDFium host and an encoder. */
const noRenderPage: DocumentPageRasteriser = () =>
  Promise.reject(new EngineUnavailableError('rendering a page with the second engine'));

/** The read on open, answering no font: a case about a block's faces supplies its own (ADR-0271 section 5). */
const noBlockFaces: DocumentBlockFacesReader = (_docId, _sessions, _page, indices) =>
  Promise.resolve({ fonts: [], runs: indices.map(() => null) });

/** The editable PowerPoint export's reads, absent: a case that exports editable supplies them (ADR-0210). */
const noPresentation: DocumentPresentationReader = {
  content: () => Promise.reject(new EngineUnavailableError('reading a page’s content')),
  render: () => Promise.reject(new EngineUnavailableError('rendering a page without its text')),
};

/** The candidate proposal's composition, per page. */
const noBarcodes: DocumentBarcodesReader = () =>
  Promise.reject(new Error('this case does not read barcodes'));

/** REFUSES BY NAME, like every inert surface: a case that places a barcode supplies the writer. */
const noBarcodeWriter: BarcodeWriter = () =>
  Promise.reject(new Error('INERT: this case writes no barcode'));

const localBarcodes: DocumentBarcodesReader = async (id, sessions, page) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  // TRUNCATION IS THE CHANNEL'S, `localDuplicates`' reason: the bound lives in the host handler.
  return { barcodes: await readPageBarcodes(held, page), truncated: false };
};

const localFlatFields: DocumentFlatFieldsReader = (id, sessions, page) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  return detectFlatFields(held, page);
};

const localDuplicates: DocumentDuplicatesReader = async (id, sessions) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  // TRUNCATION IS THE CHANNEL'S and this is the local composition, so it is
  // always false here — the bound lives in the host handler, which is where the
  // walk happens in the shipped application.
  return { groups: await findDuplicatePages(held), truncated: false };
};

/**
 * The production composition of the text read, the way `composition.ts`
 * assembles it — a session lookup and `readPageText`.
 *
 * The real reader rather than a stub answering plausible lines: what the search
 * cases below claim is that a query finds what is IN the document, and a stub
 * is the one thing that cannot say so.
 */
const localPageText: DocumentPageText = async (id, sessions, page) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  const { pages } = await readPageText(held, [page]);
  const only = pages[0];
  if (only === undefined) throw new Error('one page was requested');
  return only;
};

/**
 * The production composition of the text layer's read, the way `composition.ts` assembles it over the host: one
 * structured text's JSON parsed by the one reader, and its letters beside it (ADR-0280). In process, so the letters
 * cross no file; the file's round trip is `pageTextLayer.test.ts`' subject.
 */
const localPageTextLayer: DocumentPageTextLayer = async (id, sessions, page) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  const { json, letters, walked } = await readPageTextWithLetters(held, page);
  return { text: { ...parsePageText(json), truncated: false }, letters: { bytes: letters, walked } };
};

/**
 * The production composition of the structure read, the way `composition.ts`
 * assembles it — the host's own reader under the `structure` name, then the one
 * walk. The real reader for `localPageText`'s reason: what the structure cases
 * claim is about the tags IN the document.
 */
const localPageStructure: DocumentPageStructure = async (id, sessions, page) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  return parsePageStructure(await readPageTextJson(held, page, 'structure'));
};

/** The table read, composed as `composition.ts` composes it. */
const localPageTables: DocumentPageTables = async (id, sessions, page) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  return parsePageTables(await readPageTextJson(held, page, 'table'));
};

/** The page-tool read, composed as `composition.ts` composes it, over the host's own reader. */
const localPageAdjustment: DocumentPageAdjustment = async (id, sessions, page, adjustment) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  return await readPageAdjustment(held, page, adjustment);
};

/**
 * The production composition of the link read, the way `composition.ts`
 * assembles it — a session lookup and `readPageLinks`.
 *
 * The real reader, for `localPageText`'s reason: what a case can then claim is
 * that the lane answers with the links the DOCUMENT carries, and a stub
 * answering plausible ones would prove only that the plumbing returns whatever
 * it was handed.
 */
const localPageLinks: DocumentPageLinksReader = (id, sessions, page) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  return readPageLinks(held, page);
};

/** The production composition of the word-box read (ADR-0137). See {@link localPageLinks}. */
const localWordBoxes: DocumentWordBoxesReader = (id, sessions, page) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  return readPageWordBoxes(held, page);
};

/** The production composition of the outline read. See {@link localPageLinks}. */
const localDestinations: DocumentDestinationsReader = (id, sessions) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  return readDestinations(held);
};

/** The production composition of the layer read. See {@link localPageLinks}. */
const localLayers: DocumentLayersReader = (id, sessions) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  return readLayers(held);
};

const localFonts: DocumentFontsReader = (id, sessions) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  return readDocumentFonts(held);
};

const localDocumentInformation: DocumentInformationReader = (id, sessions) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  return readDocumentInformation(held);
};

const localPageMarks: DocumentPageMarksReader = (id, sessions) => {
  const held = sessions.mupdf;
  if (held === undefined) throw new MissingSessionError(id, 'mupdf');
  return readPageMarksOf(held);
};

/** Every page of the three-page fixture, in order. */
const ALL_PAGES = [0, 1, 2];

/**
 * A typed name as the renderer sends it (ADR-0150): its outline, here one filled block in its line box. Main does not
 * read the outline; it carries it to the writer and keeps the name and the face.
 */
function outlined(text: string): OutlinedSignatureMark {
  return {
    kind: 'outlined',
    text,
    font: 'courier-prime',
    outline: { ops: outlineOpCodes('MLLLZ'), points: [0, 100, 1000, 100, 1000, 400, 0, 400], frame: [0, 0, 1000, 500] },
  };
}

/** What a case supplies for itself: the three that vary between them. */
type Varying = Pick<DocumentCommandsParts, 'documents' | 'bus' | 'engine'>;

/**
 * Every read inert — a graph where nothing answers.
 *
 * ## Two named baselines rather than fifteen arguments per case
 *
 * `DocumentCommands` took fifteen positional parameters until 2026-09-06, so
 * every case here spelt all fifteen and varied two or three of them. What that
 * cost was not typing: a reader could not see which dependency a case was
 * about, because the twelve that never change looked exactly like the three
 * that do.
 *
 * The spread is the remedy and it is a real one — NNN-1's finding is that a
 * value held CONSTANT across a whole file is invisible, and naming the constant
 * is what makes it visible. `INERT` and `LOCAL_READS` say what a case's
 * background is, and what follows the spread is what the case is about.
 *
 * `localExtract` is here rather than a `noExtract` because no case exercises a
 * refusing extract and one that did would say so by overriding it.
 */
const INERT = {
  save: noSaving,
  // AN EMPTY LIBRARY: nothing kept, so a kept picture or signature named here is absent. Its two writes refuse by name,
  // like every inert surface: a case that keeps without meaning to fails at the call.
  library: {
    picture: () => null,
    lookup: () => undefined,
    keepSignature: () => {
      throw new Error('INERT: this case keeps nothing in the library');
    },
    addPicture: () => {
      throw new Error('INERT: this case keeps nothing in the library');
    },
  },
  heldPicture: NO_HELD_PICTURE,
  signaturePicture: noSignaturePicture,
  // DOCUSIGN REFUSES BY NAME here, like every inert surface: a case that reached it
  // without meaning to fails at the call rather than sending anything anywhere.
  docusign: {
    send: () => Promise.reject(new Error('INERT: no DocuSign session in this case')),
    retrieve: () => Promise.reject(new Error('INERT: no DocuSign session in this case')),
    hasSent: () => false,
  },
  geometry: noGeometry,
  pageText: noPageText,
  pageTextLayer: noPageTextLayer,
  pageStructure: noPageStructure,
  pageTables: noPageTables,
  pageAdjustment: noPageAdjustment,
  pageLinks: noPageLinks,
  wordBoxes: noWordBoxes,
  destinations: noDestinations,
  // REFUSES IN BOTH SETS, for the reason `textBlocks` gives below: recognition is
  // the engine host's, and a fixture answering plausible words would be this file
  // inventing one. `ocrTextLayer.test.ts` is where the write is proven and
  // `commandBus.test.ts` is where the pre-read's resolution is.
  ocr: noOcr,
  layers: noLayers,
  fonts: noFonts,
  documentInformation: () => Promise.reject(new Error('INERT: this case reads no document information')),
  pageMarks: noPageMarks,
  signatures: () => Promise.reject(new Error('this case does not read signatures')),
  // EVERY SAVE ASKS, since item 6 — the answer also says whether the save is a removal's — so the inert answer is the
  // ordinary one: an unsigned document, and not a removal.
  signaturesKept: () => Promise.resolve({ signatures: 0, kept: true, certification: null }),
  // THE HOST'S CHECK OF A CUT, in process: the cut opened, read by the same reader, closed (ADR-0291 Decision 7).
  checkedSignedVersion: async (path, end) => {
    const cut = new Uint8Array((await readFile(path)).subarray(0, end));
    const session = await mupdfWriter.open(cut);
    try {
      const read = await readSignatures(session, cut);
      const verifies = read.some((signature) => signature.signedThrough === end && signature.coversDocument && signature.coversWholeFile);
      return verifies ? { sha256: createHash('sha256').update(cut).digest('hex') } : undefined;
    } finally {
      await mupdfWriter.close(session);
    }
  },
  restore: noRestore,
  renew: () => Promise.reject(new Error('INERT: this case saves no removal and must not renew a session')),
  // RESOLVES, unlike the refusing surfaces: a removal's save retakes the picture after its lane and does not await it,
  // so a refusal here would be a rejection nothing handles. The cases about the retake record their own.
  recentPicture: { retake: () => Promise.resolve() },
  annotations: noAnnotations,
  annotationCopy: noAnnotationCopy,
  annotationWords: noAnnotationWords,
  linkAddress: noLinkAddress,
  formFields: noFormFields,
  flatFields: noFlatFields,
  fieldProperties: () => Promise.reject(new Error('this case does not read field properties')),
  buttonActions: () => Promise.reject(new Error('this case does not read a button’s actions')),
  formImportPlan: () => Promise.reject(new Error('this case does not plan an import')),
  barcodes: noBarcodes,
  writeBarcode: noBarcodeWriter,
  accessibility: () => Promise.reject(new Error('this case does not check accessibility')),
  textBlocks: noTextBlocks,
  pageObjects: noPageObjects,
  renderPage: noRenderPage,
  blockFaces: noBlockFaces,
  pageRuns: noPageRuns,
  presentation: noPresentation,
  duplicates: noDuplicates,
  copy: noCopying,
  image: noImages,
  imports: { markdown: noImportFile, csv: noImportFile },
  // NO COMPOSE HOST, which is the state a build with no Win32 platform is in — so a
  // case that reached the import without meaning to is refused by name.
  compose: null,
  csvParts: null,
  imageFiles: noImageFiles,
  composeImages: null,
  // REFUSES BY NAME, like every inert surface: a case that reached the network without
  // meaning to fails at the call rather than fetching anything.
  fetchUrl: () => Promise.reject(new Error('INERT: this case does not fetch a URL')),
  // REFUSES BY NAME for the same reason: a table export through a service supplies its own.
  networkTables: () => Promise.reject(new Error('INERT: this case sends no page to a service')),
  // REFUSES BY NAME too: a picture for a vision ask is the table route's, and a case that asks
  // for one supplies it.
  askPicture: () => Promise.reject(new Error('INERT: this case pictures no page')),
  certificate: noCertificates,
  extract: localExtract,
  snapshot: localSnapshot,
  formData: localFormData,
  annotationData: localAnnotationData,
  pageImage: localPageImage,
  word: localWord,
  // REFUSES BY NAME, like every inert picker: a case that exports text supplies its own.
  pickText: () => Promise.reject(new Error('INERT: this case does not export text')),
  pickContact: () => Promise.reject(new Error('INERT: this case does not save a contact')),
  layoutText: null,
  // NO PRINT DIALOG, the state a platform without one is in; a print case supplies its own.
  print: null,
  // NO SHARE SHEET, the state a platform without one is in; an email case supplies its own.
  share: null,
  // NO PDF/A CONVERTER, the state of a machine that has not provisioned one.
  pdfa: null,
  curves: null,
  countKept: null,
  // NO OFFICE CONVERTER, for the same reason; an Office import case supplies its own.
  officeImport: null,
  // NO COMPOSE HOST, the state of a platform without one; an Optimize case supplies its own.
  optimizer: null,
  pickOffice: () => Promise.reject(new Error('INERT: this case does not export to Office')),
  directory: noDirectory,
  // REFUSES BY NAME: a case that protects a document supplies its own, as `LOCAL_READS` does.
  copies: {
    seal: () => Promise.reject(new Error('INERT: this case seals no copy')),
    refreshSnapshot: () => Promise.reject(new Error('INERT: this case seals no snapshot')),
    sealFailed: () => undefined,
  },
  // REFUSES BY NAME, like every inert surface: a case that reached a page sent to another
  // application without meaning to fails at the call rather than opening or watching anything.
  externalEdit: {
    pick: () => Promise.reject(new Error('INERT: this case sends no page to another application')),
    open: () => Promise.reject(new Error('INERT: this case opens no external editor')),
    watch: {
      watchDirectory: () => {
        throw new Error('INERT: this case watches no folder');
      },
      digest: () => Promise.reject(new Error('INERT: this case reads no edited page')),
      after: () => {
        throw new Error('INERT: this case starts no edit timer');
      },
    },
  },
} as const satisfies Omit<DocumentCommandsParts, keyof Varying>;

/** The same, with every read answering from the session the case holds. */
const LOCAL_READS = {
  ...INERT,
  geometry: localGeometry,
  pageText: localPageText,
  pageTextLayer: localPageTextLayer,
  pageStructure: localPageStructure,
  pageTables: localPageTables,
  pageAdjustment: localPageAdjustment,
  pageLinks: localPageLinks,
  wordBoxes: localWordBoxes,
  destinations: localDestinations,
  layers: localLayers,
  fonts: localFonts,
  documentInformation: localDocumentInformation,
  pageMarks: localPageMarks,
  annotations: localAnnotations,
  annotationCopy: localAnnotationCopy,
  annotationWords: localAnnotationWords,
  linkAddress: localLinkAddress,
  formFields: localFormFields,
  flatFields: localFlatFields,
  fieldProperties: (id, sessions, handles) => {
    const held = sessions.mupdf;
    if (held === undefined) throw new MissingSessionError(id, 'mupdf');
    return readFieldProperties(held, handles);
  },
  buttonActions: (id, sessions, handle) => {
    const held = sessions.mupdf;
    if (held === undefined) throw new MissingSessionError(id, 'mupdf');
    return readButtonActions(held, handle);
  },
  // THE HOST'S ANSWER AS MAIN READS IT: a file that is not form data is `unreadable`, never a throw.
  formImportPlan: async (id, sessions, bytes, format) => {
    const held = sessions.mupdf;
    if (held === undefined) throw new MissingSessionError(id, 'mupdf');
    return readFormImportPlan(held, bytes, format).catch((): 'unreadable' => 'unreadable');
  },
  barcodes: localBarcodes,
  accessibility: async (id, sessions) => {
    const held = sessions.mupdf;
    if (held === undefined) throw new MissingSessionError(id, 'mupdf');
    return checkAccessibility(held);
  },
  // STAYS THE REFUSING ONE even in the local-reads set, and that is not an
  // omission. Every other reader here has a local composition because MuPDF is
  // in this process for these cases; PDFium is not, and a fixture that answered
  // plausible lines would be this file inventing an engine.
  textBlocks: noTextBlocks,
  pageObjects: noPageObjects,
  renderPage: noRenderPage,
  blockFaces: noBlockFaces,
  pageRuns: noPageRuns,
  presentation: noPresentation,
  duplicates: localDuplicates,
  copies: {
    // THE KERNEL'S ONE RULE, `sealCopy`, over MuPDF in this process: the host's sealing without a host.
    seal: (_id, path, command) =>
      sealCopy<MupdfSession>(command, {
        open: async () => {
          try {
            const session = await mupdfWriter.open(new Uint8Array(readFileSync(path)));
            return { session, access: accessFor(session) };
          } catch (thrown) {
            if (thrown instanceof DocumentLocked) return 'locked';
            throw thrown;
          }
        },
        protect: async (session, protect) => {
          await localMupdfWriter.apply({ session, command: protect, sources: [], reads: undefined });
        },
        writeOver: async (session) => {
          const bytes = await mupdfWriter.serialise(session);
          writeFileSync(path, bytes);
          return bytes.byteLength;
        },
        close: (session) => mupdfWriter.close(session),
      }),
    // NO HOST, so no host snapshot: a case that writes snapshots supplies its own.
    refreshSnapshot: () => Promise.resolve(),
    sealFailed: () => undefined,
  },
} as const satisfies Omit<DocumentCommandsParts, keyof Varying>;

describe('the composition point owns DocumentService.run -> CommandBus.execute', () => {
  beforeAll(openDocument);

  it('applies the command and returns the version the LANE stamped', async () => {
    const commands = new DocumentCommands({ ...INERT, documents: service, bus: bus(), engine: engine() });

    // Opened at 1; one applied mutation makes it 2 (ADR-0009 §5).
    const applied = await commands.execute(docId, rotateOnce);
    expect(applied.version).toBe(2);

    // THE BYTE LENGTH, and two findings meet at this assertion.
    //
    // NNNNN-1: it said `toBeGreaterThan(0)`, which a length captured at lane
    // entry satisfies just as well — the pre-command document also has bytes.
    // So the one property `DocumentContext.byteLength` has an argument written
    // about, *read after the bus and not before*, was the one property nothing
    // here separated. `Versioned`'s hazard with the sign flipped, in a case
    // written an hour after the mechanism it guards.
    //
    // The assertion was going to be `not.toBe(openedBytes)`: only the correct
    // path produces a post-command length. MEASURED before it was written,
    // because *they differ* is an assumption about MuPDF rather than a rule —
    // and they do not differ. THEY ARE EQUAL, and that is finding OOOOO-1.
    //
    // A `DocumentRecord`'s `bytes` is `readonly` and a command never replaces
    // it: the mutation lands in the ENGINE SESSION, and main's canonical image
    // stays the bytes that were opened. So `context.byteLength` is correct and
    // **constant**, `document.readRange` serves the pre-command document, and
    // the renderer's view cannot show a rotation whatever it rebinds to.
    //
    // That is a gap between the code and ADR-0031, which argues staleness from
    // *"answering a stale offset out of the new bytes"* — there are no new
    // bytes. This assertion is the evidence, and it is deliberately written as
    // the equality rather than deleted: an equality that passes is what says the
    // mechanism above has nothing to act on yet.
    expect(applied.byteLength).toBeGreaterThan(0);
    expect(applied.byteLength).toBe(openedBytes);

    await expect(ownRotation(0)).resolves.toBe(90);
  });

  it('THE ORDERING CONTROL: two concurrent commands do not interleave their captures', async () => {
    // This is what running the bus INSIDE the lane buys, and the failure it
    // prevents is invisible in the document's final state — both orderings
    // leave page 0 at 180. The evidence is in the second entry's INVERSE.
    //
    // Serialised, the second command captures after the first applied, so its
    // inverse records `{ present: true, raw: 90 }`. Interleaved, both capture
    // before either applies and BOTH inverses record the pre-command state —
    // so undoing twice would leave the page at 90 rather than back where it
    // started, and the document would be in a state it was never in.
    const commands = new DocumentCommands({ ...INERT, documents: service, bus: bus(), engine: engine() });

    await Promise.all([commands.execute(docId, rotateOnce), commands.execute(docId, rotateOnce)]);

    await expect(ownRotation(0)).resolves.toBe(180 + 90);

    const entries = await service.run(docId, (context) => Promise.resolve(context.log.entries));
    const inverses = entries.value.map((entry) =>
      entry.kind === 'invertible' ? entry.inverse : null,
    );

    // COUPLED TO THE TEST ABOVE, deliberately and with a cost worth stating.
    // The service, the session and the document are module-level, so these
    // figures encode the first test's effect: 90 is what it left, 180 is what
    // the first of this pair produced. Run alone, this case fails loudly rather
    // than passing — so it is not vacuous — but a change to the first test moves
    // this one's expectations for a reason that has nothing to do with what it
    // asserts. Left as it is because the alternative is computing the expected
    // values from the observed ones, which is the assertion agreeing with
    // itself.
    //
    // Three commands have run in this describe block: the first test's, and the
    // two above. Read the LAST TWO, and they must differ — which is the whole
    // assertion, because interleaving makes them identical.
    expect(inverses.at(-2)).toStrictEqual([{ page: 0, prior: { present: true, raw: 90 } }]);
    expect(inverses.at(-1)).toStrictEqual([{ page: 0, prior: { present: true, raw: 180 } }]);
  });

  it('a session that cannot be found is a DEFECT, not an outcome', async () => {
    const commands = new DocumentCommands({ ...INERT, documents: service, bus: bus(), engine: noSessions() });

    await expect(commands.execute(docId, rotateOnce)).rejects.toThrow(MissingSessionError);
  });

  it('a POISONED document is refused before the session is looked up', async () => {
    // Built through the real state transitions, so the fixture is the one a
    // poisoned document is actually in — including that the deaths took its
    // session with them.
    //
    // Which is why the assertion is on the CLASS and not merely on rejecting:
    // with the two reads in the other order this document's missing session
    // wins and the failure arrives as MissingSessionError, a `internal` defect
    // rather than the declared outcome the supervisor decided. Those are the
    // two errors this ordering exists to choose between, so an assertion that
    // accepted either would separate nothing.
    const poisoned = noSessions();
    poisoned.hold(docId, { mupdf: session });
    poisoned.recordEnding([docId], docId);
    poisoned.recordEnding([docId], docId);

    const commands = new DocumentCommands({ ...INERT, documents: service, bus: bus(), engine: poisoned });

    await expect(commands.execute(docId, rotateOnce)).rejects.toThrow(DocumentPoisonedError);
  });

  it('a command barred after three strikes is refused before the engine, and a different command on the same document still applies (ADR-0221)', async () => {
    const held = engine();
    for (let strike = 0; strike < 3; strike += 1) {
      held.commandBegan(docId, rotateOnce.kind);
      held.strike(docId, rotateOnce.kind);
      held.commandEnded(docId, rotateOnce.kind, false);
    }
    const commands = new DocumentCommands({ ...INERT, documents: service, bus: bus(), engine: held });

    // THE CLASS AND THE KIND, which the handler turns into the declared failure the person is told the action from.
    await expect(commands.execute(docId, rotateOnce)).rejects.toThrow(CommandLoopedError);
    await expect(commands.execute(docId, rotateOnce)).rejects.toMatchObject({ command: rotateOnce.kind });
    // CONTROL: the document is not poisoned, so another kind of command is not refused.
    expect(held.poisoned(docId)).toBeUndefined();
    expect(held.commandBarred(docId, 'deletePages')).toBe(false);
  });

  it('the lane’s signature read is made INSIDE the command’s ledger, so a host frozen under it strikes the command (ADR-0221, ADR-0291)', async () => {
    const held = engine();
    const runningDuringRead: (string | undefined)[] = [];
    const commands = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: held,
      signaturesKept: () => {
        // WHAT A DEADLINE HERE WOULD BE COUNTED AGAINST: the command the engine says it is running.
        runningDuringRead.push(held.runningCommand(docId));
        return Promise.resolve({ signatures: 0, kept: true, certification: null });
      },
    });

    await commands.execute(docId, rotateOnce);

    // Measured on CI before this was moved: the read ran with no command running, so the freeze `hostDeadline.mjs`
    // makes landed on it as a death against the document, and two poisoned it.
    expect(runningDuringRead).toStrictEqual([rotateOnce.kind]);
    // CONTROL: once the command has ended, nothing is running.
    expect(held.runningCommand(docId)).toBeUndefined();
  });

  it('CONTROL: the same document, unpoisoned, reaches the engine and applies', async () => {
    // Without this the case above is satisfied by an `execute` that refuses
    // everything, and by a supervisor whose `poisoned` answers a count for a
    // document it has never heard of.
    const commands = new DocumentCommands({ ...INERT, documents: service, bus: bus(), engine: engine() });

    const applied = await commands.execute(docId, rotateOnce);
    expect(applied.version).toBeGreaterThan(0);
  });
});

describe('a link’s whole address, through the lane (ADR-0167)', () => {
  const address = `https://example.org/track?id=${'a'.repeat(3000)}`;
  let linked: DocId;
  let linkedSession: MupdfSession;
  let linkedService: DocumentService;

  // A DOCUMENT THAT ALREADY HOLDS THE LINK, on its second page: adding one is terminal, so it checkpoints, and this
  // case is about reading, not about the save path.
  beforeAll(async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([612, 792]);
    const page = pdf.addPage([612, 792]);
    const link = pdf.context.register(
      pdf.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [72, 600, 200, 640], A: { S: 'URI', URI: PDFString.of(address) } }),
    );
    page.node.set(PDFName.of('Annots'), pdf.context.obj([link]));
    const bytes = await pdf.save();
    const path = join(directory, 'linked.pdf');
    writeFileSync(path, bytes);
    const registry = new CapabilityRegistry();
    linkedService = new DocumentService(registry, { documentBytesCeiling: AMPLE_CEILING, checkpointDirectory: CHECKPOINTS });
    const outcome = await linkedService.open(registry.mint(path));
    if (outcome.kind !== 'opened') throw new Error('the linked fixture did not open');
    linked = outcome.docId;
    linkedSession = await mupdfWriter.open(bytes);
  });

  it('answers the address WHOLE, at the version the link list was read at — STALE at any other', async () => {
    const held = new EngineSessions();
    held.hold(linked, { mupdf: linkedSession });
    const commands = new DocumentCommands({ ...LOCAL_READS, documents: linkedService, bus: bus(), engine: held });
    const { version } = await commands.pageLinks(linked, 1);

    // WHOLE, past the listing's 2,048: the listing shows it cut, and following it opens what the document holds.
    expect(await commands.linkAddress(linked, 1, 0, version)).toStrictEqual({ kind: 'address', uri: address });
    // A MOVED DOCUMENT is stale rather than another link's address, and a place with no link is said by name.
    expect(await commands.linkAddress(linked, 1, 0, asDocVersion(Number(version) + 1))).toStrictEqual({ kind: 'stale' });
    expect(await commands.linkAddress(linked, 1, 5, version)).toStrictEqual({ kind: 'no-such-link' });
    // CONTROL: the page without the link has none at that place.
    expect(await commands.linkAddress(linked, 0, 0, version)).toStrictEqual({ kind: 'no-such-link' });
  });
});

// ADR-0254: A STAMP NAMES THE PAGES IT LEFT, read in the lane by the geometry read's `boxes` before the bus, and
// answered by `execute` — the composition point between the kernel's skip (`pdfLibFrame.test.ts`) and the renderer's
// dialog (`packages/ui`' documentCommands.test.ts), which neither of those halves crosses.
describe('a stamp names the pages it left because they display nothing (ADR-0254)', () => {
  it('answers skippedPages from the lane’s read, and an ordinary command answers none', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([612, 792]);
    pdf.addPage([400, 500]).setCropBox(1000, 1000, 10, 10);
    pdf.addPage([612, 792]);
    const bytes = await pdf.save();
    const path = join(directory, 'shows-nothing.pdf');
    writeFileSync(path, bytes);
    const registry = new CapabilityRegistry();
    const stampedService = new DocumentService(registry, { documentBytesCeiling: AMPLE_CEILING, checkpointDirectory: CHECKPOINTS });
    const outcome = await stampedService.open(registry.mint(path));
    if (outcome.kind !== 'opened') throw new Error('the fixture did not open');
    const stampedSession = await mupdfWriter.open(bytes);
    const held = new EngineSessions();
    held.hold(outcome.docId, { mupdf: stampedSession });
    const commands = new DocumentCommands({
      ...LOCAL_READS,
      documents: stampedService,
      // A REAL FLUSH, since a stamp takes a checkpoint before it draws.
      save: { ...noSaving, flush: sessionFlush, stage: stagingFrom(sessionFlush) },
      bus: bus(),
      engine: held,
    });
    const applied = await commands.execute(outcome.docId, {
      kind: 'headerFooterPages',
      pages: 'all',
      header: { left: '', centre: 'Annual report', right: '' },
      footer: { left: '', centre: '', right: '' },
      family: 'Helvetica',
      fontSize: 10,
      marginPoints: 36,
    });
    expect(applied.skippedPages).toStrictEqual([1]);
    // CONTROL: a command that places nothing on pages answers none, from the same lane on the same document.
    const rotated = await commands.execute(outcome.docId, { kind: 'rotatePages', pages: [0], quarterTurns: 1 });
    expect(rotated.skippedPages).toStrictEqual([]);
    await mupdfWriter.close(stampedSession);
  });
});

// ADR-0246: THE STAMPS' READ through this composition point, the lane and the injected reader, against a session the
// stamp writer drew on. Executing the stamp here would take a checkpoint, which needs the save path this file stubs
// (the link case's reason); the command half is `pageMarks.test.ts`'.
describe('document.pageMarks reads the stamps a session holds, through the lane', () => {
  beforeAll(openDocument);

  it('a watermark is read back on every page with its settings, stamped with the lane version', async () => {
    const stamped = await mupdfWriter.open(await pdfBytes());
    const held = new EngineSessions();
    held.hold(docId, { mupdf: stamped });
    const commands = new DocumentCommands({ ...LOCAL_READS, documents: service, bus: bus(), engine: held });
    // CONTROL FIRST: the fixture carries no stamp.
    expect((await commands.pageMarks(docId)).marks.watermark.pages).toBeNull();

    await applyWatermarkPages(stamped, {
      kind: 'watermarkPages',
      pages: 'all',
      text: 'DRAFT',
      opacity: 0.3,
      rotationDegrees: 45,
      fontSize: 40,
      family: 'Helvetica',
      colour: [0.2, 0.3, 0.9],
    });
    const read = await commands.pageMarks(docId);
    expect(read.version).toBeGreaterThan(0);
    expect(read.marks.watermark.pages).toStrictEqual([[0, 2]]);
    expect(JSON.parse(read.marks.watermark.settings ?? 'null')).toMatchObject({ text: 'DRAFT', colour: [0.2, 0.3, 0.9] });
    expect(read.marks.headerFooter.pages).toBeNull();
    await mupdfWriter.close(stamped);
  });
});

describe('the view model is the route a mutation reaches the screen by (OOOOO-1)', () => {
  beforeAll(openDocument);

  it('reports the geometry the session holds, stamped with the lane version', async () => {
    const commands = new DocumentCommands({ ...LOCAL_READS, documents: service, bus: bus(), engine: engine() });

    const model = await commands.viewModel(docId, ALL_PAGES);

    expect(model.pageCount).toBe(3);
    expect(model.rotations).toHaveLength(ALL_PAGES.length);
    expect(model.version).toBeGreaterThan(0);
    // CONTROL for the case below: a document whose catalog says nothing reads left to right.
    expect(model.direction).toBe('L2R');
  });

  it('carries a RIGHT-TO-LEFT document’s reading order, written by another library, to the answer (ADR-0284 Decision 10)', async () => {
    const written = await PDFDocument.create();
    for (let index = 0; index < 3; index += 1) written.addPage([612, 792]);
    written.catalog.getOrCreateViewerPreferences().setReadingDirection(ReadingDirection.R2L);
    const session = await mupdfWriter.open(await written.save());
    try {
      const held = new EngineSessions();
      held.hold(docId, { mupdf: session });
      const commands = new DocumentCommands({ ...LOCAL_READS, documents: service, bus: bus(), engine: held });
      expect((await commands.viewModel(docId, [0])).direction).toBe('R2L');
    } finally {
      await mupdfWriter.close(session);
    }
  });

  it('THE CLAIM: a rotate moves the view model while the BYTE ROUTE reports nothing', async () => {
    const commands = new DocumentCommands({ ...LOCAL_READS, documents: service, bus: bus(), engine: engine() });

    const before = await commands.viewModel(docId, ALL_PAGES);
    const applied = await commands.execute(docId, rotateOnce);
    const after = await commands.viewModel(docId, ALL_PAGES);

    // The two halves of the finding, side by side, which is the only place they
    // can be compared. `byteLength` is main's canonical image and it does NOT
    // move — a `DocumentRecord`'s bytes are `readonly` — so everything the
    // renderer reads through `document.readRange` is the document it opened.
    expect(applied.byteLength).toBe(openedBytes);
    expect(after.rotations[0]).toBe((before.rotations[0] ?? 0) + 90);
    // AND THE REST OF THE MODEL DID NOT MOVE. Without this, an implementation
    // that reported the last command's rotation for every page passes, and so
    // does one that rebuilt the model from the command's intent rather than
    // from the engine.
    expect(after.rotations.slice(1)).toStrictEqual(before.rotations.slice(1));
    expect(after.version).toBe(applied.version);
  });

  it('a POISONED document refuses the READ rather than answering an empty model', async () => {
    const poisoned = new EngineSessions();
    poisoned.hold(docId, { mupdf: session });
    poisoned.recordEnding([docId], docId);
    poisoned.recordEnding([docId], docId);

    const commands = new DocumentCommands({ ...LOCAL_READS, documents: service, bus: bus(), engine: poisoned });

    // The asymmetry this rejects: refusing every command while answering reads
    // would draw a document nobody can act on, and a plausible-looking model is
    // exactly what a caller cannot tell from a current one.
    await expect(commands.viewModel(docId, ALL_PAGES)).rejects.toThrow(DocumentPoisonedError);
  });

  it('a document with no session is a DEFECT here, as it is for a command', async () => {
    const commands = new DocumentCommands({ ...LOCAL_READS, documents: service, bus: bus(), engine: noSessions() });

    await expect(commands.viewModel(docId, ALL_PAGES)).rejects.toThrow(MissingSessionError);
  });
});

describe('signatures: only a signature that could not be read answers unreadable (GGGGGG-1)', () => {
  function reading(signatures: () => Promise<never>): DocumentCommands {
    return new DocumentCommands({ ...LOCAL_READS, signatures, documents: service, bus: bus(), engine: engine() });
  }

  it('answers UNREADABLE for the host’s signatures-unreadable refusal', async () => {
    const commands = reading(() =>
      Promise.reject(new EngineCallFailed('engine/signatures', 'signatures-unreadable')),
    );
    await expect(commands.signatures(docId)).resolves.toStrictEqual({ signatures: [], unreadable: true, fileChanged: false });
  });

  // FOUND 2026-12-19: bytes added to a signed file while its tab was open read as "Unchanged since it was signed".
  it('says the FILE CHANGED once another program has written it since it was opened, and not before', async () => {
    const commands = new DocumentCommands({ ...LOCAL_READS, signatures: () => Promise.resolve([]), documents: service, bus: bus(), engine: engine() });
    expect((await commands.signatures(docId)).fileChanged).toBe(false);
    const path = (await service.read(docId, (context) => Promise.resolve(context.path))).value;
    const asOpened = readFileSync(path);
    const written = statSync(path).mtime;
    try {
      // CONTROL: the change time moves and the content does not, which is not a file somebody wrote.
      chmodSync(path, 0o444);
      chmodSync(path, 0o666);
      expect((await commands.signatures(docId)).fileChanged).toBe(false);
      writeFileSync(path, Buffer.concat([asOpened, Buffer.from('% added later')]));
      expect((await commands.signatures(docId)).fileChanged).toBe(true);
      // THE TIME ALONE: the same length, written again.
      writeFileSync(path, asOpened);
      utimesSync(path, written, new Date(written.getTime() + 5000));
      expect((await commands.signatures(docId)).fileChanged).toBe(true);
      // GONE is the save's to say, never *changed*.
      rmSync(path);
      expect((await commands.signatures(docId)).fileChanged).toBe(false);
    } finally {
      writeFileSync(path, asOpened);
    }
  });

  // THE DECISION IS THE ASSERTION: each of these used to resolve to the answer
  // above, which is a sentence about the document. They must reject instead.
  it.each([
    ['another refusal from the host', new EngineCallFailed('engine/signatures', 'signatures-failed')],
    ['a lost session', new EngineSessionGone('engine/signatures')],
    ['a plain throw', new Error('the host went away')],
  ])('PROPAGATES %s rather than calling it an unreadable signature', async (_name, thrown) => {
    const commands = reading(() => Promise.reject(thrown));
    await expect(commands.signatures(docId)).rejects.toBe(thrown);
  });
});

describe('the handler answers ADR-0009 §9 rather than assuming wrapHandler did', () => {
  /** Discards a diagnostic, for the cases that are not about where it went. */
  function ignore(_incident: Incident): void {
    // The sink is required rather than defaulted, so "not interested" has to be
    // written down. See `incident.ts`.
  }

  /** The real boundary, so what is asserted is what would cross a process. */
  function wrapped(commands: DocumentCommands, sink: (incident: Incident) => void = ignore) {
    return wrapHandler(
      channels,
      'document.execute',
      executeCommandHandler(commands, createCommandMint(new CapabilityRegistry(), () => Promise.resolve({ kind: 'unreadable' }))),
      new IncidentLog(sink),
    );
  }

  function recorder(): { sink: (incident: Incident) => void; seen: Incident[] } {
    const seen: Incident[] = [];
    return { sink: (incident) => seen.push(incident), seen };
  }

  it('a document that is not open is a DECLARED code, carrying no incident id', async () => {
    const closed = new DocumentService(new CapabilityRegistry(), { documentBytesCeiling: AMPLE_CEILING, checkpointDirectory: CHECKPOINTS });
    const commands = new DocumentCommands({ ...INERT, documents: closed, bus: bus(), engine: engine() });
    const result = await wrapped(commands)({ docId, command: rotateOnce });

    // The whole failure, asserted as a whole: a declared outcome hides nothing,
    // so there is no log entry for an id to point at.
    expect(result).toStrictEqual({ ok: false, error: { code: 'document-not-open' } });
  });

  it('CONTROL: a defect becomes `internal` with an id the log actually minted', async () => {
    // Without this, the case above is satisfied by a handler that reports
    // `document-not-open` for everything.
    const { sink, seen } = recorder();
    const commands = new DocumentCommands({ ...INERT, documents: service, bus: bus(), engine: noSessions() });
    const result = await wrapped(commands, sink)({ docId, command: rotateOnce });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('internal');
    if (result.error.code !== 'internal') return;
    expect(seen[0]?.id).toBe(result.error.incident);
  });

  describe('a region recognition the SERVICE refused is a declared code, not `internal`', () => {
    /** The Claude region tool's command, as `ocrRegionTool.ts` builds it. */
    const claudeRegion: Command = {
      kind: 'ocrPage',
      page: 0,
      languages: ['eng'],
      engine: 'claude',
      region: { x0: 72, y0: 72, x1: 300, y1: 200 },
    };

    /** Commands whose recognition pre-read answers with `thrown`, counting the calls. */
    function refusedBy(thrown: Error): { commands: DocumentCommands; asked: () => number } {
      let asked = 0;
      const commands = new DocumentCommands({
        ...LOCAL_READS,
        ocr: () => {
          asked += 1;
          return Promise.reject(thrown);
        },
        documents: service,
        // PDF-LIB AND A REAL FLUSH, because pdf-lib writes the recognised layer from the
        // document's bytes: without either the bus refuses before the pre-read, and the service
        // is never asked — which the count below is there to catch.
        save: { ...noSaving, flush: sessionFlush, stage: stagingFrom(sessionFlush) },
        bus: new CommandBus({ mupdf: localMupdfWriter, 'pdf-lib': localPdfLibWriter }),
        engine: engine(),
      });
      return { commands, asked: () => asked };
    }

    it.each([
      [new ClaudeRecognitionRefused('out-of-credit', 'the Anthropic account is out of credit (400)'), 'service-out-of-credit'],
      [new ClaudeRecognitionRefused('unauthorised', 'the Claude API refused the key (401)'), 'service-unauthorised'],
      [new AzureRecognitionRefused('timed-out', 'Azure did not finish'), 'service-unavailable'],
      [new ClaudeRecognitionRefused('truncated', 'the answer was cut off'), 'service-refused'],
      [new NetworkKeyMissing('claude'), 'service-no-key'],
    ])('%s reaches the renderer as %s, with nothing logged', async (thrown, code) => {
      const { sink, seen } = recorder();
      const { commands, asked } = refusedBy(thrown);

      const result = await wrapped(commands, sink)({ docId, command: claudeRegion });

      // THE PRE-READ RAN: without it the code could come from anywhere upstream of the service.
      expect(asked()).toBe(1);
      expect(result).toStrictEqual({ ok: false, error: { code } });
      expect(seen).toStrictEqual([]);
    });

    it('CONTROL: an ordinary throw from the same pre-read is still a defect, with an incident', async () => {
      const { sink, seen } = recorder();
      const { commands, asked } = refusedBy(new Error('not a service answer'));

      const result = await wrapped(commands, sink)({ docId, command: claudeRegion });

      expect(asked()).toBe(1);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe('internal');
      expect(seen).toHaveLength(1);
    });
  });

  describe('the VIEW MODEL handler maps the same classes, and nothing had checked (RRRRR-1)', () => {
    /**
     * The real boundary again, for the read rather than the command.
     *
     * A separate wrapper because `wrapHandler` is bound to one channel: it
     * validates against that channel's schemas, so asserting the view model's
     * codes through `document.execute`'s wrapper would prove nothing about the
     * channel a renderer actually calls.
     */
    function wrappedRead(commands: DocumentCommands, sink: (incident: Incident) => void = ignore) {
      return wrapHandler(
        channels,
        'document.viewModel',
        createContractHandlers({
          // INERT: this case is about a document command, and an assistant with no key
          // and nowhere to push answers the state a machine without one is in.
          assistant: createAssistant({
            secret: () => undefined,
            setting: (definition) => definition.fallback,
            send: () => undefined,
            openInBrowser: () => Promise.resolve(),
          }),
          appInfo: { version: '0.0.0', installChannel: 'development', userName: 'A. Tester', cloudProviders: ['onedrive', 'google-drive'], mediaFoundation: true },
          capabilities: new CapabilityRegistry(),
          commands,
          documents: service,
          openedDocument: () => Promise.resolve(),
          unlockDocument: () => Promise.resolve({ kind: 'not-locked' as const }),
          pickDocument: () => Promise.resolve(null),
          recent: createRecentFiles({ read: () => ({}), write: () => undefined }),
          recentRoots: [],
          recentPictures: NO_RECENT_PICTURES, fileIdentity: readFileIdentity, library: unusedLibrarySurface(),
          reviewPrompt: NO_REVIEW_PROMPT,
        memoryRelease: NO_MEMORY_RELEASE,
        rendererEnding: NO_RENDERER_ENDING,
          settings: { read: () => ({}), write: () => undefined },
          secrets: { available: () => false, read: () => ({}), write: () => undefined },
          chatHistory: noDocumentHistory(),
          pickSettingsFile: () => Promise.resolve(null), openSettingsFile: () => Promise.resolve(null),
          revealLog: () => Promise.resolve(false),
          revealPath: () => Promise.resolve(false),
          titleBarOverlay: () => false,
          confirmClose: () => false,
          edit: () => false,
        copyText: () => false,
        openWebPage: () => Promise.resolve(false),
        openLink: () => Promise.reject(new Error('this case follows no link')),
        postForm: () => Promise.reject(new Error('this case sends no form')),
        postDocument: () => Promise.reject(new Error('this case sends no document')),
        openStore: () => Promise.resolve(false),
          closeListening: () => false,
        cloud: unconfiguredCloud(),
        attachments: NO_ATTACHMENTS,
          readDictionary: () => Promise.resolve(null),
          ocrLanguages: () => Promise.resolve([]),
          components: () => Promise.resolve([]),
        prepareEditing: () => Promise.resolve(false),
        })['document.viewModel'],
        new IncidentLog(sink),
      );
    }

    it('a POISONED document reaches the renderer as a declared code, not as `internal`', async () => {
      // The mapping is what `commandHandlers.ts` exists to do, and its failure
      // mode is a class that stops being matched and arrives as `internal` with
      // its diagnostic withheld — an unexplained defect for the one refusal a
      // user can be told about. `documentCommands.test.ts` proved the METHOD
      // throws; nothing proved the handler answers.
      const poisoned = new EngineSessions();
      poisoned.hold(docId, { mupdf: session });
      poisoned.recordEnding([docId], docId);
      poisoned.recordEnding([docId], docId);
      const commands = new DocumentCommands({ ...LOCAL_READS, documents: service, bus: bus(), engine: poisoned });

      const result = await wrappedRead(commands)({ docId, pages: [0] });

      expect(result).toStrictEqual({ ok: false, error: { code: 'document-poisoned' } });
    });

    it('CONTROL: the same handler ANSWERS for a document that is fine', async () => {
      // Without this, the case above is satisfied by a handler that refuses
      // everything — which would blank the renderer while looking like careful
      // error mapping.
      const commands = new DocumentCommands({ ...LOCAL_READS, documents: service, bus: bus(), engine: engine() });

      const result = await wrappedRead(commands)({ docId, pages: [0] });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.pageCount).toBe(3);
      expect(result.value.rotations).toHaveLength(1);
    });

    it('a defect is `internal` with an id, so the two are not one bucket', async () => {
      const { sink, seen } = recorder();
      const commands = new DocumentCommands({ ...LOCAL_READS, documents: service, bus: bus(), engine: noSessions() });

      const result = await wrappedRead(commands, sink)({ docId, pages: [0] });

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe('internal');
      if (result.error.code !== 'internal') return;
      expect(seen[0]?.id).toBe(result.error.incident);
    });
  });

  describe('THE PATH DOES NOT CROSS, and the control proves it was there to cross', () => {
    /**
     * The measured shape, constructed directly so it holds on every platform.
     *
     * A rethrown `EPERM` from the kernel's identity read looks exactly like
     * this, with the same path in the stack — and the main-side diagnostic
     * copies the message, copies the stack, and recurses into the cause with
     * itself, so all three carry it.
     *
     * The function that does that copying is deliberately **not named here**.
     * The advisory register's reachability walk is a text search over this
     * glob and cannot tell a comment from a call, so naming it would expire
     * the verdict this file exists to evidence. That is the instrument being
     * right rather than blunt: a comment in a scanned file is scanned text,
     * and `mupdfWriter.ts` learned the same thing about the format dispatcher.
     */
    const SECRET = 'C:\\Users\\someone\\Documents\\salary-review.pdf';

    function throwsWithPath(): DocumentCommands {
      return new DocumentCommands({
        ...INERT,
        documents: service,
        bus: bus(),
        engine: {
          poisoned: () => undefined,
          opensOnlyWithPassword: () => false,
          opensWith: () => undefined,
          protected: () => undefined,
          protectionStepped: () => undefined,
          commandBegan: () => undefined,
          commandEnded: () => undefined,
          commandBarred: () => false,
          writerDefect: () => undefined,
          engineChange: () => undefined,
          sessions: () => {
            const cause = new Error(`EPERM: operation not permitted, stat '${SECRET}'`);
            cause.stack = `Error: EPERM: operation not permitted, stat '${SECRET}'\n    at readFileIdentity (${SECRET}:1:1)`;
            const thrown = new Error(`Could not read ${SECRET}`, { cause });
            thrown.stack = `Error: Could not read ${SECRET}\n    at sessionFor (${SECRET}:2:2)`;
            throw thrown;
          },
        },
      });
    }

    it('the renderer-facing failure carries the path in NO field', async () => {
      const result = await wrapped(throwsWithPath())({ docId, command: rotateOnce });

      expect(result.ok).toBe(false);
      if (result.ok) return;

      // Serialised, so a field nobody thought to name is covered too.
      expect(JSON.stringify(result.error)).not.toContain(SECRET);
      expect(JSON.stringify(result.error)).not.toContain('salary-review');
      // And by name, one at a time: a sanitiser that missed one of the three
      // would pass a test that checked the other two.
      const asRecord = result.error as unknown as Record<string, unknown>;
      expect(asRecord['message']).toBeUndefined();
      expect(asRecord['stack']).toBeUndefined();
      expect(asRecord['cause']).toBeUndefined();
      expect(Object.keys(result.error).sort()).toStrictEqual(['code', 'incident']);
    });

    it('CONTROL: and the path IS in message, stack and a NESTED cause, main-side', async () => {
      // B2's control: this reproduces the leak the case above asserts is
      // closed. Without it that case passes against an error that never
      // carried a path — the vacuous shape, in the exact place §9 is about.
      const { sink, seen } = recorder();
      await wrapped(throwsWithPath(), sink)({ docId, command: rotateOnce });

      const diagnostic = seen[0]?.diagnostic;
      expect(diagnostic).toBeDefined();
      expect(diagnostic?.message).toContain(SECRET);
      expect(diagnostic?.stack).toContain(SECRET);
      expect(diagnostic?.cause?.message).toContain(SECRET);
      expect(diagnostic?.cause?.stack).toContain(SECRET);
    });
  });

  it('everything this channel puts on the wire survives structuredClone, deep-equal', async () => {
    // The hard shape an in-process test cannot see (audit item 2): the
    // transport clones, and a value carrying anything unclonable passes every
    // function call and dies at the first Electron call.
    const commands = new DocumentCommands({ ...INERT, documents: service, bus: bus(), engine: engine() });
    const params = { docId, command: rotateOnce };
    expect(structuredClone(params)).toStrictEqual(params);

    const success = await wrapped(commands)(params);
    expect(structuredClone(success)).toStrictEqual(success);

    const closed = new DocumentService(new CapabilityRegistry(), { documentBytesCeiling: AMPLE_CEILING, checkpointDirectory: CHECKPOINTS });
    const declined = await wrapped(
      new DocumentCommands({ ...INERT, documents: closed, bus: bus(), engine: engine() }),
    )(params);
    expect(structuredClone(declined)).toStrictEqual(declined);
  });

  describe('save, through the real service and the real filesystem', () => {
    /** Names each case's own file. A counter rather than a clock: same run, same names. */
    let savables = 0;

    /**
     * ITS OWN FILE, ITS OWN SERVICE AND ITS OWN SESSION, deliberately.
     *
     * These cases WRITE, and the shared fixture is opened once in `beforeAll`
     * and read by every other case in this file. A save over it would leave
     * later cases running against bytes MuPDF produced rather than the bytes
     * `pdfBytes` wrote — which would not fail, and that is the problem: a
     * fixture quietly replaced mid-file is the kind of coupling that surfaces
     * as an unrelated case going red weeks later.
     *
     * THE SESSION TOO, opened here from the same bytes. The shared `session` is assigned by a SIBLING block's
     * `beforeAll(openDocument)`, so these cases held it only when that block had run first: run alone (`-t`), every
     * save case met an undefined session and `MissingSessionError` (item L of the cloud-3 list, 2026-10-02).
     */
    async function aSavableDocument(
      /** What the writer says about the next save and the signatures — the real decision unless a case says otherwise. */
      signaturesKept: DocumentCommandsParts['signaturesKept'] = signatureFacts,
      /** Which backups Monstera made — the product's ledger on the real disk unless a case holds a file. */
      provenance: BackupProvenance = ledger(),
      /** Where *Save a copy*'s picker answers, for the cases that write one; a dismissed picker otherwise. */
      copyTo: string | null = null,
      /** The file's access and the save's filesystem, for the cases about a save that is not written (7b). */
      file: {
        readonly probeAccess?: FileAccessProbe;
        readonly surface?: AtomicWriteSurface;
        /** Run while the picker is up, against the document's file: a save made while the person chooses a name. */
        readonly whilePicking?: (path: string) => void;
        /** Told of each check of a signed version the host is asked to make, by where its cut ends. */
        readonly checking?: (end: number) => void;
      } = {},
    ): Promise<{
      commands: DocumentCommands;
      saved: DocId;
      path: string;
      before: Uint8Array;
      /** Rebuilds the document's session from its own bytes and holds the new one — the supervisor's restore, adopt and restart. */
      rebuild: () => Promise<void>;
      /** The document's version, read through its lane as every command reads it. */
      version: () => Promise<DocVersion>;
      /** The bytes the document's session holds now. */
      serialised: () => Promise<Uint8Array>;
      /** Each snapshot a restore wrote, with the bytes the session was then rebuilt from: the supervisor's restore. */
      restored: { readonly snapshot: string; readonly bytes: Uint8Array }[];
      /** Each path whose Recent picture was retaken. */
      retaken: string[];
      /** Each staging the commands asked for, in order (ADR-0287). */
      stagings: Staging[];
    }> {
      const stagings: Staging[] = [];
      savables += 1;
      const path = join(directory, `save-${String(savables)}.pdf`);
      const before = await pdfBytes();
      writeFileSync(path, before);

      const registry = new CapabilityRegistry();
      const own = new DocumentService(registry, {
        documentBytesCeiling: AMPLE_CEILING,
        checkpointDirectory: CHECKPOINTS,
        ...(file.probeAccess === undefined ? {} : { probeAccess: file.probeAccess }),
      });
      const outcome = await own.open(registry.mint(path));
      if (outcome.kind !== 'opened') throw new Error(`fixture did not open: ${outcome.kind}`);

      const held = new EngineSessions();
      let current = await mupdfWriter.open(before);
      held.hold(outcome.docId, { mupdf: current });
      const restored: { readonly snapshot: string; readonly bytes: Uint8Array }[] = [];
      const retaken: string[] = [];

      return {
        path,
        before,
        restored,
        retaken,
        stagings,
        rebuild: async () => {
          current = await mupdfWriter.open(await mupdfWriter.serialise(current));
          held.hold(outcome.docId, { mupdf: current });
        },
        version: async () => (await own.run(outcome.docId, (context) => Promise.resolve(context.version))).value,
        serialised: () => {
          const now = held.sessions(outcome.docId)?.mupdf;
          if (now === undefined) throw new Error('the fixture holds a session');
          return mupdfWriter.serialise(now);
        },
        saved: outcome.docId,
        commands: new DocumentCommands({
          ...LOCAL_READS,
          signaturesKept,
          checkedSignedVersion: (at, end) => {
            file.checking?.(end);
            return LOCAL_READS.checkedSignedVersion(at, end);
          },
          documents: own,
          bus: bus(),
          engine: held,
          // THE SUPERVISOR'S RENEWAL, as the composition root composes it: the write puts the bytes in a snapshot, the
          // session is opened from that file and only then held, and a file that needs a password answers `locked`
          // with the old session kept.
          renew: async (id, write) => {
            const snapshot = join(directory, `save-${String(savables)}-snapshot-${String(restored.length)}.pdf`);
            await write(snapshot);
            const bytes = new Uint8Array(readFileSync(snapshot));
            try {
              current = await mupdfWriter.open(bytes);
            } catch (thrown) {
              if (thrown instanceof DocumentLocked) return 'locked';
              throw thrown;
            }
            held.hold(id, { mupdf: current });
            restored.push({ snapshot, bytes });
            return 'renewed';
          },
          recentPicture: {
            retake: (_id, picturePath) => {
              retaken.push(picturePath);
              return Promise.resolve();
            },
          },
          copy: {
            // ITS OWN FILE where a case asks for it, which is a path this fixture names only once it is made.
            pick: () => {
              file.whilePicking?.(path);
              return Promise.resolve(
                copyTo === ITS_OWN_FILE ? path : copyTo === ITS_OWN_FILE_SPELT_OTHERWISE ? `${dirname(path)}${sep}.${sep}${basename(path)}` : copyTo,
              );
            },
            checkTarget: (target, source) => own.checkCopyTarget(target, source),
          },
          save: {
            provenance,
            // THE REAL SURFACE AND THE REAL CHECK. Every other case in this
            // file is about a decision; this one is the first caller, and a
            // seam whose every test injects its surfaces is unproven against a
            // filesystem that has opinions about renaming open files on
            // Windows.
            deps: {
              checkWriteTarget: (id) => own.checkWriteTarget(id),
              surface: file.surface ?? nodeFileSurface,
              names: (target) => siblingNames(target, 1),
              wait: () => Promise.resolve(),
            },
            flush: (_docId, sessions) => {
              const held_ = sessions.mupdf;
              if (held_ === undefined) throw new Error('the fixture holds a session');
              return mupdfWriter.serialise(held_);
            },
            deliver: (_docId, sessions) => {
              const held_ = sessions.mupdf;
              if (held_ === undefined) throw new Error('the fixture holds a session');
              return mupdfWriter.serialise(held_, { marks: 'engraved' });
            },
            // THE STAGING ASKED FOR, honoured as the host honours it (ADR-0287): a file a person keeps is engraved.
            stage: async (_docId, sessions, staging) => {
              const held_ = sessions.mupdf;
              if (held_ === undefined) throw new Error('the fixture holds a session');
              stagings.push(staging);
              return stagedBytes(await mupdfWriter.serialise(held_, staging.marks === 'engraved' ? { marks: 'engraved' } : undefined));
            },
          },
        }),
      };
    }

    it('A SAVE NOT WRITTEN says why, from the file asked AFTER the failure: the same refused rename is read-only or held (7b)', async () => {
      // A RENAME WINDOWS REFUSES WITH `EPERM`, which is what a read-only target and a held one both answer there.
      const refusingRename: AtomicWriteSurface = {
        ...nodeFileSurface,
        rename: () => Promise.reject(Object.assign(new Error('EPERM: operation not permitted, rename'), { code: 'EPERM' })),
      };
      const answers: string[] = [];
      for (const access of ['read-only', 'writable'] as const) {
        const probed: string[] = [];
        const t = await aSavableDocument(undefined, ledger(), null, {
          surface: refusingRename,
          probeAccess: (path) => {
            probed.push(path);
            return Promise.resolve(access);
          },
        });
        await t.commands.execute(t.saved, rotateOnce);

        const outcome = await t.commands.save(t.saved, { breakSignatures: false });

        expect(outcome).toMatchObject({ kind: 'write-failed', failure: { stage: 'rename', detail: 'EPERM' } });
        if (outcome.kind === 'write-failed') answers.push(outcome.cause);
        // THE DOCUMENT'S OWN FILE was asked, and it is as it was: invariant 18.
        expect(probed).toStrictEqual([t.path]);
        expect(Buffer.from(readFileSync(t.path)).equals(Buffer.from(t.before))).toBe(true);
      }
      // CONTROL, the pair: one failure, two files, two causes — so the cause is the file's answer and not the code's.
      expect(answers).toStrictEqual(['read-only', 'held']);
    });

    it('SAVE writes a placed picture as part of the page, and the session keeps it as a layer to move (ADR-0287)', async () => {
      // A 16 by 8 opaque PNG, built from zlib's own pieces (B10: nothing committed).
      const chunk = (type: string, data: Buffer): Buffer => {
        const length = Buffer.alloc(4);
        length.writeUInt32BE(data.length);
        const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
        const sum = Buffer.alloc(4);
        sum.writeUInt32BE(crc32(body));
        return Buffer.concat([length, body, sum]);
      };
      const header = Buffer.alloc(13);
      header.writeUInt32BE(16, 0);
      header.writeUInt32BE(8, 4);
      header[8] = 8;
      header[9] = 2;
      const rows = Buffer.alloc((16 * 3 + 1) * 8, 0x30);
      for (let y = 0; y < 8; y += 1) rows[y * (16 * 3 + 1)] = 0;
      const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);

      const t = await aSavableDocument();
      await t.commands.execute(t.saved, {
        kind: 'placeImage',
        pages: [0],
        rect: { x0: 20, y0: 20, x1: 120, y1: 70 },
        bytes: new Uint8Array(png),
        stamp: { author: 'A. Tester', created: '2026-11-06T09:00:00.000Z' },
      });
      const outcome = await t.commands.save(t.saved, { breakSignatures: false });
      expect(outcome.kind).toBe('saved');

      const stampsIn = async (bytes: Uint8Array): Promise<number> => {
        const opened = await mupdfWriter.open(bytes);
        try {
          return await withDocument(opened, (document) => {
            const annots = document.findPage(0).get('Annots');
            let count = 0;
            if (annots.isArray()) annots.forEach((each) => (count += String(each.get('Subtype')) === '/Stamp' ? 1 : 0));
            return count;
          });
        } finally {
          await mupdfWriter.close(opened);
        }
      };
      // THE ROUTE ASKED FOR A FILE A PERSON KEEPS, and the file on disk has no stamp layer.
      // AND IT IS A SAVE, the one write a signed document goes on from.
      expect(t.stagings.at(-1)).toStrictEqual({ outline: 'kept', marks: 'engraved', certification: 'kept', append: 'saved' });
      expect(await stampsIn(new Uint8Array(readFileSync(t.path)))).toBe(0);
      // CONTROL: the session still holds the stamp, so it moves until the document is closed.
      expect(await stampsIn(await t.serialised())).toBe(1);
    });

    it('SAVE AND TAKE answers the image of the version it saved, though a command is queued right behind it (CR-DOC-04)', async () => {
      const rotationIn = async (bytes: Uint8Array): Promise<number> => {
        const opened = await mupdfWriter.open(bytes);
        try {
          return await withDocument(opened, (document) => document.loadPage(0).getObject().get('Rotate').asNumber());
        } finally {
          await mupdfWriter.close(opened);
        }
      };
      const t = await aSavableDocument();
      await t.commands.execute(t.saved, rotateOnce);

      // QUEUED BEFORE EITHER IS AWAITED, so the second rotation is next in the lane after the save's entry: the
      // interleaving the old order lost, where the image was asked for as an entry of its own after this one.
      const taking = t.commands.saveAndTake(t.saved, { breakSignatures: false });
      const later = t.commands.execute(t.saved, rotateOnce);
      const [{ outcome, image }] = await Promise.all([taking, later]);

      expect(outcome.kind).toBe('saved');
      if (image === null) throw new Error('a save that landed took no image');
      // THE IMAGE IS STAGED, never read into `main` (ADR-0165's remainder): placed here to be read.
      const placed = async (staged: StagedImage): Promise<Uint8Array> => {
        const file = join(mkdtempSync(join(tmpdir(), 'monstera-taken-')), 'taken.pdf');
        await placeStaged(staged, file);
        return new Uint8Array(readFileSync(file));
      };
      // THE SAVED VERSION'S, as the file on disk holds it: one quarter turn.
      expect([await rotationIn(await placed(image)), await rotationIn(new Uint8Array(readFileSync(t.path)))]).toStrictEqual([90, 90]);
      // CONTROL: the document moved on behind it, so an image asked for now — the old second entry — would not match.
      expect(await rotationIn(await placed(await t.commands.currentStaged(t.saved)))).toBe(180);
    });

    it('HOLDS BACK a save that would break signatures — the file untouched — and writes it once the person agreed', async () => {
      const asked: unknown[] = [];
      const { commands, saved, path, before } = await aSavableDocument((session) => {
        asked.push(session);
        return Promise.resolve({ signatures: 2, kept: false, certification: null });
      });

      expect(await commands.save(saved, { breakSignatures: false })).toStrictEqual({ kind: 'breaks-signatures', signatures: 2 });
      // NOTHING WRITTEN: the file is the bytes the case wrote.
      expect(Buffer.from(readFileSync(path)).equals(Buffer.from(before))).toBe(true);
      expect(asked).toHaveLength(1);

      // AGREED: the save lands. The writer IS asked again, since item 6 — the same answer says whether this save is a
      // removal's, which decides its backup — and an agreed save does not skip that question.
      expect((await commands.save(saved, { breakSignatures: true })).kind).toBe('saved');
      expect(asked).toHaveLength(2);
      expect(Buffer.from(readFileSync(path)).equals(Buffer.from(before))).toBe(false);
    });

    /** The files beside `path` whose bytes are `before`: a copy of the document a save replaced. */
    const holdsReplaced = (path: string, before: Uint8Array): string[] =>
      readdirSync(directory)
        .filter((name) => name.startsWith(basename(path)) && name !== basename(path))
        .filter((name) => Buffer.from(readFileSync(join(directory, name))).equals(Buffer.from(before)));

    const sanitize: Command = { kind: 'sanitizeDocument', parts: ['javascript'] };

    /**
     * THE OWNER'S REVIEW OF 0.1.9.0 (ADR-0139): a redaction's save left a `.bak` of the unredacted file. The save asked
     * the engine session, and a restore, an adopt or a host restart REBUILDS the session without its mark — modelled
     * here exactly as the supervisor does it, a new session opened from the old one's bytes and held in its place.
     * Everything is real: the service, the bus, the engine, the save pipeline and the disk.
     */
    it('a REMOVAL keeps no backup EVEN AFTER the session is rebuilt — CONTROL: an ordinary edit backs the file up', async () => {
      const removal = await aSavableDocument();
      await removal.commands.execute(removal.saved, sanitize);
      await removal.rebuild();
      const removed = await removal.commands.save(removal.saved, { breakSignatures: false });
      expect(removed).toMatchObject({ kind: 'saved', previousKeptAt: null, cleared: { backups: 0, kept: [] } });
      expect(holdsReplaced(removal.path, removal.before)).toStrictEqual([]);

      const ordinary = await aSavableDocument();
      await ordinary.commands.execute(ordinary.saved, rotateOnce);
      await ordinary.rebuild();
      const kept = await ordinary.commands.save(ordinary.saved, { breakSignatures: false });
      expect(kept).toMatchObject({ kind: 'saved', previousKeptAt: `${ordinary.path}.bak`, cleared: null });
      expect(holdsReplaced(ordinary.path, ordinary.before)).toStrictEqual([`${basename(ordinary.path)}.bak`]);
    });

    /**
     * ADR-0149 (CR-DOC-07): an edit that rewrites a signed document whole is asked about BEFORE it is made. The writer's
     * answer is the one a removal's save gets — signatures present, not kept — so the save's own question would also
     * fire, which is what lets the third assertion separate *agreed once* from *never asked*.
     */
    describe('an edit that would break a signature (ADR-0149)', () => {
      const signedAndBroken: DocumentCommandsParts['signaturesKept'] = () => Promise.resolve({ signatures: 1, kept: false, certification: null });

      it('is REFUSED before any byte changes: the same version, the same session bytes, no history', async () => {
        const t = await aSavableDocument(signedAndBroken);
        const version = await t.version();
        const bytes = await t.serialised();

        await expect(t.commands.execute(t.saved, sanitize)).rejects.toBeInstanceOf(SignaturesWouldBreakError);

        expect(await t.version()).toBe(version);
        expect(Buffer.from(await t.serialised()).equals(Buffer.from(bytes))).toBe(true);
        // NOTHING TO UNDO: the bus never ran, so the log holds no entry the refusal could have left.
        expect(await t.commands.undo(t.saved)).toBeUndefined();
      });

      it('AGREED, it is applied, and the save after it does not ask the same question again', async () => {
        const t = await aSavableDocument(signedAndBroken);
        const version = await t.version();

        await t.commands.execute(t.saved, sanitize, { breakSignatures: true });
        expect(await t.version()).not.toBe(version);
        // A SECOND BREAKING EDIT IS NOT ASKED either: the person gave this document's signatures up once.
        await t.commands.execute(t.saved, { kind: 'sanitizeDocument', parts: ['embedded-files'] });

        expect((await t.commands.save(t.saved, { breakSignatures: false })).kind).toBe('saved');
      });

      it('CONTROL: an edit that appends — a rotation — is never asked, on the same signed document', async () => {
        const t = await aSavableDocument(signedAndBroken);
        const version = await t.version();

        await t.commands.execute(t.saved, rotateOnce);

        expect(await t.version()).not.toBe(version);
        // AND THE SAVE STILL ASKS, since nobody agreed to anything: the rotation was not an agreement.
        expect(await t.commands.save(t.saved, { breakSignatures: false })).toStrictEqual({
          kind: 'breaks-signatures',
          signatures: 1,
        });
      });

      it('WORK ON A COPY writes the document as it is where the person chose, and leaves the original untouched', async () => {
        const destination = join(directory, `copy-for-editing-${String(savables + 1)}.pdf`);
        const t = await aSavableDocument(signedAndBroken, ledger(), destination);
        const version = await t.version();
        const bytes = await t.serialised();

        const copied = await t.commands.copyForEditing(t.saved, sanitize);

        expect(copied).toMatchObject({ outcome: { kind: 'copied' }, destination });
        expect(Buffer.from(readFileSync(destination)).equals(Buffer.from(bytes))).toBe(true);
        // THE ORIGINAL: its file, its version and its session are as they were.
        expect(Buffer.from(readFileSync(t.path)).equals(Buffer.from(t.before))).toBe(true);
        expect(await t.version()).toBe(version);
        expect(Buffer.from(await t.serialised()).equals(Buffer.from(bytes))).toBe(true);
      });

      it('a command composed against an EARLIER version is stale for the copy too, and nothing is written', async () => {
        const destination = join(directory, `copy-for-editing-stale-${String(savables + 1)}.pdf`);
        const t = await aSavableDocument(signedAndBroken, ledger(), destination);
        const composedAt = await t.version();
        await t.commands.execute(t.saved, rotateOnce);
        const named: Command = { kind: 'removeAnnotation', page: 0, indices: [0], version: composedAt };

        await expect(t.commands.copyForEditing(t.saved, named)).rejects.toBeInstanceOf(StaleTargetError);
        expect(existsSync(destination)).toBe(false);

        // CONTROL: the same command named at the version the document is at now is written.
        const current: Command = { ...named, version: await t.version() };
        expect((await t.commands.copyForEditing(t.saved, current))?.outcome.kind).toBe('copied');
        expect(existsSync(destination)).toBe(true);
      });

      it('CONTROL: an unsigned document is not asked about the same removal', async () => {
        const t = await aSavableDocument(() => Promise.resolve({ signatures: 0, kept: true, certification: null }));
        const version = await t.version();

        await t.commands.execute(t.saved, sanitize);

        expect(await t.version()).not.toBe(version);
      });
    });

    /**
     * ADR-0291: a certified document is held to what its certifier allowed, asked in the lane before the bus and before
     * ADR-0149's question. The rotation is the case the owner named: an appending change ADR-0149 never asks about.
     */
    describe('a change a certified document’s certifier does not allow (ADR-0291)', () => {
      const certified =
        (level: CertificationLevel): DocumentCommandsParts['signaturesKept'] =>
        () =>
          Promise.resolve({ signatures: 1, kept: true, certification: { level, signer: 'Grace Hopper' } });

      it('a rotation of a document certified no-changes is REFUSED, with nothing changed and nothing to undo', async () => {
        const t = await aSavableDocument(certified('no-changes'));
        const version = await t.version();
        const bytes = await t.serialised();

        const refused = t.commands.execute(t.saved, rotateOnce);
        await expect(refused).rejects.toBeInstanceOf(CertifiedChangeError);
        await expect(refused).rejects.toMatchObject({ certification: { level: 'no-changes', signer: 'Grace Hopper' } });

        expect(await t.version()).toBe(version);
        expect(Buffer.from(await t.serialised()).equals(Buffer.from(bytes))).toBe(true);
        expect(await t.commands.undo(t.saved)).toBeUndefined();
      });

      it('WORK ON A COPY stages the copy WITHOUT its certification; Save a copy keeps it (Decision 5)', async () => {
        const destination = join(directory, `certified-copy-${String(savables + 1)}.pdf`);
        const t = await aSavableDocument(certified('no-changes'), ledger(), destination);

        expect((await t.commands.copyForEditing(t.saved, rotateOnce))?.outcome.kind).toBe('copied');
        // WHOLE as well as uncertified: the change it is made for breaks the signatures, so nothing is appended.
        expect(t.stagings.at(-1)).toStrictEqual({ outline: 'kept', marks: 'engraved', certification: 'removed', append: 'never' });

        // CONTROL: the person's own copy of the certified document is the document as certified.
        expect(await t.commands.saveCopy(t.saved)).toMatchObject({ kind: 'copied' });
        expect(t.stagings.at(-1)).toStrictEqual({ outline: 'kept', marks: 'engraved', certification: 'kept', append: 'when-signed' });
      });

      it('PAST A REFUSED APPEND (question 4): a whole copy of a certified document is written uncertified, and Save anyway is refused', async () => {
        const destination = join(directory, `whole-copy-${String(savables + 1)}.pdf`);
        const t = await aSavableDocument(certified('form-fill'), ledger(), destination);
        expect(await t.commands.saveCopy(t.saved, 'kept', 'never')).toMatchObject({ kind: 'copied' });
        expect(t.stagings.at(-1)).toStrictEqual({ outline: 'kept', marks: 'engraved', certification: 'removed', append: 'never' });

        // SAVE ANYWAY IS NOT TAKEN on a certified document: answered as before, and nothing staged.
        const staged = t.stagings.length;
        expect(await t.commands.save(t.saved, { breakSignatures: true, whole: true })).toStrictEqual({ kind: 'append-refused' });
        expect(t.stagings).toHaveLength(staged);
      });

      it('CONTROL: on an uncertified signed document, Save anyway is staged whole, and a whole copy keeps what it holds', async () => {
        const destination = join(directory, `whole-plain-${String(savables + 1)}.pdf`);
        const t = await aSavableDocument(() => Promise.resolve({ signatures: 1, kept: true, certification: null }), ledger(), destination);
        expect(await t.commands.save(t.saved, { breakSignatures: true, whole: true })).toMatchObject({ kind: 'saved' });
        expect(t.stagings.at(-1)).toStrictEqual({ outline: 'kept', marks: 'engraved', certification: 'kept', append: 'never' });
        expect(await t.commands.saveCopy(t.saved, 'kept', 'never')).toMatchObject({ kind: 'copied' });
        expect(t.stagings.at(-1)).toStrictEqual({ outline: 'kept', marks: 'engraved', certification: 'kept', append: 'never' });
      });

      it('SAVE THIS SIGNED VERSION cuts the saved file back to the signature, and writes only a cut that verifies (Decision 7)', async () => {
        const { default: forge } = await import('node-forge');
        const keys = forge.pki.rsa.generateKeyPair(2048);
        const cert = forge.pki.createCertificate();
        cert.publicKey = keys.publicKey;
        cert.serialNumber = '01';
        cert.validity.notBefore = new Date(Date.now() - 86_400_000);
        cert.validity.notAfter = new Date(Date.now() + 86_400_000);
        cert.setSubject([{ name: 'commonName', value: 'Monstera Test' }]);
        cert.setIssuer([{ name: 'commonName', value: 'Monstera Test' }]);
        cert.sign(keys.privateKey, forge.md.sha256.create());
        const p12 = forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], 'pass', { algorithm: '3des' })).getBytes();
        const credential = Uint8Array.from(p12, (character: string) => character.charCodeAt(0));
        const signed = await applySignDocument(await pdfBytes(), { kind: 'signDocument', bytes: credential, passphrase: 'pass', name: 'Grace Hopper' });

        const destination = join(directory, `signed-version-${String(savables + 1)}.pdf`);
        const t = await aSavableDocument(signatureFacts, ledger(), destination);
        // THE FILE AS SAVED: the signed file with 40 bytes of rubbish after it, a tail no reader can make sense of.
        writeFileSync(t.path, Buffer.concat([Buffer.from(signed), Buffer.alloc(40, 0x2a)]));

        expect(await t.commands.saveSignedVersion(t.saved, signed.length)).toStrictEqual({ kind: 'saved' });
        expect(Buffer.from(readFileSync(destination)).equals(Buffer.from(signed)), 'the copy is the signed file, byte for byte').toBe(true);

        // CONTROL: one byte short holds no signature ending there that verifies, and nothing is written.
        rmSync(destination);
        expect(await t.commands.saveSignedVersion(t.saved, signed.length - 1)).toStrictEqual({ kind: 'not-found' });
        expect(existsSync(destination)).toBe(false);

        // THE DOCUMENT'S OWN FILE SPELT OTHERWISE is refused as its own file, and the file is not cut.
        const own = await aSavableDocument(signatureFacts, ledger(), ITS_OWN_FILE_SPELT_OTHERWISE);
        const file = Buffer.concat([Buffer.from(signed), Buffer.alloc(40, 0x2a)]);
        writeFileSync(own.path, file);
        expect(await own.commands.saveSignedVersion(own.saved, signed.length)).toStrictEqual({ kind: 'onto-source' });
        expect(Buffer.from(readFileSync(own.path)).equals(file), 'the document’s own file is untouched').toBe(true);

        // A SAVE WHILE THE PICKER IS UP rewrites the file: same length, one byte changed inside the signed range. The cut
        // it holds now was never checked, so nothing is written, though the destination was chosen.
        const raced = join(directory, `signed-version-raced-${String(savables + 1)}.pdf`);
        const during = await aSavableDocument(signatureFacts, ledger(), raced, {
          whilePicking: (at) => {
            const changed = Buffer.from(readFileSync(at));
            changed[16] = changed[16] === 0x20 ? 0x0a : 0x20;
            writeFileSync(at, changed);
          },
        });
        writeFileSync(during.path, Buffer.concat([Buffer.from(signed), Buffer.alloc(40, 0x2a)]));
        expect(await during.commands.saveSignedVersion(during.saved, signed.length)).toStrictEqual({ kind: 'not-found' });
        expect(existsSync(raced), 'nothing is written where the bytes are not the ones checked').toBe(false);
        expect(readdirSync(directory).filter((name) => name.endsWith('.writing')), 'and no partial file is left beside it').toStrictEqual([]);

        // THE WINDOW'S CHECK (HHHHHHHHH-12, Decision 7 as written): the cut that verifies answers yes, one byte short no.
        const checks: number[] = [];
        const asked = await aSavableDocument(signatureFacts, ledger(), join(directory, `signed-version-asked-${String(savables + 1)}.pdf`), {
          checking: (end) => checks.push(end),
        });
        writeFileSync(asked.path, Buffer.concat([Buffer.from(signed), Buffer.alloc(40, 0x2a)]));
        expect(await asked.commands.signedVersionVerifies(asked.saved, signed.length)).toBe(true);
        expect(await asked.commands.signedVersionVerifies(asked.saved, signed.length - 1)).toBe(false);
        // REMEMBERED FOR THE VERSION AND FILE: the window opened again asks no host, and the press writes against the
        // window's own check.
        expect(await asked.commands.signedVersionVerifies(asked.saved, signed.length)).toBe(true);
        expect(await asked.commands.signedVersionVerifies(asked.saved, signed.length - 1)).toBe(false);
        expect(await asked.commands.saveSignedVersion(asked.saved, signed.length)).toStrictEqual({ kind: 'saved' });
        expect(checks).toStrictEqual([signed.length, signed.length - 1]);
        // CONTROL: the saved file changed, and the check is made again rather than answered from the old file's.
        writeFileSync(asked.path, Buffer.concat([Buffer.from(signed), Buffer.alloc(41, 0x2a)]));
        expect(await asked.commands.signedVersionVerifies(asked.saved, signed.length)).toBe(true);
        expect(checks).toStrictEqual([signed.length, signed.length - 1, signed.length]);
        // AND A CLOSED DOCUMENT'S ARE FORGOTTEN, so the next check is made again.
        asked.commands.forgetSignedVersions(asked.saved);
        expect(await asked.commands.signedVersionVerifies(asked.saved, signed.length)).toBe(true);
        expect(checks).toHaveLength(4);
        // THE SAVED FILE GONE (HHHHHHHHH-19): no signed version there, answered as such, never Node's error with its path.
        rmSync(asked.path);
        expect(await asked.commands.signedVersionVerifies(asked.saved, signed.length)).toBe(false);
        expect(await asked.commands.saveSignedVersion(asked.saved, signed.length)).toStrictEqual({ kind: 'not-found' });
      }, 60_000);

      it('CERTIFYING A SIGNED DOCUMENT is refused in the lane, from the same read, with nothing changed (question 3)', async () => {
        // NO CREDENTIAL IS READ: the refusal is made before the bus, and this harness registers no signer behind it.
        const certify = { kind: 'signDocument', bytes: Uint8Array.of(1), passphrase: 'pass', certify: 'no-changes' } as const;

        const signedAlready = await aSavableDocument(() => Promise.resolve({ signatures: 1, kept: true, certification: null }));
        const version = await signedAlready.version();
        const refused = signedAlready.commands.execute(signedAlready.saved, certify);
        await expect(refused).rejects.toBeInstanceOf(CertifyingSignedDocumentError);
        await expect(refused).rejects.toMatchObject({ signatures: 1 });
        expect(await signedAlready.version()).toBe(version);

        // CONTROL: the same certification of an UNSIGNED document passes the lane and REACHES THE BUS, which in this
        // harness has no signer registered and says so: the count decided it, not the kind.
        const unsigned = await aSavableDocument(() => Promise.resolve({ signatures: 0, kept: true, certification: null }));
        await expect(unsigned.commands.execute(unsigned.saved, certify)).rejects.toMatchObject({ name: 'UnregisteredWriterError' });
      });

      it('THE LINE’S READ answers the lane’s own facts: who certified it, to what, and that it is signed', async () => {
        const t = await aSavableDocument(certified('form-fill'));
        expect(await t.commands.certification(t.saved)).toStrictEqual({
          certification: { level: 'form-fill', signer: 'Grace Hopper' },
          signed: true,
        });
        // CONTROL: an ordinary signature is signed and uncertified, and an unsigned document is neither.
        const plain = await aSavableDocument(() => Promise.resolve({ signatures: 1, kept: true, certification: null }));
        expect(await plain.commands.certification(plain.saved)).toStrictEqual({ certification: null, signed: true });
        const unsigned = await aSavableDocument(() => Promise.resolve({ signatures: 0, kept: true, certification: null }));
        expect(await unsigned.commands.certification(unsigned.saved)).toStrictEqual({ certification: null, signed: false });
      });

      it('AGREEING to break signatures does not pass it: the lock is not a warning', async () => {
        const t = await aSavableDocument(certified('no-changes'));
        const version = await t.version();

        await expect(t.commands.execute(t.saved, sanitize, { breakSignatures: true })).rejects.toBeInstanceOf(CertifiedChangeError);
        expect(await t.version()).toBe(version);
      });

      it('CONTROL: the same rotation runs on a document with an ordinary signature, and the level decides', async () => {
        const plain = await aSavableDocument(() => Promise.resolve({ signatures: 1, kept: true, certification: null }));
        const before = await plain.version();
        await plain.commands.execute(plain.saved, rotateOnce);
        expect(await plain.version()).not.toBe(before);

        // A LEVEL THAT ALLOWS COMMENTS lets an annotation through and still refuses the rotation.
        const annotating = await aSavableDocument(certified('form-fill-and-annotate'));
        await expect(annotating.commands.execute(annotating.saved, rotateOnce)).rejects.toBeInstanceOf(CertifiedChangeError);
        const at = await annotating.version();
        await annotating.commands.execute(annotating.saved, {
          kind: 'addAnnotation',
          page: 0,
          stamp: { author: 'Priya Raman', created: '2026-11-12T09:00:00.000Z' },
          annotation: { type: 'square', rect: { x0: 10, y0: 10, x1: 60, y1: 40 }, colour: [1, 0, 0], opacity: 1, borderWidth: 1 },
        });
        expect(await annotating.version()).not.toBe(at);
      });
    });

    it('a removal’s save DELETES the backup Monstera made, and the undo copies, unasked; the next save backs up again', async () => {
      const { commands, saved, path, before } = await aSavableDocument();
      // AN ORDINARY SAVE FIRST, which makes the `.bak` holding the original — the copy a later redaction must not leave.
      await commands.execute(saved, rotateOnce);
      expect(await commands.save(saved, { breakSignatures: false })).toMatchObject({ previousKeptAt: `${path}.bak` });
      expect(holdsReplaced(path, before)).toStrictEqual([`${basename(path)}.bak`]);

      await commands.execute(saved, sanitize);
      const outcome = await commands.save(saved, { breakSignatures: false });
      expect(outcome).toMatchObject({ kind: 'saved', cleared: { backups: 1, undoCopies: 1, kept: [] } });
      expect(existsSync(`${path}.bak`)).toBe(false);

      // THE FACT CLEARS WITH THE SAVE: the file holds the removal now, so an ordinary save after it backs up again.
      await commands.execute(saved, rotateOnce);
      expect(await commands.save(saved, { breakSignatures: false })).toMatchObject({ previousKeptAt: `${path}.bak`, cleared: null });
    });

    it('a removal’s save DELETES the copy an earlier save left aside when its backup was held (QQQQQQQ-8)', async () => {
      // THE DEFECT: a save whose backup could not be moved into place left the replaced version at its copy-aside name
      // and answered no backup, so the ledger never recorded it and a removal's save, which walked the backup names
      // only, left the unredacted file beside the redacted one.
      const holdingBackup: AtomicWriteSurface = {
        ...nodeFileSurface,
        rename: (from, to) =>
          from.endsWith('.monstera-previous')
            ? Promise.reject(Object.assign(new Error('resource busy or locked'), { code: 'EBUSY' }))
            : nodeFileSurface.rename(from, to),
      };
      const { commands, saved, path, before } = await aSavableDocument(signatureFacts, ledger(), null, {
        surface: holdingBackup,
      });
      const aside = `${path}.monstera-previous`;
      await commands.execute(saved, rotateOnce);
      expect(await commands.save(saved, { breakSignatures: false })).toMatchObject({ kind: 'saved', previousKeptAt: aside });
      expect(holdsReplaced(path, before)).toStrictEqual([basename(aside)]);

      await commands.execute(saved, sanitize);
      expect(await commands.save(saved, { breakSignatures: false })).toMatchObject({
        kind: 'saved',
        cleared: { backups: 1, kept: [] },
        held: [],
      });
      // NO COPY OF THE FILE AS IT WAS, under any name beside it.
      expect([existsSync(aside), holdsReplaced(path, before)]).toStrictEqual([false, []]);
    });

    it('CONTROL: a file at the copy-aside name that Monstera did not make is kept and named', async () => {
      const { commands, saved, path } = await aSavableDocument();
      const handMade = `${path}.monstera-previous`;
      writeFileSync(handMade, 'a file somebody else put there');
      await commands.execute(saved, sanitize);
      expect(await commands.save(saved, { breakSignatures: false })).toMatchObject({
        cleared: { backups: 0, kept: [basename(handMade)] },
      });
      expect(readFileSync(handMade, 'utf8')).toBe('a file somebody else put there');
    });

    describe('the copies of the open document a removal’s save renews (ADR-0164)', () => {
      it('REBUILDS the session from the file the save wrote, and retakes the Recent picture', async () => {
        // THE SNAPSHOT the session was opened from is the document as it was opened; the rebuild is what replaces it.
        const t = await aSavableDocument();
        await t.commands.execute(t.saved, sanitize);
        await t.commands.save(t.saved, { breakSignatures: false });

        expect(t.restored).toHaveLength(1);
        // FROM THE SAVED FILE, byte for byte, never from the session's own bytes or the file as it was opened.
        expect(Buffer.from(t.restored[0]?.bytes ?? []).equals(readFileSync(t.path))).toBe(true);
        expect(Buffer.from(t.restored[0]?.bytes ?? []).equals(Buffer.from(t.before))).toBe(false);
        expect(t.retaken).toStrictEqual([t.path]);
      });

      it('CONTROL: an ordinary save rebuilds nothing and retakes nothing', async () => {
        const t = await aSavableDocument();
        await t.commands.execute(t.saved, rotateOnce);
        expect(await t.commands.save(t.saved, { breakSignatures: false })).toMatchObject({ kind: 'saved', cleared: null });

        expect(t.restored).toStrictEqual([]);
        expect(t.retaken).toStrictEqual([]);
      });

      it('KEEPS the session of a document the save PROTECTED, whose file opens only with a password, and it still works', async () => {
        // FOUND BY THE PROTECTION CASE BELOW, against the first version of this: protecting is a removal, the file it
        // writes is encrypted, and a rebuild that released the old session first left the document with none, the
        // save thrown past a file that had been written.
        const t = await aSavableDocument();
        await t.commands.execute(t.saved, { kind: 'setDocumentProtection', encryption: 'aes-256', userPassword: 'open-me' });
        expect(await t.commands.save(t.saved, { breakSignatures: false })).toMatchObject({ kind: 'saved' });

        expect(t.restored).toStrictEqual([]);
        // TWICE: at the protect, whose page picture cannot be encrypted (ADR-0171 Decision 8), and at the removal's save.
        expect(t.retaken).toStrictEqual([t.path, t.path]);
        // THE OLD SESSION ANSWERS: a command after the save lands on it.
        await expect(t.commands.execute(t.saved, rotateOnce)).resolves.toBeDefined();
      });

      it('a copy written while the removal is pending keeps no backup of the file it replaces', async () => {
        const destination = join(directory, 'redacted copy.pdf');
        writeFileSync(destination, 'an earlier copy, made before the redaction');
        const t = await aSavableDocument(signatureFacts, ledger(), destination);
        await t.commands.execute(t.saved, sanitize);

        expect(await t.commands.saveCopy(t.saved)).toMatchObject({ kind: 'copied' });
        expect(existsSync(`${destination}.bak`)).toBe(false);
      });

      it('CONTROL: the same copy with no removal pending leaves the backup a save would', async () => {
        const destination = join(directory, 'ordinary copy.pdf');
        writeFileSync(destination, 'an earlier copy');
        const t = await aSavableDocument(signatureFacts, ledger(), destination);
        await t.commands.execute(t.saved, rotateOnce);

        expect(await t.commands.saveCopy(t.saved)).toMatchObject({ kind: 'copied' });
        expect(readFileSync(`${destination}.bak`, 'utf8')).toBe('an earlier copy');
      });

      it('a copy onto the document’s OWN FILE is refused as onto-source, the file untouched (the owner, 2026-11-10)', async () => {
        // THE REAL SERVICE AND THE REAL BINDING: the source is named by the command, through `#checkFor`, and the
        // composition-shaped `checkTarget` forwards it. A binding that dropped it would answer `refused` here.
        const t = await aSavableDocument(signatureFacts, ledger(), ITS_OWN_FILE);
        await t.commands.execute(t.saved, rotateOnce);

        expect(await t.commands.saveCopy(t.saved)).toStrictEqual({ kind: 'onto-source' });
        expect(new Uint8Array(readFileSync(t.path))).toStrictEqual(t.before);
      });
    });

    it('a copy ANOTHER PROGRAM HOLDS does not fail the save: it is named, owed, retried, and deleted once let go', async () => {
      // CR-DOC-10: the delete threw past a save that had written, so the person saw a failed save, and the copy — the
      // unredacted file — stayed with nothing ever trying it again.
      let holding = true;
      const held = createBackupProvenance(createEphemeralSettings(), {
        identity: readFileIdentity,
        remove: (path) =>
          holding ? Promise.reject(Object.assign(new Error('resource busy or locked'), { code: 'EBUSY' })) : rm(path, { force: true }),
        wait: () => Promise.resolve(),
      });
      const { commands, saved, path, before } = await aSavableDocument(signatureFacts, held);
      await commands.execute(saved, rotateOnce);
      expect(await commands.save(saved, { breakSignatures: false })).toMatchObject({ previousKeptAt: `${path}.bak`, held: [] });
      expect(holdsReplaced(path, before)).toStrictEqual([`${basename(path)}.bak`]);

      await commands.execute(saved, sanitize);
      expect(await commands.save(saved, { breakSignatures: false })).toMatchObject({
        kind: 'saved',
        cleared: { backups: 0, kept: [] },
        held: [`${basename(path)}.bak`],
      });
      // STILL THERE, and still owed: the next save of any kind tries it again, and so does the person's own ask.
      expect(existsSync(`${path}.bak`)).toBe(true);
      expect(await commands.deleteHeldCopies(saved)).toStrictEqual([`${basename(path)}.bak`]);

      holding = false;
      expect(await commands.deleteHeldCopies(saved)).toStrictEqual([]);
      expect(existsSync(`${path}.bak`)).toBe(false);
    });

    it('an ORDINARY save after it tries the held copy again, unasked', async () => {
      let holding = true;
      const held = createBackupProvenance(createEphemeralSettings(), {
        identity: readFileIdentity,
        remove: (path) =>
          holding ? Promise.reject(Object.assign(new Error('resource busy or locked'), { code: 'EBUSY' })) : rm(path, { force: true }),
        wait: () => Promise.resolve(),
      });
      const { commands, saved, path } = await aSavableDocument(signatureFacts, held);
      await commands.execute(saved, rotateOnce);
      await commands.save(saved, { breakSignatures: false });
      await commands.execute(saved, sanitize);
      expect(await commands.save(saved, { breakSignatures: false })).toMatchObject({ held: [`${basename(path)}.bak`] });

      // LET GO, and the next ordinary save — which keeps its own backup of the redacted file — deletes the owed one
      // first. Its answer owes nothing.
      holding = false;
      await commands.execute(saved, rotateOnce);
      expect(await commands.save(saved, { breakSignatures: false })).toMatchObject({ kind: 'saved', held: [] });
    });

    it('PROTECTING a document keeps no readable copy: the save deletes the backup Monstera made and writes none', async () => {
      // CR-DOC-05: the copy beside a newly protected file is the document WITHOUT its password, which is what the
      // person just asked nobody may read. So a protection change takes a removal's save (ADR-0139).
      const { commands, saved, path, before } = await aSavableDocument();
      await commands.execute(saved, rotateOnce);
      expect(await commands.save(saved, { breakSignatures: false })).toMatchObject({ previousKeptAt: `${path}.bak` });
      expect(holdsReplaced(path, before)).toStrictEqual([`${basename(path)}.bak`]);

      await commands.execute(saved, { kind: 'setDocumentProtection', encryption: 'aes-256', userPassword: 'open-me' });
      const outcome = await commands.save(saved, { breakSignatures: false });
      expect(outcome).toMatchObject({ kind: 'saved', previousKeptAt: null, cleared: { backups: 1, kept: [] } });
      expect(existsSync(`${path}.bak`)).toBe(false);
      // AND THE FILE IS THE PROTECTED ONE: a removal's save still writes the encryption the command asked for.
      expect(Buffer.from(readFileSync(path)).includes('/Encrypt')).toBe(true);
    });

    it('NEVER deletes a file Monstera did not make, or one changed since — it keeps and names them; nor any other file', async () => {
      // NOT MONSTERA'S: written by hand under the backup's own name.
      const foreign = await aSavableDocument();
      const handMade = `${foreign.path}.bak`;
      writeFileSync(handMade, 'a backup somebody else made');
      const stranger = join(directory, `${basename(foreign.path)}-notes.txt`);
      writeFileSync(stranger, 'not a backup at all');
      await foreign.commands.execute(foreign.saved, sanitize);
      expect(await foreign.commands.save(foreign.saved, { breakSignatures: false })).toMatchObject({
        cleared: { backups: 0, kept: [basename(handMade)] },
      });
      expect([existsSync(handMade), existsSync(stranger)]).toStrictEqual([true, true]);

      // MONSTERA'S, AND CHANGED SINCE: same file, another size — the ledger's identity no longer matches.
      const changed = await aSavableDocument();
      await changed.commands.execute(changed.saved, rotateOnce);
      await changed.commands.save(changed.saved, { breakSignatures: false });
      writeFileSync(`${changed.path}.bak`, 'edited after Monstera made it');
      await changed.commands.execute(changed.saved, sanitize);
      expect(await changed.commands.save(changed.saved, { breakSignatures: false })).toMatchObject({
        cleared: { backups: 0, kept: [`${basename(changed.path)}.bak`] },
      });
      expect(existsSync(`${changed.path}.bak`)).toBe(true);
    });

    it('CONTROL: a save that KEEPS them is written without being held — the real decision, on an unsigned document', async () => {
      const { commands, saved } = await aSavableDocument();
      expect((await commands.save(saved, { breakSignatures: false })).kind).toBe('saved');
    });

    it('writes the engine bytes to the document own file, and leaves a .bak', async () => {
      const { commands, saved, path, before } = await aSavableDocument();

      const outcome = await commands.save(saved, { breakSignatures: true });

      expect(outcome.kind).toBe('saved');
      if (outcome.kind !== 'saved') throw new Error('the save did not happen');
      expect(outcome.previousKeptAt).toBe(`${path}.bak`);

      // THE BYTES ON DISK ARE THE ENGINE'S, not the ones the fixture wrote.
      // Asserting only that the file still exists would pass for a pipeline
      // that wrote nothing at all — and for one that copied the original over
      // itself, which is the failure a save silently produces when the flush
      // is wired to the wrong thing.
      const after = readFileSync(path);
      expect(after.byteLength).toBe(outcome.bytes);
      expect(Buffer.from(after).equals(Buffer.from(before))).toBe(false);
      // It is still a PDF, which is what separates "MuPDF serialised" from
      // "something wrote bytes".
      expect(after.subarray(0, 5).toString('latin1')).toBe('%PDF-');

      // §4's `.bak`: the user's previous version, surviving a successful save.
      const backup = readFileSync(`${path}.bak`);
      expect(Buffer.from(backup).equals(Buffer.from(before))).toBe(true);
    });

    it('CONTROL: the check RUNS — a target that vanished refuses, and does not flush', async () => {
      // The case that proves `checkWriteTarget` is wired in at all. Without it
      // a pipeline that never called the check passes the case above, since a
      // sole-writer verdict and no verdict lead to the same successful write.
      //
      // `target-absent` rather than `contested`, and the reason is a fact about
      // the service worth recording: `DocumentService` DEDUPLICATES — one file
      // is one document — so opening the same path twice returns the same
      // `DocId` and cannot produce a contest. That needs two paths naming one
      // file, which is a hard link, and it is `documentService.test.ts`'
      // territory rather than this seam's.
      const { commands, saved, path } = await aSavableDocument();
      rmSync(path);

      const outcome = await commands.save(saved, { breakSignatures: true });

      expect(outcome.kind).toBe('refused');
      if (outcome.kind !== 'refused') throw new Error('the save should have been refused');
      expect(outcome.verdict.kind).toBe('target-absent');
      // NOT RECREATED. A pipeline that treated `target-absent` as permission
      // would leave a file here, and the user's document would have been
      // silently re-established at a path something else had removed.
      expect(existsSync(path)).toBe(false);
    });
  });
});

/**
 * The KERNEL half of search's wired pair (`CLAUDE.md`'s wired-tools rule).
 *
 * A UI test can only say a control dispatched `document.searchPage`. What it
 * cannot say is that the command finds text that is really in the document, in
 * the order a reader meets it — and a search that dispatched perfectly into a
 * handler answering nothing is the display-only sin one layer down.
 *
 * So these run against a **real MuPDF session over a real document whose text
 * this file placed**, through the production composition: `DocumentCommands`,
 * the real `EngineSessions`, and `readPageText` behind `localPageText`.
 */
describe('search is E2s first consumer, through the composition point', () => {
  /** Two pages, with the needle only on the second. */
  const PAGE_LINES = [
    ['alpha on the first page', 'beta on the first page'],
    ['gamma on the second page', 'the needle sits here', 'delta on the second page'],
  ];

  /** A second document, for the two-document ask: one page, words the first never has. */
  const OTHER_LINES = [['omega on the other file']];

  let searchable: DocId;
  let searchSession: MupdfSession;
  let other: DocId;
  let otherSession: MupdfSession;
  /** A document with one comment, the positive partner of the no-comments refusal (NNNNNNN-8). */
  let commented: DocId;
  let commentedSession: MupdfSession;
  let searchService: DocumentService;

  beforeAll(async () => {
    const pdf = async (pages: readonly (readonly string[])[]): Promise<Uint8Array> => {
      const document = await PDFDocument.create();
      const font = await document.embedFont(StandardFonts.Helvetica);
      for (const lines of pages) {
        const sheet = document.addPage([612, 792]);
        for (const [index, text] of lines.entries()) {
          sheet.drawText(text, { x: 72, y: 700 - index * 24, size: 12, font });
        }
      }
      return await document.save({ useObjectStreams: false });
    };
    const registry = new CapabilityRegistry();
    searchService = new DocumentService(registry, { documentBytesCeiling: AMPLE_CEILING, checkpointDirectory: CHECKPOINTS });
    const opened = async (name: string, bytes: Uint8Array): Promise<DocId> => {
      const path = join(directory, name);
      writeFileSync(path, bytes);
      const outcome = await searchService.open(registry.mint(path));
      if (outcome.kind !== 'opened') throw new Error(`Fixture did not open: ${outcome.kind}`);
      return outcome.docId;
    };

    const bytes = await pdf(PAGE_LINES);
    searchable = await opened('searchable.pdf', bytes);
    searchSession = await mupdfWriter.open(bytes);
    const otherBytes = await pdf(OTHER_LINES);
    other = await opened('other.pdf', otherBytes);
    otherSession = await mupdfWriter.open(otherBytes);
    // ONE STICKY NOTE on a page of text: a comment the comments ask reads.
    const noted = await PDFDocument.load(await pdf(OTHER_LINES));
    const note = noted.context.register(
      noted.context.obj({
        Type: 'Annot',
        Subtype: 'Text',
        Rect: [72, 600, 92, 620],
        Contents: PDFString.of('Check the totals on page one'),
      }),
    );
    noted.getPage(0).node.set(PDFName.of('Annots'), noted.context.obj([note]));
    const notedBytes = await noted.save({ useObjectStreams: false });
    commented = await opened('commented.pdf', notedBytes);
    commentedSession = await mupdfWriter.open(notedBytes);
  });

  function searchCommands(askPicture: AskPictureReader = LOCAL_READS.askPicture): DocumentCommands {
    const held = new EngineSessions();
    held.hold(searchable, { mupdf: searchSession });
    held.hold(other, { mupdf: otherSession });
    held.hold(commented, { mupdf: commentedSession });
    return new DocumentCommands({
      ...LOCAL_READS,
      askPicture,
      documents: searchService,
      bus: bus(),
      engine: held,
    });
  }

  describe('the text layer carries each line’s letters where the engine reads them (ADR-0280)', () => {
    it('answers every line with its letters: its origin where it was drawn, each place at Helvetica’s own advance', async () => {
      const held = new EngineSessions();
      held.hold(searchable, { mupdf: searchSession });
      const changes: string[] = [];
      const commands = new DocumentCommands({
        ...LOCAL_READS,
        documents: searchService,
        bus: bus(),
        engine: Object.assign(held, {
          engineChange: (_docId: DocId, detail: string) => {
            changes.push(detail);
          },
        }),
      });
      const layer = await commands.pageTextLayer(searchable, 0, 100);
      expect(layer.lines.map((line) => line.text)).toStrictEqual([...(PAGE_LINES[0] ?? [])]);
      // HELVETICA'S OWN WIDTHS, each glyph alone, as `drawText` writes them: no kerning.
      const reference = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
      for (const [at, line] of layer.lines.entries()) {
        const letters = line.letters;
        if (letters === undefined) throw new Error(`line ${String(at)} crossed with no letters`);
        expect(Math.abs(letters.origin.x - 72), `line ${String(at)} origin x`).toBeLessThan(0.02);
        expect(Math.abs(letters.origin.y - (792 - (700 - at * 24))), `line ${String(at)} origin y`).toBeLessThan(0.02);
        expect(letters.direction).toStrictEqual({ x: 1, y: 0 });
        let place = 0;
        let drawn = 0;
        for (const [k, character] of Array.from(line.text).entries()) {
          expect(Math.abs(place / 100 - drawn), `line ${String(at)}, letter ${String(k)}`).toBeLessThan(0.02);
          place += letters.advances[k] ?? NaN;
          drawn += reference.widthOfTextAtSize(character, 12);
        }
      }
      expect(changes).toStrictEqual([]);
    });
  });

  describe('an assistant ask reads its window through the same text (ADR-0088)', () => {
    /** A provider's answer with nothing in it — these cases read the REQUEST. */
    const answered = (): Response =>
      new Response(
        new ReadableStream({
          start: (controller) => {
            controller.close();
          },
        }),
        { status: 200 },
      );

    it('a document ask carries every page, marked as a person reads it, and says what went', async () => {
      const window = await searchCommands().askWindow({ scope: 'document', docId: searchable });

      expect(window.text).toContain('[Page 1]\nalpha on the first page');
      expect(window.text).toContain('[Page 2]\ngamma on the second page');
      expect(window.text).toContain('the needle sits here');
      expect(window.sent).toStrictEqual({
        firstPage: 0,
        lastPage: 1,
        pageCount: 2,
        characters: window.text.length,
        truncated: false,
      });
    });

    it('a page ask carries that page and not its neighbour', async () => {
      const window = await searchCommands().askWindow({ scope: 'page', docId: searchable, page: 1 });

      expect(window.text).toContain('the needle sits here');
      expect(window.text).not.toContain('alpha');
      expect(window.sent).toMatchObject({ firstPage: 1, lastPage: 1, pageCount: 2 });
    });

    it('a page past the end reads nothing, rather than asking the engine for it', async () => {
      const window = await searchCommands().askWindow({ scope: 'page', docId: searchable, page: 9 });
      expect(window.sent).toStrictEqual({ firstPage: null, lastPage: null, pageCount: 2, characters: 0, truncated: false });
    });

    it('THROUGH THE HANDLER: the provider receives the window as its instruction, and the renderer is told what went', async () => {
      // BOTH ENDS IN ONE CASE — the renderer's `about` and the provider's request body — so the
      // wiring between them (handler, window read, assistant, adapter) is crossed rather than
      // assumed. Only the network is replaced.
      const { bodies, handlers } = askHandlers();

      const answer = await handlers['ai.ask']({
        subscription: 'ask-1',
        provider: 'anthropic',
        model: 'claude-opus-5',
        messages: [{ role: 'user', text: 'Where is the needle?' }],
        about: { scope: 'page', docId: searchable, page: 1 },
        web: false,
      });
      await new Promise((settle) => setTimeout(settle, 0));

      expect(answer.ok).toBe(true);
      if (!answer.ok) return;
      expect(answer.value.started).toBe(true);
      expect(answer.value.sent).toMatchObject({ firstPage: 1, lastPage: 1, pageCount: 2, truncated: false });
      expect(answer.value).not.toHaveProperty('alongside');
      expect(bodies).toHaveLength(1);
      const sent = JSON.parse(bodies[0] ?? '{}') as { system?: string; messages?: unknown[] };
      expect(sent.system).toContain('[Page 2]\ngamma on the second page');
      expect(sent.system).toContain('cite it as [p. 3]');
      expect(sent.system).not.toContain('alpha');
      expect(sent.messages).toStrictEqual([{ role: 'user', content: 'Where is the needle?' }]);
    });

    it('TWO DOCUMENTS through the handler: both windows reach the provider, each under its side, and both are reported (ADR-0089)', async () => {
      const { bodies, handlers } = askHandlers();

      const answer = await handlers['ai.ask']({
        subscription: 'ask-3',
        provider: 'anthropic',
        model: 'claude-opus-5',
        messages: [{ role: 'user', text: 'What does each say?' }],
        about: { scope: 'document', docId: searchable },
        alongside: { scope: 'document', docId: other },
        web: false,
      });
      await new Promise((settle) => setTimeout(settle, 0));

      expect(answer.ok).toBe(true);
      if (!answer.ok) return;
      expect(answer.value.sent).toMatchObject({ firstPage: 0, lastPage: 1, pageCount: 2 });
      expect(answer.value.alongside).toMatchObject({ firstPage: 0, lastPage: 0, pageCount: 1 });
      const sent = JSON.parse(bodies[0] ?? '{}') as { system?: string };
      expect(sent.system).toContain('[Left page 2]\ngamma on the second page');
      expect(sent.system).toContain('[Right page 1]\nomega on the other file');
      expect(sent.system).toContain('[Right p. 3]');
      // THE SHARED BOUND: neither side may be read with the whole of it.
      expect(answer.value.sent?.characters ?? 0).toBeLessThanOrEqual(MAX_ASK_CONTEXT / 2);
    });

    it('EVERY OPEN DOCUMENT through the handler: each window reaches the provider under its place and name, each is reported (ADR-0134)', async () => {
      const { bodies, handlers } = askHandlers();
      // THE DECISION, not the end state: these fixtures are far smaller than any share, so a handler that read each
      // with the whole bound would produce the same windows. What separates is the bound each read was asked for.
      const reads = vi.spyOn(DocumentCommands.prototype, 'askWindow');
      const answer = await handlers['ai.ask']({
        subscription: 'ask-7',
        provider: 'anthropic',
        model: 'claude-opus-5',
        messages: [{ role: 'user', text: 'What do they say?' }],
        about: { scope: 'documents', docIds: [searchable, other] },
        web: false,
      });
      await new Promise((settle) => setTimeout(settle, 0));

      expect(answer.ok).toBe(true);
      if (!answer.ok) return;
      expect(answer.value.sent).toBeNull();
      expect(answer.value.among).toMatchObject([
        { docId: searchable, sent: { firstPage: 0, lastPage: 1, pageCount: 2 } },
        { docId: other, sent: { firstPage: 0, lastPage: 0, pageCount: 1 } },
      ]);
      const sent = JSON.parse(bodies[0] ?? '{}') as { system?: string };
      expect(sent.system).toContain('[Doc 1 page 2]\ngamma on the second page');
      expect(sent.system).toContain('[Doc 2 page 1]\nomega on the other file');
      expect(sent.system).toContain(`Doc 1 is "${searchCommands().nameOf(searchable) ?? ''}".`);
      expect(sent.system).toContain(`at most ${String(askShareOf(2))} characters`);
      // EACH READ WITH ITS SHARE AND ITS PLACE, the number the turn states and the marker the model is told.
      const bounds = reads.mock.calls.map(([, pair]) => pair);
      reads.mockRestore();
      expect(bounds).toStrictEqual([
        { label: 0, bound: askShareOf(2) },
        { label: 1, bound: askShareOf(2) },
      ]);
    });

    it('a document closed by the time it is read is SKIPPED AND NAMED, and the others still go', async () => {
      const closed = asDocId('00000000-0000-4000-8000-0000000c105e');
      const { bodies, handlers } = askHandlers();
      const answer = await handlers['ai.ask']({
        subscription: 'ask-8',
        provider: 'anthropic',
        model: 'claude-opus-5',
        messages: [{ role: 'user', text: 'What do they say?' }],
        about: { scope: 'documents', docIds: [searchable, closed] },
        web: false,
      });
      await new Promise((settle) => setTimeout(settle, 0));

      expect(answer.ok).toBe(true);
      if (!answer.ok) return;
      expect(answer.value.among).toMatchObject([{ docId: searchable }, { docId: closed, unread: 'document-not-open' }]);
      const sent = JSON.parse(bodies[0] ?? '{}') as { system?: string };
      expect(sent.system).toContain('[Doc 1 page 2]\ngamma on the second page');
      expect(sent.system).toContain('could not be read');
      // NEVER THE ID: it means nothing to a model.
      expect(sent.system).not.toContain(closed);
    });

    it('CONTROL: when NO document can be read the ask is refused with that reason, and nothing reaches the provider', async () => {
      const { bodies, handlers } = askHandlers();
      const answer = await handlers['ai.ask']({
        subscription: 'ask-9',
        provider: 'anthropic',
        model: 'claude-opus-5',
        messages: [{ role: 'user', text: 'What do they say?' }],
        about: {
          scope: 'documents',
          docIds: [asDocId('00000000-0000-4000-8000-0000000c1051'), asDocId('00000000-0000-4000-8000-0000000c1052')],
        },
        web: false,
      });
      expect(answer.ok ? null : answer.error.code).toBe('document-not-open');
      expect(bodies).toStrictEqual([]);
    });

    it('SUMMARISE COMMENTS on a document with NO comments is refused by name, and nothing reaches the provider (F-V1)', async () => {
      // A DOCUMENT WITH TEXT AND A KEY: absent the refusal this ask starts, carrying an empty window, so the probe is
      // one the guard alone stops.
      const { bodies, handlers } = askHandlers();
      const answer = await handlers['ai.ask']({
        subscription: 'ask-c0',
        provider: 'anthropic',
        model: 'claude-opus-5',
        messages: [{ role: 'user', text: 'Summarise the comments.' }],
        about: { scope: 'comments', docId: searchable },
        web: false,
      });
      await new Promise((settle) => setTimeout(settle, 0));
      expect(answer.ok ? null : answer.error.code).toBe('no-comments');
      expect(bodies).toStrictEqual([]);
    });

    it('CONTROL: SUMMARISE COMMENTS on a document WITH a comment goes, carrying it — so the refusal above is the count’s', async () => {
      // THE SAME SCOPE, a different count (NNNNNNN-8): the text-scope control below changed the scope, so refusing every
      // comments ask passed both. This one only a refusal keyed on there being no comment can pass with the case above.
      const { bodies, handlers } = askHandlers();
      const answer = await handlers['ai.ask']({
        subscription: 'ask-c2',
        provider: 'anthropic',
        model: 'claude-opus-5',
        messages: [{ role: 'user', text: 'Summarise the comments.' }],
        about: { scope: 'comments', docId: commented },
        web: false,
      });
      await new Promise((settle) => setTimeout(settle, 0));
      expect(answer.ok, JSON.stringify(answer)).toBe(true);
      expect(bodies).toHaveLength(1);
      expect(bodies[0]).toContain('Check the totals on page one');
    });

    it('CONTROL: the same document asked about its TEXT still goes, so the refusal is the comments’ and not the document’s', async () => {
      const { bodies, handlers } = askHandlers();
      const answer = await handlers['ai.ask']({
        subscription: 'ask-c1',
        provider: 'anthropic',
        model: 'claude-opus-5',
        messages: [{ role: 'user', text: 'What does it say?' }],
        about: { scope: 'document', docId: searchable },
        web: false,
      });
      await new Promise((settle) => setTimeout(settle, 0));
      expect(answer.ok).toBe(true);
      expect(bodies).toHaveLength(1);
    });

    it('A PICTURE ASK through the handler: the drawn page reaches the provider with the last turn, and a picture is what went (ADR-0090)', async () => {
      // BYTES THE CASE CHOSE, so the provider's body can be checked for exactly them: the host's
      // drawing is the composition's, and what this crosses is handler → part → assistant → adapter.
      const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 7, 7, 7]);
      const asked: [DocId, number][] = [];
      const { bodies, handlers } = askHandlers((docId, _sessions, page) => {
        asked.push([docId, page]);
        return Promise.resolve(png);
      });

      const answer = await handlers['ai.ask']({
        subscription: 'ask-4',
        provider: 'anthropic',
        model: 'claude-opus-5',
        messages: [{ role: 'user', text: 'Read the table' }],
        about: { scope: 'page-image', docId: searchable, page: 1 },
        web: false,
      });
      await new Promise((settle) => setTimeout(settle, 0));

      expect(asked).toStrictEqual([[searchable, 1]]);
      expect(answer.ok && answer.value.sent).toStrictEqual({
        firstPage: 1,
        lastPage: 1,
        pageCount: 2,
        characters: 0,
        truncated: false,
        picture: true,
      });
      const sent = JSON.parse(bodies[0] ?? '{}') as { system?: string; messages?: { content: unknown }[] };
      expect(sent.system).toContain('It is page 2 of 2.');
      expect(sent.system).toContain('[p. 2]');
      // THE PAGE'S TEXT IS NOT SENT with a picture: the window is not read at all.
      expect(sent.system).not.toContain('gamma');
      expect(sent.messages?.[0]?.content).toStrictEqual([
        { type: 'image', source: { type: 'base64', media_type: 'image/png', data: Buffer.from(png).toString('base64') } },
        { type: 'text', text: 'Read the table' },
      ]);
    });

    it('a page too large to picture is refused BY NAME, and nothing reaches the provider', async () => {
      const { bodies, handlers } = askHandlers((_docId, _sessions, page) => Promise.reject(new PageTooLargeToPicture(page)));
      const answer = await handlers['ai.ask']({
        subscription: 'ask-5',
        provider: 'anthropic',
        model: 'claude-opus-5',
        messages: [{ role: 'user', text: 'Read it' }],
        about: { scope: 'page-image', docId: searchable, page: 0 },
        web: false,
      });
      expect(answer.ok ? null : answer.error.code).toBe('page-too-large');
      expect(bodies).toStrictEqual([]);
    });

    it('CONTROL: a page past the end is drawn by nobody and sends no picture', async () => {
      const asked: number[] = [];
      const { bodies, handlers } = askHandlers((_docId, _sessions, page) => {
        asked.push(page);
        return Promise.resolve(new Uint8Array([1]));
      });
      const answer = await handlers['ai.ask']({
        subscription: 'ask-6',
        provider: 'anthropic',
        model: 'claude-opus-5',
        messages: [{ role: 'user', text: 'Read it' }],
        about: { scope: 'page-image', docId: searchable, page: 9 },
        web: false,
      });
      await new Promise((settle) => setTimeout(settle, 0));
      expect(asked).toStrictEqual([]);
      expect(answer.ok && answer.value.sent).toMatchObject({ firstPage: null, characters: 0 });
      const sent = JSON.parse(bodies[0] ?? '{}') as { system?: string; messages?: { content: unknown }[] };
      expect(sent.messages?.[0]?.content).toBe('Read it');
    });

    it('THE HALF BOUND, read where it is applied: a side stops at half the window a lone ask would fill', async () => {
      const bound = 40;
      const alone = await searchCommands().askWindow({ scope: 'document', docId: searchable });
      const half = await searchCommands().askWindow({ scope: 'document', docId: searchable }, { label: 'left', bound });

      expect(alone.sent.truncated).toBe(false);
      expect(half.sent.truncated).toBe(true);
      expect(half.text.length).toBeLessThanOrEqual(bound);
      expect(half.text.startsWith('[Left page 1]')).toBe(true);
    });

    describe('FILES ATTACHED to a question, through the handler (ADR-0135)', () => {
      /** Files on an in-memory disk, read only by the readers the handler is given; pdftotext and x2t are absent. */
      function attaching(disk: Record<string, Uint8Array>) {
        const capabilities = new CapabilityRegistry();
        const pictures: [Uint8Array, string][] = [];
        const attachments = {
          pick: () => Promise.resolve(Object.keys(disk)),
          readers: {
            size: (path: string) => Promise.resolve(disk[path]?.byteLength ?? null),
            read: (path: string, limit: number) => Promise.resolve(disk[path]?.slice(0, limit) ?? null),
            pdfText: null,
            officePdf: null,
            pictureSize: (bytes: Uint8Array, mediaType: string) => {
              pictures.push([bytes, mediaType]);
              return Promise.resolve({ width: 800, height: 600 });
            },
          },
        };
        return { capabilities, attachments, pictures };
      }
      const NOTES = new TextEncoder().encode('The review is on 17 March.');
      const PHOTO = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 1, 2, 3);

      it('a page, a text file and a picture: the window and the file share the bound, the picture rides the last turn, each is reported', async () => {
        const files = attaching({ '/work/notes.txt': NOTES, '/work/photo.jpg': PHOTO });
        const { bodies, handlers } = askHandlers(undefined, files);
        const picked = await handlers['ai.attach']({});
        expect(picked.ok && picked.value).toMatchObject({
          files: [
            { name: 'notes.txt', bytes: NOTES.byteLength },
            { name: 'photo.jpg', bytes: PHOTO.byteLength },
          ],
          dropped: 0,
        });
        const handles = picked.ok ? picked.value.files.map((file) => file.handle) : [];
        // THE DECISION: the page is read with its share, because a text file shares the bound — a picture does not.
        const reads = vi.spyOn(DocumentCommands.prototype, 'askWindow');
        const answer = await handlers['ai.ask']({
          subscription: 'ask-10',
          provider: 'anthropic',
          model: 'claude-opus-5',
          messages: [{ role: 'user', text: 'When is the review?' }],
          about: { scope: 'page', docId: searchable, page: 1 },
          attachments: handles,
          web: false,
        });
        await new Promise((settle) => setTimeout(settle, 0));

        // RESTORED BEFORE ANY ASSERTION, so a failure here cannot leave the spy counting the next case's reads.
        const bounds = reads.mock.calls.map(([, pair]) => pair);
        reads.mockRestore();
        expect(bounds).toStrictEqual([{ bound: askShareOf(2) }]);
        expect(answer.ok && answer.value).toMatchObject({
          files: [{ sent: { firstPage: 0, pageCount: 1, truncated: false } }, { pictured: true }],
          share: askShareOf(2),
        });
        // THE PICTURE WENT TO THE HOST TO BE SIZED, and its bytes went on unchanged.
        expect(files.pictures).toStrictEqual([[PHOTO, 'image/jpeg']]);
        const sent = JSON.parse(bodies[0] ?? '{}') as { system?: string; messages?: { content: unknown }[] };
        expect(sent.system).toContain('[Page 2]\ngamma on the second page');
        expect(sent.system).toContain('[File 1 page 1]\nThe review is on 17 March.');
        expect(sent.system).toContain('File 2 is "photo.jpg", a picture');
        expect(sent.messages?.[0]?.content).toStrictEqual([
          { type: 'text', text: 'File 2:' },
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: Buffer.from(PHOTO).toString('base64') } },
          { type: 'text', text: 'When is the review?' },
        ]);
      });

      it('a PDF where this build has no contained pdftotext, and a handle main never minted, are NAMED — and the question still goes', async () => {
        const files = attaching({ '/work/contract.pdf': new TextEncoder().encode('%PDF-1.7 ...') });
        const { bodies, handlers } = askHandlers(undefined, files);
        const picked = await handlers['ai.attach']({});
        const handles = picked.ok ? picked.value.files.map((file) => file.handle) : [];
        const answer = await handlers['ai.ask']({
          subscription: 'ask-11',
          provider: 'anthropic',
          model: 'claude-opus-5',
          messages: [{ role: 'user', text: 'Summarise these' }],
          attachments: [...handles, asFileHandle('f'.repeat(32))],
          web: false,
        });
        await new Promise((settle) => setTimeout(settle, 0));

        expect(answer.ok && answer.value).toMatchObject({
          started: true,
          files: [{ unread: 'cannot-read-here' }, { unread: 'not-found' }],
        });
        const sent = JSON.parse(bodies[0] ?? '{}') as { system?: string };
        expect(sent.system).toContain('File 1 is "contract.pdf", and nothing from it is here because this kind of file cannot be read on this computer.');
        expect(sent.system).toContain('File 2 is "a file that could not be found"');
        // ALONE, the files' instruction says the ground rule itself.
        expect(sent.system).toContain('Use only this text, not outside knowledge.');
      });

      it('a model that SAYS it cannot see: the picture is named cannot-see and sent NOWHERE — CONTROL: one that did not say is sent it', async () => {
        const capable = { vision: null, streaming: null } as const;
        const blind = { id: 'claude-text-only', label: 'Text only', capabilities: { vision: false, streaming: null } };
        const asking = async (model: string, models: readonly AiModel[]) => {
          const files = attaching({ '/work/photo.jpg': PHOTO });
          const { bodies, handlers } = askHandlers(undefined, files, models);
          const picked = await handlers['ai.attach']({});
          const answer = await handlers['ai.ask']({
            subscription: `ask-vision-${model}`,
            provider: 'anthropic',
            model,
            messages: [{ role: 'user', text: 'What is in the photo?' }],
            attachments: picked.ok ? picked.value.files.map((file) => file.handle) : [],
            web: false,
          });
          await new Promise((settle) => setTimeout(settle, 0));
          return { answer, files, sent: JSON.parse(bodies[0] ?? '{}') as { system?: string; messages?: { content: unknown }[] } };
        };

        // THE HELD LIST says the chosen model has no vision, so the handler's one rule (`servesVision`) refuses it.
        const refused = await asking('claude-text-only', [blind]);
        expect(refused.answer.ok && refused.answer.value).toMatchObject({ started: true, files: [{ unread: 'cannot-see' }] });
        // NOT SIZED AND NOT SENT: the bytes reached neither the compose host nor the request.
        expect(refused.files.pictures).toStrictEqual([]);
        expect(JSON.stringify(refused.sent.messages)).not.toContain(Buffer.from(PHOTO).toString('base64'));
        expect(refused.sent.system).toContain('File 1 is "photo.jpg"');

        // CONTROL, the same picture and the same list's shape: a model whose capabilities are unknown is sent it.
        const sent = await asking('claude-anything', [{ id: 'claude-anything', label: 'Anything', capabilities: capable }]);
        expect(sent.answer.ok && sent.answer.value).toMatchObject({ files: [{ pictured: true }] });
        expect(sent.files.pictures).toStrictEqual([[PHOTO, 'image/jpeg']]);
        expect(JSON.stringify(sent.sent.messages)).toContain(Buffer.from(PHOTO).toString('base64'));
      });

      it('past eight picked files, eight are kept and the rest COUNTED', async () => {
        const disk = Object.fromEntries(Array.from({ length: 11 }, (_, at) => [`/work/${String(at)}.txt`, NOTES]));
        const { handlers } = askHandlers(undefined, attaching(disk));
        const picked = await handlers['ai.attach']({});
        expect(picked.ok && picked.value.files.length).toBe(MAX_ASK_ATTACHMENTS);
        expect(picked.ok && picked.value.dropped).toBe(11 - MAX_ASK_ATTACHMENTS);
      });

      it('CONTROL: with no file attached the window takes the whole bound and the answer carries no files and no share', async () => {
        const { handlers } = askHandlers(undefined, attaching({}));
        const reads = vi.spyOn(DocumentCommands.prototype, 'askWindow');
        const answer = await handlers['ai.ask']({
          subscription: 'ask-12',
          provider: 'anthropic',
          model: 'claude-opus-5',
          messages: [{ role: 'user', text: 'Where?' }],
          about: { scope: 'page', docId: searchable, page: 1 },
          web: false,
        });
        const bounds = reads.mock.calls.map(([, pair]) => pair);
        reads.mockRestore();
        expect(bounds).toStrictEqual([undefined]);
        expect(answer.ok && answer.value).not.toHaveProperty('files');
        expect(answer.ok && answer.value).not.toHaveProperty('share');
      });
    });

    /** The handlers over this file's documents, with the provider's request bodies recorded. */
    function askHandlers(
      askPicture?: AskPictureReader,
      files?: {
        readonly capabilities: CapabilityRegistry;
        readonly attachments: Parameters<typeof createContractHandlers>[0]['attachments'];
      },
      /** The models the assistant holds for the provider, as a fetched list would say them; absent, its own list. */
      models?: readonly AiModel[],
    ): { bodies: string[]; handlers: ReturnType<typeof createContractHandlers> } {
      const bodies: string[] = [];
      const fetchImpl = ((_url: string, init?: { body?: string }) => {
        bodies.push(init?.body ?? '');
        return Promise.resolve(answered());
      }) as unknown as typeof fetch;
      const assistant = createAssistant({
        secret: (id) => (id === 'ai.anthropic-key' ? 'a-key' : undefined),
        setting: (definition) => definition.fallback,
        send: () => undefined,
        openInBrowser: () => Promise.resolve(),
        fetchImpl,
      });
      const handlers = createContractHandlers({
        assistant:
          models === undefined ? assistant : { ...assistant, held: (provider) => ({ ...assistant.held(provider), models }) },
        appInfo: { version: '0.0.0', installChannel: 'development', userName: 'A. Tester', cloudProviders: ['onedrive', 'google-drive'], mediaFoundation: true },
        capabilities: files?.capabilities ?? new CapabilityRegistry(),
        commands: searchCommands(askPicture),
        documents: searchService,
        openedDocument: () => Promise.resolve(),
        unlockDocument: () => Promise.resolve({ kind: 'not-locked' as const }),
        pickDocument: () => Promise.resolve(null),
        recent: createRecentFiles({ read: () => ({}), write: () => undefined }),
        recentRoots: [],
        recentPictures: NO_RECENT_PICTURES, fileIdentity: readFileIdentity, library: unusedLibrarySurface(),
        reviewPrompt: NO_REVIEW_PROMPT,
        memoryRelease: NO_MEMORY_RELEASE,
        rendererEnding: NO_RENDERER_ENDING,
        settings: { read: () => ({}), write: () => undefined },
        secrets: { available: () => false, read: () => ({}), write: () => undefined },
        chatHistory: noDocumentHistory(),
        pickSettingsFile: () => Promise.resolve(null), openSettingsFile: () => Promise.resolve(null),
        revealLog: () => Promise.resolve(false),
        revealPath: () => Promise.resolve(false),
        titleBarOverlay: () => false,
        confirmClose: () => false,
        edit: () => false,
        copyText: () => false,
        openWebPage: () => Promise.resolve(false),
        openLink: () => Promise.reject(new Error('this case follows no link')),
        postForm: () => Promise.reject(new Error('this case sends no form')),
        postDocument: () => Promise.reject(new Error('this case sends no document')),
        openStore: () => Promise.resolve(false),
        closeListening: () => false,
        cloud: unconfiguredCloud(),
        attachments: files?.attachments ?? NO_ATTACHMENTS,
        readDictionary: () => Promise.resolve(null),
        ocrLanguages: () => Promise.resolve([]),
        components: () => Promise.resolve([]),
        prepareEditing: () => Promise.resolve(false),
      });
      return { bodies, handlers };
    }

    it('CONTROL: an ask about nothing reads no document and sends no instruction', async () => {
      const bodies: string[] = [];
      const fetchImpl = ((_url: string, init?: { body?: string }) => {
        bodies.push(init?.body ?? '');
        return Promise.resolve(answered());
      }) as unknown as typeof fetch;
      const assistant = createAssistant({
        secret: () => 'a-key',
        setting: (definition) => definition.fallback,
        send: () => undefined,
        openInBrowser: () => Promise.resolve(),
        fetchImpl,
      });
      assistant.ask({ subscription: 'ask-2', provider: 'anthropic', model: 'm', messages: [{ role: 'user', text: 'hi' }], web: false });
      await new Promise((settle) => setTimeout(settle, 0));

      expect(JSON.parse(bodies[0] ?? '{}')).not.toHaveProperty('system');
    });
  });

  it('finds text that is really in the document, on the page it is on', async () => {
    const found = await searchCommands().searchPage(searchable, 1, 'needle', 10);

    expect(found.matches).toHaveLength(1);
    expect(found.matches[0]?.text).toBe('the needle sits here');
    // The page comes back stamped with the page that was searched, so a caller
    // holding results from several pages needs no bookkeeping of its own.
    expect(found.matches[0]?.page).toBe(1);
    expect(found.matches[0]?.line).toBe(1);
    expect(found.truncated).toBe(false);
  });

  it('CONTROL: the same query on the page WITHOUT it finds nothing', async () => {
    // Without this, the case above passes for a search that ignores its page
    // argument and scans the document — which is precisely what ADR-0035
    // forbids and what a page-at-a-time channel exists to prevent.
    const found = await searchCommands().searchPage(searchable, 0, 'needle', 10);
    expect(found.matches).toStrictEqual([]);
  });

  it('stamps the version the LANE read at, as every query here does', async () => {
    const found = await searchCommands().searchPage(searchable, 1, 'needle', 10);
    expect(found.version).toBeGreaterThan(0);
  });

  it('reports truncation, and does NOT report it for a page holding exactly the limit', async () => {
    // THE OFF-BY-ONE THIS PAIR EXISTS FOR. `matches.length === limit` cannot
    // tell a full page from a truncated one, so a results surface built on it
    // pages past the end of the document for ever.
    const commands = searchCommands();

    // 'the' appears on both lines 0 and 2 of page 1, and in 'the needle sits
    // here' — three occurrences, so a limit of 3 is exactly full.
    const exact = await commands.searchPage(searchable, 1, 'the', 3);
    expect(exact.matches).toHaveLength(3);
    expect(exact.truncated).toBe(false);

    const cut = await commands.searchPage(searchable, 1, 'the', 2);
    expect(cut.matches).toHaveLength(2);
    expect(cut.truncated).toBe(true);
  });

  it('REFUSES a page outside the document rather than answering with no matches', async () => {
    // An empty result list is what a user reads as "your word is not in this
    // document", so a bad page index must never produce one.
    await expect(searchCommands().searchPage(searchable, 9, 'needle', 10)).rejects.toThrow(
      RangeError,
    );
  });

  it('refuses a poisoned document, as every command and query here does', async () => {
    // Poisoned the way the supervisor poisons: two consecutive failures, which
    // is Decision 9a's bound. Reaching for a shortcut here would test a state
    // the real component cannot produce.
    const poisonedHost = new EngineSessions();
    poisonedHost.hold(searchable, { mupdf: searchSession });
    poisonedHost.recordEnding([searchable], searchable);
    poisonedHost.recordEnding([searchable], searchable);
    const commands = new DocumentCommands({
      ...LOCAL_READS,
      documents: searchService,
      bus: bus(),
      engine: poisonedHost,
    });

    // The asymmetry this prevents: a search answering while every command is
    // refused tells the user their word is absent from a document nobody can
    // act on.
    await expect(commands.searchPage(searchable, 1, 'needle', 10)).rejects.toBeInstanceOf(
      DocumentPoisonedError,
    );
  });
});

/**
 * The MIDDLE of the form-data export's wired pair, and it is the half neither
 * end can see.
 *
 * `formData.test.ts` proves the three encoders produce three different files
 * from the same fields. `commands/documentCommands.test.ts` proves the three
 * controls dispatch three different `format` values. **Both are green if the
 * composition drops the argument** — three controls that all write JSON, a
 * correct encoder table nobody reaches with anything but `'json'`, and two
 * tests on opposite sides of the boundary each correct in its own frame.
 *
 * That is the pair's blind spot with a string enum in place of a page index.
 * So this drives the real `DocumentCommands` against a real session, writes
 * two formats to two files, and reads what landed.
 */
describe('barcodes — placed from typed text and read back, through the lane (ADR-0076)', () => {
  beforeAll(openDocument);

  it('places the symbol the production writer makes, in its own proportions, and the page reads it back', async () => {
    const commands = new DocumentCommands({
      ...LOCAL_READS,
      // A PLACED IMAGE IS DRAWN FROM THE BYTES, so placing one flushes (ADR-0084).
      save: { ...noSaving, flush: sessionFlush, stage: stagingFrom(sessionFlush) },
      writeBarcode: lazyBarcodeWriter,
      documents: service,
      bus: bus(),
      engine: engine(),
    });

    const before = await commands.pageBarcodes(docId, 0);
    expect(before.barcodes).toStrictEqual([]);

    // A WIDE BOX, so a placement that filled it would squeeze the symbol.
    const placed = await commands.placeBarcode(docId, [0], { x0: 40, y0: 40, x1: 440, y1: 200 }, 'MONSTERA 42', 'QRCode', {
      author: 'A. Tester',
      created: '2026-09-24T09:38:00.000Z',
    });
    expect(placed.kind).toBe('placed');

    const after = await commands.pageBarcodes(docId, 0);
    expect(after.barcodes.map(({ format, text }) => ({ format, text }))).toStrictEqual([{ format: 'QRCode', text: 'MONSTERA 42' }]);
    // AND IT SAYS WHERE IT IS (the owner's item 5.2): the symbol was fitted to the 160-point square centred in the box, x 160–320,
    // so its box sits inside that column and fills most of it.
    const where = after.barcodes[0]?.box;
    expect(where).toBeDefined();
    if (where === undefined) return;
    expect(where.x0).toBeGreaterThanOrEqual(156);
    expect(where.x1).toBeLessThanOrEqual(324);
    expect(where.x1 - where.x0).toBeGreaterThan(100);
    expect(where.y1 - where.y0).toBeGreaterThan(100);
    // The read is stamped with the version the placement produced, so a list can be discarded
    // when the page it describes has moved.
    expect(after.version).toBe(before.version + 1);

    // AND IT IS A /Stamp OF A SQUARE BOX, which is what the fit is for.
    const stamped = await readAnnotations(session);
    const box = stamped.annotations.at(-1)?.rect;
    expect(box).toBeDefined();
    if (box === undefined || box === null) return;
    expect(box.x1 - box.x0).toBeCloseTo(box.y1 - box.y0, 6);
  });

  it('a text the symbology cannot carry is REFUSED and the document does not move', async () => {
    const commands = new DocumentCommands({
      ...LOCAL_READS,
      // A PLACED IMAGE IS DRAWN FROM THE BYTES, so placing one flushes (ADR-0084).
      save: { ...noSaving, flush: sessionFlush, stage: stagingFrom(sessionFlush) },
      writeBarcode: lazyBarcodeWriter,
      documents: service,
      bus: bus(),
      engine: engine(),
    });
    const before = await commands.pageBarcodes(docId, 0);
    expect(
      await commands.placeBarcode(docId, [0], { x0: 40, y0: 40, x1: 440, y1: 200 }, 'letters', 'EAN13', {
        author: 'A. Tester',
        created: '2026-09-24T09:38:00.000Z',
      }),
    ).toStrictEqual({
      kind: 'refused',
    });
    expect((await commands.pageBarcodes(docId, 0)).version).toBe(before.version);
  });
});

describe('pageStructure — a tagged page’s elements, never its words (ADR-0065)', () => {
  /**
   * One page whose structure tree lists its second-drawn paragraph FIRST.
   *
   * Assembled by hand because pdf-lib writes no marked content. These are the
   * objects the 2026-09-14 probe read MuPDF 1.28.0's tree order from: stream order
   * is *drawn first, drawn second*, and the tree says the reverse.
   */
  function taggedPdf(): Uint8Array {
    const content =
      '/P <</MCID 0>> BDC BT /F1 14 Tf 72 200 Td (drawn first) Tj ET EMC\n' +
      '/P <</MCID 1>> BDC BT /F1 14 Tf 72 600 Td (drawn second) Tj ET EMC\n';
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R /MarkInfo << /Marked true >> /StructTreeRoot 5 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 7 0 R /StructParents 0 >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      '<< /Type /StructTreeRoot /K 6 0 R /ParentTree << /Nums [0 [9 0 R 8 0 R]] >> >>',
      '<< /Type /StructElem /S /Document /P 5 0 R /K [8 0 R 9 0 R] >>',
      `<< /Length ${String(content.length)} >>\nstream\n${content}endstream`,
      '<< /Type /StructElem /S /P /P 6 0 R /Pg 3 0 R /K 1 >>',
      '<< /Type /StructElem /S /P /P 6 0 R /Pg 3 0 R /K 0 >>',
    ];
    let body = '%PDF-1.7\n';
    const offsets: number[] = [];
    for (const [index, object] of objects.entries()) {
      offsets.push(body.length);
      body += `${String(index + 1)} 0 obj\n${object}\nendobj\n`;
    }
    const xref = body.length;
    body += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`;
    for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`;
    body += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`;
    return new TextEncoder().encode(body);
  }

  let tagged: DocId;
  let taggedSession: MupdfSession;
  let untagged: DocId;
  let untaggedSession: MupdfSession;
  let structureService: DocumentService;

  beforeAll(async () => {
    const registry = new CapabilityRegistry();
    structureService = new DocumentService(registry, { documentBytesCeiling: AMPLE_CEILING, checkpointDirectory: CHECKPOINTS });

    const taggedBytes = taggedPdf();
    const taggedPath = join(directory, 'tagged.pdf');
    writeFileSync(taggedPath, taggedBytes);
    const openedTagged = await structureService.open(registry.mint(taggedPath));
    if (openedTagged.kind !== 'opened') throw new Error(`Fixture did not open: ${openedTagged.kind}`);
    tagged = openedTagged.docId;
    taggedSession = await mupdfWriter.open(taggedBytes);

    const document = await PDFDocument.create();
    const font = await document.embedFont(StandardFonts.Helvetica);
    document.addPage([612, 792]).drawText('an untagged line', { x: 72, y: 700, size: 12, font });
    const untaggedBytes = await document.save({ useObjectStreams: false });
    const untaggedPath = join(directory, 'untagged.pdf');
    writeFileSync(untaggedPath, untaggedBytes);
    const openedUntagged = await structureService.open(registry.mint(untaggedPath));
    if (openedUntagged.kind !== 'opened') {
      throw new Error(`Fixture did not open: ${openedUntagged.kind}`);
    }
    untagged = openedUntagged.docId;
    untaggedSession = await mupdfWriter.open(untaggedBytes);
  });

  function structureCommands(): DocumentCommands {
    const held = new EngineSessions();
    held.hold(tagged, { mupdf: taggedSession });
    held.hold(untagged, { mupdf: untaggedSession });
    return new DocumentCommands({
      ...LOCAL_READS,
      documents: structureService,
      bus: bus(),
      engine: held,
    });
  }

  it('answers the elements in TREE order, each with its own lines', async () => {
    const answer = await structureCommands().pageStructure(tagged, 0);

    // TO THE HUNDREDTH, which is what the page text carries (ADR-0280's fifth correction); before it, every edge here was a
    // whole point cut toward zero, and the far edges, an origin plus a height each cut, sat over a point short.
    const hundredths = (value: number): number => Math.round(value * 100) / 100;
    expect(
      answer.nodes.map((node) => ({
        ...node,
        box: node.box === null ? null : { x0: hundredths(node.box.x0), y0: hundredths(node.box.y0), x1: hundredths(node.box.x1), y1: hundredths(node.box.y1) },
      })),
    ).toStrictEqual([
      // THE BOXES ARE THE ENGINE'S OWN LINES' UNION (ADR-0183): the document covers both paragraphs, each paragraph its line.
      { role: 'Document', raw: 'Document', depth: 0, lines: 0, box: { x0: 72, y0: 176.95, x1: 159.15, y1: 596.18 } },
      { role: 'P', raw: 'P', depth: 1, lines: 1, box: { x0: 72, y0: 176.95, x1: 159.15, y1: 196.18 } },
      { role: 'P', raw: 'P', depth: 1, lines: 1, box: { x0: 72, y0: 576.95, x1: 136.56, y1: 596.18 } },
    ]);
    expect(answer.untaggedLines).toBe(0);
    expect(answer.truncated).toBe(false);
  });

  it('CONTROL: the same lane’s TEXT read of that page follows the stream, not the tree', async () => {
    // What separates the two reads. If the substrate read also followed the tree,
    // an answer above could have come from either name, and a reader that asked
    // for the wrong one would pass.
    const found = await structureCommands().searchPage(tagged, 0, 'drawn', 10);
    expect(found.matches.map((match) => match.text)).toStrictEqual(['drawn first', 'drawn second']);
  });

  it('carries NONE of the page’s words', async () => {
    // The control above shows the page does hold `drawn`, so an absence here is
    // the lane dropping the text rather than a page with none (ADR-0035).
    const answer = await structureCommands().pageStructure(tagged, 0);
    expect(JSON.stringify(answer)).not.toContain('drawn');
  });

  it('an untagged page answers no elements, and counts its line as outside every tag', async () => {
    const answer = await structureCommands().pageStructure(untagged, 0);
    expect(answer.nodes).toStrictEqual([]);
    expect(answer.untaggedLines).toBe(1);
  });
});

describe('the form data export carries the format all the way to the file', () => {
  let formDoc: DocId;
  let formSession: MupdfSession;
  let formService: DocumentService;

  beforeAll(async () => {
    const document = await PDFDocument.create();
    const page = document.addPage([400, 600]);
    const font = await document.embedFont(StandardFonts.Helvetica);
    const fields = document.getForm();
    const text = fields.createTextField('applicant.name');
    // A VALUE CARRYING THE CONSTRUCT, so a file written by an unescaped
    // encoder is a file this case can tell apart from a correct one.
    text.setText('Ada ) Lovelace');
    text.addToPage(page, { x: 20, y: 540, width: 200, height: 18, font, borderWidth: 0 });
    const bytes = await document.save();

    const path = join(directory, 'form.pdf');
    writeFileSync(path, bytes);
    const registry = new CapabilityRegistry();
    formService = new DocumentService(registry, { documentBytesCeiling: AMPLE_CEILING, checkpointDirectory: CHECKPOINTS });
    const outcome = await formService.open(registry.mint(path));
    if (outcome.kind !== 'opened') throw new Error(`Fixture did not open: ${outcome.kind}`);
    formDoc = outcome.docId;
    formSession = await mupdfWriter.open(bytes);
  });

  /** The production composition, with a picker answering a path this case owns. */
  function exportingTo(destination: string): DocumentCommands {
    const held = new EngineSessions();
    held.hold(formDoc, { mupdf: formSession });
    return new DocumentCommands({
      ...LOCAL_READS,
      documents: formService,
      bus: bus(),
      engine: held,
      // THE REAL WRITE PATH, for the save cases' reason: what this claims is
      // that a file lands, and an injected surface cannot say so.
      save: {
        provenance: ledger(),
        deps: {
          checkWriteTarget: (id) => formService.checkWriteTarget(id),
          surface: nodeFileSurface,
          names: (target) => siblingNames(target, 1),
          wait: () => Promise.resolve(),
        },
        flush: () => Promise.reject(new Error('an export does not flush the document')),
        deliver: () => Promise.reject(new Error('an export does not flush the document')),
        stage: () => Promise.reject(new Error('an export does not flush the document')),
      },
      copy: {
        pick: () => Promise.reject(new Error('this case does not write a copy')),
        checkTarget: (target, source) => formService.checkCopyTarget(target, source),
      },
      formData: { ...localFormData, pick: () => Promise.resolve(destination) },
    });
  }

  it('writes FDF and JSON to two files, and the two differ', async () => {
    const asFdf = join(directory, 'exported.fdf');
    const asJson = join(directory, 'exported.json');

    expect((await exportingTo(asFdf).exportFormData(formDoc, 'fdf', WORK))?.kind).toBe('copied');
    expect((await exportingTo(asJson).exportFormData(formDoc, 'json', WORK))?.kind).toBe('copied');

    const fdf = readFileSync(asFdf).toString('latin1');
    const json = readFileSync(asJson).toString('utf8');

    // EACH FILE IS THE FORMAT THAT WAS ASKED FOR. A composition that dropped
    // the argument writes the same bytes twice, and asserting only that files
    // exist would pass for it.
    expect(fdf.startsWith('%FDF-')).toBe(true);
    expect(JSON.parse(json)).toMatchObject({ format: 'monstera-form-data' });

    // AND THE VALUE SURVIVED, escaped. Without this the case passes for an
    // export that wrote a well-formed file holding no fields — which is the
    // shape a wrong session or an empty read produces.
    expect(fdf).toContain('Ada \\) Lovelace');
    expect(json).toContain('Ada ) Lovelace');
  });

  /** An import that picks a file holding `bytes`, through the production composition. */
  function importing(bytes: Uint8Array): DocumentCommands {
    const held = new EngineSessions();
    held.hold(formDoc, { mupdf: formSession });
    return new DocumentCommands({
      ...LOCAL_READS,
      // AN IMPORT IS DRAWN FROM THE BYTES, so applying one stages the session (ADR-0121's addendum).
      save: { ...noSaving, flush: sessionFlush, stage: stagingFrom(sessionFlush) },
      documents: formService,
      bus: bus(),
      engine: held,
      formData: {
        ...localFormData,
        open: () => Promise.resolve('picked'),
        read: () => Promise.resolve({ kind: 'read', bytes }),
      },
    });
  }

  it('an import is told what it did: how many it filled, and each field it left alone, with its reason', async () => {
    const file = serialiseFormData(
      [
        { name: 'applicant.name', values: ['Grace Hopper'], asName: false },
        { name: 'no_such_field', values: ['x'], asName: false },
      ],
      'json',
    );
    const outcome = await importing(file).importFormData(formDoc, 'json');
    expect(outcome).toMatchObject({
      kind: 'imported',
      filled: 1,
      skipped: [{ name: 'no_such_field', reason: 'not-in-document' }],
      more: 0,
    });
  });

  it('CONTROL: a file naming none of the form’s fields is the wrong file, and the form is not changed', async () => {
    const file = serialiseFormData([{ name: 'something_else', values: ['x'], asName: false }], 'json');
    expect(await importing(file).importFormData(formDoc, 'json')).toStrictEqual({ kind: 'matched-nothing', named: 1 });
  });

  it('CONTROL: a file that is not form data is unreadable, which is the file’s fault and not a field’s', async () => {
    expect(await importing(new TextEncoder().encode('this is not form data')).importFormData(formDoc, 'json')).toStrictEqual({
      kind: 'unreadable',
    });
  });

  it('CONTROL: the picker runs FIRST, so a dismissal writes nothing', async () => {
    // `undefined` is the dismissal, and it is an outcome rather than a failure.
    // Without this the case above passes for a command that ignored the picker
    // and wrote wherever it liked.
    const untouched = join(directory, 'never-written.fdf');
    const held = new EngineSessions();
    held.hold(formDoc, { mupdf: formSession });
    const commands = new DocumentCommands({
      ...LOCAL_READS,
      documents: formService,
      bus: bus(),
      engine: held,
      formData: {
        ...localFormData,
        pick: () => Promise.resolve(null),
        encode: () => Promise.reject(new Error('a dismissed picker must not reach the encoder')),
      },
    });

    expect(await commands.exportFormData(formDoc, 'fdf', WORK)).toBeUndefined();
    expect(existsSync(untouched)).toBe(false);
  });
});

describe('annotations exported to a file and imported from it, through the lane (ADR-0077)', () => {
  let annotatedDoc: DocId;
  let annotatedSession: MupdfSession;
  let blankDoc: DocId;
  let blankSession: MupdfSession;
  let exchangeService: DocumentService;

  beforeAll(async () => {
    const annotated = await PDFDocument.create();
    const page = annotated.addPage([400, 600]);
    const square = annotated.context.register(
      annotated.context.obj({
        Type: 'Annot',
        Subtype: 'Square',
        Rect: [20, 20, 120, 80],
        C: [1, 0, 0],
        Contents: PDFString.of('Check this (twice)'),
      }),
    );
    page.node.set(PDFName.of('Annots'), annotated.context.obj([square]));
    const annotatedBytes = await annotated.save();
    const blank = await PDFDocument.create();
    blank.addPage([400, 600]);
    const blankBytes = await blank.save();

    const registry = new CapabilityRegistry();
    exchangeService = new DocumentService(registry, { documentBytesCeiling: AMPLE_CEILING, checkpointDirectory: CHECKPOINTS });
    const annotatedPath = join(directory, 'annotated.pdf');
    const blankPath = join(directory, 'blank-for-annotations.pdf');
    writeFileSync(annotatedPath, annotatedBytes);
    writeFileSync(blankPath, blankBytes);
    const first = await exchangeService.open(registry.mint(annotatedPath));
    const second = await exchangeService.open(registry.mint(blankPath));
    if (first.kind !== 'opened' || second.kind !== 'opened') throw new Error('a fixture did not open');
    annotatedDoc = first.docId;
    blankDoc = second.docId;
    annotatedSession = await mupdfWriter.open(annotatedBytes);
    blankSession = await mupdfWriter.open(blankBytes);
  });

  /**
   * `flushes` counts what the flush was asked for. It REFUSED until 2026-09-18, which asserted
   * *an export does not flush*; an import now flushes by design (ADR-0084), so the count keeps
   * the export's half and states the import's.
   */
  function commandsWith(annotationData: AnnotationDataSource, flushes: DocId[] = []): DocumentCommands {
    const held = new EngineSessions();
    held.hold(annotatedDoc, { mupdf: annotatedSession });
    held.hold(blankDoc, { mupdf: blankSession });
    return new DocumentCommands({
      ...LOCAL_READS,
      documents: exchangeService,
      bus: bus(),
      engine: held,
      save: {
        provenance: ledger(),
        deps: {
          checkWriteTarget: (id) => exchangeService.checkWriteTarget(id),
          surface: nodeFileSurface,
          names: (target) => siblingNames(target, 1),
          wait: () => Promise.resolve(),
        },
        // BOTH ROUTES ARE COUNTED. A save stages (ADR-0121's addendum) and a direct flush is still a
        // member, so counting only `stage` let a path that called `flush` pass *flushes nothing*.
        flush: (docId, sessions) => {
          flushes.push(docId);
          return sessionFlush(docId, sessions);
        },
        // AND THE THIRD (ADR-0287): a file a person keeps is still a flush of the document.
        deliver: (docId, sessions) => {
          flushes.push(docId);
          return sessionFlush(docId, sessions);
        },
        stage: stagingFrom((docId, sessions) => {
          flushes.push(docId);
          return sessionFlush(docId, sessions);
        }),
      },
      copy: {
        pick: () => Promise.reject(new Error('this case does not write a copy')),
        checkTarget: (target, source) => exchangeService.checkCopyTarget(target, source),
      },
      annotationData,
    });
  }

  // FIRST IN THIS BLOCK, because the cases below import comments into the blank document.
  it('SUMMARISE COMMENTS reads the Comments panel’s own list: each note’s words under its page, and CONTROL: none from a blank page', async () => {
    const commands = commandsWith(localAnnotationData);
    const window = await commands.askWindow({ scope: 'comments', docId: annotatedDoc });
    expect(window.text).toMatch(/^\[Page 1\]\n\(\w+\) Check this \(twice\)\n\n$/u);
    // COUNTED: the one note on a real annotated document, which is what the line under the question says.
    expect(window.sent).toMatchObject({ firstPage: 0, lastPage: 0, pageCount: 1, truncated: false, comments: 1 });

    const none = await commands.askWindow({ scope: 'comments', docId: blankDoc });
    expect(none.sent).toStrictEqual({ firstPage: null, lastPage: null, pageCount: 1, characters: 0, truncated: false, comments: 0 });
  });

  for (const format of ['xfdf', 'fdf', 'json'] as const) {
    it(`${format}: one document's comments land in a file, and the file adds them to another`, async () => {
      const file = join(directory, `comments.${format}`);
      const exportFlushes: DocId[] = [];
      const exported = await commandsWith(
        { ...localAnnotationData, pick: () => Promise.resolve(file) },
        exportFlushes,
      ).exportAnnotations(annotatedDoc, format, WORK);
      expect(exported?.kind).toBe('copied');
      // AN EXPORT READS THE ANNOTATIONS AND FLUSHES NOTHING.
      expect(exportFlushes).toStrictEqual([]);

      const importFlushes: DocId[] = [];
      const imported = await commandsWith(
        {
          ...localAnnotationData,
          open: () => Promise.resolve(file),
          read: (path) => Promise.resolve({ kind: 'read', bytes: new Uint8Array(readFileSync(path)) }),
        },
        importFlushes,
      ).importAnnotations(blankDoc, format);
      expect(imported.kind).toBe('imported');
      // AN IMPORT IS DRAWN FROM THE BYTES, so it hands main the document once (ADR-0084).
      expect(importFlushes).toStrictEqual([blankDoc]);

      const landed = await readInterchangeAnnotations(blankSession);
      expect(landed.at(-1)).toMatchObject({
        subtype: 'Square',
        rect: [20, 20, 120, 80],
        colour: [1, 0, 0],
        contents: 'Check this (twice)',
      });
    });
  }

  it('a file that is not annotation data is UNREADABLE, and the document does not move', async () => {
    const file = join(directory, 'not-comments.json');
    writeFileSync(file, '{"format":"monstera-form-data","version":1,"fields":[]}');
    const commands = commandsWith({
      ...localAnnotationData,
      open: () => Promise.resolve(file),
      read: (path) => Promise.resolve({ kind: 'read', bytes: new Uint8Array(readFileSync(path)) }),
    });
    const before = (await readInterchangeAnnotations(blankSession)).length;
    expect(await commands.importAnnotations(blankDoc, 'json')).toStrictEqual({ kind: 'unreadable' });
    expect(await readInterchangeAnnotations(blankSession)).toHaveLength(before);
  });

  it('a broken annotation planner is a host failure, never a verdict that the selected file was unreadable', async () => {
    const bytes = serialiseAnnotationData(await readInterchangeAnnotations(annotatedSession), 'json');
    const flushes: DocId[] = [];
    const commands = commandsWith({ ...localAnnotationData,
      open: () => Promise.resolve('selected-comments.json'),
      read: () => Promise.resolve({ kind: 'read', bytes }),
      plan: () => Promise.reject(new Error('the host planner failed')),
    }, flushes);
    await expect(commands.importAnnotations(blankDoc, 'json')).rejects.toThrow('the host planner failed');
    expect(flushes).toStrictEqual([]);
  });

  /*
   * THE ANNOTATION CLIPBOARD (2026-09-21) — held here in main because a paste is an
   * `importAnnotations`, which the renderer may not send. These run LAST in this block: they add
   * marks to the shared sessions, so they count before and after rather than assuming a page is
   * empty, and the export cases above have already read what they needed.
   */
  const refuseData: AnnotationDataSource = {
    ...localAnnotationData,
    open: () => Promise.reject(new Error('a clipboard case picks no file')),
  };

  it('PASTE WITH NOTHING COPIED is empty, and adds nothing', async () => {
    const commands = commandsWith(refuseData);
    const before = (await readInterchangeAnnotations(blankSession)).length;
    expect(await commands.pasteAnnotations(blankDoc, 0)).toStrictEqual({ kind: 'empty' });
    expect(await readInterchangeAnnotations(blankSession)).toHaveLength(before);
  });

  it('a copy at a version the document has left is STALE, and the clipboard stays empty', async () => {
    // The handles are positions in the walk the renderer's selection was read at. A document that
    // has moved renumbers that walk, so a copy that went ahead would take a different mark.
    const commands = commandsWith(refuseData);
    const { version } = await commands.annotations(annotatedDoc);
    const moved = asDocVersion(Number(version) + 1);
    expect(await commands.copyAnnotations(annotatedDoc, 0, [0], moved)).toStrictEqual({ kind: 'stale' });
    expect(await commands.pasteAnnotations(blankDoc, 0)).toStrictEqual({ kind: 'empty' });
  });

  it('a mark’s WORDS are read whole at the version the walk was read at', async () => {
    const commands = commandsWith(refuseData);
    const { version } = await commands.annotations(annotatedDoc);
    expect(await commands.annotationWords(annotatedDoc, 0, 0, version)).toStrictEqual({
      kind: 'words',
      text: 'Check this (twice)',
      whole: true,
    });
  });

  it('a mark’s words at a version the document has left are STALE, and so is a handle past the walk', async () => {
    // `copyAnnotations`' reason: the handle is a position in the walk, so a moved document would
    // answer another mark's words into the editor the person opened on this one.
    const commands = commandsWith(refuseData);
    const { version } = await commands.annotations(annotatedDoc);
    const moved = asDocVersion(Number(version) + 1);
    expect(await commands.annotationWords(annotatedDoc, 0, 0, moved)).toStrictEqual({ kind: 'stale' });
    expect(await commands.annotationWords(annotatedDoc, 0, 99, version)).toStrictEqual({ kind: 'stale' });
  });

  it('COPIES a mark and PASTES it into ANOTHER document, where it lands un-nudged', async () => {
    const commands = commandsWith(refuseData);
    const { version } = await commands.annotations(annotatedDoc);
    expect(await commands.copyAnnotations(annotatedDoc, 0, [0], version)).toStrictEqual({
      kind: 'copied',
      copied: 1,
      skipped: 0,
    });
    const before = await readInterchangeAnnotations(blankSession);
    const outcome = await commands.pasteAnnotations(blankDoc, 0);
    expect(outcome.kind).toBe('pasted');
    const after = await readInterchangeAnnotations(blankSession);
    expect(after).toHaveLength(before.length + 1);
    // THE NEWEST MARK IS LAST: the importer appends to `/Annots`, and the walk is `/Annots` order.
    const added = after[after.length - 1];
    expect(added?.contents).toBe('Check this (twice)');
    // THE SAME PAGE NUMBER, A DIFFERENT DOCUMENT: exactly where the square was. This is the case
    // the kernel's first rule failed, which inferred "its own page" from the page number alone.
    expect(added?.rect).toStrictEqual([20, 20, 120, 80]);
  });

  it('pasted BACK onto its own page of its own document, it is NUDGED so it can be seen', async () => {
    const commands = commandsWith(refuseData);
    const { version } = await commands.annotations(annotatedDoc);
    await commands.copyAnnotations(annotatedDoc, 0, [0], version);
    const before = (await readInterchangeAnnotations(annotatedSession)).length;
    expect((await commands.pasteAnnotations(annotatedDoc, 0)).kind).toBe('pasted');
    const after = await readInterchangeAnnotations(annotatedSession);
    expect(after).toHaveLength(before + 1);
    expect(after[after.length - 1]?.rect).toStrictEqual([32, 8, 132, 68]);
  });
});

describe('pageImageName — the file a page is exported under', () => {
  it('replaces the document’s extension, counts from 1, and spells JPEG as .jpg', () => {
    expect(pageImageName('report.pdf', 0, 'png')).toBe('report 1.png');
    expect(pageImageName('report.pdf', 2, 'jpeg')).toBe('report 3.jpg');
    // A WEBP IS NOT A PNG. The name was a ternary that called every non-JPEG a
    // PNG, so this line is the case that ternary fails.
    expect(pageImageName('report.pdf', 4, 'webp')).toBe('report 5.webp');
    // THE LAST DOT, so a dotted stem survives whole.
    expect(pageImageName('a.b.pdf', 9, 'png')).toBe('a.b 10.png');
    // A DOTFILE has no extension to replace.
    expect(pageImageName('.pdf', 0, 'png')).toBe('.pdf 1.png');
  });
});

/**
 * A DOCUMENT PAST 4,096 PAGES, extracted and split whole (the large-document breakages, table A's page-index row).
 * Extracting every page, or splitting one file per page, of a longer document failed as `internal`: the renderer's
 * request, and the engine host's `engine/extract`, were page LISTS capped at 4,096. Both are page sets now, and every
 * page is one run. 4,100 pages is past the old cap and short enough to split in a test.
 */
describe('a document past 4,096 pages is extracted and split whole', () => {
  const PAGES = 4100;
  let longService: DocumentService;
  let longDoc: DocId;
  let longSession: MupdfSession;

  beforeAll(async () => {
    const document = await PDFDocument.create();
    for (let page = 0; page < PAGES; page += 1) document.addPage([100, 100]);
    const bytes = await document.save();
    const path = join(directory, 'long.pdf');
    writeFileSync(path, bytes);
    const registry = new CapabilityRegistry();
    longService = new DocumentService(registry, { documentBytesCeiling: AMPLE_CEILING, checkpointDirectory: CHECKPOINTS });
    const outcome = await longService.open(registry.mint(path));
    if (outcome.kind !== 'opened') throw new Error(`Fixture did not open: ${outcome.kind}`);
    longDoc = outcome.docId;
    longSession = await mupdfWriter.open(bytes);
  }, 120_000);

  /** The production composition over the long document, picking `file` for a copy and `folder` for a split. */
  function writingTo(
    file: string,
    folder: string,
    extract: DocumentExtractReader = localExtract,
    surface: AtomicWriteSurface = nodeFileSurface,
  ): DocumentCommands {
    const engine = new EngineSessions();
    engine.hold(longDoc, { mupdf: longSession });
    return new DocumentCommands({
      ...LOCAL_READS,
      extract,
      documents: longService,
      bus: bus(),
      engine,
      save: {
        provenance: ledger(),
        deps: {
          checkWriteTarget: (id) => longService.checkWriteTarget(id),
          surface,
          names: (target) => siblingNames(target, 1),
          wait: () => Promise.resolve(),
        },
        flush: () => Promise.reject(new Error('an extract does not flush the document')),
        deliver: () => Promise.reject(new Error('an extract does not flush the document')),
        stage: () => Promise.reject(new Error('an extract does not flush the document')),
      },
      copy: { pick: () => Promise.resolve(file), checkTarget: (target, source) => longService.checkCopyTarget(target, source) },
      directory: () => Promise.resolve(folder),
    });
  }

  it(`EXTRACTS every page of ${String(PAGES)} as ONE RUN, and the copy has them all`, async () => {
    const file = join(mkdtempSync(join(directory, 'long-extract-')), 'all.pdf');
    const outcome = await writingTo(file, directory).extract(longDoc, [[0, PAGES - 1]]);
    expect(outcome?.kind).toBe('copied');
    expect((await PDFDocument.load(readFileSync(file))).getPageCount()).toBe(PAGES);
  }, 120_000);

  it(`SPLITS one file per page of ${String(PAGES)} through \`each\`, and writes every one`, async () => {
    // THE LANE IS THE SUBJECT: main expands `each` and writes a file per page. Each part's extract is the kernel's,
    // proven against a live document beside this case and in `pageExtract.test.ts`; running it 4,100 times here
    // measured 207 s (2026-10-02) and would prove nothing those do not. So the reader records what it was asked.
    const asked: PageSet[] = [];
    const page = await PDFDocument.create();
    page.addPage([100, 100]);
    const onePage = await page.save();
    const recording: DocumentExtractReader = (_id, _sessions, pages) => {
      asked.push(pages);
      return Promise.resolve(onePage);
    };

    // AND THE WRITES ARE RECORDED, for the same reason. Each part is written durably, a `FileHandle.sync()` per file,
    // whose cost is the runner's disk: on the Windows CI image this case took 39.8 s on one run (job 111087637711,
    // 2026-10-03) and ran past its 120 s limit on another (job 111076780068, 2026-10-02), the same code. The durable
    // write is `atomicWrite`'s, proven in its own cases, and a split's parts reach a real disk in the case after this
    // one; here it is the lane's file count.
    const files = new Map<string, Uint8Array>();
    const take = (path: string): Uint8Array => {
      const bytes = files.get(path);
      if (bytes === undefined) throw new Error(`nothing written at ${path}`);
      return bytes;
    };
    const memory: AtomicWriteSurface = {
      write: (path, bytes) => {
        files.set(path, bytes);
        return Promise.resolve();
      },
      writeStream: () => Promise.reject(new Error('a split does not stream')),
      sync: (path) => (files.has(path) ? Promise.resolve() : Promise.reject(new Error(`nothing to sync at ${path}`))),
      rename: (from, to) => {
        files.set(to, take(from));
        files.delete(from);
        return Promise.resolve();
      },
      copy: (from, to) => {
        files.set(to, take(from));
        return Promise.resolve();
      },
      remove: (path) => {
        files.delete(path);
        return Promise.resolve();
      },
      exists: (path) => Promise.resolve(files.has(path)),
    };

    const folder = mkdtempSync(join(directory, 'long-split-'));
    const outcome = await writingTo(join(directory, 'unused.pdf'), folder, recording, memory).split(longDoc, {
      each: [[0, PAGES - 1]],
    });
    expect(outcome).toEqual({ kind: 'split', files: PAGES, destination: folder });
    // EVERY PART AT ITS OWN NAME IN THE FOLDER, and no temp left: a lane that wrote one name twice leaves fewer.
    const written = [...files.keys()];
    expect(written.filter((path) => path.startsWith(folder) && path.endsWith('.pdf'))).toHaveLength(PAGES);
    expect(written.filter((path) => path.endsWith('.monstera-tmp'))).toStrictEqual([]);
    // ONE PAGE PER PART, IN ORDER, every page once: a lane that cut the set short or ran past it writes the same
    // number of files from a different list.
    expect(asked).toStrictEqual(Array.from({ length: PAGES }, (_, index) => [index]));
  }, 120_000);

  it('SPLITS to a REAL DISK: each part is a file there, whole, and no temporary is left', async () => {
    // THE CASE ABOVE RECORDS ITS WRITES, so without this one no split here reaches a disk: three parts through the
    // production surface, read back from the folder.
    const parts: PageSet[] = [];
    const page = await PDFDocument.create();
    page.addPage([100, 100]);
    const onePage = await page.save();
    const recording: DocumentExtractReader = (_id, _sessions, pages) => {
      parts.push(pages);
      return Promise.resolve(onePage);
    };
    const folder = mkdtempSync(join(directory, 'disk-split-'));
    const outcome = await writingTo(join(directory, 'unused.pdf'), folder, recording).split(longDoc, { each: [[0, 2]] });
    expect(outcome).toEqual({ kind: 'split', files: 3, destination: folder });
    const written = readdirSync(folder);
    expect(written.filter((name) => name.endsWith('.pdf'))).toHaveLength(3);
    expect(written.filter((name) => name.endsWith('.monstera-tmp'))).toStrictEqual([]);
    for (const name of written) expect((await PDFDocument.load(readFileSync(join(folder, name)))).getPageCount()).toBe(1);
    expect(parts).toStrictEqual([[0], [1], [2]]);
  });

  it('CONTROL: a run past the document is refused before anything is written', async () => {
    const file = join(mkdtempSync(join(directory, 'long-past-')), 'past.pdf');
    await expect(writingTo(file, directory).extract(longDoc, [[0, PAGES]])).rejects.toThrow(
      /Page 4100 is outside this document, which has 4100 page/u,
    );
    expect(existsSync(file)).toBe(false);
  }, 120_000);
});

describe('exportPageImages — one image per page, in a folder, all or nothing', () => {
  /**
   * THREE PAGES OF THREE SIZES, and that is the fixture's whole point.
   *
   * The file-level fixture's pages are identical blank Letter sheets, and against
   * it a main that rasterised page 0 into every file passed all four cases — the
   * names came from the request and every image was the same picture (mutation F,
   * 2026-09-14). A size per page makes *which page is in which file* readable
   * from each PNG's own header.
   */
  const SIZES = [
    [100, 100],
    [200, 300],
    [400, 500],
  ] as const;
  let sizedService: DocumentService;
  let sizedDoc: DocId;
  let sizedSession: MupdfSession;

  beforeAll(async () => {
    const document = await PDFDocument.create();
    for (const size of SIZES) document.addPage([...size]);
    const bytes = await document.save();
    const path = join(directory, 'sized.pdf');
    writeFileSync(path, bytes);
    const registry = new CapabilityRegistry();
    sizedService = new DocumentService(registry, { documentBytesCeiling: AMPLE_CEILING, checkpointDirectory: CHECKPOINTS });
    const outcome = await sizedService.open(registry.mint(path));
    if (outcome.kind !== 'opened') throw new Error(`Fixture did not open: ${outcome.kind}`);
    sizedDoc = outcome.docId;
    sizedSession = await mupdfWriter.open(bytes);
  });

  function sizedEngine(): EngineSessions {
    const held = new EngineSessions();
    held.hold(sizedDoc, { mupdf: sizedSession });
    return held;
  }

  /** A PNG's size, from its own IHDR. */
  function pngSize(path: string): readonly number[] {
    const png = readFileSync(path);
    return [png.readUInt32BE(16), png.readUInt32BE(20)];
  }

  /** The production composition, with a folder picker answering `folder`. */
  function exportingInto(
    folder: string | null,
    checkTarget: CopySource['checkTarget'] = (target, source) => sizedService.checkCopyTarget(target, source),
    reads: Partial<typeof LOCAL_READS> = {},
  ): DocumentCommands {
    return new DocumentCommands({
      ...LOCAL_READS,
      ...reads,
      documents: sizedService,
      bus: bus(),
      engine: sizedEngine(),
      // THE REAL WRITE PATH, for the form export's reason: what this claims is
      // that files land, and an injected surface cannot say so.
      save: {
        provenance: ledger(),
        deps: {
          checkWriteTarget: (id) => service.checkWriteTarget(id),
          surface: nodeFileSurface,
          names: (target) => siblingNames(target, 1),
          wait: () => Promise.resolve(),
        },
        flush: () => Promise.reject(new Error('an image export does not flush the document')),
        deliver: () => Promise.reject(new Error('an image export does not flush the document')),
        stage: () => Promise.reject(new Error('an image export does not flush the document')),
      },
      copy: {
        pick: () => Promise.reject(new Error('an image export picks a folder, not a file')),
        checkTarget,
      },
      directory: () => Promise.resolve(folder),
    });
  }

  it('writes the named pages as JPEGs, named by page, and nothing else', async () => {
    const folder = mkdtempSync(join(directory, 'images-'));

    const outcome = await exportingInto(folder).exportPageImages(sizedDoc, {
      pages: [0, 2],
      format: 'jpeg',
      dpi: 72,
      quality: 80,
    }, WORK);

    // THE FOLDER THE PERSON CHOSE is what a toast's Show in folder opens, not a file in it.
    expect(outcome).toEqual({ kind: 'split', files: 2, destination: folder });
    const first = readFileSync(join(folder, 'sized 1.jpg'));
    const third = readFileSync(join(folder, 'sized 3.jpg'));
    expect([...first.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    expect([...third.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    // THE PAGE NOT ASKED FOR IS NOT WRITTEN, which is what separates this from
    // an export that ignored the list and wrote every page.
    expect(existsSync(join(folder, 'sized 2.jpg'))).toBe(false);
  });

  it('counts the pages it has drawn while it works, one at a time, of all it was asked for (EEEEEEEE-10)', async () => {
    const folder = mkdtempSync(join(directory, 'images-'));
    const seen: unknown[] = [];
    const held: { commands?: DocumentCommands } = {};
    // EACH DRAW READS THE PROGRESS FIRST, as the renderer's poll would at that moment.
    const commands = exportingInto(folder, undefined, {
      pageImage: (id, sessions, request) => {
        seen.push(held.commands?.workProgress(WORK));
        return localPageImage(id, sessions, request);
      },
    });
    held.commands = commands;
    await commands.exportPageImages(sizedDoc, { pages: [0, 1, 2], format: 'png', dpi: 72, quality: 90 }, WORK);
    // CONTROL: before the first page none is drawn, so the count is the export's own and not a constant.
    expect(seen).toStrictEqual([0, 1, 2].map((done) => ({ kind: 'running', done, total: 3, stoppable: false })));
  });

  it('puts EACH page in the file named for it', async () => {
    const folder = mkdtempSync(join(directory, 'images-'));

    await exportingInto(folder).exportPageImages(sizedDoc, {
      pages: [0, 2],
      format: 'png',
      dpi: 72,
      quality: 90,
    }, WORK);

    // Page 1 is 100×100 and page 3 is 400×500. A main that rasterised one page
    // for every name writes two images of the same size.
    expect(pngSize(join(folder, 'sized 1.png'))).toEqual([...SIZES[0]]);
    expect(pngSize(join(folder, 'sized 3.png'))).toEqual([...SIZES[2]]);
  });

  it('writes a PNG at the DPI asked for', async () => {
    const folder = mkdtempSync(join(directory, 'images-'));

    await exportingInto(folder).exportPageImages(sizedDoc, {
      pages: [1],
      format: 'png',
      dpi: 144,
      quality: 90,
    }, WORK);

    // 200×300 points at 144 dpi is scale 2. A DPI that went nowhere answers 200×300.
    expect(pngSize(join(folder, 'sized 2.png'))).toEqual([400, 600]);
  });

  it('CONTROL: a dismissed folder picker writes nothing and reaches no page', async () => {
    const commands = new DocumentCommands({
      ...LOCAL_READS,
      documents: sizedService,
      bus: bus(),
      engine: sizedEngine(),
      pageImage: () => Promise.reject(new Error('a dismissed picker must not rasterise')),
      directory: () => Promise.resolve(null),
    });

    expect(
      await commands.exportPageImages(sizedDoc, { pages: [0], format: 'png', dpi: 72, quality: 90 }, WORK),
    ).toBeUndefined();
  });

  it('refuses a contested name before the FIRST page is written', async () => {
    const folder = mkdtempSync(join(directory, 'images-'));
    const contested = join(folder, 'sized 2.png');

    const outcome = await exportingInto(folder, (target) =>
      Promise.resolve(
        target === contested
          ? { kind: 'contested' as const, others: [asDocId('other')] }
          : { kind: 'writable' as const },
      ),
    ).exportPageImages(sizedDoc, { pages: [0, 1], format: 'png', dpi: 72, quality: 90 }, WORK);

    expect(outcome?.kind).toBe('refused');
    // PAGE 1's NAME WAS FREE and it is still not written: every name is checked
    // before anything lands, so a refusal leaves no partial export behind.
    expect(existsSync(join(folder, 'sized 1.png'))).toBe(false);
  });
});

describe('exportText — the document’s words, streamed one page at a time', () => {
  /** Two pages, each carrying words nothing else in the file has. */
  let textService: DocumentService;
  let textDoc: DocId;
  let textSession: MupdfSession;

  beforeAll(async () => {
    const document = await PDFDocument.create();
    const font = await document.embedFont(StandardFonts.Helvetica);
    document.addPage([300, 200]).drawText('first page words', { x: 20, y: 150, size: 12, font });
    document.addPage([300, 200]).drawText('second page words', { x: 20, y: 150, size: 12, font });
    const bytes = await document.save();
    const path = join(directory, 'words.pdf');
    writeFileSync(path, bytes);
    const registry = new CapabilityRegistry();
    textService = new DocumentService(registry, { documentBytesCeiling: AMPLE_CEILING, checkpointDirectory: CHECKPOINTS });
    const outcome = await textService.open(registry.mint(path));
    if (outcome.kind !== 'opened') throw new Error(`Fixture did not open: ${outcome.kind}`);
    textDoc = outcome.docId;
    textSession = await mupdfWriter.open(bytes);
  });

  /** @param unlockedWith a password the document was unlocked with, as `document.unlock` holds it (ADR-0171) */
  function textEngine(unlockedWith?: string): EngineSessions {
    const held = new EngineSessions();
    if (unlockedWith === undefined) {
      held.hold(textDoc, { mupdf: textSession });
      return held;
    }
    held.begin(textDoc);
    held.markLocked(textDoc, 'needs-password');
    held.unlock(textDoc, { mupdf: textSession }, unlockedWith);
    return held;
  }

  /**
   * The production composition with the real write path, and a page-text read that
   * COUNTS its calls — which is what lets a case see the order of reads and writes.
   */
  function exportingTo(
    destination: string | null,
    options: {
      readonly checkTarget?: CopySource['checkTarget'];
      readonly surface?: typeof nodeFileSurface;
      readonly layoutText?: LayoutTextSource | null;
      readonly flush?: () => Promise<Uint8Array>;
      readonly picked?: string[];
      readonly print?: PrintDestination | null;
      readonly share?: ShareDestination | null;
      readonly images?: PageImageRequest[];
      /** The page set each Word export handed the host (ADR-0161). */
      readonly wordPages?: PageSet[];
      readonly pdfa?: PdfaSource | null;
      /** Text to curves' converter and census (ADR-0282); absent, neither is there. */
      readonly curves?: CurvesSource | null;
      readonly countKept?: KeptCounter | null;
      /** Where each name the copy picker was offered is recorded. */
      readonly copyNames?: string[];
      readonly optimizer?: OptimizeSource | null;
      /** The password the document was unlocked with; absent, it opened with none. */
      readonly unlockedWith?: string;
      /** The barcodes a page reads, in place of none; and where the contact picker answers (null cancels). */
      readonly barcodes?: readonly FoundBarcode[];
      readonly contactTo?: string | null;
      /** Where the copy picker answers; absent, it refuses, for an export that uses its own. */
      readonly copyTo?: string | null;
      /** A page's structure nodes in place of the real read; absent, the real read. */
      readonly structure?: (page: number) => PageStructure['nodes'];
      /** The editable PowerPoint export's reads (ADR-0210); absent, the engine is not there. */
      readonly presentation?: DocumentPresentationReader;
    } = {},
  ): { readonly commands: DocumentCommands; readonly reads: number[]; readonly words: WordMode[] } {
    const reads: number[] = [];
    const words: WordMode[] = [];
    const commands = new DocumentCommands({
      ...LOCAL_READS,
      documents: textService,
      bus: bus(),
      engine: textEngine(options.unlockedWith),
      print: options.print ?? null,
      share: options.share ?? null,
      pdfa: options.pdfa ?? null,
      curves: options.curves ?? null,
      countKept: options.countKept ?? null,
      optimizer: options.optimizer ?? null,
      ...(options.barcodes === undefined
        ? {}
        : {
            barcodes: () => Promise.resolve({ barcodes: options.barcodes ?? [], truncated: false }),
            pickContact: (name: string) => {
              options.picked?.push(name);
              return Promise.resolve(options.contactTo ?? null);
            },
          }),
      ...(options.presentation === undefined ? {} : { presentation: options.presentation }),
      ...(options.structure === undefined
        ? {}
        : {
            pageStructure: (_id: DocId, _sessions: unknown, page: number) =>
              Promise.resolve({ nodes: options.structure?.(page) ?? [], untaggedLines: 0, images: 0 }),
          }),
      pageImage: async (id, sessions, request) => {
        options.images?.push(request);
        return await LOCAL_READS.pageImage(id, sessions, request);
      },
      pageText: async (id, sessions, page) => {
        reads.push(page);
        return await LOCAL_READS.pageText(id, sessions, page);
      },
      word: async (id, sessions, mode, pages) => {
        words.push(mode);
        options.wordPages?.push(pages);
        return await LOCAL_READS.word(id, sessions, mode, pages);
      },
      save: {
        provenance: ledger(),
        deps: {
          checkWriteTarget: (id) => textService.checkWriteTarget(id),
          surface: options.surface ?? nodeFileSurface,
          names: (target) => siblingNames(target, 1),
          wait: () => Promise.resolve(),
        },
        flush:
          options.flush ?? (() => Promise.reject(new Error('a plain text export does not flush the document'))),
        // THE SAME BYTES as a file a person keeps (ADR-0287): this harness's document carries no placed marks.
        deliver:
          options.flush ?? (() => Promise.reject(new Error('a plain text export does not flush the document'))),
        stage: stagingFrom(
          options.flush ?? (() => Promise.reject(new Error('a plain text export does not flush the document'))),
        ),
      },
      copy: {
        pick:
          options.copyTo === undefined
            ? () => Promise.reject(new Error('a text export uses its own picker'))
            : (name) => {
                options.copyNames?.push(name);
                return Promise.resolve(options.copyTo ?? null);
              },
        checkTarget: options.checkTarget ?? ((target, source) => textService.checkCopyTarget(target, source)),
      },
      pickText: (name) => {
        options.picked?.push(name);
        return Promise.resolve(destination);
      },
      layoutText: options.layoutText ?? null,
      pickOffice: (name) => {
        options.picked?.push(name);
        return Promise.resolve(destination);
      },
    });
    return { commands, reads, words };
  }

  it('writes every page’s text, in order, with a form feed between pages', async () => {
    const destination = join(mkdtempSync(join(directory, 'text-')), 'words.txt');
    const { commands, reads } = exportingTo(destination);

    const outcome = await commands.exportText(textDoc, 'plain', TWO_PAGES, WORK);

    const written = readFileSync(destination, 'utf8');
    expect(outcome).toEqual({ kind: 'copied', bytes: Buffer.byteLength(written, 'utf8'), destination });
    expect(written).toBe('first page words\fsecond page words');
    expect(reads).toEqual([0, 1]);
  });

  describe('saveBarcodeContact — a contact card a barcode carries, written as a .vcf', () => {
    const CARD = 'BEGIN:VCARD\nVERSION:3.0\nFN:Ada Lovelace\nNOTE:kept\nEND:VCARD';
    const BOX = { x0: 1, y0: 2, x1: 3, y1: 4 };
    const found = [
      { format: 'QRCode', text: 'https://example.com', box: BOX },
      { format: 'QRCode', text: CARD, box: BOX },
      { format: 'QRCode', text: 'BEGIN:VCARD\nFN:cut short', box: BOX },
    ];

    it('writes the card read from the document, with CRLF line ends, and suggests a name of its own', async () => {
      const destination = join(mkdtempSync(join(directory, 'vcf-')), 'ada.vcf');
      const picked: string[] = [];
      const { commands } = exportingTo(null, { barcodes: found, contactTo: destination, picked });
      const { version } = await commands.pageBarcodes(textDoc, 0);

      const outcome = await commands.saveBarcodeContact(textDoc, version, 0, 1);

      expect(outcome).toEqual({ kind: 'copied', bytes: Buffer.byteLength(readFileSync(destination, 'utf8'), 'utf8'), destination });
      expect(readFileSync(destination, 'utf8')).toBe(`${CARD.split('\n').join('\r\n')}\r\n`);
      expect(picked).toStrictEqual(['words.pdf']);
    });

    it('says what is wrong BEFORE any dialog: a link is not a contact, a cut card is not whole, a missing one is not there, an old version is stale', async () => {
      const picked: string[] = [];
      const { commands } = exportingTo(null, { barcodes: found, contactTo: 'never-written.vcf', picked });
      const { version } = await commands.pageBarcodes(textDoc, 0);

      expect(await commands.saveBarcodeContact(textDoc, version, 0, 0)).toStrictEqual({ kind: 'not-a-contact' });
      expect(await commands.saveBarcodeContact(textDoc, version, 0, 2)).toStrictEqual({ kind: 'not-a-contact' });
      expect(await commands.saveBarcodeContact(textDoc, version, 0, 9)).toStrictEqual({ kind: 'no-such-barcode' });
      expect(await commands.saveBarcodeContact(textDoc, asDocVersion(Number(version) + 1), 0, 1)).toStrictEqual({ kind: 'stale' });
      // THE DECISION IS THE DIALOG NOT OPENING: a refusal that opened it would still write nothing, and ask for a name first.
      expect(picked).toStrictEqual([]);
    });

    it('a cancelled dialog writes nothing and answers undefined', async () => {
      const { commands } = exportingTo(null, { barcodes: found, contactTo: null });
      const { version } = await commands.pageBarcodes(textDoc, 0);
      expect(await commands.saveBarcodeContact(textDoc, version, 0, 1)).toBeUndefined();
    });
  });

  it('STREAMS: each page reaches the file before the next page is read (ADR-0035)', async () => {
    // The decision is the ORDER of reads and writes, and the end state cannot show
    // it: an export that read every page first writes the identical file. So the
    // surface records how many pages had been read when each chunk arrived.
    const readsAtChunk: number[] = [];
    let reads: number[] = [];
    const destination = join(mkdtempSync(join(directory, 'text-')), 'words.txt');
    const built = exportingTo(destination, {
      surface: {
        ...nodeFileSurface,
        writeStream: async (path, chunks) => {
          const parts: Uint8Array[] = [];
          for await (const chunk of chunks) {
            readsAtChunk.push(reads.length);
            parts.push(chunk);
          }
          await nodeFileSurface.write(path, Buffer.concat(parts));
        },
      },
    });
    reads = built.reads;

    await built.commands.exportText(textDoc, 'plain', TWO_PAGES, WORK);

    // Chunk 1 arrived after ONE read and chunk 2 after TWO. Reading everything
    // first answers [2, 2].
    expect(readsAtChunk).toEqual([1, 2]);
  });

  it('CONTROL: a dismissed picker returns nothing and reads no page', async () => {
    const { commands, reads } = exportingTo(null);

    expect(await commands.exportText(textDoc, 'plain', TWO_PAGES, WORK)).toBeUndefined();
    expect(reads).toEqual([]);
  });

  it('refuses a contested destination before reading a single page', async () => {
    const destination = join(mkdtempSync(join(directory, 'text-')), 'words.txt');
    const { commands, reads } = exportingTo(destination, {
      checkTarget: () =>
        Promise.resolve({ kind: 'contested' as const, others: [asDocId('other')] }),
    });

    expect((await commands.exportText(textDoc, 'plain', TWO_PAGES, WORK))?.kind).toBe('refused');
    // THE DECISION, not the end state: no file either way, but a refusal that came
    // after extracting the document would still have read both pages.
    expect(reads).toEqual([]);
    expect(existsSync(destination)).toBe(false);
  });

  describe('as a Word file (ADR-0072)', () => {
    it('places the package the engine composed, holding every page’s text in order — and main reads no page', async () => {
      const destination = join(mkdtempSync(join(directory, 'word-')), 'words.docx');
      const { commands, reads, words } = exportingTo(destination);

      const outcome = await commands.exportWord(textDoc, 'text', TWO_PAGES, WORK);

      expect(outcome?.kind).toBe('copied');
      const files = unzipSync(readFileSync(destination));
      const xml = strFromU8(files['word/document.xml'] ?? new Uint8Array());
      // Both pages' words, the first before the second, with one page break
      // between — the same reading the plain export makes, encoded differently.
      expect(xml.indexOf('first page words')).toBeGreaterThan(0);
      expect(xml.indexOf('second page words')).toBeGreaterThan(xml.indexOf('first page words'));
      expect(xml.match(/<w:br w:type="page"\/>/gu)).toHaveLength(1);
      // THE ROUTE (ADR-0072's amendment of 2026-10-01): the package came from the engine's part, asked once in the
      // person's mode, and main read no page's text of its own.
      expect(words).toEqual(['text']);
      expect(reads).toEqual([]);
      expect(outcome).toEqual({ kind: 'copied', bytes: readFileSync(destination).byteLength, destination });
      // THE CHOSEN FILE BEGAN THE WORK (ADR-0234), with no Cancel, and it runs until its handler finishes the name.
      expect(commands.workProgress(WORK)).toStrictEqual({ kind: 'running', done: 0, total: 0, stoppable: false });
    });

    it('CONTROL: a dismissed picker returns nothing and composes nothing', async () => {
      const { commands, reads, words } = exportingTo(null);

      expect(await commands.exportWord(textDoc, 'layout', TWO_PAGES, WORK)).toBeUndefined();
      expect(reads).toEqual([]);
      expect(words).toEqual([]);
      // NO WORK WAS BEGUN (ADR-0234): a dismissed picker shows no notice, against the case above, whose chosen file did.
      expect(commands.workProgress(WORK)).toStrictEqual({ kind: 'idle' });
    });

    it('refuses a contested destination BEFORE the engine composes anything', async () => {
      const destination = join(mkdtempSync(join(directory, 'word-')), 'words.docx');
      const { commands, words } = exportingTo(destination, {
        checkTarget: () => Promise.resolve({ kind: 'contested' as const, others: [asDocId('other')] }),
      });

      expect((await commands.exportWord(textDoc, 'rich', TWO_PAGES, WORK))?.kind).toBe('refused');
      // The decision, not the end state: a refusal after composing leaves no file either.
      expect(words).toEqual([]);
      expect(existsSync(destination)).toBe(false);
    });
  });

  describe('as a PowerPoint deck (ADR-0072, ADR-0210)', () => {
    /** The content one page of the editable deck reads: a line of text, with the words the fixture's page says. */
    function pageContent(text: string): PageContent {
      return {
        frame: { crop: { x0: 0, y0: 0, x1: 612, y1: 792 }, rotation: 0 },
        runs: [
          {
            index: 0,
            last: 0,
            text,
            left: 72,
            right: 300,
            bottom: 700,
            top: 712,
            invisible: false,
            turn: null,
            style: { size: 12, colour: { r: 0, g: 0, b: 0 }, font: 'Helvetica', serif: false, mono: false, italic: false, bold: false, orientation: 'upright' as const },
          },
        ],
        images: [],
        paths: [],
        opaque: [],
        unaddressable: 0,
        truncated: false,
      };
    }

    const sentences = ['first page words', 'second page words'];

    it('EDITABLE: a text box per page, the words as the page states them, and no page picture read at all', async () => {
      const destination = join(mkdtempSync(join(directory, 'deck-')), 'editable.pptx');
      const images: PageImageRequest[] = [];
      const asked: number[] = [];
      const { commands } = exportingTo(destination, {
        images,
        presentation: {
          content: (_id, _sessions, page) => {
            asked.push(page);
            return Promise.resolve(pageContent(sentences[page] ?? ''));
          },
          render: () => Promise.reject(new Error('nothing here needs a render')),
        },
      });

      const outcome = await commands.exportPowerPoint(textDoc, TWO_PAGES, 'editable', WORK);

      expect(outcome).toMatchObject({ kind: 'copied', fellBack: [] });
      const files = unzipSync(readFileSync(destination));
      const first = strFromU8(files['ppt/slides/slide1.xml'] ?? new Uint8Array());
      const second = strFromU8(files['ppt/slides/slide2.xml'] ?? new Uint8Array());
      expect(first).toContain('<a:t>first page words</a:t>');
      expect(second).toContain('<a:t>second page words</a:t>');
      // EVERY SLIDE IS ITS OWN PAGE'S: the read was asked for each page, in order.
      expect(asked).toStrictEqual([0, 1]);
      // CONTROL against Exact look below: editable pages made no picture, so no page was rasterised.
      expect(images).toStrictEqual([]);
      expect(Object.keys(files).filter((name) => name.startsWith('ppt/media/'))).toStrictEqual([]);
    });

    it('EDITABLE: a page the engine will not read is that page’s picture, NAMED in the answer, and the other page stays editable', async () => {
      const destination = join(mkdtempSync(join(directory, 'deck-')), 'mixed.pptx');
      const images: PageImageRequest[] = [];
      const { commands } = exportingTo(destination, {
        images,
        presentation: {
          content: (_id, _sessions, page) =>
            page === 1 ? Promise.reject(new Error('PDFium refused the page')) : Promise.resolve(pageContent('first page words')),
          render: () => Promise.reject(new Error('nothing here needs a render')),
        },
      });

      const outcome = await commands.exportPowerPoint(textDoc, TWO_PAGES, 'editable', WORK);

      expect(outcome).toMatchObject({ kind: 'copied', fellBack: [2] });
      const files = unzipSync(readFileSync(destination));
      expect(strFromU8(files['ppt/slides/slide1.xml'] ?? new Uint8Array())).toContain('<a:t>first page words</a:t>');
      // The second slide is Exact look's: a picture of page index 1, and no text box.
      expect(strFromU8(files['ppt/slides/slide2.xml'] ?? new Uint8Array())).not.toContain('<a:t>');
      expect(images.map((request) => request.page)).toStrictEqual([1]);
      expect(Object.keys(files).filter((name) => name.startsWith('ppt/media/'))).toHaveLength(1);
    });

    it('EXACT LOOK reads nothing of the editable engine and reports no page fell back — today’s export, unchanged', async () => {
      const destination = join(mkdtempSync(join(directory, 'deck-')), 'exact.pptx');
      const { commands } = exportingTo(destination, {
        presentation: {
          content: () => Promise.reject(new Error('Exact look must not read page content')),
          render: () => Promise.reject(new Error('Exact look must not render without text')),
        },
      });

      const outcome = await commands.exportPowerPoint(textDoc, TWO_PAGES, 'exact', WORK);

      expect(outcome).toMatchObject({ kind: 'copied', fellBack: [] });
      const files = unzipSync(readFileSync(destination));
      expect(strFromU8(files['[Content_Types].xml'] ?? new Uint8Array())).not.toContain('jpeg');
      expect(strFromU8(files['ppt/slides/slide1.xml'] ?? new Uint8Array())).not.toContain('<a:t>');
    });

    it('writes a slide per page, each picture from the page-image read for THAT page', async () => {
      const destination = join(mkdtempSync(join(directory, 'deck-')), 'deck.pptx');
      const { commands } = exportingTo(destination);

      const outcome = await commands.exportPowerPoint(textDoc, TWO_PAGES, 'exact', WORK);

      expect(outcome?.kind).toBe('copied');
      const files = unzipSync(readFileSync(destination));
      // The fixture's two pages rasterised by the real engine: two PNGs, and
      // different ones, since the pages carry different words.
      const first = files['ppt/media/image1.png'];
      const second = files['ppt/media/image2.png'];
      expect(first?.subarray(1, 4)).toStrictEqual(Uint8Array.of(0x50, 0x4e, 0x47));
      expect(second?.subarray(1, 4)).toStrictEqual(Uint8Array.of(0x50, 0x4e, 0x47));
      expect(Buffer.from(first ?? []).equals(Buffer.from(second ?? []))).toBe(false);
      expect(files['ppt/media/image3.png']).toBeUndefined();
    });
  });

  describe('the CHOSEN PAGES only (ADR-0161)', () => {
    it('plain text reads and writes page 2 alone when page 2 alone is chosen', async () => {
      const destination = join(mkdtempSync(join(directory, 'text-')), 'second.txt');
      const { commands, reads } = exportingTo(destination);

      expect((await commands.exportText(textDoc, 'plain', [1], WORK))?.kind).toBe('copied');
      expect(readFileSync(destination, 'utf8')).toBe('second page words');
      // THE DECISION: page 1 was never read, so it was not merely trimmed after reading the document.
      expect(reads).toEqual([1]);
    });

    it('Word hands the host the set, and the package holds page 2’s words and not page 1’s', async () => {
      const destination = join(mkdtempSync(join(directory, 'word-')), 'second.docx');
      const wordPages: PageSet[] = [];
      const { commands } = exportingTo(destination, { wordPages });

      expect((await commands.exportWord(textDoc, 'text', [1], WORK))?.kind).toBe('copied');
      expect(wordPages).toStrictEqual([[1]]);
      const xml = strFromU8(unzipSync(readFileSync(destination))['word/document.xml'] ?? new Uint8Array());
      expect(xml).toContain('second page words');
      expect(xml).not.toContain('first page words');
    });

    it('PowerPoint writes one slide for one chosen page', async () => {
      const destination = join(mkdtempSync(join(directory, 'deck-')), 'second.pptx');
      const images: PageImageRequest[] = [];
      const { commands } = exportingTo(destination, { images });

      expect((await commands.exportPowerPoint(textDoc, [1], 'exact', WORK))?.kind).toBe('copied');
      const files = unzipSync(readFileSync(destination));
      expect(files['ppt/media/image1.png']).toBeDefined();
      expect(files['ppt/media/image2.png']).toBeUndefined();
      expect(images.map((request) => request.page)).toStrictEqual([1]);
    });

    it('layout text hands the converter the chosen pages', async () => {
      const destination = join(mkdtempSync(join(directory, 'text-')), 'second-layout.txt');
      const asked: (readonly number[] | 'all')[] = [];
      const { commands } = exportingTo(destination, {
        flush: () => Promise.resolve(Uint8Array.of(0x25, 0x50, 0x44, 0x46)),
        layoutText: (_pdf, pages) => {
          asked.push(pages);
          return Promise.resolve(
            (async function* () {
              yield await Promise.resolve(new TextEncoder().encode('page two\f'));
            })(),
          );
        },
      });

      expect((await commands.exportText(textDoc, 'layout', [1], WORK))?.kind).toBe('copied');
      expect(asked).toStrictEqual([[1]]);
    });

    it('a page PAST the document is refused before any file is written', async () => {
      const destination = join(mkdtempSync(join(directory, 'text-')), 'past.txt');
      const { commands, reads } = exportingTo(destination);

      // THE DECISION, not only the end state (audit PPPPPPP-2): the page set is refused by its own rule, by name, and no page
      // is read — a walk that reached page 5 and failed there would also leave no file behind.
      await expect(commands.exportText(textDoc, 'plain', [5], WORK)).rejects.toThrow(/Page 5 is outside this document/u);
      expect(reads).toStrictEqual([]);
      expect(existsSync(destination)).toBe(false);
    });
  });

  describe('with layout (ADR-0071)', () => {
    /** The save's flushed image, distinct from the fixture's own bytes. */
    const FLUSHED = Uint8Array.of(0x25, 0x50, 0x44, 0x46, 0x2d, 0x32);

    it('hands the converter the SAVE’S FLUSH and writes its chunks, reading no page itself', async () => {
      const destination = join(mkdtempSync(join(directory, 'text-')), 'layout.txt');
      const given: Uint8Array[] = [];
      const { commands, reads } = exportingTo(destination, {
        flush: () => Promise.resolve(FLUSHED),
        layoutText: (pdf) => {
          given.push(pdf);
          // Each chunk crosses an await, as a file read's does.
          return Promise.resolve(
            (async function* () {
              for (const part of ['col one      col two\n', '\f']) {
                yield await Promise.resolve(new TextEncoder().encode(part));
              }
            })(),
          );
        },
      });

      const outcome = await commands.exportText(textDoc, 'layout', TWO_PAGES, WORK);

      expect(outcome).toEqual({ kind: 'copied', bytes: 22, destination });
      expect(readFileSync(destination, 'utf8')).toBe('col one      col two\n\f');
      // What the converter read is what a save would write — not the file on disk,
      // and not MuPDF's text: the plain path's page reads never happened.
      expect(given).toEqual([FLUSHED]);
      expect(reads).toEqual([]);
    });

    it('with NO CONVERTER answers unavailable BEFORE the dialog', async () => {
      const picked: string[] = [];
      const { commands } = exportingTo('unused.txt', { layoutText: null, picked });

      expect(await commands.exportText(textDoc, 'layout', TWO_PAGES, WORK)).toEqual({ kind: 'unavailable' });
      expect(picked).toEqual([]);
    });

    it('a converter that FAILED answers failed and writes no file', async () => {
      const destination = join(mkdtempSync(join(directory, 'text-')), 'layout.txt');
      const { commands } = exportingTo(destination, {
        flush: () => Promise.resolve(FLUSHED),
        layoutText: () =>
          Promise.reject(new LayoutTextFailedError({ stage: 'exit-code', code: 1, said: 'Syntax Error' })),
      });

      const outcome = await commands.exportText(textDoc, 'layout', TWO_PAGES, WORK);

      expect(outcome?.kind).toBe('failed');
      expect(existsSync(destination)).toBe(false);
    });

    it('CONTROL: a contested destination never runs the converter', async () => {
      const destination = join(mkdtempSync(join(directory, 'text-')), 'layout.txt');
      let ran = 0;
      const { commands } = exportingTo(destination, {
        checkTarget: () => Promise.resolve({ kind: 'contested' as const, others: [asDocId('other')] }),
        flush: () => Promise.resolve(FLUSHED),
        layoutText: () => {
          ran += 1;
          return Promise.reject(new Error('the converter ran for a contested destination'));
        },
      });

      expect((await commands.exportText(textDoc, 'layout', TWO_PAGES, WORK))?.kind).toBe('refused');
      expect(ran).toBe(0);
    });
  });

  describe('as PDF/A-2b (ADR-0075)', () => {
    /** The save's flushed image, distinct from the fixture's own bytes, so the case sees which bytes reached the converter. */
    const FLUSHED = Uint8Array.of(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37);

    function converter(answer: 'converted' | 'failed' | 'undeclared'): {
      readonly source: PdfaSource;
      readonly given: { pdf: Uint8Array; level: number; opensWith: unknown }[];
    } {
      const given: { pdf: Uint8Array; level: number; opensWith: unknown }[] = [];
      return {
        given,
        source: (pdf, level, opensWith) => {
          given.push({ pdf, level, opensWith });
          if (answer === 'failed') return Promise.reject(new PdfaFailedError({ stage: 'reverted', said: 'reverting to normal PDF output' }));
          return Promise.resolve({
            leftOut: [{ page: 0, kind: 'comment-popup', count: 1 }],
            leftOutMore: 4,
            otherLeftOut: 2,
            output: (async function* () {
              yield await Promise.resolve(new TextEncoder().encode('%PDF-1.7 as PDF/A'));
              // THE DECLARATIONS CHECK fails at the end of the stream, after bytes were written to the temporary file.
              if (answer === 'undeclared') throw new PdfaFailedError({ stage: 'undeclared', missing: 'no /OutputIntents' });
            })(),
          });
        },
      };
    }

    it('hands the converter the SAVE’S FLUSH and the LEVEL chosen, writes what it produced, and names what it left out', async () => {
      const destination = join(mkdtempSync(join(directory, 'pdfa-')), 'archive.pdf');
      const { source, given } = converter('converted');
      const { commands, reads } = exportingTo(null, { pdfa: source, flush: () => Promise.resolve(FLUSHED), copyTo: destination });

      // LEVEL 3, not the default, so a handler that dropped the person's choice is seen.
      const outcome = await commands.exportPdfa(textDoc, 3, WORK);

      expect(outcome).toStrictEqual({
        kind: 'copied',
        bytes: 17,
        leftOut: [{ page: 0, kind: 'comment-popup', count: 1 }],
        leftOutMore: 4,
        otherLeftOut: 2,
        // THE REAL STRUCTURE READ on this untagged fixture: nothing to lose, nothing said.
        tagsDropped: false,
        destination,
      });
      expect(readFileSync(destination, 'latin1')).toBe('%PDF-1.7 as PDF/A');
      expect(given).toStrictEqual([{ pdf: FLUSHED, level: 3, opensWith: undefined }]);
      expect(reads).toStrictEqual([]);
    });

    it('writes NO file when the output does not declare what was asked, though bytes had streamed (control: declared)', async () => {
      const destination = join(mkdtempSync(join(directory, 'pdfa-')), 'undeclared.pdf');
      const { commands } = exportingTo(null, { pdfa: converter('undeclared').source, flush: () => Promise.resolve(FLUSHED), copyTo: destination });

      expect(await commands.exportPdfa(textDoc, 2, WORK)).toStrictEqual({ kind: 'failed' });
      expect(existsSync(destination)).toBe(false);
      expect(readdirSync(dirname(destination))).toStrictEqual([]);
    });

    it('says the TAGS were dropped when any page carries structure, which Ghostscript never prints', async () => {
      const destination = join(mkdtempSync(join(directory, 'pdfa-')), 'tagged.pdf');
      const { source } = converter('converted');
      const asked: number[] = [];
      const { commands } = exportingTo(null, {
        pdfa: source,
        flush: () => Promise.resolve(FLUSHED),
        copyTo: destination,
        // PAGE 2 TAGGED, page 1 not: a check of the first page alone is red here.
        structure: (page) => {
          asked.push(page);
          return page === 1 ? [{ role: 'P', raw: 'P', depth: 0, lines: 1, box: null }] : [];
        },
      });

      const outcome = await commands.exportPdfa(textDoc, 2, WORK);

      expect(outcome?.kind === 'copied' && outcome.tagsDropped).toBe(true);
      expect(asked).toStrictEqual([0, 1]);
    });

    it('answers FAILED and writes no file when the conversion produced no PDF/A', async () => {
      const destination = join(mkdtempSync(join(directory, 'pdfa-')), 'archive.pdf');
      const { source } = converter('failed');
      const { commands } = exportingTo(null, { pdfa: source, flush: () => Promise.resolve(FLUSHED), copyTo: destination });

      expect(await commands.exportPdfa(textDoc, 2, WORK)).toStrictEqual({ kind: 'failed' });
      expect(existsSync(destination)).toBe(false);
    });

    it('CONTROL: answers UNAVAILABLE before any dialog where no converter is provisioned', async () => {
      const { commands } = exportingTo(null, { pdfa: null });
      expect(await commands.exportPdfa(textDoc, 2, WORK)).toStrictEqual({ kind: 'unavailable' });
    });
  });

  describe('text to curves (ADR-0282)', () => {
    const FLUSHED = new TextEncoder().encode('%PDF-1.7 the document');
    const COPY = '%PDF-1.7 every letter a shape';
    const NONE = { pages: 2, marks: 0, links: 0, 'link-targets': 0, bookmarks: 0, attachments: 0, layers: 0, fields: 0, tags: 0, title: 0 };

    /** A converter answering `before` as its census and writing {@link COPY}, recording what it was handed. */
    function converter(before: CountedKept | null): { readonly source: CurvesSource; readonly given: Uint8Array[] } {
      const given: Uint8Array[] = [];
      return {
        given,
        source: (pdf) => {
          given.push(pdf);
          return Promise.resolve({
            before,
            output: (async function* () {
              yield await Promise.resolve(new TextEncoder().encode(COPY));
            })(),
          });
        },
      };
    }

    /** A census of the written copy answering `after`, recording which file it was handed. */
    function census(after: CountedKept | 'unreadable'): { readonly count: KeptCounter; readonly files: string[] } {
      const files: string[] = [];
      return {
        files,
        count: (source) => {
          if ('file' in source) files.push(source.file);
          if (after === 'unreadable') return Promise.resolve({ kind: 'unreadable' });
          return Promise.resolve({ kind: 'counted', census: after, path: null, discard: () => Promise.resolve() });
        },
      };
    }

    const fileDigest = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex');

    it('writes the copy where the person picked, offered as "(curves)", and the document’s own file is untouched', async () => {
      const original = join(directory, 'words.pdf');
      const digest = fileDigest(original);
      const destination = join(mkdtempSync(join(directory, 'curves-')), 'words (curves).pdf');
      const names: string[] = [];
      const { source, given } = converter({ kept: NONE, fonts: 1 });
      const { commands } = exportingTo(null, {
        curves: source,
        countKept: census({ kept: NONE, fonts: 0 }).count,
        flush: () => Promise.resolve(FLUSHED),
        copyTo: destination,
        copyNames: names,
      });

      const outcome = await commands.convertTextToCurves(textDoc, WORK);

      expect(outcome).toStrictEqual({ kind: 'copied', bytes: COPY.length, before: FLUSHED.length, lost: [], compared: true, fontsLeft: 0, destination });
      expect(readFileSync(destination, 'latin1')).toBe(COPY);
      expect(names).toStrictEqual(['words (curves).pdf']);
      expect(given).toStrictEqual([FLUSHED]);
      expect(fileDigest(original)).toBe(digest);
    });

    it('REFUSES the document’s own file as the destination, and writes nothing there (control: the case above)', async () => {
      const original = join(directory, 'words.pdf');
      const digest = fileDigest(original);
      const { source, given } = converter({ kept: NONE, fonts: 1 });
      const { commands } = exportingTo(null, { curves: source, countKept: census({ kept: NONE, fonts: 0 }).count, flush: () => Promise.resolve(FLUSHED), copyTo: original });

      const outcome = await commands.convertTextToCurves(textDoc, WORK);

      // ONTO ITS SOURCE, never `refused` with the document itself counted as another (the owner, 2026-11-10): this case
      // read `{ kind: 'refused', others: [textDoc] }` until then, which is the wrong sentence written down as the answer.
      expect(outcome).toStrictEqual({ kind: 'onto-source' });
      // REFUSED BEFORE THE CONVERTER RAN: the check reads the destination first.
      expect(given).toStrictEqual([]);
      expect(fileDigest(original)).toBe(digest);
    });

    it('names every count that fell, a form’s fields among them, read from the FILE it wrote', async () => {
      const destination = join(mkdtempSync(join(directory, 'curves-')), 'form.pdf');
      const before = { kept: { ...NONE, fields: 3, tags: 7, links: 2, 'link-targets': 2 }, fonts: 5 };
      const after = census({ kept: { ...NONE, links: 2, 'link-targets': 2 }, fonts: 0 });
      const { commands } = exportingTo(null, { curves: converter(before).source, countKept: after.count, flush: () => Promise.resolve(FLUSHED), copyTo: destination });

      const outcome = await commands.convertTextToCurves(textDoc, WORK);

      expect(outcome?.kind === 'copied' && outcome.lost).toStrictEqual([
        { kind: 'fields', before: 3, after: 0 },
        { kind: 'tags', before: 7, after: 0 },
      ]);
      expect(after.files).toStrictEqual([destination]);
    });

    it('says the converter left fonts, where the copy still has some', async () => {
      const destination = join(mkdtempSync(join(directory, 'curves-')), 'fonts.pdf');
      const { commands } = exportingTo(null, {
        curves: converter({ kept: NONE, fonts: 3 }).source,
        countKept: census({ kept: NONE, fonts: 2 }).count,
        flush: () => Promise.resolve(FLUSHED),
        copyTo: destination,
      });
      const outcome = await commands.convertTextToCurves(textDoc, WORK);
      expect(outcome?.kind === 'copied' && outcome.fontsLeft).toBe(2);
    });

    it('CONTROL: a copy that could not be counted is UNCOMPARED, never reported as having lost nothing', async () => {
      for (const [before, after] of [
        [null, census({ kept: NONE, fonts: 0 }).count],
        [{ kept: { ...NONE, fields: 3 }, fonts: 1 }, census('unreadable').count],
        [{ kept: { ...NONE, fields: 3 }, fonts: 1 }, null],
      ] as const) {
        const destination = join(mkdtempSync(join(directory, 'curves-')), 'uncounted.pdf');
        const { commands } = exportingTo(null, { curves: converter(before).source, countKept: after, flush: () => Promise.resolve(FLUSHED), copyTo: destination });
        const outcome = await commands.convertTextToCurves(textDoc, WORK);
        expect(outcome?.kind === 'copied' && { lost: outcome.lost, compared: outcome.compared }).toStrictEqual({ lost: [], compared: false });
      }
    });

    it('answers FAILED and writes no file when the converter made no copy', async () => {
      const destination = join(mkdtempSync(join(directory, 'curves-')), 'failed.pdf');
      const failing: CurvesSource = () => Promise.reject(new CurvesFailedError({ stage: 'no-output', said: null }));
      const { commands } = exportingTo(null, { curves: failing, flush: () => Promise.resolve(FLUSHED), copyTo: destination });
      expect(await commands.convertTextToCurves(textDoc, WORK)).toStrictEqual({ kind: 'failed' });
      expect(existsSync(destination)).toBe(false);
    });

    it('the notice counts the bytes a save would write, and is UNAVAILABLE where either half cannot run', async () => {
      const seen: Uint8Array[] = [];
      const count: KeptCounter = (source) => {
        if ('bytes' in source) seen.push(source.bytes);
        return Promise.resolve({ kind: 'counted', census: { kept: { ...NONE, fields: 4, tags: 9 }, fonts: 1 }, path: null, discard: () => Promise.resolve() });
      };
      const { commands } = exportingTo(null, { curves: converter(null).source, countKept: count, flush: () => Promise.resolve(FLUSHED) });
      expect(await commands.curvesNotice(textDoc, WORK)).toStrictEqual({ kind: 'counted', fields: 4, tags: 9 });
      expect(seen).toStrictEqual([FLUSHED]);

      expect(await exportingTo(null, { curves: null, countKept: count }).commands.curvesNotice(textDoc, WORK)).toStrictEqual({ kind: 'unavailable' });
      expect(await exportingTo(null, { curves: converter(null).source, countKept: null }).commands.curvesNotice(textDoc, WORK)).toStrictEqual({
        kind: 'unavailable',
      });
    });

    it('CONTROL: answers UNAVAILABLE before any dialog where no converter is provisioned', async () => {
      const names: string[] = [];
      const { commands } = exportingTo(null, { curves: null, copyNames: names, copyTo: join(directory, 'never.pdf') });
      expect(await commands.convertTextToCurves(textDoc, WORK)).toStrictEqual({ kind: 'unavailable' });
      expect(names).toStrictEqual([]);
    });
  });

  describe('a smaller copy (ADR-0087, ADR-0298)', () => {
    const FLUSHED = new Uint8Array(1000).fill(0x25);
    const COPY = '%PDF-1.7 smaller';
    const MEDIUM = { kind: 'setting', setting: 'medium' } as const;
    const LOW = { kind: 'setting', setting: 'low' } as const;

    /** A rewriter answering `bytes` (or `bytes` of the step), recording what it was given and every discard. */
    function rewriter(answer: 'optimized' | 'unreadable' | 'unavailable', bytes: number | ((step: number) => number) = COPY.length) {
      const given: { pdf: Uint8Array; step: number }[] = [];
      const passwords: (string | undefined)[] = [];
      let discards = 0;
      const source: OptimizeSource = (pdf, step, opensWith) => {
        given.push({ pdf, step });
        passwords.push(opensWith?.reveal());
        if (answer !== 'optimized') return Promise.resolve({ kind: answer });
        return Promise.resolve({
          kind: 'optimized',
          bytes: typeof bytes === 'number' ? bytes : bytes(step),
          output: (async function* () {
            yield await Promise.resolve(new TextEncoder().encode(COPY));
          })(),
          discard: () => {
            discards += 1;
            return Promise.resolve();
          },
        });
      };
      return { source, given, passwords, discards: () => discards };
    }

    it('hands the rewriter the password the document was unlocked with, measuring and writing (ADR-0171)', async () => {
      const destination = join(mkdtempSync(join(directory, 'optimize-')), 'locked.pdf');
      const { source, passwords } = rewriter('optimized');
      const { commands } = exportingTo(null, {
        optimizer: source,
        flush: () => Promise.resolve(FLUSHED),
        copyTo: destination,
        unlockedWith: 'sample-only-0171',
      });

      await commands.optimizeMeasure(textDoc, MEDIUM);
      await commands.optimize(textDoc, 2, await versionOf(commands));

      // BOTH CALLS, since a copy is rewritten again at the write: either one without it read the pages undecrypted.
      expect(passwords).toStrictEqual(['sample-only-0171', 'sample-only-0171']);
    });

    it('CONTROL: a document no password opened hands the rewriter none', async () => {
      const { source, passwords } = rewriter('optimized', 600);
      const { commands } = exportingTo(null, { optimizer: source, flush: () => Promise.resolve(FLUSHED) });
      await commands.optimizeMeasure(textDoc, MEDIUM);
      expect(passwords).toStrictEqual([undefined]);
    });

    const versionOf = async (commands: DocumentCommands): Promise<DocVersion> =>
      (await commands.pageTables(textDoc, 0)).version;

    it('MEASURES the save’s flush at the setting asked, answers both sizes and the version, and keeps nothing', async () => {
      const { source, given, discards } = rewriter('optimized', 600);
      const { commands } = exportingTo(null, { optimizer: source, flush: () => Promise.resolve(FLUSHED) });

      const measured = await commands.optimizeMeasure(textDoc, MEDIUM);

      expect(measured).toStrictEqual({ kind: 'measured', version: await versionOf(commands), before: 1000, after: 600, step: 2, fits: true });
      // MEDIUM IS ITS STEP OF THE LADDER, 2, rewritten once.
      expect(given).toStrictEqual([{ pdf: FLUSHED, step: 2 }]);
      expect(discards()).toBe(1);
    });

    /** A ladder whose copies weigh 900, 800, 700, 600 and 500 bytes, lightest first. */
    const LADDER_SIZES = (step: number): number => 900 - 100 * step;

    it('meets a SIZE with the lightest step that fits, rewriting no further, keeping nothing', async () => {
      const { source, given, discards } = rewriter('optimized', LADDER_SIZES);
      const { commands } = exportingTo(null, { optimizer: source, flush: () => Promise.resolve(FLUSHED) });

      const measured = await commands.optimizeMeasure(textDoc, { kind: 'size', bytes: 750 });

      expect(measured).toStrictEqual({ kind: 'measured', version: await versionOf(commands), before: 1000, after: 700, step: 2, fits: true });
      expect(given.map((each) => each.step)).toStrictEqual([0, 1, 2]);
      expect(discards()).toBe(3);
    });

    it('a size NOTHING meets answers the smallest copy, not fitting, and is never refused', async () => {
      const { source, given, discards } = rewriter('optimized', LADDER_SIZES);
      const { commands } = exportingTo(null, { optimizer: source, flush: () => Promise.resolve(FLUSHED) });

      const measured = await commands.optimizeMeasure(textDoc, { kind: 'size', bytes: 100 });

      expect(measured).toStrictEqual({ kind: 'measured', version: await versionOf(commands), before: 1000, after: 500, step: 4, fits: false });
      expect(given.map((each) => each.step)).toStrictEqual([0, 1, 2, 3, 4]);
      expect(discards()).toBe(5);
    });

    it('WRITES the copy when it is smaller, at the version measured, and discards it after', async () => {
      const destination = join(mkdtempSync(join(directory, 'optimize-')), 'smaller.pdf');
      const { source, discards } = rewriter('optimized');
      const { commands } = exportingTo(null, { optimizer: source, flush: () => Promise.resolve(FLUSHED), copyTo: destination });

      const outcome = await commands.optimize(textDoc, 0,await versionOf(commands));

      expect(outcome).toStrictEqual({ kind: 'copied', bytes: COPY.length, before: 1000, destination });
      expect(readFileSync(destination, 'latin1')).toBe(COPY);
      expect(discards()).toBe(1);
    });

    it('writes NOTHING for a copy that is not smaller, answering both sizes', async () => {
      const destination = join(mkdtempSync(join(directory, 'optimize-')), 'larger.pdf');
      const { source, discards } = rewriter('optimized', 1000);
      const { commands } = exportingTo(null, { optimizer: source, flush: () => Promise.resolve(FLUSHED), copyTo: destination });

      expect(await commands.optimize(textDoc, 0,await versionOf(commands))).toStrictEqual({
        kind: 'not-smaller',
        before: 1000,
        after: 1000,
      });
      expect(existsSync(destination)).toBe(false);
      expect(discards()).toBe(1);
    });

    it('answers CHANGED before any picker, rewriting nothing, for a version the document is not at', async () => {
      const { source, given } = rewriter('optimized');
      // NO `copyTo`: the picker REFUSES, so reaching it fails this case rather than passing it.
      const { commands } = exportingTo(null, { optimizer: source, flush: () => Promise.resolve(FLUSHED) });

      const moved = asDocVersion(Number(await versionOf(commands)) + 1);
      expect(await commands.optimize(textDoc, 0,moved)).toStrictEqual({ kind: 'changed' });
      expect(given).toStrictEqual([]);
    });

    it('discards the copy when the destination is CONTESTED, which answers before the stream opens', async () => {
      const destination = join(mkdtempSync(join(directory, 'optimize-')), 'held.pdf');
      const { source, discards } = rewriter('optimized');
      const { commands } = exportingTo(null, {
        optimizer: source,
        flush: () => Promise.resolve(FLUSHED),
        copyTo: destination,
        checkTarget: () => Promise.resolve({ kind: 'contested', others: [asDocId('other')] }),
      });

      expect((await commands.optimize(textDoc, 0,await versionOf(commands)))?.kind).toBe('refused');
      expect(discards()).toBe(1);
    });

    it('passes on the HOST’S unreadable and unavailable, and answers unavailable itself with no host', async () => {
      for (const answer of ['unreadable', 'unavailable'] as const) {
        const { commands } = exportingTo(null, { optimizer: rewriter(answer).source, flush: () => Promise.resolve(FLUSHED) });
        expect(await commands.optimizeMeasure(textDoc, LOW)).toStrictEqual({ kind: answer });
      }
      const { commands } = exportingTo(null, { optimizer: null });
      expect(await commands.optimizeMeasure(textDoc, LOW)).toStrictEqual({ kind: 'unavailable' });
    });
  });

  describe('printed (ADR-0074)', () => {
    /** A print destination that records what reached it, answering `pages` for the dialog. */
    function recordingPrinter(
      pages: readonly number[] | null,
      refuse: { readonly start?: boolean; readonly page?: boolean } = {},
      printers: number | null = 1,
    ): {
      readonly destination: PrintDestination;
      readonly log: string[];
      readonly drawn: Uint8Array[];
      /** The pages each dialog was told to start on (ADR-0161 Decision 3). */
      readonly starts: (readonly number[])[];
    } {
      const log: string[] = [];
      const drawn: Uint8Array[] = [];
      const starts: (readonly number[])[] = [];
      return {
        log,
        drawn,
        starts,
        destination: {
          printers: () => printers,
          choose: (pageCount, start) => {
            log.push(`dialog for ${String(pageCount)} page(s)`);
            starts.push(start);
            if (pages === null) return null;
            return {
              pages,
              start: (name) => {
                log.push(`start ${name}`);
                if (refuse.start === true) throw new PrintFailedError('the document', 0);
                return {
                  page: (png) => {
                    if (refuse.page === true) throw new PrintFailedError('a page', 0);
                    drawn.push(png);
                    log.push('page');
                  },
                  finish: () => log.push('finish'),
                  abort: () => log.push('abort'),
                };
              },
              release: () => log.push('release'),
            };
          },
        },
      };
    }

    it('tells the system dialog to START on the row’s pages, and prints what the DIALOG answered (ADR-0161)', async () => {
      // THE DIALOG ANSWERS PAGE 1 although the row chose page 2: the person changed it there, and theirs prints.
      const printer = recordingPrinter([0]);
      const images: PageImageRequest[] = [];
      const { commands } = exportingTo(null, { print: printer.destination, images });

      expect(await commands.print(textDoc, 150, [1])).toStrictEqual({ kind: 'printed', pages: 1 });
      expect(printer.starts).toStrictEqual([[1]]);
      expect(images.map((request) => request.page)).toStrictEqual([0]);
    });

    it('rasterises EACH page the dialog chose, in its order, at the DPI asked, and finishes the document', async () => {
      const printer = recordingPrinter([1, 0]);
      const images: PageImageRequest[] = [];
      const { commands } = exportingTo(null, { print: printer.destination, images });

      expect(await commands.print(textDoc, 150, TWO_PAGES)).toStrictEqual({ kind: 'printed', pages: 2 });

      expect(printer.log).toStrictEqual(['dialog for 2 page(s)', 'start words.pdf', 'page', 'page', 'finish', 'release']);
      expect(images).toStrictEqual([
        { page: 1, format: 'png', scale: 150 / 72, quality: 90 },
        { page: 0, format: 'png', scale: 150 / 72, quality: 90 },
      ]);
      // TWO DIFFERENT PICTURES, the second page's first: the pages carry different
      // words, so a print that sent one page twice is red here.
      expect(Buffer.from(printer.drawn[0] ?? []).equals(Buffer.from(printer.drawn[1] ?? []))).toBe(false);
    });

    it('prints nothing and reads no page when the dialog is dismissed', async () => {
      const printer = recordingPrinter(null);
      const images: PageImageRequest[] = [];
      const { commands } = exportingTo(null, { print: printer.destination, images });

      expect(await commands.print(textDoc, 300, TWO_PAGES)).toBeUndefined();
      expect(printer.log).toStrictEqual(['dialog for 2 page(s)']);
      expect(images).toStrictEqual([]);
    });

    it('ABANDONS the document when the printer refuses a page, and releases the printer', async () => {
      const printer = recordingPrinter([0, 1], { page: true });
      const { commands } = exportingTo(null, { print: printer.destination });

      expect(await commands.print(textDoc, 300, TWO_PAGES)).toStrictEqual({ kind: 'failed' });
      expect(printer.log).toStrictEqual(['dialog for 2 page(s)', 'start words.pdf', 'abort', 'release']);
    });

    it('answers FAILED and releases the printer when the document cannot be started', async () => {
      const printer = recordingPrinter([0], { start: true });
      const { commands } = exportingTo(null, { print: printer.destination });

      expect(await commands.print(textDoc, 300, TWO_PAGES)).toStrictEqual({ kind: 'failed' });
      expect(printer.log).toStrictEqual(['dialog for 2 page(s)', 'start words.pdf', 'release']);
    });

    it('answers NO-PRINTER on a computer with none, and never opens the dialog or reads a page (Part 0.5)', async () => {
      const printer = recordingPrinter([0], {}, 0);
      const images: PageImageRequest[] = [];
      const { commands } = exportingTo(null, { print: printer.destination, images });

      expect(await commands.print(textDoc, 300, TWO_PAGES)).toStrictEqual({ kind: 'no-printer' });
      expect(printer.log).toStrictEqual([]);
      expect(images).toStrictEqual([]);
    });

    it('CONTROL: a printer count that could NOT be read opens the dialog, which answers for itself', async () => {
      const printer = recordingPrinter(null, {}, null);
      const { commands } = exportingTo(null, { print: printer.destination });

      expect(await commands.print(textDoc, 300, TWO_PAGES)).toBeUndefined();
      expect(printer.log).toStrictEqual(['dialog for 2 page(s)']);
    });

    it('CONTROL: answers UNAVAILABLE with no print dialog on the platform, reading nothing', async () => {
      const images: PageImageRequest[] = [];
      const { commands } = exportingTo(null, { print: null, images });

      expect(await commands.print(textDoc, 300, TWO_PAGES)).toStrictEqual({ kind: 'unavailable' });
      expect(images).toStrictEqual([]);
    });
  });

  describe('emailed (ADR-0080)', () => {
    /** The save's flush, recognisable: a document whose bytes are exactly these. */
    const FLUSHED = new TextEncoder().encode('%PDF-1.7 the flush\n%%EOF\n');

    function recordingSheet(refuse = false): { readonly destination: ShareDestination; readonly offers: ShareOffer[] } {
      const offers: ShareOffer[] = [];
      return {
        offers,
        destination: {
          offer: (offer) => {
            offers.push(offer);
            return refuse ? Promise.reject(new ShareFailedError('the share sheet', 0x80004005)) : Promise.resolve();
          },
        },
      };
    }

    it('offers the SAVE’S FLUSH, named as the document is, with its name as the title', async () => {
      const sheet = recordingSheet();
      const { commands } = exportingTo(null, { share: sheet.destination, flush: () => Promise.resolve(FLUSHED) });

      expect(await commands.email(textDoc)).toStrictEqual({ kind: 'offered' });
      expect(sheet.offers).toStrictEqual([{ title: 'words', files: [{ fileName: 'words.pdf', bytes: FLUSHED }] }]);
    });

    it('answers FAILED when a step before the sheet refuses', async () => {
      const sheet = recordingSheet(true);
      const { commands } = exportingTo(null, { share: sheet.destination, flush: () => Promise.resolve(FLUSHED) });

      expect(await commands.email(textDoc)).toStrictEqual({ kind: 'failed' });
      expect(sheet.offers).toHaveLength(1);
    });

    it('CONTROL: answers UNAVAILABLE with no sheet on the platform, and takes no bytes', async () => {
      let flushed = 0;
      const { commands } = exportingTo(null, {
        share: null,
        flush: () => {
          flushed += 1;
          return Promise.resolve(FLUSHED);
        },
      });

      expect(await commands.email(textDoc)).toStrictEqual({ kind: 'unavailable' });
      expect(flushed).toBe(0);
    });

    it('a submission’s FILE is offered as itself, under the document’s title, and takes none of the document’s bytes (ADR-0263)', async () => {
      const sheet = recordingSheet();
      let flushed = 0;
      const { commands } = exportingTo(null, {
        share: sheet.destination,
        flush: () => {
          flushed += 1;
          return Promise.resolve(FLUSHED);
        },
      });
      const file = { fileName: 'words form data.fdf', bytes: new TextEncoder().encode('%FDF-1.2') };

      expect(await commands.shareFile(textDoc, file)).toStrictEqual({ kind: 'offered' });
      expect(sheet.offers).toStrictEqual([{ title: 'words', files: [file] }]);
      expect(flushed).toBe(0);
      // CONTROL: with no sheet on the platform nothing is offered and the answer says so.
      const bare = exportingTo(null, { share: null, flush: () => Promise.resolve(FLUSHED) });
      expect(await bare.commands.shareFile(textDoc, file)).toStrictEqual({ kind: 'unavailable' });
    });
  });
});

describe('exportExcel — the tables MuPDF finds, as a workbook (ADR-0073)', () => {
  const registry = new CapabilityRegistry();
  const service = new DocumentService(registry, { documentBytesCeiling: AMPLE_CEILING, checkpointDirectory: CHECKPOINTS });
  /** Page 1 prose, pages 2 and 3 each a ruled three-column table. */
  let tablesDoc: DocId;
  /** Page 1 a picture and no text, page 2 blank. */
  let pictureDoc: DocId;
  const held = new EngineSessions();

  async function opened(bytes: Uint8Array, name: string): Promise<DocId> {
    const path = join(directory, name);
    writeFileSync(path, bytes);
    const outcome = await service.open(registry.mint(path));
    if (outcome.kind !== 'opened') throw new Error(`Fixture did not open: ${outcome.kind}`);
    held.hold(outcome.docId, { mupdf: await mupdfWriter.open(bytes) });
    return outcome.docId;
  }

  beforeAll(async () => {
    const document = await PDFDocument.create();
    const font = await document.embedFont(StandardFonts.Helvetica);
    document.addPage([612, 792]).drawText('a paragraph and no table', { x: 72, y: 700, size: 12, font });
    for (const rows of [
      [['Item', 'Qty', 'Price'], ['Bolt', '12', '0.45']],
      [['Name', 'Share', 'Note'], ['North', '12.5%', 'first']],
    ]) {
      const drawn = document.addPage([612, 792]);
      rows.forEach((row, r) => {
        row.forEach((cell, c) => {
          const x = 72 + c * 120;
          const y = 700 - r * 24;
          drawn.drawRectangle({ x, y: y - 6, width: 120, height: 24, borderColor: rgb(0, 0, 0), borderWidth: 1 });
          drawn.drawText(cell, { x: x + 6, y, size: 11, font });
        });
      });
    }
    tablesDoc = await opened(await document.save(), 'tables.pdf');

    // A JPEG's start-of-frame alone, which pdf-lib embeds and MuPDF reports as an
    // image block — measured 2026-09-17 against a blank page, which reports none.
    const pictures = await PDFDocument.create();
    const jpeg = Uint8Array.of(0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0, 40, 0, 40, 0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01, 0xff, 0xd9);
    pictures.addPage([300, 300]).drawImage(await pictures.embedJpg(jpeg), { x: 0, y: 0, width: 300, height: 300 });
    pictures.addPage([300, 300]);
    pictureDoc = await opened(await pictures.save(), 'pictures.pdf');
  });

  function exportingTo(
    destination: string | null,
    networkTables: NetworkTableReader = LOCAL_READS.networkTables,
  ): {
    readonly commands: DocumentCommands;
    readonly picked: string[];
  } {
    const picked: string[] = [];
    const commands = new DocumentCommands({
      ...LOCAL_READS,
      networkTables,
      documents: service,
      bus: bus(),
      engine: held,
      save: {
        provenance: ledger(),
        deps: {
          checkWriteTarget: (id) => service.checkWriteTarget(id),
          surface: nodeFileSurface,
          names: (target) => siblingNames(target, 1),
          wait: () => Promise.resolve(),
        },
        flush: () => Promise.reject(new Error('an Excel export does not flush the document')),
        deliver: () => Promise.reject(new Error('an Excel export does not flush the document')),
        stage: () => Promise.reject(new Error('an Excel export does not flush the document')),
      },
      copy: {
        pick: () => Promise.reject(new Error('an Excel export uses its own picker')),
        checkTarget: (target, source) => service.checkCopyTarget(target, source),
      },
      pickOffice: (name, format) => {
        picked.push(`${name}:${format}`);
        return Promise.resolve(destination);
      },
    });
    return { commands, picked };
  }

  /** Each sheet's name and the inline strings on it, read back out of the zip. */
  function sheetsOf(path: string): { readonly name: string; readonly strings: readonly string[] }[] {
    const files = unzipSync(readFileSync(path));
    const workbook = strFromU8(files['xl/workbook.xml'] ?? new Uint8Array());
    return [...workbook.matchAll(/<sheet name="([^"]*)"/gu)].map((match, index) => ({
      name: match[1] ?? '',
      strings: [
        ...strFromU8(files[`xl/worksheets/sheet${String(index + 1)}.xml`] ?? new Uint8Array()).matchAll(
          /<t xml:space="preserve">([^<]*)<\/t>/gu,
        ),
      ].map((cell) => cell[1] ?? ''),
    }));
  }

  it('writes a sheet for EACH page with a table, holding every column of it', async () => {
    const destination = join(mkdtempSync(join(directory, 'xlsx-')), 'tables.xlsx');
    const { commands, picked } = exportingTo(destination);

    const outcome = await commands.exportExcel(tablesDoc, 'sheet-per-page', await unreviewed(commands, tablesDoc), 'automatic', WORK);

    expect(outcome?.kind).toBe('copied');
    expect(picked).toStrictEqual(['tables.pdf:xlsx']);
    // THE THIRD COLUMN is the separating assertion: the table-hunt flag without
    // `vectors` returns this grid two columns wide, and `Price` and `Note` outside it.
    expect(sheetsOf(destination)).toStrictEqual([
      { name: '2', strings: ['Item', 'Qty', 'Price', 'Bolt'] },
      { name: '3', strings: ['Name', 'Share', 'Note', 'North', 'first'] },
    ]);
  });

  it('writes every table on ONE sheet when asked, named by the pages it spans', async () => {
    const destination = join(mkdtempSync(join(directory, 'xlsx-')), 'combined.xlsx');
    const { commands } = exportingTo(destination);

    expect((await commands.exportExcel(tablesDoc, 'one-sheet', await unreviewed(commands, tablesDoc), 'automatic', WORK))?.kind).toBe(
      'copied',
    );
    expect(sheetsOf(destination)).toStrictEqual([
      { name: '2-3', strings: ['Item', 'Qty', 'Price', 'Bolt', 'Name', 'Share', 'Note', 'North', 'first'] },
    ]);
  });

  it('answers NO TABLES before any picker, counting the picture page and not the blank one', async () => {
    const { commands, picked } = exportingTo(null);

    expect(await commands.exportExcel(pictureDoc, 'sheet-per-page', await unreviewed(commands, pictureDoc), 'automatic', WORK)).toStrictEqual({
      kind: 'no-tables',
      picturePages: 1,
    });
    expect(picked).toStrictEqual([]);
  });

  /** No edits, at the version the review grid's first read answers — the export a person makes without correcting anything. */
  async function unreviewed(commands: DocumentCommands, doc: DocId): Promise<ExcelReview> {
    const { version, pageCount } = await commands.pageTables(doc, 0);
    // EVERY PAGE of THIS document, as *Every page* sends it.
    return { version, edits: [], pages: [[0, pageCount - 1]] };
  }

  it('reads what each page tool would do to a page through the host’s decision, at the version the lane holds (N3)', async () => {
    const { commands } = exportingTo(null);
    const { version } = await commands.pageTables(tablesDoc, 0);

    // A TYPESET PAGE: level already, and holding no single picture to crop — two different answers from one page, so
    // a handler that answered one tool's outcome for the other is told apart.
    expect(await commands.pageAdjustment(tablesDoc, 1, 'level')).toStrictEqual({ version, outcome: 'already-level' });
    expect(await commands.pageAdjustment(tablesDoc, 1, 'crop-to-sheet')).toStrictEqual({ version, outcome: 'not-one-image' });
  });

  it('REFUSES a page past the end as itself, where the last page is read (control)', async () => {
    const { commands } = exportingTo(null);

    await expect(commands.pageAdjustment(tablesDoc, 3, 'level')).rejects.toThrow(PageOutOfRangeError);
    // THE CONTROL: page 2 is the last of three, so the refusal is the bound and not a read that fails on every page.
    expect((await commands.pageAdjustment(tablesDoc, 2, 'level')).outcome).toBe('already-level');
  });

  it('the review grid reads a page’s cells, and an EDIT replaces that cell’s text in the workbook', async () => {
    const destination = join(mkdtempSync(join(directory, 'xlsx-')), 'edited.xlsx');
    const { commands } = exportingTo(destination);

    const grid = await commands.pageTables(tablesDoc, 1);
    expect(grid.pageCount).toBe(3);
    expect(grid.tables.map((table) => table.rows.map((row) => row.map((cell) => cell.text)))).toStrictEqual([
      [
        ['Item', 'Qty', 'Price'],
        ['Bolt', '12', '0.45'],
      ],
    ]);

    const outcome = await commands.exportExcel(tablesDoc, 'sheet-per-page', {
      version: grid.version,
      edits: [{ page: 1, table: 0, row: 1, column: 0, text: 'Hex bolt' }],
      pages: THREE_PAGES,
    }, 'automatic', WORK);

    expect(outcome?.kind).toBe('copied');
    // THE EDITED CELL AND NO OTHER: page 3's first data cell, at the same table,
    // row and column on another page, is unchanged — so an edit applied by address
    // alone, ignoring its page, is red here.
    expect(sheetsOf(destination)).toStrictEqual([
      { name: '2', strings: ['Item', 'Qty', 'Price', 'Hex bolt'] },
      { name: '3', strings: ['Name', 'Share', 'Note', 'North', 'first'] },
    ]);
  });

  it('answers CHANGED before any picker for an edit naming a cell the page does not have', async () => {
    const { commands, picked } = exportingTo(null);
    const { version } = await commands.pageTables(tablesDoc, 1);

    expect(
      await commands.exportExcel(tablesDoc, 'sheet-per-page', {
        version,
        edits: [{ page: 1, table: 0, row: 1, column: 3, text: 'no such cell' }],
        pages: THREE_PAGES,
      }, 'automatic', WORK),
    ).toStrictEqual({ kind: 'changed' });
    expect(picked).toStrictEqual([]);
  });

  it('answers CHANGED before any picker for a review made at another version', async () => {
    const { commands, picked } = exportingTo(null);
    const { version } = await commands.pageTables(tablesDoc, 1);

    expect(
      await commands.exportExcel(tablesDoc, 'sheet-per-page', {
        version: asDocVersion(Number(version) + 1),
        edits: [],
        pages: THREE_PAGES,
      }, 'automatic', WORK),
    ).toStrictEqual({ kind: 'changed' });
    expect(picked).toStrictEqual([]);
  });

  describe('through a SERVICE (ADR-0086) — each page read as the workbook streams', () => {
    /** A header cell spanning both columns, over a row of two: the merge is the separating shape. */
    const SPANNED: RecognisedTable = {
      kind: 'recognised',
      rows: 2,
      columns: 2,
      cells: [
        { row: 0, column: 0, rowSpan: 1, columnSpan: 2, text: 'Totals' },
        { row: 1, column: 0, rowSpan: 1, columnSpan: 1, text: 'North' },
        { row: 1, column: 1, rowSpan: 1, columnSpan: 1, text: '12' },
      ],
    };
    /** A page's answer as a service reader gives it: the tables placed, and how many it could not place. */
    const placed = (tables: readonly RecognisedTable[], leftOut = 0): Promise<PlacedTables> => Promise.resolve({ tables, leftOut });

    it('asks the service for EVERY page, in order, and writes its span as a merge', async () => {
      const destination = join(mkdtempSync(join(directory, 'xlsx-')), 'service.xlsx');
      const asked: string[] = [];
      const { commands, picked } = exportingTo(destination, (_doc, _sessions, page, engine) => {
        asked.push(`${engine}:${String(page)}`);
        return placed(page === 1 ? [SPANNED] : []);
      });

      const outcome = await commands.exportExcel(tablesDoc, 'sheet-per-page', await unreviewed(commands, tablesDoc), 'azure', WORK);

      expect(outcome?.kind).toBe('copied');
      expect(outcome?.kind === 'copied' ? outcome.tablesLeftOut : undefined).toBe(0);
      expect(picked).toStrictEqual(['tables.pdf:xlsx']);
      expect(asked).toStrictEqual(['azure:0', 'azure:1', 'azure:2']);
      // THE SERVICE'S TABLE, NOT MUPDF'S: page 2's ruled grid would put `Item` here.
      // `12` is a NUMBER cell, as MuPDF's `12` is above, so it is not among the inline strings.
      expect(sheetsOf(destination)).toStrictEqual([{ name: '2', strings: ['Totals', 'North'] }]);
      const sheet = strFromU8(unzipSync(readFileSync(destination))['xl/worksheets/sheet1.xml'] ?? new Uint8Array());
      expect(sheet).toContain('<v>12</v>');
      expect(sheet).toContain('<mergeCells count="1"><mergeCell ref="A1:B1"/></mergeCells>');
    });

    it('stops at the FIRST page the service refuses, names it, sends nothing after, and writes nothing', async () => {
      const destination = join(mkdtempSync(join(directory, 'xlsx-')), 'refused.xlsx');
      const asked: number[] = [];
      const { commands } = exportingTo(destination, (_doc, _sessions, page) => {
        asked.push(page);
        return page === 1
          ? Promise.reject(new AzureRecognitionRefused('rejected', 'Azure answered 400: the page was refused'))
          : placed([SPANNED]);
      });

      expect(
        await commands.exportExcel(tablesDoc, 'one-sheet', await unreviewed(commands, tablesDoc), 'azure', WORK),
      ).toStrictEqual({
        kind: 'service-refused',
        engine: 'azure',
        page: 1,
        reason: 'rejected',
        detail: 'Azure answered 400: the page was refused',
      });
      expect(asked).toStrictEqual([0, 1]);
      expect(existsSync(destination)).toBe(false);
    });

    it('REPORTS how far it has read under the WORK’S NAME while it runs, stoppable, and nothing before (ADR-0234)', async () => {
      const destination = join(mkdtempSync(join(directory, 'xlsx-')), 'progress.xlsx');
      const seen: unknown[] = [];
      // THE READER CLOSES OVER THE COMMANDS IT IS A PART OF, so they are held by an object it is told of afterwards.
      const commandsOf: { current?: DocumentCommands } = {};
      const { commands } = exportingTo(destination, (_doc, _sessions, page) => {
        // READ BEFORE THE PAGE IS COUNTED: page 0 sees 0 done, page 1 sees 1, page 2 sees 2 — of the 3 asked.
        seen.push(commandsOf.current?.workProgress(WORK));
        return placed(page === 1 ? [SPANNED] : []);
      });
      commandsOf.current = commands;
      expect(commands.workProgress(WORK)).toStrictEqual({ kind: 'idle' });

      await commands.exportExcel(tablesDoc, 'sheet-per-page', await unreviewed(commands, tablesDoc), 'claude', WORK);

      expect(seen).toStrictEqual([
        { kind: 'running', done: 0, total: 3, stoppable: true },
        { kind: 'running', done: 1, total: 3, stoppable: true },
        { kind: 'running', done: 2, total: 3, stoppable: true },
      ]);
      // THE HANDLER FINISHES THE NAME (ADR-0234), not the method: the notice stays until the answer is ready.
      commands.finishWork(WORK);
      expect(commands.workProgress(WORK)).toStrictEqual({ kind: 'idle' });
    });

    it('a STOP between pages writes NO file, reads no page after it, and is answered as a cancelled picker', async () => {
      const destination = join(mkdtempSync(join(directory, 'xlsx-')), 'stopped.xlsx');
      const asked: number[] = [];
      const commandsOf: { current?: DocumentCommands } = {};
      const { commands } = exportingTo(destination, (_doc, _sessions, page) => {
        asked.push(page);
        // THE PERSON PRESSES CANCEL while page 1 is being read: page 2 must not be sent.
        if (page === 1) expect(commandsOf.current?.cancelWork(WORK)).toBe(true);
        return placed([SPANNED]);
      });
      commandsOf.current = commands;

      expect(await commands.exportExcel(tablesDoc, 'one-sheet', await unreviewed(commands, tablesDoc), 'azure', WORK)).toBeUndefined();
      expect(asked).toStrictEqual([0, 1]);
      expect(existsSync(destination)).toBe(false);
    });

    it('CONTROL: a stop with nothing running is an answer (false), and does not stop the NEXT export', async () => {
      const destination = join(mkdtempSync(join(directory, 'xlsx-')), 'after.xlsx');
      const asked: number[] = [];
      const { commands } = exportingTo(destination, (_doc, _sessions, page) => {
        asked.push(page);
        return placed([SPANNED]);
      });
      expect(commands.cancelWork(WORK)).toBe(false);

      expect((await commands.exportExcel(tablesDoc, 'one-sheet', await unreviewed(commands, tablesDoc), 'azure', WORK))?.kind).toBe('copied');
      expect(asked).toStrictEqual([0, 1, 2]);
    });

    it('answers NO TABLES, writing nothing, when the service finds none on any page', async () => {
      const destination = join(mkdtempSync(join(directory, 'xlsx-')), 'none.xlsx');
      const { commands } = exportingTo(destination, () => placed([]));

      expect(
        await commands.exportExcel(tablesDoc, 'sheet-per-page', await unreviewed(commands, tablesDoc), 'claude', WORK),
      ).toStrictEqual({ kind: 'no-tables', picturePages: 0 });
      expect(existsSync(destination)).toBe(false);
    });

    it('COUNTS the tables a service read and this build could not place, across pages, with the written file (AAAAAAAA-6)', async () => {
      const destination = join(mkdtempSync(join(directory, 'xlsx-')), 'left-out.xlsx');
      // ONE LEFT OUT beside the placed table on page 1, and two on page 2, where nothing was placed: three in all.
      const { commands } = exportingTo(destination, (_doc, _sessions, page) =>
        placed(page === 1 ? [SPANNED] : [], page === 1 ? 1 : page === 2 ? 2 : 0),
      );
      const outcome = await commands.exportExcel(tablesDoc, 'sheet-per-page', await unreviewed(commands, tablesDoc), 'claude', WORK);
      expect(outcome?.kind === 'copied' ? outcome.tablesLeftOut : outcome).toBe(3);
      // THE PLACED TABLE IS STILL WRITTEN: counting is not dropping the rest.
      expect(sheetsOf(destination)).toStrictEqual([{ name: '2', strings: ['Totals', 'North'] }]);
    });

    it('CONTROL: a thrown value that is no service refusal is a DEFECT, and is not dressed as one', async () => {
      const destination = join(mkdtempSync(join(directory, 'xlsx-')), 'defect.xlsx');
      const { commands } = exportingTo(destination, () => Promise.reject(new TypeError('a bug in this build')));

      await expect(
        commands.exportExcel(tablesDoc, 'sheet-per-page', await unreviewed(commands, tablesDoc), 'claude', WORK),
      ).rejects.toThrow('a bug in this build');
      expect(existsSync(destination)).toBe(false);
    });

    it('answers CHANGED before any picker, sending nothing, for a review at another version', async () => {
      const asked: number[] = [];
      const { commands, picked } = exportingTo(null, (_doc, _sessions, page) => {
        asked.push(page);
        return placed([]);
      });
      const { version } = await commands.pageTables(tablesDoc, 0);

      expect(
        await commands.exportExcel(tablesDoc, 'sheet-per-page', { version: asDocVersion(Number(version) + 1), edits: [], pages: THREE_PAGES }, 'azure', WORK),
      ).toStrictEqual({ kind: 'changed' });
      expect(picked).toStrictEqual([]);
      expect(asked).toStrictEqual([]);
    });
  });
});

describe('suggestedTextName — the name a text export is offered under', () => {
  it('replaces the extension with .txt, and leaves a dotfile whole', () => {
    expect(suggestedTextName('report.pdf')).toBe('report.txt');
    expect(suggestedTextName('a.b.pdf')).toBe('a.b.txt');
    expect(suggestedTextName('.pdf')).toBe('.pdf.txt');
  });
});

describe('DocuSign — main stages, the session sends, and a refusal is named', () => {
  beforeAll(openDocument);

  /** The flushed image a send must carry, distinct from any fixture's own bytes. */
  const FLUSHED = Uint8Array.of(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31);

  /**
   * A save source whose STAGE answers {@link STAGED} and which refuses everything else, the flush included: a send that
   * brought the image into `main` would be refused here (ADR-0165's correction of 2026-10-15).
   */
  const STAGED: StagedImage = stagedBytes(FLUSHED);
  const staging: SaveSource = { ...noSaving, stage: () => Promise.resolve(STAGED) };

  /** A copy source that records whether its picker was opened, and cancels. */
  function recordingCopy(): { readonly source: CopySource; readonly picked: string[] } {
    const picked: string[] = [];
    return {
      picked,
      source: {
        pick: (suggested) => {
          picked.push(suggested);
          return Promise.resolve(null);
        },
        checkTarget: () => Promise.reject(new Error('a cancelled picker checks no target')),
      },
    };
  }

  /** A session that answers `retrieve` with `answer` and `send` with `send`. */
  function session(parts: {
    readonly send?: DocusignSession['send'];
    readonly retrieve?: DocusignSession['retrieve'];
  }): DocusignSession {
    return {
      send: parts.send ?? (() => Promise.reject(new Error('this case does not send'))),
      retrieve: parts.retrieve ?? (() => Promise.reject(new Error('this case does not retrieve'))),
      hasSent: () => false,
    };
  }

  it('send hands the session the STAGED image, never a flush, with the document’s name and the dialog’s words', async () => {
    const received: unknown[] = [];
    const commands = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      save: staging,
      docusign: session({
        send: (request) => {
          received.push(request);
          return Promise.resolve('envelope-1');
        },
      }),
    });
    const signers = [{ name: 'Grace Hopper', email: 'grace@example.com' }];

    expect(
      await commands.docusignSend(docId, { emailSubject: 'Please sign', signers }),
    ).toStrictEqual({ kind: 'sent', envelopeId: 'envelope-1' });
    expect(received).toStrictEqual([
      {
        docId,
        pdf: STAGED,
        documentName: service.nameOf(docId),
        emailSubject: 'Please sign',
        signers,
      },
    ]);
  });

  it('a refusal the session NAMES is answered by kind, and CONTROL: an unnamed failure is thrown', async () => {
    // THE CONTROL IS THE SECOND HALF: a command that mapped every failure to a
    // refusal would pass the first and hide a defect as a person's situation.
    const named = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      save: staging,
      docusign: session({ send: () => Promise.reject(new DocusignOutcomeRefused('sign-in-denied')) }),
    });
    const unnamed = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      save: staging,
      docusign: session({ send: () => Promise.reject(new Error('a defect, not a refusal')) }),
    });
    const request = { emailSubject: 'Please sign', signers: [{ name: 'A', email: 'a@example.com' }] };

    expect(await named.docusignSend(docId, request)).toStrictEqual({ kind: 'sign-in-denied' });
    await expect(unnamed.docusignSend(docId, request)).rejects.toThrow('a defect, not a refusal');
  });

  it('retrieve answers an unfinished envelope BEFORE any picker opens', async () => {
    // THE DECISION IS THE ASSERTION: the picker was never asked. The outcome
    // alone would also be the answer of a build that asked where to save first.
    const copy = recordingCopy();
    const commands = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      copy: copy.source,
      docusign: session({
        retrieve: () => Promise.resolve({ kind: 'not-completed', status: 'delivered' }),
      }),
    });

    expect(await commands.docusignRetrieve(docId)).toStrictEqual({
      kind: 'not-completed',
      status: 'delivered',
    });
    expect(copy.picked).toStrictEqual([]);
  });

  it('CONTROL: a completed envelope does open the picker, and a cancel writes nothing', async () => {
    const copy = recordingCopy();
    const commands = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      copy: copy.source,
      docusign: session({
        retrieve: () => Promise.resolve({ kind: 'completed', bytes: FLUSHED }),
      }),
    });

    expect(await commands.docusignRetrieve(docId)).toBeUndefined();
    expect(copy.picked).toHaveLength(1);
  });

  it('a retrieve refusal is answered by kind', async () => {
    const commands = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      docusign: session({ retrieve: () => Promise.reject(new DocusignOutcomeRefused('unreachable')) }),
    });

    expect(await commands.docusignRetrieve(docId)).toStrictEqual({ kind: 'unreachable' });
  });
});

describe('sign — a visible signature', () => {
  beforeAll(openDocument);

  /** A certificate source that records every time it is asked anything. */
  function recordingCertificate(): {
    readonly source: CertificateSource;
    readonly asked: string[];
  } {
    const asked: string[] = [];
    return {
      asked,
      source: {
        pick: () => {
          asked.push('pick');
          return Promise.resolve('certificate.p12');
        },
        read: () => {
          asked.push('read');
          return Promise.resolve({ kind: 'read' as const, bytes: Uint8Array.of(1) });
        },
      },
    };
  }

  /**
   * A signer that refuses with the error it is given.
   *
   * The refusal is the subject: what these cases assert is how MAIN names a
   * failure, and `documentSign.test.ts` is where the real appearance refuses.
   */
  function refusingSigner(error: Error): RegisteredWriter<'signpdf'> {
    return {
      // HOSTED ON THE MuPDF SESSION since ADR-0148, so its checkpoint is that session's serialise.
      serialise: (held) => mupdfWriter.serialise(held),
      serialiseInto: serialiseIntoFile((held: MupdfSession) => mupdfWriter.serialise(held)),
      apply: () => Promise.reject(error),
      capture: () =>
        Promise.resolve({ captured: false as const, reason: 'the refusing signer records nothing' }),
      invert: () => Promise.reject(new Error('a refused signature is never inverted')),
    };
  }

  const placement = { page: 0, rect: { x0: 10, y0: 10, x1: 110, y1: 60 } };

  it('asks for the PICTURE first, and an unreadable one never asks for a credential', async () => {
    // THE DECISION IS THE ASSERTION — that the certificate picker was never
    // opened — and not the outcome alone: `image-unreadable` would also be the
    // answer of a build that asked for the certificate first and then failed on
    // the picture, having had somebody type a password for nothing.
    const certificate = recordingCertificate();
    const commands = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      signaturePicture: {
        ...noSignaturePicture,
        pick: () => Promise.resolve('signature.gif'),
        read: () => Promise.reject(new Error('an extension with no decoder must not be read')),
      },
      certificate: certificate.source,
    });

    expect(
      await commands.sign(docId, {
        passphrase: '',
        appearance: { ...placement, mark: { kind: 'image' } },
      }),
    ).toStrictEqual({ kind: 'image-unreadable' });
    expect(certificate.asked).toStrictEqual([]);
  });

  it('a SCANNED PDF that needs a password is said before any credential is asked for (G3d)', async () => {
    const certificate = recordingCertificate();
    const pdf = new TextEncoder().encode('%PDF-1.7 locked');
    const commands = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      signaturePicture: {
        pick: () => Promise.resolve('signature.pdf'),
        read: () => Promise.resolve({ kind: 'read', bytes: pdf }),
        scan: () => Promise.resolve({ kind: 'locked' }),
      },
      certificate: certificate.source,
    });

    expect(
      await commands.sign(docId, { passphrase: '', appearance: { ...placement, mark: { kind: 'image' } } }),
    ).toStrictEqual({ kind: 'scan-locked' });
    expect(certificate.asked).toStrictEqual([]);
  });

  it('a CANCELLED picture asks for no credential either', async () => {
    const certificate = recordingCertificate();
    const commands = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      signaturePicture: {
        ...noSignaturePicture,
        pick: () => Promise.resolve(null),
        read: () => Promise.reject(new Error('a cancelled picker must not read')),
      },
      certificate: certificate.source,
    });

    expect(
      await commands.sign(docId, {
        passphrase: '',
        appearance: { ...placement, mark: { kind: 'image' } },
      }),
    ).toStrictEqual({ kind: 'cancelled' });
    expect(certificate.asked).toStrictEqual([]);
  });

  it('CONTROL: a typed look opens no picture picker and goes straight to the certificate', async () => {
    // `noImages` REJECTS, so reaching it fails this case — which is what
    // separates *the picture comes first* from *a picture is always asked for*.
    const certificate = recordingCertificate();
    const commands = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      certificate: {
        ...certificate.source,
        pick: () => {
          certificate.asked.push('pick');
          return Promise.resolve(null);
        },
      },
    });

    expect(
      await commands.sign(docId, {
        passphrase: '',
        appearance: {
          ...placement,
          mark: outlined('Grace Hopper'),
        },
      }),
    ).toStrictEqual({ kind: 'cancelled' });
    expect(certificate.asked).toStrictEqual(['pick']);
  });

  describe('a KEPT signature (the signature library)', () => {
    const KEPT_TYPED = '00000000-0000-4000-8000-00000000000a';
    const KEPT_PICTURE = '00000000-0000-4000-8000-00000000000b';
    const KEPT_STAMP = '00000000-0000-4000-8000-00000000000c';
    const PICTURE_BYTES = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7);
    const library: LibraryReader = {
      lookup: (id) =>
        id === KEPT_TYPED
          ? { id, kind: 'signature', look: { kind: 'typed', text: 'Grace Hopper', font: 'courier-prime' } }
          : id === KEPT_PICTURE
            ? { id, kind: 'signature', look: { kind: 'picture', name: 'ink' } }
            : id === KEPT_STAMP
              ? { id, kind: 'stamp', look: { kind: 'picture', name: 'paid' } }
              : undefined,
      picture: (id) => (id === KEPT_PICTURE || id === KEPT_STAMP ? { mediaType: 'image/png', bytes: PICTURE_BYTES } : null),
    };

    /** Signs with a kept look and answers the mark that reached the signer, or the outcome where none did. */
    const signingWith = async (
      id: string,
      field?: string,
    ): Promise<{ outcome: unknown; mark: unknown; field: unknown; certificate: string[] }> => {
      const certificate = recordingCertificate();
      let mark: unknown;
      let signedField: unknown;
      const recording: RegisteredWriter<'signpdf'> = {
        serialise: (held) => mupdfWriter.serialise(held),
        serialiseInto: serialiseIntoFile((held: MupdfSession) => mupdfWriter.serialise(held)),
        apply: (request) => {
          const command: unknown = request.command;
          const appearance = (command as { readonly appearance?: { readonly mark?: unknown; readonly field?: unknown } }).appearance;
          mark = appearance?.mark;
          signedField = appearance?.field;
          return Promise.reject(new SignatureCredentialRefusedError());
        },
        capture: () => Promise.resolve({ captured: false as const, reason: 'the recording signer records nothing' }),
        invert: () => Promise.reject(new Error('never inverted')),
      };
      const commands = new DocumentCommands({
        ...INERT,
        library: { ...INERT.library, ...library },
        documents: service,
        bus: new CommandBus({ mupdf: localMupdfWriter, signpdf: recording }),
        engine: engine(),
        // NO PICTURE IS PICKED for a kept one: the picker refusing makes reaching it a failure of the case.
        signaturePicture: {
          pick: () => Promise.reject(new Error('a kept signature opens no picture picker')),
          read: () => Promise.reject(new Error('a kept signature reads no picked file')),
          scan: () => Promise.reject(new Error('a kept signature reads no signature PDF')),
        },
        certificate: certificate.source,
        save: noSaving,
      });
      const outcome = await commands.sign(docId, {
        passphrase: '',
        appearance: { ...placement, mark: { kind: 'saved', id }, ...(field === undefined ? {} : { field }) },
      });
      return { outcome, mark, field: signedField, certificate: certificate.asked };
    };

    it('THE FIELD PRESSED reaches the signer with the place, so the signature fills it (the owner’s F8) — CONTROL: none named, none sent', async () => {
      expect((await signingWith(KEPT_PICTURE, 'applicant.signature')).field).toBe('applicant.signature');
      expect((await signingWith(KEPT_PICTURE)).field).toBeUndefined();
    });

    it('a kept TYPED signature named only by its id is REFUSED: main has no outline to draw (ADR-0150)', async () => {
      // THE RENDERER SENDS A KEPT TYPED NAME AS ITS OUTLINE (`chosenOfKept`), so this is its defect, answered as one —
      // never drawn as nothing, and never set in some face main would have to choose.
      // THE WHOLE SENTENCE, so a different failure that happens to mention an outline cannot stand in for this one.
      await expect(signingWith(KEPT_TYPED)).rejects.toThrow(
        'a kept typed signature is placed by its outline, which the renderer makes, never by its id',
      );
    });

    it('a kept PICTURE signs with the library’s bytes, and no picker opens', async () => {
      const signed = await signingWith(KEPT_PICTURE);
      expect(signed.mark).toStrictEqual({ kind: 'image', bytes: PICTURE_BYTES, mediaType: 'image/png' });
    });

    it('one no longer kept is REFUSED before any credential is asked — and a kept STAMP is not a signature', async () => {
      for (const id of ['00000000-0000-4000-8000-0000000000ff', KEPT_STAMP]) {
        const signed = await signingWith(id);
        expect(signed.outcome, id).toStrictEqual({ kind: 'saved-signature-missing' });
        expect(signed.certificate, id).toStrictEqual([]);
        expect(signed.mark, id).toBeUndefined();
      }
    });
  });

  it('names each refusal by its CLASS, and CONTROL: an unnamed failure is not called a wrong password', async () => {
    // THE FIXTURE REACHES THE SIGNER, which the first draft of this case did
    // not: while the signer was a byte-image writer its bytes came from the
    // save source's `flush`, `INERT`'s refused, and that refusal arrived at the
    // catch and was answered `wrong-passphrase` — for all three inputs, so the
    // control passed by the same route as the defect. Since ADR-0148 the signer
    // is hosted on the MuPDF session and is handed it, so no flush is asked.
    const signing = (error: Error): Promise<unknown> => {
      const commands = new DocumentCommands({
        ...INERT,
        documents: service,
        bus: new CommandBus({ mupdf: localMupdfWriter, signpdf: refusingSigner(error) }),
        engine: engine(),
        certificate: recordingCertificate().source,
        save: noSaving,
      });
      return commands.sign(docId, {
        passphrase: '',
        appearance: {
          ...placement,
          mark: outlined('Grace Hopper'),
        },
      });
    };

    expect(
      await signing(new SignatureAppearanceRefusedError('unreadable-image', 'refused by the case')),
    ).toStrictEqual({ kind: 'image-unreadable' });
    expect(await signing(new SignatureCredentialRefusedError())).toStrictEqual({
      kind: 'wrong-passphrase',
    });
    // TOO LARGE IS NOT A WRONG PASSWORD, which is what this catch's predecessor
    // would have said for it: `@signpdf` refuses an oversized signature with the
    // same error type as its other input refusals.
    expect(await signing(new SignatureTooLargeError(40_000, 32_768))).toStrictEqual({
      kind: 'signature-too-large',
    });
    // THE AUTHORITY'S THREE FAILURES, three answers — and the refused/unverifiable
    // pair is split by the error's REASON, so a mapping that read only the class
    // would answer one of them for both and fail here.
    expect(await signing(new TimestampUnreachableError())).toStrictEqual({
      kind: 'timestamp-unreachable',
    });
    expect(await signing(new TimestampRefusedError('refused', 'refused by the case'))).toStrictEqual({
      kind: 'timestamp-refused',
    });
    expect(
      await signing(new TimestampRefusedError('unverifiable', 'refused by the case')),
    ).toStrictEqual({ kind: 'timestamp-unverifiable' });
    // THE CONTROL, and it is the one the old catch fails: a failure nobody named
    // is not a person's mistake, so it propagates to the handler — which turns
    // it into `internal` — instead of telling them their password was wrong.
    await expect(signing(new Error('an install that failed'))).rejects.toThrow(
      'an install that failed',
    );
  });
});

describe('placeImage — a KEPT stamp picture (the stamp library)', () => {
  beforeAll(openDocument);

  const KEPT = '00000000-0000-4000-8000-0000000000d1';
  const BYTES = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 42);

  /** Places a picture by library id, recording the bytes the command carried to the writer. */
  const placing = async (picture: string): Promise<{ outcome: unknown; carried: unknown[] }> => {
    const carried: unknown[] = [];
    const recording: RegisteredWriter<'mupdf'> = {
      ...localMupdfWriter,
      apply: (request) => {
        const command: unknown = request.command;
        carried.push((command as { readonly bytes?: unknown }).bytes);
        return Promise.reject(new Error('the recording writer applies nothing'));
      },
    };
    const commands = new DocumentCommands({
      ...INERT,
      library: {
        ...INERT.library,
        picture: (id) => (id === KEPT ? { mediaType: 'image/png', bytes: BYTES } : null),
        lookup: () => undefined,
      },
      documents: service,
      bus: new CommandBus({ mupdf: recording }),
      engine: engine(),
      // THE PICKER REFUSES, so a kept picture that opened it would fail the case.
      image: {
        pick: () => Promise.reject(new Error('a kept picture opens no picker')),
        read: () => Promise.reject(new Error('a kept picture reads no picked file')),
      },
    });
    const outcome = await commands.placeImage(docId, {
      pages: [0],
      rect: { x0: 10, y0: 10, x1: 60, y1: 40 },
      stamp: { author: 'A. Tester', created: '2026-09-28T12:00:00Z' },
      picture,
    });
    return { outcome, carried };
  };

  it('carries the LIBRARY’S bytes to the engine, and no picker opens', async () => {
    const placed = await placing(KEPT);
    expect(placed.carried).toStrictEqual([BYTES]);
  });

  it('answers ABSENT for one no longer kept, and reaches no writer', async () => {
    const placed = await placing('00000000-0000-4000-8000-0000000000ff');
    expect(placed.outcome).toStrictEqual({ kind: 'absent' });
    expect(placed.carried).toStrictEqual([]);
  });
});

describe('placeSignature — a plain signature, resolved as a certificate signature is, then kept (ADR-0133)', () => {
  beforeAll(openDocument);

  const RECT = { x0: 100, y0: 100, x1: 250, y1: 150 } as const;
  const STAMP = { author: 'A. Tester', created: '2026-10-02T12:00:00Z' } as const;
  /**
   * A real 40 × 20 black PNG, built here from its chunks with Node's own deflate and CRC (B10: no committed binary), so
   * the picture placement reaches a decoder that reads it.
   */
  const PICTURE = ((): Uint8Array => {
    const chunk = (type: string, data: Buffer): Buffer => {
      const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
      const length = Buffer.alloc(4);
      length.writeUInt32BE(data.length);
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(crc32(body));
      return Buffer.concat([length, body, crc]);
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(40, 0);
    header.writeUInt32BE(20, 4);
    header.set([8, 2, 0, 0, 0], 8);
    // Each row: filter byte 0, then 40 black RGB pixels.
    const rows = Buffer.alloc(20 * (1 + 40 * 3));
    return new Uint8Array(
      Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', header),
        chunk('IDAT', deflateSync(rows)),
        chunk('IEND', Buffer.alloc(0)),
      ]),
    );
  })();

  /**
   * Places through a writer that RECORDS each command's kind and then applies it for real, against a real library in
   * memory — so a case can assert both which command reached the engine and what the library holds afterwards.
   */
  const placing = async (
    mark: Parameters<DocumentCommands['placeSignature']>[1]['mark'],
    keep: boolean,
    picked: { readonly path: string; readonly bytes: Uint8Array } | null = null,
    heldPicture: HeldPicture = NO_HELD_PICTURE,
    scan: ScanSignature | null = null,
  ): Promise<{ outcome: unknown; kinds: string[]; types: (string | undefined)[]; library: ReturnType<typeof createPersonalLibrary> }> => {
    const kinds: string[] = [];
    // THE MEDIA TYPE each command carried — *Sign with certificate*'s decoder is chosen by it.
    const types: (string | undefined)[] = [];
    const recording: RegisteredWriter<'mupdf'> = {
      ...localMupdfWriter,
      apply: (request) => {
        const command: unknown = request.command;
        kinds.push((command as { readonly kind: string }).kind);
        types.push((command as { readonly mediaType?: string }).mediaType);
        return localMupdfWriter.apply(request);
      },
    };
    const library = createPersonalLibrary({ files: memoryPictureFiles(), unreadable: () => undefined });
    const commands = new DocumentCommands({
      ...INERT,
      // A PLACED SIGNATURE IS DRAWN FROM THE BYTES, so placing one flushes (ADR-0084).
      save: { ...noSaving, flush: sessionFlush, stage: stagingFrom(sessionFlush) },
      library,
      heldPicture,
      documents: service,
      bus: new CommandBus({ mupdf: recording }),
      engine: engine(),
      signaturePicture: {
        pick: () => Promise.resolve(picked?.path ?? null),
        read: () =>
          Promise.resolve(picked === null ? { kind: 'unreadable' as const } : { kind: 'read' as const, bytes: picked.bytes }),
        scan,
      },
    });
    const outcome = await commands.placeSignature(docId, { page: 0, rect: RECT, mark, keep, stamp: STAMP });
    return { outcome, kinds, types, library };
  };

  it('a TYPED mark reaches the engine as placeSignatureMark, and Save for reuse KEEPS its name and face', async () => {
    const placed = await placing(outlined('Ada Lovelace'), true);
    expect(placed.outcome).toMatchObject({ kind: 'placed', kept: 'kept' });
    expect(placed.kinds).toStrictEqual(['placeSignatureMark']);
    // THE OUTLINE IS NOT KEPT: it is derived from the name and the face, and storing a derived value goes stale.
    expect(placed.library.list('signature').map((entry) => entry.look)).toStrictEqual([
      { kind: 'typed', text: 'Ada Lovelace', font: 'courier-prime' },
    ]);
  });

  it('CONTROL: with Save for reuse off, the same mark is placed and the library is left empty', async () => {
    const placed = await placing(outlined('Ada Lovelace'), false);
    expect(placed.outcome).toMatchObject({ kind: 'placed', kept: 'not-asked' });
    expect(placed.library.list('signature')).toStrictEqual([]);
  });

  it('a PICKED PICTURE reaches the engine as placeSignaturePicture, and is kept under its file’s own name', async () => {
    const placed = await placing({ kind: 'image' }, true, { path: '/somewhere/private/My signature.png', bytes: PICTURE });
    expect(placed.outcome).toMatchObject({ kind: 'placed', kept: 'kept' });
    expect(placed.kinds).toStrictEqual(['placeSignaturePicture']);
    const [entry] = placed.library.list('signature');
    // THE NAME, NEVER THE FOLDER: the library takes the base name without its extension.
    expect(entry?.look).toStrictEqual({ kind: 'picture', name: 'My signature' });
    expect(placed.library.picture(entry?.id ?? '')?.bytes).toStrictEqual(PICTURE);
  });

  it('a picked picture is typed by its BYTES (ADR-0133 Decision 3): a PNG named .jpg reaches the engine as a PNG', async () => {
    const placed = await placing({ kind: 'image' }, false, { path: 'scan.jpg', bytes: PICTURE });
    expect(placed.outcome).toMatchObject({ kind: 'placed' });
    expect(placed.types).toStrictEqual(['image/png']);
  });

  it('a SCANNED PDF picked at the click goes to the compose host, and the PNG it answers is placed and kept (G3d)', async () => {
    const pdf = new TextEncoder().encode('%PDF-1.7 a scanned signature');
    const scanned: Uint8Array[] = [];
    const scan: ScanSignature = (bytes) => {
      scanned.push(bytes);
      return Promise.resolve({ kind: 'drawn', png: PICTURE });
    };
    const placed = await placing({ kind: 'image' }, true, { path: '/scans/My signature.pdf', bytes: pdf }, NO_HELD_PICTURE, scan);
    // THE PDF'S OWN BYTES reached the host, and main placed what came back — never the PDF.
    expect(scanned).toStrictEqual([pdf]);
    expect(placed.outcome).toMatchObject({ kind: 'placed', kept: 'kept' });
    expect(placed.kinds).toStrictEqual(['placeSignaturePicture']);
    expect(placed.types).toStrictEqual(['image/png']);
    const [entry] = placed.library.list('signature');
    expect(entry?.look).toStrictEqual({ kind: 'picture', name: 'My signature' });
    expect(placed.library.picture(entry?.id ?? '')?.bytes).toStrictEqual(PICTURE);
  });

  it('a scanned PDF with no ink, or a password, is said, and nothing reaches the engine', async () => {
    const pdf = new TextEncoder().encode('%PDF-1.7');
    for (const kind of ['blank', 'locked'] as const) {
      const placed = await placing({ kind: 'image' }, true, { path: 'scan.pdf', bytes: pdf }, NO_HELD_PICTURE, () =>
        Promise.resolve({ kind }),
      );
      expect(placed.outcome).toStrictEqual({ kind: `scan-${kind}` });
      expect(placed.kinds).toStrictEqual([]);
      expect(placed.library.list('signature')).toStrictEqual([]);
    }
  });

  it('CONTROL: a PNG is never sent to the compose host, and a PDF with none to read it is a fault, not the file’s', async () => {
    const scan: ScanSignature = () => Promise.reject(new Error('a picture must not be sent to the compose host'));
    const placed = await placing({ kind: 'image' }, false, { path: 'signature.png', bytes: PICTURE }, NO_HELD_PICTURE, scan);
    expect(placed.outcome).toMatchObject({ kind: 'placed' });
    await expect(placing({ kind: 'image' }, false, { path: 'scan.pdf', bytes: PICTURE })).rejects.toThrow(/no compose host/u);
  });

  it('CONTROL: bytes that are no picture, named .png, are unreadable BEFORE any command reaches the engine', async () => {
    const placed = await placing({ kind: 'image' }, false, { path: 'not-a-picture.png', bytes: Uint8Array.of(1, 2, 3, 4) });
    expect(placed.outcome).toStrictEqual({ kind: 'unreadable' });
    expect(placed.kinds).toStrictEqual([]);
  });

  it('a picture past the LIBRARY’S bound is placed and answered not-keepable, and nothing is kept', async () => {
    // Padded past 2 MiB after a real PNG's bytes: MuPDF still reads the picture, and the library must not keep it,
    // because every kept picture crosses to the renderer under that bound.
    const large = new Uint8Array(MAX_LIBRARY_PICTURE_BYTES + 1);
    large.set(PICTURE);
    const placed = await placing({ kind: 'image' }, true, { path: 'big.png', bytes: large });
    expect(placed.outcome).toMatchObject({ kind: 'placed', kept: 'not-keepable' });
    expect(placed.library.list('signature')).toStrictEqual([]);
  });

  it('a PREVIEWED picture is placed from the bytes main HOLDS, no picker opens, and the handle is released once placed', async () => {
    const held = createHeldPicture();
    const handle = asFileHandle('previewed');
    held.hold(handle, { name: 'Previewed', mediaType: 'image/png', bytes: PICTURE });
    // THE PICKER ANSWERS NOTHING here (`picked` null): a placement that opened one would come back cancelled.
    const placed = await placing({ kind: 'image', picked: handle }, true, null, held);
    expect(placed.outcome).toMatchObject({ kind: 'placed', kept: 'kept' });
    expect(placed.kinds).toStrictEqual(['placeSignaturePicture']);
    const [entry] = placed.library.list('signature');
    expect(entry?.look).toStrictEqual({ kind: 'picture', name: 'Previewed' });
    expect(placed.library.picture(entry?.id ?? '')?.bytes).toStrictEqual(PICTURE);
    // RELEASED: the same handle again names nothing, and says so rather than opening a picker.
    expect(held.held(handle)).toBeUndefined();
    const again = await placing({ kind: 'image', picked: handle }, true, null, held);
    expect(again.outcome).toStrictEqual({ kind: 'absent' });
    expect(again.kinds).toStrictEqual([]);
  });

  it('CONTROL: a handle that is not the one held places nothing — never another picture, never a picker', async () => {
    const held = createHeldPicture();
    held.hold(asFileHandle('the-new-pick'), { name: 'New', mediaType: 'image/png', bytes: PICTURE });
    const placed = await placing({ kind: 'image', picked: asFileHandle('an-earlier-pick') }, true, {
      path: 'would-be-picked.png',
      bytes: PICTURE,
    }, held);
    expect(placed.outcome).toStrictEqual({ kind: 'absent' });
    expect(placed.kinds).toStrictEqual([]);
  });

  it('a CANCELLED picker places nothing and keeps nothing', async () => {
    const placed = await placing({ kind: 'image' }, true, null);
    expect(placed.outcome).toStrictEqual({ kind: 'cancelled' });
    expect(placed.kinds).toStrictEqual([]);
  });

  it('a KEPT look is read from the library, placed, and not kept a second time', async () => {
    const library = createPersonalLibrary({ files: memoryPictureFiles(), unreadable: () => undefined });
    const added = library.keepSignature({ kind: 'drawn', strokes: [[[0, 0], [1, 0.2]]] });
    if (added.kind !== 'added') throw new Error('the case could not keep its fixture');
    const kinds: string[] = [];
    const commands = new DocumentCommands({
      ...INERT,
      save: { ...noSaving, flush: sessionFlush, stage: stagingFrom(sessionFlush) },
      library,
      documents: service,
      bus: new CommandBus({
        mupdf: {
          ...localMupdfWriter,
          apply: (request) => {
            const command: unknown = request.command;
            kinds.push((command as { readonly kind: string }).kind);
            return localMupdfWriter.apply(request);
          },
        },
      }),
      engine: engine(),
    });
    const outcome = await commands.placeSignature(docId, {
      page: 0,
      rect: RECT,
      mark: { kind: 'saved', id: added.entry.id },
      keep: true,
      stamp: STAMP,
    });
    expect(outcome).toMatchObject({ kind: 'placed', kept: 'not-asked' });
    expect(kinds).toStrictEqual(['placeSignatureMark']);
    expect(library.list('signature')).toHaveLength(1);
  });

  it('UNDONE: the placed signature is gone again, from the checkpoint the bus took for it', async () => {
    // THE HELD SESSIONS ARE THE CASE'S OWN, because an undo that restores a checkpoint REBUILDS the session: the one read
    // afterwards must be the one the restore put back, not the module's.
    const held = engine();
    let restores = 0;
    // THE FLUSH READS WHAT IS HELD NOW, since the restore replaces the session the module variable names.
    const flushHeld: DocumentFlush = (id, sessions) => {
      const mupdf = sessions.mupdf;
      if (mupdf === undefined || held.sessions(id)?.mupdf !== mupdf) throw new Error('flushed a session not held');
      return mupdfWriter.serialise(mupdf);
    };
    const commands = new DocumentCommands({
      ...INERT,
      save: { ...noSaving, flush: flushHeld, stage: stagingFrom(flushHeld) },
      library: createPersonalLibrary({ files: memoryPictureFiles(), unreadable: () => undefined }),
      documents: service,
      bus: new CommandBus({ mupdf: localMupdfWriter }),
      engine: held,
      // THE SUPERVISOR'S OWN RECYCLE, the layer import's composition: the checkpoint written to a file and reopened.
      restore: (id, write) =>
        held.recycle(id, async () => {
          restores += 1;
          const path = join(directory, `signature-restore-${String(restores)}.pdf`);
          await write(path);
          return { mupdf: await mupdfWriter.open(readFileSync(path)) };
        }),
    });
    const stamps = async (): Promise<number> => {
      const mupdf = held.sessions(docId)?.mupdf;
      if (mupdf === undefined) throw new Error('the document holds no session');
      return (await readAnnotations(mupdf)).annotations.filter((each) => each.page === 0 && each.kind === 'stamp').length;
    };
    // THE CONTROL FOR THE UNDO BELOW: a placement that wrote nothing would make "one fewer" impossible to reach and
    // "the same as before" true without any undo.
    const before = await stamps();
    const outcome = await commands.placeSignature(docId, {
      page: 0,
      rect: RECT,
      mark: outlined('Grace Hopper'),
      keep: false,
      stamp: STAMP,
    });
    expect(outcome).toMatchObject({ kind: 'placed' });
    expect(await stamps()).toBe(before + 1);

    const undone = await commands.undo(docId);
    if (undone === undefined) throw new Error('the undo stepped nothing');
    // FROM A CHECKPOINT: the command answers not captured, so undo restores rather than inverting.
    expect(restores).toBe(1);
    expect(await stamps()).toBe(before);
  });

  it('TWO COMMANDS OF ONE GESTURE are undone by ONE undo, through the whole composition — and redone together (ADR-0200)', async () => {
    const made = await PDFDocument.create();
    for (let page = 0; page < 4; page += 1) made.addPage([300, 200]);
    const bytes = await made.save();
    const path = join(directory, 'gesture.pdf');
    writeFileSync(path, bytes);
    const registry = new CapabilityRegistry();
    const own = new DocumentService(registry, { documentBytesCeiling: AMPLE_CEILING, checkpointDirectory: CHECKPOINTS });
    const opened = await own.open(registry.mint(path));
    if (opened.kind !== 'opened') throw new Error(`Fixture did not open: ${opened.kind}`);
    const id = opened.docId;
    const held = new EngineSessions();
    held.hold(id, { mupdf: await mupdfWriter.open(bytes) });
    let restores = 0;
    const flushHeld: DocumentFlush = (_id, sessions) => {
      const mupdf = sessions.mupdf;
      if (mupdf === undefined) throw new Error('flushed a session not held');
      return mupdfWriter.serialise(mupdf);
    };
    const commands = new DocumentCommands({
      ...INERT,
      save: { ...noSaving, flush: flushHeld, stage: stagingFrom(flushHeld) },
      documents: own,
      bus: new CommandBus({ mupdf: localMupdfWriter }),
      engine: held,
      restore: (_id, write) =>
        held.recycle(id, async () => {
          restores += 1;
          const restored = join(directory, `gesture-restore-${String(restores)}.pdf`);
          await write(restored);
          return { mupdf: await mupdfWriter.open(readFileSync(restored)) };
        }),
    });
    const pages = (): Promise<number> => {
      const mupdf = held.sessions(id)?.mupdf;
      if (mupdf === undefined) throw new Error('the document holds no session');
      return withDocument(mupdf, (document) => document.countPages());
    };
    expect(await pages()).toBe(4);

    const first = await commands.execute(id, { kind: 'deletePages', pages: [0] });
    // THE SECOND NAMES THE VERSION THE FIRST PRODUCED, as the renderer does from the first's answer.
    await commands.execute(id, { kind: 'deletePages', pages: [0] }, { joinsStep: first.version });
    expect(await pages()).toBe(2);

    expect(await commands.undo(id)).toBeDefined();
    // ONE undo, ONE restore, and BOTH deletes are gone: the document is as it was before the gesture.
    expect(restores).toBe(1);
    expect(await pages()).toBe(4);
    expect(await commands.undo(id)).toBeUndefined();

    expect(await commands.redo(id)).toBeDefined();
    expect(await pages()).toBe(2);
  });

  /**
   * An edit through a bus that records what it is asked and answers as the writer would, `noted` its checks' notes, and
   * the page's marks and links as main reads them: marks and links on the edited text, which nothing moves.
   */
  async function notingEdit(noted: readonly string[], logged: { readonly event: string; readonly detail: string }[] = []) {
    const made = await PDFDocument.create();
    made.addPage([612, 792]);
    const bytes = await made.save();
    const path = join(directory, `noted-${String(noted.length)}.pdf`);
    writeFileSync(path, bytes);
    const registry = new CapabilityRegistry();
    const own = new DocumentService(registry, { documentBytesCeiling: AMPLE_CEILING, checkpointDirectory: CHECKPOINTS });
    const opened = await own.open(registry.mint(path));
    if (opened.kind !== 'opened') throw new Error(`Fixture did not open: ${opened.kind}`);
    const held = new EngineSessions((failure) => logged.push(failure));
    held.hold(opened.docId, { mupdf: await mupdfWriter.open(bytes) });
    const asked: { readonly command: Command; readonly joinsStep: unknown }[] = [];
    const bus = {
      execute: (_sessions: unknown, _context: unknown, command: Command, _inputs: unknown, joinsStep: unknown) => {
        asked.push({ command, joinsStep });
        return Promise.resolve({
          entry: {},
          trimmed: { droppedEntries: 0 },
          drawn: { boxed: [], more: 0, noted: command.kind === 'editTextBlock' ? noted : [] },
          version: 0,
        });
      },
    } as unknown as CommandBus;
    // ON THE TEXT: a highlight (index 0), a square (1) and a sticky note (2); a highlight on another page (3) and one beside
    // the text (4).
    const mark = (page: number, index: number, kind: string, rect: { x0: number; y0: number; x1: number; y1: number }) => ({ page, index, kind, rect });
    const annotations = [
      mark(0, 0, 'highlight', { x0: 80, y0: 640, x1: 200, y1: 652 }),
      mark(0, 1, 'square', { x0: 80, y0: 640, x1: 200, y1: 652 }),
      mark(0, 2, 'sticky-note', { x0: 250, y0: 642, x1: 270, y1: 650 }),
      mark(1, 0, 'highlight', { x0: 80, y0: 640, x1: 200, y1: 652 }),
      mark(0, 3, 'highlight', { x0: 400, y0: 640, x1: 500, y1: 652 }),
    ];
    const link = (rect: { x0: number; y0: number; x1: number; y1: number }) => ({ kind: 'external', uri: 'https://example.org/', bounds: rect, rect, outline: 'none' });
    const commands = new DocumentCommands({
      ...INERT,
      documents: own,
      bus,
      engine: held,
      annotations: () => Promise.resolve({ annotations: annotations as never, truncated: false }),
      // A LINK ON THE TEXT (0) and one above it (1).
      pageLinks: () => Promise.resolve({ links: [link({ x0: 90, y0: 641, x1: 150, y1: 651 }), link({ x0: 90, y0: 700, x1: 150, y1: 710 })] as never, truncated: false }),
    });
    const edit: Command = {
      kind: 'editTextBlock',
      page: 0,
      runs: [1],
      lineStarts: [0],
      blockStarts: [0],
      text: 'Words',
      textStarts: [0],
      softLines: [],
      fit: 'reflow',
      version: asDocVersion(0),
    };
    await commands.execute(opened.docId, edit);
    return asked;
  }

  it('LOGS a writer defect a kept edit’s checks noted, as a shell failure, and the edit stands (ADR-0270)', async () => {
    const logged: { readonly event: string; readonly detail: string }[] = [];
    const asked = await notingEdit(['page 0: MuPDF’s reading does not hold 1 line(s) the edit set'], logged);
    // THE EDIT WAS MADE: nothing refused it.
    expect(asked.map(({ command }) => command.kind)).toStrictEqual(['editTextBlock']);
    expect(logged).toHaveLength(1);
    expect(logged[0]?.event).toBe('edit-writer-defect');
    expect(logged[0]?.detail).toContain('editTextBlock on ');
    expect(logged[0]?.detail).toContain('does not hold 1 line(s)');
  });

  it('CONTROL: an edit whose checks noted nothing logs nothing', async () => {
    const logged: { readonly event: string; readonly detail: string }[] = [];
    await notingEdit([], logged);
    expect(logged).toStrictEqual([]);
  });

  it('an edit sends NOTHING after it: the marks and links on the page stay where they are (ADR-0271 section 11.1)', async () => {
    const asked = await notingEdit([]);
    expect(asked.map(({ command }) => command.kind)).toStrictEqual(['editTextBlock']);
  });
});

describe('composeMarkdownFile: what an import answers before anything is written', () => {
  beforeAll(openDocument);

  /** A source that records what was asked of it, answering from what the case gives. */
  function markdownFrom(
    picked: string | null,
    read: Awaited<ReturnType<ImportSource['read']>>,
  ): { readonly source: ImportSource; readonly calls: string[] } {
    const calls: string[] = [];
    return {
      calls,
      source: {
        pick: () => {
          calls.push('pick');
          return Promise.resolve(picked);
        },
        read: (path) => {
          calls.push(`read:${path}`);
          return Promise.resolve(read);
        },
      },
    };
  }

  const TEXT = { kind: 'read' as const, bytes: new TextEncoder().encode('# Title\n') };
  /** Not the default, so a family dropped on the way to the composer reads as the default and fails. */
  const CHOSEN = { family: 'Tinos', work: WORK };

  it('REFUSES BEFORE THE PICKER where no compose host can exist', async () => {
    // THE DECISION IS THE CALL NOT MADE: an answer of `engine-unavailable` after a
    // picker would read the same at the boundary, and would have asked a person to
    // choose a file for an import that could not happen.
    const markdown = markdownFrom('notes.md', TEXT);
    const commands = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      imports: { markdown: markdown.source, csv: noImportFile },
      compose: null,
    });

    await expect(commands.composeImportFile('markdown', CHOSEN)).rejects.toBeInstanceOf(EngineUnavailableError);
    expect(markdown.calls).toStrictEqual([]);
  });

  it('REFUSES A CLOSED TARGET before the picker, for append', async () => {
    const markdown = markdownFrom('notes.md', TEXT);
    const commands = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      imports: { markdown: markdown.source, csv: noImportFile },
      compose: () => Promise.reject(new Error('this case composes nothing')),
    });

    await expect(commands.composeImportFile('markdown', { ...CHOSEN, target: asDocId('never-opened') , work: WORK })).rejects.toBeInstanceOf(
      DocumentNotOpenError,
    );
    expect(markdown.calls).toStrictEqual([]);
  });

  it('answers the bound, not the file, when the read refuses it — and composes nothing', async () => {
    const composed: number[] = [];
    const markdown = markdownFrom('notes.md', { kind: 'too-large', byteLength: MAX_MARKDOWN_BYTES + 1 });
    const commands = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      imports: { markdown: markdown.source, csv: noImportFile },
      compose: (_format, source) => {
        composed.push(source.length);
        return Promise.reject(new Error('unreachable'));
      },
    });

    // THE LIMIT IS MAIN'S CONSTANT, and the FILE'S SIZE rides beside it (the owner's O10: a limit's message gives the
    // file's size), never in its place.
    expect(await commands.composeImportFile('markdown', CHOSEN)).toStrictEqual({
      kind: 'too-large',
      limitBytes: MAX_MARKDOWN_BYTES,
      fileBytes: MAX_MARKDOWN_BYTES + 1,
    });
    expect(markdown.calls).toStrictEqual(['pick', 'read:notes.md']);
    expect(composed).toStrictEqual([]);
  });

  it('CARRIES THE HOST’S REFUSAL AND ITS LINE, and asks for no destination', async () => {
    // A CSV, whose composer refuses a malformed record by its line: the refusal this case carries is one its route can
    // make. It drove the Markdown route with `malformed-csv` until 2026-10-17 (SSSSSSS-22), a reason Markdown, which has
    // no grammar a source can break, never gives.
    const csv = markdownFrom('table.csv', TEXT);
    const pages: unknown[] = [];
    const families: string[] = [];
    const commands = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      imports: { markdown: noImportFile, csv: csv.source },
      // `noCopying` rejects its picker, so a refusal that went on to ask for a
      // destination fails here rather than answering.
      compose: (_format, _source, page, family) => {
        pages.push(page);
        families.push(family);
        return Promise.resolve({ kind: 'refused', reason: 'malformed-csv', line: 7, item: null });
      },
    });

    expect(await commands.composeImportFile('csv', CHOSEN)).toStrictEqual({
      kind: 'composition-refused',
      reason: 'malformed-csv',
      line: 7,
      file: null,
    });
    // US LETTER, the one size both routes compose at, stated in points.
    expect(pages).toStrictEqual([{ width: 612, height: 792 }]);
    // THE FAMILY THE PERSON CHOSE reaches the composer (D1), never the default.
    expect(families).toStrictEqual(['Tinos']);
  });

  it('CONTROL: a dismissed picker reads nothing and composes nothing', async () => {
    const composed: number[] = [];
    const markdown = markdownFrom(null, TEXT);
    const commands = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      imports: { markdown: markdown.source, csv: noImportFile },
      compose: (_format, source) => {
        composed.push(source.length);
        return Promise.reject(new Error('unreachable'));
      },
    });

    expect(await commands.composeImportFile('markdown', CHOSEN)).toStrictEqual({ kind: 'cancelled' });
    expect(markdown.calls).toStrictEqual(['pick']);
    expect(composed).toStrictEqual([]);
  });

  it('A CSV IMPORT uses the CSV picker and the CSV bound, and asks the composer for CSV', async () => {
    // THE FORMAT IS THE DECISION, three ways at once: which picker opened, which limit
    // a refusal carries, and which format reached the composer. A command that used
    // Markdown's source or bound for CSV would answer plausibly on every other case.
    const markdown = markdownFrom('notes.md', TEXT);
    const csv = markdownFrom('table.csv', { kind: 'too-large', byteLength: MAX_CSV_BYTES + 1 });
    const formats: string[] = [];
    const commands = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      imports: { markdown: markdown.source, csv: csv.source },
      compose: (format) => {
        formats.push(format);
        return Promise.reject(new Error('unreachable'));
      },
    });

    // NO PARTS COMPOSER HERE (`INERT`), so the bound is still answered: the parts route is the next describe's.
    expect(await commands.composeImportFile('csv', CHOSEN)).toStrictEqual({
      kind: 'too-large',
      limitBytes: MAX_CSV_BYTES,
      fileBytes: MAX_CSV_BYTES + 1,
    });
    expect(csv.calls).toStrictEqual(['pick', 'read:table.csv']);
    expect(markdown.calls).toStrictEqual([]);
    expect(formats).toStrictEqual([]);

    // AND A CSV SOURCE THAT READS reaches the composer as CSV.
    const readable = markdownFrom('table.csv', { kind: 'read', bytes: new TextEncoder().encode('a,b\n') });
    const second = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      imports: { markdown: markdown.source, csv: readable.source },
      compose: (format) => {
        formats.push(format);
        return Promise.resolve({ kind: 'refused', reason: 'nothing-to-draw', line: null, item: null });
      },
    });
    expect(await second.composeImportFile('csv', CHOSEN)).toStrictEqual({
      kind: 'composition-refused',
      reason: 'nothing-to-draw',
      line: null,
      file: null,
    });
    expect(formats).toStrictEqual(['csv']);
  });
});

describe('DocumentCommands.composeImageFiles', () => {
  beforeAll(openDocument);

  /** An image source recording every call, with each file's size from a table. */
  function imagesFrom(
    picked: readonly string[] | null,
    sizeOf: (path: string) => number | null,
  ): { readonly source: ImageFilesSource; readonly calls: string[] } {
    const calls: string[] = [];
    return {
      calls,
      source: {
        pick: () => {
          calls.push('pick');
          return Promise.resolve(picked);
        },
        size: (path) => {
          calls.push(`size:${path}`);
          return Promise.resolve(sizeOf(path));
        },
        read: (path) => {
          calls.push(`read:${path}`);
          return Promise.resolve({ kind: 'read' as const, bytes: new TextEncoder().encode(path) });
        },
      },
    };
  }

  function commandsWith(
    images: ImageFilesSource,
    composeImages: DocumentCommandsParts['composeImages'],
  ): DocumentCommands {
    return new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      imageFiles: images,
      composeImages,
    });
  }

  it('REFUSES BEFORE THE PICKER where no compose host can exist', async () => {
    const images = imagesFrom(['a.png'], () => 1);
    await expect(commandsWith(images.source, null).composeImageFiles(WORK)).rejects.toBeInstanceOf(
      EngineUnavailableError,
    );
    expect(images.calls).toStrictEqual([]);
  });

  it('makes pages in NAME ORDER with digits as numbers, and names the file a refusal is about', async () => {
    // THE PICKER'S ORDER IS DELIBERATELY NOT NAME ORDER, and plain string order would
    // put `scan 10` before `scan 2`. The host refuses POSITION 3, so only a command that
    // sent the sorted list and mapped back through it names `scan 10.png`.
    const images = imagesFrom(['C:\\s\\scan 10.png', 'C:\\s\\scan 2.jpg', 'C:\\s\\Scan 1.JPEG'], () => 8);
    const sent: string[] = [];
    const commands = commandsWith(images.source, async (items) => {
      for (const item of items) {
        const read = await item.read();
        if (read.kind !== 'read') throw new Error('the fixture reads every file');
        sent.push(`${item.mediaType}:${new TextDecoder().decode(read.bytes)}`);
      }
      return { kind: 'refused', reason: 'too-many-pixels', line: null, item: 3 };
    });

    // `noCopying` rejects its picker, so a refusal that went on to ask for a destination
    // fails here rather than answering.
    expect(await commands.composeImageFiles(WORK)).toStrictEqual({
      kind: 'composition-refused',
      reason: 'too-many-pixels',
      line: null,
      file: 'scan 10.png',
    });
    expect(sent).toStrictEqual([
      'image/jpeg:C:\\s\\Scan 1.JPEG',
      'image/jpeg:C:\\s\\scan 2.jpg',
      'image/png:C:\\s\\scan 10.png',
    ]);
  });

  it('decides every bound it can BEFORE ANY FILE IS READ, and composes nothing', async () => {
    // THE DECISION IS THE CALLS NOT MADE. Each refusal below is also what the host or
    // the bounded read would eventually say, so only the absent `read:` calls separate
    // deciding up front from finding out later.
    let composed = 0;
    const composer: DocumentCommandsParts['composeImages'] = () => {
      composed += 1;
      return Promise.reject(new Error('unreachable'));
    };

    const many = imagesFrom(
      Array.from({ length: MAX_IMPORT_IMAGES + 1 }, (_, at) => `${String(at)}.png`),
      () => 1,
    );
    expect(await commandsWith(many.source, composer).composeImageFiles(WORK)).toStrictEqual({
      kind: 'too-many-images',
      limit: MAX_IMPORT_IMAGES,
    });
    expect(many.calls).toStrictEqual(['pick']);

    const gif = imagesFrom(['a.png', 'b.gif'], () => 1);
    expect(await commandsWith(gif.source, composer).composeImageFiles(WORK)).toStrictEqual({
      kind: 'composition-refused',
      reason: 'image-unreadable',
      line: null,
      file: 'b.gif',
    });

    const oneLarge = imagesFrom(['a.png', 'b.png'], (path) => (path === 'b.png' ? MAX_PAGE_IMAGE_BYTES + 1 : 1));
    expect(await commandsWith(oneLarge.source, composer).composeImageFiles(WORK)).toStrictEqual({
      kind: 'too-large',
      limitBytes: MAX_PAGE_IMAGE_BYTES,
      fileBytes: MAX_PAGE_IMAGE_BYTES + 1,
    });

    // EVERY FILE AT ITS OWN BOUND, and the set past its one total: the set is refused, NAMING THE WHOLE SET. Six files
    // where the total is crossed at the fifth, so a refusal that named the running sum where it crossed says five.
    const perFile = MAX_PAGE_IMAGE_BYTES;
    const set = imagesFrom(['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'e.jpg', 'f.jpg'], () => perFile);
    expect(5 * perFile).toBeGreaterThan(MAX_IMPORT_IMAGE_BYTES);
    expect(await commandsWith(set.source, composer).composeImageFiles(WORK)).toStrictEqual({
      kind: 'images-too-large',
      setBytes: 6 * perFile,
      limitBytes: MAX_IMPORT_IMAGE_BYTES,
    });

    const unstated = imagesFrom(['a.png'], () => null);
    expect(await commandsWith(unstated.source, composer).composeImageFiles(WORK)).toStrictEqual({
      kind: 'unreadable',
    });

    const reads = [...many.calls, ...gif.calls, ...oneLarge.calls, ...set.calls, ...unstated.calls];
    expect(reads.filter((call) => call.startsWith('read:'))).toStrictEqual([]);
    expect(composed).toBe(0);
  });

  describe('THE SET\'S ONE TOTAL, 1 GiB of pictures (the owner\'s question 8, 2026-10-18)', () => {
    /** The composer's view of an import: the files it was handed, after every bound main holds. */
    function reaching(names: readonly string[], sizeOf: (path: string) => number) {
      const images = imagesFrom(names, sizeOf);
      const sent: string[] = [];
      const commands = commandsWith(images.source, (items) => {
        for (const item of items) sent.push(item.mediaType);
        return Promise.resolve({ kind: 'refused', reason: 'image-unreadable', line: null, item: 1 });
      });
      return { commands, images, sent };
    }

    it('a set AT the total reaches the composer whole, every picture at its own bound', async () => {
      // THE TOTAL IS A WHOLE NUMBER OF PAGE BOUNDS, so a set of pictures each at its own bound can sit exactly on it.
      expect(MAX_IMPORT_IMAGE_BYTES % MAX_PAGE_IMAGE_BYTES).toBe(0);
      const count = MAX_IMPORT_IMAGE_BYTES / MAX_PAGE_IMAGE_BYTES;
      const names = Array.from({ length: count }, (_, at) => `${String(at)}.jpg`);
      const { commands, sent } = reaching(names, () => MAX_PAGE_IMAGE_BYTES);
      expect((await commands.composeImageFiles(WORK)).kind).toBe('composition-refused');
      expect(sent).toStrictEqual(names.map(() => 'image/jpeg'));
    });

    it('a set ONE BYTE past the total is refused before any read, naming both figures', async () => {
      const count = MAX_IMPORT_IMAGE_BYTES / MAX_PAGE_IMAGE_BYTES;
      const names = [...Array.from({ length: count }, (_, at) => `${String(at)}.jpg`), 'z.png'];
      const { commands, images, sent } = reaching(names, (path) => (path === 'z.png' ? 1 : MAX_PAGE_IMAGE_BYTES));
      expect(await commands.composeImageFiles(WORK)).toStrictEqual({
        kind: 'images-too-large',
        setBytes: MAX_IMPORT_IMAGE_BYTES + 1,
        limitBytes: MAX_IMPORT_IMAGE_BYTES,
      });
      expect(images.calls.filter((call) => call.startsWith('read:'))).toStrictEqual([]);
      expect(sent).toStrictEqual([]);
    });

    it('CONTROL: a set past the 256 MiB total this replaces now reaches the composer', async () => {
      // FIVE PICTURES just past a fifth of 256 MiB each: the old total refused this set up front.
      const perFile = Math.floor((256 * 1024 * 1024) / 5) + 1;
      const names = ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'e.jpg'];
      const { commands, sent } = reaching(names, () => perFile);
      expect(5 * perFile).toBeGreaterThan(256 * 1024 * 1024);
      expect((await commands.composeImageFiles(WORK)).kind).toBe('composition-refused');
      expect(sent).toHaveLength(5);
    });
  });

  it('a picture AT the page bound, past the 64 MiB a placed picture may be, is read and composed (DDDDDDDD-10)', async () => {
    // AN A3 PAGE AT 600 DPI as a PNG sits between the two bounds, so a per-file check still on MAX_IMAGE_BYTES refuses
    // this file as too-large and never reaches the composer: the composer's call is what separates the two.
    expect(MAX_PAGE_IMAGE_BYTES).toBeGreaterThan(MAX_IMAGE_BYTES);
    const images = imagesFrom(['a3.png'], () => MAX_PAGE_IMAGE_BYTES);
    const sent: string[] = [];
    const commands = commandsWith(images.source, (items) => {
      for (const item of items) sent.push(item.mediaType);
      return Promise.resolve({ kind: 'refused', reason: 'too-many-pixels', line: null, item: 1 });
    });
    expect(await commands.composeImageFiles(WORK)).toStrictEqual({
      kind: 'composition-refused',
      reason: 'too-many-pixels',
      line: null,
      file: 'a3.png',
    });
    expect(sent).toStrictEqual(['image/png']);
  });

  it('CONTROL: a dismissed picker, or an empty pick, sizes nothing and composes nothing', async () => {
    for (const picked of [null, []]) {
      const images = imagesFrom(picked, () => 1);
      const commands = commandsWith(images.source, () => Promise.reject(new Error('unreachable')));
      expect(await commands.composeImageFiles(WORK)).toStrictEqual({ kind: 'cancelled' });
      expect(images.calls).toStrictEqual(['pick']);
    }
  });

  it('THROWS for a refused position past the list it sent, rather than naming some file', async () => {
    const images = imagesFrom(['a.png'], () => 1);
    const commands = commandsWith(images.source, () =>
      Promise.resolve({ kind: 'refused', reason: 'image-unreadable', line: null, item: 2 }),
    );
    await expect(commands.composeImageFiles(WORK)).rejects.toThrow('image 2 of 1');
  });
});

describe('DocumentCommands.composeCapturedFrames', () => {
  beforeAll(openDocument);

  const FRAME = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0x01);

  it('REFUSES BEFORE COMPOSING where no compose host can exist', async () => {
    const commands = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      composeImages: null,
    });
    await expect(commands.composeCapturedFrames([FRAME], WORK)).rejects.toBeInstanceOf(EngineUnavailableError);
  });

  it('composes every frame AS JPEG, in order, and a refusal names no file and asks for no destination', async () => {
    // TWO FRAMES THAT DIFFER, so a binding that sent one frame twice is visible. `noCopying`
    // rejects its picker, so a refusal that went on to ask for a destination fails here.
    const second = Uint8Array.of(0xff, 0xd8, 0xff, 0xdb, 0x02);
    const sent: string[] = [];
    const commands = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      composeImages: async (items) => {
        for (const item of items) {
          const read = await item.read();
          if (read.kind !== 'read') throw new Error('a frame always reads');
          sent.push(`${item.mediaType}:${[...read.bytes].join(',')}`);
        }
        return { kind: 'refused', reason: 'image-unreadable', line: null, item: 2 };
      },
    });

    expect(await commands.composeCapturedFrames([FRAME, second], WORK)).toStrictEqual({
      kind: 'composition-refused',
      reason: 'image-unreadable',
      line: null,
      file: null,
    });
    expect(sent).toStrictEqual(['image/jpeg:255,216,255,224,1', 'image/jpeg:255,216,255,219,2']);
  });
});

describe('DocumentCommands — a page edited in another application (ADR-0062)', () => {
  /**
   * The copy path over the real disk, `openFromUrl`'s `realSave`.
   *
   * `flushes` counts the flush. It REFUSED until 2026-09-18, asserting *a page sent out flushes
   * no document*; bringing the edit back replaces a page, which PDF.js draws from the bytes, so
   * the reimport now flushes once by design (ADR-0084) and the count keeps the send-out's half.
   */
  function realSave(flushes: DocId[]): SaveSource {
    return {
      deps: {
        checkWriteTarget: () => Promise.reject(new Error('a page sent out writes a copy, never a save')),
        surface: nodeFileSurface,
        names: (target) => siblingNames(target, 1),
        wait: () => Promise.resolve(),
      },
      // BOTH ROUTES ARE COUNTED, for the reason `commandsWith` gives.
      flush: (docId, sessions) => {
        flushes.push(docId);
        return sessionFlush(docId, sessions);
      },
      deliver: (docId, sessions) => {
        flushes.push(docId);
        return sessionFlush(docId, sessions);
      },
      stage: stagingFrom((docId, sessions) => {
        flushes.push(docId);
        return sessionFlush(docId, sessions);
      }),
      provenance: noSaving.provenance,
    };
  }

  /**
   * A watch surface a case drives: the REAL SHA-256 over the real file, with the event and the
   * quiet second supplied by hand, so a save is exact rather than timed.
   */
  function drivenWatch() {
    let onEvent: ((name: string) => void) | null = null;
    let watched = 0;
    let closed = 0;
    const quiet: { run: () => void; live: boolean }[] = [];
    const surface: EditWatchSurface = {
      watchDirectory: (_directory, event) => {
        watched += 1;
        onEvent = event;
        return {
          close: () => {
            closed += 1;
          },
        };
      },
      digest: (path) => nodeEditWatchSurface.digest(path),
      after: (ms, run) => {
        const timer = { run, live: ms === EDIT_QUIET_MS };
        quiet.push(timer);
        return {
          cancel: () => {
            timer.live = false;
          },
        };
      },
    };
    return {
      surface,
      /** An editor's save of `name`: the event, then a quiet second passing. */
      saved: (name: string): void => {
        onEvent?.(name);
        for (const timer of quiet.splice(0)) {
          if (timer.live) {
            timer.live = false;
            timer.run();
          }
        }
      },
      watched: () => watched,
      closed: () => closed,
    };
  }

  /** A three-page target with its own service and registry, so a second document can open beside it. */
  async function target(name: string) {
    const bytes = await pdfBytes();
    const path = join(directory, name);
    writeFileSync(path, bytes);
    const registry = new CapabilityRegistry();
    const documents = new DocumentService(registry, { documentBytesCeiling: AMPLE_CEILING, checkpointDirectory: CHECKPOINTS });
    const outcome = await documents.open(registry.mint(path));
    if (outcome.kind !== 'opened') throw new Error(`the target did not open: ${outcome.kind}`);
    const held = new EngineSessions();
    const session = await mupdfWriter.open(bytes);
    held.hold(outcome.docId, { mupdf: session });
    // THE CURRENT VERSION, read the one way the service offers: a `run` answers the version its
    // work finished at, and an empty work finishes at the version the document is at.
    const { version } = await documents.run(outcome.docId, () => Promise.resolve(null));
    return { registry, documents, held, session, id: outcome.docId, version };
  }

  function commandsFor(
    t: Awaited<ReturnType<typeof target>>,
    destination: string,
    watch: EditWatchSurface,
    open: (path: string) => Promise<string | null>,
  ): { readonly commands: DocumentCommands; readonly picked: string[]; readonly flushes: DocId[] } {
    const picked: string[] = [];
    const flushes: DocId[] = [];
    return {
      picked,
      flushes,
      commands: new DocumentCommands({
        ...INERT,
        documents: t.documents,
        bus: bus(),
        engine: t.held,
        save: realSave(flushes),
        copy: {
          pick: () => Promise.reject(new Error('this case writes no copy')),
          checkTarget: (path, source) => t.documents.checkCopyTarget(path, source),
        },
        externalEdit: {
          pick: (suggested) => {
            picked.push(suggested);
            return Promise.resolve(destination);
          },
          open,
          watch,
        },
      }),
    };
  }

  /** Each page's width, read back through pdf-lib — a different parser than the one that wrote it. */
  async function widths(session: MupdfSession): Promise<number[]> {
    const document = await PDFDocument.load(await mupdfWriter.serialise(session));
    return document.getPages().map((page) => page.getWidth());
  }

  /** The other application's save: a one-page, 300-point-square PDF written over the page sent out. */
  async function editedElsewhere(path: string): Promise<void> {
    const document = await PDFDocument.create();
    document.addPage([300, 300]);
    writeFileSync(path, await document.save());
  }

  /** Opens the edited file beside the target, as the reimport's one open route would. */
  async function openEdited(
    t: Awaited<ReturnType<typeof target>>,
    path: string,
  ): Promise<{ readonly id: DocId; readonly session: MupdfSession }> {
    const outcome = await t.documents.open(t.registry.mint(path));
    if (outcome.kind !== 'opened') throw new Error(`the edited file did not open: ${outcome.kind}`);
    const session = await mupdfWriter.open(readFileSync(path));
    t.held.hold(outcome.docId, { mupdf: session });
    return { id: outcome.docId, session };
  }

  it('REFUSES a name not ending .pdf BEFORE anything is written, and opens and watches nothing', async () => {
    const t = await target('refuse-target.pdf');
    const destination = join(directory, 'page 2.exe');
    const driven = drivenWatch();
    const opened: string[] = [];
    const { commands } = commandsFor(t, destination, driven.surface, (path) => {
      opened.push(path);
      return Promise.resolve(null);
    });

    expect(await commands.editPageExternally(t.id, 1, t.version)).toStrictEqual({ kind: 'not-pdf' });
    // THE DECISION IS WHAT DID NOT HAPPEN: the same refusal after the write would answer the same.
    expect(existsSync(destination)).toBe(false);
    expect(opened).toStrictEqual([]);
    expect(driven.watched()).toBe(0);
  });

  it('SENDS one page as a one-page PDF where the person chose, suggests its number, and opens and watches it', async () => {
    const t = await target('send-target.pdf');
    const destination = join(directory, 'sent page.pdf');
    const driven = drivenWatch();
    const opened: string[] = [];
    const { commands, picked } = commandsFor(t, destination, driven.surface, (path) => {
      opened.push(path);
      return Promise.resolve(null);
    });

    expect(await commands.editPageExternally(t.id, 1, t.version)).toStrictEqual({ kind: 'sent' });
    // A PERSON COUNTS FROM ONE: index 1 is page 2.
    expect(picked).toStrictEqual(['send-target page 2.pdf']);
    expect((await PDFDocument.load(readFileSync(destination))).getPageCount()).toBe(1);
    expect(opened).toStrictEqual([destination]);
    expect(driven.watched()).toBe(1);

    commands.endExternalEdit(t.id);
    expect(driven.closed()).toBe(1);
    await expect(commands.awaitExternalEdit(t.id)).resolves.toBe('ended');
  });

  it('a launch that FAILS closes the watch it started and leaves no page out', async () => {
    const t = await target('launch-target.pdf');
    const driven = drivenWatch();
    const { commands } = commandsFor(t, join(directory, 'unopened.pdf'), driven.surface, () =>
      Promise.resolve('No application is associated with the specified file'),
    );

    expect(await commands.editPageExternally(t.id, 0, t.version)).toStrictEqual({ kind: 'launch-failed' });
    expect(driven.watched()).toBe(1);
    expect(driven.closed()).toBe(1);
    await expect(commands.awaitExternalEdit(t.id)).resolves.toBe('ended');
  });

  it('END TO END: a save in the other application comes back IN PLACE OF the page sent out, and reads back that way', async () => {
    const t = await target('roundtrip-target.pdf');
    const destination = join(directory, 'roundtrip page.pdf');
    const driven = drivenWatch();
    const { commands, flushes } = commandsFor(t, destination, driven.surface, () => Promise.resolve(null));
    try {
      expect(await commands.editPageExternally(t.id, 1, t.version)).toStrictEqual({ kind: 'sent' });
      // SENDING A PAGE OUT FLUSHES NOTHING.
      expect(flushes).toStrictEqual([]);

      // THE WAIT IS OPEN BEFORE THE SAVE, so the edit is announced to it rather than raced.
      const waiting = commands.awaitExternalEdit(t.id);
      await editedElsewhere(destination);
      driven.saved(basename(destination));
      await expect(waiting).resolves.toBe('changed');
      expect(commands.externalEditToReimport(t.id)).toBe(destination);

      const edited = await openEdited(t, destination);
      const applied = await commands.reimportExternalEdit(t.id, edited.id);

      // PAGE 2 IS THE EDIT and the pages either side are untouched, read by a different parser.
      expect(await widths(t.session)).toStrictEqual([612, 300, 612]);
      // AND THE WINDOW IS HANDED IT (ADR-0084): the bytes main serves at the new version, read
      // through the range reader the renderer's transport calls, are the edited document — before
      // this, they were the document as opened, and the edit appeared only after a reopen.
      expect(flushes).toStrictEqual([t.id]);
      const served = readDocumentRange(t.documents, t.id, applied.version, 0, applied.byteLength);
      if (served.kind !== 'bytes') throw new Error(`main refused its own current version: ${served.kind}`);
      const shown = await PDFDocument.load(served.bytes);
      expect(shown.getPages().map((page) => page.getWidth())).toStrictEqual([612, 300, 612]);
      // ACCEPTED: the same save is not offered again.
      expect(commands.externalEditToReimport(t.id)).toBeUndefined();
    } finally {
      commands.endExternalEdit(t.id);
    }
  });

  it('CONTROL: a document that MOVED after the page left is refused inside the lane, and page 2 is untouched', async () => {
    const t = await target('moved-target.pdf');
    const destination = join(directory, 'moved page.pdf');
    const driven = drivenWatch();
    const { commands } = commandsFor(t, destination, driven.surface, () => Promise.resolve(null));
    try {
      expect(await commands.editPageExternally(t.id, 1, t.version)).toStrictEqual({ kind: 'sent' });
      // THE DOCUMENT MOVES while the page is out.
      await commands.execute(t.id, rotateOnce);

      const waiting = commands.awaitExternalEdit(t.id);
      await editedElsewhere(destination);
      driven.saved(basename(destination));
      await expect(waiting).resolves.toBe('changed');

      const edited = await openEdited(t, destination);
      await expect(commands.reimportExternalEdit(t.id, edited.id)).rejects.toThrow(StaleTargetError);
      expect(await widths(t.session)).toStrictEqual([612, 612, 612]);
      // NOT ACCEPTED: nothing came back, so the edit is still the one waiting.
      expect(commands.externalEditToReimport(t.id)).toBe(destination);
    } finally {
      commands.endExternalEdit(t.id);
    }
  });
});

/**
 * ADR-0064's two owed readings, taken through the lane rather than the writer alone:
 * the application's save path with a reopen, and undo removing all five structures.
 *
 * `pageLayerImport.test.ts` proves the writer. What it cannot say is that the command
 * survives the route a person's click takes — the bus resolving the source through
 * `#sourcesFor`, the checkpoint the bus takes because `CommandPrior` is `never`, the
 * save pipeline's flush and rename, and a restore that rebuilds the session.
 */
describe('importPageAsLayer — saved and reopened, and undone, through the lane (ADR-0064)', () => {
  let opened = 0;

  /** A one-page 400 × 200 source with a mark, so its Form XObject has content. */
  async function sourceBytes(): Promise<Uint8Array> {
    const document = await PDFDocument.create();
    document.addPage([400, 200]).drawRectangle({ x: 10, y: 10, width: 50, height: 50 });
    return document.save({ useObjectStreams: false });
  }

  /** A target on disk and a source beside it, one service, both sessions held, a real save and restore. */
  async function twoDocuments() {
    opened += 1;
    const targetPath = join(directory, `layer-target-${String(opened)}.pdf`);
    const sourcePath = join(directory, `layer-source-${String(opened)}.pdf`);
    writeFileSync(targetPath, await pdfBytes());
    writeFileSync(sourcePath, await sourceBytes());

    const registry = new CapabilityRegistry();
    const documents = new DocumentService(registry, { documentBytesCeiling: AMPLE_CEILING, checkpointDirectory: CHECKPOINTS });
    const target = await documents.open(registry.mint(targetPath));
    const source = await documents.open(registry.mint(sourcePath));
    if (target.kind !== 'opened' || source.kind !== 'opened') throw new Error('a fixture did not open');

    const held = new EngineSessions();
    held.hold(target.docId, { mupdf: await mupdfWriter.open(readFileSync(targetPath)) });
    held.hold(source.docId, { mupdf: await mupdfWriter.open(readFileSync(sourcePath)) });

    let restores = 0;
    const flushHeld: DocumentFlush = (docId, sessions) => {
      const mupdf = sessions.mupdf;
      if (mupdf === undefined) throw new Error('the target holds a session');
      // A RELEASED SESSION IS REFUSED, as the host's registry refuses its token: *"This
      // session token was not adopted by this registry, or it has already been
      // released"*. A local session serialises after a recycle all the same, so without
      // this the harness passed the flush of a stale set that the application refused
      // (measured 2026-09-18, undoing a rectangle in the running app).
      if (held.sessions(docId)?.mupdf !== mupdf) {
        throw new Error('flushed a session this document no longer holds');
      }
      return mupdfWriter.serialise(mupdf);
    };
    const commands = new DocumentCommands({
      ...LOCAL_READS,
      documents,
      bus: bus(),
      engine: held,
      save: {
        provenance: ledger(),
        deps: {
          checkWriteTarget: (id) => documents.checkWriteTarget(id),
          surface: nodeFileSurface,
          names: (target) => siblingNames(target, 1),
          wait: () => Promise.resolve(),
        },
        flush: flushHeld,
        deliver: flushHeld,
        // The refresh after an undo stages (ADR-0121 Decision 2), so the stale-session refusal is on it too.
        stage: stagingFrom(flushHeld),
      },
      // THE SUPERVISOR'S OWN RECYCLE, with the checkpoint written where a host's granted
      // directory would be: `DocumentRestore`'s contract, composed locally.
      restore: (id, write) =>
        held.recycle(id, async () => {
          restores += 1;
          const path = join(directory, `layer-restore-${String(opened)}-${String(restores)}.pdf`);
          await write(path);
          return { mupdf: await mupdfWriter.open(readFileSync(path)) };
        }),
    });
    const { version } = await documents.run(target.docId, () => Promise.resolve(null));
    return {
      commands,
      documents,
      held,
      targetPath,
      target: target.docId,
      source: source.docId,
      version,
      restores: () => restores,
    };
  }

  /** The five structures ADR-0064 names, read with pdf-lib — a different parser than the writer. */
  function structures(document: PDFDocument, page: number) {
    const properties = document.catalog.lookupMaybe(PDFName.of('OCProperties'), PDFDict);
    const ocgs = properties?.lookupMaybe(PDFName.of('OCGs'), PDFArray)?.size() ?? 0;
    const order =
      properties?.lookupMaybe(PDFName.of('D'), PDFDict)?.lookupMaybe(PDFName.of('Order'), PDFArray)?.size() ?? 0;

    const node = document.getPage(page).node;
    const xobjects = node
      .lookupMaybe(PDFName.of('Resources'), PDFDict)
      ?.lookupMaybe(PDFName.of('XObject'), PDFDict);
    const entries = xobjects === undefined ? [] : xobjects.keys().map((key) => key.decodeText());

    // EVERY Form XObject carrying `/OC` in the whole file, not only those a page names: an
    // undo that dropped the resource entry and left the object would pass a page-scoped read.
    let governedForms = 0;
    for (const [, object] of document.context.enumerateIndirectObjects()) {
      if (object instanceof PDFRawStream && object.dict.get(PDFName.of('OC')) !== undefined) governedForms += 1;
    }

    const contents = node.get(PDFName.of('Contents'));
    const refs = contents instanceof PDFArray ? contents.asArray() : contents === undefined ? [] : [contents];
    const drawn = refs.some((ref) => {
      const stream = document.context.lookup(ref);
      return (
        stream instanceof PDFRawStream &&
        /\/MonsteraLayer\d+ Do/u.test(new TextDecoder().decode(decodePDFRawStream(stream).decode()))
      );
    });

    return { ocgs, order, entries, governedForms, drawn };
  }

  const PRESENT = { ocgs: 1, order: 1, entries: ['MonsteraLayer0'], governedForms: 1, drawn: true };
  const ABSENT = { ocgs: 0, order: 0, entries: [], governedForms: 0, drawn: false };

  it('SAVED AND REOPENED: the file on disk carries all five, and a new session lists the layer', async () => {
    const t = await twoDocuments();
    // PAGE 1 OF 3, for `pageLayerImport.test.ts`' rotate lesson.
    await t.commands.execute(t.target, {
      kind: 'importPageAsLayer',
      source: t.source,
      sourcePage: 0,
      name: 'Letterhead',
      at: 1,
      version: t.version,
    });

    const saved = await t.commands.save(t.target, { breakSignatures: true });
    expect(saved.kind).toBe('saved');

    // THE FILE, NOT THE SESSION: a save that wrote the original bytes back would leave the
    // session carrying the layer and this reading empty.
    const onDisk = readFileSync(t.targetPath);
    expect(structures(await PDFDocument.load(onDisk), 1)).toStrictEqual(PRESENT);
    expect(structures(await PDFDocument.load(onDisk), 0)).toStrictEqual({ ...ABSENT, ocgs: 1, order: 1, governedForms: 1 });

    // A REOPEN, through a session that never saw the command: the Layers panel's own reader.
    const reopened = await mupdfWriter.open(onDisk);
    try {
      const { layers } = await readLayers(reopened);
      expect(layers.map((layer) => layer.name)).toStrictEqual(['Letterhead']);
    } finally {
      await mupdfWriter.close(reopened);
    }
  });

  it('SAVED TWICE: the second save of the same document is written, not refused as replaced', async () => {
    // THE MEASURED CASE (2026-09-18): a save renames a temporary file over the target, so
    // the file at the path afterwards is a new file. Compared against the identity read at
    // open, the second save was refused as `replaced` — a document could be saved once.
    const t = await twoDocuments();
    await t.commands.execute(t.target, {
      kind: 'importPageAsLayer',
      source: t.source,
      sourcePage: 0,
      name: 'First',
      at: 1,
      version: t.version,
    });
    expect((await t.commands.save(t.target, { breakSignatures: true })).kind).toBe('saved');

    const { version } = await t.documents.run(t.target, () => Promise.resolve(null));
    await t.commands.execute(t.target, { kind: 'importPageAsLayer', source: t.source, sourcePage: 0, name: 'Second', at: 0, version });
    const second = await t.commands.save(t.target, { breakSignatures: true });
    expect(second.kind).toBe('saved');

    // AND THE FILE HOLDS THE SECOND EDIT: a refusal reported as a save would leave it out.
    const reopened = await mupdfWriter.open(readFileSync(t.targetPath));
    try {
      expect((await readLayers(reopened)).layers.map((layer) => layer.name).sort()).toStrictEqual(['First', 'Second']);
    } finally {
      await mupdfWriter.close(reopened);
    }
  });

  it('CONTROL: a file replaced from OUTSIDE between two saves is still refused', async () => {
    // What re-recording the identity must not disarm: the guard exists for this.
    const t = await twoDocuments();
    await t.commands.execute(t.target, {
      kind: 'importPageAsLayer',
      source: t.source,
      sourcePage: 0,
      name: 'First',
      at: 1,
      version: t.version,
    });
    expect((await t.commands.save(t.target, { breakSignatures: true })).kind).toBe('saved');

    // ANOTHER PROGRAM'S SAVE: its own temporary file renamed over the target.
    const outside = `${t.targetPath}.outside`;
    writeFileSync(outside, readFileSync(t.targetPath));
    renameSync(outside, t.targetPath);

    const { version } = await t.documents.run(t.target, () => Promise.resolve(null));
    await t.commands.execute(t.target, { kind: 'importPageAsLayer', source: t.source, sourcePage: 0, name: 'Second', at: 0, version });
    const refused = await t.commands.save(t.target, { breakSignatures: true });
    expect(refused).toMatchObject({ kind: 'refused', verdict: { kind: 'replaced' } });
  });

  it('UNDONE: all five structures are gone, from a checkpoint the lane restored', async () => {
    const t = await twoDocuments();
    await t.commands.execute(t.target, {
      kind: 'importPageAsLayer',
      source: t.source,
      sourcePage: 0,
      name: 'Letterhead',
      at: 1,
      version: t.version,
    });

    // THE CONTROL FOR THE ABSENCE BELOW, read from the same session and the same reader: an
    // import that wrote nothing would make every "gone" hold before the undo ran.
    const before = t.held.sessions(t.target)?.mupdf;
    if (before === undefined) throw new Error('the target holds a session');
    expect(structures(await PDFDocument.load(await mupdfWriter.serialise(before)), 1)).toStrictEqual(PRESENT);

    const undone = await t.commands.undo(t.target);
    if (undone === undefined) throw new Error('the undo stepped nothing');

    // THE RESTORE RAN: undo reversed a checkpoint, not an inverse nobody captured.
    expect(t.restores()).toBe(1);
    const after = t.held.sessions(t.target)?.mupdf;
    if (after === undefined) throw new Error('the restore held no session');
    expect(structures(await PDFDocument.load(await mupdfWriter.serialise(after)), 1)).toStrictEqual(ABSENT);
    expect(await readLayers(after)).toStrictEqual({ layers: [], truncated: false });

    // AND THE WINDOW IS HANDED THE RESTORED DOCUMENT (ADR-0084): the bytes main serves at the
    // undo's version, taken from the session the restore REBUILT — the flush above refuses the
    // one it released, which is the failure the running application met.
    const served = readDocumentRange(t.documents, t.target, undone.version, 0, undone.byteLength);
    if (served.kind !== 'bytes') throw new Error(`main refused its own current version: ${served.kind}`);
    expect(structures(await PDFDocument.load(served.bytes), 1)).toStrictEqual(ABSENT);
  });
});

describe('DocumentCommands.openFromUrl', () => {
  beforeAll(openDocument);

  /** A save source over the real disk, for the cases that write a fetched body. */
  function realSave(): SaveSource {
    return {
      deps: {
        checkWriteTarget: () => Promise.reject(new Error('a fetch writes a copy, never a save')),
        surface: nodeFileSurface,
        names: (target) => siblingNames(target, 1),
        wait: () => Promise.resolve(),
      },
      flush: () => Promise.reject(new Error('a fetch flushes no document')),
      deliver: () => Promise.reject(new Error('a fetch flushes no document')),
      stage: () => Promise.reject(new Error('a fetch flushes no document')),
      provenance: noSaving.provenance,
    };
  }

  function commandsFetching(
    fetchUrl: DocumentCommandsParts['fetchUrl'],
    destination: string,
  ): { readonly commands: DocumentCommands; readonly picked: string[] } {
    const picked: string[] = [];
    const copy: CopySource = {
      pick: (suggested) => {
        picked.push(suggested);
        return Promise.resolve(destination);
      },
      checkTarget: () => Promise.resolve({ kind: 'writable' }),
    };
    return {
      picked,
      commands: new DocumentCommands({
        ...INERT,
        documents: service,
        bus: bus(),
        engine: engine(),
        save: realSave(),
        copy,
        fetchUrl,
      }),
    };
  }

  async function* body(...parts: string[]): AsyncIterable<Uint8Array> {
    for (const part of parts) {
      await Promise.resolve();
      yield new TextEncoder().encode(part);
    }
  }

  it('REFUSES a blocked address BEFORE the save dialog, and fetches nothing', async () => {
    // THE DECISION IS THE CALLS NOT MADE: the same refusal after a save dialog would read
    // the same at the boundary, and would have asked a person to name a file for nothing.
    let fetched = 0;
    const { commands, picked } = commandsFetching(() => {
      fetched += 1;
      return Promise.resolve(body('%PDF-'));
    }, join(directory, 'never.pdf'));

    expect(await commands.openFromUrl('https://127.0.0.1/a.pdf', WORK)).toStrictEqual({
      kind: 'url-refused',
      reason: 'blocked-address',
    });
    expect(await commands.openFromUrl('http://example.com/a.pdf', WORK)).toStrictEqual({
      kind: 'url-refused',
      reason: 'not-https',
    });
    expect(picked).toStrictEqual([]);
    expect(fetched).toBe(0);
  });

  it('writes a fetched body to the chosen destination, byte for byte, suggesting its name', async () => {
    const destination = join(directory, 'fetched-report.pdf');
    const { commands, picked } = commandsFetching(
      () => Promise.resolve(body('%PDF-1.7 ', 'the body')),
      destination,
    );

    expect(await commands.openFromUrl('https://example.com/files/Q3%20report.pdf', WORK)).toStrictEqual({
      kind: 'written',
      destination,
    });
    expect(readFileSync(destination, 'latin1')).toBe('%PDF-1.7 the body');
    expect(picked).toStrictEqual(['Q3 report.pdf']);
  });

  it('answers a guard refusal met WHILE THE BODY ARRIVES by its reason, leaving no file and no temp', async () => {
    const destination = join(directory, 'too-large.pdf');
    async function* refusing(): AsyncIterable<Uint8Array> {
      yield new TextEncoder().encode('%PDF-1.7 ');
      await Promise.resolve();
      throw new UrlFetchRefused('too-large', 'refused for the case');
    }
    const { commands } = commandsFetching(() => Promise.resolve(refusing()), destination);

    expect(await commands.openFromUrl('https://example.com/big.pdf', WORK)).toStrictEqual({
      kind: 'url-refused',
      reason: 'too-large',
    });
    expect(existsSync(destination)).toBe(false);
    expect(existsSync(siblingNames(destination, 1).temp)).toBe(false);
  });

  it('CONTROL: a failure that is NOT the guard’s propagates, rather than blaming the address', async () => {
    const { commands } = commandsFetching(
      () => Promise.reject(new Error('a defect in this build')),
      join(directory, 'defect.pdf'),
    );
    await expect(commands.openFromUrl('https://example.com/a.pdf', WORK)).rejects.toThrow('a defect in this build');
  });
});

describe('DocumentCommands.convertOfficeFile (ADR-0120)', () => {
  beforeAll(openDocument);

  /** Everything the case records: the source's calls, the conversions, the destinations asked, the discards. */
  interface Recorded {
    readonly calls: string[];
    readonly converted: string[];
    readonly asked: string[];
    discards: number;
  }

  function officeCommands(options: {
    readonly picked: string | null;
    readonly read?: Awaited<ReturnType<ImportSource['read']>>;
    readonly convert?: 'converts' | 'refuses';
    readonly destination?: string | null;
    readonly contested?: boolean;
    readonly unavailable?: boolean;
    /** Rows of a workbook the converter says the PDF does not hold. */
    readonly missing?: readonly { sheet: string; from: number; to: number }[];
  }): { readonly commands: DocumentCommands; readonly recorded: Recorded } {
    const recorded: Recorded = { calls: [], converted: [], asked: [], discards: 0 };
    const source: ImportSource = {
      pick: () => {
        recorded.calls.push('pick');
        return Promise.resolve(options.picked);
      },
      read: (path) => {
        recorded.calls.push(`read:${path}`);
        return Promise.resolve(options.read ?? { kind: 'read', bytes: new TextEncoder().encode('PK office') });
      },
    };
    async function* pdf(): AsyncIterable<Uint8Array> {
      await Promise.resolve();
      yield new TextEncoder().encode('%PDF-1.7 from x2t');
    }
    const copy: CopySource = {
      pick: (suggested) => {
        recorded.asked.push(suggested);
        return Promise.resolve(options.destination === undefined ? null : options.destination);
      },
      checkTarget: () =>
        Promise.resolve(options.contested === true ? { kind: 'contested', others: [asDocId('other')] } : { kind: 'writable' }),
    };
    return {
      recorded,
      commands: new DocumentCommands({
        ...INERT,
        documents: service,
        bus: bus(),
        engine: engine(),
        save: {
          provenance: ledger(),
          deps: {
            checkWriteTarget: () => Promise.reject(new Error('an import writes a copy, never a save')),
            surface: nodeFileSurface,
            names: (target) => siblingNames(target, 1),
            wait: () => Promise.resolve(),
          },
          flush: () => Promise.reject(new Error('an import flushes no document')),
          deliver: () => Promise.reject(new Error('an import flushes no document')),
          stage: () => Promise.reject(new Error('an import flushes no document')),
        },
        copy,
        officeImport:
          options.unavailable === true
            ? null
            : {
                source,
                convert: (format, file) => {
                  recorded.converted.push(`${format}:${new TextDecoder().decode(file)}`);
                  if (options.convert === 'refuses') {
                    return Promise.reject(new OfficeConversionFailedError({ stage: 'exit-code', code: 80, said: null }));
                  }
                  return Promise.resolve({
                    output: pdf(),
                    discard: () => {
                      recorded.discards += 1;
                    },
                    missing: options.missing ?? [],
                  });
                },
              },
      }),
    };
  }

  it('REFUSES BEFORE THE PICKER where no converter can run', async () => {
    const { commands, recorded } = officeCommands({ picked: 'C:\\a.docx', unavailable: true });
    await expect(commands.convertOfficeFile(WORK)).rejects.toBeInstanceOf(EngineUnavailableError);
    expect(recorded.calls).toStrictEqual([]);
  });

  it('converts the picked file by its extension, streams the PDF where the person chose, and suggests its name', async () => {
    const destination = join(directory, 'Quarterly.pdf');
    const { commands, recorded } = officeCommands({ picked: 'C:\\Reports\\Quarterly.PPTX', destination });

    expect(await commands.convertOfficeFile(WORK)).toStrictEqual({ kind: 'written', destination, missing: [] });
    expect(readFileSync(destination, 'latin1')).toBe('%PDF-1.7 from x2t');
    expect(recorded.converted).toStrictEqual(['pptx:PK office']);
    expect(recorded.asked).toStrictEqual(['Quarterly.pdf']);
  });

  it('carries the rows a workbook lacks from the converter to its answer (decision C)', async () => {
    const destination = join(directory, 'Budget.pdf');
    const missing = [{ sheet: 'Data', from: 38_251, to: 50_000 }];
    const { commands } = officeCommands({ picked: 'C:\\Reports\\Budget.xlsx', destination, missing });

    expect(await commands.convertOfficeFile(WORK)).toStrictEqual({ kind: 'written', destination, missing });
  });

  it('REFUSES a name that is not one of the import formats, and reads nothing', async () => {
    // AN .rtf, which x2t reads and this import does not offer: `.doc` stood here until the binary formats were added (N6).
    // A DESTINATION IN THIS CASE'S FOLDER, never a relative name: a refusal that regressed into a write would land in
    // the working directory, which is the repository root (EEEEEEEE-11), and be asserted by nothing.
    const destination = join(directory, 'never-written.pdf');
    const { commands, recorded } = officeCommands({ picked: 'C:\\Reports\\old.rtf', destination });

    expect(await commands.convertOfficeFile(WORK)).toStrictEqual({ kind: 'unreadable' });
    // THE DECISION IS THE READ NOT MADE: the extension names x2t's input, so a file of another kind never reaches it.
    expect(recorded.calls).toStrictEqual(['pick']);
    expect(recorded.converted).toStrictEqual([]);
    expect(existsSync(destination)).toBe(false);
  });

  it('answers the contract’s bound AND the file’s size, each as itself, and converts nothing', async () => {
    // TWO NUMBERS THAT DIFFER, so a handler that answered one where the other belongs is told apart.
    const { commands, recorded } = officeCommands({
      picked: 'C:\\big.docx',
      read: { kind: 'too-large', byteLength: MAX_OFFICE_IMPORT_BYTES + 4096 },
    });

    expect(await commands.convertOfficeFile(WORK)).toStrictEqual({
      kind: 'too-large',
      limitBytes: MAX_OFFICE_IMPORT_BYTES,
      fileBytes: MAX_OFFICE_IMPORT_BYTES + 4096,
    });
    expect(recorded.converted).toStrictEqual([]);
  });

  it('answers a converter refusal WITHOUT asking for a destination', async () => {
    const destination = join(directory, 'never-written.pdf');
    const { commands, recorded } = officeCommands({ picked: 'C:\\broken.xlsx', convert: 'refuses', destination });

    expect(await commands.convertOfficeFile(WORK)).toStrictEqual({ kind: 'conversion-failed' });
    expect(recorded.asked).toStrictEqual([]);
    expect(existsSync(destination)).toBe(false);
  });

  it('DISCARDS the converted PDF unread when the person cancels the save dialog', async () => {
    const { commands, recorded } = officeCommands({ picked: 'C:\\a.docx', destination: null });

    expect(await commands.convertOfficeFile(WORK)).toStrictEqual({ kind: 'cancelled' });
    expect(recorded.discards).toBe(1);
  });

  it('DISCARDS it when another open document holds the destination, and writes nothing', async () => {
    const destination = join(directory, 'held.pdf');
    const { commands, recorded } = officeCommands({ picked: 'C:\\a.docx', destination, contested: true });

    expect(await commands.convertOfficeFile(WORK)).toStrictEqual({ kind: 'destination-contested', openElsewhere: 1 });
    expect(existsSync(destination)).toBe(false);
    expect(recorded.discards).toBe(1);
  });

  it('CONTROL: a failure that is NOT the converter’s propagates, rather than blaming the file', async () => {
    const broken = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      officeImport: {
        source: { pick: () => Promise.resolve('C:\\a.docx'), read: () => Promise.resolve({ kind: 'read', bytes: new Uint8Array(1) }) },
        convert: () => Promise.reject(new Error('a defect in this build')),
      },
    });
    await expect(broken.convertOfficeFile(WORK)).rejects.toThrow('a defect in this build');
  });
});

describe('suggestedUrlName', () => {
  it('takes the last path segment, decoded, as a PDF name — and the whole host with no path', () => {
    expect(suggestedUrlName(new URL('https://example.com/files/Q3%20report.pdf'))).toBe('Q3 report.pdf');
    expect(suggestedUrlName(new URL('https://example.com/download.php?id=1'))).toBe('download.pdf');
    expect(suggestedUrlName(new URL('https://example.com/'))).toBe('example.com.pdf');
    // A SEPARATOR DECODED FROM THE PATH would suggest a folder, so it is replaced.
    expect(suggestedUrlName(new URL('https://example.com/a%2Fb.pdf'))).toBe('a_b.pdf');
    // A MALFORMED ESCAPE keeps the segment as written rather than throwing.
    expect(suggestedUrlName(new URL('https://example.com/100%25%E0.pdf'))).toBe('100%25%E0.pdf');
  });
});

describe('suggestedComposedName', () => {
  it('takes the file name after either separator and replaces its extension', () => {
    expect(suggestedComposedName('C:\\notes\\draft.md')).toBe('draft.pdf');
    expect(suggestedComposedName('/home/someone/read.me.markdown')).toBe('read.me.pdf');
    expect(suggestedComposedName('C:\\notes\\README')).toBe('README.pdf');
    // A NAME THAT IS ONLY AN EXTENSION keeps it, rather than suggesting a hidden `.pdf`.
    expect(suggestedComposedName('C:\\notes\\.md')).toBe('.md.pdf');
  });
});

/**
 * A document opened with its password leaves no unprotected copy on disk, and no trace of the password once it closes
 * ([ADR-0171](../../../docs/DECISIONS/0171-the-password-is-held-in-main-while-the-document-is-open.md) Decision 6).
 *
 * The document is generated and encrypted here with AES-256 and both passwords, never a person's file. Everything main
 * writes for it goes under one root: the file and its save's backup, the service's checkpoints, and the snapshot each
 * restore writes, as the supervisor's recycle writes one. The engine is MuPDF in this process; PDFium's output is
 * `proof:pdfiumcommand`'s case, and the rewriter's and the inline-image keeper's are `proof:shimpassword`'s.
 *
 * Each scan carries its own positive control, run on the same root: a plaintext PDF planted there is reported, and the
 * password planted in a file there is found, in both encodings.
 */
describe('a document opened with its password: no unprotected copy, and no password left after close', () => {
  const USER = 'sample-user-0171-d6';
  const OWNER = 'sample-owner-0171-d6';

  /** Every file under `root`, recursively. */
  function filesUnder(root: string): string[] {
    return readdirSync(root, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? filesUnder(join(root, entry.name)) : [join(root, entry.name)],
    );
  }

  /** The PDFs under `root` and which of them open with no password. */
  async function unprotectedPdfs(root: string): Promise<{ readonly pdfs: number; readonly open: readonly string[] }> {
    const open: string[] = [];
    let pdfs = 0;
    for (const path of filesUnder(root)) {
      const bytes = new Uint8Array(readFileSync(path));
      if (!Buffer.from(bytes.subarray(0, 5)).equals(Buffer.from('%PDF-'))) continue;
      pdfs += 1;
      try {
        await mupdfWriter.close(await mupdfWriter.open(bytes));
        open.push(basename(path));
      } catch (thrown) {
        if (!(thrown instanceof DocumentLocked)) throw thrown;
      }
    }
    return { pdfs, open };
  }

  /** The files under `root` holding either password, in UTF-8 or in UTF-16LE. */
  function filesHoldingAPassword(root: string): string[] {
    const needles = [USER, OWNER].flatMap((password) => [Buffer.from(password, 'utf8'), Buffer.from(password, 'utf16le')]);
    return filesUnder(root).filter((path) => {
      const bytes = readFileSync(path);
      return needles.some((needle) => bytes.includes(needle));
    });
  }

  it('edits, checkpoints, an undo’s restore, a redo and a save leave only encrypted PDFs; after close no file holds the password', async () => {
    const root = mkdtempSync(join(tmpdir(), 'monstera-locked-copies-'));
    const documents = join(root, 'documents');
    const snapshots = join(root, 'snapshots');
    for (const directory of [documents, snapshots]) mkdirSync(directory);
    try {
      const plain = await PDFDocument.create();
      const font = await plain.embedFont(StandardFonts.Helvetica);
      for (let index = 0; index < 3; index += 1) {
        plain.addPage([612, 792]).drawText(`generated page ${String(index + 1)}`, { font, size: 24, x: 72, y: 700 });
      }
      plain.encrypt({ userPassword: USER, ownerPassword: OWNER, algorithm: 'AES-256' });
      const path = join(documents, 'locked.pdf');
      writeFileSync(path, await plain.save());

      const held = new EngineSessions();
      const registry = new CapabilityRegistry();
      const own = new DocumentService(registry, {
        documentBytesCeiling: AMPLE_CEILING,
        checkpointDirectory: join(root, 'checkpoints'),
        teardown: held.releaseOnClose,
      });
      const outcome = await own.open(registry.mint(path));
      if (outcome.kind !== 'opened') throw new Error(`fixture did not open: ${outcome.kind}`);
      const docId = outcome.docId;
      // OPENED LOCKED, then unlocked as `document.unlock` does: the engine opens with the password and the holder keeps it.
      held.markLocked(docId, 'needs-password');
      held.unlock(docId, { mupdf: await mupdfWriter.open(new Uint8Array(readFileSync(path)), USER) }, USER);

      let restores = 0;
      const flushHeld: DocumentFlush = (_id, sessions) => {
        const mupdf = sessions.mupdf;
        if (mupdf === undefined) throw new Error('the fixture holds a session');
        return mupdfWriter.serialise(mupdf);
      };
      const commands = new DocumentCommands({
        ...LOCAL_READS,
        signaturesKept: signatureFacts,
        documents: own,
        bus: new CommandBus({ mupdf: localMupdfWriter }),
        engine: held,
        // THE SUPERVISOR'S RECYCLE: the checkpoint written to a snapshot file and reopened with what the holder holds.
        restore: (id, write) =>
          held.recycle(id, async () => {
            restores += 1;
            const snapshot = join(snapshots, `restore-${String(restores)}.pdf`);
            await write(snapshot);
            return { mupdf: await mupdfWriter.open(new Uint8Array(readFileSync(snapshot)), held.opensWith(id)?.reveal()) };
          }),
        save: {
          provenance: ledger(),
          deps: {
            checkWriteTarget: (id) => own.checkWriteTarget(id),
            surface: nodeFileSurface,
            names: (target) => siblingNames(target, 1),
            wait: () => Promise.resolve(),
          },
          flush: flushHeld,
        deliver: flushHeld,
          stage: stagingFrom(flushHeld),
        },
      });

      await commands.execute(docId, rotateOnce);
      // TERMINAL, so the bus takes a checkpoint file before it.
      await commands.execute(docId, { kind: 'deletePages', pages: [2] });
      expect(await commands.undo(docId)).toBeDefined();
      expect(restores).toBe(1);
      expect(await commands.redo(docId)).toBeDefined();
      expect(await commands.save(docId, { breakSignatures: false })).toMatchObject({ kind: 'saved' });

      // THE FILES THE CASE IS ABOUT EXIST, so a clean answer is not an empty root's: the saved file and its backup, a
      // checkpoint, and the restore's snapshot.
      const before = await unprotectedPdfs(root);
      expect(readdirSync(join(root, 'checkpoints')).length).toBeGreaterThan(0);
      expect(readdirSync(snapshots)).toStrictEqual(['restore-1.pdf']);
      expect(existsSync(`${path}.bak`)).toBe(true);
      expect(before.pdfs).toBeGreaterThanOrEqual(4);
      expect(before.open).toStrictEqual([]);

      // POSITIVE CONTROL, ON THE SAME ROOT: a plaintext PDF planted here is reported, so the scan can see one.
      writeFileSync(join(snapshots, 'planted-plain.pdf'), await pdfBytes());
      expect((await unprotectedPdfs(root)).open).toStrictEqual(['planted-plain.pdf']);
      rmSync(join(snapshots, 'planted-plain.pdf'));

      // CLOSED: the holder wipes the password and the service removes its checkpoints.
      await own.close(docId);
      expect(held.opensWith(docId)).toBeUndefined();
      expect(filesHoldingAPassword(root)).toStrictEqual([]);

      // POSITIVE CONTROL, ON THE SAME ROOT: the password planted in a file in either encoding is found.
      writeFileSync(join(snapshots, 'planted-utf8.txt'), `a note that says ${USER}`);
      writeFileSync(join(snapshots, 'planted-utf16.bin'), Buffer.from(`and ${OWNER}`, 'utf16le'));
      expect(filesHoldingAPassword(root).map((each) => basename(each)).sort()).toStrictEqual([
        'planted-utf16.bin',
        'planted-utf8.txt',
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

/**
 * The holder follows a protect run in this session
 * ([ADR-0171](../../../docs/DECISIONS/0171-the-password-is-held-in-main-while-the-document-is-open.md) Decision 8):
 * after a protect, a later terminal command's checkpoint is encrypted under the protect's password, and its undo
 * reopens it with that key. The engine is MuPDF in this process, and every reopen goes through `openCopy`, the host's
 * one rule for opening a copy as the document stands.
 */
describe('a protect in this session: the holder follows it', () => {
  const KEY = 'sample-protect-0171-d8';

  /**
   * A generated three-page document, opened plain, with `engine` as the supervisor the commands see. `sealing: 'skip'`
   * is the control's: a protect whose replacement step does nothing.
   */
  async function opened(
    engineOf: (held: EngineSessions) => EngineSessionSource,
    sealing: 'seal' | 'skip' | 'throws' = 'seal',
  ): Promise<{
    readonly commands: DocumentCommands;
    readonly docId: DocId;
    readonly root: string;
    readonly path: string;
    readonly restores: () => number;
    readonly held: EngineSessions;
    readonly retakes: readonly string[];
    /** Each copy whose seal threw, with the error, as `sealFailed` was told of it. */
    readonly sealFailures: readonly { readonly path: string; readonly cause: unknown }[];
  }> {
    const root = mkdtempSync(join(tmpdir(), 'monstera-protect-follows-'));
    const plain = await PDFDocument.create();
    const font = await plain.embedFont(StandardFonts.Helvetica);
    for (let index = 0; index < 3; index += 1) {
      plain.addPage([612, 792]).drawText(`generated page ${String(index + 1)}`, { font, size: 24, x: 72, y: 700 });
    }
    const path = join(root, 'plain.pdf');
    writeFileSync(path, await plain.save());

    const held = new EngineSessions();
    const registry = new CapabilityRegistry();
    const own = new DocumentService(registry, {
      documentBytesCeiling: AMPLE_CEILING,
      checkpointDirectory: join(root, 'checkpoints'),
      teardown: held.releaseOnClose,
    });
    const outcome = await own.open(registry.mint(path));
    if (outcome.kind !== 'opened') throw new Error(`fixture did not open: ${outcome.kind}`);
    const docId = outcome.docId;
    held.hold(docId, { mupdf: await mupdfWriter.open(new Uint8Array(readFileSync(path))) });
    held.opened(docId, 1);

    let restores = 0;
    // THE LIVE SESSION'S SNAPSHOT, as the host's area holds one: each restore's replaces the last, as a release removes
    // the old area, and a protect rewrites it from the canonical image.
    let snapshot: string | undefined;
    const retakes: string[] = [];
    const flushHeld: DocumentFlush = (_id, sessions) => {
      const mupdf = sessions.mupdf;
      if (mupdf === undefined) throw new Error('the fixture holds a session');
      return mupdfWriter.serialise(mupdf);
    };
    // THE SNAPSHOT REFRESH is not a copy seal: it rewrites the host's snapshot from the canonical image main holds,
    // so it works whether or not the copy seals fail (ADR-0178). `'throws'` fails every COPY seal, as a program
    // holding a copy would, and leaves this alone.
    const refreshFromImage = async (id: DocId): Promise<void> => {
      if (snapshot !== undefined) await canonicalImageWrite(own, id)(snapshot);
    };
    const sealFailures: { path: string; cause: unknown }[] = [];
    const sealFailed = (failedPath: string, cause: unknown): void => {
      sealFailures.push({ path: failedPath, cause });
    };
    const copies: ProtectedCopies =
      sealing === 'skip'
        ? { seal: () => Promise.resolve(undefined), refreshSnapshot: () => Promise.resolve(), sealFailed }
        : sealing === 'throws'
          ? {
              seal: () => Promise.reject(new Error('INERT: another program holds this copy')),
              refreshSnapshot: refreshFromImage,
              sealFailed,
            }
          : { seal: LOCAL_READS.copies.seal, refreshSnapshot: refreshFromImage, sealFailed };
    const commands = new DocumentCommands({
      ...LOCAL_READS,
      copies,
      recentPicture: {
        retake: (_id, at) => {
          retakes.push(at);
          return Promise.resolve();
        },
      },
      signaturesKept: signatureFacts,
      documents: own,
      bus: new CommandBus({ mupdf: localMupdfWriter }),
      engine: engineOf(held),
      // THE SUPERVISOR'S RECYCLE, opening the checkpoint as the host's `engine/open` does: every key, and the standing.
      restore: (id, write) =>
        held.recycle(id, async () => {
          restores += 1;
          if (snapshot !== undefined) rmSync(snapshot, { force: true });
          snapshot = join(root, `restore-${String(restores)}.pdf`);
          await write(snapshot);
          const { keys, standing } = held.opening(id);
          const session = await openCopy(
            new Uint8Array(readFileSync(snapshot)),
            { keys: keys.map((key) => key.reveal()), standing },
            {
              open: (image, password) => mupdfWriter.open(image, password),
              unprotect: (each) =>
                localMupdfExecution.invert(each, 'setDocumentProtection', { standing: 'unprotected' }).then(() => undefined),
              close: (each) => mupdfWriter.close(each),
            },
          );
          return { mupdf: session };
        }),
      save: {
        provenance: ledger(),
        deps: {
          checkWriteTarget: (id) => own.checkWriteTarget(id),
          surface: nodeFileSurface,
          names: (target) => siblingNames(target, 1),
          wait: () => Promise.resolve(),
        },
        flush: flushHeld,
        deliver: flushHeld,
        stage: stagingFrom(flushHeld),
      },
    });
    return { commands, docId, root, path, restores: () => restores, held, retakes, sealFailures };
  }

  it('the undo of a terminal command after a protect reopens its checkpoint with the protect’s key', async () => {
    const { commands, docId, root, restores } = await opened((held) => held);
    try {
      await commands.execute(docId, { kind: 'setDocumentProtection', encryption: 'aes-256', userPassword: KEY });
      // TERMINAL, so the bus checkpoints the session as it stands: encrypted under the protect's password.
      await commands.execute(docId, { kind: 'deletePages', pages: [2] });
      expect(await commands.undo(docId)).toBeDefined();
      expect(restores()).toBe(1);
      // THE CHECKPOINT WAS ENCRYPTED, so the reopen needed the key: an empty attempt refuses the restored snapshot.
      await expect(mupdfWriter.open(new Uint8Array(readFileSync(join(root, 'restore-1.pdf'))))).rejects.toBeInstanceOf(
        DocumentLocked,
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('CONTROL: a supervisor that ignores the protect fails that undo with a password refusal', async () => {
    const { commands, docId, root } = await opened((held) => ({
      sessions: held.sessions,
      poisoned: held.poisoned,
      opensOnlyWithPassword: held.opensOnlyWithPassword,
      opensWith: held.opensWith,
      protected: () => undefined,
      protectionStepped: () => undefined,
      commandBegan: () => undefined,
      commandEnded: () => undefined,
      commandBarred: () => false,
      writerDefect: () => undefined,
      engineChange: () => undefined,
    }));
    try {
      await commands.execute(docId, { kind: 'setDocumentProtection', encryption: 'aes-256', userPassword: KEY });
      await commands.execute(docId, { kind: 'deletePages', pages: [2] });
      await expect(commands.undo(docId)).rejects.toBeInstanceOf(DocumentLocked);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('undoing the protect makes the document open with no key again, and redoing it brings the key back', async () => {
    const { commands, docId, root, held } = await opened((supervisor) => supervisor);
    try {
      await commands.execute(docId, { kind: 'setDocumentProtection', encryption: 'aes-256', userPassword: KEY });
      expect(held.opensWith(docId)?.reveal()).toBe(KEY);
      expect(held.opensOnlyWithPassword(docId)).toBe(true);
      expect(await commands.undo(docId)).toBeDefined();
      expect(held.opensWith(docId)).toBeUndefined();
      expect(held.opening(docId).standing).toBe('unprotected');
      // THE KEY IS STILL OFFERED after the undo, for the copies the protect encrypted.
      expect(held.opening(docId).keys.map((key) => key.reveal())).toStrictEqual([KEY]);
      expect(await commands.redo(docId)).toBeDefined();
      expect(held.opensWith(docId)?.reveal()).toBe(KEY);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  /** Every PDF under `root` but the person's own file, and which of them open with no password, by name. */
  async function plaintextCopies(root: string, own: string): Promise<{ readonly pdfs: readonly string[]; readonly open: readonly string[] }> {
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)],
      );
    const pdfs: string[] = [];
    const open: string[] = [];
    for (const file of files(root)) {
      if (file === own) continue;
      const bytes = new Uint8Array(readFileSync(file));
      if (!Buffer.from(bytes.subarray(0, 5)).equals(Buffer.from('%PDF-'))) continue;
      pdfs.push(basename(file));
      try {
        await mupdfWriter.close(await mupdfWriter.open(bytes));
        open.push(basename(file));
      } catch (thrown) {
        if (!(thrown instanceof DocumentLocked)) throw thrown;
      }
    }
    return { pdfs: pdfs.sort(), open: open.sort() };
  }

  /** A backup by a save, a checkpoint by a terminal command, a snapshot by its undo's restore, and then a protect. */
  async function copiesThenProtect(commands: DocumentCommands, docId: DocId): Promise<void> {
    await commands.execute(docId, rotateOnce);
    expect(await commands.save(docId, { breakSignatures: false })).toMatchObject({ kind: 'saved' });
    await commands.execute(docId, { kind: 'deletePages', pages: [2] });
    expect(await commands.undo(docId)).toBeDefined();
    expect(await commands.redo(docId)).toBeDefined();
    await commands.execute(docId, { kind: 'setDocumentProtection', encryption: 'aes-256', userPassword: KEY });
  }

  it('after the protect NO copy on disk opens without the password: snapshot, checkpoint and backup; the picture is retaken', async () => {
    const { commands, docId, root, path, retakes } = await opened((held) => held);
    try {
      await copiesThenProtect(commands, docId);
      const after = await plaintextCopies(root, path);
      // THE COPIES THE CASE IS ABOUT EXIST, so a clean answer is not an empty root's.
      expect(after.pdfs).toContain('plain.pdf.bak');
      expect(after.pdfs).toContain('restore-1.pdf');
      expect(after.pdfs.length).toBeGreaterThanOrEqual(3);
      expect(after.open).toStrictEqual([]);
      // AND EACH OPENS WITH THE PROTECT'S PASSWORD, so they were sealed rather than broken.
      for (const name of ['plain.pdf.bak', 'restore-1.pdf']) {
        await mupdfWriter.close(await mupdfWriter.open(new Uint8Array(readFileSync(join(root, name))), KEY));
      }
      // THE RECENT PICTURE: retaken for the protected file, and the document now keeps none.
      await Promise.resolve();
      expect(retakes).toStrictEqual([path]);
      expect(await commands.firstPagePicture(docId)).toBe('none');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('CONTROL: the same flow with the replacement step skipped reports every plaintext copy by name', async () => {
    const { commands, docId, root, path } = await opened((held) => held, 'skip');
    try {
      await copiesThenProtect(commands, docId);
      const after = await plaintextCopies(root, path);
      expect(after.open).toContain('plain.pdf.bak');
      expect(after.open).toContain('restore-1.pdf');
      // AND A CHECKPOINT: every PDF the history holds is under `checkpoints`, and at least one is plaintext.
      expect(after.open.filter((name) => !['plain.pdf.bak', 'restore-1.pdf'].includes(name)).length).toBeGreaterThan(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  /** A backup, a checkpoint and a snapshot, then the protect — whose result is returned rather than awaited away. */
  async function protectAfterCopies(commands: DocumentCommands, docId: DocId): Promise<Applied> {
    await commands.execute(docId, rotateOnce);
    expect(await commands.save(docId, { breakSignatures: false })).toMatchObject({ kind: 'saved' });
    await commands.execute(docId, { kind: 'deletePages', pages: [2] });
    expect(await commands.undo(docId)).toBeDefined();
    expect(await commands.redo(docId)).toBeDefined();
    return commands.execute(docId, { kind: 'setDocumentProtection', encryption: 'aes-256', userPassword: KEY });
  }

  it('a protect whose copy seal FAILS still applies, and names the copies it could not encrypt (R14, ADR-0178)', async () => {
    // The glue between the kernel half (`resealCopies` collects the `'unsealed'` paths) and the UI half (the window
    // names them): the host maps a thrown seal to that outcome WITHOUT failing the protect. Before ADR-0178 this
    // threw out of the lane and the applied protect was reported as a failure.
    const { commands, docId, root, sealFailures } = await opened((held) => held, 'throws');
    try {
      const applied = await protectAfterCopies(commands, docId);
      // APPLIED, not thrown: a version came back, so the protect is recorded and the document saves encrypted.
      expect(applied.version).toBeGreaterThan(0);
      // AND THE COPIES IT COULD NOT ENCRYPT ARE TOLD — the backup by name, the undo copies by count, apart (ADR-0178's
      // 2026-10-17 correction) — so the person is told, not misled.
      expect(applied.unsealedCopies).toContain('plain.pdf.bak');
      expect(applied.unsealedCopies.every((name) => name.startsWith('plain.pdf'))).toBe(true);
      expect(applied.unsealedUndoCopies).toBeGreaterThanOrEqual(1);
      // EVERY ONE WITH ITS CAUSE, logged before it was answered as unsealed (VVVVVVV-12): one record per copy told.
      expect(sealFailures).toHaveLength(applied.unsealedCopies.length + applied.unsealedUndoCopies);
      expect(sealFailures.every(({ cause }) => cause instanceof Error && cause.message.includes('another program'))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('a REDONE protect whose copy seal fails tells the copies too, where it answered none before (VVVVVVV-6)', async () => {
    const { commands, docId, root } = await opened((held) => held, 'throws');
    try {
      await protectAfterCopies(commands, docId);
      expect(await commands.undo(docId)).toBeDefined();
      const redone = await commands.redo(docId);
      // THE SEAL PASS RAN AGAIN AND COULD NOT WRITE: the answer says so rather than `[]` under a comment saying redo
      // seals nothing.
      expect(redone?.unsealedCopies).toContain('plain.pdf.bak');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('CONTROL: a redone protect that seals every copy tells none', async () => {
    const { commands, docId, root } = await opened((held) => held, 'seal');
    try {
      await protectAfterCopies(commands, docId);
      expect(await commands.undo(docId)).toBeDefined();
      const redone = await commands.redo(docId);
      expect(redone?.unsealedCopies).toStrictEqual([]);
      expect(redone?.unsealedUndoCopies).toBe(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('CONTROL: a protect that seals every copy names none, so the case above is the failure and not the walk', async () => {
    const { commands, docId, root } = await opened((held) => held, 'seal');
    try {
      const applied = await protectAfterCopies(commands, docId);
      expect(applied.version).toBeGreaterThan(0);
      // EMPTY: every copy sealed, so nothing is named. A host that named every non-rewritten copy — a left one too —
      // would fail here, which is why `resealCopies` keeps `'unsealed'` distinct from `undefined`.
      expect(applied.unsealedCopies).toStrictEqual([]);
      expect(applied.unsealedUndoCopies).toBe(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

/**
 * A CSV past one composition's bound is composed whole, in parts, never refused (the owner's O10). The host's half is
 * stood in for by the kernel's own split (`splitCsv`, which the host runs) and a composer that writes each source back as
 * its "PDF", so the file written says exactly which bytes each part was composed from and in what order. The CONTROL is
 * the same file with no parts composer: the bound is answered, with the file's size.
 */
describe('composeImportFile: a CSV past the bound is composed in parts', () => {
  beforeAll(openDocument);
  // THE HOST'S OWN SPLIT, which the kernel's barrel does not carry: it runs only inside the compose host.
  let splitCsv: typeof import('../../../packages/kernel/src/csvSplit.js').splitCsv;
  beforeAll(async () => {
    ({ splitCsv } = await import('../../../packages/kernel/src/csvSplit.js'));
  });

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  /** A header and enough records to pass the bound several times over. */
  const FILE = encoder.encode(
    `id,name\n${Array.from({ length: Math.ceil((MAX_CSV_BYTES * 3) / 20) }, (_unused, at) => `${String(at)},row ${String(at)}`).join('\n')}\n`,
  );

  function harness(options: { readonly stopAfter?: number; readonly skipLocal?: number } = {}): {
    readonly commands: DocumentCommands;
    readonly destination: string;
    readonly composed: string[];
    readonly removed: string[];
    readonly placed: Map<string, Uint8Array>;
    readonly work: { stop: () => void };
  } {
    const destination = join(directory, `csv-in-parts-${String(Math.random()).slice(2)}.pdf`);
    const placed = new Map<string, Uint8Array>();
    const composed: string[] = [];
    const removed: string[] = [];
    let named = 0;
    const put = async (source: Uint8Array | AsyncIterable<Uint8Array>): Promise<string> => {
      const chunks: Uint8Array[] = [];
      if (source instanceof Uint8Array) chunks.push(source);
      else for await (const chunk of source) chunks.push(chunk);
      const name = `area-${String((named += 1))}`;
      placed.set(name, new Uint8Array(Buffer.concat(chunks)));
      return name;
    };
    const parts: CsvPartsComposer = {
      put,
      remove: (name) => {
        removed.push(name);
        return Promise.resolve();
      },
      split: (name, maxBytes) => {
        const bytes = placed.get(name) ?? new Uint8Array(0);
        return Promise.resolve({ kind: 'split' as const, ...splitCsv(bytes, decoder.decode(bytes), maxBytes) });
      },
      join: (names) => {
        const joined = Buffer.concat(names.map((name) => placed.get(name) ?? new Uint8Array(0)));
        async function* output(): AsyncIterable<Uint8Array> {
          yield await Promise.resolve(new Uint8Array(joined));
        }
        return Promise.resolve({ output: output(), discard: () => undefined });
      },
    };
    const csv: ImportSource = {
      pick: () => Promise.resolve('register.csv'),
      read: () => Promise.resolve({ kind: 'too-large', byteLength: FILE.length }),
      stream: async function* () {
        yield await Promise.resolve(FILE);
      },
      range: (_path, from, to) => Promise.resolve(FILE.slice(from, to)),
    };
    const work: { stop: () => void } = { stop: () => undefined };
    const commands: DocumentCommands = new DocumentCommands({
      ...INERT,
      documents: service,
      bus: bus(),
      engine: engine(),
      save: {
        deps: { checkWriteTarget: () => Promise.reject(new Error('an import writes a copy')), surface: nodeFileSurface, names: (target) => siblingNames(target, 1), wait: () => Promise.resolve() },
        flush: () => Promise.reject(new Error('an import flushes no document')),
        deliver: () => Promise.reject(new Error('an import flushes no document')),
        stage: () => Promise.reject(new Error('an import flushes no document')),
        provenance: noSaving.provenance,
      },
      copy: { pick: () => Promise.resolve(destination), checkTarget: () => Promise.resolve({ kind: 'writable' }) },
      imports: { markdown: noImportFile, csv },
      compose: (_format, source) => {
        composed.push(decoder.decode(source));
        if (options.stopAfter !== undefined && composed.length === options.stopAfter) work.stop();
        // A RECORD LEFT OUT on the part's own line `skipLocal`, which the file must name by ITS line.
        const skipped = options.skipLocal === undefined ? [] : [{ reason: 'quote-never-closed' as const, line: options.skipLocal, item: null }];
        return Promise.resolve({ kind: 'composed', pdf: encoder.encode(`[${decoder.decode(source)}]`), boxed: [], more: 0, skipped, skippedMore: 0 });
      },
      csvParts: parts,
    });
    work.stop = () => {
      commands.cancelWork('import-1');
    };
    return { commands, destination, composed, removed, placed, work };
  }

  it('composes every part with the header in front, in order, joins them, writes the whole, and leaves nothing in the area', async () => {
    const { commands, destination, composed, removed, placed } = harness();
    const outcome = await commands.composeImportFile('csv', { family: 'Tinos', work: 'import-1' });
    expect(outcome.kind).toBe('written');
    expect(composed.length).toBeGreaterThanOrEqual(3);
    for (const source of composed) {
      expect(source.startsWith('id,name\n')).toBe(true);
      expect(encoder.encode(source).length).toBeLessThanOrEqual(MAX_CSV_BYTES);
    }
    // EVERY RECORD ONCE, in order: the parts' bodies, header taken off, are the file's records.
    const bodies = composed.map((source) => source.slice('id,name\n'.length)).join('');
    expect(`id,name\n${bodies}`).toBe(decoder.decode(FILE));
    expect(readFileSync(destination, 'utf8')).toBe(composed.map((source) => `[${source}]`).join(''));
    expect([...placed.keys()].every((name) => removed.includes(name))).toBe(true);
    // THE LAST PART COUNTED AND THE WORK STILL RUNNING, stoppable: its handler finishes the name once the file has opened
    // (ADR-0234), so the notice stays until the result appears.
    expect(commands.workProgress('import-1')).toStrictEqual({ kind: 'running', done: 3, total: 3, stoppable: true });
    commands.finishWork('import-1');
    expect(commands.workProgress('import-1')).toStrictEqual({ kind: 'idle' });
  });

  it('names a record a part left out by the FILE’s line, never the part’s', async () => {
    const { commands } = harness({ skipLocal: 3 });
    const outcome = await commands.composeImportFile('csv', { family: 'Tinos', work: 'import-1' });
    if (outcome.kind !== 'written') throw new Error(`not written: ${outcome.kind}`);
    const split = splitCsv(FILE, decoder.decode(FILE), MAX_CSV_BYTES);
    // LOCAL LINE 3 is the part's second record: the header is line 1 and the part's first record line 2.
    expect(outcome.skipped.map((skip) => skip.line)).toStrictEqual(split.parts.map((part) => part.line + 1));
  });

  it('stops at the next part when the person cancels, writes nothing, and leaves nothing in the area', async () => {
    const { commands, destination, composed, removed, placed } = harness({ stopAfter: 1 });
    expect(await commands.composeImportFile('csv', { family: 'Tinos', work: 'import-1' })).toStrictEqual({ kind: 'cancelled' });
    expect(composed).toHaveLength(1);
    expect(existsSync(destination)).toBe(false);
    expect([...placed.keys()].every((name) => removed.includes(name))).toBe(true);
  });

  it('CONTROL: with no parts composer the bound is answered, with the file’s size beside it', async () => {
    const plain = new DocumentCommands({ ...INERT, documents: service, bus: bus(), engine: engine(), imports: { markdown: noImportFile, csv: { pick: () => Promise.resolve('register.csv'), read: () => Promise.resolve({ kind: 'too-large', byteLength: FILE.length }) } }, compose: () => Promise.reject(new Error('unreachable')) });
    expect(await plain.composeImportFile('csv', { family: 'Tinos' , work: WORK })).toStrictEqual({ kind: 'too-large', limitBytes: MAX_CSV_BYTES, fileBytes: FILE.length });
  });
});
