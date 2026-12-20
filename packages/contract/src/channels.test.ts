import { asDocId, asDocVersion, asFileHandle, err, ok } from '@monstera/shared';
import { describe, expect, it } from 'vitest';

import { createClient, wrapHandlers } from './boundary.js';
import {
  LAYERS_PART,
  MAX_ANSWER_TEXT,
  MAX_BACKUP_COPIES,
  MAX_CHAT_TEXT,
  MAX_CHAT_TURNS,
  MAX_RANGE_BYTES,
  channelIds,
  channels,
  conversationIsLong,
  conversationRoom,
  LONG_CONVERSATION_TEXT,
  MAX_CONVERSATION_TEXT,
  type ContractHandlers,
  displayLocationSchema,
  preloadChannels,
  releaseTag,
} from './channels.js';
import { MAX_BLOCK_FONTS, MAX_FACE_CANDIDATES, placeImageSchema } from './commands.js';
import type { Incident } from './incident.js';
import { MAX_PAGE_SET_ENTRIES } from './pageSet.js';
import {
  AZURE_KEY_SETTING_ID,
  ENGINE_ERROR_MAX,
  FAILURE_CODE_MAX_CHARS,
  FILE_HANDLE_MAX_CHARS,
  INCIDENT_ID_MAX_CHARS,
  UNWRITABLE_CHARACTERS_MAX_UNITS,
  failureSchema,
  fileHandleSchema,
} from './schemas.js';

/** Discards a diagnostic. The sink is required rather than defaulted. */
function ignore(_incident: Incident): void {
  // See incident.ts: forgetting a destination is a compile error, so "not
  // interested" has to be written down rather than left out.
}

/**
 * The **real** channel map, implemented once — the only place in the repository
 * that implements it.
 *
 * Everything else builds a *fixture* registry: `boundary.test.ts` has its own
 * two-channel map, and `scripts/proofs/contract.proof.mjs` compiles handler maps
 * from source held in strings. So nothing had ever asked whether the shipping
 * map can be satisfied at all, and a channel declared here with no handler was a
 * renderer call that hangs, caught only by a 51-second compile-fail proof.
 *
 * **What this does not fix, stated because the neighbouring finding is about
 * exactly that** (W-2): the compile-fail proof holds a second copy of
 * handler-map source *as strings*, and `typecheck` cannot see inside a string —
 * that is what a compile-fail proof is for, and it is also its cost. When
 * `Handlers` changed shape, this file's kind of fixture moved with it and that
 * one did not, leaving `proof:contract` red on `main` for three commits while
 * `typecheck` and `test` were green and right to be.
 */
const handlers: ContractHandlers = {
  'app.info': () => Promise.resolve(ok({ version: '0.0.0', installChannel: 'development', userName: 'A. Tester', cloudProviders: [], mediaFoundation: true, regionalLocale: 'en-GB', physicalMemory: 0 })),
  // ONE LANGUAGE RATHER THAN NONE OR ALL. An empty list is what a machine with
  // nothing provisioned answers and is also what a handler dropping the field
  // would produce; fourteen is what a fixture that stopped being a subset looks
  // like. One is the shape the channel exists to carry.
  'app.ocrLanguages': () => Promise.resolve(ok({ languages: ['eng' as const] })),
  'app.components': () => Promise.resolve(ok({ components: [] })),
  'app.prepareEditing': () => Promise.resolve(ok({ started: false })),
  'app.fontFamilies': () =>
    Promise.resolve(
      ok({ listed: true, families: [{ name: 'Arial', origin: 'installed' as const, embedding: 'subset' as const, bold: true, italic: true }], more: 0 }),
    ),
  // THREE BYTES THAT ARE NO FONT: the wire carries bytes and says nothing of them; the renderer's `FontFace` is their reader.
  'app.bundledFace': () => Promise.resolve(ok({ bytes: new Uint8Array([0, 1, 0]) })),
  'document.open': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  // `unlocked` WITH THE OWNER BIT, rather than the user bit or the variant with
  // no number in it. `2` is what a handler that hard-coded the commonest answer
  // would produce and `1` is what an unencrypted document answers, so neither
  // separates a fixture carrying the engine's bitfield from one that invented a
  // value; `4` is a reading only an owner password produces.
  'document.unlock': () => Promise.resolve(ok({ kind: 'unlocked' as const, access: 4 as const })),
  // `wrong-passphrase` rather than `signed` or `cancelled`: the first two are
  // what a handler returning its own idea of a default would produce, and this
  // one is a variant only a real refusal reaches.
  'document.sign': () => Promise.resolve(ok({ kind: 'wrong-passphrase' as const })),
  // ONE SIGNATURE THAT DOES NOT COVER THE DOCUMENT, rather than an empty list:
  // an empty list is what a handler dropping the field produces and also the
  // ordinary state, and `coversDocument: true` is the reassuring answer. This
  // fixture is the shape the channel exists to carry.
  'document.signatures': () =>
    Promise.resolve(
      ok({
        signatures: [
          {
            signer: 'Grace Hopper',
            organisation: 'Tenslor Inc.',
            reason: '',
            location: '',
            notBefore: '2026-01-01T00:00:00.000Z',
            notAfter: '2027-01-01T00:00:00.000Z',
            coversDocument: false,
            coversWholeFile: true,
            signedThrough: 18360,
          },
        ],
        unreadable: false,
        fileChanged: false,
      }),
    ),
  'document.saveSignedVersion': () => Promise.resolve(ok({ kind: 'not-found' as const })),
  'document.signedVersionVerifies': () => Promise.resolve(ok({ verifies: false })),
  'document.certification': () => Promise.resolve(ok({ certification: null, signed: false })),
  // ONE ENTRY AND A DIRTY MARKER, for the layers fixture's reason: an empty
  // list and `lastExitClean: true` are what a boundary that dropped both fields
  // produces, and they are also the ordinary state — so the fixture that
  // separates them is the unusual one.
  'document.recentPreview': () => Promise.resolve(ok({ kind: 'picture' as const, jpeg: Uint8Array.of(0xff, 0xd8) })),
  'document.clearRecent': () => Promise.resolve(ok({ cleared: 2 })),
  'app.releaseMemory': () => Promise.resolve(ok({ kind: 'nothing-to-release' as const })),
  'app.rendererEnded': () => Promise.resolve(ok({ kind: 'none' as const })),
  'document.held': () => Promise.resolve(ok({ documents: [] })),
  'app.reviewPrompt': () => Promise.resolve(ok({ asks: 'review' })),
  'app.review': () => Promise.resolve(ok({ opened: true })),
  'document.recent': () =>
    Promise.resolve(
      ok({
        entries: [
          {
            handle: asFileHandle('handle-1'),
            name: 'annual.pdf',
            // BOTH HALVES SET, for this fixture's reason: `null` in either is what a boundary that dropped it produces.
            location: displayLocationSchema.parse({ within: 'documents', folder: 'Leases' }),
            openedAt: '2026-09-25T08:00:00.000Z',
            // `unavailable`, an unusual state (ADR-0143): an entry listed and not there.
            availability: 'unavailable',
          },
        ],
        lastExitClean: false,
        // TWO ENTRIES, and neither is the newest recent one. That is the whole
        // point of recording a session rather than inferring it: a fixture
        // where the session is the head of the recent list cannot tell a
        // boundary that carries this field from one that rebuilt it. Each in a
        // state the other is not, so a boundary that dropped or swapped them fails.
        lastSession: [
          { handle: asFileHandle('handle-7'), name: 'draft.pdf', availability: 'checking' },
          { handle: asFileHandle('handle-8'), name: 'notes.pdf', availability: 'available' },
        ],
      }),
    ),
  'document.openRecent': () => Promise.resolve(ok({ kind: 'absent' as const })),
  'document.undo': () => Promise.resolve(ok({ kind: 'nothing-to-undo' as const })),
  'document.redo': () => Promise.resolve(ok({ kind: 'nothing-to-redo' as const })),
  'document.execute': () =>
    // A BOX, NOT NONE (ADR-0174): an empty list is also what a boundary that dropped the field would hand back.
    Promise.resolve(
      // AND A PAGE LEFT (ADR-0254), not none, for the same reason; AND A PAGE CHANGED (ADR-0262), a list rather than
      // 'all', which is what a boundary that rebuilt the field with a default would answer.
      ok({ version: asDocVersion(1), byteLength: 4096, historyDropped: 0, boxed: [{ character: '中', page: 0 }], more: 2, unsealedCopies: [], unsealedUndoCopies: 0, skippedPages: [2], changedPages: [1] }),
    ),
  'document.save': () => Promise.resolve(ok({ kind: 'saved' as const, version: asDocVersion(1), cleared: null, held: [] })),
  'document.deleteHeldCopies': () => Promise.resolve(ok({ held: [] })),
  // CANCELLED rather than copied, for the recent-files fixture's reason one
  // entry up: a byte count is the interesting answer, and a fixture that always
  // returns one cannot show that the dismissal path exists at all.
  'document.extract': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'docusign.send': () => Promise.resolve(ok({ kind: 'no-integration-key' as const })),
  'docusign.retrieve': () => Promise.resolve(ok({ kind: 'nothing-sent' as const })),
  'document.snapshotRegion': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportFormData': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.importFormData': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.flatFieldCandidates': () =>
    Promise.resolve(ok({ version: asDocVersion(1), candidates: [], truncated: false, alreadyFields: 0 })),
  'document.formFieldProperties': () => Promise.resolve(ok({ version: asDocVersion(1), fields: [] })),
  'document.buttonActions': () => Promise.resolve(ok({ version: asDocVersion(1), steps: null })),
  'document.openButtonLink': () => Promise.resolve(ok({ kind: 'opened' as const })),
  'document.submitButtonForm': () => Promise.resolve(ok({ kind: 'sent' as const })),
  'document.openButtonFile': () => Promise.resolve(ok({ kind: 'absent' as const })),
  'document.textBlocks': () =>
    Promise.resolve(
      ok({
        version: asDocVersion(1),
        blocks: [],
        next: null,
        truncated: false,
        formsLeft: { deeper: false, more: false, unnamed: false },
        unaddressable: 0,
        rewrite: 'objects' as const,
      }),
    ),
  'document.pageObjects': () =>
    Promise.resolve(ok({ version: asDocVersion(1), objects: [], next: null, truncated: false })),
  'document.renderPage': ({ width, height }) =>
    Promise.resolve(
      ok({ version: asDocVersion(1), width, height, png: new Uint8Array([0x89, 0x50]) }),
    ),
  'document.blockFaces': () =>
    Promise.resolve(
      ok({
        version: asDocVersion(1),
        fonts: [{ own: true, chosen: { family: 'Arimo', weight: 400, italic: false, styles: ['regular', 'bold'] }, candidates: [] }],
        runs: [0, null],
      }),
    ),
  'document.split':() => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportPageImages': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportText': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportWord': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportPowerPoint': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.exportExcel': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.print': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.email': () => Promise.resolve(ok({ kind: 'unavailable' as const })),
  'document.exportPdfa': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.curvesNotice': () => Promise.resolve(ok({ kind: 'unavailable' as const })),
  'document.convertTextToCurves': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.optimizeMeasure': () => Promise.resolve(ok({ kind: 'unavailable' as const })),
  'document.optimize': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.saveCopy': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.editCopy': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.workOnCopy': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.fileAccess': () => Promise.resolve(ok({ access: 'writable' as const })),
  'document.newerOf': () => Promise.resolve(ok({ newer: 'neither' as const })),
  'document.insertImage': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.newFromMarkdown': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.newFromCsv': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.newFromOffice': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.newFromImages': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.newFromCapture': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.openFromUrl': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.appendMarkdown': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.editPageExternally': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.awaitExternalEdit': () => Promise.resolve(ok({ kind: 'ended' as const })),
  'document.reimportExternalEdit': () => Promise.resolve(ok({ kind: 'no-edit' as const })),
  'document.placeImage': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.placeSignature': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'library.list': () => Promise.resolve(ok({ entries: [] })),
  'library.picture': () => Promise.resolve(ok({ kind: 'absent' as const })),
  'library.addPicture': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'library.keepSignature': () => Promise.resolve(ok({ kind: 'full' as const, limit: 16 })),
  'signature.pickPicture': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'watermark.pickPicture': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.pageWordBoxes': () => Promise.resolve(ok({ version: asDocVersion(1), lines: [], truncated: false })),
  'library.remove': () => Promise.resolve(ok({ removed: false })),
  'document.placeBarcode': () => Promise.resolve(ok({ kind: 'refused' as const })),
  'document.exportAnnotations': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.accessibilityCheck': () =>
    Promise.resolve(ok({ version: asDocVersion(1), rules: [], humanChecks: [] })),
  'document.importAnnotations': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.copyAnnotations': () => Promise.resolve(ok({ kind: 'nothing-copyable' as const })),
  // `whole: false` rather than true: a handler that hard-coded the common answer
  // would say true, and only a read that measured the words says false.
  'document.annotationWords': () => Promise.resolve(ok({ kind: 'words' as const, text: 'a', whole: false })),
  'document.openLink': () => Promise.resolve(ok({ kind: 'opened' as const })),
  'document.pasteAnnotations': () => Promise.resolve(ok({ kind: 'empty' as const })),
  'document.pageBarcodes': () =>
    Promise.resolve(ok({ version: asDocVersion(1), barcodes: [], truncated: false })),
  'document.readRange': ({ begin, end }) =>
    // Echoes the SIZE it was asked for, so the L11 cases below can assert what
    // crossed rather than that something did.
    Promise.resolve(ok({ kind: 'bytes' as const, bytes: new Uint8Array(end - begin) })),
  // Two pages and one of them turned, so a case can assert what crossed rather
  // than that something did. An all-zero model is the shape a dropped array and
  // a flat document produce alike.
  'document.viewModel': () =>
    Promise.resolve(ok({ version: asDocVersion(1), pageCount: 2, rotations: [0, 90], direction: 'L2R' as const })),
  // ONE MATCH AND `truncated: false`, so a case can assert what crossed rather
  // than that something did. An empty list is the shape a dropped array and a
  // page with no hits produce alike — and it is search's reassuring answer.
  'document.searchPage': () =>
    Promise.resolve(
      ok({
        version: asDocVersion(1),
        // ENDING ON A DIFFERENT LINE, because the pair that separates a
        // spanning match from an ordinary one is `endLine !== line`, and a stub
        // where the two agree is satisfied by a surface that drops `endLine`
        // and echoes `line` back.
        matches: [
          { line: 2, offset: 7, endLine: 3, endOffset: 4, text: 'a line holding the query' },
        ],
        truncated: false,
      }),
    ),
  // ONE LINE WITH A BOX, for the search fixture's reason: an empty list is what
  // a dropped array and a blank page produce alike, and blank is the reassuring
  // answer for a layer nobody can select.
  'document.pageTextLayer': () =>
    Promise.resolve(
      ok({
        version: asDocVersion(1),
        lines: [{ text: 'a line of the page', box: { x0: 10, y0: 20, x1: 110, y1: 32 } }],
        truncated: false,
        kind: 'text' as const,
        ownLayer: 'none' as const,
      }),
    ),
  // NON-ZERO AND ALL FIVE DIFFERENT, so a case can assert which figure crossed.
  // A fixture of zeros is what a dropped field and an empty page produce alike.
  'document.pageWordCount': () =>
    Promise.resolve(
      ok({ version: asDocVersion(1), words: 5, characters: 27, charactersNoSpaces: 23, lines: 2, cjkCharacters: 4 }),
    ),
  'document.pageTables': () =>
    Promise.resolve(ok({ version: asDocVersion(1), pageCount: 1, tables: [], truncated: false })),
  // TWO ELEMENTS WITH DIFFERENT NAMES AND DEPTHS, and every count non-zero and
  // distinct, so a boundary that dropped a field or a node is visible.
  'document.pageStructure': () =>
    Promise.resolve(
      ok({
        version: asDocVersion(1),
        nodes: [
          { role: 'H1', depth: 0, lines: 1, box: { x0: 10, y0: 20, x1: 200, y1: 44 } },
          { role: 'P', depth: 1, lines: 3, box: null },
        ],
        truncated: true,
        untaggedLines: 2,
        images: 4,
      }),
    ),
  // ONE OF EACH KIND, for the search fixture's reason: a list holding only
  // internal links would let a boundary that dropped the external branch pass,
  // and the external branch is the one invariant 24 rests on.
  'document.pageLinks': () =>
    Promise.resolve(
      ok({
        version: asDocVersion(1),
        links: [
          { kind: 'internal' as const, page: 4, bounds: { x0: 1, y0: 2, x1: 3, y1: 4 }, outline: 'thin' as const },
          {
            kind: 'external' as const,
            uri: 'https://example.org/',
            bounds: { x0: 5, y0: 6, x1: 7, y1: 8 },
            // A COLOUR ON ONE AND NONE ON THE OTHER, so a boundary that dropped the optional field, or required it, fails.
            outline: 'dashed' as const,
            colour: [0, 0.4, 0.8] as [number, number, number],
          },
        ],
        next: null,
        truncated: false,
      }),
    ),
  // A NESTED ENTRY AND A PAGELESS ONE, for the links fixture's reason: a flat
  // list of resolvable entries would let a boundary that dropped the depth or
  // collapsed `null` pass, and both are states a panel has to render.
  'document.destinations': () =>
    Promise.resolve(
      ok({
        version: asDocVersion(1),
        destinations: [
          { title: 'Chapter one', page: 0, depth: 0 },
          { title: 'A section', page: 3, depth: 1 },
          { title: 'Somewhere unresolvable', page: null, depth: 1 },
        ],
        // A PART WITH A NEXT, so a boundary that dropped or defaulted `next` to null would read as the last part.
        next: 3,
        truncated: false,
      }),
    ),
  'document.information': () => Promise.resolve(err({ code: 'engine-unavailable' as const })),
  // ONE WHOLE AND ONE PARTIAL, so a boundary that dropped the flag is not a boundary that carried it.
  'document.fonts': () =>
    Promise.resolve(
      ok({
        version: asDocVersion(1),
        fonts: [
          { name: 'Helvetica', partial: false },
          { name: 'ABCDEF+Lato-Regular', partial: true },
        ],
        truncated: false,
      }),
    ),
  // A WATERMARK ON TWO PAGES WITH ITS SETTINGS, and the other kinds absent, so a boundary that dropped one is seen.
  'document.pageMarks': () =>
    Promise.resolve(
      ok({
        version: asDocVersion(1),
        marks: {
          watermark: { pages: [[0, 1]], settings: '{"text":"DRAFT"}', others: 0, inline: 0 },
          headerFooter: { pages: null, settings: null, others: 0, inline: 0 },
          bates: { pages: null, settings: null, others: 0, inline: 1 },
          older: 0,
        },
      }),
    ),
  // ONE VISIBLE AND ONE HIDDEN, because a fixture where everything is visible
  // cannot tell a boundary that carried the flag from one that dropped it.
  'document.layers': () =>
    Promise.resolve(
      ok({
        version: asDocVersion(1),
        layers: [
          { index: 0, name: 'Shown', visible: true },
          { index: 1, name: 'Hidden', visible: false },
        ],
        next: null,
        truncated: false,
      }),
    ),
  // TWO GROUPS AND `truncated: false`, for the layers fixture's reason: one
  // group would let a boundary that dropped everything after the first answer
  // correctly, and `truncated: true` is the state a boundary defaulting the
  // flag cannot produce — so the fixture uses the value a default would give
  // and the case below is what separates them.
  'document.annotations': () =>
    Promise.resolve(
      ok({ version: asDocVersion(1), annotations: [], next: null, truncated: false }),
    ),
  // TWO FIELDS OF DIFFERENT KINDS, for the duplicate fixture's reason and one
  // more of its own: a boundary that dropped everything after the first would
  // answer correctly from a one-field fixture, and the two carry the values a
  // transposition would swap — `on` is null on the text field and false on the
  // checkbox, so a boundary that defaulted either would be visible.
  'document.formFields': () =>
    Promise.resolve(
      ok({
        version: asDocVersion(1),
        fields: [
          {
            page: 0,
            index: 0,
            kind: 'text' as const,
            name: 'applicant.name',
            values: ['Ada'],
            on: null,
            options: [],
            readOnly: false,
            // TRUE HERE AND FALSE BELOW, so a boundary that defaulted the flag is visible either way.
            multiline: true,
            rect: { x0: 10, y0: 20, x1: 110, y1: 40 },
            // EACH RULE SET ON ONE FIELD AND NOT THE OTHER, for the flag above's reason.
            required: true,
            maxLength: 10,
            comb: true,
            masked: false,
            multiSelect: false,
            editable: false,
            calculated: true,
            format: { kind: 'number' as const, decimals: 2, separators: 'comma-dot' as const, negative: 'minus' as const },
          },
          {
            page: 1,
            index: 0,
            kind: 'checkbox' as const,
            name: 'applicant.agrees',
            values: [],
            on: false,
            options: [],
            readOnly: true,
            multiline: false,
            rect: null,
            required: false,
            maxLength: null,
            comb: false,
            masked: true,
            multiSelect: true,
            editable: true,
            calculated: false,
            format: null,
          },
        ],
        next: null,
        truncated: false,
      }),
    ),
  'document.duplicatePages': () =>
    Promise.resolve(
      ok({
        version: asDocVersion(1),
        groups: [{ pages: [0, 3] }, { pages: [1, 2, 4] }],
        truncated: false,
      }),
    ),
  // `true`, because the interesting fixture is a document that WAS there: a
  // handler answering `false` unconditionally satisfies the schema and tells
  // every caller their close did nothing.
  'document.close': () => Promise.resolve(ok({ closed: true })),
  // `true`, the answer that makes the close path ASK: `false` is also what a handler that
  // ignored the lane and defaulted would produce.
  'document.unsaved': () => Promise.resolve(ok({ unsaved: true })),
  'settings.load': () => Promise.resolve(ok({ stored: {} })),
  // Echoes what it was handed, so a case can assert the values SURVIVED the
  // boundary rather than that the call was accepted. A settings payload is the
  // one place here whose values are deliberately unvalidated, which makes "did
  // the schema quietly rewrite this" a real question rather than a rhetorical
  // one.
  'settings.save': () => Promise.resolve(ok({ stored: true as const })),
  // NON-EMPTY AND `available: true`, so a case asserting what crossed has
  // something to find: an empty list is what a machine with no keyring answers,
  // and it is the reassuring shape for every question here. An id and never a
  // value, which is all this channel can carry since ADR-0056.
  'ai.models': () => Promise.resolve(ok({ source: 'fallback' as const, models: [] })),
  'ai.models.held': () => {
    const none = { source: 'fallback' as const, models: [] };
    return Promise.resolve(
      ok({
        anthropic: none,
        openai: none,
        gemini: none,
        mistral: none,
        xai: none,
        'azure-openai': none,
        openrouter: none,
        groq: none,
        perplexity: none,
        deepseek: none,
      }),
    );
  },
  'ai.checkKey': () => Promise.resolve(ok({ accepted: false as const, problem: 'unauthorised' as const })),
  'ai.history.save': () => Promise.resolve(ok({ saved: false, conversation: null })),
  'ai.history.clear': () => Promise.resolve(ok({ cleared: 0 })),
  'ai.history.note': () => Promise.resolve(ok({ show: false })),
  'ai.history.clearFile': () => Promise.resolve(ok({})),
  'ai.history.list': () => Promise.resolve(ok({ conversations: [], next: null })),
  'ai.history.read': () => Promise.resolve(ok({ conversation: null })),
  'ai.history.remove': () => Promise.resolve(ok({ removed: false })),
  'window.copyText': () => Promise.resolve(ok({ copied: false })),
  'app.openWebPage': () => Promise.resolve(ok({ opened: true })),
  'app.openStore': () => Promise.resolve(ok({ opened: true })),
  'app.updateStatus': () => Promise.resolve(ok({ status: { kind: 'dormant' as const } })),
  'document.openWaiting': () => Promise.resolve(ok({ opened: [] })),
  'document.openSeveral': () => Promise.resolve(ok({ opened: [] })),
  'app.acknowledgeSecurityUpdate': () => Promise.resolve(ok({ acknowledged: false })),
  'settings.export': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'settings.import': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'ai.ask': () => Promise.resolve(ok({ started: false, sent: null })),
  'ai.attach': () => Promise.resolve(ok({ files: [], dropped: 0 })),
  'ai.stop': () => Promise.resolve(ok({ stopped: false })),
  'ai.openSource': () => Promise.resolve(ok({ opened: false })),
  'ai.translatePage': () => Promise.resolve(ok({ kind: 'nothing-to-translate' as const })),
  'ai.translateText': () => Promise.resolve(ok({ kind: 'translated' as const, text: '' })),
  'document.openBarcodeLink': () => Promise.resolve(ok({ kind: 'stale' as const })),
  'document.saveBarcodeContact': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.pageAdjustment': () => Promise.resolve(ok({ version: asDocVersion(1), outcome: 'changes' as const })),
  'work.progress': () => Promise.resolve(ok({ kind: 'idle' as const })),
  'work.cancel': () => Promise.resolve(ok({ cancelled: false })),
  'document.listBackups': () => Promise.resolve(ok({ kind: 'listed' as const, versions: [] })),
  'document.restoreBackup': () => Promise.resolve(ok({ kind: 'cancelled' as const })),
  'document.adoptOldBackups': () => Promise.resolve(ok({ kind: 'adopted' as const, moved: 0 })),
  'app.clearBackups': () => Promise.resolve(ok({ kind: 'cleared' as const, removed: 0 })),
  'cloud.status': () => Promise.resolve(ok({ providers: [{ provider: 'onedrive' as const, state: 'signed-out' as const }] })),
  'cloud.signIn': () => Promise.resolve(ok({ kind: 'done' as const })),
  'cloud.signOut': () => Promise.resolve(ok({ state: 'signed-out' as const })),
  'cloud.list': () => Promise.resolve(ok({ kind: 'listed' as const, files: [] })),
  'cloud.open': () => Promise.resolve(ok({ kind: 'refused' as const, reason: 'not-configured' as const })),
  'cloud.pick': () => Promise.resolve(ok({ kind: 'refused' as const, reason: 'not-configured' as const })),
  'cloud.saveBack': () => Promise.resolve(ok({ kind: 'not-from-cloud' as const })),
  'cloud.access': () => Promise.resolve(ok({ kind: 'not-from-cloud' as const })),
  'cloud.uploadCopy': () => Promise.resolve(ok({ kind: 'done' as const })),
  'settings.loadSecrets': () =>
    Promise.resolve(ok({ stored: [AZURE_KEY_SETTING_ID], available: true })),
  'settings.saveSecret': () => Promise.resolve(ok({ stored: true as const })),
  'log.reveal': () => Promise.resolve(ok({ revealed: true })),
  'file.reveal': () => Promise.resolve(ok({ revealed: false })),
  'crashReport.pending': () => Promise.resolve(ok({ report: null })),
  'crashReport.share': () => Promise.resolve(ok({ outcome: 'unavailable' as const })),
  'crashReport.dismiss': () => Promise.resolve(ok({ dismissed: true })),
  'window.titleBarOverlay': () => Promise.resolve(ok({ applied: true })),
  'window.close': () => Promise.resolve(ok({ closing: true })),
  'window.edit': () => Promise.resolve(ok({ done: true })),
  'window.closeListening': () => Promise.resolve(ok({ acknowledged: true })),
  'spelling.dictionary': () =>
    Promise.resolve(
      ok({
        kind: 'dictionary' as const,
        language: 'en' as const,
        affix: new Uint8Array(),
        words: new Uint8Array(),
      }),
    ),
};

describe('the shipping contract, exercised through its own map', () => {
  it('every declared channel has a handler, and the map has no others', () => {
    // The mapped type already makes both a compile error. This asserts the
    // runtime consequence the type cannot: that the id list the registration
    // loop iterates and the map it indexes are the same set. A channel declared
    // and unhandled is a renderer call that hangs.
    expect(Object.keys(handlers).sort()).toStrictEqual([...channelIds].sort());
  });

  it('a real channel round-trips from client to handler and back', async () => {
    const client = createClient(channels, (id, params) =>
      wrapHandlers(channels, handlers, ignore)[id](params),
    );

    await expect(
      client['document.execute']({
        docId: asDocId('doc-1'),
        command: { kind: 'rotatePages', pages: [0], quarterTurns: 1 },
      }),
    ).resolves.toStrictEqual(
      ok({ version: 1, byteLength: 4096, historyDropped: 0, boxed: [{ character: '中', page: 0 }], more: 2, unsealedCopies: [], unsealedUndoCopies: 0, skippedPages: [2], changedPages: [1] }),
    );
  });

  it('the params schema REFUSES a command the union does not declare', async () => {
    // The boundary validates inbound params in one place, and this is the
    // channel where that matters most: a command is the renderer asking for a
    // mutation, and an unrecognised one must not reach the routing table.
    const client = createClient(channels, (id, params) =>
      wrapHandlers(channels, handlers, ignore)[id](params),
    );

    const result = await client['document.execute']({
      docId: asDocId('doc-1'),
      // Deliberately not a declared kind. Cast because the point is the runtime
      // check for what the type cannot see — a renderer on a drifted build.
      command: { kind: 'formatHardDrive' } as unknown as never,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('internal');
  });

  it('settings.save REFUSES a secret id, and CONTROL: accepts the same record without it', () => {
    // THE SCHEMA IS THE MECHANISM, so the case asserts the schema rather than a
    // handler declining. Measured before this existed: a key set in the
    // renderer's store travelled on this channel and main wrote it into
    // `settings.json`. The control is the identical record minus the key — a
    // schema that refused every record would pass the first line alone.
    const params = channels['settings.save'].params;
    expect(
      params.safeParse({ values: { 'appearance.theme': 'dark', [AZURE_KEY_SETTING_ID]: 'k' } })
        .success,
    ).toBe(false);
    expect(params.safeParse({ values: { 'appearance.theme': 'dark' } }).success).toBe(true);
  });

  it('app.openWebPage takes the publisher by NAME, and CONTROL: refuses any address, tenslor.com’s included (R5)', () => {
    const params = channels['app.openWebPage'].params;
    expect(params.safeParse({ page: 'publisher' }).success).toBe(true);
    // AN ADDRESS IS NOT A PLACE, the owner's own among them: a renderer that could name a URL could be made to name
    // any, so the route opens only what `main`'s table holds (ADR-0095).
    expect(params.safeParse({ page: 'https://tenslor.com' }).success).toBe(false);
    expect(params.safeParse({ page: 'https://example.com/' }).success).toBe(false);
    expect(params.safeParse({ page: 'publisher', url: 'https://example.com/' }).success).toBe(false);
  });

  it('settings.saveSecret REFUSES an ordinary id, and CONTROL: accepts a declared secret', () => {
    const params = channels['settings.saveSecret'].params;
    expect(params.safeParse({ id: 'appearance.theme', value: 'dark' }).success).toBe(false);
    expect(params.safeParse({ id: AZURE_KEY_SETTING_ID, value: 'k' }).success).toBe(true);
  });

  // ---------------------------------------------------------------------------
  // Invariant L11, which this file's own header says is owed by the first
  // document-carrying channel. The mechanism is MAX_RANGE_BYTES in the params
  // schema, so these cases are about the BOUNDARY refusing rather than about a
  // handler declining — a handler-side check would be a rule the next channel's
  // author has to remember.
  // ---------------------------------------------------------------------------

  it('L11: a range larger than the bound is REFUSED at the boundary', async () => {
    const client = createClient(channels, (id, params) =>
      wrapHandlers(channels, handlers, ignore)[id](params),
    );

    const result = await client['document.readRange']({
      docId: asDocId('doc-1'),
      version: asDocVersion(1),
      begin: 0,
      end: MAX_RANGE_BYTES + 1,
    });

    expect(result.ok).toBe(false);
  });

  it('CONTROL: a range AT the bound is served, so the refusal is not "everything"', async () => {
    // The case above passes for a schema that refuses every range — which is
    // also what a typo in the refinement produces, and which would take the
    // renderer's whole read path with it. The bound must be the largest
    // permitted value, not merely some value that is refused.
    const client = createClient(channels, (id, params) =>
      wrapHandlers(channels, handlers, ignore)[id](params),
    );

    const result = await client['document.readRange']({
      docId: asDocId('doc-1'),
      version: asDocVersion(1),
      begin: 0,
      end: MAX_RANGE_BYTES,
    });

    expect(result.ok).toBe(true);
    // The handler echoes the size it was asked for, so this asserts what
    // crossed rather than that something did.
    if (result.ok && result.value.kind === 'bytes') {
      expect(result.value.bytes.byteLength).toBe(MAX_RANGE_BYTES);
    }
  });

  it('a layer PART past its size is REFUSED, so a long list crosses only as main cuts it', async () => {
    // A document's layers cross in parts (ADR-0130); a handler that answered the whole list in one would be the
    // 1,024-layer refusal arriving from the other side, and the bound is what makes that visible.
    const many = Array.from({ length: LAYERS_PART + 1 }, (_unused, index) => ({
      index,
      name: 'Layer',
      visible: true,
    }));
    const client = createClient(channels, (id, params) =>
      wrapHandlers(channels, { ...handlers, 'document.layers': () =>
        Promise.resolve(ok({ version: asDocVersion(1), layers: many, next: null, truncated: false })),
      }, ignore)[id](params),
    );

    const result = await client['document.layers']({ docId: asDocId('doc-1'), from: 0 });

    expect(result.ok).toBe(false);
  });

  it('CONTROL: a layer list AT the bound is served, so the refusal is not "everything"', async () => {
    // `readRange`'s control, for `readRange`'s reason: the case above passes
    // for a schema that refuses every layer list, which is also what a typo in
    // the bound produces and which would take the whole panel with it.
    const exactly = Array.from({ length: LAYERS_PART }, (_unused, index) => ({
      index,
      name: 'Layer',
      visible: true,
    }));
    const client = createClient(channels, (id, params) =>
      wrapHandlers(channels, { ...handlers, 'document.layers': () =>
        Promise.resolve(ok({ version: asDocVersion(1), layers: exactly, next: LAYERS_PART, truncated: false })),
      }, ignore)[id](params),
    );

    const result = await client['document.layers']({ docId: asDocId('doc-1'), from: 0 });

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.layers).toHaveLength(LAYERS_PART);
  });

  it('L11: the bound is on the SIZE, not on the offset, so a late range is served', async () => {
    // A bound written as `end <= MAX_RANGE_BYTES` reads almost identically and
    // is a different rule: it would refuse every read past 16 MiB into a
    // document, which is most of a large one. The two agree for every range
    // starting at zero — which is what the two cases above use — so this is the
    // fixture that separates them.
    const client = createClient(channels, (id, params) =>
      wrapHandlers(channels, handlers, ignore)[id](params),
    );

    const result = await client['document.readRange']({
      docId: asDocId('doc-1'),
      version: asDocVersion(1),
      begin: 100_000_000,
      end: 100_065_536,
    });

    expect(result.ok).toBe(true);
  });

  it('a range whose end precedes its begin is refused', async () => {
    const client = createClient(channels, (id, params) =>
      wrapHandlers(channels, handlers, ignore)[id](params),
    );

    const result = await client['document.readRange']({
      docId: asDocId('doc-1'),
      version: asDocVersion(1),
      begin: 500,
      end: 100,
    });

    expect(result.ok).toBe(false);
  });

  // ---------------------------------------------------------------------------
  // A measurement's scale, which is the one number in a command that a person
  // types rather than a gesture producing. `measureScaleSchema` used to spell
  // `.finite()` and zod 4 deprecates it as a no-op — so these two cases exist to
  // say the property survived the call being deleted rather than the deprecation
  // being obeyed. A no-op is a claim about the library's current default, and a
  // default is exactly the thing that moves.
  // ---------------------------------------------------------------------------

  /** Sends a measurement whose scale is `perPoint`, and answers whether it was served. */
  async function scaled(perPoint: number): Promise<boolean> {
    const client = createClient(channels, (id, params) =>
      wrapHandlers(channels, handlers, ignore)[id](params),
    );
    const result = await client['document.execute']({
      docId: asDocId('doc-1'),
      command: {
        kind: 'addAnnotation',
        page: 0,
        annotation: {
          type: 'measure-distance',
          points: [
            { x: 10, y: 10 },
            { x: 110, y: 10 },
          ],
          scale: { perPoint, unit: 'mm' },
          colour: [0.1, 0.45, 0.9],
          opacity: 1,
          borderWidth: 2,
        },
        stamp: { author: 'A. Surveyor', created: '2026-09-24T09:38:00.000Z' },
      },
    });
    return result.ok;
  }

  it('an INFINITE scale is refused, though nothing spells finite any more', async () => {
    // An infinite ratio produces `Infinity mm` as a label and an `/X` array a
    // reader cannot use — and it arrives from a settings field, which is a
    // person typing rather than a gesture. `1e400` is the literal that IS
    // `Infinity`; a large finite number is a different case and is legal.
    expect(await scaled(Number.POSITIVE_INFINITY)).toBe(false);
    expect(await scaled(Number.NaN)).toBe(false);
    expect(await scaled(0)).toBe(false);
  });

  it('CONTROL: an ordinary scale is served, so the refusal is not "everything"', async () => {
    // Without this the case above passes for a schema that refuses every
    // measurement — which is also what a mistyped field name produces, and
    // which would take the whole feature out at the boundary with three green
    // refusals reading as rigour.
    expect(await scaled(0.5)).toBe(true);
  });
});

/**
 * Whether `target` is reachable inside `schema`, by walking zod's own definition objects.
 *
 * Generic on purpose: every property of a `_zod.def` that is an object or an array is followed, so an
 * object's shape, an array's element, a union's options and a wrapper's inner type are all reached without
 * this knowing their names. A LAZY schema's getter is a function and is not followed — no channel declares
 * one, and the positive control below is what would say so if the walk stopped seeing.
 *
 * **It finds the schema by IDENTITY, and that is its stated limit.** A parameter that restated the location's
 * shape field by field, or took `displayLocationSchema.extend(…)`, is a different object and is not found; the
 * positive control cannot see that, because it looks for the object itself. Separating those needs a
 * comparison of shapes, which would also report every `{ within, folder }` that means something else.
 */
function reaches(schema: unknown, target: unknown, seen = new Set<unknown>()): boolean {
  if (schema === target) return true;
  if (typeof schema !== 'object' || schema === null || seen.has(schema)) return false;
  seen.add(schema);
  const def = (schema as { _zod?: { def?: unknown } })._zod?.def ?? schema;
  const children = Array.isArray(def) ? def : Object.values(def as Record<string, unknown>);
  return children.some((child) => reaches(child, target, seen));
}

describe('a handle, a failure code and an incident id are bounded strings (CR-SEC-06, CR-SEC-13)', () => {
  it('each refuses one character past its bound and takes one at it', () => {
    const of = (length: number): string => 'a'.repeat(length);
    expect([fileHandleSchema.safeParse(of(FILE_HANDLE_MAX_CHARS)).success, fileHandleSchema.safeParse(of(FILE_HANDLE_MAX_CHARS + 1)).success]).toStrictEqual([true, false]);
    const declared = (length: number): boolean => failureSchema.safeParse({ code: of(length) }).success;
    expect([declared(FAILURE_CODE_MAX_CHARS), declared(FAILURE_CODE_MAX_CHARS + 1)]).toStrictEqual([true, false]);
    const incident = (length: number): boolean =>
      failureSchema.safeParse({ code: 'internal', incident: of(length) }).success;
    expect([incident(INCIDENT_ID_MAX_CHARS), incident(INCIDENT_ID_MAX_CHARS + 1)]).toStrictEqual([true, false]);
  });

  it('every code a renderer channel declares fits the bound, so the bound never refuses a real answer', () => {
    const codes = [...Object.values(channels), ...Object.values(preloadChannels)].flatMap(
      (definition) => definition.failures as readonly string[],
    );
    // THE POSITIVE CONTROL: the walk found codes, so "none is too long" is a reading and not an empty list.
    expect(codes.length).toBeGreaterThan(100);
    expect(codes.filter((code) => code.length > FAILURE_CODE_MAX_CHARS)).toStrictEqual([]);
  });
});

describe('a declared failure carries its detail exactly when its code declares one (ADR-0169)', () => {
  it('takes a detailed code with its detail, and a plain code without one', () => {
    expect(failureSchema.safeParse({ code: 'text-not-writable', detail: { characters: '中' } }).success).toBe(true);
    expect(failureSchema.safeParse({ code: 'edit-refused', detail: { step: 'read-back', engineError: 0 } }).success).toBe(true);
    expect(failureSchema.safeParse({ code: 'document-busy' }).success).toBe(true);
  });

  it('refuses a detailed code without its detail, so a refusal cannot arrive having dropped what it names', () => {
    expect(failureSchema.safeParse({ code: 'text-not-writable' }).success).toBe(false);
    expect(failureSchema.safeParse({ code: 'edit-refused' }).success).toBe(false);
  });

  it('refuses a detail on a code that declares none, and a field no detail declares', () => {
    expect(failureSchema.safeParse({ code: 'document-busy', detail: { characters: 'x' } }).success).toBe(false);
    expect(
      failureSchema.safeParse({ code: 'text-not-writable', detail: { characters: 'x', message: 'from PDFium' } }).success,
    ).toBe(false);
  });

  it('refuses a step outside the fixed set, a number past PDFium’s, and characters past the bound', () => {
    expect(failureSchema.safeParse({ code: 'edit-refused', detail: { step: 'parse', engineError: 0 } }).success).toBe(false);
    expect(
      failureSchema.safeParse({ code: 'edit-refused', detail: { step: 'open', engineError: ENGINE_ERROR_MAX + 1 } }).success,
    ).toBe(false);
    const characters = (length: number): boolean =>
      failureSchema.safeParse({ code: 'text-not-writable', detail: { characters: 'a'.repeat(length) } }).success;
    expect([characters(UNWRITABLE_CHARACTERS_MAX_UNITS), characters(UNWRITABLE_CHARACTERS_MAX_UNITS + 1)]).toStrictEqual([
      true,
      false,
    ]);
  });
});

describe('a package version’s tag (ADR-0276)', () => {
  it('is v and the four-part version the pack step admits', () => {
    expect(releaseTag('1.1.2610.0')).toBe('v1.1.2610.0');
    expect(releaseTag('0.1.0.0')).toBe('v0.1.0.0');
  });

  it('CONTROL: no other version names a tag — a fourth part the Store reserves, three parts, leading zeros, text', () => {
    for (const version of ['1.1.2610.3', '1.1.2610', '01.1.2610.0', '0.0.0', '1.1.2610.0-dev', '']) expect(releaseTag(version)).toBeNull();
  });
});

describe('DisplayLocation is display-only (ADR-0100)', () => {
  it('the walk can see: it finds the location inside document.recent’s ANSWER', () => {
    // THE POSITIVE CONTROL. A walk that followed nothing would pass the case below for every channel.
    expect(reaches(channels['document.recent'].result, displayLocationSchema)).toBe(true);
  });

  it('no channel’s PARAMETERS take one, renderer or preload', () => {
    const taking = [...Object.entries(channels), ...Object.entries(preloadChannels)]
      .filter(([, definition]) => reaches(definition.params, displayLocationSchema))
      .map(([id]) => id);
    expect(taking).toStrictEqual([]);
  });
});

describe('window.titleBarOverlay', () => {
  const params = channels['window.titleBarOverlay'].params;
  const valid = { color: '#141618', symbolColor: '#e6e8e6', height: 33 };

  it('CONTROL: a lower-case #rrggbb pair and a whole height inside the bound is accepted, at both ends', () => {
    // Without this the refusals below pass for a schema that refuses everything, which is also what a mistyped
    // field name produces.
    expect(params.safeParse(valid).success).toBe(true);
    expect(params.safeParse({ ...valid, height: 24 }).success).toBe(true);
    expect(params.safeParse({ ...valid, height: 64 }).success).toBe(true);
  });

  it('refuses any colour main would have to interpret, and any height off the bound or between pixels', () => {
    for (const color of ['red', '#fff', '#FFFFFF', '#14161880', 'rgb(20, 22, 24)', '#14161g', '']) {
      expect(params.safeParse({ ...valid, color }).success, color).toBe(false);
    }
    expect(params.safeParse({ ...valid, symbolColor: 'white' }).success).toBe(false);
    for (const height of [23, 65, 33.5, Number.NaN]) {
      expect(params.safeParse({ ...valid, height }).success, String(height)).toBe(false);
    }
  });
});

describe('pages past 4,096 cross as one page set (JOURNAL, No document-size refusals)', () => {
  // Every field that names pages of a whole document was a list of indices capped at 4,096, so *every page* of a
  // longer document failed as `internal`. Each takes a page set now, where every page is one run at any length.
  const EVERY_PAGE_OF_TEN_THOUSAND = [[0, 9999]];
  const fields = {
    'document.extract': channels['document.extract'].params.shape.pages,
    'document.exportPageImages': channels['document.exportPageImages'].params.shape.pages,
    'document.placeBarcode': channels['document.placeBarcode'].params.shape.pages,
    'document.split each': channels['document.split'].params.shape.split,
    placeImage: placeImageSchema.shape.pages,
  };

  it('takes every page of a 10,000-page document in each of them', () => {
    for (const [name, field] of Object.entries(fields)) {
      const value = name === 'document.split each' ? { each: EVERY_PAGE_OF_TEN_THOUSAND } : EVERY_PAGE_OF_TEN_THOUSAND;
      expect(field.safeParse(value).success, name).toBe(true);
    }
  });

  it('CONTROL: each is still a bounded set, not any list — one entry past the frame is refused', () => {
    const tooMany = Array.from({ length: MAX_PAGE_SET_ENTRIES + 1 }, (_, index) => index * 2);
    for (const [name, field] of Object.entries(fields)) {
      const value = name === 'document.split each' ? { each: tooMany } : tooMany;
      expect(field.safeParse(value).success, name).toBe(false);
    }
  });
});

describe('a block’s faces are bounded, and every run names a font the answer carries (ADR-0271 section 5)', () => {
  const answer = channels['document.blockFaces'].result;
  const version = asDocVersion(3);
  const face = (family: string) => ({ family, weight: 400, italic: false, styles: ['regular' as const] });
  const font = (candidates: number) => ({ own: false, chosen: face('Arimo'), candidates: Array.from({ length: candidates }, (_, at) => face(`F${String(at)}`)) });

  it('takes the most candidates, the most fonts, a font with no face to offer, and no fonts', () => {
    expect([
      answer.safeParse({ version, fonts: [font(MAX_FACE_CANDIDATES)], runs: [0, null] }).success,
      answer.safeParse({ version, fonts: Array.from({ length: MAX_BLOCK_FONTS }, () => font(1)), runs: [MAX_BLOCK_FONTS - 1] }).success,
      answer.safeParse({ version, fonts: [{ own: true, chosen: null, candidates: [] }], runs: [0] }).success,
      answer.safeParse({ version, fonts: [], runs: [null] }).success,
    ]).toStrictEqual([true, true, true, true]);
  });

  it('CONTROL: a candidate too many, a font too many, a run past the fonts, a style not one, or no family is refused', () => {
    expect(answer.safeParse({ version, fonts: [font(MAX_FACE_CANDIDATES + 1)], runs: [0] }).success).toBe(false);
    expect(answer.safeParse({ version, fonts: Array.from({ length: MAX_BLOCK_FONTS + 1 }, () => font(1)), runs: [0] }).success).toBe(false);
    expect(answer.safeParse({ version, fonts: [font(1)], runs: [0, 1] }).success).toBe(false);
    expect(answer.safeParse({ version, fonts: [{ ...font(0), chosen: { ...face('Arimo'), styles: ['heavy'] } }], runs: [0] }).success).toBe(false);
    expect(answer.safeParse({ version, fonts: [{ ...font(0), chosen: face('') }], runs: [0] }).success).toBe(false);
  });
});

describe('the copies a protect could not seal: backups by name, undo copies by count (ADR-0178, VVVVVVV-7)', () => {
  const executed = channels['document.execute'].result;
  const redone = channels['document.redo'].result;
  const version = asDocVersion(3);
  const names = (count: number) => Array.from({ length: count }, (_, at) => `report.pdf.bak${String(at)}`);
  const applied = (copies: string[], undo: number) =>
    ({ version, byteLength: 4096, historyDropped: 0, boxed: [], more: 0, unsealedCopies: copies, unsealedUndoCopies: undo });

  it('eleven undo copies are a count and parse, on both answers a protect can come back in', () => {
    expect(executed.safeParse(applied([], 11)).success).toBe(true);
    expect(redone.safeParse({ kind: 'redone', version, byteLength: 4096, unsealedCopies: [], unsealedUndoCopies: 11 }).success).toBe(true);
  });

  it('CONTROL: the same eleven as names are refused, which is how the one list failed its own schema', () => {
    expect(executed.safeParse(applied(names(MAX_BACKUP_COPIES + 1), 0)).success).toBe(false);
    expect(executed.safeParse(applied(names(MAX_BACKUP_COPIES), 0)).success).toBe(true);
  });

  it('CONTROL: a redo answer without the two fields is refused, so a handler that drops them is a red build', () => {
    expect(redone.safeParse({ kind: 'redone', version, byteLength: 4096 }).success).toBe(false);
  });
});

describe('every export to another format, and Print, REQUIRE their pages (ADR-0161)', () => {
  const docId = asDocId('doc-1');
  // EACH WITH ITS WORK'S NAME where it is a conversion (ADR-0234), so the one refusal below is the pages' and no other's.
  const work = 'w1';
  const requests = {
    'document.exportText': { docId, mode: 'plain', pages: [[0, 2]], work },
    'document.exportWord': { docId, mode: 'rich', pages: [[0, 2]], work },
    'document.exportPowerPoint': { docId, mode: 'editable', pages: [[0, 2]], work },
    'document.exportExcel': { docId, layout: 'one-sheet', engine: 'automatic', version: asDocVersion(3), pages: [[0, 2]], edits: [], work },
    'document.print': { docId, dpi: 300, pages: [[0, 2]] },
  } as const;

  it('accepts each with its pages, and refuses each without them — a caller that forgot would convert everything', () => {
    for (const [id, request] of Object.entries(requests)) {
      const { params } = channels[id as keyof typeof requests];
      // CONTROL FIRST: the request is otherwise valid, so the refusal below is the missing field's.
      expect(params.safeParse(request).success, id).toBe(true);
      const { pages: _dropped, ...without } = request;
      expect(params.safeParse(without).success, id).toBe(false);
    }
  });
});

describe('document.exportExcel — which engine reads the tables (ADR-0086)', () => {
  const params = channels['document.exportExcel'].params;
  const edited = {
    docId: asDocId('doc-1'),
    layout: 'sheet-per-page',
    version: asDocVersion(3),
    pages: [[0, 2]],
    edits: [{ page: 0, table: 0, row: 0, column: 0, text: 'A' }],
    // THE WORK'S NAME (ADR-0234), so a refusal below is the engine's or the edits', never the name's absence.
    work: 'w1',
  };

  it('CONTROL: the review grid’s edits are accepted with the AUTOMATIC engine, and no edits with any', () => {
    // The same edits as the refusal below, so a schema refusing every edited request is red here.
    expect(params.safeParse({ ...edited, engine: 'automatic' }).success).toBe(true);
    for (const engine of ['automatic', 'azure', 'claude']) {
      expect(params.safeParse({ ...edited, engine, edits: [] }).success, engine).toBe(true);
    }
  });

  it('refuses edits sent with a SERVICE engine — they correct MuPDF’s tables, which the service never read', () => {
    for (const engine of ['azure', 'claude']) {
      expect(params.safeParse({ ...edited, engine }).success, engine).toBe(false);
    }
  });

  it('refuses a request that names no engine, or one this build does not have', () => {
    expect(params.safeParse({ ...edited, edits: [] }).success).toBe(false);
    expect(params.safeParse({ ...edited, engine: 'tesseract', edits: [] }).success).toBe(false);
  });
});

describe('conversationRoom, the one rule for whether a question can be asked (ADR-0277)', () => {
  /** A conversation of `count` turns, alternating from the person's, each within every bound. */
  const conversation = (count: number): { role: 'user' | 'assistant'; text: string }[] =>
    Array.from({ length: count }, (_, at) => ({ role: at % 2 === 0 ? 'user' : 'assistant', text: `t${String(at)}` }));
  const asks = (turns: readonly { role: 'user' | 'assistant'; text: string }[], question: string): boolean =>
    channels['ai.ask'].params.safeParse({
      subscription: 's1-abc',
      provider: 'anthropic',
      model: 'm',
      messages: [...turns, { role: 'user', text: question }],
      web: false,
    }).success;

  it('a question within MAX_CHAT_TEXT has room; one past it is over by exactly how much', () => {
    expect(conversationRoom([], 'q'.repeat(MAX_CHAT_TEXT))).toStrictEqual({ kind: 'room' });
    expect(conversationRoom([], 'q'.repeat(MAX_CHAT_TEXT + 1))).toStrictEqual({ kind: 'question-over', over: 1 });
    expect(conversationRoom([], 'q'.repeat(MAX_CHAT_TEXT + 300))).toStrictEqual({ kind: 'question-over', over: 300 });
  });

  it('FULL BY THE COUNT when the next question AND ITS ANSWER would be past MAX_CHAT_TURNS messages, and not one before', () => {
    expect(conversationRoom(conversation(MAX_CHAT_TURNS - 2), 'q')).toStrictEqual({ kind: 'room' });
    // ONE SHORT, as an ask that failed leaves it (its question kept, no answer): the answer would make it 65, and the save
    // keeps 64 — the first question dropped in silence (the stage audit of f32c8c39..0d48e788). CONTROL: `+ 1` let it ask.
    expect(conversationRoom(conversation(MAX_CHAT_TURNS - 1), 'q')).toStrictEqual({ kind: 'full', by: 'count' });
    expect(conversationRoom(conversation(MAX_CHAT_TURNS), 'q')).toStrictEqual({ kind: 'full', by: 'count' });
  });

  it('32 QUESTIONS IS NOT FULL (the owner, 2026-10-31): the 33rd goes, and the conversation is long', () => {
    // CONTROL: the count of 64 messages was full until ADR-0277's correction of 2026-10-31.
    expect(conversationRoom(conversation(64), 'q')).toStrictEqual({ kind: 'room' });
    expect(asks(conversation(64), 'q')).toBe(true);
    expect(conversationIsLong(conversation(64))).toBe(true);
    expect(conversationIsLong(conversation(62))).toBe(false);
  });

  it('LONG BY ITS TEXT before 32 questions, once its own text is one document window', () => {
    const asked = { role: 'user' as const, text: 'q' };
    expect(conversationIsLong([asked, { role: 'assistant' as const, text: 'a'.repeat(LONG_CONVERSATION_TEXT - 1) }])).toBe(true);
    // CONTROL: one character short of the window.
    expect(conversationIsLong([asked, { role: 'assistant' as const, text: 'a'.repeat(LONG_CONVERSATION_TEXT - 2) }])).toBe(false);
  });

  it('FULL BY THE TEXT CEILING where the question and an answer at its bound would pass MAX_CONVERSATION_TEXT', () => {
    const answers = MAX_CONVERSATION_TEXT / MAX_ANSWER_TEXT;
    /** `count` questions of one letter, each answered at the answer's bound. */
    const longAnswers = (count: number) =>
      Array.from({ length: count * 2 }, (_, at) =>
        at % 2 === 0 ? { role: 'user' as const, text: 'q' } : { role: 'assistant' as const, text: 'a'.repeat(MAX_ANSWER_TEXT) },
      );
    // ONE ANSWER SHORT OF THE CEILING, plus its questions: another answer at its bound would pass it.
    expect(conversationRoom(longAnswers(answers - 1), 'q')).toStrictEqual({ kind: 'full', by: 'count' });
    // CONTROL: two answers short leaves room for one.
    expect(conversationRoom(longAnswers(answers - 2), 'q')).toStrictEqual({ kind: 'room' });
    // AND MAIN TAKES NOTHING PAST IT: as many answers as the ceiling holds, with their questions, is refused.
    expect(asks(longAnswers(answers), 'q')).toBe(false);
  });

  it('FULL BY THE PROVIDER once a question was refused as too long; full is said before a long question', () => {
    const refused = [...conversation(4), { role: 'user' as const, text: 'q', refused: 'too-long' as const }];
    expect(conversationRoom(refused, 'q')).toStrictEqual({ kind: 'full', by: 'provider' });
    expect(conversationRoom(refused, 'q'.repeat(MAX_CHAT_TEXT + 1))).toStrictEqual({ kind: 'full', by: 'provider' });
  });

  it('CONTROL: an earlier answer longer than a question may be leaves room (the correction of 2026-10-30)', () => {
    const long = [{ role: 'user' as const, text: 'q' }, { role: 'assistant' as const, text: 'a'.repeat(MAX_ANSWER_TEXT) }];
    expect(conversationRoom(long, 'q')).toStrictEqual({ kind: 'room' });
    expect(asks(long, 'q')).toBe(true);
  });

  it('agrees with ai.ask’s schema at every edge it states, so nothing it lets through main refuses', () => {
    const edges: [readonly { role: 'user' | 'assistant'; text: string }[], string][] = [
      [[], 'q'.repeat(MAX_CHAT_TEXT)],
      [[], 'q'.repeat(MAX_CHAT_TEXT + 1)],
      [conversation(MAX_CHAT_TURNS - 2), 'q'],
      [conversation(MAX_CHAT_TURNS), 'q'],
    ];
    for (const [turns, question] of edges) {
      expect(conversationRoom(turns, question).kind === 'room').toBe(asks(turns, question));
    }
    // THE ONE EDGE WHERE THE RULE IS STRICTER, by design: main would take the question, but its answer could not be kept.
    expect(asks(conversation(MAX_CHAT_TURNS - 1), 'q')).toBe(true);
    expect(conversationRoom(conversation(MAX_CHAT_TURNS - 1), 'q').kind).toBe('full');
  });
});

describe('ai.ask bounds each message by who wrote it (ADR-0277, corrected 2026-10-30)', () => {
  const ask = (messages: readonly { role: 'user' | 'assistant'; text: string }[]): boolean =>
    channels['ai.ask'].params.safeParse({ subscription: 's1-abc', provider: 'anthropic', model: 'm', messages, web: false })
      .success;

  it('resends an earlier answer longer than a question may be, up to the answer bound', () => {
    expect(ask([
      { role: 'user', text: 'Explain every clause.' },
      { role: 'assistant', text: 'a'.repeat(20_000) },
      { role: 'user', text: 'And clause 4?' },
    ])).toBe(true);
    expect(ask([{ role: 'user', text: 'q' }, { role: 'assistant', text: 'a'.repeat(MAX_ANSWER_TEXT) }, { role: 'user', text: 'q' }])).toBe(true);
  });

  it('CONTROL: a person’s question past MAX_CHAT_TEXT, and an answer past MAX_ANSWER_TEXT, are refused', () => {
    expect(ask([{ role: 'user', text: 'q'.repeat(MAX_CHAT_TEXT) }])).toBe(true);
    expect(ask([{ role: 'user', text: 'q'.repeat(MAX_CHAT_TEXT + 1) }])).toBe(false);
    expect(ask([{ role: 'user', text: 'q' }, { role: 'assistant', text: 'a'.repeat(MAX_ANSWER_TEXT + 1) }, { role: 'user', text: 'q' }])).toBe(false);
  });
});
