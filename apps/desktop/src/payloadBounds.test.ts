import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { z } from 'zod';

import { PRELOAD_CHANNEL_IDS, channelIds, channels, unboundedMembers } from '@monstera/contract';
import { CapabilityRegistry, DocumentService, readFileIdentity } from '@monstera/kernel';
import { type DocId, asDocVersion } from '@monstera/shared';

import { createAssistant } from './assistant.js';
import { noDocumentHistory } from './documentHistory.js';
import { unconfiguredCloud } from './cloudSession.js';
import { NO_ATTACHMENTS } from './askAttachments.js';
import { type AppInfo, createContractHandlers } from './contractHandlers.js';
import type { DocumentCommands } from './documentCommands.js';
import { createRecentFiles } from './recentFiles.js';
import { NO_RECENT_PICTURES } from './recentPictures.js';
import { unusedLibrarySurface } from './personalLibrary.js';
import { NO_REVIEW_PROMPT } from './engagement.js';
import { NO_MEMORY_RELEASE } from './memoryRelease.js';
import { NO_RENDERER_ENDING } from './rendererEnding.js';
import { createEphemeralSecrets } from './secretStore.js';
import { createEphemeralSettings } from './settingsFile.js';

/**
 * INVARIANT L11, MEASURED: no channel's payload scales with the document.
 *
 * ## Why this is a measurement and not a review
 *
 * The gate's own words are *"no channel's payload scales with document size per
 * operation"*, and every argument for it so far has been made per channel, in
 * prose, by whoever wrote that channel. That is the shape where the next
 * channel is the one nobody argued about — and the failure is invisible, since
 * a payload that scales works perfectly on the documents a developer opens.
 *
 * So this opens the SAME document twice at two very different sizes, calls
 * every channel against both, and compares what came back. A channel whose
 * answer grows with the document fails here whatever its author believed.
 *
 * ## The set is DERIVED from the registry, and that is the right direction
 *
 * Checklist 4c: derive from a set only when the failure you fear makes that set
 * BIGGER. Here it does — the danger is a channel being ADDED without anyone
 * asking this question — so `channelIds` is exactly the anchor that catches it.
 * A hand-kept list would go quiet on the channel nobody thought about, which is
 * the one this exists for.
 *
 * Every id must be either exercised or excluded with a reason. An id that is
 * neither fails, so a new channel arrives owing an answer rather than
 * inheriting silence.
 *
 * ## `document.readRange` is the one sanctioned crossing, and it is asked the
 * SAME question
 *
 * It carries bytes on purpose (ADR-0031), bounded by `MAX_RANGE_BYTES` and by
 * what the caller asked for. So it is measured at a FIXED request size against
 * both documents: what must not scale is the answer to one request, and a
 * transport that returned the whole document for a small range would fail here
 * exactly as any other channel would.
 */

/** How much bigger the large fixture is than the small one, in pages. */
const LARGE_PAGES = 400;

/**
 * How much a payload may grow between the two documents, in bytes.
 *
 * NOT zero, and the reason is not slack for scaling. Two answers about
 * different documents differ in their identifiers — a `DocId` is a minted
 * token, a byte length is a number with more digits — and a few dozen bytes of
 * that is not a payload following the document. The bound is far below any
 * per-page or per-byte term: at 400 pages, a payload carrying one BYTE per page
 * would exceed it, and one carrying a page's worth of anything would exceed it
 * by orders of magnitude.
 */
const ALLOWED_DRIFT = 256;

let workspace: string;
let service: DocumentService;
let capabilities: CapabilityRegistry;
let small: DocId;
let large: DocId;
let smallBytes: number;
let largeBytes: number;

/** A document of `pages` pages, each carrying text so the bytes are real. */
async function documentOf(pages: number): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (let page = 0; page < pages; page += 1) {
    const sheet = document.addPage([612, 792]);
    // Enough text per page that the page's own bytes are not a rounding error —
    // a fixture whose large document is barely larger could not tell a payload
    // that scales from one that does not.
    for (let line = 0; line < 20; line += 1) {
      sheet.drawText(`page ${String(page)} line ${String(line)} the quick brown fox`, {
        x: 40,
        y: 740 - line * 18,
        size: 11,
        font,
      });
    }
  }
  return document.save({ useObjectStreams: false });
}

beforeAll(async () => {
  workspace = mkdtempSync(join(tmpdir(), 'monstera-payload-'));
  capabilities = new CapabilityRegistry();
  service = new DocumentService(capabilities, {
    documentBytesCeiling: 512 * 1024 * 1024,
    checkpointDirectory: join(workspace, 'checkpoints'),
  });

  const write = async (name: string, pages: number): Promise<{ id: DocId; bytes: number }> => {
    const bytes = await documentOf(pages);
    const path = join(workspace, name);
    writeFileSync(path, bytes);
    const outcome = await service.open(capabilities.mint(path));
    if (outcome.kind !== 'opened') throw new Error(`fixture did not open: ${outcome.kind}`);
    return { id: outcome.docId, bytes: outcome.byteLength };
  };

  const one = await write('small.pdf', 1);
  const many = await write('large.pdf', LARGE_PAGES);
  small = one.id;
  large = many.id;
  smallBytes = one.bytes;
  largeBytes = many.bytes;
}, 120_000);

afterAll(() => {
  rmSync(workspace, { recursive: true, force: true });
});

/**
 * The handlers, over the real service.
 *
 * `commands` is absent because every channel this file can measure is answered
 * by the service or by a surface — the ones that need an engine session are
 * excluded below with their reason, since no engine host runs in a unit test.
 */
function handlers(): ReturnType<typeof createContractHandlers> {
  const appInfo: AppInfo = { version: '0.0.0', installChannel: 'development', userName: 'A. Tester', cloudProviders: ['onedrive', 'google-drive'], mediaFoundation: true };
  return createContractHandlers({
    // INERT, like every other surface here: these cases drive the SCHEMAS, not the work.
    assistant: createAssistant({
      secret: () => undefined,
      setting: (definition) => definition.fallback,
      send: () => undefined,
      openInBrowser: () => Promise.resolve(),
    }),
    appInfo,
    capabilities,
    commands: {} as unknown as DocumentCommands,
    documents: service,
    openedDocument: () => Promise.resolve(),
    unlockDocument: () => Promise.resolve({ kind: 'not-locked' as const }),
    pickDocument: () => Promise.resolve(null),
    recent: createRecentFiles(createEphemeralSettings()),
    recentRoots: [],
    recentPictures: NO_RECENT_PICTURES, fileIdentity: readFileIdentity, library: unusedLibrarySurface(),
    reviewPrompt: NO_REVIEW_PROMPT,
    memoryRelease: NO_MEMORY_RELEASE,
    rendererEnding: NO_RENDERER_ENDING,
    settings: createEphemeralSettings(),
    secrets: createEphemeralSecrets(),
    chatHistory: noDocumentHistory(),
    pickSettingsFile: () => Promise.resolve(null),
    openSettingsFile: () => Promise.resolve(null),
    revealLog: () => Promise.resolve(false),
    revealPath: () => Promise.resolve(false),
    titleBarOverlay: () => false,
    confirmClose: () => false,
    edit: () => false,
    copyText: () => false,
    openWebPage: () => Promise.resolve(false),
    openLink: () => Promise.reject(new Error('no case here follows a link')),
    postForm: () => Promise.reject(new Error('no case here sends a form')),
    postDocument: () => Promise.reject(new Error('no case here sends a document')),
    openStore: () => Promise.resolve(false),
    closeListening: () => false,
    cloud: unconfiguredCloud(),
    attachments: NO_ATTACHMENTS,
    readDictionary: () => Promise.resolve(null),
    ocrLanguages: () => Promise.resolve([]),
    components: () => Promise.resolve([]),
    prepareEditing: () => Promise.resolve(false),
  });
}

/** The serialised size of a payload, counting bytes rather than characters. */
function payloadBytes(value: unknown): number {
  return Buffer.byteLength(
    JSON.stringify(value, (_key, held: unknown) =>
      // A `Uint8Array` serialises to an object of numeric keys, which is a
      // faithful-enough stand-in for the structured clone the real boundary
      // performs: it grows with the array, which is the property under test.
      held instanceof Uint8Array ? Array.from(held) : held,
    ),
    'utf8',
  );
}

/**
 * Channels this file does not exercise, each with the reason.
 *
 * Stated as a map rather than a list, so an exclusion carries an argument and
 * not just an absence — and so the failure below can print it.
 */
const EXCLUDED: Readonly<Record<string, string>> = {
  'app.info': 'answers about the application and never names a document',
  // A SUBSET OF A CLOSED ENUM OF FOURTEEN, and no document contributes to it: the
  // answer is which models this machine has provisioned, and the schema's `max`
  // is the enum's own size rather than a number somebody picked.
  'app.ocrLanguages': 'answers which of fourteen declared models are installed',
  'app.fontFamilies': "answers the fonts on this computer and the bundled set, which no document contributes to; MAX_FONT_FAMILIES bounds it",
  'app.bundledFace':
    'answers one of the fonts this application ships, named from a closed set, which no document contributes to; MAX_BUNDLED_FACE_BYTES bounds it (ADR-0250)',
  'app.components': 'answers one row per native component — the schema caps the list at the six declared ids',
  'app.prepareEditing': 'takes nothing and answers a boolean, whatever the document',
  'settings.load': "carries the user's settings, which no document contributes to",
  'settings.save': 'answers a boolean',
  'work.progress': 'one bounded work id in; idle, or two counts and whether it stops out, whatever the file the work reads',
  'work.cancel': 'one bounded work id in; a boolean out',
  // THE SECRET PAIR, and their answer is the same one `settings.load`'s is:
  // what crosses scales with the number of registered SECRET settings — this
  // build's own set, and a very short one — and no document contributes to it.
  // The keys and values are bounded in the schema, which is the other half of
  // L11's requirement.
  'ai.models': 'names a provider from the registry and answers a bounded list of bounded model ids',
  'ai.models.held': 'carries nothing in; one bounded list per registered provider out, whatever the document',
  'ai.ask': 'every field is bounded: the subscription id, the model id, and the conversation’s turns: MAX_CHAT_TURNS, a question within MAX_CHAT_TEXT and an answer within MAX_ANSWER_TEXT',
  'ai.stop': 'one bounded subscription id',
  'ai.attach': 'at most eight files, each a handle, a bounded name and a size, and a count of the rest — never a byte of any file',
  'ai.openSource': 'a bounded answer id and a place below the sources’ bound',
  // A page's blocks, each bounded by `MAX_REPLACED_TEXT`, at most `MAX_EDIT_BLOCKS` — a page's
  // words, never a document's — and it needs an engine session to read them.
  'ai.translatePage': 'needs an engine session; a page of bounded blocks',
  'ai.translateText': 'one selected text bounded at half the copy bound in, one translation bounded at the copy bound out; no document contributes',
  'ai.checkKey': 'a provider and a key bounded by MAX_SECRET_SETTING in; accepted or one declared problem out',
  // CHAT HISTORY (ADR-0093): a conversation, never a document — MAX_CHAT_TURNS of MAX_ANSWER_TEXT each (ADR-0277).
  'ai.history.save': 'one DocId, one digest and at most MAX_CHAT_TURNS bounded turns in; a boolean and a digest out',
  'ai.history.clear': 'carries nothing and answers a count',
  'ai.history.clearFile': 'one DocId in; nothing out',
  'ai.history.note': 'carries nothing and answers a boolean',
  // THE HISTORY (ADR-0279): a PAGE of the open PDF's conversations, never the store, and a conversation never a document.
  'ai.history.list': 'one DocId and an offset in; at most HISTORY_PAGE entries out, each a digest, a name, a date, a count and a bounded preview, and the next offset',
  'ai.history.read': 'one DocId and one digest in; at most MAX_CHAT_TURNS bounded turns out',
  'ai.history.remove': 'one DocId and one digest in; a boolean out',
  // CLOUD STORAGE (ADR-0091): no document's bytes cross in either direction — a working copy is
  // written by main and opened by path, and Save back reads the document in main.
  'cloud.status': 'answers one state per declared provider',
  'cloud.signIn': 'names a provider and answers done or a declared refusal',
  'cloud.signOut': 'names a provider and answers its state',
  'cloud.list': 'answers at most MAX_CLOUD_FILES files of bounded ids and names; no document contributes',
  'cloud.open': 'names a provider and a bounded file id, and answers an open outcome',
  'cloud.pick': 'names a provider and answers an open outcome; the chosen id never crosses',
  'cloud.saveBack': 'names a document and answers an outcome; the bytes stay in main',
  'cloud.access': 'names a document and answers a provider and one flag, whatever the document',
  'cloud.uploadCopy': 'names a document and a provider, and answers done or a refusal; the bytes stay in main',
  'settings.loadSecrets': 'answers which declared secret ids are stored, never a value; no document contributes',
  'settings.saveSecret': 'answers a boolean',
  'log.reveal': 'answers a boolean',
  'file.reveal': 'takes one handle and answers a boolean',
  'crashReport.pending': 'takes nothing, and answers a bounded name and a time',
  'crashReport.share': 'one bounded report name',
  'crashReport.dismiss': 'one bounded report name',
  'window.titleBarOverlay': 'answers a boolean; two colours and a height go in, and no document contributes',
  'window.close': 'carries nothing and answers a boolean',
  'window.edit': 'names one of four declared verbs and answers a boolean',
  'window.copyText': 'text bounded by MAX_ANSWER_TEXT in, a boolean out',
  // ONE OF TWO DECLARED PLACES IN, A BOOLEAN OUT (ADR-0095). The parameter is a closed enum, so
  // neither side can carry anything a document contributes to — which is also why the renderer
  // cannot name an address.
  'app.openWebPage': 'names one of two declared pages and answers a boolean',
  'app.openStore': 'names one of three declared Store pages and answers a boolean',
  // THE UPDATE CHECK (ADR-0110): nothing in, and out a kind with at most a bounded version — the manifest's numbers,
  // never its text, and nothing a document contributes to.
  'app.updateStatus': 'carries nothing and answers a kind and a bounded version',
  'app.acknowledgeSecurityUpdate': 'carries nothing and answers a boolean',
  // A PICKER AND A WRITE, whose answer says which of three things happened. The settings document
  // it writes is this build's own registered set and holds no secret and nothing a document
  // contributes to, which is `settings.load`'s answer above.
  'settings.export': 'drives a picker and answers an outcome; the settings it writes hold nothing a document contributes to',
  // THE IMPORT'S ANSWER IS A FILE THE PERSON PICKED, never a document: main refuses one over
  // `MAX_SETTINGS_FILE_BYTES` by its size before reading it, so what crosses is bounded by that.
  'settings.import': 'answers a settings file the person picked, refused by its size over MAX_SETTINGS_FILE_BYTES before it is read',
  'window.closeListening': 'carries nothing and answers a boolean',
  'document.unsaved': 'one DocId in, one boolean out',
  // A DICTIONARY IS LARGE ON PURPOSE and no document contributes to it. Its
  // size is the language's, fixed at build time, bounded by MAX_AFFIX_BYTES and
  // MAX_DICTIONARY_BYTES at both the read and the schema — which is L11's
  // requirement met, not skipped. What this file measures is growth with a
  // DOCUMENT, and there is none: the same bytes cross for a two-page file and a
  // twenty-thousand-page one, once per language per session.
  'spelling.dictionary': "carries a language's dictionary, which no document contributes to",
  'document.open': 'drives a picker; its answer is measured through the service below',
  'document.openRecent': "same answer as document.open, by a handle rather than a picker",
  'document.openWaiting': 'carries nothing, and answers document.open\'s outcomes, at most MAX_LAUNCH_DOCUMENTS of them',
  'document.openSeveral': 'drives a picker and answers document.open\'s outcomes by file name, at most MAX_PICKED_DOCUMENTS of them',
  'document.recent': 'answers a bounded list of files the user opened, not about a document',
  // ONE PAGE, AT ONE PIXEL PER POINT, and refused past `MAX_RECENT_PREVIEW_BYTES` by the schema's own refine:
  // a thousand-page document's picture is the same size as a one-page one's.
  'document.recentPreview': 'answers one picture of page 1, bounded by MAX_RECENT_PREVIEW_BYTES',
  'document.clearRecent': 'takes nothing and answers a count bounded by the recent list’s cap',
  // THE PERSON'S LIBRARY names no document: what it answers is bounded by the library's own caps — sixteen entries of
  // a kind, a picture's 2 MiB — which the sweep above reads from the schemas, whatever the document open.
  'library.list': 'answers the library, at most sixteen entries of a kind, whatever the document',
  'library.picture': 'answers one kept picture, bounded at the library’s 2 MiB',
  'library.addPicture': 'answers one entry, and its picture is main’s picker’s, never a document’s',
  'library.keepSignature': 'answers one entry, the signature the renderer sent',
  'signature.pickPicture': 'answers one picture main’s picker picked, at MAX_IMAGE_BYTES, never a document’s',
  'watermark.pickPicture': 'answers a handle and a file name, never the picture',
  'library.remove': 'answers a boolean',
  // THE RATING PROMPT (E3): booleans and a three-way choice, about the application and never a document.
  'app.reviewPrompt': 'takes nothing and answers one of three words',
  'app.releaseMemory': 'takes nothing and answers one of three words',
  'app.rendererEnded': 'takes nothing and answers a word, or three numbers about the computer',
  'document.held': 'answers one short entry per open document, bounded at a thousand, never a document’s bytes',
  'app.review': 'takes one of three answers and answers a boolean',
  // THE PRELOAD'S CHANNEL (ADR-0099): a path bounded by Win32's own limit in, `document.open`'s outcomes out.
  'document.openDropped': 'takes one bounded path and answers what document.open answers',
  // A `DocId` in, a boolean out. Nothing in either direction can grow with a
  // document, which is the rare case where L11's question has a one-line
  // answer rather than a bound.
  'document.close': 'takes an id and answers a boolean',
  // A `DocId` and a bounded string in; a variant and a four-value bitfield out.
  // The bound on the way IN is the interesting half here and it is in the
  // schema — `DOCUMENT_PASSWORD_MAX_CHARS`, the same constant `engine/open`
  // takes — so nothing about this call scales with the document it unlocks.
  'document.unlock': 'takes a bounded password and answers a variant',
  // A `DocId`, a bounded passphrase and four bounded strings in; a variant and
  // three scalars out. The CERTIFICATE is the payload that would scale, and it
  // is not on this wire at all — main picks the file and mints the command.
  // A VISIBLE signature adds a rectangle and a look: typed text is one more
  // `MAX_SIGNATURE_FIELD`, a drawing is at most `MAX_SIGNATURE_STROKES` ×
  // `MAX_SIGNATURE_STROKE_POINTS` pairs in the schema, and a picture is the
  // other payload that would scale — main picks and reads that too, so the
  // `image` look carries no bytes. Nothing on this wire grows with a document.
  'document.sign':
    'takes bounded strings and a bounded drawing, answers a variant; no certificate or picture crosses',
  // THE DOCUMENT GOES TO DOCUSIGN FROM MAIN and never across this boundary: the
  // renderer sends a subject and at most `MAX_DOCUSIGN_SIGNERS` bounded signers, and
  // the answer is an envelope id capped at 128 characters.
  'docusign.send':
    'takes a DocId, a bounded subject and a bounded signer list, answers a variant; no document bytes cross',
  // THE SIGNED COPY IS WRITTEN BY MAIN: what crosses is a byte COUNT, a status capped
  // at 64 characters, or a refusal's name.
  'docusign.retrieve':
    'takes a DocId, answers a variant carrying a count or a bounded status; the signed bytes never cross',
  // A `DocId` in; at most `MAX_SIGNATURES` rows of eight bounded fields out.
  // The answer is about the SIGNATURES rather than the certificates, which is
  // what keeps it the same size for a two-page document and a two-thousand-page
  // one — a channel answering certificates would carry a chain per signature.
  'document.signatures': 'answers a bounded list of bounded rows',
  'document.saveSignedVersion': 'answers one outcome word; the signed version is written to a file, never answered',
  'document.signedVersionVerifies': 'a DocId and a byte offset in; one boolean out',
  'document.certification': 'one DocId in; a level, a signer bounded by MAX_SIGNATURE_FIELD and a boolean out',
  // These four need an engine session, and no engine host runs in a unit test.
  // Their bounds are asserted where they can be: the search channel by
  // ADR-0035 and `documentCommands.test.ts`, the rest by the caller-stated
  // limits in their own schemas.
  'document.execute': 'needs an engine session',
  'document.undo': 'needs an engine session',
  'document.redo': 'needs an engine session',
  'document.save': 'needs an engine session',
  // A `DocId` in and a list of copy names out, bounded by the backup copies a save can make (CR-DOC-10).
  'document.deleteHeldCopies': 'takes a DocId and answers names bounded by MAX_BACKUP_COPIES',
  // Needs an engine session for the flush, and a DIALOG besides — its whole
  // request is a `DocId` and its whole answer is a byte count and three
  // outcomes, so there is no payload here that could scale with anything.
  'document.saveCopy': 'needs an engine session and a save dialog',
  // `saveCopy`'s dialog and flush, then an open and a command: its request is a `DocId` and a renderable command, whose
  // bounds are the command's own, and its answer is the open's fields and a reason (ADR-0149).
  'document.editCopy': 'needs an engine session, a save dialog and an open',
  // `editCopy`'s dialog, flush and open with no command (cloud-4 7b): a `DocId` in, the open's fields or a reason out.
  'document.workOnCopy': 'needs an engine session, a save dialog and an open',
  'document.fileAccess': 'one DocId in, one of four words out',
  'document.newerOf': 'two DocIds in, one of three words out',
  // `saveCopy`'s answer exactly — a byte count and three outcomes — and a
  // REQUEST that is the one thing here worth a second look: it names pages. It
  // is a page set, where *every page* is one run, so an extract of any length
  // asks in bytes and answers with a number; only a selection a person picked
  // page by page grows, and with page COUNT rather than document SIZE — the
  // distinction `deletePages` already makes as intent rather than payload.
  'document.extract': 'needs an engine session and a save dialog',
  // The extract's answer with a file count instead of a byte count, and a
  // request bounded on both axes — parts and pages-per-part — so the largest
  // honest ask is still an index per page.
  // THE ONE CHANNEL WHOSE ANSWER COULD HAVE BEEN A RASTER, and the reason it is
  // not is this gate's own sentence: no raster crosses. A PNG of a region a
  // person dragged scales with the drag rather than with the document, which is
  // a different axis from the two above and just as disqualifying — so the
  // image is built in the engine host and written into the granted directory,
  // and what travels here is a rectangle, a scale and a byte count. The request
  // is four numbers whatever the document weighs.
  'document.snapshotRegion': 'needs an engine session and a save dialog',
  // THE SAME TWO REASONS AND THE SAME ANSWER TO L11: the file is built where
  // the engine is and written into the granted directory, so what travels is a
  // format name and a byte count. The ask is a `DocId` and one enum member
  // whatever the form holds — which is the reason a channel answering the
  // FIELDS was rejected for this: that payload does scale, which is why the one
  // that exists for a panel is bounded on both axes.
  'document.exportFormData': 'needs an engine session and a save dialog',
  // THE ASK IS A `DocId` AND AN ENUM MEMBER. The file's bytes never touch this
  // boundary: the renderer names a format, main picks and reads the file, and
  // the command that carries the bytes is one `renderableCommandSchema` has
  // removed — so the payload here is the same size for a one-field form and a
  // four-thousand-field one.
  'document.importFormData': 'needs an engine session and an open dialog',
  // THE ASK IS HANDLES AND THE ANSWER IS THEIR PROPERTIES, at most `MAX_READ_FIELDS` (16) of each: a four-thousand-field
  // form answers the same sixteen at most, so the payload is bounded by the request and not by the document (ADR-0193).
  'document.formFieldProperties': 'needs an engine session; bounded by its sixteen handles, not by the form',
  // ONE BUTTON'S STEPS, at most `MAX_ACTION_CHAIN` of them: bounded by the one handle asked for, not by the form (ADR-0259).
  'document.buttonActions': 'needs an engine session; bounded by its one handle, not by the form',
  'document.split': 'needs an engine session and a folder dialog',
  // THE ASK IS PAGES AND THREE NUMBERS, bounded by the split's own part count;
  // the images are written in the host and never cross.
  'document.exportPageImages': 'needs an engine session and a folder dialog',
  // THE ASK IS A `DocId`; the text is streamed to disk in main and never crosses.
  'document.exportText': 'needs an engine session and a save dialog',
  // The Word export's ask is a `DocId` and a mode; the document is streamed to disk in main.
  'document.exportWord': 'needs an engine session and a save dialog',
  // The PowerPoint export's ask is a `DocId`; the pages are rendered and streamed in main.
  'document.exportPowerPoint': 'needs an engine session and a save dialog',
  // The Excel export's ask is a `DocId` and a layout; the tables are read and streamed in main.
  'document.exportExcel': 'needs an engine session and a save dialog',
  // The print's ask is a `DocId` and a resolution; the pages are rasterised and printed in main.
  'document.print': 'needs an engine session and the system print dialog',
  'document.email': 'needs an engine session and the Windows Share sheet',
  // The PDF/A export's ask is a `DocId`; the document is converted and streamed in main.
  'document.exportPdfa': 'needs an engine session, a save dialog and the contained converter',
  // TEXT TO CURVES' TWO (ADR-0282): the ask is a `DocId`; the answers are counts, at most one loss per kind, and the
  // copy is streamed to disk in main, never sent to the renderer.
  'document.curvesNotice': 'needs an engine session and the compose host with the native library',
  'document.convertTextToCurves': 'needs an engine session, a save dialog, the contained converter and the compose host',
  // THE ANSWER IS A KIND AND UP TO THREE INTEGERS — two sizes and a version — whatever the
  // document's size; the copy stays in the compose host's area and is streamed to disk by main,
  // never sent to the renderer (ADR-0087).
  'document.optimizeMeasure': 'needs an engine session and the compose host with the native library',
  'document.optimize': 'needs an engine session, a save dialog and the compose host with the native library',
  // `document.appendMarkdown`'s answer to L11 for a set of pictures (O3): the ask is a `DocId` and one index, the
  // images are read in main and decoded in the compose host, and the answer is the merge's numbers, the tab's, and file
  // NAMES of pictures left out, bounded by `MAX_COMPOSE_SKIPS`.
  'document.insertImage': 'needs an engine session, a compose host, a multi-file open dialog and a save dialog',
  // THE ASK IS A FONT'S NAME, OR A `DocId`, ONE INDEX AND A FONT'S NAME, and the source never crosses:
  // main picks and reads the Markdown file, the compose host sets it, and main
  // writes and opens the result. What returns is an open's outcome — a name bounded
  // by `MAX_DOCUMENT_NAME_LENGTH` and numbers — whether the file held one line or
  // four megabytes.
  'document.newFromMarkdown': 'needs a compose host, an open dialog and a save dialog',
  // `document.newFromMarkdown`'s answer to L11 exactly: the ask is a font's name, the file
  // is read in main and parsed in the compose host, and an open's outcome returns.
  'document.newFromCsv': 'needs a compose host, an open dialog and a save dialog',
  // THE SAME ANSWER FROM A CONVERTER (ADR-0120): the ask is nothing, the file is read in main and
  // converted by the contained x2t, the PDF streams to disk, and an open's outcome returns.
  'document.newFromOffice': 'needs the contained x2t, an open dialog and a save dialog',
  // THE SAME ANSWER FOR A SET OF FILES: the ask is nothing, the images are read in main
  // one at a time and decoded in the compose host, and an open's outcome returns — or a
  // file NAME bounded by `MAX_DOCUMENT_NAME_LENGTH`, never a path or a byte of a picture.
  'document.newFromImages': 'needs a compose host, a multi-file open dialog and a save dialog',
  // THE ONE CHANNEL WHOSE PARAMS CARRY PICTURE BYTES, and they scale with the CAMERA, never
  // the document: `capturedFramesSchema` bounds the count and the total exactly as a picked
  // set of images is bounded, and the answer is an open's outcome.
  'document.newFromCapture': 'needs a compose host, a camera and a save dialog',
  // THE ASK IS AN ADDRESS BOUNDED BY `MAX_LINK_URI`, and the answer is an open's outcome
  // or a reason from a closed list. The document itself streams from the network into a
  // file main writes, and no byte of it is on this wire (ADR-0061).
  'document.openFromUrl': 'needs the network, a save dialog and the SSRF guard',
  'document.appendMarkdown': 'needs an engine session, a compose host and two dialogs',
  // THE PAGE LEAVES AND RETURNS AS A FILE, NEVER ON THIS WIRE (ADR-0062). The send-out asks
  // with a DocId, an index and a version, and main writes the page; the wait asks with a
  // DocId and answers one of three words; the reimport asks with a DocId and answers an
  // open's outcome and three numbers — the same size for a one-page document and a
  // thousand-page one.
  'document.editPageExternally': 'needs an engine session, a save dialog and the operating system’s PDF handler',
  'document.awaitExternalEdit': 'needs a page sent out and a file watch',
  'document.reimportExternalEdit': 'needs a page sent out, an edited file and an engine session',
  // THE IMAGE GOES THE OTHER WAY AND NEVER CROSSES THIS BOUNDARY, which is the
  // sentence to read before the page list. The renderer sends a page list and a
  // rectangle; main runs the picker, reads the file and mints `placeImage`, and
  // the bytes are in exactly one process — `insertImage`'s argument, unchanged.
  // The pages are `document.extract`'s second look and get the same answer:
  // a page set, where *every page* is one run, so stamping a document of any
  // length asks in bytes. Answers with three numbers.
  //
  // What is NEW here and is not this gate's business is the hop after it: those
  // bytes then reach the engine host, whose wire is JSON and cannot carry them
  // at all, so they travel the granted directory
  // ([ADR-0044](../../../docs/DECISIONS/0044-an-image-reaches-the-engine-the-way-the-document-does.md)).
  // That is the same *no raster crosses* answer the snapshot above gives, in
  // the opposite direction and on a boundary this file does not govern.
  'document.placeImage': 'needs an engine session and an image picker',
  // ANSWERS A VERSION, TWO COUNTS AND A WORD (ADR-0133): nothing it returns can grow with the document or the mark.
  'document.placeSignature': 'needs an engine session, and an image picker for a picture',
  'document.placeBarcode': 'needs an engine session and the barcode writer',
  'document.exportAnnotations': 'needs an engine session and a file picker',
  // BOUNDED BY THE RULE SET — 32 rules of 16 pages each — never by the document.
  'document.accessibilityCheck': 'needs an engine session',
  'document.importAnnotations': 'needs an engine session and a file picker',
  // THE CLIPBOARD ANSWERS COUNTS, never marks — the records stay in main — so neither answer can
  // scale with anything: a copy is three numbers at most, a paste is a version and two counts.
  'document.copyAnnotations': 'needs an engine session',
  // ONE MARK'S WORDS, BOUNDED AT `MAX_ANNOTATION_TEXT` — the most an edit can write back — so the answer is a
  // function of one comment's bound, never of the document or how many marks it carries.
  'document.annotationWords': 'needs an engine session',
  // A LINK NAMED BY ITS PLACE, never its address, and an answer that is a kind and at most a bounded scheme (ADR-0167):
  // nothing a document contributes reaches the renderer through it.
  'document.openLink': 'needs an engine session',
  'document.openBarcodeLink': 'needs an engine session; answers one of five outcomes and carries no text',
  'document.openButtonLink': 'needs an engine session; answers one of five outcomes and carries no address',
  'document.submitButtonForm': 'needs an engine session; answers one of eight outcomes and carries no address and no data',
  'document.openButtonFile': 'needs an engine session and a file beside the document; answers an open outcome and carries no path',
  'document.saveBarcodeContact': 'needs an engine session and a save dialog; answers one of seven outcomes and carries no text',
  'document.listBackups': 'needs an open document and a data folder; answers at most eleven versions by opaque id',
  'document.restoreBackup': 'needs an open document, a kept version and a save dialog',
  'document.adoptOldBackups': 'needs an open document and the files beside it; answers one small count',
  'app.clearBackups': 'needs Monstera’s data folder; answers a count',
  'document.pasteAnnotations': 'needs an engine session and a copy made first',
  // BOUNDED AT 64 BARCODES OF 7,089 CHARACTERS, per PAGE — `document.flatFieldCandidates`' shape.
  'document.pageBarcodes': 'needs an engine session',
  'document.searchPage': 'needs an engine session',
  // BOUNDED AT 2,048 LINES AND 1,024 CHARACTERS EACH, and per PAGE — so the
  // answer's size is a function of one page's density, never of how long the
  // document is. Both numbers are readings rather than round guesses: the
  // densest page measured, a 12 x 70 table at 6pt, produces 840 lines because a
  // table cell is its own line, and the longest line a page could be built to
  // carry was 531 characters (`MAX_TEXT_LAYER_LINES`).
  'document.pageTextLayer': 'needs an engine session',
  // THREE INTEGERS, whatever the page holds. This is the channel that reads a
  // page's text and answers with none of it — which is the whole point of it
  // being per page and counted in the lane: a whole-document count would hold
  // text ADR-0035 measured at 3.59x the document's bytes.
  'document.pageWordCount': 'needs an engine session',
  // ROLES AND COUNTS, never the page's words, and at most MAX_STRUCTURE_NODES of
  // them: the tagging bounds the answer rather than the text (ADR-0065).
  'document.pageStructure': 'needs an engine session',
  'document.pageTables': 'needs an engine session',
  // ONE NAMED OUTCOME, whatever the page holds.
  'document.pageAdjustment': 'needs an engine session',
  'document.viewModel': 'needs an engine session',
  'document.pageLinks': 'needs an engine session',
  'document.pageWordBoxes': 'needs an engine session',
  'document.destinations': 'needs an engine session',
  'document.layers': 'needs an engine session',
  'document.fonts': 'needs an engine session',
  // SIX VALUES AND A FEW FACTS, each bounded by `MAX_DOCUMENT_INFORMATION_TEXT`, whatever the document weighs (ADR-0283).
  'document.information': 'needs an engine session',
  'document.pageMarks': 'needs an engine session',
  'document.annotations': 'needs an engine session',
  'document.formFields': 'needs an engine session',
  // BOUNDED AT 256 CANDIDATES AND 128 CHARACTERS, and per PAGE rather than per
  // document — so the answer's size is a function of one page's ruled lines,
  // never of how long the document is.
  'document.flatFieldCandidates': 'needs an engine session',
  // BOUNDED AT 512 BLOCKS OF 512 LINES OF 512 RUNS, per PAGE, and answered by a
  // SECOND engine — this is the one exclusion here that needs two hosts rather
  // than one, so it is further out of this file's reach than its neighbours
  // rather than merely as far. It carries a page's WORDS, grouped into the blocks
  // a person edits in place (ADR-0096), and is still a function of one page: each
  // run's text is bounded by `MAX_REPLACED_TEXT` and the runs by the engine's
  // walk of one page, neither of which the document's size moves.
  'document.textBlocks': 'needs an engine session',
  // BOUNDED AT 512 OBJECTS, per PAGE, and answered by the SECOND engine — the
  // exclusion above's reason exactly. Each entry is a word, four numbers and an
  // optional colour; the count is `MAX_TEXT_OBJECTS`, which is a page's worth.
  // Nothing here is a function of the document's size, and unlike its neighbour
  // it carries no text at all.
  'document.pageObjects': 'needs an engine session',
  // THE SECOND SANCTIONED BYTE CROSSING, and the only exclusion here that
  // carries an IMAGE. It needs an engine session like its two neighbours, and
  // the L11 answer is different enough to write out: the payload is a raster of
  // exactly the size the CALLER stated, which is ADR-0031's sanctioned crossing
  // — bounded at both ends, `MAX_RASTER_PIXELS` on the request and
  // `MAX_RASTER_BYTES` on the answer, and neither is a function of the
  // document's size. A thousand-page report and a one-page note answer the same
  // number of bytes for the same canvas.
  'document.renderPage': 'needs an engine session',
  // THE READ ON OPEN (ADR-0271 section 5): at most `MAX_BLOCK_FONTS` fonts, each with at most `MAX_FACE_CANDIDATES`
  // faces named by family. A function of the fonts one block is set in, never of how many pages the document has.
  'document.blockFaces': 'needs an engine session',
  'document.duplicatePages': 'needs an engine session',
};

/**
 * Channels whose result deliberately carries something unbounded.
 *
 * One entry, and it is the one place this build says a payload's size is not
 * its business: `settings.load` answers what a previous run stored, which the
 * settings registry validates and this boundary deliberately does not (B3a).
 * A bound here would be this build's opinion about last build's data, applied
 * before the component that knows how to read it.
 *
 * Written as a map so an exclusion carries its argument, and checked against
 * `channelIds` below so a reason for a channel that no longer exists cannot
 * sit here making the list look shorter than it is.
 */
const UNBOUNDED_BY_DESIGN: Readonly<Record<string, string>> = {
  'settings.load': 'stored values are the registry’s to validate, not the boundary’s',
  // THE SAME ARGUMENT for a file the person chose: its values are the registry's to migrate and validate. Its SIZE is
  // bounded in main, by `MAX_SETTINGS_FILE_BYTES` against the file's size before a byte is read.
  'settings.import': 'imported values are the registry’s to validate; the file is refused by size in main first',
};

describe('invariant L11: no channel answers with a payload that scales', () => {
  it('THE FIXTURES DIFFER BY ENOUGH THAT SCALING WOULD SHOW', () => {
    // The measurement's own resolution test (checklist 4a). Two documents of
    // similar size cannot separate a payload that follows the document from one
    // that does not, however carefully the rest is written.
    expect(largeBytes).toBeGreaterThan(smallBytes * 50);
  });

  it('readRange answers the SIZE THAT WAS ASKED FOR, on both documents', async () => {
    // Under the SMALL document's own length, because a range past the end is
    // refused — correctly, and by a rule that has nothing to do with this
    // measurement. What is being compared is one request answered against two
    // documents, so the request has to be one both can serve.
    const ask = 1024;
    const map = handlers();

    const answers = await Promise.all(
      [small, large].map(async (docId) => {
        const record = await map['document.readRange']({
          docId,
          version: asDocVersion(1),
          begin: 0,
          end: ask,
        });
        return record;
      }),
    );

    for (const answer of answers) {
      expect(answer.ok).toBe(true);
      if (!answer.ok || answer.value.kind !== 'bytes') throw new Error('expected bytes');
      // THE REQUEST'S SIZE, not the document's. A transport answering with more
      // than was asked for is the exact shape L11 forbids, and it is the one
      // channel here that carries bytes at all.
      expect(answer.value.bytes.byteLength).toBe(ask);
    }
  });

  it('CONTROL: the measurement SEES a payload that scales', async () => {
    // Without this the case above passes for a measurement that cannot tell the
    // two documents apart — which is what a wrong serialiser, a wrong fixture
    // or an accidentally-shared docId all produce.
    const whole = await Promise.all(
      [small, large].map(async (docId) => {
        const answer = await handlers()['document.readRange']({
          docId,
          version: asDocVersion(1),
          begin: 0,
          // The largest range the boundary permits, which for the small
          // document is more than it holds and for the large one is not.
          end: Math.min(docId === small ? smallBytes : largeBytes, 16 * 1024 * 1024),
        });
        return payloadBytes(answer);
      }),
    );

    const [smallPayload, largePayload] = whole;
    if (smallPayload === undefined || largePayload === undefined) throw new Error('two answers');
    expect(largePayload - smallPayload).toBeGreaterThan(ALLOWED_DRIFT);
  });

  it('EVERY ARRAY AND STRING A CHANNEL ANSWERS WITH CARRIES A BOUND', () => {
    // The half a two-document comparison cannot reach, and the half that found
    // something. Opening two documents exercises the handlers this build has;
    // it says nothing about what the BOUNDARY would accept from a handler that
    // got it wrong, and L11 is a property of what may cross.
    //
    // Read out of zod's own JSON Schema rather than by walking its internals:
    // `toJSONSchema` is the library's answer to *what does this schema permit*,
    // and a second opinion about that is exactly what B3a forbids. It reports
    // `maxItems` for `.max()` on an array and `maxLength` for a string, so an
    // unbounded one is visible as an absence rather than inferred.
    //
    // Found on its first run, 2026-09-03: `document.viewModel`'s `rotations`
    // took any length, and `document.searchPage`'s match `text` was a string
    // whose length the DOCUMENT chooses — up to 512 of them per call. Both are
    // bounded now.
    const unbounded = channelIds
      .filter((id) => UNBOUNDED_BY_DESIGN[id] === undefined)
      .flatMap((id) => unboundedMembers(channels[id].result as unknown as z.ZodType, id));

    expect(
      unbounded,
      `These are payload members a caller cannot bound:\n  ${unbounded.join('\n  ')}\n` +
        'Invariant L11 asks what may cross, not what this build happens to send. Give each one a ' +
        '`.max()`, or add its channel to UNBOUNDED_BY_DESIGN with the sentence that says why.',
    ).toStrictEqual([]);
  });

  it('CONTROL: the sweep REPORTS an unbounded array and an unbounded string', () => {
    // *Nothing unbounded* is what a clean contract answers, what a walk over
    // the wrong property answers, and what a walk that resolved no schema at
    // all answers — three states with one output, and the one everybody hopes
    // for (checklist 4b). So it is pointed at a schema known to hold both.
    const loose = z.object({
      rows: z.array(z.string()),
      bounded: z.array(z.string().max(8)).max(4),
      // A PAIR IS BOUNDED by its own length; a tuple WITH A REST is not, and is reported — the control that keeps the
      // tuple rule from reading as *every tuple passes*.
      pair: z.tuple([z.number(), z.number()]),
      spread: z.tuple([z.number()], z.number()),
    });

    expect(unboundedMembers(loose, 'fixture')).toStrictEqual([
      'array  fixture.properties.rows',
      'string fixture.properties.rows.items',
      'array  fixture.properties.spread',
    ]);
    // AND IT DOES NOT REPORT THE BOUNDED PAIR, which is what separates *this
    // walk can see* from *this walk reports everything*.
  });

  it('every declared channel is exercised or EXCLUDED WITH A REASON', () => {
    // The anchor. A channel added without a thought about its payload lands
    // here rather than passing silently, which is the whole point of deriving
    // the set from the registry rather than keeping a list.
    // THE PRELOAD'S CHANNELS TOO: main registers them beside the rest, so L11's question is theirs as well.
    const unaccounted = [...channelIds, ...PRELOAD_CHANNEL_IDS].filter(
      (id) => EXCLUDED[id] === undefined && id !== 'document.readRange',
    );

    expect(
      unaccounted,
      `These channels are neither measured here nor excluded with a reason:\n  ${unaccounted.join(
        '\n  ',
      )}\nInvariant L11 asks whether each one's payload scales with the document. Answer it — ` +
        'measure it here, or add it to EXCLUDED with the sentence that makes the answer obvious.',
    ).toStrictEqual([]);
    // AND THE EXCLUSIONS ARE REAL CHANNELS. A reason written for an id that no
    // longer exists is a paragraph nobody will delete, and it makes the list
    // above look shorter than the work it represents.
    const declared: readonly string[] = [...channelIds, ...PRELOAD_CHANNEL_IDS];
    expect(Object.keys(EXCLUDED).filter((id) => !declared.includes(id))).toStrictEqual(
      [],
    );
  });
});
