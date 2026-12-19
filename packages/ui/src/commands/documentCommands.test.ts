import {
  type AnnotationStamp,
  type ContractClient,
  type DispatchableCommand,
  type LibraryEntry,
  MAX_BLOCK_FACE_RUNS,
  clientOver,
} from '@monstera/contract';
import { type DocId, type DocVersion, type MessageKey, asDocId, asDocVersion, asFileHandle, err, ok } from '@monstera/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PAGE_BACKGROUND_DIALOG_ID } from '../dialogs/pageBackground.js';
import {
  DETECT_FIELDS_TIP,
  EN,
  FLATTEN_FORM_TIP,
  GROUP_DATA,
  TAB_ORDER_TIP,
  TOAST_FORM_RESET,
  TOAST_ACTIVE_CONTENT_REMOVED,
  TOAST_DOCUMENT_PROPERTIES_SET,
  TOAST_FIELDS_FLATTENED,
  TOAST_FORM_FLATTENED,
  TOAST_TAB_ORDER_SET,
  TOAST_FORM_DATA_IMPORTED,
  TOAST_PROTECTION_SET,
  TOAST_COPY_SAVED,
  TOAST_DOCUMENT_SIGNED,
  TOAST_EXCEL_SAVED,
  TOAST_EXCEL_SAVED_TABLES_LEFT_OUT,
  TOAST_FILES_SAVED,
  TOAST_FORM_DATA_SAVED,
  TOAST_IMAGES_SAVED,
  TOAST_PAGES_SAVED,
  TOAST_PDFA_SAVED,
  TOAST_POWERPOINT_SAVED,
  TOAST_SAVED,
  TOAST_SAVED_CLEARED,
  TOAST_SAVED_CLEARED_BACKUPS,
  TOAST_HELD_COPIES_DELETED,
  TOAST_NOTHING_MARKED,
  TOAST_SENT_TO_PRINTER,
  TOAST_SHOW_IN_FOLDER,
  TOAST_SIGNED_COPY_SAVED,
  TOAST_SMALLER_COPY_SAVED,
  TOAST_SNAPSHOT_SAVED,
  TOAST_TEXT_SAVED,
  TOAST_TOC_STALE,
  TOAST_TRANSITION_SET,
  TOAST_WORD_SAVED,
  SCAN_READERS_NONE,
} from '../messages/en.js';
import type { RecognisedWalk } from '../dialogs/ocrOutcome.js';
import { UNTRACKED } from '../runningTask.js';
import type { ScanReader } from '../dialogs/scanReader.js';
import type { ToastAction } from '../primitives/Toast.js';
import type { AnnotationSelection } from '../annotations/selectTool.js';
import type { CommandContext, UiCommand } from '../registries/commands.js';
import type { DialogReports } from '../registries/dialogs.js';
import { SettingsRegistry } from '../registries/settings.js';
import { ALL_SETTINGS } from '../settings/all.js';
import { DOCUMENT_PANEL_SETTING } from '../settings/layout.js';
import { PanelPresence } from '../panelPresence.js';
import { SettingsStore } from '../settingsStore.js';
import { outlinedMarkOf } from '../signatureFaces.js';
import { DocumentKeys } from '../documentKeys.js';
import type { ShowToast } from '../toasts.js';
import {
  type Applied,
  applyDocumentCommand,
  cropPagesCommand,
  watermarkPagesCommand,
  duplicatePageCommand,
  insertBlankPageCommand,
  headerFooterCommand,
  batesNumberCommand,
  exportFormDataFdfCommand,
  exportFormDataJsonCommand,
  exportFormDataXfdfCommand,
  detectFlatFieldsCommand,
  EDIT_TEXT_TOOL_ID,
  EDIT_TEXT_ADD_TOOL_ID,
  addTextCommand,
  commitBlocks,
  commitPageInsert,
  HAND_TOOL_ID,
  handToolCommand,
  selectTextCommand,
  type BlocksRead,
  type TextBlock,
  commitTextBlock,
  NO_BLOCK_FACES,
  readBlockFaces,
  editTextCommand,
  readPageContentBoxes,
  importFormDataFdfCommand,
  importFormDataJsonCommand,
  importFormDataXfdfCommand,
  saveCopyCommand,
  pageTransitionCommand,
  pageBackgroundCommand,
  resizePagesCommand,
  extractPagesCommand,
  insertFromPdfCommand,
  imagePagesFor,
  placeImage,
  mergeDocumentCommand,
  replacePageCommand,
  importPageAsLayerCommand,
  splitDocumentCommand,
  exportPageImagesCommand,
  exportLayoutTextCommand,
  exportExcelCommand,
  exportPowerPointCommand,
  printCommand,
  emailCommand,
  exportPdfaCommand,
  convertTextToCurvesCommand,
  optimizeCommand,
  closeOthersCommand,
  openSideBySideCommand,
  exportTextCommand,
  exportWordCommand,
  generateTocCommand,
  protectDocumentCommand,
  applyRedactionMarkCommand,
  applyRedactionsCommand,
  redactMatchesCommand,
  sanitizeDocumentCommand,
  documentPropertiesCommand,
  flattenFormCommand,
  resetFormCommand,
  tabOrderCommand,
  signDocument,
  signDocumentCommand,
  signaturesCommand,
  docusignRetrieveCommand,
  docusignSendCommand,
  deletePagesCommand,
  findDuplicatePagesCommand,
  movePageCommand,
  redoCommand,
  rotatePageCommand,
  deletePageCommand,
  saveCommand,
  saveDocument,
  snapshotRegion,
  undoCommand,
  type SignedEditing,
} from './documentCommands.js';
// THE COMMAND SOURCES AS TEXT, through Vite's `?raw` (this package never imports node:fs), for the page-count scan below.
import DOCUMENT_COMMANDS_SOURCE from './documentCommands.ts?raw';
import FIELD_ARRANGE_SOURCE from './fieldArrangeCommands.ts?raw';
import IMPORT_MARKDOWN_SOURCE from './importMarkdown.ts?raw';
import { namedWorkSetAside } from './namedWorkSetAside.js';
import type { SourceCommandDeps } from './sourceDocuments.js';

/**
 * What each document command hands back, and — more often — what it does not.
 *
 * ## Every case here asserts a DECISION, not a state
 *
 * These commands own one decision each: *did the document move, and to what*.
 * The state a correct decision produces is routinely the state an absent
 * decision produces too — a refused save and a successful one both leave the
 * renderer showing the same pixels — so what is asserted is the call that was or
 * was not made, with the arguments it carried.
 *
 * ## Why this is not covered by `App.test.tsx`
 *
 * That file asserts the control dispatches the command, which is the wired-tools
 * pair's UI half. It cannot see this: happy-dom implements no canvas and no
 * worker, so PDF.js never starts, the transport is never driven, and there is no
 * DOM observable for *the view was rebuilt against a new byte length*. A case
 * written against the range requests found zero of them.
 */

const DOC = asDocId('doc-1');

/**
 * This computer's fonts as `app.fontFamilies` answers them, which the three stamp dialogs read before they open
 * (ADR-0235): one installed family, so a dialog handed the unread list instead fails the case that asserts it.
 */
const FONTS = {
  listed: true,
  families: [{ name: 'Noto Sans', origin: 'installed', embedding: 'subset', bold: true, italic: true }],
  more: 0,
} as const;

/** The read every stamp command makes first, before its dialog opens. */
const FONT_READ = { id: 'app.fontFamilies', params: {} } as const;

/** The handle a faked write answers for what it wrote (the contract's `WRITTEN`). */
const WRITTEN = asFileHandle('Handle-written-by-the-fake');

/** Recognising first where the setting is off, which is every export case that is not about it (ADR-0118). */
const NOTHING_RECOGNISED = (): Promise<undefined> => Promise.resolve(undefined);

/** No reader on this machine and nothing to read with one: every Word case that is not about a handwritten or scanned document (ADR-0202). */
const NO_SCANS = {
  scanReaders: (): Promise<readonly ScanReader[]> => Promise.resolve([]),
  readScans: (): Promise<undefined> => Promise.resolve(undefined),
  // AND NO STATUS-BAR TASK: the Excel export shows a service's read there, and a case that is not about it shows nothing.
  track: UNTRACKED,
};

/** The editable PowerPoint export's recognising, over a document with no scanned page (ADR-0210). */
const NO_PAGES_TO_RECOGNISE = (): Promise<{ recognised: number; skipped: number; stopped: boolean }> =>
  Promise.resolve({ recognised: 0, skipped: 4, stopped: false });

/**
 * The unapplied-marks question answering *go ahead*, which is a document carrying no marks: every case that is not
 * about the question (item N1). The cases that are build their own and assert what was asked.
 */
const NOTHING_MARKED = (): Promise<boolean> => Promise.resolve(true);

/**
 * The pages an export's dialog answers in these cases (ADR-0161): not every page and not a run from the first, so a
 * command that sent every page, or a literal, in place of the answer fails — and `CHOSEN_SET` is them as runs, which is
 * how every command sends a page list.
 */
const CHOSEN = [2, 4, 5, 6];
const CHOSEN_SET = [2, [4, 6]];

const CONTEXT: CommandContext = {
  selectedPages: [],
  docId: DOC,
  version: asDocVersion(1),
  dirty: false,
  // NOT THE FIRST PAGE. A fixture at page 0 would make a command that ignored
  // the context and sent a literal zero pass every case below, which is the
  // exact defect the rotate shipped with in the other direction.
  page: 3,
  // AND NOT A COUNT THAT MAKES `page` THE LAST ONE, for the same reason one
  // step on: a document of exactly four pages would let a command that clamped
  // to the end look identical to one that used the page it was given.
  pageCount: 10,
  // THREE DOCUMENTS AND THE TARGET IS NOT FIRST, both deliberate. A list of two
  // would let a command that took `openDocuments[0]` pass, and a list whose
  // first entry is the target would let one that took `[1]` pass — so the
  // fixture separates *filtered the target out* from *skipped the first entry*.
  openDocuments: [
    { docId: asDocId('doc-0'), version: asDocVersion(1), byteLength: 10, name: 'Before' },
    { docId: DOC, version: asDocVersion(1), byteLength: 20, name: 'This one' },
    { docId: asDocId('doc-2'), version: asDocVersion(1), byteLength: 30, name: 'After' },
  ],
};

/**
 * A client for the second-document commands (`sourceDocuments.ts`): it answers each document's page count by its id —
 * 4 for `doc-0`, 7 for `doc-2`, 5 for a picked `doc-9` — and records every execute. Distinct counts, so a count offered
 * against the wrong document is a different list. `doc-gone` answers `document-not-open`, a source closed in between.
 */
function sourcesClient(): { readonly client: ContractClient; readonly executed: unknown[] } {
  const counts: Readonly<Record<string, number>> = { 'doc-0': 4, 'doc-2': 7, 'doc-9': 5 };
  const executed: unknown[] = [];
  const client = clientOver((id, params) => {
    if (id === 'document.viewModel') {
      const { docId } = params as { readonly docId: string };
      const pageCount = counts[docId];
      if (pageCount === undefined) return Promise.resolve(err({ code: 'document-not-open' }));
      return Promise.resolve(ok({ version: asDocVersion(1), pageCount, rotations: [0], direction: 'L2R' as const }));
    }
    executed.push(params);
    return Promise.resolve(ok({ version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }));
  });
  return { client, executed };
}

/** The context with no document, for the `when` cases. */
const NO_DOCUMENT: CommandContext = {
  selectedPages: [],
  docId: undefined,
  version: undefined,
  dirty: false,
  page: undefined,
  pageCount: undefined,
  openDocuments: [],
};

/** Who and when an annotation is attributed to — every deps object carries it. */
const stamp = (): AnnotationStamp => ({ author: 'A. Tester', created: '2026-09-24T09:38:00.000Z' });

/**
 * What an edit of a signed document needs (ADR-0149). No document a case here names is signed unless the case says so
 * with a bag of its own, so a copy opening through this one is a defect of the case and throws.
 */
const signatures: SignedEditing = {
  warn: () => true,
  reread: () => undefined,
  onOpened: () => {
    throw new Error('a case opened a copy for an edit without asking for one');
  },
};

/**
 * A client answering one channel, through the real schemas.
 *
 * `createClient` parses what comes back, so an answer these cases invent that
 * the contract would refuse fails here rather than teaching a command a shape
 * nothing ships.
 */
function clientAnswering(id: string, answer: unknown): ContractClient {
  return clientOver((asked) => {
    if (asked !== id) throw new Error(`this fixture answers ${id}, not ${asked}`);
    return Promise.resolve(ok(answer));
  });
}

/** A client whose one channel reports a declared failure. */
function clientFailing(code: string): ContractClient {
  return clientOver(() => Promise.resolve(err({ code })));
}

/**
 * Records what `onApplied` was called with, and what dialogs were opened.
 *
 * Both in one recorder because both are **calls a command makes or does not
 * make**, and every case here is about one of the two. A case that asserted only
 * the applied list would be satisfied by a command that reports nothing, which
 * is what all three of these did until 2026-08-30.
 */
function recorder(): {
  readonly applied: Applied[];
  readonly onApplied: (a: Applied) => void;
  readonly shown: { id: string; props: unknown }[];
  readonly ask: (id: string, props: unknown) => Promise<unknown>;
} {
  const applied: Applied[] = [];
  const shown: { id: string; props: unknown }[] = [];
  return {
    applied,
    onApplied: (a) => applied.push(a),
    shown,
    ask: askRecording(shown),
  };
}

/**
 * An `ask` that records the open and answers `undefined`.
 *
 * **Answers as a DISMISSAL**, which is what every dialog these cases open can
 * do: none of them declares a result. A stub resolving some value would let a
 * command that read an answer from an informational dialog pass — and the whole
 * point of ADR-0038's `never` default is that such a dialog cannot answer.
 */
function askRecording(
  shown: { id: string; props: unknown }[],
): (id: string, props: unknown) => Promise<unknown> {
  return (id, props) => {
    shown.push({ id, props });
    return Promise.resolve(undefined);
  };
}

/**
 * Records what a file-writing command SAID and what it wrote down.
 *
 * Both lists start empty and stay empty on every path that wrote nothing, which is what makes
 * `toStrictEqual([])` an assertion rather than a shape check: a command that confirmed a save
 * it did not make fails the refusal cases, and one that confirmed nothing fails the success
 * case. Neither is separable from the other's absence by looking at the document.
 */
function saving(): {
  toast: ShowToast;
  onSaved: (docId: DocId, version: DocVersion) => void;
  warnSignatureBreak: () => boolean;
  said: { kind: string; message: string }[];
  wrote: { docId: DocId; version: DocVersion }[];
} {
  const said: { kind: string; message: string }[] = [];
  const wrote: { docId: DocId; version: DocVersion }[] = [];
  return {
    // THE SHIPPED DEFAULT: a save that would break a signature asks.
    warnSignatureBreak: () => true,
    toast: (kind, message) => {
      said.push({ kind, message });
    },
    onSaved: (docId, version) => {
      wrote.push({ docId, version });
    },
    said,
    wrote,
  };
}

describe('rotate page', () => {
  it('hands back BOTH scalars, exactly as the channel answered them', async () => {
    const { applied, onApplied, ask } = recorder();
    const client = clientAnswering('document.execute', {
      version: asDocVersion(2),
      byteLength: 2048,
      historyDropped: 0,
      boxed: [],
      more: 0,
      unsealedCopies: [], unsealedUndoCopies: 0,
    });

    await rotatePageCommand({ client, onApplied, ask, stamp, signatures }).run(CONTEXT);

    // The byte length is the half that is easy to drop, and dropping it is not
    // visible in any state: the version alone rebinds the renderer's transport
    // to the previous image's length, which is a RangeError past the end of the
    // new document or a parse of a truncated one.
    // AND `skippedPages` EMPTY though main's answer here names none: the contract reads an answer without it as none.
    // AND `changedPages` ALL, the other way round: an answer naming none reads as every page (ADR-0262).
    expect(applied).toStrictEqual([
      { version: 2, byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0, skippedPages: [], changedPages: 'all' },
    ]);
  });

  /**
   * ADR-0254's renderer half: the pages a stamp left because they display nothing are named, through the one dialog.
   * The kernel half is `pdfLibFrame.test.ts`' mixed-page case; `main`'s is `documentCommands.test.ts`'. CONTROL: the
   * case above answers none and opens nothing.
   */
  it('names the pages a stamp left because they display nothing, through the one dialog (ADR-0254)', async () => {
    const { shown, onApplied, ask } = recorder();
    const client = clientAnswering('document.execute', {
      version: asDocVersion(2),
      byteLength: 2048,
      historyDropped: 0,
      boxed: [],
      more: 0,
      unsealedCopies: [],
      unsealedUndoCopies: 0,
      skippedPages: [2, 6],
    });

    await rotatePageCommand({ client, onApplied, ask, stamp, signatures }).run(CONTEXT);

    expect(shown).toStrictEqual([{ id: 'dialog.pages-left', props: { pages: [2, 6] } }]);
  });

  /**
   * ADR-0174's renderer half: the characters a command drew as boxes are told, by page, through the one dialog. The
   * kernel half is `proof:pdfiumcommand`'s boxed cases. CONTROL, in the case itself: the same answer with no box opens
   * nothing, so the dialog is the list's doing. (The comment here named a "declared-failure case below" until 2026-10-17;
   * none answers no box and opens nothing, SSSSSSS-22.)
   */
  it('tells the person which characters the command drew as boxes, and on which page', async () => {
    const answer = (boxed: { character: string; page: number }[]) => ({
      version: asDocVersion(2),
      byteLength: 2048,
      historyDropped: 0,
      boxed,
      more: boxed.length === 0 ? 0 : 2,
      unsealedCopies: [],
      unsealedUndoCopies: 0,
      skippedPages: [],
    });
    const drew = recorder();
    await rotatePageCommand({
      client: clientAnswering('document.execute', answer([{ character: '中', page: 3 }])),
      onApplied: drew.onApplied,
      ask: drew.ask,
      stamp,
      signatures,
    }).run(CONTEXT);
    expect(drew.shown).toStrictEqual([
      { id: 'dialog.boxed-characters', props: { from: 'edit', boxed: [{ character: '中', page: 3 }], more: 2 } },
    ]);

    const none = recorder();
    await rotatePageCommand({
      client: clientAnswering('document.execute', answer([])),
      onApplied: none.onApplied,
      ask: none.ask,
      stamp,
      signatures,
    }).run(CONTEXT);
    expect(none.shown).toStrictEqual([]);
  });

  /**
   * ADR-0178's renderer half: a protect that could not encrypt some older copies names them through the one window.
   * The kernel/host half is `apps/desktop`'s *copy seal FAILS still applies* case. CONTROL: the empty-list case below
   * opens nothing, so the window here is the list's doing — a renderer that opened it regardless would fail it.
   */
  it('names the older copies a protect could not encrypt, through the one window', async () => {
    const { shown, onApplied, ask } = recorder();
    const client = clientAnswering('document.execute', {
      version: asDocVersion(2),
      byteLength: 2048,
      historyDropped: 0,
      boxed: [],
      more: 0,
      unsealedCopies: ['report.pdf.bak', 'report.pdf.previous'],
      unsealedUndoCopies: 3,
    });

    await rotatePageCommand({ client, onApplied, ask, stamp, signatures }).run(CONTEXT);

    expect(shown).toStrictEqual([
      { id: 'dialog.unsealed-copies', props: { copies: ['report.pdf.bak', 'report.pdf.previous'], undoCopies: 3 } },
    ]);
  });

  it('undo copies alone open the window too, by count: no backup is named and the person is still told', async () => {
    const { shown, onApplied, ask } = recorder();
    const client = clientAnswering('document.execute', {
      version: asDocVersion(2),
      byteLength: 2048,
      historyDropped: 0,
      boxed: [],
      more: 0,
      unsealedCopies: [],
      unsealedUndoCopies: 2,
    });

    await rotatePageCommand({ client, onApplied, ask, stamp, signatures }).run(CONTEXT);

    expect(shown).toStrictEqual([{ id: 'dialog.unsealed-copies', props: { copies: [], undoCopies: 2 } }]);
  });

  it('a REDONE protect that could not seal a copy opens the window, as an applied one does (VVVVVVV-6)', async () => {
    const { shown, onApplied, ask } = recorder();
    const client = clientAnswering('document.redo', {
      kind: 'redone',
      version: asDocVersion(4),
      byteLength: 2048,
      unsealedCopies: ['report.pdf.bak'],
      unsealedUndoCopies: 0,
    });

    await redoCommand({ client, onApplied, ask, stamp, signatures }).run(CONTEXT);

    expect(shown).toStrictEqual([{ id: 'dialog.unsealed-copies', props: { copies: ['report.pdf.bak'], undoCopies: 0 } }]);
  });

  it('CONTROL: a redo that left nothing unsealed opens no window', async () => {
    const { shown, onApplied, ask } = recorder();
    const client = clientAnswering('document.redo', {
      kind: 'redone',
      version: asDocVersion(4),
      byteLength: 2048,
      unsealedCopies: [],
      unsealedUndoCopies: 0,
    });

    await redoCommand({ client, onApplied, ask, stamp, signatures }).run(CONTEXT);

    expect(shown).toStrictEqual([]);
  });

  it('CONTROL: a command that sealed every copy opens no unsealed-copies window', async () => {
    const { shown, onApplied, ask } = recorder();
    const client = clientAnswering('document.execute', {
      version: asDocVersion(2),
      byteLength: 2048,
      historyDropped: 0,
      boxed: [],
      more: 0,
      unsealedCopies: [], unsealedUndoCopies: 0,
    });

    await rotatePageCommand({ client, onApplied, ask, stamp, signatures }).run(CONTEXT);

    expect(shown).toStrictEqual([]);
  });

  /**
   * Invariant 18's obligation, as a pair. This half asserts the command TELLS
   * the user; the kernel half (`commandBus.test.ts`) asserts the trim really
   * happened and by how much.
   */
  it('tells the user when the command cost undo steps, and says how many', async () => {
    const { applied, shown, onApplied, ask } = recorder();
    const client = clientAnswering('document.execute', {
      version: asDocVersion(2),
      byteLength: 2048,
      historyDropped: 3,
      boxed: [],
      more: 0,
      unsealedCopies: [], unsealedUndoCopies: 0,
    });

    await rotatePageCommand({ client, onApplied, ask, stamp, signatures }).run(CONTEXT);

    expect(shown).toStrictEqual([
      { id: 'dialog.history-trimmed', props: { dropped: 3 } },
    ]);
    // AND THE VIEW STILL MOVED. The command succeeded; a version reported to
    // nobody would leave the renderer showing the page as it was while a dialog
    // explains what the rotation cost.
    expect(applied).toStrictEqual([
      { version: 2, byteLength: 2048, historyDropped: 3, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0, skippedPages: [], changedPages: 'all' },
    ]);
  });

  it('a declared failure changes nothing, so the view is not rebuilt', async () => {
    // `document-busy` leaves the document exactly as it was. Telling the caller
    // it moved would make the renderer reopen for nothing — a visible reparse
    // for an operation that did not happen. Asserting the absent call is the
    // only thing that separates this from a command that always reports.
    const { applied, onApplied, ask } = recorder();

    await rotatePageCommand({ client: clientFailing('document-busy'), onApplied, ask, stamp, signatures }).run(
      CONTEXT,
    );

    expect(applied).toStrictEqual([]);
  });

  it('...and it is REPORTED, because a refusal nobody renders is a dead control', async () => {
    // ADR-0009 §9 hands the renderer a code and never a diagnostic. That is half
    // a mechanism: until 2026-08-30 every code here met a bare `if (!ok) return`,
    // so a busy document and a working one produced the same nothing on screen.
    //
    // The code is asserted, not the dialog id alone: three commands share one
    // dialog, and which sentence the user reads is decided entirely by the code
    // that is passed through.
    const { shown, onApplied, ask } = recorder();

    await rotatePageCommand({ client: clientFailing('document-busy'), onApplied, ask, stamp, signatures }).run(
      CONTEXT,
    );

    expect(shown).toStrictEqual([
      { id: 'dialog.command-problem', props: { code: 'document-busy' } },
    ]);
  });

  it('CONTROL: a command that SUCCEEDED reports nothing', async () => {
    // Without this, the case above is satisfied by a command that opens the
    // dialog every time — which would put "that could not be done" in front of
    // a user whose rotation worked, and no other case here would notice.
    const { shown, onApplied, ask } = recorder();
    const client = clientAnswering('document.execute', {
      version: asDocVersion(2),
      byteLength: 2048,
      historyDropped: 0,
      boxed: [],
      more: 0,
      unsealedCopies: [], unsealedUndoCopies: 0,
    });

    await rotatePageCommand({ client, onApplied, ask, stamp, signatures }).run(CONTEXT);

    expect(shown).toStrictEqual([]);
  });

  it('is unavailable with no document focused', () => {
    // `when` is what keeps it off the start screen, and the registry applies it
    // before any projection — so a surface never has to ask, which is the
    // difference between a control that is absent and one that is present and
    // does nothing.
    const { onApplied, ask } = recorder();
    const command = rotatePageCommand({ client: clientFailing('document-busy'), onApplied, ask, stamp, signatures });

    expect(command.when?.(NO_DOCUMENT)).toBe(false);
    expect(command.when?.(CONTEXT)).toBe(true);
  });
});

/**
 * ADR-0253's renderer half: a command main answered `out-of-memory` opens the memory window with the computer's figure,
 * and *Try again* sends the same command again. CONTROL: an `internal` failure still opens *Something went wrong*.
 */
describe('memory that ran out, proven', () => {
  const MEMORY = { totalBytes: 8 * 1024 ** 3, availableBytes: 300 * 1024 ** 2, othersUsingMost: true };

  /** A client answering `out-of-memory` to the first `count` executes and applying the next, counting every send. */
  function outOfMemoryThen(count: number): { readonly client: ContractClient; readonly sends: () => number } {
    let sends = 0;
    const client = clientOver((asked) => {
      if (asked !== 'document.execute') throw new Error(`this fixture answers document.execute, not ${asked}`);
      sends += 1;
      return Promise.resolve(
        sends <= count
          ? err({ code: 'out-of-memory', detail: MEMORY })
          : ok({ version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }),
      );
    });
    return { client, sends: () => sends };
  }

  it('opens the memory window with the figures, and Try again sends the command again, which applies', async () => {
    const { applied, shown, onApplied } = recorder();
    const { client, sends } = outOfMemoryThen(1);
    const ask = (id: string, props: unknown): Promise<unknown> => {
      shown.push({ id, props });
      return Promise.resolve(id === 'dialog.out-of-memory' ? { kind: 'try-again' } : undefined);
    };

    await rotatePageCommand({ client, onApplied, ask, stamp, signatures }).run(CONTEXT);

    expect(shown).toStrictEqual([{ id: 'dialog.out-of-memory', props: MEMORY }]);
    expect(sends()).toBe(2);
    expect(applied).toHaveLength(1);
  });

  it('a dismissed memory window sends nothing more and opens no other window', async () => {
    const { applied, shown, onApplied, ask } = recorder();
    const { client, sends } = outOfMemoryThen(5);

    await rotatePageCommand({ client, onApplied, ask, stamp, signatures }).run(CONTEXT);

    expect(shown).toStrictEqual([{ id: 'dialog.out-of-memory', props: MEMORY }]);
    expect(sends()).toBe(1);
    expect(applied).toStrictEqual([]);
  });

  it('CONTROL: an internal failure opens Something went wrong with its reference, not the memory window', async () => {
    const { shown, onApplied, ask } = recorder();
    const client = clientOver(() => Promise.resolve(err({ code: 'internal', incident: 'i7' })));

    await rotatePageCommand({ client, onApplied, ask, stamp, signatures }).run(CONTEXT);

    expect(shown).toStrictEqual([{ id: 'dialog.command-problem', props: { code: 'internal', incident: 'i7' } }]);
  });
});

describe('redo', () => {
  it('hands back both scalars when the log stepped forward', async () => {
    const { applied, onApplied, ask } = recorder();
    const client = clientAnswering('document.redo', {
      kind: 'redone',
      version: asDocVersion(4),
      byteLength: 777,
      unsealedCopies: [],
      unsealedUndoCopies: 0,
    });

    await redoCommand({ client, onApplied, ask, stamp, signatures }).run(CONTEXT);

    // AND THE PAGES IT CHANGED, every page for an answer that names none (ADR-0262).
    expect(applied).toStrictEqual([{ version: 4, byteLength: 777, changedPages: 'all' }]);
  });

  it('nothing-to-redo changed nothing, so the view is not rebuilt — the call not made', async () => {
    const { applied, shown, onApplied, ask } = recorder();

    await redoCommand({ client: clientAnswering('document.redo', { kind: 'nothing-to-redo' }), onApplied, ask, stamp, signatures }).run(
      CONTEXT,
    );

    expect(applied).toStrictEqual([]);
    expect(shown).toStrictEqual([]);
  });

  it('a declared failure is REPORTED, with its code', async () => {
    const { applied, shown, onApplied, ask } = recorder();

    await redoCommand({ client: clientFailing('document-busy'), onApplied, ask, stamp, signatures }).run(CONTEXT);

    expect(applied).toStrictEqual([]);
    expect(shown).toStrictEqual([{ id: 'dialog.command-problem', props: { code: 'document-busy' } }]);
  });
});

describe('move page up / down — Organize › Arrange', () => {
  function recordingExecute(): { client: ContractClient; sent: { id: string; params: unknown }[] } {
    const sent: { id: string; params: unknown }[] = [];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      return Promise.resolve(ok({ version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }));
    });
    return { client, sent };
  }

  it.each([
    ['earlier', 2],
    ['later', 4],
  ] as const)('moves the page on show one place %s, as the drag would', async (direction, to) => {
    // FROM THE CONTEXT'S PAGE, which is 3 and not 0 — a command sending a literal would move
    // another page and pass any case whose fixture sat at the start.
    const { client, sent } = recordingExecute();
    const { onApplied, ask } = recorder();

    await movePageCommand({ client, onApplied, ask, stamp, signatures }, direction).run(CONTEXT);

    expect(sent).toStrictEqual([
      { id: 'document.execute', params: { docId: DOC, command: { kind: 'movePage', from: 3, to } } },
    ]);
  });

  it('is hidden at the end it cannot move past, and shown everywhere else', () => {
    // Asserted on BOTH commands at BOTH ends: a `when` that tested the wrong bound for one
    // direction would hide *Move page up* on the last page, which no single-end case sees.
    const { onApplied, ask } = recorder();
    const client = clientFailing('document-busy');
    const up = movePageCommand({ client, onApplied, ask, stamp, signatures }, 'earlier');
    const down = movePageCommand({ client, onApplied, ask, stamp, signatures }, 'later');
    const first = { ...CONTEXT, page: 0 };
    const last = { ...CONTEXT, page: 9 };

    expect([up.when?.(first), up.when?.(last), up.when?.(CONTEXT)]).toStrictEqual([false, true, true]);
    expect([down.when?.(first), down.when?.(last), down.when?.(CONTEXT)]).toStrictEqual([true, false, true]);
    expect([up.when?.(NO_DOCUMENT), down.when?.(NO_DOCUMENT)]).toStrictEqual([false, false]);
  });
});

describe('undo', () => {
  it('hands back both scalars when something moved', async () => {
    const { applied, onApplied, ask } = recorder();
    const client = clientAnswering('document.undo', {
      kind: 'undone',
      version: asDocVersion(2),
      byteLength: 900,
    });

    await undoCommand({ client, onApplied, ask, stamp, signatures }).run(CONTEXT);

    // NO `historyDropped`, and that is the channel rather than an omission:
    // `document.undo` does not carry one, because undo cannot grow the log and
    // therefore never sheds. A field here would be this command inventing a
    // number the kernel did not report.
    // AND THE PAGES IT CHANGED, every page for an answer that names none (ADR-0262).
    expect(applied).toStrictEqual([{ version: 2, byteLength: 900, changedPages: 'all' }]);
  });

  it('an exhausted log is a SUCCESS that changed nothing', async () => {
    // `nothing-to-undo` is `ok`, and a command that reported it as a move would
    // reopen the document because a user pressed a key one time too many. The
    // outcome shape is what separates them — the envelope is `ok` either way.
    const { applied, onApplied, ask } = recorder();
    const client = clientAnswering('document.undo', { kind: 'nothing-to-undo' });

    await undoCommand({ client, onApplied, ask, stamp, signatures }).run(CONTEXT);

    expect(applied).toStrictEqual([]);
  });

  it('declares the chord, because a chord is a property of the command', () => {
    // §7 makes the shortcut map a projection of the registry, so declaring it
    // here is the whole of registering it. A keymap listing it separately would
    // be the second wiring place.
    const { onApplied, ask } = recorder();
    expect(undoCommand({ client: clientFailing('document-busy'), onApplied, ask, stamp, signatures }).shortcut).toBe(
      'Ctrl+Z',
    );
  });
});

describe('save', () => {
  it('dispatches, and takes no callback at all', async () => {
    // THE TYPE IS THE ASSERTION, and it is why this reads as a shorter case than
    // its siblings. A save changes the file, not the document: the canonical
    // image main holds is the same bytes the renderer is already showing, so
    // rebuilding the view would reparse a document that has not changed.
    //
    // `saveCommand` therefore takes no `onApplied` — there is no shape in which
    // it can report a move, rather than a rule about not calling one (B5).
    let asked: string | undefined;
    const client = clientOver((id) => {
      asked = id;
      return Promise.resolve(ok({ kind: 'saved', version: asDocVersion(2), cleared: null, held: [] }));
    });

    const shown: { id: string; props: unknown }[] = [];
    const { toast, onSaved, said, wrote } = saving();
    await saveCommand({
      client,
      ask: askRecording(shown),
      toast,
      onSaved,
      warnSignatureBreak: () => true,
      settleMarks: NOTHING_MARKED,
    }).run(CONTEXT);

    expect(asked).toBe('document.save');
    // ASSERT THE CALL THAT WAS NOT MADE. A dialog on the successful path is one
    // that appears every time the user presses Ctrl+S, and the tidy end state —
    // a saved document — is identical either way.
    expect(shown).toStrictEqual([]);
    // AND THE TWO CALLS THAT WERE. Until 2026-09-23 this case ended above, and the command
    // was correct by it while a person pressing Ctrl+S saw nothing change — the owner's
    // report. Nothing observable about the document separates a save that confirmed itself
    // from one that did not, so the confirmation has to be asserted as a call.
    expect(said).toStrictEqual([{ kind: 'done', message: TOAST_SAVED }]);
    // THE VERSION MAIN ANSWERED, not one derived here: `savedVersion` is compared against
    // `version` to draw the dot, so a recorder handed the wrong number leaves a saved
    // document showing as dirty for ever.
    expect(wrote).toStrictEqual([{ docId: CONTEXT.docId, version: asDocVersion(2) }]);
  });

  describe('a document TOO DEEP TO SAVE (the owner decision of 2026-10-16)', () => {
    /** Main answers `too-deep` to the save and `copied` to a copy without bookmarks. */
    const deepClient = (copy: unknown): { client: ContractClient; sent: { id: string; params: unknown }[] } => {
      const sent: { id: string; params: unknown }[] = [];
      const client = clientOver((id, params) => {
        sent.push({ id, params });
        return Promise.resolve(ok(id === 'document.save' ? { kind: 'too-deep', bookmarks: true } : copy));
      });
      return { client, sent };
    };

    it('SAYS SO, and the offered copy is sent WITHOUT BOOKMARKS and confirmed', async () => {
      const shown: { id: string; props: unknown }[] = [];
      const { client, sent } = deepClient({ kind: 'copied', bytes: 10, written: WRITTEN });
      const { toast, onSaved, said, wrote } = saving();
      const ask = (id: string, props: unknown): Promise<unknown> => {
        shown.push({ id, props });
        return Promise.resolve(id === 'dialog.save-too-deep' ? 'copy-without-bookmarks' : undefined);
      };
      expect(await saveDocument({ client, ask, toast, onSaved, warnSignatureBreak: () => true }, DOC, 'attended')).toBe(false);
      expect(shown).toStrictEqual([{ id: 'dialog.save-too-deep', props: { bookmarks: true } }]);
      expect(sent).toStrictEqual([
        { id: 'document.save', params: { docId: DOC, breakSignatures: false } },
        { id: 'document.saveCopy', params: { docId: DOC, withoutBookmarks: true } },
      ]);
      expect(said.map((one) => one.message)).toStrictEqual([TOAST_COPY_SAVED]);
      // NOT SAVED: the document's own file was not written, so its dot stays.
      expect(wrote).toStrictEqual([]);
    });

    it('CONTROL: AN AUTOSAVE says nothing and writes no copy', async () => {
      const shown: unknown[] = [];
      const { client, sent } = deepClient({ kind: 'cancelled' });
      const { toast, onSaved } = saving();
      const ask = (id: string): Promise<unknown> => {
        shown.push(id);
        return Promise.resolve('copy-without-bookmarks');
      };
      expect(await saveDocument({ client, ask, toast, onSaved, warnSignatureBreak: () => true }, DOC, 'unattended')).toBe(false);
      expect(shown).toStrictEqual([]);
      expect(sent.map((one) => one.id)).toStrictEqual(['document.save']);
    });
  });

  describe('a signed document’s file that could NOT TAKE THE APPEND (ADR-0291 question 4)', () => {
    /**
     * Main answers `append-refused` to a save that is not whole and `saved` to one that is, `copied` to a whole copy, and
     * the document's certification as the case says.
     */
    const refusingClient = (certification: { level: 'form-fill'; signer: string } | null = null) => {
      const sent: { id: string; params: unknown }[] = [];
      const client = clientOver((id, params) => {
        if (id === 'document.certification') return Promise.resolve(ok({ certification, signed: true }));
        sent.push({ id, params });
        if (id === 'document.saveCopy') return Promise.resolve(ok({ kind: 'copied', bytes: 10, written: WRITTEN }));
        const whole = (params as { whole?: true }).whole === true;
        return Promise.resolve(ok(whole ? { kind: 'saved', version: asDocVersion(3), cleared: null, held: [] } : { kind: 'append-refused' }));
      });
      return { client, sent };
    };
    const choosing = (answer: unknown) => {
      const shown: { id: string; props: unknown }[] = [];
      const ask = (id: string, props: unknown): Promise<unknown> => {
        shown.push({ id, props });
        return Promise.resolve(id === 'dialog.append-refused' ? answer : undefined);
      };
      return { shown, ask };
    };

    it('SAVE ANYWAY writes the file whole, agreed to break its signatures, and the save lands', async () => {
      const { client, sent } = refusingClient();
      const { shown, ask } = choosing('anyway');
      const { toast, onSaved, wrote } = saving();
      expect(await saveDocument({ client, ask, toast, onSaved, warnSignatureBreak: () => true }, DOC, 'attended')).toBe(true);
      expect(shown).toStrictEqual([{ id: 'dialog.append-refused', props: { certified: false, copying: false } }]);
      expect(sent).toStrictEqual([
        { id: 'document.save', params: { docId: DOC, breakSignatures: false } },
        { id: 'document.save', params: { docId: DOC, breakSignatures: true, whole: true } },
      ]);
      expect(wrote).toStrictEqual([{ docId: DOC, version: asDocVersion(3) }]);
    });

    it('SAVE A COPY writes a whole copy and confirms it, and the document’s own file is not written', async () => {
      const { client, sent } = refusingClient();
      const { ask } = choosing('copy');
      const { toast, onSaved, said, wrote } = saving();
      expect(await saveDocument({ client, ask, toast, onSaved, warnSignatureBreak: () => true }, DOC, 'attended')).toBe(false);
      expect(sent.map((one) => one.params)).toStrictEqual([{ docId: DOC, breakSignatures: false }, { docId: DOC, whole: true }]);
      expect(said.map((one) => one.message)).toStrictEqual([TOAST_COPY_SAVED]);
      expect(wrote).toStrictEqual([]);
    });

    it('a CERTIFIED document is told so, which offers no Save anyway; CONTROL: Cancel and an autosave write nothing', async () => {
      const certified = refusingClient({ level: 'form-fill', signer: 'Grace Hopper' });
      const asked = choosing(undefined);
      const { toast, onSaved } = saving();
      expect(await saveDocument({ client: certified.client, ask: asked.ask, toast, onSaved, warnSignatureBreak: () => true }, DOC, 'attended')).toBe(false);
      expect(asked.shown).toStrictEqual([{ id: 'dialog.append-refused', props: { certified: true, copying: false } }]);
      expect(certified.sent.map((one) => one.id)).toStrictEqual(['document.save']);

      const unattended = refusingClient();
      const timer = choosing('anyway');
      expect(await saveDocument({ client: unattended.client, ask: timer.ask, toast, onSaved, warnSignatureBreak: () => true }, DOC, 'unattended')).toBe(false);
      expect(timer.shown).toStrictEqual([]);
      expect(unattended.sent.map((one) => one.id)).toStrictEqual(['document.save']);
    });
  });

  describe('a save that would BREAK SIGNATURES (saving.warn-signature-break)', () => {
    /** Main answers `breaks-signatures` to a save that has not agreed, and `saved` to one that has. */
    const signedClient = (): { client: ContractClient; sent: unknown[] } => {
      const sent: unknown[] = [];
      const client = clientOver((_id, params) => {
        sent.push(params);
        const agreed = (params as { breakSignatures: boolean }).breakSignatures;
        return Promise.resolve(
          ok(agreed ? { kind: 'saved', version: asDocVersion(3), cleared: null, held: [] } : { kind: 'breaks-signatures', signatures: 2 }),
        );
      });
      return { client, sent };
    };
    const agreeing = (answer: unknown) => (id: string, props: unknown): Promise<unknown> => {
      shownHere.push({ id, props });
      return Promise.resolve(answer);
    };
    let shownHere: { id: string; props: unknown }[] = [];

    it('ASKS, and saves saying so once the person agrees', async () => {
      shownHere = [];
      const { client, sent } = signedClient();
      const { toast, onSaved, wrote } = saving();
      const saved = await saveDocument(
        { client, ask: agreeing({ save: true }), toast, onSaved, warnSignatureBreak: () => true },
        CONTEXT.docId ?? DOC,
        'attended',
      );
      expect(saved).toBe(true);
      expect(shownHere).toStrictEqual([{ id: 'dialog.signature-break', props: { signatures: 2 } }]);
      expect(sent).toStrictEqual([
        { docId: CONTEXT.docId, breakSignatures: false },
        { docId: CONTEXT.docId, breakSignatures: true },
      ]);
      expect(wrote).toStrictEqual([{ docId: CONTEXT.docId, version: asDocVersion(3) }]);
    });

    it('CONTROL: DISMISSED keeps the signatures — nothing saved, the document still unsaved', async () => {
      shownHere = [];
      const { client, sent } = signedClient();
      const { toast, onSaved, wrote } = saving();
      expect(
        await saveDocument({ client, ask: agreeing(undefined), toast, onSaved, warnSignatureBreak: () => true }, CONTEXT.docId ?? DOC, 'attended'),
      ).toBe(false);
      expect(sent).toStrictEqual([{ docId: CONTEXT.docId, breakSignatures: false }]);
      expect(wrote).toStrictEqual([]);
    });

    it('with the warning OFF it saves without asking', async () => {
      shownHere = [];
      const { client, sent } = signedClient();
      expect(
        await saveDocument({ client, ask: agreeing(undefined), ...saving(), warnSignatureBreak: () => false }, CONTEXT.docId ?? DOC, 'attended'),
      ).toBe(true);
      expect(shownHere).toStrictEqual([]);
      expect(sent).toHaveLength(2);
    });

    it('UNATTENDED — autosave — never breaks one and never asks, whatever the setting', async () => {
      shownHere = [];
      const { client, sent } = signedClient();
      expect(
        await saveDocument({ client, ask: agreeing({ save: true }), ...saving(), warnSignatureBreak: () => false }, CONTEXT.docId ?? DOC, 'unattended'),
      ).toBe(false);
      expect(shownHere).toStrictEqual([]);
      expect(sent).toStrictEqual([{ docId: CONTEXT.docId, breakSignatures: false }]);
    });
  });

  /**
   * ADR-0139, at the page: a removal's save deleted, unasked, the older copies Monstera made, and the confirmation
   * says so; a file named like a backup that Monstera did not make was kept, and only a person is told its name.
   */
  describe('a REMOVAL’S save — what it deleted, and what it kept', () => {
    interface Cleared {
      backups: number;
      undoCopies: number;
      kept: string[];
    }
    const removalClient = (cleared: Cleared | null): { client: ContractClient; sent: string[] } => {
      const sent: string[] = [];
      const client = clientOver((id) => {
        sent.push(id);
        return Promise.resolve(ok({ kind: 'saved', version: asDocVersion(4), cleared, held: [] }));
      });
      return { client, sent };
    };
    const savedWith = async (cleared: Cleared | null, attendance: 'attended' | 'unattended') => {
      const { client, sent } = removalClient(cleared);
      const asked: { id: string; props: unknown }[] = [];
      const record = saving();
      const ask = (id: string, props: unknown): Promise<unknown> => {
        asked.push({ id, props });
        return Promise.resolve(undefined);
      };
      expect(await saveDocument({ client, ask, ...record }, DOC, attendance)).toBe(true);
      return { said: record.said.map((toast) => toast.message), asked, sent };
    };

    it('the confirmation SAYS the copies were deleted — and that undo stops here when undo copies went', async () => {
      expect((await savedWith({ backups: 2, undoCopies: 1, kept: [] }, 'attended')).said).toStrictEqual([TOAST_SAVED_CLEARED]);
      expect((await savedWith({ backups: 1, undoCopies: 0, kept: [] }, 'attended')).said).toStrictEqual([TOAST_SAVED_CLEARED_BACKUPS]);
      // CONTROL: nothing deleted, and an ordinary save, both say the plain word.
      expect((await savedWith({ backups: 0, undoCopies: 0, kept: [] }, 'attended')).said).toStrictEqual([TOAST_SAVED]);
      expect((await savedWith(null, 'attended')).said).toStrictEqual([TOAST_SAVED]);
    });

    it('a file Monstera did not make is NAMED to a person; nothing else is asked, and the page sends nothing more', async () => {
      const named = await savedWith({ backups: 1, undoCopies: 1, kept: ['report.pdf.bak2'] }, 'attended');
      expect(named.asked).toStrictEqual([{ id: 'dialog.kept-backups', props: { kept: ['report.pdf.bak2'] } }]);
      // THE DELETION IS MAIN'S, inside the save: the page asks for nothing after it.
      expect(named.sent).toStrictEqual(['document.save']);
      // CONTROL: a timer's save has nobody to tell, and a save that kept nothing names nothing.
      expect((await savedWith({ backups: 1, undoCopies: 1, kept: ['report.pdf.bak2'] }, 'unattended')).asked).toStrictEqual([]);
      expect((await savedWith({ backups: 1, undoCopies: 1, kept: [] }, 'attended')).asked).toStrictEqual([]);
    });
  });

  /** CR-DOC-10, at the page: a copy another program held is named, and *Delete now* asks main to try again. */
  describe('a save that left a copy HELD by another program', () => {
    /** Main's answers: the save names `held`, and each retry answers the next of `retries`. */
    const heldClient = (held: string[], retries: string[][]): { client: ContractClient; sent: string[] } => {
      const sent: string[] = [];
      let retry = 0;
      const client = clientOver((id) => {
        sent.push(id);
        if (id === 'document.deleteHeldCopies') return Promise.resolve(ok({ held: retries[retry++] ?? [] }));
        return Promise.resolve(ok({ kind: 'saved', version: asDocVersion(4), cleared: null, held }));
      });
      return { client, sent };
    };

    it('names the copy, and DELETE NOW sends exactly `document.deleteHeldCopies` for this document; none left is said', async () => {
      const { client, sent } = heldClient(['report.pdf.bak'], [[]]);
      const asked: { id: string; props: unknown }[] = [];
      const record = saving();
      const ask = (id: string, props: unknown): Promise<unknown> => {
        asked.push({ id, props });
        return Promise.resolve({ delete: true });
      };
      expect(await saveDocument({ client, ask, ...record }, DOC, 'attended')).toBe(true);
      expect(asked).toStrictEqual([{ id: 'dialog.held-copies', props: { held: ['report.pdf.bak'], still: false } }]);
      expect(sent).toStrictEqual(['document.save', 'document.deleteHeldCopies']);
      expect(record.said.map((toast) => toast.message)).toStrictEqual([TOAST_SAVED, TOAST_HELD_COPIES_DELETED]);
    });

    it('a copy STILL held is named again, saying so; closing then keeps it and sends nothing more', async () => {
      const { client, sent } = heldClient(['report.pdf.bak'], [['report.pdf.bak']]);
      const asked: { id: string; props: unknown }[] = [];
      const answers: unknown[] = [{ delete: true }, undefined];
      const ask = (id: string, props: unknown): Promise<unknown> => {
        asked.push({ id, props });
        return Promise.resolve(answers.shift());
      };
      expect(await saveDocument({ client, ask, ...saving() }, DOC, 'attended')).toBe(true);
      expect(asked.map((one) => one.props)).toStrictEqual([
        { held: ['report.pdf.bak'], still: false },
        { held: ['report.pdf.bak'], still: true },
      ]);
      expect(sent).toStrictEqual(['document.save', 'document.deleteHeldCopies']);
    });

    it('CONTROL: an autosave asks nothing, and a save that owes nothing names nothing', async () => {
      const ask = (): Promise<unknown> => Promise.resolve({ delete: true });
      const autosaved = heldClient(['report.pdf.bak'], []);
      expect(await saveDocument({ client: autosaved.client, ask, ...saving() }, DOC, 'unattended')).toBe(true);
      expect(autosaved.sent).toStrictEqual(['document.save']);
      const clean = heldClient([], []);
      expect(await saveDocument({ client: clean.client, ask, ...saving() }, DOC, 'attended')).toBe(true);
      expect(clean.sent).toStrictEqual(['document.save']);
    });
  });

  it('a refused save CONFIRMS NOTHING and records no saved version', async () => {
    // THE CONTROL for the case above, and it is the load-bearing half. A `saveDocument` that
    // raised its toast before reading `kind` passes every assertion up there — the toast is
    // present, the version is recorded — and tells a person their work is on disk when the
    // file was never written. Only a refusal separates the two, and only by what was NOT
    // called: the document is unsaved either way, the dialog opens either way.
    const client = clientAnswering('document.save', { kind: 'refused', reason: 'contested' });
    const shown: { id: string; props: unknown }[] = [];
    const { toast, onSaved, said, wrote } = saving();

    await saveCommand({
      client,
      ask: askRecording(shown),
      toast,
      onSaved,
      warnSignatureBreak: () => true,
      settleMarks: NOTHING_MARKED,
    }).run(CONTEXT);

    expect(said).toStrictEqual([]);
    expect(wrote).toStrictEqual([]);
    // The dialog still opens, so this case cannot pass by the command doing nothing at all.
    expect(shown).toStrictEqual([{ id: 'dialog.save-problem', props: { outcome: 'contested' } }]);
  });

  it('a refused save TELLS the user, and says which refusal it was', async () => {
    // Invariant 18: a failed save never loses work, and `refused` leaves the
    // document intact, still dirty, with its log untouched. It is not a failure
    // code and must not become an exception here.
    //
    // IT WAS SILENT UNTIL 2026-08-30, which is worse than an error: the command
    // received the answer and returned, so pressing Save produced exactly what
    // success produces. The previous version of this case pinned that silence as
    // current behaviour; this one pins the answer.
    //
    // `reason` is required by the schema, which is the boundary insisting a
    // refusal says which of the four it was — the difference between "somebody
    // else has the file" and "the target is gone" is the whole of what a user
    // can act on, so it is asserted rather than the dialog id alone.
    const client = clientAnswering('document.save', { kind: 'refused', reason: 'contested' });
    const shown: { id: string; props: unknown }[] = [];

    await expect(
      saveCommand({ client, ask: askRecording(shown), ...saving(), settleMarks: NOTHING_MARKED }).run(CONTEXT),
    ).resolves.toBeUndefined();

    expect(shown).toStrictEqual([
      { id: 'dialog.save-problem', props: { outcome: 'contested' } },
    ]);
  });

  it('a write failure reaches the same dialog, flattened into one enum, and EACH CAUSE to its own sentence (7b)', async () => {
    // The channel answers two shapes describing one thing — `{kind: 'refused',
    // reason}` and `{kind: 'write-failed', cause}` — and the dialog takes one enum,
    // so its body switches once. Without this case the flattening is exercised on
    // one side only, and the side with no `reason` field is the one that would
    // send `undefined`.
    const rows = [
      ['read-only', 'write-read-only'],
      ['held', 'write-held'],
      ['folder-read-only', 'write-folder-read-only'],
      ['disk-full', 'write-disk-full'],
      ['unknown', 'write-failed'],
    ] as const;
    for (const [cause, outcome] of rows) {
      const client = clientAnswering('document.save', { kind: 'write-failed', cause });
      const shown: { id: string; props: unknown }[] = [];

      await saveCommand({ client, ask: askRecording(shown), ...saving(), settleMarks: NOTHING_MARKED }).run(CONTEXT);

      expect([cause, shown]).toStrictEqual([cause, [{ id: 'dialog.save-problem', props: { outcome } }]]);
    }
  });

  it('a DECLARED FAILURE goes to the OTHER dialog, because it is a different kind of refusal', async () => {
    // `document-busy` is transient; `document-poisoned` is the supervisor's
    // decision. Putting "the file was not written — your changes are still
    // here" in front of either is wrong twice over: nothing was written and
    // nothing was attempted.
    //
    // The assertion is which DIALOG, and that is the case. Both are dialogs and
    // both leave the document unsaved, so the end state cannot separate them —
    // only the id can.
    const client = clientOver(() =>
      Promise.resolve(err({ code: 'document-busy' as const })),
    );
    const shown: { id: string; props: unknown }[] = [];

    await saveCommand({ client, ask: askRecording(shown), ...saving(), settleMarks: NOTHING_MARKED }).run(CONTEXT);

    expect(shown).toStrictEqual([
      { id: 'dialog.command-problem', props: { code: 'document-busy' } },
    ]);
  });

  it('an INTERNAL failure carries its incident id through to the dialog', async () => {
    // The one part of a diagnostic that exists on this side (ADR-0009 §9), and
    // the only case where the props are more than a code. A command that passed
    // the code alone would render a dialog with nothing to quote, and every
    // other case here would still pass — the sentence is the same.
    const client = clientOver(() =>
      Promise.resolve(err({ code: 'internal' as const, incident: 'inc-42' })),
    );
    const shown: { id: string; props: unknown }[] = [];

    await saveCommand({ client, ask: askRecording(shown), ...saving(), settleMarks: NOTHING_MARKED }).run(CONTEXT);

    expect(shown).toStrictEqual([
      { id: 'dialog.command-problem', props: { code: 'internal', incident: 'inc-42' } },
    ]);
  });
});

/**
 * The mutation-dialog gate, as a pair of cases that must BOTH exist.
 *
 * A gate proven only by its refusal is satisfied by a dialog that can never
 * answer, which reads exactly like one that works. So the confirming case and
 * the dismissing case sit together, on the same fixture, differing only in what
 * the dialog settled with.
 *
 * Both assert **the call that was or was not made**, because the document is
 * unchanged either way from this side — `document.execute` going out is the
 * only observable difference between a gate that gates and no gate at all.
 */
describe('delete pages — the mutation-dialog gate', () => {
  /**
   * A client that records every channel call and answers `document.execute`.
   *
   * The recorder is the point: `shown` says the dialog opened and `sent` says
   * whether a command followed it, and only the second separates the two cases.
   */
  /**
   * A client that records what was sent and answers.
   *
   * `answers` overrides the reply for named channels; everything else gets the
   * `document.execute` shape, which is what almost every case here dispatches.
   * **Per channel and not a single override**, because a command that sent the
   * wrong channel would otherwise receive the right answer and pass — the
   * default has to be wrong for a channel it was not written for.
   */
  function recording(answers: Readonly<Record<string, unknown>> = {}): {
    readonly client: ContractClient;
    readonly sent: { id: string; params: unknown }[];
  } {
    const sent: { id: string; params: unknown }[] = [];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      const answer = answers[id];
      if (answer !== undefined) return Promise.resolve(ok(answer));
      return Promise.resolve(
        ok({ version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }),
      );
    });
    return { client, sent };
  }

  it('dispatches deletePages with EXACTLY the pages the dialog answered', async () => {
    const { client, sent } = recording();
    const opened: { id: string; props: unknown }[] = [];

    await deletePagesCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: (id, props) => {
        opened.push({ id, props });
        // ZERO-BASED, as `parsePageRanges` produces them. A command that
        // converted again would send [1, 3] and delete two other pages.
        return Promise.resolve({ pages: [0, 2] });
      },
    }).run(CONTEXT);

    // THE BOUND WENT IN. Without `pageCount` the dialog cannot refuse a page
    // the document does not have, and the props schema requires it — so a
    // command that omitted it would throw at the open call rather than here.
    expect(opened).toStrictEqual([
      // AND THE PAGE ON SHOW, written into the field — nothing is ticked in this context (ADR-0104).
      { id: 'dialog.delete-pages', props: { pageCount: CONTEXT.pageCount, pages: [3] } },
    ]);
    expect(sent).toStrictEqual([
      {
        id: 'document.execute',
        params: { docId: DOC, command: { kind: 'deletePages', pages: [0, 2] } },
      },
    ]);
  });

  it('CONTROL: a DISMISSED dialog dispatches nothing', async () => {
    // The gate. `ask` settling `undefined` is what a dismissal is, and the
    // command has no value to build a command from — asserted as the call that
    // was not made, because the document is untouched either way and an
    // end-state assertion would pass with the whole mechanism deleted.
    const { client, sent } = recording();

    await deletePagesCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: () => Promise.resolve(undefined),
    }).run(CONTEXT);

    expect(sent).toStrictEqual([]);
  });

  it('CROP PASSES THE SCOPE THROUGH, rather than expanding it to a list', async () => {
    // Invariant L11. A command that expanded `'all'` into one integer per page
    // would produce the same document and a payload that scales with it — and
    // it would give the kernel a second opinion about what *all* means, which
    // is the shape that agrees until one of the two learns about a page range.
    const { client, sent } = recording();

    await cropPagesCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: () =>
        Promise.resolve({ pages: 'all', margins: { top: 1, right: 2, bottom: 3, left: 4 } }),
    }).run(CONTEXT);

    expect(sent).toStrictEqual([
      {
        id: 'document.execute',
        params: {
          docId: DOC,
          command: {
            kind: 'cropPages',
            pages: 'all',
            margins: { top: 1, right: 2, bottom: 3, left: 4 },
          },
        },
      },
    ]);
  });

  it('WATERMARK DISPATCHES EXACTLY WHAT THE DIALOG ANSWERED, including the opacity fraction', async () => {
    // THE UI HALF OF THE WIRED PAIR, and the number to watch is the opacity.
    // The dialog collects a PERCENTAGE and the command carries a FRACTION, so
    // this is the boundary where a unit changes — the wired pair's stated blind
    // spot. `pageWatermark.test.ts` proves the kernel draws at the opacity it
    // is given, and this proves the control sends the one the person chose; the
    // conversion lives in one named function in the body so the two halves
    // cannot hold different numbers without that function changing.
    const { client, sent } = recording({ 'app.fontFamilies': FONTS });
    const asked: unknown[] = [];

    await watermarkPagesCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: (_id, props) => {
        asked.push(props);
        return Promise.resolve({
          pages: 'all',
          text: 'DRAFT',
          opacity: 0.3,
          rotationDegrees: 45,
          family: 'Times',
          fontSize: 48,
        });
      },
    }).run(CONTEXT);

    expect(asked).toStrictEqual([expect.objectContaining({ fonts: FONTS })]);
    expect(sent).toStrictEqual([
      FONT_READ,
      {
        id: 'document.execute',
        params: {
          docId: DOC,
          command: {
            kind: 'watermarkPages',
            pages: 'all',
            text: 'DRAFT',
            opacity: 0.3,
            rotationDegrees: 45,
            family: 'Times',
            fontSize: 48,
          },
        },
      },
    ]);
  });

  it('HEADERS AND FOOTERS DISPATCH ALL SIX SLOTS, with the template text untouched', async () => {
    // THE UI HALF OF THE PAIR. `pageStamp.test.ts` proves the kernel resolves
    // `{n}` per page; this proves the control sends the TEMPLATE rather than
    // something already resolved. A dialog that substituted the page number
    // itself would send "Page 1 of 3" and every page would say 1 — and the
    // kernel proof would stay green, because it would be given exactly what it
    // was asked to draw.
    const { client, sent } = recording({ 'app.fontFamilies': FONTS });
    const asked: unknown[] = [];

    await headerFooterCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: (_id, props) => {
        asked.push(props);
        return Promise.resolve({
          pages: 'all',
          header: { left: 'Monstera', centre: '', right: '' },
          footer: { left: '', centre: 'Page {n} of {N}', right: '' },
          family: 'Courier',
          fontSize: 10,
          marginPoints: 36,
        });
      },
    }).run(CONTEXT);

    expect(asked).toStrictEqual([expect.objectContaining({ fonts: FONTS })]);
    expect(sent).toStrictEqual([
      FONT_READ,
      {
        id: 'document.execute',
        params: {
          docId: DOC,
          command: {
            kind: 'headerFooterPages',
            pages: 'all',
            header: { left: 'Monstera', centre: '', right: '' },
            footer: { left: '', centre: 'Page {n} of {N}', right: '' },
            family: 'Courier',
            fontSize: 10,
            marginPoints: 36,
          },
        },
      },
    ]);
  });

  it('SAVE A COPY dispatches with a DocId and nothing else, and CONFIRMS when it worked', async () => {
    // THE UI HALF. There is no dialog to gate here — the destination comes from
    // the platform's own save dialog, which main runs — so what this asserts is
    // the two things the renderer decides: that it sends a `DocId` alone, and
    // what it says about the outcome.
    //
    // **This case said `opened` was empty AND that a confirmation would be noise, until
    // 2026-09-23.** The reasoning was that the file landed where the user put it, so the
    // platform's own dialog closing was the feedback. The owner's report about Ctrl+S
    // retired that for the whole class: a write that changes nothing on screen reads as a
    // write that did not happen. What survives is the distinction the case was really
    // making — a DIALOG on the successful path is still wrong, because a dialog has to be
    // dismissed. A toast is not a dialog, and `opened` is still asserted empty below.
    const sent: { id: string; params: unknown }[] = [];
    const opened: { id: string; props: unknown }[] = [];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      return Promise.resolve(ok({ kind: 'copied', bytes: 2048, written: WRITTEN }));
    });
    const { toast, said } = saving();

    await saveCopyCommand({
      settleMarks: NOTHING_MARKED,
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      toast,
      ask: (id, props) => {
        opened.push({ id, props });
        return Promise.resolve(undefined);
      },
    }).run(CONTEXT);

    expect(sent).toStrictEqual([{ id: 'document.saveCopy', params: { docId: DOC } }]);
    expect(opened).toStrictEqual([]);
    expect(said).toStrictEqual([{ kind: 'done', message: TOAST_COPY_SAVED }]);
  });

  it('CONTROL: a CANCELLED copy is silent, and a REFUSED one is not', async () => {
    // The two outcomes that look alike from the outside — nothing was written
    // either way — and must not be reported alike. Cancelling is the user's own
    // decision; a refusal is another tab holding the file they chose, which
    // they can act on. Asserting both in one case is what stops a renderer
    // treating "nothing was written" as one state.
    const answers = ['cancelled', 'refused'] as const;
    const openedFor: Record<string, number> = {};
    const saidFor: Record<string, number> = {};

    for (const kind of answers) {
      const opened: unknown[] = [];
      const client = clientOver(() =>
        Promise.resolve(
          ok(kind === 'cancelled' ? { kind } : { kind, openElsewhere: 1 }),
        ),
      );
      const { toast, said } = saving();
      await saveCopyCommand({
      settleMarks: NOTHING_MARKED,
        client,
        stamp,
        signatures,
        onApplied: () => undefined,
        toast,
        ask: (id, props) => {
          opened.push({ id, props });
          return Promise.resolve(undefined);
        },
      }).run(CONTEXT);
      openedFor[kind] = opened.length;
      saidFor[kind] = said.length;
    }

    expect(openedFor).toStrictEqual({ cancelled: 0, refused: 1 });
    // AND NEITHER IS CONFIRMED. The case above is the only path that may say *Copy saved*,
    // so a command raising the toast before it read `kind` — the cheapest wrong edit, and
    // one the success case cannot see — is caught here and only here.
    expect(saidFor).toStrictEqual({ cancelled: 0, refused: 0 });
  });

  it('a copy onto the document’s OWN FILE says that, not that another document is writing to it (the owner, 2026-11-10)', async () => {
    const opened: { id: string; props: unknown }[] = [];
    const client = clientOver(() => Promise.resolve(ok({ kind: 'onto-source' })));
    await saveCopyCommand({
      settleMarks: NOTHING_MARKED,
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      toast: () => undefined,
      ask: (id, props) => {
        opened.push({ id, props });
        return Promise.resolve(undefined);
      },
    }).run(CONTEXT);
    expect(opened).toStrictEqual([{ id: 'dialog.save-problem', props: { outcome: 'onto-source' } }]);
  });

  it('EACH EXPORT DISPATCHES ITS OWN FORMAT, which is the only thing separating them', async () => {
    // THE UI HALF, and the pair's blind spot is exactly here: three commands
    // built from one factory differ in a single argument, so a factory that
    // captured the wrong variable — or three call sites passing the same
    // literal — produces three controls that all write JSON and three green
    // tests if each is asserted alone. Driving all three in one case and
    // comparing the SET is what separates them.
    const sent: { id: string; params: unknown }[] = [];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      return Promise.resolve(ok({ kind: 'copied', bytes: 512, written: WRITTEN }));
    });
    const deps = { client, onApplied: () => undefined, ask: () => Promise.resolve(undefined), stamp, signatures, toast: () => undefined, track: UNTRACKED };

    await exportFormDataJsonCommand(deps).run(CONTEXT);
    await exportFormDataXfdfCommand(deps).run(CONTEXT);
    await exportFormDataFdfCommand(deps).run(CONTEXT);

    expect(namedWorkSetAside(sent)).toStrictEqual([
      { id: 'document.exportFormData', params: { docId: DOC, format: 'json' } },
      { id: 'document.exportFormData', params: { docId: DOC, format: 'xfdf' } },
      { id: 'document.exportFormData', params: { docId: DOC, format: 'fdf' } },
    ]);
    // AND THREE DISTINCT IDS, because a factory that also shared its `id` would
    // register one command three times and the registry would keep the last.
    expect(
      new Set([
        exportFormDataJsonCommand(deps).id,
        exportFormDataXfdfCommand(deps).id,
        exportFormDataFdfCommand(deps).id,
      ]).size,
    ).toBe(3);
  });

  it('SAYS SO when the format cannot carry a value, rather than treating it as a write failure', async () => {
    // The outcome with an action attached: XFDF has no escape for a control
    // character and the other two formats carry it, so the user's next move is
    // a different entry in this same menu. A renderer that folded this into
    // `contested` would tell them another tab holds the file.
    const opened: { id: string; props: unknown }[] = [];
    const client = clientOver(() =>
      Promise.resolve(ok({ kind: 'unrepresentable' as const })),
    );

    await exportFormDataXfdfCommand({ track: UNTRACKED,
      client,
      toast: () => undefined,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: (id, props) => {
        opened.push({ id, props });
        return Promise.resolve(undefined);
      },
    }).run(CONTEXT);

    expect(opened).toStrictEqual([
      { id: 'dialog.save-problem', props: { outcome: 'unrepresentable' } },
    ]);
  });

  it('EACH IMPORT DISPATCHES ITS OWN FORMAT, three of them against the export’s three', async () => {
    // The export's case one row along, and the same blind spot: commands built
    // from one factory differ in a single captured argument, so driving all
    // three and comparing the SET is what separates them from three controls
    // that all read JSON.
    const sent: { id: string; params: unknown }[] = [];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      return Promise.resolve(
        ok({ kind: 'imported', version: asDocVersion(2), byteLength: 99, historyDropped: 0, filled: 1, skipped: [], more: 0 }),
      );
    });
    const deps = { client, onApplied: () => undefined, ask: () => Promise.resolve(undefined), stamp, signatures, toast: () => undefined };

    await importFormDataJsonCommand(deps).run(CONTEXT);
    await importFormDataXfdfCommand(deps).run(CONTEXT);
    await importFormDataFdfCommand(deps).run(CONTEXT);

    expect(sent).toStrictEqual([
      { id: 'document.importFormData', params: { docId: DOC, format: 'json' } },
      { id: 'document.importFormData', params: { docId: DOC, format: 'xfdf' } },
      { id: 'document.importFormData', params: { docId: DOC, format: 'fdf' } },
    ]);
  });

  it('SAYS the form data was imported, and only when it was: the values land in fields on any page (ADR-0141)', async () => {
    // THE CONTROL IS IN THE SAME CASE: a dismissal and a refused file must say nothing, so a confirmation fired on
    // any answer — or before the answer — fails here as surely as a missing one.
    const saidFor: Record<string, unknown[]> = {};
    const answers = {
      imported: ok({
        kind: 'imported' as const,
        version: asDocVersion(2),
        byteLength: 99,
        historyDropped: 0,
        filled: 1,
        skipped: [],
        more: 0,
      }),
      cancelled: ok({ kind: 'cancelled' as const }),
      unreadable: ok({ kind: 'unreadable' as const }),
    };
    for (const [name, answer] of Object.entries(answers)) {
      const { toast, said } = saving();
      const client = clientOver(() => Promise.resolve(answer));
      await importFormDataJsonCommand({ client, stamp, signatures, onApplied: () => undefined, ask: () => Promise.resolve(undefined), toast }).run(CONTEXT);
      saidFor[name] = said;
    }

    expect(saidFor).toStrictEqual({
      imported: [{ kind: 'done', message: TOAST_FORM_DATA_IMPORTED }],
      cancelled: [],
      unreadable: [],
    });
  });

  it('SAYS which fields an import left alone and why, and opens that only when it left some (control: a clean import opens nothing)', async () => {
    const asked: { id: string; props: unknown }[] = [];
    const run = async (value: Record<string, unknown>): Promise<void> => {
      const client = clientOver(() =>
        Promise.resolve(
          ok({ kind: 'imported' as const, version: asDocVersion(3), byteLength: 10, historyDropped: 0, ...value } as never),
        ),
      );
      await importFormDataJsonCommand({
        client,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id, props) => {
          asked.push({ id, props });
          return Promise.resolve(undefined);
        },
        toast: () => undefined,
      }).run(CONTEXT);
    };

    await run({ filled: 4, skipped: [], more: 0 });
    expect(asked, 'the application’s own export leaves nothing, so nothing opens').toStrictEqual([]);

    await run({
      filled: 4,
      skipped: [
        { name: 'order_ref', reason: 'read-only' },
        { name: 'no_such_field', reason: 'not-in-document' },
      ],
      more: 3,
    });
    expect(asked).toStrictEqual([
      {
        id: 'dialog.import-form-data-result',
        props: {
          filled: 4,
          skipped: [
            { name: 'order_ref', reason: 'read-only' },
            { name: 'no_such_field', reason: 'not-in-document' },
          ],
          more: 3,
        },
      },
    ]);
  });

  it('says a file naming none of the form’s fields is the wrong file, in its own sentence and without a toast', async () => {
    const asked: { id: string; props: unknown }[] = [];
    const { toast, said } = saving();
    const client = clientOver(() => Promise.resolve(ok({ kind: 'matched-nothing' as const, named: 7 })));
    await importFormDataJsonCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: (id, props) => {
        asked.push({ id, props });
        return Promise.resolve(undefined);
      },
      toast,
    }).run(CONTEXT);
    expect(asked).toStrictEqual([{ id: 'dialog.import-form-data-problem', props: { reason: 'matched-nothing', named: 7 } }]);
    expect(said).toStrictEqual([]);
  });

  it('REPORTS the document moved after an import, which is what makes it a mutation', async () => {
    // The import answers a version and a byte length exactly as a mutation
    // does, because it is one — main mints the command. A renderer that treated
    // it as a file operation and said nothing would leave the view showing the
    // form before it was filled, which is the display-only failure with the
    // work already done.
    const applied: unknown[] = [];
    const client = clientOver(() =>
      Promise.resolve(
        ok({ kind: 'imported', version: asDocVersion(7), byteLength: 4096, historyDropped: 0, filled: 1, skipped: [], more: 0 }),
      ),
    );

    await importFormDataJsonCommand({
      client,
      stamp,
      signatures,
      onApplied: (value) => applied.push(value),
      ask: () => Promise.resolve(undefined),
      toast: () => undefined,
    }).run(CONTEXT);

    expect(applied).toStrictEqual([{ version: asDocVersion(7), byteLength: 4096 }]);
  });

  it('OPENS THE FILE PROBLEM DIALOG for a file that did not import, and not for a dismissal', async () => {
    // The two outcomes that look alike from outside — nothing changed either
    // way — and must not be reported alike. Asserting both in one case is what
    // stops a renderer treating *nothing happened* as one state.
    const openedFor: Record<string, number> = {};

    for (const kind of ['cancelled', 'unreadable'] as const) {
      const opened: unknown[] = [];
      const client = clientOver(() => Promise.resolve(ok({ kind })));
      await importFormDataFdfCommand({
        client,
        stamp,
        signatures,
        onApplied: () => undefined,
        toast: () => undefined,
        ask: (id, props) => {
          opened.push({ id, props });
          return Promise.resolve(undefined);
        },
      }).run(CONTEXT);
      openedFor[kind] = opened.length;
    }

    expect(openedFor).toStrictEqual({ cancelled: 0, unreadable: 1 });
  });

  it('CARRIES THE LIMIT for a file that is too large, because a number is the actionable part', async () => {
    const opened: { id: string; props: unknown }[] = [];
    const client = clientOver(() =>
      Promise.resolve(ok({ kind: 'too-large' as const, limitBytes: 8 * 1024 * 1024, fileBytes: 9_400_000 })),
    );

    await importFormDataJsonCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      toast: () => undefined,
      ask: (id, props) => {
        opened.push({ id, props });
        return Promise.resolve(undefined);
      },
    }).run(CONTEXT);

    expect(opened).toStrictEqual([
      {
        id: 'dialog.import-form-data-problem',
        props: { reason: 'too-large', limitBytes: 8 * 1024 * 1024, fileBytes: 9_400_000 },
      },
    ]);
  });

  describe('Detect fields (F1-F3, K7)', () => {
    const BOX = { x0: 0, y0: 0, x1: 1, y1: 1 };
    /** A client whose detection answers `onPage` for each page, whose field list holds `existing`, and which records every send. */
    const detecting = (
      onPage: (page: number) => readonly Record<string, unknown>[],
      existing: readonly string[] = [],
    ): { client: ContractClient; sent: { id: string; params: unknown }[] } => {
      const sent: { id: string; params: unknown }[] = [];
      const client = clientOver((id, params) => {
        sent.push({ id, params });
        if (id === 'document.flatFieldCandidates') {
          const { page } = params as { page: number };
          return Promise.resolve(ok({ version: asDocVersion(1), candidates: onPage(page), truncated: false, alreadyFields: 3 }));
        }
        if (id === 'document.formFields') {
          return Promise.resolve(
            ok({
              version: asDocVersion(1),
              fields: existing.map((name, index) => ({
                page: 0,
                index,
                kind: 'text',
                name,
                values: [],
                on: null,
                options: [],
                readOnly: false,
                multiline: false,
                rect: null,
                required: false,
                maxLength: null,
                comb: false,
                masked: false,
                multiSelect: false,
                editable: false,
                calculated: false,
                format: null,
              })),
              next: null,
              truncated: false,
            }),
          );
        }
        return Promise.resolve(
          ok({ version: asDocVersion(2), byteLength: 10, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }),
        );
      });
      return { client, sent };
    };
    const created = (sent: readonly { id: string; params: unknown }[]): unknown =>
      sent.filter((each) => each.id === 'document.execute').map((each) => (each.params as { command: unknown }).command);

    it('ASKS, REVIEWS, AND SENDS ONE COMMAND CARRYING WHAT WAS TICKED, each kind as its own field', async () => {
      // THE UI HALF, and the join no other case can make: the channel answers
      // candidates, the dialog answers KEYS, and this rejoins them with the
      // rectangles the channel returned. A command that sent the rectangles back
      // out of the dialog would have two sources for one geometry, and the one
      // that came through a form control is the one that can be wrong.
      const { client, sent } = detecting(
        () => [
          { rect: { x0: 10, y0: 20, x1: 110, y1: 40 }, label: 'Name:', name: 'Name', kind: 'text', shown: BOX },
          { rect: { x0: 10, y0: 60, x1: 110, y1: 80 }, label: 'Date:', name: 'Date', kind: 'text', shown: BOX },
          { rect: { x0: 10, y0: 100, x1: 24, y1: 114 }, label: 'Send me the newsletter', name: 'Newsletter', kind: 'checkbox', shown: BOX },
          // TWO OPTIONS OF ONE GROUP share its name, which is why the answer is keys: by name, ticking one would tick both.
          { rect: { x0: 10, y0: 120, x1: 22, y1: 132 }, label: 'Standard', name: 'Delivery', kind: 'radio', option: 'Standard', shown: BOX },
          { rect: { x0: 60, y0: 120, x1: 72, y1: 132 }, label: 'Express', name: 'Delivery', kind: 'radio', option: 'Express', shown: BOX },
        ],
        ['Existing', 'Group', 'Group'],
      );
      const asked: unknown[] = [];
      await detectFlatFieldsCommand({
        client,
        stamp,
        signatures,
        onApplied: () => undefined,
        markPlaces: () => undefined,
        // ONE TEXT AND ONE RADIO REJECTED, which is what makes this a review rather than a confirmation.
        ask: (_id, props) => {
          asked.push(props);
          return Promise.resolve({ kind: 'accept', accepted: ['3:1', '3:2', '3:4'] });
        },
      }).run(CONTEXT);

      // THE WINDOW IS TOLD each place's kind, the document's field count BY NAME (a radio group's two widgets are one
      // field), and how many were left out because they already hold a field.
      expect(asked).toStrictEqual([
        {
          candidates: [
            { key: '3:0', page: 4, name: 'Name', label: 'Name:', kind: 'text' },
            { key: '3:1', page: 4, name: 'Date', label: 'Date:', kind: 'text' },
            { key: '3:2', page: 4, name: 'Newsletter', label: 'Send me the newsletter', kind: 'checkbox' },
            { key: '3:3', page: 4, name: 'Delivery', label: 'Standard', kind: 'radio', option: 'Standard' },
            { key: '3:4', page: 4, name: 'Delivery', label: 'Express', kind: 'radio', option: 'Express' },
          ],
          all: false,
          pageCount: 10,
          fields: 2,
          truncated: false,
          alreadyFields: 3,
        },
      ]);
      // EVERY SEND, in order and whole: the candidates of the page on show, the document's fields, and the one command,
      // each for THIS document. A filter on the command alone would pass a read of another page or another document.
      expect(sent).toStrictEqual([
        { id: 'document.flatFieldCandidates', params: { docId: CONTEXT.docId, page: 3 } },
        { id: 'document.formFields', params: { docId: CONTEXT.docId, from: 0 } },
        {
          id: 'document.execute',
          params: {
            docId: CONTEXT.docId,
            command: {
              kind: 'createFormField',
              page: 3,
              // ONE COMMAND, one entry, and the rectangle is the CHANNEL'S.
              fields: [
                { rect: { x0: 10, y0: 60, x1: 110, y1: 80 }, name: 'Date', page: 3, field: { type: 'text' } },
                { rect: { x0: 10, y0: 100, x1: 24, y1: 114 }, name: 'Newsletter', page: 3, field: { type: 'checkbox' } },
                { rect: { x0: 60, y0: 120, x1: 72, y1: 132 }, name: 'Delivery', page: 3, field: { type: 'radio', option: 'Express' } },
              ],
            },
          },
        },
      ]);
    });

    it('MARKS EVERY PROPOSAL ON ITS PAGE while the review is open, and takes the marks away when it closes', async () => {
      const { client } = detecting(() => [
        { rect: { x0: 10, y0: 20, x1: 110, y1: 40 }, label: 'Name:', name: 'Name', kind: 'text', shown: { x0: 10, y0: 752, x1: 110, y1: 772 } },
      ]);
      const marks: unknown[] = [];
      let markedWhileOpen: unknown;
      await detectFlatFieldsCommand({
        client,
        stamp,
        signatures,
        onApplied: () => undefined,
        markPlaces: (spots) => {
          marks.push(spots);
        },
        ask: () => {
          markedWhileOpen = marks[marks.length - 1];
          return Promise.resolve(undefined);
        },
      }).run(CONTEXT);
      // THE DISPLAY BOX, never the PDF rectangle: the spotlight draws in display space, and the two differ here.
      expect(markedWhileOpen).toStrictEqual([{ page: 3, box: { x0: 10, y0: 752, x1: 110, y1: 772 } }]);
      expect(marks[marks.length - 1]).toBeUndefined();
    });

    it('ALL PAGES reads every page, keeps what was read for this one, and accepts across pages as ONE create', async () => {
      const { client, sent } = detecting((page) =>
        page === 3 || page === 7
          ? [{ rect: { x0: page, y0: 0, x1: 100, y1: 20 }, label: `On ${String(page)}`, name: `On_${String(page)}`, kind: 'text', shown: BOX }]
          : [],
      );
      const replies: unknown[] = [];
      await detectFlatFieldsCommand({
        client,
        stamp,
        signatures,
        onApplied: () => undefined,
        markPlaces: () => undefined,
        ask: async (_id, _props, onUpdate) => {
          await new Promise<void>((done) => {
            onUpdate?.({ kind: 'all-pages' }, (props) => {
              replies.push(props);
              done();
            });
          });
          return { kind: 'accept', accepted: ['3:0', '7:0'] };
        },
      }).run(CONTEXT);

      const reads = sent.filter((each) => each.id === 'document.flatFieldCandidates').map((each) => (each.params as { page: number }).page);
      // PAGE 3 ONCE: the review opened on it, and reading it again would be the same answer twice.
      expect(reads).toStrictEqual([3, 0, 1, 2, 4, 5, 6, 7, 8, 9]);
      expect(replies).toHaveLength(1);
      expect((replies[0] as { all: boolean; candidates: { page: number }[] }).all).toBe(true);
      expect((replies[0] as { candidates: { page: number }[] }).candidates.map((each) => each.page)).toStrictEqual([4, 8]);
      // CONTROL: each placement names ITS page; a create that put both on the command's page would put page 8's on page 4.
      expect(created(sent)).toStrictEqual([
        {
          kind: 'createFormField',
          page: 3,
          fields: [
            { rect: { x0: 3, y0: 0, x1: 100, y1: 20 }, name: 'On_3', page: 3, field: { type: 'text' } },
            { rect: { x0: 7, y0: 0, x1: 100, y1: 20 }, name: 'On_7', page: 7, field: { type: 'text' } },
          ],
        },
      ]);
    });
  });

  it('EDIT TEXT TURNS THE MODE ON, and off again — it opens no dialog and sends nothing', () => {
    // A MODE IN THE TOOL SLOT (ADR-0096). The owner rejected the dialog this
    // replaced; a command that still asked one, or read the page itself, would
    // be the old workflow wearing the new name.
    let active: string | undefined;
    const command = editTextCommand({
      activeTool: () => active,
      onSelect: (id) => {
        active = id;
      },
    });
    void command.run(CONTEXT);
    expect(active).toBe(EDIT_TEXT_TOOL_ID);
    void command.run(CONTEXT);
    expect(active).toBeUndefined();
    // CONTROL: from another tool it switches to Edit text rather than off.
    active = 'annotate.rectangle';
    void command.run(CONTEXT);
    expect(active).toBe(EDIT_TEXT_TOOL_ID);
  });

  it('EDIT TEXT HAS A KEY, declared on the command and nowhere else, so the palette, the tooltip and the map all read it', () => {
    const command = editTextCommand({ activeTool: () => undefined, onSelect: () => undefined });
    expect(command.shortcut).toBe('Ctrl+Shift+T');
    // CONTROL: the mode's other command has none, so a key that opened Add text would be a second wiring place.
    expect(addTextCommand({ activeTool: () => undefined, onSelect: () => undefined }).shortcut).toBeUndefined();
  });

  it('ADD TEXT is Edit text’s add flavour in the same slot, and Edit text reads as on in both (ADR-0180)', () => {
    let active: string | undefined;
    const deps = {
      activeTool: () => active,
      onSelect: (id: string | undefined) => {
        active = id;
      },
    };
    const add = addTextCommand(deps);
    const edit = editTextCommand(deps);
    void add.run(CONTEXT);
    expect(active).toBe(EDIT_TEXT_ADD_TOOL_ID);
    expect(add.checked?.(CONTEXT)).toBe(true);
    // EDIT TEXT IS ON IN BOTH FLAVOURS, so its button does not read as off while a box is being added.
    expect(edit.checked?.(CONTEXT)).toBe(true);
    // PRESSED AGAIN it goes back to plain Edit text rather than leaving the mode: one question, one answer.
    void add.run(CONTEXT);
    expect(active).toBe(EDIT_TEXT_TOOL_ID);
    // CONTROL: from another tool it switches to the add flavour.
    active = 'annotate.rectangle';
    void add.run(CONTEXT);
    expect(active).toBe(EDIT_TEXT_ADD_TOOL_ID);
    // AND EDIT TEXT PRESSED WHILE ADDING leaves the mode, as it does from plain Edit text.
    void edit.run(CONTEXT);
    expect(active).toBeUndefined();
  });

  it('A JOIN OR A SPLIT is ONE command of several blocks, the second half carrying its movement (ADR-0180 Decision 7)', async () => {
    // THE UI HALF OF THE WIRED PAIR for join and split. Its kernel half is `proof:pdfiumcommand`'s join and split cases:
    // two blocks read back as one, one as two, and the same split without its movement read back as one again.
    const sent: { id: string; params: unknown }[] = [];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      return Promise.resolve(ok({ version: asDocVersion(8), byteLength: 10, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }));
    });
    const deps = { client, onApplied: () => undefined, ask: () => Promise.resolve(undefined), stamp, signatures };
    const outcome = await commitBlocks(
      deps,
      DOC,
      3,
      [
        { lines: [[1], [2]], soft: [false, false], text: 'First.\nSecond.' },
        { lines: [[4]], soft: [false], text: 'Below.', place: { move: { x: 0, y: -14 } } },
      ],
      { version: asDocVersion(7), rewrite: 'objects' },
      null,
    );
    expect(outcome).toBe('written');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.params).toMatchObject({
      command: {
        kind: 'editTextBlock',
        page: 3,
        runs: [1, 2, 4],
        blockStarts: [0, 2],
        text: 'First.\nSecond.Below.',
        textStarts: [0, 14],
        places: [{ block: 1, move: { x: 0, y: -14 } }],
        version: 7,
      },
    });
  });

  it('A NEW BOX is sent as `inserts` on the block wire, with no block, and nothing for words that are only white space', async () => {
    // THE UI HALF OF THE WIRED PAIR for an added box. Its kernel half is `proof:pdfiumcommand`'s added-box cases.
    const sent: { id: string; params: unknown }[] = [];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      return Promise.resolve(ok({ version: asDocVersion(8), byteLength: 10, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }));
    });
    const deps = { client, onApplied: () => undefined, ask: () => Promise.resolve(undefined), stamp, signatures };
    const insert = { left: 72, baseline: 600, measure: 200, size: 12, text: 'A note' };
    expect(await commitPageInsert(deps, DOC, 3, insert, { version: asDocVersion(7), rewrite: 'objects' })).toBe('written');
    expect(sent[0]?.params).toMatchObject({
      command: { kind: 'editTextBlock', page: 3, runs: [], blockStarts: [], inserts: [insert], version: 7 },
    });
    // A BOX NOBODY TYPED IN adds nothing, and the kernel would refuse it.
    expect(await commitPageInsert(deps, DOC, 3, { ...insert, text: '   ' }, { version: asDocVersion(7), rewrite: 'objects' })).toBe('unchanged');
    expect(sent).toHaveLength(1);
    // CONTROL: a page the read named `operators` is sent by that writer, as an edit is.
    await commitPageInsert(deps, DOC, 3, insert, { version: asDocVersion(7), rewrite: 'operators' });
    expect(sent[1]?.params).toMatchObject({ command: { kind: 'editTextOperators' } });
  });

  it('the HAND turns its mode on and off, and from another tool switches to the hand (§10.3)', () => {
    let active: string | undefined;
    const command = handToolCommand({
      activeTool: () => active,
      onSelect: (id) => {
        active = id;
      },
    });
    void command.run(CONTEXT);
    expect(active).toBe(HAND_TOOL_ID);
    void command.run(CONTEXT);
    expect(active).toBeUndefined();
    active = 'annotate.rectangle';
    void command.run(CONTEXT);
    expect(active).toBe(HAND_TOOL_ID);
  });

  it('TEXT SELECTION turns whatever tool is on OFF, since selecting text is what no tool does', () => {
    let active: string | undefined = HAND_TOOL_ID;
    const command = selectTextCommand({
      onSelect: (id) => {
        active = id;
      },
      activeTool: () => active,
    });
    // PRESSED EXACTLY WHEN NO TOOL IS ON (WCAG 4.1.2's state), read when asked rather than when made.
    expect(command.checked?.(CONTEXT)).toBe(false);
    void command.run(CONTEXT);
    expect(active).toBeUndefined();
    expect(command.checked?.(CONTEXT)).toBe(true);
  });

  it('a TOOL reports itself pressed while it is the one on, and only then', () => {
    let active: string | undefined;
    const hand = handToolCommand({
      activeTool: () => active,
      onSelect: (id) => {
        active = id;
      },
    });
    expect(hand.checked?.(CONTEXT)).toBe(false);
    void hand.run(CONTEXT);
    expect(hand.checked?.(CONTEXT)).toBe(true);
    // CONTROL: another tool on is not this one.
    active = 'annotate.rectangle';
    expect(hand.checked?.(CONTEXT)).toBe(false);
  });

  /**
   * A block as `document.textBlocks` answers one. The indices are non-contiguous
   * and not from zero, so a write that sent a POSITION rather than the engine's
   * own number would edit whatever the page's first objects happen to be.
   */
  const PLAIN = { size: 11, colour: { r: 0, g: 0, b: 0 }, serif: false, mono: false, italic: false, bold: false };
  const BLOCK: TextBlock = {
    box: { x0: 72, y0: 660, x1: 300, y1: 711 },
    lines: [
      {
        runs: [
          { index: 4, text: 'The quick ', style: PLAIN },
          { index: 9, text: 'brown fox', style: PLAIN },
        ],
        box: { x0: 72, y0: 700, x1: 300, y1: 711 },
        // THE FIRST LINE ENDS SOFT: the block is one paragraph, "The quick brown fox jumps over" (ADR-0179).
        soft: true,
        baseline: 703,
      },
      { runs: [{ index: 2, text: 'jumps over', style: PLAIN }], box: { x0: 72, y0: 686, x1: 190, y1: 697 }, soft: false, baseline: 689 },
    ],
    style: PLAIN,
    shape: { align: 'left', firstIndent: 0 },
  };
  /** The read BLOCK came from, at version 7, by `rewrite`'s writer: the page holds BLOCK alone. */
  const readOf = (rewrite: 'objects' | 'operators', unpacked = false) =>
    ({ version: asDocVersion(7), rewrite, blocks: [BLOCK], ...(unpacked ? { unpacked: true as const } : {}) }) as const;

  it('A BLOCK EDIT SENDS the block’s own indices, the words typed, and the version the BLOCKS were read at', async () => {
    // THE UI HALF OF THE WIRED PAIR for `editTextBlock`. Its kernel half is
    // `proof:pdfiumcommand`'s block cases, against the real library; this sees
    // the numbers a surface sends and cannot see a document. The version is the
    // read's (7) and not the tab's, because `#refuseIfStale` asks whether the
    // page is the one the outlines described.
    const sent: { id: string; params: unknown }[] = [];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      return Promise.resolve(ok({ version: asDocVersion(8), byteLength: 10, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }));
    });
    const applied: Applied[] = [];
    const outcome = await commitTextBlock(
      { client, onApplied: (next) => applied.push(next), ask: () => Promise.resolve(undefined), stamp, signatures },
      DOC,
      3,
      BLOCK,
      'The quick brown dog jumps over',
      readOf('objects'),
    );
    expect(outcome).toBe('written');
    expect(sent).toStrictEqual([
      {
        id: 'document.execute',
        params: {
          docId: DOC,
          command: {
            kind: 'editTextBlock',
            page: 3,
            // THE WIRE FORM WRITTEN OUT, not built by the encoder under test (ADR-0142): two lines, of runs 4 and 9
            // and of run 2, one block, its words as ONE paragraph with the first line's soft end where the read found
            // it (ADR-0179).
            runs: [4, 9, 2],
            lineStarts: [0, 2],
            blockStarts: [0],
            text: 'The quick brown dog jumps over',
            textStarts: [0],
            softLines: [0],
            fit: 'reflow',
            version: 7,
          },
        },
      },
    ]);
    expect(applied).toHaveLength(1);
  });

  it('A BLOCK THAT GROWS is sent ALONE: the block below it on the page is in no edit, so nothing else moves (ADR-0271 section 11.1)', async () => {
    // THE CONTROL IS THE READ: a block that still names the one below it with room, as `main` answered every read from
    // 2026-10-16 to 2026-10-26, so a commit that still put the text below into the edit sends two blocks here.
    const below: TextBlock = {
      box: { x0: 72, y0: 640, x1: 300, y1: 651 },
      lines: [{ runs: [{ index: 12, text: 'Small print', style: PLAIN }], box: { x0: 72, y0: 640, x1: 150, y1: 651 }, soft: false, baseline: 642 }],
      style: PLAIN,
      shape: { align: 'left', firstIndent: 0 },
    };
    const growing = { ...BLOCK, push: { below: [1], room: 300 } } as TextBlock;
    const sent: unknown[] = [];
    const client = clientOver((_id, params) => {
      sent.push((params as { command: unknown }).command);
      return Promise.resolve(ok({ version: asDocVersion(8), byteLength: 10, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }));
    });
    const deps = { client, onApplied: () => undefined, ask: () => Promise.resolve(undefined), stamp, signatures };
    const read = { version: asDocVersion(7), rewrite: 'operators' as const, blocks: [growing, below] };
    await commitTextBlock(deps, DOC, 3, growing, 'The quick brown dog jumps over and over again and again', read);
    expect(sent).toHaveLength(1);
    // THE GROWN BLOCK'S RUNS AND WORDS, and no run of the block below.
    expect(sent[0]).toMatchObject({ runs: [4, 9, 2], blockStarts: [0], text: 'The quick brown dog jumps over and over again and again' });
    expect(Object.hasOwn(sent[0] as object, 'pushes')).toBe(false);
  });

  it('A BLOCK INSIDE A FORM is sent with its form, so the writer edits that form’s own stream (ADR-0269)', async () => {
    // THE UI HALF OF THE WIRED PAIR for text inside a form. Its kernel half is `formText.test.ts`, which edits a word in a
    // form's stream through MuPDF and leaves the page's content byte for byte. CONTROL: the page's own block sends none.
    const sent: unknown[] = [];
    const client = clientOver((_id, params) => {
      sent.push((params as { command: unknown }).command);
      return Promise.resolve(ok({ version: asDocVersion(8), byteLength: 10, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }));
    });
    const deps = { client, onApplied: () => undefined, ask: () => Promise.resolve(undefined), stamp, signatures };
    const form = [{ name: 'Fm1', occurrence: 0 }, { name: 'Fm2', occurrence: 1 }];
    const inForm: TextBlock = { ...BLOCK, form };
    await commitTextBlock(deps, DOC, 3, inForm, 'The quick brown dog jumps over', readOf('operators', false));
    expect(sent[0]).toMatchObject({ kind: 'editTextOperators', form });
    await commitTextBlock(deps, DOC, 3, BLOCK, 'The quick brown dog jumps over', readOf('operators', false));
    expect(Object.hasOwn(sent[1] as object, 'form')).toBe(false);
  });

  it('A BLOCK FROM AN UNPACKED READ is sent with unpack, so the writer unpacks the page first (ADR-0232)', async () => {
    // THE UI HALF OF THE WIRED PAIR for B1.26. Its kernel half is `proof:pdfiumcommand`'s unpack cases, which edit packed
    // text through the real library with this flag and refuse the same indices without it. The case above is its control:
    // the same edit from a plain read sends no `unpack`, which the strict command would also take.
    const sent: unknown[] = [];
    const client = clientOver((_id, params) => {
      sent.push((params as { command: unknown }).command);
      return Promise.resolve(ok({ version: asDocVersion(8), byteLength: 10, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }));
    });
    const deps = { client, onApplied: () => undefined, ask: () => Promise.resolve(undefined), stamp, signatures };
    await commitTextBlock(deps, DOC, 3, BLOCK, 'The quick brown dog jumps over', readOf('objects', true));
    expect(sent[0]).toMatchObject({ kind: 'editTextBlock', unpack: true, version: 7 });
    // AN `operators` PAGE IS NEVER READ UNPACKED; were a read to say so, its command still carries no `unpack`, which it has no field for.
    await commitTextBlock(deps, DOC, 3, BLOCK, 'The quick brown dog jumps over', readOf('operators', true));
    expect(Object.hasOwn(sent[1] as object, 'unpack')).toBe(false);
  });

  it('ON A PAGE THE READ NAMED `operators` the same edit is sent as editTextOperators, with the same wire (ADR-0176)', async () => {
    // THE UI HALF OF THE WIRED PAIR for `editTextOperators`. Its kernel half is `textOperatorEdit.test.ts`, which
    // rewrites the Chromium print's Type 3 heading through MuPDF and saves it. Only the kind differs from the case
    // above, which is its control: a commit that ignored the read's writer would send `editTextBlock` here.
    const sent: { id: string; params: unknown }[] = [];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      return Promise.resolve(ok({ version: asDocVersion(8), byteLength: 10, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }));
    });
    const outcome = await commitTextBlock(
      { client, onApplied: () => undefined, ask: () => Promise.resolve(undefined), stamp, signatures },
      DOC,
      3,
      BLOCK,
      'The quick brown dog jumps over',
      readOf('operators'),
    );
    expect(outcome).toBe('written');
    expect(sent).toStrictEqual([
      {
        id: 'document.execute',
        params: {
          docId: DOC,
          command: {
            kind: 'editTextOperators',
            page: 3,
            runs: [4, 9, 2],
            lineStarts: [0, 2],
            blockStarts: [0],
            text: 'The quick brown dog jumps over',
            textStarts: [0],
            softLines: [0],
            fit: 'reflow',
            version: 7,
          },
        },
      },
    ]);
  });

  it('CONTROL: a block whose words did not change SENDS NOTHING', async () => {
    // The words are compared by the one join the kernel diffs with (`paragraphsOfLines`: a soft wrap is a space). A
    // commit that sent anyway would regenerate the page for no change — which
    // the kernel refuses, so the person would meet a problem for clicking away.
    const sent: string[] = [];
    const client = clientOver((id) => {
      sent.push(id);
      return Promise.resolve(ok({ version: asDocVersion(8), byteLength: 10, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }));
    });
    const outcome = await commitTextBlock(
      { client, onApplied: () => undefined, ask: () => Promise.resolve(undefined), stamp, signatures },
      DOC,
      3,
      BLOCK,
      'The quick brown fox jumps over',
      readOf('objects'),
    );
    expect(outcome).toBe('unchanged');
    expect(sent).toStrictEqual([]);
    // AND THE LINES AS THEY WERE JOINED BEFORE ARE NOT THE WORDS: the first line ends soft, so a line break there is a
    // new paragraph, which is a change and is sent.
    const split = await commitTextBlock(
      { client, onApplied: () => undefined, ask: () => Promise.resolve(undefined), stamp, signatures },
      DOC,
      3,
      BLOCK,
      'The quick brown fox\njumps over',
      readOf('objects'),
    );
    expect(split).toBe('written');
  });

  it('A BLOCK ONLY PUT SOMEWHERE is written, with its place on the wire (ADR-0180, corrected 2026-10-06)', async () => {
    // THE UI HALF OF THE WIRED PAIR for a placement. Its kernel half is `proof:pdfiumcommand`'s placement cases. The words
    // are exactly the page's, which the case above sends nothing for: a block that was moved is not unchanged.
    const sent: { id: string; params: unknown }[] = [];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      return Promise.resolve(ok({ version: asDocVersion(8), byteLength: 10, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }));
    });
    const outcome = await commitTextBlock(
      { client, onApplied: () => undefined, ask: () => Promise.resolve(undefined), stamp, signatures },
      DOC,
      3,
      BLOCK,
      'The quick brown fox jumps over',
      readOf('objects'),
      { place: { move: { x: 12, y: -4 }, width: 180 } },
    );
    expect(outcome).toBe('written');
    expect(sent[0]?.params).toMatchObject({
      command: { kind: 'editTextBlock', places: [{ block: 0, move: { x: 12, y: -4 }, width: 180 }], text: 'The quick brown fox jumps over' },
    });
  });

  it('A BLOCK ONLY MOVED goes to the OPERATOR writer on a page PDFium writes, its words carried as they were (R11)', async () => {
    const sent: { id: string; params: unknown }[] = [];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      return Promise.resolve(ok({ version: asDocVersion(8), byteLength: 10, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }));
    });
    const outcome = await commitTextBlock(
      { client, onApplied: () => undefined, ask: () => Promise.resolve(undefined), stamp, signatures },
      DOC,
      3,
      BLOCK,
      'The quick brown fox jumps over',
      readOf('objects'),
      { place: { move: { x: 12, y: -4 } } },
    );
    expect(outcome).toBe('written');
    // NOT editTextBlock: PDFium's writer generates the whole page again and refuses a font it cannot write back.
    expect(sent[0]?.params).toMatchObject({
      command: { kind: 'editTextOperators', places: [{ block: 0, move: { x: 12, y: -4 } }], text: 'The quick brown fox jumps over' },
    });
    // CONTROL: the case above — a new MEASURE, which sets the words again — keeps the page's own writer.
  });

  it('A FONT THAT CANNOT CARRY THE WORDS is the editor’s to say — no dialog opens for it', async () => {
    const asked: string[] = [];
    const client = clientOver(() =>
      Promise.resolve(err({ code: 'text-not-writable' as const, detail: { characters: '中' } })),
    );
    const outcome = await commitTextBlock(
      {
        client,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id) => {
          asked.push(id);
          return Promise.resolve(undefined);
        },
      },
      DOC,
      3,
      BLOCK,
      'The quick brown 中',
      readOf('objects'),
    );
    // WHOLE, characters and all, for the editor to name them.
    expect(outcome).toStrictEqual({ refused: { code: 'text-not-writable', detail: { characters: '中' } } });
    expect(asked).toStrictEqual([]);
  });

  it('EVERY OTHER refusal is the editor’s to say too, so the words stay: no dialog closes over them (ADR-0169)', async () => {
    // THE DEFECT: any refusal but the font's opened the problem dialog and closed the editor, and the words a person
    // typed were gone. Swallowed is not the fix either: the refusal comes back whole, for the editor to say.
    const asked: string[] = [];
    const client = clientOver(() =>
      Promise.resolve(err({ code: 'edit-refused' as const, detail: { step: 'generate' as const, engineError: 6 } })),
    );
    const outcome = await commitTextBlock(
      {
        client,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id) => {
          asked.push(id);
          return Promise.resolve(undefined);
        },
      },
      DOC,
      3,
      BLOCK,
      'The quick brown dog',
      readOf('objects'),
    );
    expect(outcome).toStrictEqual({ refused: { code: 'edit-refused', detail: { step: 'generate', engineError: 6 } } });
    expect(asked).toStrictEqual([]);
  });

  it('CONTROL: the SAME refusal through the ordinary dispatcher still opens the problem dialog', async () => {
    // Without this the case above passes on a dispatcher that stopped reporting refusals anywhere — the silent
    // control this project calls a defect. Only the editor keeps them.
    const asked: string[] = [];
    const client = clientOver(() =>
      Promise.resolve(err({ code: 'edit-refused' as const, detail: { step: 'generate' as const, engineError: 6 } })),
    );
    const applied = await applyDocumentCommand(
      {
        client,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id) => {
          asked.push(id);
          return Promise.resolve(undefined);
        },
      },
      DOC,
      { kind: 'promoteFormObjects', page: 3 },
    );
    expect(applied).toBe(false);
    expect(asked).toStrictEqual(['dialog.command-problem']);
  });

  it('a block the WRITER finds already says its words is `unchanged`: the editor closes, nothing is asked (ADR-0260)', async () => {
    // THE TEXT WALK'S STEP 9: the editor sent, the writer found the page's own words, and the answer was a plain error
    // that reached the person as *internal* with the editor stuck. Now it is the outcome the editor closes on.
    const asked: string[] = [];
    let applied = 0;
    const client = clientOver(() => Promise.resolve(err({ code: 'text-unchanged' as const })));
    const outcome = await commitTextBlock(
      {
        client,
        stamp,
        signatures,
        onApplied: () => {
          applied += 1;
        },
        ask: (id) => {
          asked.push(id);
          return Promise.resolve(undefined);
        },
      },
      DOC,
      3,
      BLOCK,
      'The quick brown dog',
      readOf('objects'),
    );
    expect(outcome).toBe('unchanged');
    expect(asked).toStrictEqual([]);
    expect(applied).toBe(0);
    // CONTROL: the writer's OTHER answer for an edit it wrote nothing for, words that differ, keeps the words with the
    // set-text refusal — so the case above is not an editor that closes on every refusal.
    const differ = clientOver(() =>
      Promise.resolve(err({ code: 'edit-refused' as const, detail: { step: 'set-text' as const, engineError: 0 } })),
    );
    const kept = await commitTextBlock(
      { client: differ, stamp, signatures, onApplied: () => undefined, ask: () => Promise.resolve(undefined) },
      DOC,
      3,
      BLOCK,
      'The quick brown dog',
      readOf('objects'),
    );
    expect(kept).toStrictEqual({ refused: { code: 'edit-refused', detail: { step: 'set-text', engineError: 0 } } });
  });

  it('a STALE read is kept for the editor as well', async () => {
    const asked: string[] = [];
    const client = clientOver(() => Promise.resolve(err({ code: 'stale-target' as const })));
    const outcome = await commitTextBlock(
      {
        client,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id) => {
          asked.push(id);
          return Promise.resolve(undefined);
        },
      },
      DOC,
      3,
      BLOCK,
      'The quick brown dog',
      readOf('objects'),
    );
    expect(outcome).toStrictEqual({ refused: { code: 'stale-target' } });
    expect(asked).toStrictEqual([]);
  });

  it('A SIGNED DOCUMENT LEFT AS IT WAS keeps the words: Cancel on the signatures question is `held` (ADR-0149)', async () => {
    const asked: string[] = [];
    const client = clientOver(() => Promise.resolve(err({ code: 'breaks-signatures' as const })));
    const outcome = await commitTextBlock(
      {
        client,
        stamp,
        signatures,
        onApplied: () => undefined,
        // CANCEL: the signatures question dismissed.
        ask: (id) => {
          asked.push(id);
          return Promise.resolve(undefined);
        },
      },
      DOC,
      3,
      BLOCK,
      'The quick brown dog',
      readOf('objects'),
    );
    // NOT `refused`, which closes the editor over what was typed; and nothing is reported, since the person chose it.
    expect(outcome).toBe('held');
    expect(asked).toStrictEqual(['dialog.signed-edit']);
  });

  it('EDIT TEXT’s read of what a block may cover takes EVERY PART of a dense page, its pictures and shapes, and the pictures placed on it — never its text', async () => {
    // TWO PARTS of content, the second starting at 512: a read that asked once would count the first part as the page.
    // And the annotation walk's pictures, of which only the one on THIS page that draws a picture counts.
    const text = (at: number) => ({ index: 7 + 2 * at, kind: 'text' as const, left: 0, bottom: 0, right: 1, top: 1, fill: null });
    const image = (index: number, left: number) => ({ index, kind: 'image' as const, left, bottom: 0, right: left + 10, top: 10, fill: null });
    const mark = (page: number, index: number, pictured: boolean) => ({
      page,
      index,
      rect: { x0: 10, y0: 20, x1: 110, y1: 90 },
      inReplyTo: null,
      kind: 'stamp' as const,
      style: { colour: [], opacity: 1, borderWidth: null },
      contents: '',
      authored: true,
      author: '',
      created: null,
      blend: 'normal' as const,
      ...(pictured ? { pictured: true as const } : {}),
    });
    const asked: string[] = [];
    const pages: unknown[] = [];
    const read = await readPageContentBoxes(
      clientOver((id, params) => {
        const from = (params as { from: number }).from;
        asked.push(`${id}@${String(from)}`);
        if (id === 'document.pageObjects') pages.push((params as { page: unknown }).page);
        if (id === 'document.annotations') {
          // THE PICTURE ON THIS PAGE comes third, after a picture on another page and a mark that draws none.
          return Promise.resolve(ok({ version: asDocVersion(4), annotations: [mark(5, 0, true), mark(3, 2, false), mark(3, 6, true)], next: null, truncated: false }));
        }
        return Promise.resolve(
          ok(
            from === 0
              ? { version: asDocVersion(4), objects: [...Array.from({ length: 511 }, (_, at) => text(at)), image(2000, 100)], next: 512, truncated: false }
              : { version: asDocVersion(4), objects: [text(512), image(2001, 300)], next: null, truncated: false },
          ),
        );
      }),
      DOC,
      3,
    );

    // NO TEXT-BLOCK READ: the note needs none.
    expect(asked.sort()).toStrictEqual(['document.annotations@0', 'document.pageObjects@0', 'document.pageObjects@512']);
    // THE PAGE ASKED FOR, zero-based as the command names it, on every part.
    expect(pages).toStrictEqual([3, 3]);
    // THE IMAGE OF EACH PART and this page's placed picture; CONTROL: 512 text objects, the other page's picture and the
    // mark that draws none are all left out.
    expect(read).toStrictEqual({
      version: asDocVersion(4),
      boxes: [
        { x0: 100, y0: 0, x1: 110, y1: 10 },
        { x0: 300, y0: 0, x1: 310, y1: 10 },
        { x0: 10, y0: 20, x1: 110, y1: 90 },
      ],
    });
  });

  it('EDIT TEXT’s read counts a clipped picture by what SHOWS (E3)', async () => {
    const read = await readPageContentBoxes(
      clientOver((id) =>
        Promise.resolve(
          id === 'document.annotations'
            ? ok({ version: asDocVersion(4), annotations: [], next: null, truncated: false })
            : ok({
                version: asDocVersion(4),
                objects: [
                  { index: 3, kind: 'image' as const, left: 20, bottom: 300, right: 400, top: 490, shown: { left: 200, bottom: 300, right: 400, top: 450 }, fill: null },
                  // CONTROL: nothing narrows this one, so what shows is the engine's box.
                  { index: 4, kind: 'image' as const, left: 0, bottom: 0, right: 50, top: 60, fill: null },
                ],
                next: null,
                truncated: false,
              }),
        ),
      ),
      DOC,
      3,
    );
    expect(read?.boxes).toStrictEqual([
      { x0: 200, y0: 300, x1: 400, y1: 450 },
      { x0: 0, y0: 0, x1: 50, y1: 60 },
    ]);
  });

  it('EDIT TEXT’s read answers NOTHING for two walks at different versions, or a refused walk, rather than boxes of either', async () => {
    const answering = (objects: unknown, annotations: unknown) =>
      clientOver((id) => Promise.resolve(id === 'document.annotations' ? annotations : objects));
    const content = ok({ version: asDocVersion(4), objects: [], next: null, truncated: false });
    const marks = (version: number) => ok({ version: asDocVersion(version), annotations: [], next: null, truncated: false });
    const refusal = err({ code: 'engine-unavailable' as const });
    // CONTROL: the same two walks at one version are read.
    expect(await readPageContentBoxes(answering(content, marks(4)), DOC, 0)).toStrictEqual({ version: asDocVersion(4), boxes: [] });
    // MOVED BETWEEN THE TWO READS: boxes of one document are never laid over another's blocks.
    expect(await readPageContentBoxes(answering(content, marks(5)), DOC, 0)).toBeUndefined();
    // A REFUSED WALK, of either kind, is no note: the note is a courtesy after a write that already landed (B1.6).
    expect(await readPageContentBoxes(answering(refusal, marks(4)), DOC, 0)).toBeUndefined();
    expect(await readPageContentBoxes(answering(content, refusal), DOC, 0)).toBeUndefined();
  });

  it('SENDS NOTHING when the review is dismissed, which is the mutation-dialog gate', async () => {
    // A dismissal must dispatch nothing, and the absence of a value is the
    // guard rather than a flag beside it.
    // A PROPOSAL ON OFFER, so a command that created what it was shown on any answer would send it.
    const sent: string[] = [];
    const client = clientOver((id) => {
      sent.push(id);
      if (id === 'document.formFields') {
        return Promise.resolve(ok({ version: asDocVersion(1), fields: [], next: null, truncated: false }));
      }
      return Promise.resolve(
        ok({
          version: asDocVersion(1),
          candidates: [
            { rect: { x0: 10, y0: 20, x1: 110, y1: 40 }, label: 'Name:', name: 'Name', kind: 'text', shown: { x0: 0, y0: 0, x1: 1, y1: 1 } },
          ],
          truncated: false,
          alreadyFields: 0,
        }),
      );
    });

    await detectFlatFieldsCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      markPlaces: () => undefined,
      ask: () => Promise.resolve(undefined),
    }).run(CONTEXT);

    expect(sent).toStrictEqual(['document.flatFieldCandidates', 'document.formFields']);
  });

  it('BATES DISPATCHES THE PARTS, not a formatted identifier', async () => {
    // THE UI HALF, and the number to watch is that `prefix`, `start` and
    // `digits` cross SEPARATELY. The dialog shows a preview built by
    // concatenating them, and a command that sent the preview string instead
    // would stamp "ABC-0431" on every page — the sequence would stop being a
    // sequence, and `pageStamp.test.ts` would stay green because it would be
    // given exactly what it was asked to draw.
    const { client, sent } = recording({ 'app.fontFamilies': FONTS });
    const asked: unknown[] = [];

    await batesNumberCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: (_id, props) => {
        asked.push(props);
        return Promise.resolve({
          pages: 'all',
          prefix: 'ABC-',
          suffix: '',
          start: 431,
          digits: 4,
          edge: 'footer',
          slot: 'right',
          family: 'Times',
          fontSize: 9,
          marginPoints: 36,
        });
      },
    }).run(CONTEXT);

    expect(asked).toStrictEqual([expect.objectContaining({ fonts: FONTS })]);
    expect(sent).toStrictEqual([
      FONT_READ,
      {
        id: 'document.execute',
        params: {
          docId: DOC,
          command: {
            kind: 'batesNumberPages',
            pages: 'all',
            prefix: 'ABC-',
            suffix: '',
            start: 431,
            digits: 4,
            edge: 'footer',
            slot: 'right',
            family: 'Times',
            fontSize: 9,
            marginPoints: 36,
          },
        },
      },
    ]);
  });

  it('A TRANSITION DISPATCHES THE STYLE THE DIALOG ANSWERED, including "none"', async () => {
    // THE UI HALF, and `replace` is the value to watch. It reads as *do
    // nothing* and is in fact a change — it writes a transition meaning no
    // visible effect — so a control that treated it as a dismissal, or that
    // sent nothing for it, would leave a user unable to turn an existing
    // transition off. `pageTransition.test.ts` proves the kernel writes /S /R
    // for it; this proves the control sends it rather than swallowing it.
    const { client, sent } = recording();
    const said: unknown[] = [];

    await pageTransitionCommand({
      client,
      toast: (_kind, message) => said.push(message),
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: () => Promise.resolve({ pages: 'all', style: 'replace', durationSeconds: 0 }),
    }).run(CONTEXT);

    // OUT OF SIGHT, so said: a transition plays only when the document is presented.
    expect(said).toStrictEqual([TOAST_TRANSITION_SET]);
    expect(sent).toStrictEqual([
      {
        id: 'document.execute',
        params: {
          docId: DOC,
          command: {
            kind: 'setPageTransition',
            pages: 'all',
            style: 'replace',
            durationSeconds: 0,
          },
        },
      },
    ]);
  });

  it('THE BACKGROUND ASKS FOR THE PAGE ON SHOW and dispatches the colour and pages the dialog answered', async () => {
    // The dialog is told `targetPages`' answer, which is page 3 here because
    // nothing is ticked, and the person CHANGES it to pages 1 and 5, in a colour
    // no default carries — so a command that sent its own pages or its own
    // colour fails.
    const { client, sent } = recording();
    const opened: unknown[] = [];

    await pageBackgroundCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: (id, props) => {
        opened.push({ id, props });
        return Promise.resolve({ pages: [1, 5], red: 0.25, green: 0.5, blue: 0.75 });
      },
    }).run(CONTEXT);

    expect(opened).toStrictEqual([{ id: PAGE_BACKGROUND_DIALOG_ID, props: { pages: [3] } }]);
    expect(sent).toStrictEqual([
      {
        id: 'document.execute',
        params: {
          docId: DOC,
          command: { kind: 'setPageBackground', pages: [1, 5], red: 0.25, green: 0.5, blue: 0.75 },
        },
      },
    ]);
  });

  it('A DISMISSED BACKGROUND DIALOG SENDS NOTHING, the control for the case above', async () => {
    const { client, sent } = recording();
    let asked = 0;

    await pageBackgroundCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: () => {
        asked += 1;
        return Promise.resolve(undefined);
      },
    }).run(CONTEXT);

    expect(asked).toBe(1);
    expect(sent).toStrictEqual([]);
  });

  it('A RESIZE CARRIES THE CONTEXT’S PAGE INTO BOTH the dialog and the scope', async () => {
    // THE UI HALF, and the number is what it exists to watch. The wired-tools
    // rule's blind spot is a boundary where a unit changes, and this command
    // crosses one twice: the dialog is told which page is being read, and the
    // answer's *this page* scope comes back as an index the kernel resolves.
    // `CONTEXT.page` is 3 deliberately, so a command sending a literal 0 — the
    // defect the rotate shipped with — fails here rather than reading as green.
    const { client, sent } = recording();
    const opened: unknown[] = [];

    await resizePagesCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: (id, props) => {
        opened.push({ id, props });
        return Promise.resolve({ pages: [3], widthPoints: 595, heightPoints: 842 });
      },
    }).run(CONTEXT);

    expect(opened).toStrictEqual([{ id: 'dialog.resize-pages', props: { pages: [3] } }]);
    expect(sent).toStrictEqual([
      {
        id: 'document.execute',
        params: {
          docId: DOC,
          command: {
            kind: 'resizePages',
            pages: [3],
            widthPoints: 595,
            heightPoints: 842,
          },
        },
      },
    ]);
  });

  it('a resize dispatches the ALL scope as the literal, not as a list of every page', async () => {
    // The two scopes are different values on the wire, and `'all'` is resolved
    // by the kernel because it holds the count. A command that expanded it here
    // would need a page count the renderer does not have, and would send a
    // payload that scales with the document against invariant L11.
    const { client, sent } = recording();

    await resizePagesCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: () => Promise.resolve({ pages: 'all', widthPoints: 612, heightPoints: 792 }),
    }).run(CONTEXT);

    expect(sent).toStrictEqual([
      {
        id: 'document.execute',
        params: {
          docId: DOC,
          command: {
            kind: 'resizePages',
            pages: 'all',
            widthPoints: 612,
            heightPoints: 792,
          },
        },
      },
    ]);
  });

  it('PLACES ON THE ONE PAGE by default, which is the safe half of an asymmetry', () => {
    // Placing on one page when you meant all is one more drag. Placing on all
    // when you meant one is a mark on every page of a long document, removed
    // one at a time.
    expect(imagePagesFor('this', 3, 40)).toStrictEqual([3]);
  });

  it('PLACES ON EVERY PAGE when the setting says so — the stamps row', () => {
    // Zero-based and the whole document, so `all` means the pages the document
    // has now rather than the pages it had when the tool was chosen.
    // ONE RUN, never a list of every index: a list met the 4,096 cap (JOURNAL, *No document-size refusals*).
    expect(imagePagesFor('all', 3, 5)).toStrictEqual([[0, 4]]);
    expect(imagePagesFor('all', 0, 1)).toStrictEqual([0]);
  });

  it('FALLS BACK TO THE ONE PAGE when the count is unknown, not to none', () => {
    // The drag happened and something must be placed. `all` with no count is
    // not *no pages*, and it is certainly not a guess at how many there are.
    expect(imagePagesFor('all', 3, undefined)).toStrictEqual([3]);
  });

  it('A PLACEMENT SENDS THE PAGE AND THE BOX AND NO BYTES, and rebuilds the view', async () => {
    // THE SECOND HALF of place-image's pair; the first is
    // `placeImageTool.test.ts`, which asserts the tool calls this with the
    // converted rectangle, and the kernel's is `applyPlaceImage`'s block.
    //
    // The page comes from the TOOL rather than from the context — a stamp goes
    // on the page it was drawn on — so this passes 3 explicitly. The list is
    // the CALLER's: `App.tsx` reads the image-pages setting and turns *every
    // page* into the whole range, so this function never has to know how many
    // pages there are. `document.placeImage` physically cannot carry bytes: the
    // params schema has four fields and none of them is a `Uint8Array`.
    const { client, sent } = recording({
      'document.placeImage': {
        kind: 'placed',
        version: asDocVersion(2),
        byteLength: 8192,
        historyDropped: 0,
      },
    });
    const applied: unknown[] = [];

    await placeImage(
      { client, onApplied: (a) => applied.push(a), ask: () => Promise.resolve(undefined), stamp },
      DOC,
      [3],
      { x0: 10, y0: 20, x1: 110, y1: 70 },
      undefined,
    );

    expect(sent).toStrictEqual([
      {
        id: 'document.placeImage',
        // AND WHO PLACED IT AND WHEN, which main writes into the command it builds (ADR-0103).
        params: { docId: DOC, pages: [3], rect: { x0: 10, y0: 20, x1: 110, y1: 70 }, stamp: stamp() },
      },
    ]);
    // AND THE VIEW WAS REBUILT, with both scalars — `insertImage`'s reason: a
    // version without a byte length rebinds the transport to the previous
    // image's length, which is a range past the end of the new document.
    expect(applied).toStrictEqual([{ version: 2, byteLength: 8192 }]);
  });

  it('CONTROL: a DISMISSED picker reports nothing and rebuilds nothing', async () => {
    // The user closed the dialog. This is the one non-success outcome that must
    // stay silent, and without it the reporting case below reads as *something
    // is always shown*.
    const { client } = recording({ 'document.placeImage': { kind: 'cancelled' } });
    const applied: unknown[] = [];
    const opened: unknown[] = [];

    await placeImage(
      {
        client,
        stamp,
        onApplied: (a) => applied.push(a),
        ask: (id, props) => {
          opened.push({ id, props });
          return Promise.resolve(undefined);
        },
      },
      DOC,
      [3],
      { x0: 10, y0: 20, x1: 110, y1: 70 },
      undefined,
    );

    expect(applied).toStrictEqual([]);
    expect(opened).toStrictEqual([]);
  });

  it('REPORTS a file past the bound, through the dialog the insert already owns', async () => {
    // THE SAME DIALOG, deliberately: the two outcomes are the same two, and a
    // second wording for them would be a second answer to *what happened to my
    // picture*. The limit travels from main rather than being restated here.
    const { client } = recording({
      'document.placeImage': { kind: 'too-large', limitBytes: 67_108_864, fileBytes: 71_200_000 },
    });
    const opened: unknown[] = [];

    await placeImage(
      {
        client,
        stamp,
        onApplied: () => undefined,
        ask: (id, props) => {
          opened.push({ id, props });
          return Promise.resolve(undefined);
        },
      },
      DOC,
      [3],
      { x0: 10, y0: 20, x1: 110, y1: 70 },
      undefined,
    );

    expect(opened).toStrictEqual([
      { id: 'dialog.insert-image-problem', props: { reason: 'too-large', limitBytes: 67_108_864, fileBytes: 71_200_000 } },
    ]);
  });

  /**
   * Merge's UI half of the wired-tools pair.
   *
   * The kernel half is `pageMerge.test.ts`, which asserts the target really
   * contains the source's pages and that every merged page's `/Parent` is the
   * node listing it. This half asserts the control dispatches `mergeDocument`
   * with **the id the reader chose** — neither test can see the other's value,
   * which is the blind spot CLAUDE.md names, so the id is what both sides hold.
   */
  it('dispatches mergeDocument with the CHOSEN ids, in the dialog’s order, at the place it answered', async () => {
    const { client, executed } = sourcesClient();
    const opened: unknown[] = [];

    await mergeDocumentCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      openSource: () => Promise.resolve({ kind: 'none' }),
      // AFTER PAGE 4, which is not the end the body opens on — a stub answering the default would let a command that
      // ignored the answer and appended pass. TWO DOCUMENTS, against their tab order and one twice (ADR-0152), so a
      // command that sent only the first, or sorted them, sends something else.
      ask: (id, props) => {
        opened.push({ id, props });
        // THE MIDDLE ONE WITH PAGES CHOSEN (ADR-0195): a command that sent 'all' for every part sends something else.
        return Promise.resolve({
          kind: 'merge',
          documents: [
            { docId: 'doc-2', pages: 'all' },
            { docId: 'doc-0', pages: [1, [3, 4]] },
            { docId: 'doc-2', pages: 'all' },
          ],
          at: 4,
        });
      },
    }).run(CONTEXT);

    // THE TARGET IS FILTERED OUT AND THE OTHERS KEEP THEIR ORDER. `CONTEXT`
    // puts the target SECOND of three, so a command that sliced rather than
    // filtered would produce a different list here.
    expect(opened).toStrictEqual([
      {
        id: 'dialog.merge-document',
        props: {
          choices: [
            { docId: 'doc-0', name: 'Before', pageCount: 4 },
            { docId: 'doc-2', name: 'After', pageCount: 7 },
          ],
          source: undefined,
          // `CONTEXT.pageCount`, which *at the end* names.
          pageCount: 10,
          draft: undefined,
        },
      },
    ]);
    expect(executed).toStrictEqual([
      {
        docId: DOC,
        command: {
          kind: 'mergeDocument',
          documents: [
            { source: 'doc-2', sourcePages: 'all' },
            { source: 'doc-0', sourcePages: [1, [3, 4]] },
            { source: 'doc-2', sourcePages: 'all' },
          ],
          at: 4,
        },
      },
    ]);
  });

  it('with NO OTHER DOCUMENT OPEN the merge dialog still opens, and Choose file is the way to a source', async () => {
    const { client, executed } = sourcesClient();
    const opened: unknown[] = [];

    await mergeDocumentCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      openSource: () => Promise.resolve({ kind: 'none' }),
      ask: (id, props) => {
        opened.push({ id, props });
        return Promise.resolve(undefined);
      },
      // ONLY THE TARGET IS OPEN, filtered from the fixture rather than rebuilt, so this list cannot drift from the one
      // above.
    }).run({
      ...CONTEXT,
      openDocuments: CONTEXT.openDocuments.filter((document) => document.docId === DOC),
    });

    expect(opened).toMatchObject([{ id: 'dialog.merge-document', props: { choices: [] } }]);
    // AND NOTHING WAS DISPATCHED for a dismissal.
    expect(executed).toStrictEqual([]);
  });

  it('insert-from-PDF sends the SAME command with the chosen position', async () => {
    // THE SECOND SURFACE, and this case is what says it is one. It asserts the
    // dispatched kind is `mergeDocument` — so a future author who splits this
    // into its own kind has to change this line and meet the reason.
    const { client, executed } = sourcesClient();

    await insertFromPdfCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      openSource: () => Promise.resolve({ kind: 'none' }),
      // `at: 0` is the FRONT, and it is not the default the body offers — a
      // dialog stub answering the default would let a command that ignored the
      // answer and used `pageCount` pass. The source pages go as runs.
      ask: () => Promise.resolve({ kind: 'insert', source: 'doc-0', sourcePages: [1, 2, 3], at: 0 }),
    }).run(CONTEXT);

    expect(executed).toStrictEqual([
      { docId: DOC, command: { kind: 'mergeDocument', documents: [{ source: 'doc-0', sourcePages: [[1, 3]] }], at: 0 } },
    ]);
  });

  it('insert-from-PDF hands the dialog the TARGET’s count and page on show, and each source’s own count', async () => {
    const { client } = sourcesClient();
    const opened: unknown[] = [];

    await insertFromPdfCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      openSource: () => Promise.resolve({ kind: 'none' }),
      ask: (id, props) => {
        opened.push({ id, props });
        return Promise.resolve(undefined);
      },
    }).run(CONTEXT);

    expect(opened).toStrictEqual([
      {
        id: 'dialog.insert-from-pdf',
        props: {
          choices: [
            { docId: 'doc-0', name: 'Before', pageCount: 4 },
            { docId: 'doc-2', name: 'After', pageCount: 7 },
          ],
          source: undefined,
          // `CONTEXT.pageCount` and `CONTEXT.page`, the document being inserted INTO.
          pageCount: 10,
          page: 3,
          draft: undefined,
        },
      },
    ]);
  });

  /** The replace command with the deps every case shares, and what each case varies. */
  function replaceWith(
    client: ContractClient,
    ask: (id: string, props: unknown) => Promise<unknown>,
    openSource: SourceCommandDeps['openSource'] = () => Promise.resolve({ kind: 'none' }),
  ): ReturnType<typeof replacePageCommand> {
    return replacePageCommand({ client, stamp, signatures, onApplied: () => undefined, ask, openSource });
  }

  it('replace offers each other document WITH ITS PAGE COUNT, names the page on show, and sends what it answered', async () => {
    const { client, executed } = sourcesClient();
    const opened: unknown[] = [];

    await replaceWith(client, (id, props) => {
      opened.push({ id, props });
      return Promise.resolve({ kind: 'replace', source: 'doc-2', sourcePages: [0, 1] });
    }).run(CONTEXT);

    // THE DIALOG IS TOLD WHICH PAGES, because it destroys them and the reader has to be able to check before pressing.
    expect(opened).toStrictEqual([
      {
        id: 'dialog.replace-page',
        props: {
          choices: [
            { docId: 'doc-0', name: 'Before', pageCount: 4 },
            { docId: 'doc-2', name: 'After', pageCount: 7 },
          ],
          source: undefined,
          pages: [3],
          draft: undefined,
        },
      },
    ]);
    // `pages: [3]` is `CONTEXT.page`, zero-based and unconverted; the source pages go as one run.
    expect(executed).toStrictEqual([
      { docId: DOC, command: { kind: 'replacePage', source: 'doc-2', pages: [3], sourcePages: [[0, 1]], version: 1 } },
    ]);
  });

  it('replace acts on the TICKED pages, not the page on show', async () => {
    const { client, executed } = sourcesClient();
    const opened: unknown[] = [];

    await replaceWith(client, (id, props) => {
      opened.push(props);
      return Promise.resolve({ kind: 'replace', source: 'doc-0', sourcePages: 'all' });
    }).run({ ...CONTEXT, selectedPages: [1, 6] });

    expect(opened).toMatchObject([{ pages: [1, 6] }]);
    expect(executed).toStrictEqual([
      { docId: DOC, command: { kind: 'replacePage', source: 'doc-0', pages: [1, 6], sourcePages: 'all', version: 1 } },
    ]);
  });

  it('CHOOSE FILE opens a source by the one route, keeping this document on show, and asks again with it chosen', async () => {
    const { client, executed } = sourcesClient();
    const asked: unknown[] = [];
    const kept: unknown[] = [];
    const answers = [
      { kind: 'choose-file', draft: { sourcePages: { every: false, text: '2' } } },
      { kind: 'replace', source: 'doc-9', sourcePages: [1] },
    ];

    await replaceWith(
      client,
      (_id, props) => {
        asked.push(props);
        return Promise.resolve(answers.shift());
      },
      (keep) => {
        kept.push(keep);
        return Promise.resolve({ kind: 'opened', docId: asDocId('doc-9'), name: 'Picked.pdf' });
      },
    ).run(CONTEXT);

    expect(kept).toStrictEqual([DOC]);
    // THE PICKED FILE IS OFFERED WITH ITS OWN COUNT, chosen, and the person's entry comes back with it.
    expect(asked[1]).toStrictEqual({
      choices: [
        { docId: 'doc-0', name: 'Before', pageCount: 4 },
        { docId: 'doc-2', name: 'After', pageCount: 7 },
        { docId: 'doc-9', name: 'Picked.pdf', pageCount: 5 },
      ],
      source: 'doc-9',
      pages: [3],
      draft: { sourcePages: { every: false, text: '2' } },
    });
    expect(executed).toStrictEqual([
      { docId: DOC, command: { kind: 'replacePage', source: 'doc-9', pages: [3], sourcePages: [1], version: 1 } },
    ]);
  });

  it('a pick that FAILED is said, and the dialog is asked again as it was', async () => {
    const { client, executed } = sourcesClient();
    const asked: { readonly id: string; readonly props: unknown }[] = [];
    const answers: unknown[] = [{ kind: 'choose-file', draft: { sourcePages: { every: true, text: '' } } }, undefined, undefined];

    await replaceWith(
      client,
      (id, props) => {
        asked.push({ id, props });
        return Promise.resolve(id === 'dialog.open-problem' ? undefined : answers.shift());
      },
      () => Promise.resolve({ kind: 'problem', reason: 'absent' }),
    ).run(CONTEXT);

    expect(asked.map((each) => each.id)).toStrictEqual(['dialog.replace-page', 'dialog.open-problem', 'dialog.replace-page']);
    expect(asked[1]?.props).toStrictEqual({ reason: 'absent' });
    expect(asked[2]?.props).toMatchObject({ source: undefined, draft: { sourcePages: { every: true, text: '' } } });
    expect(executed).toStrictEqual([]);
  });

  it('a document whose count cannot be read is NOT offered, and no other open document still opens the dialog', async () => {
    const { client } = sourcesClient();
    const opened: unknown[] = [];
    const tabs = [
      { docId: asDocId('doc-gone'), version: asDocVersion(1), byteLength: 10, name: 'Closed meanwhile' },
      { docId: DOC, version: asDocVersion(1), byteLength: 20, name: 'This one' },
    ];

    await replaceWith(client, (_id, props) => {
      opened.push(props);
      return Promise.resolve(undefined);
    }).run({ ...CONTEXT, openDocuments: tabs });

    // EMPTY, AND ASKED ALL THE SAME: Choose file is the way to a source now, not a message to open one first.
    expect(opened).toMatchObject([{ choices: [] }]);
  });

  it('CONTROL: a DISMISSED replace dialog dispatches nothing', async () => {
    const { client, executed } = sourcesClient();

    await replaceWith(client, () => Promise.resolve(undefined)).run(CONTEXT);

    expect(executed).toStrictEqual([]);
  });

  /** The layer command over a real settings store and panel presence, so the tab it shows is read where it is kept. */
  function layerWith(
    client: ContractClient,
    ask: (id: string, props: unknown) => Promise<unknown>,
  ): { readonly command: ReturnType<typeof importPageAsLayerCommand>; readonly tab: () => unknown; readonly shown: () => boolean } {
    const settings = new SettingsStore(new SettingsRegistry(ALL_SETTINGS));
    const presence = new PanelPresence(settings);
    const command = importPageAsLayerCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      openSource: () => Promise.resolve({ kind: 'none' }),
      ask,
      settings,
      presence,
    });
    // THE PANEL STARTS HIDDEN: it is shown by default, so a case asserting it is shown after the command would pass
    // for a command that never showed it.
    presence.hide('start');
    return { command, tab: () => settings.get(DOCUMENT_PANEL_SETTING.id), shown: () => presence.shown('start') };
  }

  it('import-as-layer lays the CHOSEN source page over the page on show, named as the chosen tab, then shows Layers', async () => {
    const { client, executed } = sourcesClient();
    const opened: unknown[] = [];

    const layer = layerWith(client, (id, props) => {
      opened.push({ id, props });
      return Promise.resolve({ kind: 'import', source: 'doc-2', sourcePage: 5 });
    });
    expect(layer.tab()).not.toBe('layers');
    expect(layer.shown()).toBe(false);
    await layer.command.run(CONTEXT);

    expect(opened).toStrictEqual([
      {
        id: 'dialog.import-page-as-layer',
        props: {
          choices: [
            { docId: 'doc-0', name: 'Before', pageCount: 4 },
            { docId: 'doc-2', name: 'After', pageCount: 7 },
          ],
          source: undefined,
          page: 3,
          draft: undefined,
        },
      },
    ]);
    // THE NAME IS THE CHOSEN TAB'S, looked up by the id the dialog answered. The fixture
    // offers two names and the answer is NOT the first, so a command that took
    // `choices[0].name` would send 'Before' here. `at: 3` is `CONTEXT.page`, unconverted.
    expect(executed).toStrictEqual([
      {
        docId: DOC,
        command: { kind: 'importPageAsLayer', source: 'doc-2', sourcePage: 5, name: 'After', at: 3, version: 1 },
      },
    ]);
    // AND THE LAYER IS READ IN ITS TAB.
    expect(layer.tab()).toBe('layers');
    expect(layer.shown()).toBe(true);
  });

  it('import-as-layer goes on the FIRST ticked page', async () => {
    const { client, executed } = sourcesClient();
    const layer = layerWith(client, () => Promise.resolve({ kind: 'import', source: 'doc-0', sourcePage: 0 }));

    await layer.command.run({ ...CONTEXT, selectedPages: [6, 2] });

    expect(executed).toMatchObject([{ command: { at: 2 } }]);
  });

  it('CONTROL: a REFUSED import shows no tab, and a dismissed one sends nothing', async () => {
    const refusing = clientOver((id) => {
      if (id === 'document.viewModel') return Promise.resolve(ok({ version: asDocVersion(1), pageCount: 4, rotations: [0], direction: 'L2R' as const }));
      return Promise.resolve(err({ code: 'document-busy' }));
    });
    const refused = layerWith(refusing, (id) =>
      Promise.resolve(id === 'dialog.import-page-as-layer' ? { kind: 'import', source: 'doc-0', sourcePage: 0 } : undefined),
    );
    await refused.command.run(CONTEXT);
    expect(refused.tab()).not.toBe('layers');

    const { client, executed } = sourcesClient();
    const dismissed = layerWith(client, () => Promise.resolve(undefined));
    await dismissed.command.run(CONTEXT);
    expect(executed).toStrictEqual([]);
    expect(dismissed.tab()).not.toBe('layers');
  });

  it('an answer naming a document that was NOT offered dispatches nothing', async () => {
    // The dialog's schema accepts any non-empty string, so this is the command's own
    // decision to make: a source it never listed has no tab name to send, and sending one
    // would be a layer named after nothing the reader chose.
    const { client, executed } = sourcesClient();
    const layer = layerWith(client, () => Promise.resolve({ kind: 'import', source: DOC, sourcePage: 0 }));

    await layer.command.run(CONTEXT);

    expect(executed).toStrictEqual([]);
  });

  it('extract sends the parsed range to the destination channel', async () => {
    const { client, sent } = recording({
      'document.extract': { kind: 'copied', bytes: 8192, written: WRITTEN },
    });
    const opened: unknown[] = [];

    await extractPagesCommand({
      settleMarks: NOTHING_MARKED,
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      toast: () => undefined,
      ask: (id, props) => {
        opened.push({ id, props });
        return Promise.resolve({ pages: [0, 4, 5] });
      },
    }).run(CONTEXT);

    // THE BOUND GOES IN, so the dialog can refuse a page this document lacks.
    expect(opened).toStrictEqual([{ id: 'dialog.extract-pages', props: { pageCount: 10, pages: [3] } }]);
    // AND THE PAGES COME OUT UNCHANGED — no arithmetic in the command, because
    // `parsePageRanges` already converted from what the reader typed.
    expect(sent).toStrictEqual([
      // AS RUNS: the consecutive 4 and 5 are one entry.
      { id: 'document.extract', params: { docId: DOC, pages: [0, [4, 5]] } },
    ]);
  });

  it('extract reports a contested destination, and CONFIRMS when it worked', async () => {
    // TWO CASES IN ONE, because the pair is the point: a `copied` that opened a
    // dialog would be a success reported as a problem, and a `refused` that
    // opened none would be the display-only failure.
    //
    // The success half also asserts the toast, and the refusal half asserts its absence —
    // `saveCopyCommand`'s pair above, for the same write and the same reason.
    const quiet = recording({ 'document.extract': { kind: 'copied', bytes: 1, written: WRITTEN } });
    const quietDialogs: unknown[] = [];
    const worked = saving();
    await extractPagesCommand({
      settleMarks: NOTHING_MARKED,
      client: quiet.client,
      stamp,
      signatures,
      onApplied: () => undefined,
      toast: worked.toast,
      ask: (id, props) => {
        quietDialogs.push({ id, props });
        return Promise.resolve({ pages: [0] });
      },
    }).run(CONTEXT);
    expect(quietDialogs.map((entry) => (entry as { id: string }).id)).toStrictEqual([
      'dialog.extract-pages',
    ]);
    expect(worked.said).toStrictEqual([{ kind: 'done', message: TOAST_PAGES_SAVED }]);

    const refused = recording({
      'document.extract': { kind: 'refused', openElsewhere: 2 },
    });
    const spoken: unknown[] = [];
    const failed = saving();
    await extractPagesCommand({
      settleMarks: NOTHING_MARKED,
      client: refused.client,
      stamp,
      signatures,
      onApplied: () => undefined,
      toast: failed.toast,
      ask: (id, props) => {
        spoken.push({ id, props });
        return Promise.resolve({ pages: [0] });
      },
    }).run(CONTEXT);
    expect(spoken).toStrictEqual([
      { id: 'dialog.extract-pages', props: { pageCount: 10, pages: [3] } },
      { id: 'dialog.save-problem', props: { outcome: 'contested' } },
    ]);
    expect(failed.said).toStrictEqual([]);
  });

  it('split sends the GROUPS the dialog built, not a mode', async () => {
    const { client, sent } = recording({
      'document.split': { kind: 'split', files: 2, written: WRITTEN },
    });

    await splitDocumentCommand({
      settleMarks: NOTHING_MARKED,
      client,
      toast: () => undefined,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: () => Promise.resolve({ groups: [[0, 1], [2]] }),
    }).run(CONTEXT);

    // NO DIALOG MODE ON THE WIRE: the groups the dialog built, each written as runs. `each` below is not a mode either;
    // it is the contract's own spelling of *one file per page*, which `main` turns back into one-page groups.
    expect(sent).toStrictEqual([
      { id: 'document.split', params: { docId: DOC, split: { groups: [[[0, 1]], [2]] } } },
    ]);
  });

  it('split sends ONE FILE PER PAGE as `each`, one run at any length (a document past 4,096 pages)', async () => {
    const { client, sent } = recording({
      'document.split': { kind: 'split', files: 5000, written: WRITTEN },
    });
    // 5,000 ONE-PAGE GROUPS, which as groups is past the contract's 4,096 files.
    const groups = Array.from({ length: 5000 }, (_unused, page) => [page]);

    await splitDocumentCommand({
      settleMarks: NOTHING_MARKED,
      client,
      toast: () => undefined,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: () => Promise.resolve({ groups }),
    }).run({ ...CONTEXT, pageCount: 5000 });

    expect(sent).toStrictEqual([{ id: 'document.split', params: { docId: DOC, split: { each: [[0, 4999]] } } }]);
  });

  it('CONTROL: a DISMISSED split dialog dispatches nothing', async () => {
    const { client, sent } = recording();

    await splitDocumentCommand({
      settleMarks: NOTHING_MARKED,
      client,
      toast: () => undefined,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: () => Promise.resolve(undefined),
    }).run(CONTEXT);

    expect(sent).toStrictEqual([]);
  });

  it('export pages as images sends exactly the pages and encoding the dialog chose', async () => {
    const { client, sent } = recording({
      'document.exportPageImages': { kind: 'split', files: 2, written: WRITTEN },
    });
    const asked: unknown[] = [];

    await exportPageImagesCommand({ track: UNTRACKED,
      settleMarks: NOTHING_MARKED,
      client,
      toast: () => undefined,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: (id, props) => {
        asked.push({ id, props });
        return Promise.resolve({ pages: [0, 4], format: 'jpeg', dpi: 150, quality: 70 });
      },
    }).run(CONTEXT);

    // THE PAGE COUNT GOES IN, and every field comes back out unchanged — a
    // command that dropped `quality` or defaulted `format` fails here.
    expect(asked).toStrictEqual([{ id: 'dialog.export-page-images', props: { pageCount: 10 } }]);
    expect(namedWorkSetAside(sent)).toStrictEqual([
      {
        id: 'document.exportPageImages',
        params: { docId: DOC, pages: [0, 4], format: 'jpeg', dpi: 150, quality: 70 },
      },
    ]);
  });

  it('export pages as images reports a contested folder through the save problem dialog', async () => {
    const { client } = recording({
      'document.exportPageImages': { kind: 'refused', openElsewhere: 1 },
    });
    const spoken: unknown[] = [];

    await exportPageImagesCommand({ track: UNTRACKED,
      settleMarks: NOTHING_MARKED,
      client,
      toast: () => undefined,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: (id, props) => {
        spoken.push({ id, props });
        return Promise.resolve({ pages: [0], format: 'png', dpi: 72, quality: 90 });
      },
    }).run(CONTEXT);

    expect(spoken).toStrictEqual([
      { id: 'dialog.export-page-images', props: { pageCount: 10 } },
      { id: 'dialog.save-problem', props: { outcome: 'contested' } },
    ]);
  });

  it('export text asks which pages, then dispatches EXACTLY those pages (ADR-0161)', async () => {
    const { client, sent } = recording({ 'document.exportText': { kind: 'copied', bytes: 12, written: WRITTEN } });
    const asked: unknown[] = [];

    await exportTextCommand({ track: UNTRACKED,
      settleMarks: NOTHING_MARKED,
      recogniseFirst: NOTHING_RECOGNISED,
      client,
      toast: () => undefined,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: (id, props) => {
        asked.push({ id, props });
        return Promise.resolve(id === 'dialog.export-text' ? { pages: CHOSEN } : undefined);
      },
    }).run(CONTEXT);

    expect(namedWorkSetAside(sent)).toStrictEqual([{ id: 'document.exportText', params: { docId: DOC, mode: 'plain', pages: CHOSEN_SET } }]);
    // ONLY THE PAGES ARE ASKED: the save dialog is main's, and a success is a toast, never a dialog.
    expect(asked).toStrictEqual([{ id: 'dialog.export-text', props: { pageCount: 10 } }]);
  });

  it('CONTROL: a DISMISSED pages dialog exports nothing, for PowerPoint and both text exports', async () => {
    for (const command of [exportTextCommand, exportLayoutTextCommand]) {
      const { client, sent } = recording();
      await command({ track: UNTRACKED,
        settleMarks: NOTHING_MARKED,
        recogniseFirst: NOTHING_RECOGNISED,
        client,
        toast: () => undefined,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: () => Promise.resolve(undefined),
      }).run(CONTEXT);
      expect(sent).toStrictEqual([]);
    }
    const { client, sent } = recording();
    const recognise = vi.fn(NO_PAGES_TO_RECOGNISE);
    await exportPowerPointCommand({ track: UNTRACKED,
      settleMarks: NOTHING_MARKED,
      recognisePages: recognise,
      client,
      toast: () => undefined,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: () => Promise.resolve(undefined),
    }).run(CONTEXT);
    expect(sent).toStrictEqual([]);
    // A DISMISSED DIALOG READS NO SCAN: recognising writes into the open document, so it waits for a yes.
    expect(recognise).not.toHaveBeenCalled();
  });

  it('export to Word asks the mode, then dispatches EXACTLY that mode', async () => {
    // The UI half of the Word export's pair. Each mode is asked for in turn, so a
    // command that sent a fixed mode passes for one of them at most.
    for (const mode of ['text', 'layout', 'rich'] as const) {
      const { client, sent } = recording({ 'document.exportWord': { kind: 'copied', bytes: 9, written: WRITTEN } });
      const asked: unknown[] = [];

      await exportWordCommand({
      settleMarks: NOTHING_MARKED,
      recogniseFirst: NOTHING_RECOGNISED,
        ...NO_SCANS,
        client,
        toast: () => undefined,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id, props) => {
          asked.push({ id, props });
          return Promise.resolve({ mode, pages: CHOSEN, reading: 'typed' });
        },
      }).run(CONTEXT);

      expect(asked).toStrictEqual([{ id: 'dialog.export-word', props: { pageCount: 10, readers: [] } }]);
      expect(namedWorkSetAside(sent)).toStrictEqual([{ id: 'document.exportWord', params: { docId: DOC, mode, pages: CHOSEN_SET } }]);
    }
  });

  const POWERPOINT_COPIED = { kind: 'copied', bytes: 9, fellBack: [], fellBackCount: 0, written: WRITTEN } as const;

  it('export to PowerPoint asks the mode and the pages, then dispatches EXACTLY them (ADR-0161, ADR-0210)', async () => {
    // Each mode in turn, so a command that sent a fixed one passes for one of them at most.
    for (const mode of ['editable', 'exact'] as const) {
      const { client, sent } = recording({ 'document.exportPowerPoint': POWERPOINT_COPIED });
      const asked: unknown[] = [];

      await exportPowerPointCommand({ track: UNTRACKED,
        settleMarks: NOTHING_MARKED,
        recognisePages: NO_PAGES_TO_RECOGNISE,
        client,
        toast: () => undefined,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id, props) => {
          asked.push({ id, props });
          return Promise.resolve(id === 'dialog.export-powerpoint' ? { mode, pages: CHOSEN } : undefined);
        },
      }).run(CONTEXT);

      expect(namedWorkSetAside(sent)).toStrictEqual([{ id: 'document.exportPowerPoint', params: { docId: DOC, mode, pages: CHOSEN_SET } }]);
      // NOTHING TO SAY: every page editable and no scan, so the toast tells it and no second dialog opens.
      expect(asked).toStrictEqual([{ id: 'dialog.export-powerpoint', props: { pageCount: 10 } }]);
    }
  });

  it('EDITABLE recognises the CHOSEN pages first; EXACT LOOK reads no scan at all', async () => {
    const recognise = vi.fn(NO_PAGES_TO_RECOGNISE);
    for (const mode of ['editable', 'exact'] as const) {
      const { client } = recording({ 'document.exportPowerPoint': POWERPOINT_COPIED });
      await exportPowerPointCommand({ track: UNTRACKED,
        settleMarks: NOTHING_MARKED,
        recognisePages: recognise,
        client,
        toast: () => undefined,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id) => Promise.resolve(id === 'dialog.export-powerpoint' ? { mode, pages: CHOSEN } : undefined),
      }).run(CONTEXT);
    }
    // ONE CALL, for the editable run, over exactly the pages chosen and not the document's.
    expect(recognise).toHaveBeenCalledExactlyOnceWith(DOC, CHOSEN);
  });

  it('says which pages became pictures, and that words were added to the document, in ONE dialog after the file', async () => {
    const { client, sent } = recording({
      'document.exportPowerPoint': { kind: 'copied', bytes: 9, fellBack: [3, 7], fellBackCount: 2, written: WRITTEN },
    });
    const asked: { id: string; props: unknown }[] = [];
    const toasts: string[] = [];

    await exportPowerPointCommand({ track: UNTRACKED,
      settleMarks: NOTHING_MARKED,
      recognisePages: () => Promise.resolve({ recognised: 4, skipped: 0, stopped: false }),
      client,
      toast: (_kind, message) => toasts.push(message),
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: (id, props) => {
        asked.push({ id, props });
        return Promise.resolve(id === 'dialog.export-powerpoint' ? { mode: 'editable', pages: CHOSEN } : undefined);
      },
    }).run(CONTEXT);

    expect(sent).toHaveLength(1);
    expect(toasts).toStrictEqual([TOAST_POWERPOINT_SAVED]);
    expect(asked.at(-1)).toStrictEqual({
      id: 'dialog.powerpoint-outcome',
      props: { fellBack: [3, 7], fellBackCount: 2, recognised: 4, noModel: false },
    });
    expect(asked.filter((entry) => entry.id.startsWith('dialog.powerpoint'))).toHaveLength(1);
  });

  it('a STOPPED recognition writes no file and says how many pages already gained words; no model goes ahead and says so', async () => {
    const stopped = recording({ 'document.exportPowerPoint': POWERPOINT_COPIED });
    const askedStopped: { id: string; props: unknown }[] = [];
    await exportPowerPointCommand({ track: UNTRACKED,
      settleMarks: NOTHING_MARKED,
      recognisePages: () => Promise.resolve({ recognised: 3, skipped: 0, stopped: true }),
      client: stopped.client,
      toast: () => undefined,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: (id, props) => {
        askedStopped.push({ id, props });
        return Promise.resolve(id === 'dialog.export-powerpoint' ? { mode: 'editable', pages: CHOSEN } : undefined);
      },
    }).run(CONTEXT);
    expect(stopped.sent).toStrictEqual([]);
    expect(askedStopped.at(-1)).toStrictEqual({
      id: 'dialog.powerpoint-outcome',
      props: { fellBack: [], fellBackCount: 0, recognised: 3, noModel: false },
    });

    // CONTROL: with no model the export still goes ahead, and the pages that fell back are explained.
    const noModel = recording({
      'document.exportPowerPoint': { kind: 'copied', bytes: 9, fellBack: [2], fellBackCount: 1, written: WRITTEN },
    });
    const askedNoModel: { id: string; props: unknown }[] = [];
    await exportPowerPointCommand({ track: UNTRACKED,
      settleMarks: NOTHING_MARKED,
      recognisePages: () => Promise.resolve('no-model'),
      client: noModel.client,
      toast: () => undefined,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: (id, props) => {
        askedNoModel.push({ id, props });
        return Promise.resolve(id === 'dialog.export-powerpoint' ? { mode: 'editable', pages: CHOSEN } : undefined);
      },
    }).run(CONTEXT);
    expect(noModel.sent).toHaveLength(1);
    expect(askedNoModel.at(-1)).toStrictEqual({
      id: 'dialog.powerpoint-outcome',
      props: { fellBack: [2], fellBackCount: 1, recognised: 0, noModel: true },
    });
  });

  describe('export as PDF/A (ADR-0075)', () => {
    it('asks the level, dispatches it, and shows what was left out only when something was — named, counted or tags', async () => {
      const popup = [{ page: 0, kind: 'comment-popup', count: 1 }] as const;
      for (const [leftOut, leftOutMore, otherLeftOut, tagsDropped, notices] of [
        [popup, 0, 0, false, 1],
        [[], 5, 0, false, 1],
        [[], 0, 2, false, 1],
        [[], 0, 0, true, 1],
        [[], 0, 0, false, 0],
      ] as const) {
        const { client, sent } = recording({
          'document.exportPdfa': { kind: 'copied', bytes: 9, leftOut, leftOutMore, otherLeftOut, tagsDropped, written: WRITTEN },
        });
        const asked: unknown[] = [];

        await exportPdfaCommand({ track: UNTRACKED,
          settleMarks: NOTHING_MARKED,
      recogniseFirst: NOTHING_RECOGNISED,
          client,
          toast: () => undefined,
          stamp,
          signatures,
          onApplied: () => undefined,
          ask: (id, props) => {
            asked.push({ id, props });
            // 3b, NOT THE DEFAULT, so a command that dropped the answer and sent 2 is seen.
            return Promise.resolve(id === 'dialog.pdfa-level' ? { level: '3b' } : undefined);
          },
        }).run(CONTEXT);

        expect(namedWorkSetAside(sent)).toStrictEqual([{ id: 'document.exportPdfa', params: { docId: DOC, level: 3 } }]);
        expect(asked).toStrictEqual([
          { id: 'dialog.pdfa-level', props: {} },
          ...(notices === 1 ? [{ id: 'dialog.pdfa-removals', props: { level: 3, leftOut, leftOutMore, otherLeftOut, tagsDropped } }] : []),
        ]);
      }
    });

    it('CONTROL: a dismissed level dialog sends nothing', async () => {
      const { client, sent } = recording({ 'document.exportPdfa': { kind: 'cancelled' } });
      await exportPdfaCommand({ track: UNTRACKED,
        settleMarks: NOTHING_MARKED,
        recogniseFirst: NOTHING_RECOGNISED,
        client,
        toast: () => undefined,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: () => Promise.resolve(undefined),
      }).run(CONTEXT);
      expect(sent).toStrictEqual([]);
    });

    it('says so for no converter, no PDF/A, a refused and an unwritable destination, and nothing for a dismissed dialog', async () => {
      for (const [answered, spoken] of [
        [{ kind: 'unavailable' }, [{ id: 'dialog.save-problem', props: { outcome: 'pdfa-unavailable' } }]],
        [{ kind: 'failed' }, [{ id: 'dialog.save-problem', props: { outcome: 'pdfa-failed' } }]],
        [{ kind: 'write-failed' }, [{ id: 'dialog.save-problem', props: { outcome: 'write-failed' } }]],
        [{ kind: 'refused', openElsewhere: 1 }, [{ id: 'dialog.save-problem', props: { outcome: 'contested' } }]],
        [{ kind: 'cancelled' }, []],
      ] as const) {
        const { client } = recording({ 'document.exportPdfa': answered });
        const asked: unknown[] = [];

        await exportPdfaCommand({ track: UNTRACKED,
          settleMarks: NOTHING_MARKED,
      recogniseFirst: NOTHING_RECOGNISED,
          client,
          toast: () => undefined,
          stamp,
          signatures,
          onApplied: () => undefined,
          ask: (id, props) => {
            // THE LEVEL ANSWERED and not recorded: what this case reads is what the outcome opens.
            if (id === 'dialog.pdfa-level') return Promise.resolve({ level: '2b' });
            asked.push({ id, props });
            return Promise.resolve(undefined);
          },
        }).run(CONTEXT);

        expect(asked).toStrictEqual(spoken);
      }
    });
  });

  describe('convert text to curves (ADR-0282)', () => {
    const LOST = [{ kind: 'fields', before: 3, after: 0 }] as const;

    function curvesDeps(
      answers: Parameters<typeof recording>[0],
      answer: (id: string) => unknown,
      opened: unknown[] = [],
    ): { readonly command: ReturnType<typeof convertTextToCurvesCommand>; readonly sent: ReturnType<typeof recording>['sent']; readonly asked: unknown[] } {
      const { client, sent } = recording(answers);
      const asked: unknown[] = [];
      const command = convertTextToCurvesCommand({
        track: UNTRACKED,
        settleMarks: NOTHING_MARKED,
        client,
        toast: () => undefined,
        stamp,
        signatures,
        onApplied: () => undefined,
        openCopy: (written) => {
          opened.push(written);
          return Promise.resolve();
        },
        ask: (id, props) => {
          asked.push({ id, props });
          return Promise.resolve(answer(id));
        },
      });
      return { command, sent, asked };
    }

    it('counts first, asks with the counts, dispatches EXACTLY the conversion, reports, and opens the copy when asked', async () => {
      const opened: unknown[] = [];
      const { command, sent, asked } = curvesDeps(
        {
          'document.curvesNotice': { kind: 'counted', fields: 3, tags: 0 },
          'document.convertTextToCurves': { kind: 'copied', bytes: 900, before: 100, lost: LOST, compared: true, fontsLeft: 0, written: WRITTEN },
        },
        (id) => (id === 'dialog.text-to-curves' ? { confirmed: true } : id === 'dialog.curves-result' ? { open: true } : undefined),
        opened,
      );

      await command.run(CONTEXT);

      expect(namedWorkSetAside(sent)).toStrictEqual([
        { id: 'document.curvesNotice', params: { docId: DOC } },
        { id: 'document.convertTextToCurves', params: { docId: DOC } },
      ]);
      expect(asked).toStrictEqual([
        { id: 'dialog.text-to-curves', props: { fields: 3, tags: 0 } },
        { id: 'dialog.curves-result', props: { bytes: 900, before: 100, lost: LOST, compared: true, fontsLeft: 0 } },
      ]);
      expect(opened).toStrictEqual([WRITTEN]);
    });

    it('CONTROL: a dismissed question converts nothing, and a closed report opens nothing', async () => {
      const dismissed = curvesDeps({ 'document.curvesNotice': { kind: 'counted', fields: 0, tags: 0 } }, () => undefined);
      await dismissed.command.run(CONTEXT);
      expect(namedWorkSetAside(dismissed.sent)).toStrictEqual([{ id: 'document.curvesNotice', params: { docId: DOC } }]);

      const opened: unknown[] = [];
      const closed = curvesDeps(
        {
          'document.curvesNotice': { kind: 'counted', fields: 0, tags: 0 },
          'document.convertTextToCurves': { kind: 'copied', bytes: 9, before: 9, lost: [], compared: true, fontsLeft: 0, written: WRITTEN },
        },
        (id) => (id === 'dialog.text-to-curves' ? { confirmed: true } : undefined),
        opened,
      );
      await closed.command.run(CONTEXT);
      expect(opened).toStrictEqual([]);
    });

    it('says so for no converter, no copy, a refused and an unwritable destination, and nothing for a dismissed picker', async () => {
      for (const [answered, spoken] of [
        [{ kind: 'unavailable' }, [{ id: 'dialog.save-problem', props: { outcome: 'curves-unavailable' } }]],
        [{ kind: 'failed' }, [{ id: 'dialog.save-problem', props: { outcome: 'curves-failed' } }]],
        [{ kind: 'write-failed' }, [{ id: 'dialog.save-problem', props: { outcome: 'write-failed' } }]],
        [{ kind: 'refused', openElsewhere: 1 }, [{ id: 'dialog.save-problem', props: { outcome: 'contested' } }]],
        // THE DOCUMENT'S OWN FILE chosen for the copy (the owner, 2026-11-10): its own sentence, never *another document*.
        [{ kind: 'onto-source' }, [{ id: 'dialog.save-problem', props: { outcome: 'onto-source' } }]],
        [{ kind: 'cancelled' }, []],
      ] as const) {
        const { command, asked } = curvesDeps(
          { 'document.curvesNotice': { kind: 'counted', fields: 0, tags: 0 }, 'document.convertTextToCurves': answered },
          (id) => (id === 'dialog.text-to-curves' ? { confirmed: true } : undefined),
        );
        await command.run(CONTEXT);
        expect(asked.slice(1)).toStrictEqual(spoken);
      }
    });

    it('says the converter is not here BEFORE asking anything, where the notice cannot be counted', async () => {
      const { command, sent, asked } = curvesDeps({ 'document.curvesNotice': { kind: 'unavailable' } }, () => ({ confirmed: true }));
      await command.run(CONTEXT);
      expect(asked).toStrictEqual([{ id: 'dialog.save-problem', props: { outcome: 'curves-unavailable' } }]);
      expect(namedWorkSetAside(sent)).toStrictEqual([{ id: 'document.curvesNotice', params: { docId: DOC } }]);
    });

    it('is placed on the ribbon’s Tools section beside PDF/A, in the Convert group', () => {
      const { command } = curvesDeps({}, () => undefined);
      const pdfa = exportPdfaCommand({
        track: UNTRACKED,
        settleMarks: NOTHING_MARKED,
        recogniseFirst: NOTHING_RECOGNISED,
        client: recording({}).client,
        toast: () => undefined,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: () => Promise.resolve(undefined),
      });
      const [placed] = command.placements;
      const [beside] = pdfa.placements;
      expect(placed).toMatchObject({ surface: 'ribbon', section: 'tools', group: beside && 'group' in beside ? beside.group : null });
      expect(placed && 'order' in placed && beside && 'order' in beside ? placed.order - beside.order : null).toBe(1);
    });
  });

  describe('close other tabs (§7, the tab menu)', () => {
    const OTHER = asDocId('doc-2');
    const THIRD = asDocId('doc-3');
    const tab = (docId: DocId, name: string) => ({ docId, name, version: asDocVersion(1), byteLength: 1 });
    const TABS = [tab(DOC, 'a.pdf'), tab(OTHER, 'b.pdf'), tab(THIRD, 'c.pdf')];

    it('closes every open document BUT the one it was opened on, through the one close path, in one call', async () => {
      const closed: (readonly string[])[] = [];
      await closeOthersCommand({
        close: (docIds) => {
          closed.push(docIds);
          return Promise.resolve(true);
        },
      }).run({ ...CONTEXT, docId: OTHER, openDocuments: TABS });

      // THE RIGHT-CLICKED TAB IS KEPT, not the one on show: `CONTEXT.docId` is DOC, and a command
      // that kept the focused document would close OTHER here.
      expect(closed).toStrictEqual([[DOC, THIRD]]);
    });

    it('CONTROL: is hidden where nothing else is open, and shown where something is', () => {
      const command = closeOthersCommand({ close: () => Promise.resolve(true) });
      expect(command.when?.({ ...CONTEXT, openDocuments: [tab(DOC, 'a.pdf')] })).toBe(false);
      expect(command.when?.({ ...CONTEXT, openDocuments: TABS })).toBe(true);
    });

    /** The command with what it asked Side by Side to show recorded. */
    function sideBySide(focused: DocId | undefined) {
      const shown: (readonly [DocId, DocId])[] = [];
      return {
        shown,
        command: openSideBySideCommand({
          focused: () => focused,
          show: (left, right) => shown.push([left, right]),
        }),
      };
    }

    it('open side by side shows the document on show on the LEFT and the RIGHT-CLICKED one on the right', async () => {
      const { command, shown } = sideBySide(DOC);
      await command.run({ ...CONTEXT, docId: OTHER, openDocuments: TABS });
      // `CONTEXT.docId` is rewritten to OTHER by the tab menu while DOC stays focused, so a
      // command reading the focused document from the context would put OTHER on both sides.
      expect(shown).toStrictEqual([[DOC, OTHER]]);
    });

    it('CONTROL: it is hidden on the tab already on show, and shows nothing if run there', async () => {
      // Both halves, for the reason every `when` case here carries: a predicate that hid the item
      // while `run` still acted would be caught by nothing else — and the effect it would have is
      // the focused document on both sides, which looks like the command working.
      const { command, shown } = sideBySide(DOC);
      expect(command.when?.({ ...CONTEXT, docId: DOC, openDocuments: TABS })).toBe(false);
      expect(command.when?.({ ...CONTEXT, docId: OTHER, openDocuments: TABS })).toBe(true);
      await command.run({ ...CONTEXT, docId: DOC, openDocuments: TABS });
      expect(shown).toStrictEqual([]);
    });

    it('sits THIRD in the tab menu, after close and close others', () => {
      expect(sideBySide(DOC).command.placements).toStrictEqual([
        { surface: 'context-menu', context: 'tab', order: 30 },
      ]);
    });
  });

  describe('save a smaller copy (ADR-0087, ADR-0298)', () => {
    const MEASURED = { kind: 'measured', version: asDocVersion(7), before: 200_000, after: 120_000, step: 2, fits: true } as const;
    const HIGH = { kind: 'setting', setting: 'high' } as const;
    const smallerSettings = (): SettingsStore => new SettingsStore(new SettingsRegistry(ALL_SETTINGS));
    let settings = smallerSettings();

    /**
     * Runs the command answering the dialog from `answers` in turn, recording every ask and every
     * tracked task — `cancelled` aborts each task's signal as it starts, the reader's cancel.
     */
    async function running(
      answered: Record<string, unknown>,
      answers: unknown[],
      cancelled = false,
    ): Promise<{
      sent: { id: string; params: unknown }[];
      asked: { id: string; props: unknown }[];
      tasks: string[];
    }> {
      const { client, sent } = recording(answered);
      const asked: { id: string; props: unknown }[] = [];
      const tasks: string[] = [];
      await optimizeCommand({
        settleMarks: NOTHING_MARKED,
        settings,
        client,
        stamp,
        signatures,
        onApplied: () => undefined,
        toast: () => undefined,
        ask: (id, props) => {
          asked.push({ id, props });
          return Promise.resolve(id === 'dialog.optimize' ? answers.shift() : undefined);
        },
        track: (label, total) => {
          tasks.push(`start:${label}:${String(total)}`);
          const controller = new AbortController();
          if (cancelled) controller.abort();
          return {
            signal: controller.signal,
            step: (done) => tasks.push(`step:${String(done)}`),
            end: () => tasks.push('end'),
          };
        },
      }).run(CONTEXT);
      return { sent, asked, tasks };
    }

    beforeEach(() => {
      settings = smallerSettings();
    });

    const MEDIUM = { kind: 'setting', setting: 'medium' } as const;
    const TWO_MB = 2 * 1024 * 1024;

    it('SHOWS the check as a running task, and ends it', async () => {
      const { tasks } = await running({ 'document.optimizeMeasure': MEASURED }, [{ kind: 'measure', target: HIGH }, undefined]);
      expect(tasks).toStrictEqual(['start:task.optimize-checking:1', 'step:1', 'end']);
    });

    it('a CANCELLED check opens the dialog again for nothing, and saves nothing', async () => {
      const { asked, sent } = await running({ 'document.optimizeMeasure': MEASURED }, [{ kind: 'measure', target: HIGH }], true);
      expect(asked).toHaveLength(1);
      expect(sent.map((each) => each.id)).toStrictEqual(['document.optimizeMeasure']);
    });

    it('measures the setting chosen, shows the sizes, and saves THE STEP AND VERSION MEASURED', async () => {
      const { sent, asked } = await running(
        { 'document.optimizeMeasure': MEASURED, 'document.optimize': { kind: 'copied', bytes: 120_000, before: 200_000, written: WRITTEN } },
        [{ kind: 'measure', target: MEDIUM }, { kind: 'save' }],
      );

      expect(asked).toStrictEqual([
        { id: 'dialog.optimize', props: { target: HIGH, size: TWO_MB, measured: null } },
        { id: 'dialog.optimize', props: { target: MEDIUM, size: TWO_MB, measured: { before: 200_000, after: 120_000, fits: true } } },
      ]);
      // THE VERSION IS THE MEASUREMENT'S, 7, and not the context's 1: it is what makes a save of
      // an edited document answer `changed` rather than write sizes nobody was shown. THE STEP IS THE MEASUREMENT'S, 2,
      // so the copy written is the copy measured (ADR-0298 Decision 4).
      expect(sent).toStrictEqual([
        { id: 'document.optimizeMeasure', params: { docId: DOC, target: MEDIUM } },
        { id: 'document.optimize', params: { docId: DOC, step: 2, version: asDocVersion(7) } },
      ]);
    });

    it('a SIZE is measured as typed, KEPT for next time, and its found step is the one saved', async () => {
      const asked = { kind: 'size', bytes: 150_000 } as const;
      const found = { ...MEASURED, step: 3, after: 140_000 } as const;
      const { sent, asked: shown } = await running(
        { 'document.optimizeMeasure': found, 'document.optimize': { kind: 'copied', bytes: 140_000, before: 200_000, written: WRITTEN } },
        [{ kind: 'measure', target: asked }, { kind: 'save' }],
      );
      expect(settings.get('saving.smaller-copy-size')).toBe(150_000);
      expect(shown.at(-1)).toStrictEqual({
        id: 'dialog.optimize',
        props: { target: asked, size: 150_000, measured: { before: 200_000, after: 140_000, fits: true } },
      });
      expect(sent).toStrictEqual([
        { id: 'document.optimizeMeasure', params: { docId: DOC, target: asked } },
        { id: 'document.optimize', params: { docId: DOC, step: 3, version: asDocVersion(7) } },
      ]);
    });

    it('CONTROL: a named setting leaves the size kept as it was', async () => {
      await running({ 'document.optimizeMeasure': MEASURED }, [{ kind: 'measure', target: MEDIUM }, undefined]);
      expect(settings.get('saving.smaller-copy-size')).toBe(TWO_MB);
    });

    it('a SAVE with no measurement on show sends nothing and asks again', async () => {
      const { sent, asked } = await running({}, [{ kind: 'save' }, undefined]);
      expect(sent).toStrictEqual([]);
      expect(asked).toHaveLength(2);
    });

    it('CONTROL: a dismissed dialog sends nothing at all', async () => {
      const { sent } = await running({}, [undefined]);
      expect(sent).toStrictEqual([]);
    });

    it('says so for no library, an unreadable document, a document that moved, and a refused destination', async () => {
      for (const [answered, outcome] of [
        [{ 'document.optimizeMeasure': { kind: 'unavailable' } }, 'optimize-unavailable'],
        [{ 'document.optimizeMeasure': { kind: 'unreadable' } }, 'optimize-unreadable'],
        [{ 'document.optimizeMeasure': MEASURED, 'document.optimize': { kind: 'changed' } }, 'optimize-changed'],
        [{ 'document.optimizeMeasure': MEASURED, 'document.optimize': { kind: 'refused', openElsewhere: 1 } }, 'contested'],
      ] as const) {
        const { asked } = await running(answered, [{ kind: 'measure', target: HIGH }, { kind: 'save' }]);
        expect(asked.at(-1), outcome).toStrictEqual({ id: 'dialog.save-problem', props: { outcome } });
      }
    });

    it('shows main’s own sizes again when it answers not-smaller, and writes nothing', async () => {
      const { asked } = await running(
        { 'document.optimizeMeasure': MEASURED, 'document.optimize': { kind: 'not-smaller', before: 200_000, after: 210_000 } },
        [{ kind: 'measure', target: { kind: 'setting', setting: 'low' } }, { kind: 'save' }, undefined],
      );
      expect(asked.at(-1)).toStrictEqual({
        id: 'dialog.optimize',
        props: { target: { kind: 'setting', setting: 'low' }, size: TWO_MB, measured: { before: 200_000, after: 210_000, fits: true } },
      });
    });
  });

  describe('email (ADR-0080)', () => {
    it('dispatches the document and asks nothing when the sheet opened', async () => {
      const { client, sent } = recording({ 'document.email': { kind: 'offered' } });
      const asked: unknown[] = [];

      await emailCommand({
        settleMarks: NOTHING_MARKED,
        client,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id, props) => {
          asked.push({ id, props });
          return Promise.resolve(undefined);
        },
      }).run(CONTEXT);

      expect(sent).toStrictEqual([{ id: 'document.email', params: { docId: DOC } }]);
      expect(asked).toStrictEqual([]);
    });

    it('says so for a platform with no sheet and for a step that refused', async () => {
      for (const [answered, spoken] of [
        [{ kind: 'unavailable' }, 'email-unavailable'],
        [{ kind: 'failed' }, 'email-failed'],
      ] as const) {
        const { client } = recording({ 'document.email': answered });
        const asked: unknown[] = [];

        await emailCommand({
        settleMarks: NOTHING_MARKED,
          client,
          stamp,
          signatures,
          onApplied: () => undefined,
          ask: (id, props) => {
            asked.push({ id, props });
            return Promise.resolve(undefined);
          },
        }).run(CONTEXT);

        expect(asked).toStrictEqual([{ id: 'dialog.save-problem', props: { outcome: spoken } }]);
      }
    });
  });

  describe('print (ADR-0074)', () => {
    /** The shipped settings, so the print quality is read through the registry as the application reads it. */
    const printSettings = (): SettingsStore => new SettingsStore(new SettingsRegistry(ALL_SETTINGS));

    it('asks the resolution and dispatches exactly the one chosen, for each of the three', async () => {
      for (const dpi of [150, 300, 600] as const) {
        const { client, sent } = recording({ 'document.print': { kind: 'printed', pages: 2 } });
        const asked: unknown[] = [];

        await printCommand({
          settleMarks: NOTHING_MARKED,
          client,
          toast: () => undefined,
          stamp,
          signatures,
          settings: printSettings(),
          onApplied: () => undefined,
          ask: (id, props) => {
            asked.push({ id, props });
            return Promise.resolve({ dpi, pages: CHOSEN });
          },
        }).run(CONTEXT);

        // THE DIALOG STARTS ON STANDARD, the setting's default.
        expect(asked).toStrictEqual([{ id: 'dialog.print', props: { dpi: 300, pageCount: 10 } }]);
        // AND THE PAGES CHOSEN THERE are where the system dialog starts (ADR-0161).
        expect(sent).toStrictEqual([{ id: 'document.print', params: { docId: DOC, dpi, pages: CHOSEN_SET } }]);
      }
    });

    it('the dialog STARTS ON the quality Settings › Rendering chose', async () => {
      for (const [quality, dpi] of [
        ['draft', 150],
        ['high', 600],
      ] as const) {
        const settings = printSettings();
        settings.set('rendering.print-quality', quality);
        const asked: unknown[] = [];
        await printCommand({
          settleMarks: NOTHING_MARKED,
          client: recording().client,
          toast: () => undefined,
          stamp,
          signatures,
          settings,
          onApplied: () => undefined,
          ask: (id, props) => {
            asked.push({ id, props });
            return Promise.resolve(undefined);
          },
        }).run(CONTEXT);
        expect(asked).toStrictEqual([{ id: 'dialog.print', props: { dpi, pageCount: 10 } }]);
      }
    });

    it('CONTROL: a DISMISSED resolution dialog prints nothing', async () => {
      const { client, sent } = recording();

      await printCommand({
          settleMarks: NOTHING_MARKED,
        client,
        toast: () => undefined,
        onApplied: () => undefined,
        ask: () => Promise.resolve(undefined),
        stamp,
        signatures,
        settings: printSettings(),
      }).run(CONTEXT);

      expect(sent).toStrictEqual([]);
    });

    it('says so for a platform with no print dialog and for a printer that refused, and nothing for a dismissed one', async () => {
      // THE WHOLE LIST (audit PPPPPPP-5): the print dialog, then the problem or nothing, and no dialog between them.
      const asked = { id: 'dialog.print', props: { dpi: 300, pageCount: 10 } } as const;
      for (const [answered, spokenAll] of [
        [{ kind: 'unavailable' }, [asked, { id: 'dialog.save-problem', props: { outcome: 'print-unavailable' } }]],
        [{ kind: 'failed' }, [asked, { id: 'dialog.save-problem', props: { outcome: 'print-failed' } }]],
        [{ kind: 'cancelled' }, [asked]],
      ] as const) {
        const { client } = recording({ 'document.print': answered });
        const spoken: unknown[] = [];

        await printCommand({
          settleMarks: NOTHING_MARKED,
          client,
          toast: () => undefined,
          stamp,
          signatures,
          settings: printSettings(),
          onApplied: () => undefined,
          ask: (id, props) => {
            spoken.push({ id, props });
            return Promise.resolve(id === 'dialog.print' ? { dpi: 300, pages: CHOSEN } : undefined);
          },
        }).run(CONTEXT);

        expect(spoken).toStrictEqual(spokenAll);
      }
    });

    it('a PRINTED job is confirmed, and a dismissed system dialog confirms nothing', async () => {
      for (const [answered, expected] of [
        [{ kind: 'printed', pages: 2 }, [TOAST_SENT_TO_PRINTER]],
        [{ kind: 'cancelled' }, []],
      ] as const) {
        const said: unknown[] = [];
        await printCommand({
          settleMarks: NOTHING_MARKED,
          client: recording({ 'document.print': answered }).client,
          toast: (_kind, message) => said.push(message),
          stamp,
          signatures,
          settings: printSettings(),
          onApplied: () => undefined,
          ask: () => Promise.resolve({ dpi: 300, pages: CHOSEN }),
        }).run(CONTEXT);
        expect(said).toStrictEqual(expected);
      }
    });
  });

  describe('export tables to Excel — the review grid, a page at a time', () => {
    /** One cell per page, whose text names the page, so a grid opened on the wrong page is visible. */
    const tablesOf = (page: number): unknown => [{ rows: [[{ text: `on ${String(page)}`, clipped: false }]] }];

    /** A client answering each page's tables at the version `versionAt` gives it, and the export with `exported`. */
    function reviewing(
      exported: unknown,
      versionAt: (page: number) => number = () => 5,
    ): { readonly client: ContractClient; readonly sent: { id: string; params: unknown }[] } {
      const sent: { id: string; params: unknown }[] = [];
      const client = clientOver((id, params) => {
        sent.push({ id, params });
        if (id === 'document.pageTables') {
          const { page } = params as { page: number };
          return Promise.resolve(
            ok({ version: asDocVersion(versionAt(page)), pageCount: 10, tables: tablesOf(page), truncated: false }),
          );
        }
        return Promise.resolve(ok(exported));
      });
      return { client, sent };
    }

    it('opens on the page ON SHOW, moves when asked, and sends every page’s edits with the version read', async () => {
      const { client, sent } = reviewing({ kind: 'copied', bytes: 9, written: WRITTEN, tablesLeftOut: 0 });
      const asked: { id: string; props: unknown }[] = [];
      // THE PAGE ROW AS LEFT on page 4 rides the move, and the export's pages are the ones it parsed to (ADR-0161).
      const left = { every: false, text: '3, 5-7' };
      const answers = [
        {
          kind: 'page',
          to: 4,
          layout: 'one-sheet',
          engine: 'automatic',
          edits: [{ table: 0, row: 0, column: 0, text: 'A' }],
          range: left,
        },
        {
          kind: 'export',
          layout: 'one-sheet',
          engine: 'automatic',
          edits: [{ table: 0, row: 0, column: 0, text: 'B' }],
          pages: CHOSEN,
        },
      ];

      await exportExcelCommand({
        settleMarks: NOTHING_MARKED,
        client,
        toast: () => undefined,
        ...NO_SCANS,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id, props) => {
          asked.push({ id, props });
          return Promise.resolve(answers.shift());
        },
      }).run(CONTEXT);

      expect(asked).toStrictEqual([
        {
          id: 'dialog.export-excel',
          props: {
            index: 3,
            page: 4,
            pageCount: 10,
            tables: tablesOf(3),
            truncated: false,
            layout: 'sheet-per-page',
            engines: ['automatic'],
            engine: 'automatic',
            edits: [],
            range: { every: true, text: '' },
          },
        },
        {
          id: 'dialog.export-excel',
          props: {
            index: 4,
            page: 5,
            pageCount: 10,
            tables: tablesOf(4),
            truncated: false,
            layout: 'one-sheet',
            engines: ['automatic'],
            engine: 'automatic',
            edits: [],
            range: left,
          },
        },
      ]);
      expect(namedWorkSetAside(sent)).toStrictEqual([
        { id: 'document.pageTables', params: { docId: DOC, page: 3 } },
        { id: 'document.pageTables', params: { docId: DOC, page: 4 } },
        {
          id: 'document.exportExcel',
          params: {
            docId: DOC,
            layout: 'one-sheet',
            engine: 'automatic',
            version: asDocVersion(5),
            pages: CHOSEN_SET,
            edits: [
              { page: 3, table: 0, row: 0, column: 0, text: 'A' },
              { page: 4, table: 0, row: 0, column: 0, text: 'B' },
            ],
          },
        },
      ]);
    });

    it('opens a page AGAIN with the edits typed on it before', async () => {
      const { client } = reviewing({ kind: 'copied', bytes: 9, written: WRITTEN, tablesLeftOut: 0 });
      const opened: unknown[] = [];
      const typed = [{ table: 0, row: 0, column: 0, text: 'A' }];
      const every = { every: true, text: '' };
      const answers = [
        { kind: 'page', to: 4, layout: 'sheet-per-page', engine: 'automatic', edits: typed, range: every },
        { kind: 'page', to: 3, layout: 'sheet-per-page', engine: 'automatic', edits: [], range: every },
        { kind: 'export', layout: 'sheet-per-page', engine: 'automatic', edits: typed, pages: CHOSEN },
      ];

      await exportExcelCommand({
        settleMarks: NOTHING_MARKED,
        client,
        toast: () => undefined,
        ...NO_SCANS,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (_id, props) => {
          opened.push((props as { edits: unknown }).edits);
          return Promise.resolve(answers.shift());
        },
      }).run(CONTEXT);

      expect(opened).toStrictEqual([[], [], typed]);
    });

    it('stops with REVIEW-CHANGED, exporting nothing, when a page is read at another version', async () => {
      const { client, sent } = reviewing({ kind: 'copied', bytes: 9, written: WRITTEN, tablesLeftOut: 0 }, (page) => (page === 3 ? 5 : 6));
      const spoken: unknown[] = [];

      await exportExcelCommand({
        settleMarks: NOTHING_MARKED,
        client,
        toast: () => undefined,
        ...NO_SCANS,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id, props) => {
          spoken.push({ id, props });
          return Promise.resolve(
            id === 'dialog.export-excel'
              ? { kind: 'page', to: 4, layout: 'sheet-per-page', engine: 'automatic', edits: [], range: { every: true, text: '' } }
              : undefined,
          );
        },
      }).run(CONTEXT);

      expect(sent.map((each) => each.id)).toStrictEqual(['document.pageTables', 'document.pageTables']);
      expect(spoken.at(-1)).toStrictEqual({ id: 'dialog.save-problem', props: { outcome: 'review-changed' } });
    });

    it('CONTROL: a DISMISSED grid exports nothing', async () => {
      const { client, sent } = reviewing({ kind: 'copied', bytes: 9, written: WRITTEN, tablesLeftOut: 0 });

      await exportExcelCommand({
        settleMarks: NOTHING_MARKED,
        client,
        toast: () => undefined,
        ...NO_SCANS,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: () => Promise.resolve(undefined),
      }).run(CONTEXT);

      expect(sent.map((each) => each.id)).toStrictEqual(['document.pageTables']);
    });

    it('says what went wrong for no table, pictures with no text, and a document that changed', async () => {
      for (const [exported, outcome] of [
        [{ kind: 'no-tables', picturePages: 0 }, 'no-tables'],
        [{ kind: 'no-tables', picturePages: 2 }, 'no-tables-no-text'],
        [{ kind: 'changed' }, 'review-changed'],
      ] as const) {
        const { client } = reviewing(exported);
        const spoken: unknown[] = [];

        await exportExcelCommand({
        settleMarks: NOTHING_MARKED,
          client,
          toast: () => undefined,
          ...NO_SCANS,
          stamp,
          signatures,
          onApplied: () => undefined,
          ask: (id, props) => {
            spoken.push({ id, props });
            return Promise.resolve(
              id === 'dialog.export-excel'
                ? { kind: 'export', layout: 'one-sheet', engine: 'automatic', edits: [], pages: CHOSEN }
                : undefined,
            );
          },
        }).run(CONTEXT);

        expect(spoken.at(-1)).toStrictEqual({ id: 'dialog.save-problem', props: { outcome } });
      }
    });

    it('sends the SERVICE the person chose and no edits, and shows a page the service refused', async () => {
      // THE UI HALF of ADR-0086's wired pair: the dialog offers `automatic` and the readers `scanReaders` answers, the
      // choice crosses as `engine`, and the grid's edits — MuPDF's tables' — do not cross with it.
      const { client, sent } = reviewing({
        kind: 'service-refused',
        engine: 'claude',
        page: 6,
        reason: 'rejected',
        detail: 'Claude said no.',
      });
      const spoken: { id: string; props: unknown }[] = [];

      await exportExcelCommand({
        settleMarks: NOTHING_MARKED,
        client,
        toast: () => undefined,
        scanReaders: () => Promise.resolve(['claude'] as const),
        readScans: () => Promise.resolve(undefined),
        track: UNTRACKED,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id, props) => {
          spoken.push({ id, props });
          return Promise.resolve(
            id === 'dialog.export-excel'
              ? {
                  kind: 'export',
                  layout: 'sheet-per-page',
                  engine: 'claude',
                  edits: [{ table: 0, row: 0, column: 0, text: 'Z' }],
                  pages: CHOSEN,
                }
              : undefined,
          );
        },
      }).run(CONTEXT);

      expect((spoken[0]?.props as { engines: unknown }).engines).toStrictEqual(['automatic', 'claude']);
      expect(namedWorkSetAside(sent).at(-1)).toStrictEqual({
        id: 'document.exportExcel',
        params: {
          docId: DOC,
          layout: 'sheet-per-page',
          engine: 'claude',
          version: asDocVersion(5),
          pages: CHOSEN_SET,
          edits: [],
        },
      });
      // PAGE 6 ZERO-BASED IS THE SEVENTH a person reads.
      expect(spoken.at(-1)).toStrictEqual({
        id: 'dialog.service-refused',
        props: { page: 7, reason: 'rejected', detail: 'Claude said no.' },
      });
    });
  });

  it('Excel read by a SERVICE: shown from main’s first running under the export’s own name, stepped, stoppable, and always ended (ADR-0234)', async () => {
    vi.useFakeTimers();
    try {
      const steps: number[] = [];
      const totals: number[] = [];
      const stopping: unknown[] = [];
      let ended = 0;
      const controller = new AbortController();
      const cancelled: unknown[] = [];
      const exported: { work?: string }[] = [];
      // MAIN HAS NOT BEGUN until the file is chosen: idle, then running. The notice must wait for the second.
      let begun = false;
      let finish: ((value: unknown) => void) | undefined;
      const exporting = new Promise<unknown>((resolve) => {
        finish = resolve;
      });
      const client = clientOver((id, params) => {
        if (id === 'document.pageTables') {
          return Promise.resolve(ok({ version: asDocVersion(5), pageCount: 10, tables: [], truncated: false }));
        }
        if (id === 'work.progress') {
          return Promise.resolve(ok(begun ? { kind: 'running', done: 2, total: 3, stoppable: true } : { kind: 'idle' }));
        }
        if (id === 'work.cancel') {
          cancelled.push(params);
          return Promise.resolve(ok({ cancelled: true }));
        }
        exported.push(params as { work?: string });
        return exporting.then((value) => ok(value));
      });
      const running = exportExcelCommand({
        settleMarks: NOTHING_MARKED,
        client,
        toast: () => undefined,
        scanReaders: () => Promise.resolve(['claude'] as const),
        readScans: () => Promise.resolve(undefined),
        track: (_label, total, stops) => {
          totals.push(total);
          stopping.push(stops);
          return {
            signal: controller.signal,
            step: (done) => steps.push(done),
            end: () => {
              ended += 1;
            },
          };
        },
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id) =>
          Promise.resolve(
            id === 'dialog.export-excel'
              ? { kind: 'export', layout: 'sheet-per-page', engine: 'claude', edits: [], pages: CHOSEN }
              : undefined,
          ),
      }).run(CONTEXT) as Promise<void>;

      // THE PICKER IS OPEN: main answers idle, and NO notice shows however long it stays open.
      await vi.advanceTimersByTimeAsync(1100);
      expect(totals).toStrictEqual([]);
      // THE FILE IS CHOSEN: main begins, and the next poll shows the notice with main's count and its Cancel.
      begun = true;
      await vi.advanceTimersByTimeAsync(250);
      expect(totals).toStrictEqual([3]);
      expect(stopping).toStrictEqual(['stops-between-parts']);
      expect(steps).toStrictEqual([2]);
      // THE PERSON PRESSES CANCEL: main is told, under the NAME THE EXPORT WAS SENT WITH.
      controller.abort();
      expect(cancelled).toStrictEqual([{ work: exported[0]?.work }]);
      expect(typeof exported[0]?.work).toBe('string');
      finish?.({ kind: 'cancelled' });
      await running;
      expect(ended).toBe(1);
      // AND THE POLL STOPPED with the export: no step arrives after it.
      await vi.advanceTimersByTimeAsync(3000);
      expect(steps).toStrictEqual([2]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('CONTROL: an export answered before main ever says running shows no notice — a moment’s work is not announced', async () => {
    const totals: number[] = [];
    const client = clientOver((id) => {
      if (id === 'document.pageTables') {
        return Promise.resolve(ok({ version: asDocVersion(5), pageCount: 10, tables: [], truncated: false }));
      }
      return Promise.resolve(ok({ kind: 'copied', bytes: 9, written: WRITTEN, tablesLeftOut: 0 }));
    });
    await exportExcelCommand({
      settleMarks: NOTHING_MARKED,
      client,
      toast: () => undefined,
      ...NO_SCANS,
      track: (_label, total) => {
        totals.push(total);
        return UNTRACKED(_label, total);
      },
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: (id) =>
        Promise.resolve(
          id === 'dialog.export-excel'
            ? { kind: 'export', layout: 'sheet-per-page', engine: 'automatic', edits: [], pages: CHOSEN }
            : undefined,
        ),
    }).run(CONTEXT);
    expect(totals).toStrictEqual([]);
  });

  describe('Excel from a printed scan (ADR-0202)', () => {
    const tableOf = (page: number) =>
      page === 3
        ? [{ rows: [[{ text: 'Part', clipped: false }]] }]
        : [];

    function run(options: { readonly walked?: RecognisedWalk | undefined; readonly choose?: unknown }): {
      readonly sent: { id: string; params: unknown }[];
      readonly walks: { pages: readonly number[]; reader: ScanReader }[];
      readonly asked: { id: string; props: unknown }[];
      readonly said: MessageKey[];
      readonly done: Promise<void>;
    } {
      const sent: { id: string; params: unknown }[] = [];
      const walks: { pages: readonly number[]; reader: ScanReader }[] = [];
      const asked: { id: string; props: unknown }[] = [];
      const said: MessageKey[] = [];
      let reads = 0;
      const client = clientOver((id, params) => {
        sent.push({ id, params });
        if (id === 'document.pageTables') {
          reads += 1;
          const { page } = params as { page: number };
          // THE DOCUMENT MOVES WHEN THE WALK WRITES: the first read (the dialog's) is version 5, the one after the walk 8.
          return Promise.resolve(ok({ version: asDocVersion(reads === 1 ? 5 : 8), pageCount: 10, tables: tableOf(page), truncated: false }));
        }
        return Promise.resolve(ok({ kind: 'copied', bytes: 9, written: WRITTEN, tablesLeftOut: 0 }));
      });
      const done = exportExcelCommand({
        settleMarks: NOTHING_MARKED,
        client,
        toast: (_kind, message) => said.push(message),
        scanReaders: () => Promise.resolve(['built-in'] as const),
        track: UNTRACKED,
        readScans: (_docId, pages, reader) => {
          walks.push({ pages, reader });
          return Promise.resolve('walked' in options ? options.walked : { recognised: 2, skipped: 0, stopped: false });
        },
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id, props) => {
          asked.push({ id, props });
          return Promise.resolve(
            id === 'dialog.export-excel'
              ? (options.choose ?? { kind: 'export', layout: 'sheet-per-page', engine: 'built-in', edits: [], pages: CHOSEN })
              : undefined,
          );
        },
      }).run(CONTEXT) as Promise<void>;
      return { sent, walks, asked, said, done };
    }

    it('offers the printed scan beside the PDF’s own text, reads the chosen pages on this computer, THEN exports with the PDF’s own engine at the NEW version', async () => {
      const t = run({});
      await t.done;
      expect((t.asked[0]?.props as { engines: unknown }).engines).toStrictEqual(['automatic', 'built-in']);
      expect(t.walks).toStrictEqual([{ pages: CHOSEN, reader: 'built-in' }]);
      // THE CHANNEL HAS NO `built-in`: it is asked for `automatic`, at the version the walk made (8), and with no edits.
      expect(namedWorkSetAside(t.sent).at(-1)).toStrictEqual({
        id: 'document.exportExcel',
        params: { docId: DOC, layout: 'sheet-per-page', engine: 'automatic', version: asDocVersion(8), pages: CHOSEN_SET, edits: [] },
      });
      // WHAT WAS READ is said once, after the export.
      expect(t.asked.map((each) => each.id)).toStrictEqual(['dialog.export-excel', 'dialog.ocr-outcome']);
    });

    it('a walk the person STOPPED writes NO file, and says what was read', async () => {
      const t = run({ walked: { recognised: 1, skipped: 0, stopped: true } });
      await t.done;
      expect(t.sent.some((call) => call.id === 'document.exportExcel')).toBe(false);
      expect(t.asked.map((each) => each.id)).toStrictEqual(['dialog.export-excel', 'dialog.ocr-outcome']);
    });

    it('a reader that CANNOT RUN now is said, and nothing is exported', async () => {
      const t = run({ walked: undefined });
      await t.done;
      expect(t.sent.some((call) => call.id === 'document.exportExcel')).toBe(false);
      expect(t.said).toStrictEqual([SCAN_READERS_NONE]);
    });

    it('CONTROL: the PDF’s own text reads nothing first, whatever readers the machine has', async () => {
      const t = run({ choose: { kind: 'export', layout: 'sheet-per-page', engine: 'automatic', edits: [], pages: CHOSEN } });
      await t.done;
      expect(t.walks).toStrictEqual([]);
      expect(t.sent.at(-1)).toMatchObject({ params: { engine: 'automatic', version: asDocVersion(5) } });
    });
  });

  it('CONTROL: a DISMISSED Word export dialog dispatches nothing', async () => {
    const { client, sent } = recording();

    await exportWordCommand({
      settleMarks: NOTHING_MARKED,
      recogniseFirst: NOTHING_RECOGNISED,
      ...NO_SCANS,
      client,
      toast: () => undefined,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: () => Promise.resolve(undefined),
    }).run(CONTEXT);

    expect(sent).toStrictEqual([]);
  });

  describe('a handwritten or scanned document (ADR-0202)', () => {
    /** The command over a recording client, a reader list, and a walk that answers `walked` and records what it was asked. */
    function scanning(
      options: {
        readonly readers?: readonly ScanReader[];
        readonly walked?: RecognisedWalk | undefined;
        readonly answer?: unknown;
      } = {},
    ): {
      readonly run: () => Promise<void>;
      readonly sent: { id: string; params: unknown }[];
      readonly walks: { docId: DocId; pages: readonly number[]; reader: ScanReader }[];
      readonly asked: { id: string; props: unknown }[];
      readonly said: MessageKey[];
      readonly plain: { count: number };
    } {
      const { client, sent } = recording({ 'document.exportWord': { kind: 'copied', bytes: 9, written: WRITTEN } });
      const walks: { docId: DocId; pages: readonly number[]; reader: ScanReader }[] = [];
      const asked: { id: string; props: unknown }[] = [];
      const said: MessageKey[] = [];
      const plain = { count: 0 };
      const answer = options.answer ?? { mode: 'text', pages: CHOSEN, reading: 'claude' };
      return {
        sent,
        walks,
        asked,
        said,
        plain,
        run: async (): Promise<void> => {
          await exportWordCommand({ track: UNTRACKED,
            settleMarks: NOTHING_MARKED,
            recogniseFirst: () => {
              plain.count += 1;
              return Promise.resolve(undefined);
            },
            scanReaders: () => Promise.resolve(options.readers ?? ['built-in', 'claude']),
            readScans: (docId, pages, reader) => {
              walks.push({ docId, pages, reader });
              return Promise.resolve('walked' in options ? options.walked : { recognised: 3, skipped: 0, stopped: false });
            },
            client,
            toast: (_kind, message) => said.push(message),
            stamp,
            signatures,
            onApplied: () => undefined,
            ask: (id, props) => {
              asked.push({ id, props });
              return Promise.resolve(id === 'dialog.export-word' ? answer : undefined);
            },
          }).run(CONTEXT);
        },
      };
    }

    it('OFFERS THE READERS THIS MACHINE HAS to the dialog, asked when the command runs', async () => {
      const t = scanning({ readers: ['claude'] });
      await t.run();
      expect(t.asked[0]).toStrictEqual({ id: 'dialog.export-word', props: { pageCount: 10, readers: ['claude'] } });
    });

    it('READS THE CHOSEN PAGES with the chosen reader, THEN exports them as words only — and the typed-text recognising is not run', async () => {
      const t = scanning();
      await t.run();
      expect(t.walks).toStrictEqual([{ docId: DOC, pages: CHOSEN, reader: 'claude' }]);
      expect(namedWorkSetAside(t.sent)).toStrictEqual([{ id: 'document.exportWord', params: { docId: DOC, mode: 'text', pages: CHOSEN_SET } }]);
      expect(t.plain.count).toBe(0);
      // WHAT THE READING DID is said once, after the export, as the recognise-first export says it.
      expect(t.asked.map((each) => each.id)).toStrictEqual(['dialog.export-word', 'dialog.ocr-outcome']);
    });

    it('CONTROL: a typed document is read by NO reader and goes through the setting’s recognising, as before', async () => {
      const t = scanning({ answer: { mode: 'rich', pages: CHOSEN, reading: 'typed' } });
      await t.run();
      expect(t.walks).toStrictEqual([]);
      expect(t.plain.count).toBe(1);
      expect(namedWorkSetAside(t.sent)).toStrictEqual([{ id: 'document.exportWord', params: { docId: DOC, mode: 'rich', pages: CHOSEN_SET } }]);
    });

    it('a walk the person STOPPED writes NO file and says what was read', async () => {
      const t = scanning({ walked: { recognised: 1, skipped: 0, stopped: true } });
      await t.run();
      expect(t.sent).toStrictEqual([]);
      expect(t.asked.map((each) => each.id)).toStrictEqual(['dialog.export-word', 'dialog.ocr-outcome']);
    });

    it('a reader that CANNOT RUN now (its models or key went away) is said, and nothing is read or written', async () => {
      const t = scanning({ walked: undefined });
      await t.run();
      expect(t.sent).toStrictEqual([]);
      expect(t.said).toStrictEqual([SCAN_READERS_NONE]);
    });
  });

  it('export text WITH LAYOUT dispatches the same channel with the layout mode', async () => {
    // The UI half of the layout export's wired pair. The two commands differ in
    // exactly this field, so a layout command that sent `plain` — or omitted the
    // mode — would pass every other case in this file and read MuPDF's text.
    const { client, sent } = recording({ 'document.exportText': { kind: 'copied', bytes: 12, written: WRITTEN } });
    const asked: unknown[] = [];

    await exportLayoutTextCommand({ track: UNTRACKED,
      settleMarks: NOTHING_MARKED,
      recogniseFirst: NOTHING_RECOGNISED,
      client,
      toast: () => undefined,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: (id, props) => {
        asked.push({ id, props });
        return Promise.resolve(id === 'dialog.export-layout-text' ? { pages: CHOSEN } : undefined);
      },
    }).run(CONTEXT);

    // ITS OWN DIALOG, titled for the layout export, over the same body as plain text's.
    expect(asked).toStrictEqual([{ id: 'dialog.export-layout-text', props: { pageCount: 10 } }]);
    expect(namedWorkSetAside(sent)).toStrictEqual([{ id: 'document.exportText', params: { docId: DOC, mode: 'layout', pages: CHOSEN_SET } }]);
  });

  it('a layout export with NO CONVERTER, and one that FAILED, each say so through the save problem dialog', async () => {
    for (const [kind, outcome] of [
      ['unavailable', 'layout-unavailable'],
      ['failed', 'layout-failed'],
    ] as const) {
      const { client } = recording({ 'document.exportText': { kind } });
      const spoken: unknown[] = [];

      await exportLayoutTextCommand({ track: UNTRACKED,
      settleMarks: NOTHING_MARKED,
      recogniseFirst: NOTHING_RECOGNISED,
        client,
        toast: () => undefined,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id, props) => {
          spoken.push({ id, props });
          return Promise.resolve(id === 'dialog.export-layout-text' ? { pages: CHOSEN } : undefined);
        },
      }).run(CONTEXT);

      expect(spoken).toStrictEqual([
        { id: 'dialog.export-layout-text', props: { pageCount: 10 } },
        { id: 'dialog.save-problem', props: { outcome } },
      ]);
    }
  });

  it('export text reports a contested destination through the save problem dialog', async () => {
    const { client } = recording({ 'document.exportText': { kind: 'refused', openElsewhere: 1 } });
    const spoken: unknown[] = [];

    await exportTextCommand({ track: UNTRACKED,
      settleMarks: NOTHING_MARKED,
      recogniseFirst: NOTHING_RECOGNISED,
      client,
      toast: () => undefined,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: (id, props) => {
        spoken.push({ id, props });
        return Promise.resolve(id === 'dialog.export-text' ? { pages: CHOSEN } : undefined);
      },
    }).run(CONTEXT);

    // THE WHOLE LIST (audit PPPPPPP-5), as the layout case above has it: the pages dialog, then the problem, and nothing else.
    expect(spoken).toStrictEqual([
      { id: 'dialog.export-text', props: { pageCount: 10 } },
      { id: 'dialog.save-problem', props: { outcome: 'contested' } },
    ]);
  });

  describe('recognising the scanned pages first, where the person turned it on (ADR-0118)', () => {
    /** One timeline for the walk, the channels and the dialogs, so a case can assert their ORDER. */
    function timeline(walked: { recognised: number; skipped: number; stopped: boolean } | undefined): {
      readonly deps: Parameters<typeof exportWordCommand>[0];
      readonly events: string[];
      readonly walks: unknown[];
    } {
      const events: string[] = [];
      const walks: unknown[] = [];
      const client = clientOver((id) => {
        events.push(`channel ${id}`);
        return Promise.resolve(ok({ kind: 'copied', bytes: 12, leftOut: [], leftOutMore: 0, otherLeftOut: 0, tagsDropped: false, written: WRITTEN }));
      });
      return {
        deps: {
          client,
          toast: () => undefined,
          stamp,
          signatures,
          onApplied: () => undefined,
          settleMarks: NOTHING_MARKED,
          ask: (id) => {
            events.push(`dialog ${id}`);
            if (id === 'dialog.export-word') return Promise.resolve({ mode: 'rich', pages: CHOSEN, reading: 'typed' });
            if (id === 'dialog.pdfa-level') return Promise.resolve({ level: '2b' });
            return Promise.resolve(
              id === 'dialog.export-text' || id === 'dialog.export-layout-text' ? { pages: CHOSEN } : undefined,
            );
          },
          recogniseFirst: (docId, pageCount) => {
            walks.push({ docId, pageCount });
            events.push('walk');
            return Promise.resolve(walked);
          },
          ...NO_SCANS,
        },
        events,
        walks,
      };
    }

    it.each([
      ['text', exportTextCommand, 'document.exportText', ['dialog dialog.export-text']],
      ['layout text', exportLayoutTextCommand, 'document.exportText', ['dialog dialog.export-layout-text']],
      ['PDF/A', exportPdfaCommand, 'document.exportPdfa', ['dialog dialog.pdfa-level']],
    ] as const)('%s: the walk runs after the export’s own question, over the whole document, and what it recognised is said before the export’s own report', async (_name, build, channel, asked) => {
      const { deps, events, walks } = timeline({ recognised: 2, skipped: 1, stopped: false });

      await build(deps).run(CONTEXT);

      // THE DOCUMENT AND ITS PAGE COUNT, not the page on show: the setting recognises the document the export writes.
      expect(walks).toStrictEqual([{ docId: DOC, pageCount: 10 }]);
      // AFTER THE PAGES DIALOG where there is one (ADR-0161), so a dismissed one recognises nothing.
      expect(events).toStrictEqual([...asked, 'walk', `channel ${channel}`, 'dialog dialog.ocr-outcome']);
    });

    it('text: a DISMISSED pages dialog recognises nothing', async () => {
      const dismissed = timeline({ recognised: 1, skipped: 0, stopped: false });
      await exportTextCommand({ ...dismissed.deps, ask: () => Promise.resolve(undefined) }).run(CONTEXT);
      expect(dismissed.walks).toStrictEqual([]);
    });

    it('Word: AFTER the mode is chosen, so a dismissed mode dialog recognises nothing', async () => {
      const { deps, events } = timeline({ recognised: 1, skipped: 0, stopped: false });
      await exportWordCommand(deps).run(CONTEXT);
      expect(events).toStrictEqual([
        'dialog dialog.export-word',
        'walk',
        'channel document.exportWord',
        'dialog dialog.ocr-outcome',
      ]);

      const dismissed = timeline({ recognised: 1, skipped: 0, stopped: false });
      await exportWordCommand({ ...dismissed.deps, ask: () => Promise.resolve(undefined) }).run(CONTEXT);
      expect(dismissed.walks).toStrictEqual([]);
    });

    it('a walk the person STOPPED writes no file, and says what it did', async () => {
      const { deps, events } = timeline({ recognised: 1, skipped: 0, stopped: true });
      await exportTextCommand(deps).run(CONTEXT);
      expect(events).toStrictEqual(['dialog dialog.export-text', 'walk', 'dialog dialog.ocr-outcome']);
    });

    it('CONTROL: a walk that recognised nothing says nothing, and where none ran the export is as before', async () => {
      const nothing = timeline({ recognised: 0, skipped: 3, stopped: false });
      await exportTextCommand(nothing.deps).run(CONTEXT);
      expect(nothing.events).toStrictEqual(['dialog dialog.export-text', 'walk', 'channel document.exportText']);

      const off = timeline(undefined);
      await exportTextCommand(off.deps).run(CONTEXT);
      expect(off.events).toStrictEqual(['dialog dialog.export-text', 'walk', 'channel document.exportText']);
    });
  });

  it('CONTROL: a DISMISSED export-pages-as-images dialog dispatches nothing', async () => {
    const { client, sent } = recording();

    await exportPageImagesCommand({ track: UNTRACKED,
      settleMarks: NOTHING_MARKED,
      client,
      toast: () => undefined,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: () => Promise.resolve(undefined),
    }).run(CONTEXT);

    expect(sent).toStrictEqual([]);
  });

  it('CONTROL: a DISMISSED extract dialog dispatches nothing', async () => {
    const { client, sent } = recording();

    await extractPagesCommand({
      settleMarks: NOTHING_MARKED,
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      toast: () => undefined,
      ask: () => Promise.resolve(undefined),
    }).run(CONTEXT);

    expect(sent).toStrictEqual([]);
  });

  it('CONTROL: a DISMISSED merge dialog dispatches nothing', async () => {
    const { client, executed } = sourcesClient();

    await mergeDocumentCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      openSource: () => Promise.resolve({ kind: 'none' }),
      ask: () => Promise.resolve(undefined),
    }).run(CONTEXT);

    expect(executed).toStrictEqual([]);
  });

  it('CONTROL: a DISMISSED resize dialog dispatches nothing', async () => {
    const { client, sent } = recording();

    await resizePagesCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: () => Promise.resolve(undefined),
    }).run(CONTEXT);

    expect(sent).toStrictEqual([]);
  });

  it('CONTROL: a DISMISSED transition dialog dispatches nothing', async () => {
    // The gate, asserted per command: the guard is a line in each `run`, so a
    // command written without it passes every case that exercises a neighbour.
    const { client, sent } = recording();

    await pageTransitionCommand({
      client,
      toast: () => undefined,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: () => Promise.resolve(undefined),
    }).run(CONTEXT);

    expect(sent).toStrictEqual([]);
  });

  it('CONTROL: a DISMISSED Bates dialog dispatches nothing', async () => {
    const { client, sent } = recording();

    await batesNumberCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: () => Promise.resolve(undefined),
    }).run(CONTEXT);

    // THE FONT LIST IS READ for the dialog to offer, and nothing is executed.
    expect(sent).toStrictEqual([FONT_READ]);
  });

  it('CONTROL: a DISMISSED header-and-footer dialog dispatches nothing', async () => {
    const { client, sent } = recording();

    await headerFooterCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: () => Promise.resolve(undefined),
    }).run(CONTEXT);

    expect(sent).toStrictEqual([FONT_READ]);
  });

  it('CONTROL: a DISMISSED watermark dialog dispatches nothing', async () => {
    // The gate again, and it is asserted per command rather than once: the
    // guard is a line in each `run`, so a command written without it passes
    // every case that only exercises its neighbour.
    const { client, sent } = recording();

    await watermarkPagesCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: () => Promise.resolve(undefined),
    }).run(CONTEXT);

    expect(sent).toStrictEqual([FONT_READ]);
  });

  it('THE DUPLICATE FINDER READS FIRST, then deletes the pages the dialog chose', async () => {
    // Two round trips, and the ORDER is the assertion: a command that deleted
    // before reading would delete whatever the dialog last answered with,
    // which on a second run is a plausible list of real pages.
    const sent: { id: string; params: unknown }[] = [];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      return Promise.resolve(
        ok(
          id === 'document.duplicatePages'
            ? { version: asDocVersion(1), groups: [{ pages: [0, 4] }], truncated: false }
            : { version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 },
        ),
      );
    });
    const opened: { id: string; props: unknown }[] = [];

    await findDuplicatePagesCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: (id, props) => {
        opened.push({ id, props });
        // THE EXTRA COPY, which is what the body computes. The command must not
        // recompute it: two readings of *which copy survives* is the shape that
        // agrees until one of them changes its mind about the first page.
        return Promise.resolve({ pages: [4] });
      },
    }).run(CONTEXT);

    expect(opened).toStrictEqual([
      {
        id: 'dialog.duplicate-pages',
        props: { groups: [{ pages: [0, 4] }], truncated: false },
      },
    ]);
    expect(sent).toStrictEqual([
      { id: 'document.duplicatePages', params: { docId: DOC } },
      {
        id: 'document.execute',
        params: { docId: DOC, command: { kind: 'deletePages', pages: [4] } },
      },
    ]);
  });

  it('CONTROL: a failed READ reports the problem and opens no dialog', async () => {
    // A dialog headed *duplicate pages* over a document that could not be
    // walked is a list of none that means *could not look* — the reassuring
    // answer wearing the shape of an answer.
    const shown: { id: string; props: unknown }[] = [];
    const opened: unknown[] = [];

    await findDuplicatePagesCommand({
      client: clientFailing('document-poisoned'),
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: (id, props) => {
        if (id === 'dialog.duplicate-pages') opened.push(props);
        shown.push({ id, props });
        return Promise.resolve(undefined);
      },
    }).run(CONTEXT);

    expect(opened).toStrictEqual([]);
    expect(shown).toStrictEqual([
      { id: 'dialog.command-problem', props: { code: 'document-poisoned' } },
    ]);
  });

  it('CONTROL: a dismissed crop dispatches nothing', async () => {
    const { client, sent } = recording();

    await cropPagesCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: () => Promise.resolve(undefined),
    }).run(CONTEXT);

    expect(sent).toStrictEqual([]);
  });

  it('CONTROL: with no page count there is no bound, so nothing is asked', async () => {
    // `pageCount` is `undefined` before the parser has opened the document, and
    // opening the dialog then would either throw at the props schema or hand a
    // person a field that cannot refuse anything.
    const { client, sent } = recording();
    const opened: { id: string; props: unknown }[] = [];

    await deletePagesCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      ask: (id, props) => {
        opened.push({ id, props });
        return Promise.resolve(undefined);
      },
    }).run(NO_DOCUMENT);

    expect(opened).toStrictEqual([]);
    expect(sent).toStrictEqual([]);
  });
});

describe('generate table of contents', () => {
  /**
   * A client answering both channels this command uses, recording every ask.
   *
   * Two channels rather than one, and that is what makes the cases below
   * separable: the command's whole decision is *read the outline, then dispatch
   * or refuse*, so a fixture that answered only `document.execute` could not
   * tell the two paths apart.
   */
  function recording(destinations: readonly unknown[]): {
    readonly client: ContractClient;
    readonly sent: { id: string; params: unknown }[];
  } {
    const sent: { id: string; params: unknown }[] = [];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      if (id === 'document.destinations') {
        return Promise.resolve(ok({ version: asDocVersion(1), destinations, next: null, truncated: false }));
      }
      return Promise.resolve(
        ok({ version: asDocVersion(2), byteLength: 8192, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }),
      );
    });
    return { client, sent };
  }

  const ONE_ENTRY = [{ title: 'Chapter one', page: 2, depth: 0 }];

  /** An `ask` that records each open and answers it with `answer`, so the review can be driven as a person drives it. */
  function answering(shown: { id: string; props: unknown }[], answer: unknown): (id: string, props: unknown) => Promise<unknown> {
    return (id, props) => {
      shown.push({ id, props });
      return Promise.resolve(answer);
    };
  }
  const said: string[] = [];
  const toast = (_kind: string, message: string): void => {
    said.push(message);
  };

  it('opens the review on the outline, and Insert sends the rows as the person LEFT them — at the FRONT (ADR-0197)', async () => {
    const { client, sent } = recording([...ONE_ENTRY, { title: 'Elsewhere', page: null, depth: 1 }]);
    const record = recorder();
    // RENAMED, one more level in, and one added by hand: a command that sent the outline sends other rows.
    const left = [
      { title: 'Chapter one, renamed', page: 2, depth: 1 },
      { title: 'Added by hand', page: 4, depth: 0 },
    ];

    await generateTocCommand({
      client,
      stamp,
      signatures,
      toast,
      onApplied: record.onApplied,
      ask: answering(record.shown, { entries: left }),
    }).run(CONTEXT);

    // THE REVIEW WAS GIVEN THE OUTLINE, with the document's page count, and nothing was written until it answered. The
    // outline is read again after it (the version check), and `at: 0` rather than the page on show: a table of contents
    // in the middle of a document is not a placement anybody chose.
    expect(record.shown).toStrictEqual([
      {
        id: 'dialog.generate-toc',
        props: {
          entries: [
            { title: 'Chapter one', page: 2, depth: 0 },
            { title: 'Elsewhere', page: null, depth: 1 },
          ],
          pageCount: CONTEXT.pageCount ?? 1,
          tooLong: false,
        },
      },
    ]);
    expect(sent.map((call) => call.id)).toStrictEqual(['document.destinations', 'document.destinations', 'document.execute']);
    expect(sent[2]?.params).toStrictEqual({ docId: DOC, command: { kind: 'generateToc', at: 0, entries: left } });
    expect(record.applied).toStrictEqual([
      { version: 2, byteLength: 8192, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0, skippedPages: [], changedPages: 'all' },
    ]);
  });

  it('CANCEL writes nothing — the call NOT made is the write', async () => {
    const { client, sent } = recording(ONE_ENTRY);
    const record = recorder();
    await generateTocCommand({ client, stamp, signatures, toast, onApplied: record.onApplied, ask: answering(record.shown, undefined) }).run(CONTEXT);
    expect(sent.map((call) => call.id)).toStrictEqual(['document.destinations']);
    expect(record.applied).toStrictEqual([]);
  });

  it('a document with NO BOOKMARKS opens the review empty rather than being refused', async () => {
    const { client } = recording([]);
    const record = recorder();
    await generateTocCommand({ client, stamp, signatures, toast, onApplied: record.onApplied, ask: answering(record.shown, undefined) }).run(CONTEXT);
    expect(record.shown).toStrictEqual([
      { id: 'dialog.generate-toc', props: { entries: [], pageCount: CONTEXT.pageCount ?? 1, tooLong: false } },
    ]);
  });

  it('an outline TOO LONG TO REVIEW is not refused: the dialog says so, and Insert writes the bookmarks as they are — no rows sent', async () => {
    // 301 bookmarks, one past `MAX_TOC_ENTRIES`: the control is the 300 above, which are reviewed.
    const many = Array.from({ length: 301 }, (_, at) => ({ title: `Heading ${String(at)}`, page: at % 8, depth: 0 }));
    const { client, sent } = recording(many);
    const record = recorder();
    await generateTocCommand({ client, stamp, signatures, toast, onApplied: record.onApplied, ask: answering(record.shown, {}) }).run(CONTEXT);
    expect(record.shown[0]?.props).toStrictEqual({ entries: [], pageCount: CONTEXT.pageCount ?? 1, tooLong: true });
    // THE WRITE CARRIES NO `entries`: main reads the outline in the lane, as it always did.
    expect(sent.at(-1)).toStrictEqual({ id: 'document.execute', params: { docId: DOC, command: { kind: 'generateToc', at: 0 } } });
  });

  it('CONTROL: exactly 300 bookmarks, each of 100 characters, ARE reviewed', async () => {
    const edge = Array.from({ length: 300 }, (_, at) => ({ title: 'x'.repeat(100), page: at % 8, depth: 0 }));
    const { client } = recording(edge);
    const record = recorder();
    await generateTocCommand({ client, stamp, signatures, toast, onApplied: record.onApplied, ask: answering(record.shown, undefined) }).run(CONTEXT);
    expect((record.shown[0]?.props as { tooLong: boolean }).tooLong).toBe(false);
    // AND A TITLE ONE CHARACTER LONGER makes the whole outline too long, since a row it cannot carry would otherwise be cut.
    const longTitle = recording([{ title: 'y'.repeat(101), page: 0, depth: 0 }]);
    const again = recorder();
    await generateTocCommand({ client: longTitle.client, stamp, signatures, toast, onApplied: again.onApplied, ask: answering(again.shown, undefined) }).run(CONTEXT);
    expect((again.shown[0]?.props as { tooLong: boolean }).tooLong).toBe(true);
  });

  it('a document that CHANGED while the review was open is not written to, and the person is told', async () => {
    // THE SECOND READ ANSWERS ANOTHER VERSION: the first read's rows are against a document that is no longer this one.
    let reads = 0;
    const sent: string[] = [];
    const client = clientOver((id) => {
      sent.push(id);
      if (id === 'document.destinations') {
        reads += 1;
        return Promise.resolve(ok({ version: asDocVersion(reads), destinations: ONE_ENTRY, next: null, truncated: false }));
      }
      return Promise.resolve(ok({ version: asDocVersion(9), byteLength: 1, historyDropped: 0 }));
    });
    const record = recorder();
    said.length = 0;
    await generateTocCommand({
      client,
      stamp,
      signatures,
      toast,
      onApplied: record.onApplied,
      ask: answering(record.shown, { entries: ONE_ENTRY }),
    }).run(CONTEXT);
    expect(sent).not.toContain('document.execute');
    expect(said).toStrictEqual([TOAST_TOC_STALE]);
  });

  it('reports a refused outline read rather than swallowing it', async () => {
    const record = recorder();

    await generateTocCommand({
      client: clientFailing('document-busy'),
      stamp,
      signatures,
      toast,
      onApplied: record.onApplied,
      ask: record.ask,
    }).run(CONTEXT);

    // THE COMMAND-PROBLEM DIALOG: the channel refused, which is a failure code.
    expect(record.shown).toStrictEqual([
      { id: 'dialog.command-problem', props: { code: 'document-busy' } },
    ]);
    expect(record.applied).toStrictEqual([]);
  });

  it('CONTROL: with no document nothing is read and nothing is sent', async () => {
    const { client, sent } = recording(ONE_ENTRY);
    const record = recorder();

    await generateTocCommand({
      client,
      stamp,
      signatures,
      toast,
      onApplied: record.onApplied,
      ask: record.ask,
    }).run(NO_DOCUMENT);

    expect(sent).toStrictEqual([]);
    expect(record.shown).toStrictEqual([]);
  });
});

/**
 * The RENDERER half of Stage 7's protection rows' wired pair.
 *
 * The kernel half is `documentProtection.test.ts`, which round-trips real bytes
 * through the writer. This asserts which command the control dispatched and
 * with what — a `run` that opened the dialog and then sent `encryption: 'none'`
 * would protect nothing and report success.
 */
describe('protectDocumentCommand', () => {
  function recordingClient(): {
    readonly client: ContractClient;
    readonly sent: { id: string; params: unknown }[];
  } {
    const sent: { id: string; params: unknown }[] = [];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      return Promise.resolve(ok({ version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }));
    });
    return { client, sent };
  }

  it('dispatches EXACTLY what the dialog answered, permissions included — and SAYS it was set (ADR-0141)', async () => {
    const { client, sent } = recordingClient();
    const { toast, said } = saving();
    const documentKeys = new DocumentKeys();

    await protectDocumentCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      toast,
      documentKeys,
      ask: () =>
        Promise.resolve({
          encryption: 'aes-256',
          userPassword: 'open-me',
          ownerPassword: 'own-me',
          permissions: ['print', 'copy'],
        }),
    }).run(CONTEXT);
    // THE USER PASSWORD IS KEPT for this document's view, and the owner password is not: it opens nothing a view needs.
    expect(documentKeys.keysOf(DOC).map((key) => key.reveal())).toStrictEqual(['open-me']);

    expect(sent).toStrictEqual([
      {
        id: 'document.execute',
        params: {
          docId: DOC,
          command: {
            kind: 'setDocumentProtection',
            encryption: 'aes-256',
            userPassword: 'open-me',
            ownerPassword: 'own-me',
            // TWO OF SEVEN, and the list is what the assertion is for: a
            // command that sent the whole set, or omitted the field, would
            // produce a document that grants everything and would dispatch
            // exactly as correctly.
            permissions: ['print', 'copy'],
          },
        },
      },
    ]);
    // NOTHING ON THE PAGE SHOWS A PASSWORD, so the command says it was set, and when it applies.
    expect(said).toStrictEqual([{ kind: 'done', message: TOAST_PROTECTION_SET }]);
  });

  it('sends a REMOVAL with no passwords on it', async () => {
    // `encrypt=none` with a password beside it is a value MuPDF ignores and a
    // diff reads as a removal that kept the password. The dialog's schema
    // refuses the shape; this asserts the command does not reintroduce it.
    const { client, sent } = recordingClient();

    await protectDocumentCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      toast: () => undefined,
      documentKeys: new DocumentKeys(),
      ask: () => Promise.resolve({ encryption: 'none', permissions: [] }),
    }).run(CONTEXT);

    expect(sent).toStrictEqual([
      {
        id: 'document.execute',
        params: {
          docId: DOC,
          command: { kind: 'setDocumentProtection', encryption: 'none', permissions: [] },
        },
      },
    ]);
  });

  it('CONTROL: a DISMISSED dialog dispatches nothing, and says nothing', async () => {
    const { client, sent } = recordingClient();
    const { toast, said } = saving();
    const documentKeys = new DocumentKeys();

    await protectDocumentCommand({
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      toast,
      documentKeys,
      ask: () => Promise.resolve(undefined),
    }).run(CONTEXT);

    expect(sent).toStrictEqual([]);
    expect(said).toStrictEqual([]);
    expect(documentKeys.keysOf(DOC)).toStrictEqual([]);
  });

  /**
   * The RENDERER half of the redaction row's pair. The kernel half is
   * `pageRedact.test.ts`, which reads the removed words back out of real bytes.
   */
  describe('applyRedactionsCommand', () => {
    /** A document carrying `marks` Redact marks beside one square, recording every call and answering a burn-in. */
    function marked(
      marks: number,
      pageOf: (at: number) => number = () => 0,
    ): { client: ContractClient; sent: { id: string; params: unknown }[] } {
      const sent: { id: string; params: unknown }[] = [];
      const listed = (kind: 'redact' | 'square', index: number, page: number): unknown => ({
        page,
        index,
        rect: { x0: 10, y0: 10, x1: 50, y1: 30 },
        inReplyTo: null,
        kind,
        style: { colour: [0, 0, 0], opacity: 1, borderWidth: null },
        contents: '',
        authored: true,
        author: '',
        created: null,
        blend: 'normal',
      });
      const client = clientOver((id, params) => {
        sent.push({ id, params });
        if (id === 'document.annotations') {
          return Promise.resolve(
            ok({
              version: asDocVersion(1),
              // THE SQUARE IS THE CONTROL in the fixture: a count of every annotation would say 1 with no marks.
              // AND ON A PAGE OF ITS OWN, so a page count of every annotation would say one page too many.
              annotations: [
                listed('square', 0, 9),
                ...Array.from({ length: marks }, (_unused, at) => listed('redact', at + 1, pageOf(at))),
              ],
              next: null,
              truncated: false,
            }),
          );
        }
        return Promise.resolve(ok({ version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }));
      });
      return { client, sent };
    }

    it('NOTHING MARKED: says so, opens no Apply dialog and burns in nothing (F-P1)', async () => {
      const { client, sent } = marked(0);
      const { toast, said } = saving();
      const opened: string[] = [];

      for (const confirm of [true, false]) {
        await applyRedactionsCommand({
          client,
          stamp,
          signatures,
          toast,
          onApplied: () => undefined,
          ask: (id) => {
            opened.push(id);
            return Promise.resolve({ pages: 'all', cover: 'solid', images: 'pixels', keepTitle: false, keepBookmarks: false });
          },
          confirm: () => confirm,
        }).run(CONTEXT);
      }

      // THE CALL NOT MADE, with the confirmation on and off: neither the dialog nor the burn-in.
      expect(opened).toStrictEqual([]);
      expect(sent.map((call) => call.id)).toStrictEqual(['document.annotations', 'document.annotations']);
      expect(said).toStrictEqual([
        { kind: 'problem', message: TOAST_NOTHING_MARKED },
        { kind: 'problem', message: TOAST_NOTHING_MARKED },
      ]);
    });

    it('CONTROL: one mark is enough for Apply to be offered, and nothing is said', async () => {
      const { client } = marked(1);
      const { toast, said } = saving();
      const opened: string[] = [];

      await applyRedactionsCommand({
        client,
        stamp,
        signatures,
        toast,
        onApplied: () => undefined,
        ask: (id) => {
          opened.push(id);
          return Promise.resolve(undefined);
        },
        confirm: () => true,
      }).run(CONTEXT);

      expect(opened).toStrictEqual(['dialog.apply-redactions']);
      expect(said).toStrictEqual([]);
    });

    it('opens the dialog with the COUNT of marks and their pages, and dispatches every mark with both choices', async () => {
      // FIVE MARKS ON THREE PAGES, none of them the page on show: the dialog's number is the document's, never the page's.
      const { client, sent: calls } = marked(5, (at) => [3, 3, 4, 6, 6][at] ?? 0);
      const opened: { id: string; props: unknown }[] = [];

      await applyRedactionsCommand({
        client,
        stamp,
        signatures,
        toast: () => undefined,
        onApplied: () => undefined,
        ask: (id, props) => {
          opened.push({ id, props });
          return Promise.resolve({ cover: 'none', images: 'remove', keepTitle: true, keepBookmarks: true });
        },
        confirm: () => true,
      }).run(CONTEXT);

      expect(opened).toStrictEqual([{ id: 'dialog.apply-redactions', props: { counted: { marks: 5, pages: 3 } } }]);
      // THE MARKS ARE COUNTED FIRST, then the burn-in is the one command sent.
      expect(calls[0]?.id).toBe('document.annotations');
      const sent = calls.filter((call) => call.id !== 'document.annotations');
      expect(sent).toStrictEqual([
        {
          id: 'document.execute',
          params: {
            docId: DOC,
            command: {
              kind: 'applyRedactions',
              // `'all'`, not a list. Expanding it would put one integer per
              // page on the wire (invariant L11).
              pages: 'all',
              // NEITHER IS THE DEFAULT. A command that ignored the dialog and
              // sent `solid`/`pixels` would dispatch exactly as correctly.
              cover: 'none',
              images: 'remove',
              // NOR IS THIS, and it is the one where the default is the SAFE
              // side: a command that dropped the dialog's answer and sent
              // `false` would look right on every screen and quietly remove a
              // title the person asked to keep. `true` here is what makes the
              // assertion able to fail.
              keepTitle: true,
              // AND THE BOOKMARKS, the same way: `true` is the dialog's answer, which a dropped field would not send.
              keepBookmarks: true,
            },
          },
        },
      ]);
    });

    it('CONTROL: a DISMISSED confirm dispatches nothing', async () => {
      // The gate, and it matters more here than anywhere else in this file: the
      // undo is a checkpoint, and a checkpoint goes when the document closes.
      const { client, sent } = marked(2);

      await applyRedactionsCommand({
        client,
        stamp,
        signatures,
        toast: () => undefined,
        onApplied: () => undefined,
        ask: () => Promise.resolve(undefined),
        confirm: () => true,
      }).run(CONTEXT);

      // THE MARKS WERE COUNTED, ONCE, AND NOTHING FOLLOWED: the whole sequence, so a dispatch or a second read fails it.
      expect(sent.map((call) => call.id)).toStrictEqual(['document.annotations']);
    });

    it('a REFUSED COUNT still asks, with no number, and burns in nothing on a dismissal', async () => {
      // THE DECISION is that a refusal is never the route past the confirmation: the dialog is asked, its props carry
      // no count, and the dismissal dispatches nothing.
      const sent: string[] = [];
      const client = clientOver((id) => {
        sent.push(id);
        return Promise.resolve(err({ code: 'document-not-open' }));
      });
      const opened: { id: string; props: unknown }[] = [];
      await applyRedactionsCommand({
        client,
        stamp,
        signatures,
        toast: () => undefined,
        onApplied: () => undefined,
        ask: (id, props) => {
          opened.push({ id, props });
          return Promise.resolve(undefined);
        },
        confirm: () => true,
      }).run(CONTEXT);
      expect(opened).toStrictEqual([{ id: 'dialog.apply-redactions', props: {} }]);
      expect(sent).toStrictEqual(['document.annotations']);
    });

    it('with *Confirm before redacting* OFF, asks nothing and burns in EVERY MARK with the dialog’s own defaults', async () => {
      // The decision is whether the dialog opens, so the call not made is asserted, not only the dispatch — and the
      // dispatch is the dialog's starting choices, from the one definition both read (`applyRedactionsDefaults`).
      const { client, sent: calls } = marked(2);
      const opened: string[] = [];

      await applyRedactionsCommand({
        client,
        stamp,
        signatures,
        toast: () => undefined,
        onApplied: () => undefined,
        ask: (id) => {
          opened.push(id);
          return Promise.resolve(undefined);
        },
        confirm: () => false,
      }).run(CONTEXT);

      expect(opened).toStrictEqual([]);
      // THE COUNT ONCE AND FIRST, then the one dispatch: the sequence whole, as the dismissed case reads it.
      expect(calls.map((call) => call.id)).toStrictEqual(['document.annotations', 'document.execute']);
      const sent = calls.filter((call) => call.id !== 'document.annotations');
      expect(sent).toStrictEqual([
        {
          id: 'document.execute',
          params: {
            docId: DOC,
            // EVERY MARK, as the dialog says it removes (the owner, 2026-11-10), never the page on show: an unasked
            // burn-in reaches exactly as far as the dialog would have said.
            command: { kind: 'applyRedactions', pages: 'all', cover: 'solid', images: 'pixels', keepTitle: false, keepBookmarks: false },
          },
        },
      ]);
    });
  });

  /** The RENDERER half of *Apply this mark*; the kernel half is `redactOneMark.test.ts`, read from saved files. */
  describe('applyRedactionMarkCommand', () => {
    type Item = AnnotationSelection['items'][number];
    /** A selection on page 7 at version 4, of the kinds named: neither the page on show nor the document's own version. */
    const selected = (...kinds: readonly Item['kind'][]): AnnotationSelection => ({
      page: 6,
      version: asDocVersion(4),
      items: kinds.map((kind, at) => ({
        index: at + 2,
        rect: { x0: 10, y0: 10, x1: 50, y1: 30 },
        style: { colour: [0, 0, 0], opacity: 1, borderWidth: null },
        kind,
        contents: '',
        author: '',
        created: null,
        blend: 'normal',
      })),
    });

    function oneMark(
      selection: AnnotationSelection | undefined,
      options: { readonly answer?: unknown; readonly confirm?: boolean; readonly marks?: number | 'refused' } = {},
    ): { readonly command: UiCommand; readonly sent: { id: string; params: unknown }[]; readonly opened: { id: string; props: unknown }[] } {
      const sent: { id: string; params: unknown }[] = [];
      const opened: { id: string; props: unknown }[] = [];
      const client = clientOver((id, params) => {
        sent.push({ id, params });
        if (id !== 'document.annotations') {
          return Promise.resolve(ok({ version: asDocVersion(5), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }));
        }
        const { marks = 3 } = options;
        if (marks === 'refused') return Promise.resolve(err({ code: 'document-not-open' }));
        const annotations = Array.from({ length: marks }, (_unused, index) => ({
          page: index,
          index,
          rect: { x0: 10, y0: 10, x1: 50, y1: 30 },
          inReplyTo: null,
          kind: 'redact',
          style: { colour: [0, 0, 0], opacity: 1, borderWidth: null },
          contents: '',
          authored: true,
          author: '',
          created: null,
          blend: 'normal',
        }));
        return Promise.resolve(ok({ version: asDocVersion(4), annotations, next: null, truncated: false }));
      });
      const command = applyRedactionMarkCommand({
        client,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id, props) => {
          opened.push({ id, props });
          return Promise.resolve(options.answer);
        },
        confirm: () => options.confirm ?? true,
        selection: () => selection,
      });
      return { command, sent, opened };
    }

    it('is offered on ONE redaction mark, and on nothing else: not a comment, not two marks, not an empty selection', () => {
      expect(oneMark(selected('redact')).command.when?.(CONTEXT)).toBe(true);
      for (const other of [selected('square'), selected('redact', 'redact'), selected('redact', 'square'), undefined]) {
        expect(oneMark(other).command.when?.(CONTEXT)).toBe(false);
      }
      expect(oneMark(undefined).command.placements).toStrictEqual([{ surface: 'context-menu', context: 'mark', order: 10 }]);
    });

    it('the mark PRESSED is the one, whatever is selected: nothing, a comment, or another redaction mark', async () => {
      const pressedMark = { page: 1, index: 9, version: asDocVersion(4) };
      for (const selection of [undefined, selected('square'), selected('redact')]) {
        const { command, sent, opened } = oneMark(selection, { answer: { cover: 'solid', images: 'pixels', keepTitle: false, keepBookmarks: false } });
        expect(command.when?.({ ...CONTEXT, pressedMark })).toBe(true);
        await command.run({ ...CONTEXT, pressedMark });
        expect(opened[0]?.props).toStrictEqual({ one: { page: 2, others: 2 } });
        expect((sent.at(-1)?.params as { command: unknown }).command).toMatchObject({ kind: 'applyRedactionMark', page: 1, index: 9, version: 4 });
      }
    });

    it('opens the burn-in’s window for THAT mark, saying how many others stay, and sends it by its handle with the choices made', async () => {
      const { command, sent, opened } = oneMark(selected('redact'), {
        // NONE OF THESE IS THE DEFAULT, so a command that dropped the answer is seen.
        answer: { cover: 'none', images: 'remove', keepTitle: true, keepBookmarks: true },
      });
      await command.run(CONTEXT);
      expect(opened).toStrictEqual([{ id: 'dialog.apply-redactions', props: { one: { page: 7, others: 2 } } }]);
      expect(sent.filter(({ id }) => id !== 'document.annotations')).toStrictEqual([
        {
          id: 'document.execute',
          params: {
            docId: DOC,
            command: { kind: 'applyRedactionMark', page: 6, index: 2, version: 4, cover: 'none', images: 'remove', keepTitle: true, keepBookmarks: true },
          },
        },
      ]);
    });

    it('DISMISSED sends nothing; a refused count still asks, with no number', async () => {
      const { command, sent, opened } = oneMark(selected('redact'), { marks: 'refused' });
      await command.run(CONTEXT);
      expect(opened).toStrictEqual([{ id: 'dialog.apply-redactions', props: { one: { page: 7 } } }]);
      expect(sent.map(({ id }) => id)).toStrictEqual(['document.annotations']);
    });

    it('with *Confirm before redacting* OFF, asks nothing and applies the one mark with the window’s own defaults', async () => {
      const { command, sent, opened } = oneMark(selected('redact'), { confirm: false });
      await command.run(CONTEXT);
      expect(opened).toStrictEqual([]);
      expect(sent.at(-1)?.params).toStrictEqual({
        docId: DOC,
        command: { kind: 'applyRedactionMark', page: 6, index: 2, version: 4, cover: 'solid', images: 'pixels', keepTitle: false, keepBookmarks: false },
      });
    });
  });

  describe('signDocumentCommand', () => {
    /** A client answering `document.sign` and recording what it was sent. */
    function signingClient(
      answer: unknown,
      kept: readonly LibraryEntry[] = [],
      /** How many signatures the document already carries (and whether one could not be read). */
      already: { readonly count: number; readonly unreadable?: boolean } = { count: 0 },
    ): {
      readonly client: ContractClient;
      readonly sent: { id: string; params: unknown }[];
      /** What the signature library was asked, kept apart so the signing cases read only the signing channel. */
      readonly library: { id: string; params: unknown }[];
    } {
      const sent: { id: string; params: unknown }[] = [];
      const library: { id: string; params: unknown }[] = [];
      const client = clientOver((id, params) => {
        // THE LANE'S READ the dialog asks whether it may certify (ADR-0291, question 3), from the same count, kept out
        // of `sent` for the same reason.
        if (id === 'document.certification') {
          return Promise.resolve(ok({ certification: null, signed: already.count > 0 || already.unreadable === true }));
        }
        // THE SIGNATURE READ the notice asks, kept out of `sent` for the library's reason: the cases read the signing channel.
        if (id === 'document.signatures') {
          return Promise.resolve(
            ok({
              signatures: Array.from({ length: already.count }, () => ({
                signer: 'Ada',
                organisation: '',
                reason: '',
                location: '',
                notBefore: '',
                notAfter: '',
                coversDocument: true,
                coversWholeFile: true,
                signedThrough: 18360,
              })),
              unreadable: already.unreadable === true,
              fileChanged: false,
            }),
          );
        }
        if (id.startsWith('library.')) {
          library.push({ id, params });
          if (id === 'library.list') return Promise.resolve(ok({ entries: kept }));
          if (id === 'library.picture') {
            return Promise.resolve(ok({ kind: 'found', mediaType: 'image/png', bytes: Uint8Array.of(0x89, 0x50) }));
          }
          if (id === 'library.addPicture') return Promise.resolve(ok({ kind: 'cancelled' }));
          if (id === 'library.keepSignature') {
            return Promise.resolve(ok({ kind: 'added', entry: { id: '00000000-0000-4000-8000-0000000000b9', kind: 'signature', look: (params as { mark: unknown }).mark } }));
          }
          return Promise.resolve(ok({ removed: true }));
        }
        sent.push({ id, params });
        return Promise.resolve(ok(answer));
      });
      return { client, sent, library };
    }

    it('calls document.sign — never document.execute — with the dialog’s fields', async () => {
      // THE CHANNEL IS THE ASSERTION. A command that reached for
      // `document.execute` would need a `signDocument` payload, which carries a
      // private key — and `renderableCommandSchema` has that kind removed, so
      // this side cannot express one. The case says that is what happens rather
      // than leaving it to the type.
      const { client, sent } = signingClient({
        kind: 'signed',
        version: asDocVersion(2),
        byteLength: 4096,
        historyDropped: 0,
      });
      const applied: unknown[] = [];
      const said: unknown[] = [];

      await signDocumentCommand({
        client,
        toast: (_kind, message) => said.push(message),
        stamp,
        signatures,
        onApplied: (value) => applied.push(value),
        ask: () =>
          Promise.resolve({ passphrase: 'secret', name: 'Grace Hopper', reason: 'Approved' }),
      }).run(CONTEXT);

      // AN UNSEEN SIGNATURE IS SAID, since the page shows nothing new.
      expect(said).toStrictEqual([TOAST_DOCUMENT_SIGNED]);
      expect(sent).toStrictEqual([
        {
          id: 'document.sign',
          params: {
            docId: DOC,
            passphrase: 'secret',
            name: 'Grace Hopper',
            reason: 'Approved',
          },
        },
      ]);
      expect(applied).toStrictEqual([{ version: asDocVersion(2), byteLength: 4096 }]);
    });

    it('forwards the chosen timestamp authority by id, and CONTROL: the case above sends none', async () => {
      // THE CASE ABOVE IS THIS ONE'S CONTROL: its answer names no authority and
      // its params carry no `timestamp`, so a command that always sent one — or
      // never did — fails one of the two.
      const { client, sent } = signingClient({
        kind: 'signed',
        version: asDocVersion(2),
        byteLength: 4096,
        historyDropped: 0,
      });

      await signDocumentCommand({
        client,
        toast: () => undefined,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: () => Promise.resolve({ passphrase: 'secret', timestamp: 'digicert' }),
      }).run(CONTEXT);

      expect(sent).toStrictEqual([
        { id: 'document.sign', params: { docId: DOC, passphrase: 'secret', timestamp: 'digicert' } },
      ]);
    });

    it('a timestamp refusal reaches the problem dialog by its OWN name', async () => {
      // THE KIND IS FORWARDED UNTRANSLATED, and the dialog's reasons are the
      // contract's list — so a refusal the channel gained reaches a person with
      // its own sentence rather than failing the dialog's props parse.
      const { client } = signingClient({ kind: 'timestamp-unverifiable' });
      const shown: { id: string; props: unknown }[] = [];

      await signDocumentCommand({
        client,
        toast: () => undefined,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id, props) => {
          shown.push({ id, props });
          return Promise.resolve(id === 'dialog.sign-document' ? { passphrase: '' } : undefined);
        },
      }).run(CONTEXT);

      expect(shown.at(-1)).toStrictEqual({
        id: 'dialog.sign-problem',
        props: { reason: 'timestamp-unverifiable' },
      });
    });

    it('SHOWS a wrong passphrase rather than returning quietly', async () => {
      // A person chose a certificate and got no signature. Returning quietly is
      // the display-only failure — a control that ran and appeared to do
      // nothing — and it is indistinguishable from success in every assertion
      // about the document.
      const { client } = signingClient({ kind: 'wrong-passphrase' });
      const shown: { id: string; props: unknown }[] = [];

      await signDocumentCommand({
        client,
        toast: () => undefined,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id, props) => {
          shown.push({ id, props });
          return Promise.resolve(
            id === 'dialog.sign-document' ? { passphrase: 'wrong' } : undefined,
          );
        },
      }).run(CONTEXT);

      expect(shown[1]).toStrictEqual({
        id: 'dialog.sign-problem',
        props: { reason: 'wrong-passphrase' },
      });
    });

    it('CONTROL: a CANCELLED picker shows nothing, because the user did that on purpose', async () => {
      // The other side of the case above, and the one that stops it from being
      // *show a dialog whatever happens*.
      const { client } = signingClient({ kind: 'cancelled' });
      const shown: string[] = [];

      await signDocumentCommand({
        client,
        toast: () => undefined,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id) => {
          shown.push(id);
          return Promise.resolve(id === 'dialog.sign-document' ? { passphrase: '' } : undefined);
        },
      }).run(CONTEXT);

      expect(shown).toStrictEqual(['dialog.sign-document']);
    });

    it('CONTROL: a DISMISSED dialog dispatches nothing', async () => {
      const { client, sent } = signingClient({ kind: 'cancelled' });

      await signDocumentCommand({
        client,
        toast: () => undefined,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: () => Promise.resolve(undefined),
      }).run(CONTEXT);

      expect(sent).toStrictEqual([]);
    });

    const PLACEMENT = { page: 2, rect: { x0: 10, y0: 20, x1: 110, y1: 70 } };
    const TYPED = { kind: 'typed', text: 'Grace Hopper', font: 'courier-prime' } as const;

    it('CONTROL: a PLACED signature that signed says nothing, because the page shows it', async () => {
      const { client } = signingClient({ kind: 'signed', version: asDocVersion(2), byteLength: 4096, historyDropped: 0 });
      const said: unknown[] = [];
      const applied: unknown[] = [];
      await signDocument(
        {
          client,
          toast: (_kind, message) => said.push(message),
          onApplied: (value) => applied.push(value),
          ask: (id) => Promise.resolve(id === 'dialog.sign-document' ? { passphrase: '', mark: TYPED } : undefined),
        },
        DOC,
        PLACEMENT,
      );
      // SIGNED, so the silence is the decision and not a refusal arriving at the same nothing.
      expect(applied).toStrictEqual([{ version: asDocVersion(2), byteLength: 4096 }]);
      expect(said).toStrictEqual([]);
    });

    it('a PLACEMENT opens the dialog placed and sends its look as the appearance', async () => {
      // BOTH HALVES OF THE PAIR: the props the dialog was opened with (which is
      // what makes it ask for a look at all) and the appearance that crossed.
      const { client, sent } = signingClient({ kind: 'cancelled' });
      const asked: { id: string; props: unknown }[] = [];

      await signDocument(
        {
          client,
          toast: () => undefined,
          onApplied: () => undefined,
          ask: (id, props) => {
            asked.push({ id, props });
            return Promise.resolve({ passphrase: '', mark: TYPED });
          },
        },
        DOC,
        PLACEMENT,
      );

      expect(asked).toStrictEqual([{ id: 'dialog.sign-document', props: { placed: true, kept: [], signed: false } }]);
      // THE TYPED LOOK CROSSES AS ITS OUTLINE, made by the one module that sets names (ADR-0150).
      const outlined = await outlinedMarkOf(TYPED);
      if (outlined.kind !== 'ready') throw new Error(outlined.kind);
      expect(sent).toStrictEqual([
        {
          id: 'document.sign',
          params: { docId: DOC, passphrase: '', appearance: { ...PLACEMENT, mark: outlined.mark } },
        },
      ]);
    });

    it('a placement IN A FIELD carries the field’s name across with the place (the owner’s F8)', async () => {
      // THE CASE ABOVE IS THE CONTROL: a placement naming no field sends none.
      const { client, sent } = signingClient({ kind: 'cancelled' });
      await signDocument(
        {
          client,
          toast: () => undefined,
          onApplied: () => undefined,
          ask: () => Promise.resolve({ passphrase: '', mark: TYPED }),
        },
        DOC,
        { ...PLACEMENT, field: 'applicant.signature' },
      );
      const outlined = await outlinedMarkOf(TYPED);
      if (outlined.kind !== 'ready') throw new Error(outlined.kind);
      expect(sent).toStrictEqual([
        {
          id: 'document.sign',
          params: { docId: DOC, passphrase: '', appearance: { ...PLACEMENT, field: 'applicant.signature', mark: outlined.mark } },
        },
      ]);
    });

    it('a typed name its face CANNOT WRITE asks for no certificate, and says which characters', async () => {
      const { client, sent } = signingClient({ kind: 'cancelled' });
      const shown: { id: string; props: unknown }[] = [];
      await signDocument(
        {
          client,
          toast: () => undefined,
          onApplied: () => undefined,
          ask: (id, props) => {
            shown.push({ id, props });
            return Promise.resolve(
              id === 'dialog.sign-document' ? { passphrase: '', mark: { kind: 'typed', text: 'Grace 王', font: 'allura' } } : undefined,
            );
          },
        },
        DOC,
        PLACEMENT,
      );
      expect(sent).toStrictEqual([]);
      expect(shown[1]).toStrictEqual({ id: 'dialog.signature-problem', props: { reason: 'cannot-write', characters: '王' } });
    });

    it('CONTROL: the ribbon opens it UNPLACED and sends no appearance, even if a look came back', async () => {
      // A dialog answer carrying a mark is the input the defect would need: an
      // invisible signing that forwarded one would have no rectangle to put it
      // in, and the kernel would refuse a command a person never asked for.
      const { client, sent } = signingClient({ kind: 'cancelled' });
      const asked: unknown[] = [];

      await signDocumentCommand({
        client,
        toast: () => undefined,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id, props) => {
          asked.push({ id, props });
          return Promise.resolve({ passphrase: '', mark: TYPED });
        },
      }).run(CONTEXT);

      expect(asked).toStrictEqual([{ id: 'dialog.sign-document', props: { placed: false, kept: [], signed: false } }]);
      expect(sent).toStrictEqual([{ id: 'document.sign', params: { docId: DOC, passphrase: '' } }]);
    });

    describe('a document that is already signed (the owner, 2026-10-08)', () => {
      const SIGNED = { kind: 'signed', version: asDocVersion(2), byteLength: 4096, historyDropped: 0 } as const;

      it('says what will happen BEFORE the signing dialog, and signs after Continue', async () => {
        const { client, sent } = signingClient(SIGNED, [], { count: 2 });
        const asked: unknown[] = [];
        await signDocumentCommand({
          client,
          toast: () => undefined,
          stamp,
          signatures,
          onApplied: () => undefined,
          ask: (id, props) => {
            asked.push({ id, props });
            return Promise.resolve(id === 'dialog.sign-again' ? 'continue' : { passphrase: '' });
          },
        }).run(CONTEXT);

        expect(asked).toStrictEqual([
          { id: 'dialog.sign-again', props: { count: 2, unreadable: false } },
          // ALREADY SIGNED, so the dialog is told and offers no certification (ADR-0291, question 3); the cases above,
          // on an unsigned document, are told `false`, which is the control.
          { id: 'dialog.sign-document', props: { placed: false, kept: [], signed: true } },
        ]);
        expect(sent).toStrictEqual([{ id: 'document.sign', params: { docId: DOC, passphrase: '' } }]);
      });

      it('Cancel signs nothing and opens no signing dialog', async () => {
        const { client, sent } = signingClient(SIGNED, [], { count: 1 });
        const asked: string[] = [];
        await signDocumentCommand({
          client,
          toast: () => undefined,
          stamp,
          signatures,
          onApplied: () => undefined,
          ask: (id) => {
            asked.push(id);
            return Promise.resolve(undefined);
          },
        }).run(CONTEXT);

        expect(asked).toStrictEqual(['dialog.sign-again']);
        expect(sent).toStrictEqual([]);
      });

      it('a signature that could not be read is still a signed document: the notice opens, saying so', async () => {
        const { client } = signingClient(SIGNED, [], { count: 0, unreadable: true });
        const asked: unknown[] = [];
        await signDocumentCommand({
          client,
          toast: () => undefined,
          stamp,
          signatures,
          onApplied: () => undefined,
          ask: (id, props) => {
            asked.push({ id, props });
            return Promise.resolve(undefined);
          },
        }).run(CONTEXT);

        expect(asked).toStrictEqual([{ id: 'dialog.sign-again', props: { count: 0, unreadable: true } }]);
      });

      it('CONTROL: a document with no signature is not asked, so the notice is the signatures and not the command', async () => {
        const { client } = signingClient(SIGNED, [], { count: 0 });
        const asked: string[] = [];
        await signDocumentCommand({
          client,
          toast: () => undefined,
          stamp,
          signatures,
          onApplied: () => undefined,
          ask: (id) => {
            asked.push(id);
            return Promise.resolve(undefined);
          },
        }).run(CONTEXT);

        expect(asked).toStrictEqual(['dialog.sign-document']);
      });
    });

    it('a placement answered with NO look signs nothing, rather than signing invisibly', async () => {
      const { client, sent } = signingClient({ kind: 'cancelled' });

      await signDocument(
        { client, toast: () => undefined, onApplied: () => undefined, ask: () => Promise.resolve({ passphrase: '' }) },
        DOC,
        PLACEMENT,
      );

      expect(sent).toStrictEqual([]);
    });

    describe('the signature library', () => {
      const KEPT_TYPED: LibraryEntry = { id: '00000000-0000-4000-8000-0000000000c1', kind: 'signature', look: TYPED };
      const KEPT_PICTURE: LibraryEntry = {
        id: '00000000-0000-4000-8000-0000000000c2',
        kind: 'signature',
        look: { kind: 'picture', name: 'ink' },
      };
      /** `blob:` addresses counted, so a case can see each one let go. */
      const counting = (): { readonly urls: { make: () => string; revoke: (url: string) => void }; readonly revoked: string[] } => {
        const revoked: string[] = [];
        let made = 0;
        return {
          revoked,
          urls: {
            make: () => {
              made += 1;
              return `blob:kept-${String(made)}`;
            },
            revoke: (url) => revoked.push(url),
          },
        };
      };

      it('offers the kept signatures — a typed one as itself, a picture by a blob: address — and lets go after', async () => {
        const { client } = signingClient({ kind: 'cancelled' }, [KEPT_TYPED, KEPT_PICTURE]);
        const asked: unknown[] = [];
        const { urls, revoked } = counting();
        await signDocument(
          {
            client,
            toast: () => undefined,
            onApplied: () => undefined,
            ask: (_id, props) => {
              asked.push(props);
              return Promise.resolve(undefined);
            },
          },
          DOC,
          PLACEMENT,
          urls,
        );
        expect(asked).toStrictEqual([
          {
            placed: true,
            kept: [
              { id: KEPT_TYPED.id, look: TYPED },
              { id: KEPT_PICTURE.id, look: { kind: 'picture', name: 'ink', src: 'blob:kept-1' } },
            ],
            signed: false,
          },
        ]);
        expect(revoked).toStrictEqual(['blob:kept-1']);
      });

      it('signs with a kept TYPED signature by its OUTLINE, made here, and CONTROL: a kept picture by its id', async () => {
        const signingWith = async (id: string): Promise<unknown> => {
          const { client, sent } = signingClient({ kind: 'cancelled' }, [KEPT_TYPED, KEPT_PICTURE]);
          await signDocument(
            {
              client,
              toast: () => undefined,
              onApplied: () => undefined,
              ask: (asked) => Promise.resolve(asked === 'dialog.sign-document' ? { passphrase: '', mark: { kind: 'saved', id } } : undefined),
            },
            DOC,
            PLACEMENT,
            counting().urls,
          );
          return (sent[0]?.params as { appearance?: { mark?: unknown } } | undefined)?.appearance?.mark;
        };
        expect(await signingWith(KEPT_TYPED.id)).toMatchObject({ kind: 'outlined', text: 'Grace Hopper', font: 'courier-prime' });
        expect(await signingWith(KEPT_PICTURE.id)).toStrictEqual({ kind: 'saved', id: KEPT_PICTURE.id });
      });

      it('ADD and REMOVE change the library and ASK AGAIN before anything is signed', async () => {
        const { client, sent, library } = signingClient({ kind: 'cancelled' }, [KEPT_TYPED]);
        const answers = [{ library: 'add' }, { library: 'remove', id: KEPT_TYPED.id }, undefined];
        let asked = 0;
        await signDocument(
          {
            client,
            toast: () => undefined,
            onApplied: () => undefined,
            ask: () => {
              asked += 1;
              return Promise.resolve(answers[asked - 1]);
            },
          },
          DOC,
          PLACEMENT,
          counting().urls,
        );
        expect(asked).toBe(3);
        expect(library.map((call) => call.id)).toStrictEqual([
          'library.list',
          'library.addPicture',
          'library.list',
          'library.remove',
          'library.list',
        ]);
        expect(sent).toStrictEqual([]);
      });

      it('KEEPS a typed look once it has SIGNED — CONTROL: a refused signing keeps nothing', async () => {
        const keeping = async (outcome: unknown): Promise<unknown[]> => {
          const { client, library } = signingClient(outcome);
          await signDocument(
            {
              client,
              toast: () => undefined,
              onApplied: () => undefined,
              ask: (id) => Promise.resolve(id === 'dialog.sign-document' ? { passphrase: '', mark: TYPED, keep: true } : undefined),
            },
            DOC,
            PLACEMENT,
            counting().urls,
          );
          return library.filter((call) => call.id === 'library.keepSignature').map((call) => call.params);
        };
        expect(await keeping({ kind: 'signed', version: asDocVersion(2), byteLength: 10, historyDropped: 0, boxed: [], more: 0 })).toStrictEqual([
          { mark: TYPED },
        ]);
        expect(await keeping({ kind: 'wrong-passphrase' })).toStrictEqual([]);
      });
    });

    it.each(['image-unreadable', 'image-too-large'] as const)(
      'SHOWS %s rather than returning quietly',
      async (reason) => {
        const { client } = signingClient({ kind: reason });
        const shown: { id: string; props: unknown }[] = [];

        await signDocument(
          {
            client,
            toast: () => undefined,
            onApplied: () => undefined,
            ask: (id, props) => {
              shown.push({ id, props });
              return Promise.resolve(
                id === 'dialog.sign-document' ? { passphrase: '', mark: TYPED } : undefined,
              );
            },
          },
          DOC,
          PLACEMENT,
        );

        expect(shown[1]).toStrictEqual({ id: 'dialog.sign-problem', props: { reason } });
      },
    );
  });

  describe('DocuSign commands', () => {
    /** A client answering every channel with `answer`, recording what it was sent. */
    function docusignClient(answer: unknown): {
      readonly client: ContractClient;
      readonly sent: { id: string; params: unknown }[];
    } {
      const sent: { id: string; params: unknown }[] = [];
      const client = clientOver((id, params) => {
        sent.push({ id, params });
        return Promise.resolve(ok(answer));
      });
      return { client, sent };
    }

    it('are hidden with no integration key, and CONTROL: shown with one', () => {
      // BOTH HALVES OF THE PREDICATE, each with its own control: a key and no
      // document hides them, and a document with a key shows them.
      const { client } = docusignClient({ kind: 'nothing-sent' });
      for (const factory of [docusignSendCommand, docusignRetrieveCommand]) {
        const without = factory({
          client,
          toast: () => undefined,
          stamp,
          signatures,
          onApplied: () => undefined,
          ask: () => Promise.resolve(undefined),
          settleMarks: NOTHING_MARKED,
          docusignReady: () => false,
        });
        const withKey = factory({
          client,
          toast: () => undefined,
          stamp,
          signatures,
          onApplied: () => undefined,
          ask: () => Promise.resolve(undefined),
          settleMarks: NOTHING_MARKED,
          docusignReady: () => true,
        });
        expect(without.when?.(CONTEXT)).toBe(false);
        expect(withKey.when?.(NO_DOCUMENT)).toBe(false);
        expect(withKey.when?.(CONTEXT)).toBe(true);
      }
    });

    it('send calls docusign.send with the dialog’s answer and TELLS the person it was sent', async () => {
      const { client, sent } = docusignClient({ kind: 'sent', envelopeId: 'env-1' });
      const shown: { id: string; props: unknown }[] = [];
      const signers = [{ name: 'Grace Hopper', email: 'grace@example.com' }];

      await docusignSendCommand({
        settleMarks: NOTHING_MARKED,
        client,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id, props) => {
          shown.push({ id, props });
          return Promise.resolve(
            id === 'dialog.docusign-send' ? { emailSubject: 'Please sign', signers } : undefined,
          );
        },
        docusignReady: () => true,
      }).run(CONTEXT);

      expect(sent).toStrictEqual([
        { id: 'docusign.send', params: { docId: DOC, emailSubject: 'Please sign', signers } },
      ]);
      expect(shown.map((entry) => entry.id)).toStrictEqual([
        'dialog.docusign-send',
        'dialog.docusign-notice',
      ]);
      expect(shown[1]?.props).toStrictEqual({ reason: 'sent' });
    });

    it('a dismissed send dialog calls no channel — CONTROL for the case above', async () => {
      const { client, sent } = docusignClient({ kind: 'sent', envelopeId: 'env-1' });

      await docusignSendCommand({
        settleMarks: NOTHING_MARKED,
        client,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: () => Promise.resolve(undefined),
        docusignReady: () => true,
      }).run(CONTEXT);

      expect(sent).toStrictEqual([]);
    });

    it('a send refusal reaches the notice by its OWN name', async () => {
      const { client } = docusignClient({ kind: 'sign-in-denied' });
      const shown: { id: string; props: unknown }[] = [];

      await docusignSendCommand({
        settleMarks: NOTHING_MARKED,
        client,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id, props) => {
          shown.push({ id, props });
          return Promise.resolve(
            id === 'dialog.docusign-send'
              ? { emailSubject: 'Please sign', signers: [{ name: 'A', email: 'a@example.com' }] }
              : undefined,
          );
        },
        docusignReady: () => true,
      }).run(CONTEXT);

      expect(shown.at(-1)).toStrictEqual({
        id: 'dialog.docusign-notice',
        props: { reason: 'sign-in-denied' },
      });
    });

    it('retrieve routes each outcome: status told, write failure to the save dialog, a copy to no dialog', async () => {
      // THREE OUTCOMES, THREE DESTINATIONS — a command that sent everything to
      // one dialog passes none of the rows below but its own.
      const rows: readonly { answer: unknown; shown: unknown[] }[] = [
        {
          answer: { kind: 'not-completed', status: 'sent' },
          shown: [{ id: 'dialog.docusign-notice', props: { reason: 'not-completed', status: 'sent' } }],
        },
        {
          answer: { kind: 'write-failed' },
          shown: [{ id: 'dialog.save-problem', props: { outcome: 'write-failed' } }],
        },
        {
          answer: { kind: 'refused', openElsewhere: 1 },
          shown: [{ id: 'dialog.save-problem', props: { outcome: 'contested' } }],
        },
        {
          answer: { kind: 'nothing-sent' },
          shown: [{ id: 'dialog.docusign-notice', props: { reason: 'nothing-sent' } }],
        },
        { answer: { kind: 'copied', bytes: 4096, written: WRITTEN }, shown: [] },
      ];
      for (const row of rows) {
        const { client, sent } = docusignClient(row.answer);
        const shown: unknown[] = [];
        await docusignRetrieveCommand({
          client,
          toast: () => undefined,
          stamp,
          signatures,
          onApplied: () => undefined,
          ask: (id, props) => {
            shown.push({ id, props });
            return Promise.resolve(undefined);
          },
          docusignReady: () => true,
        }).run(CONTEXT);
        expect(sent).toStrictEqual([{ id: 'docusign.retrieve', params: { docId: DOC } }]);
        expect(shown).toStrictEqual(row.shown);
      }
    });
  });

  describe('signaturesCommand', () => {
    it('SHOWS what the read answered, including a signature that no longer covers', async () => {
      // THE PANEL'S OWN CONTENT is the assertion. A command that opened the
      // dialog with an empty list would look identical from the outside and
      // would tell a person their tampered document is unsigned.
      const answer = {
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
      };
      const client = clientOver(() => Promise.resolve(ok(answer)));
      const shown: { id: string; props: unknown }[] = [];

      await signaturesCommand({
        client,
        stamp,
        signatures,
        toast: () => undefined,
        onApplied: () => undefined,
        ask: (id, props) => {
          shown.push({ id, props });
          return Promise.resolve(undefined);
        },
      }).run(CONTEXT);

      // OPENED WITH NONE VERIFIED: the checks start once the window says it is shown, never before it.
      expect(shown).toStrictEqual([{ id: 'dialog.signatures', props: { ...answer, verified: [], checked: [] } }]);
    });

    it('CONTROL: an unsigned document still opens the panel, with an empty list', async () => {
      // *This document is not signed* is the answer a person asked for. A
      // command that opened nothing would be one that appears not to have run,
      // and this is the case that stops the one above from being *show a
      // dialog only when there is something in it*.
      const client = clientOver(() =>
        Promise.resolve(ok({ signatures: [], unreadable: false, fileChanged: true })),
      );
      const shown: { id: string; props: unknown }[] = [];

      await signaturesCommand({
        client,
        stamp,
        signatures,
        toast: () => undefined,
        onApplied: () => undefined,
        ask: (id, props) => {
          shown.push({ id, props });
          return Promise.resolve(undefined);
        },
      }).run(CONTEXT);

      expect(shown).toStrictEqual([
        { id: 'dialog.signatures', props: { signatures: [], unreadable: false, fileChanged: true, verified: [], checked: [] } },
      ]);
    });

    describe('Save this signed version (ADR-0291 Decision 7)', () => {
      const SIGNATURE = {
        signer: 'Grace Hopper',
        organisation: '',
        reason: '',
        location: '',
        notBefore: '2026-01-01T00:00:00.000Z',
        notAfter: '2027-01-01T00:00:00.000Z',
        coversDocument: true,
        coversWholeFile: false,
        signedThrough: 18360,
      };

      /** Main reading one signature and answering the save with `outcome`; records what was sent and toasted. */
      async function choosing(answer: unknown, outcome: { kind: string }): Promise<{ sent: { id: string; params: unknown }[]; toasts: string[] }> {
        const sent: { id: string; params: unknown }[] = [];
        const toasts: string[] = [];
        const client = clientOver((id, params) => {
          sent.push({ id, params });
          if (id === 'document.signatures') return Promise.resolve(ok({ signatures: [SIGNATURE], unreadable: false, fileChanged: false }));
          return Promise.resolve(ok(outcome as never));
        });
        await signaturesCommand({
          client,
          stamp,
          signatures,
          toast: (kind) => toasts.push(kind),
          onApplied: () => undefined,
          ask: (id) => Promise.resolve(id === 'dialog.signatures' ? answer : undefined),
        }).run(CONTEXT);
        return { sent, toasts };
      }

      it('the answer is sent to main by where the signature ends, and a saved version is confirmed', async () => {
        const { sent, toasts } = await choosing({ signedThrough: 18360 }, { kind: 'saved' });
        expect(sent.map((call) => call.id)).toStrictEqual(['document.signatures', 'document.saveSignedVersion']);
        expect(sent[1]?.params).toStrictEqual({ docId: CONTEXT.docId, signedThrough: 18360 });
        expect(toasts).toStrictEqual(['done']);
      });

      it('a version the saved file does not hold is said, with nothing written', async () => {
        const { toasts } = await choosing({ signedThrough: 18360 }, { kind: 'not-found' });
        expect(toasts).toStrictEqual(['problem']);
      });

      it('CONTROL: a window closed sends nothing to main', async () => {
        const { sent, toasts } = await choosing(undefined, { kind: 'saved' });
        expect(sent.map((call) => call.id)).toStrictEqual(['document.signatures']);
        expect(toasts).toStrictEqual([]);
      });

      // HHHHHHHHH-12, Decision 7 as written: offered only where the cut verifies, checked after the window opens.
      it('checks each signed version only AFTER the window says it is shown, and replies with the ones that verify', async () => {
        const WHOLE = { ...SIGNATURE, coversWholeFile: true, signedThrough: 500 };
        const FAILS = { ...SIGNATURE, coversDocument: false, signedThrough: 9000 };
        const sent: { id: string; params: unknown }[] = [];
        const client = clientOver((id, params) => {
          sent.push({ id, params });
          if (id === 'document.signatures') return Promise.resolve(ok({ signatures: [WHOLE, SIGNATURE, FAILS], unreadable: false, fileChanged: false }));
          const { signedThrough } = params as { signedThrough: number };
          return Promise.resolve(ok({ verifies: signedThrough === SIGNATURE.signedThrough } as never));
        });
        const replies: unknown[] = [];
        let close: (answer: unknown) => void = () => undefined;
        let report: DialogReports | undefined;
        const running = signaturesCommand({
          client,
          stamp,
          signatures,
          toast: () => undefined,
          onApplied: () => undefined,
          ask: (_: string, __: unknown, onUpdate?: DialogReports) => {
            report = onUpdate;
            return new Promise((settle) => {
              close = settle;
            });
          },
        }).run(CONTEXT);
        await vi.waitFor(() => {
          expect(report).toBeDefined();
        });
        // OPEN AND NOT YET SHOWN: nothing is checked.
        expect(sent.map((call) => call.id)).toStrictEqual(['document.signatures']);
        report?.({ shown: true }, (props) => replies.push(props));
        await vi.waitFor(() => {
          expect(sent.filter((call) => call.id === 'document.signedVersionVerifies')).toHaveLength(2);
        });
        // THE WHOLE-FILE SIGNATURE IS NOT CHECKED: the file is its signed version, and no button is offered for it.
        expect(sent.filter((call) => call.id === 'document.signedVersionVerifies').map((call) => call.params)).toStrictEqual([
          { docId: CONTEXT.docId, signedThrough: 18360 },
          { docId: CONTEXT.docId, signedThrough: 9000 },
        ]);
        // A REPLY FOR EACH CHECK, the one that failed too, since the window calls a signature changed only once it has
        // been looked for in the file; and it is never offered.
        const shown = { signatures: [WHOLE, SIGNATURE, FAILS], unreadable: false, fileChanged: false };
        await vi.waitFor(() => {
          expect(replies).toHaveLength(2);
        });
        expect(replies).toStrictEqual([
          { ...shown, verified: [18360], checked: [18360] },
          { ...shown, verified: [18360], checked: [18360, 9000] },
        ]);
        close(undefined);
        await running;
      });

      it('CONTROL: a window closed before its checks finish asks main for no more of them', async () => {
        const second = { ...SIGNATURE, signedThrough: 9000 };
        const sent: string[] = [];
        let close: (answer: unknown) => void = () => undefined;
        let report: DialogReports | undefined;
        const client = clientOver((id) => {
          sent.push(id);
          if (id === 'document.signatures') return Promise.resolve(ok({ signatures: [SIGNATURE, second], unreadable: false, fileChanged: false }));
          // THE FIRST CHECK ANSWERS ONLY AFTER THE WINDOW CLOSED.
          close(undefined);
          return new Promise((settle) => {
            setTimeout(() => {
              settle(ok({ verifies: true } as never));
            }, 0);
          });
        });
        const running = signaturesCommand({
          client,
          stamp,
          signatures,
          toast: () => undefined,
          onApplied: () => undefined,
          ask: (_: string, __: unknown, onUpdate?: DialogReports) => {
            report = onUpdate;
            return new Promise((settle) => {
              close = settle;
            });
          },
        }).run(CONTEXT);
        await vi.waitFor(() => {
          expect(report).toBeDefined();
        });
        report?.({ shown: true }, () => undefined);
        await running;
        await new Promise((settle) => setTimeout(settle, 10));
        expect(sent).toStrictEqual(['document.signatures', 'document.signedVersionVerifies']);
      });
    });
  });

  describe('documentPropertiesCommand (ADR-0283)', () => {
    const READ = {
      fields: { title: 'Old', author: 'Ada', subject: '', keywords: '', created: null, modified: null },
      has: { info: true, xmp: false },
      creator: null,
      producer: null,
      format: 'PDF-1.7',
      encryption: 'None',
      permissions: { print: true, copy: true, edit: true, annotate: true },
      pageCount: 1,
      firstPage: { width: 612, height: 792 },
      permanentId: null,
    };

    function answering(read: unknown = ok({ version: asDocVersion(1), information: READ })): {
      readonly client: ContractClient;
      readonly sent: { id: string; params: unknown }[];
    } {
      const sent: { id: string; params: unknown }[] = [];
      const client = clientOver((id, params) => {
        sent.push({ id, params });
        if (id === 'document.information') return Promise.resolve(read);
        if (id === 'document.fonts') return Promise.resolve(ok({ version: asDocVersion(1), fonts: [{ name: 'Arial', partial: true }], truncated: false }));
        return Promise.resolve(ok({ version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }));
      });
      return { client, sent };
    }

    it('opens the window over main’s reading and the fonts, and dispatches EXACTLY the six it answered', async () => {
      const { client, sent } = answering();
      const asked: unknown[] = [];
      const said: unknown[] = [];
      const edited = { ...READ.fields, title: 'New', modified: '2026-11-01T12:00:00Z' };
      await documentPropertiesCommand({
        client,
        toast: (_kind, message) => said.push(message),
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id, props) => {
          asked.push({ id, props });
          return Promise.resolve({ fields: edited });
        },
      }).run(CONTEXT);

      expect(asked).toStrictEqual([
        // THE SIZE IS THE OPEN DOCUMENT'S, as the context's own entry for it states (20 bytes in `CONTEXT`).
        { id: 'dialog.document-properties', props: { information: READ, fonts: [{ name: 'Arial', partial: true }], fontsTruncated: false, bytes: 20 } },
      ]);
      expect(sent.filter((each) => each.id === 'document.execute')).toStrictEqual([
        { id: 'document.execute', params: { docId: DOC, command: { kind: 'setDocumentInformation', fields: edited } } },
      ]);
      expect(said).toStrictEqual([TOAST_DOCUMENT_PROPERTIES_SET]);
    });

    it('CONTROL: the size moves with an unsaved edit: the window is given the document’s length as it stands now', async () => {
      const { client } = answering();
      const sizes: unknown[] = [];
      const ask = (_id: string, props: unknown): Promise<undefined> => {
        sizes.push((props as { readonly bytes: number }).bytes);
        return Promise.resolve(undefined);
      };
      const edited: CommandContext = {
        ...CONTEXT,
        version: asDocVersion(2),
        dirty: true,
        openDocuments: CONTEXT.openDocuments.map((open) => (open.docId === DOC ? { ...open, version: asDocVersion(2), byteLength: 4096 } : open)),
      };
      for (const context of [CONTEXT, edited]) {
        await documentPropertiesCommand({ client, toast: () => undefined, stamp, signatures, onApplied: () => undefined, ask }).run(context);
      }
      expect(sizes).toStrictEqual([20, 4096]);
    });

    it('CONTROL: the six answered unchanged, or the window dismissed, dispatch nothing', async () => {
      for (const answer of [{ fields: READ.fields }, undefined]) {
        const { client, sent } = answering();
        await documentPropertiesCommand({ client, toast: () => undefined, stamp, signatures, onApplied: () => undefined, ask: () => Promise.resolve(answer) }).run(
          CONTEXT,
        );
        expect(sent.map((each) => each.id).sort()).toStrictEqual(['document.fonts', 'document.information']);
      }
    });

    it('says a refused read and opens no window', async () => {
      const { client } = answering(err({ code: 'engine-unavailable' }));
      const asked: unknown[] = [];
      await documentPropertiesCommand({
        client,
        toast: () => undefined,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: (id) => {
          asked.push(id);
          return Promise.resolve(undefined);
        },
      }).run(CONTEXT);
      expect(asked).toStrictEqual(['dialog.command-problem']);
    });
  });

  describe('sanitizeDocumentCommand', () => {
    it('dispatches EXACTLY the parts the dialog answered', async () => {
      // THE LIST IS THE PAYLOAD'S WHOLE CONTENT, and a command that sent all
      // four whatever the dialog said would dispatch exactly as correctly and
      // flatten a form somebody meant to keep fillable.
      const { client, sent } = recordingClient();

      const said: unknown[] = [];
      await sanitizeDocumentCommand({
        client,
        toast: (_kind, message) => said.push(message),
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: () => Promise.resolve({ parts: ['javascript', 'embedded-files'] }),
      }).run(CONTEXT);
      expect(said).toStrictEqual([TOAST_ACTIVE_CONTENT_REMOVED]);

      expect(sent).toStrictEqual([
        {
          id: 'document.execute',
          params: {
            docId: DOC,
            command: { kind: 'sanitizeDocument', parts: ['javascript', 'embedded-files'] },
          },
        },
      ]);
    });

    it('CONTROL: a DISMISSED dialog dispatches nothing', async () => {
      const { client, sent } = recordingClient();

      const said: unknown[] = [];
      await sanitizeDocumentCommand({
        client,
        toast: (_kind, message) => said.push(message),
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: () => Promise.resolve(undefined),
      }).run(CONTEXT);

      expect([sent, said]).toStrictEqual([[], []]);
    });
  });

  describe('flattenFormCommand (F-F1, G1)', () => {
    const SELECTED = [
      { page: 0, index: 2, name: 'postcode' },
      { page: 1, index: 0, name: 'signed_on' },
    ];

    it('ASKS FIRST, then flattens the whole form at the version it asked at, then SAYS it did', async () => {
      const { client, sent } = recordingClient();
      const said: unknown[] = [];
      const asked: unknown[] = [];
      await flattenFormCommand({
        client,
        toast: (_kind, message) => said.push(message),
        stamp,
        signatures,
        onApplied: () => undefined,
        selectedFields: () => ({ fields: [], version: undefined }),
        ask: (id, props) => {
          // NOTHING SENT YET when the question opens: a dialog asked after the command would be a notice, not a question.
          asked.push({ id, props, sent: sent.length });
          return Promise.resolve({ flatten: true, scope: 'all' });
        },
      }).run(CONTEXT);

      // WITH NOTHING SELECTED the window is told so, and offers no choice.
      expect(asked).toStrictEqual([{ id: 'dialog.flatten-form', props: { selected: 0 }, sent: 0 }]);
      expect(sent).toStrictEqual([
        {
          id: 'document.execute',
          params: { docId: DOC, command: { kind: 'flattenFormFields', fields: 'all', version: CONTEXT.version } },
        },
      ]);
      expect(said).toStrictEqual([TOAST_FORM_FLATTENED]);
    });

    it('ONLY THE SELECTED FIELDS when that is chosen, named by their handles, and says so', async () => {
      const { client, sent } = recordingClient();
      const said: unknown[] = [];
      const asked: unknown[] = [];
      await flattenFormCommand({
        client,
        toast: (_kind, message) => said.push(message),
        stamp,
        signatures,
        onApplied: () => undefined,
        selectedFields: () => ({ fields: SELECTED, version: undefined }),
        ask: (_id, props) => {
          asked.push(props);
          return Promise.resolve({ flatten: true, scope: 'selected' });
        },
      }).run(CONTEXT);
      expect(asked).toStrictEqual([{ selected: 2 }]);
      expect(sent).toStrictEqual([
        {
          id: 'document.execute',
          // THE PLACES, without the names: the version is what refuses a walk that moved.
          params: {
            docId: DOC,
            command: {
              kind: 'flattenFormFields',
              fields: [
                { page: 0, index: 2 },
                { page: 1, index: 0 },
              ],
              version: CONTEXT.version,
            },
          },
        },
      ]);
      expect(said).toStrictEqual([TOAST_FIELDS_FLATTENED]);
    });

    it('the selected fields are flattened at the version their list was READ at, not the version on show (2026-10-19)', async () => {
      // A WRITE MOVED THE DOCUMENT TO 8 and the list is still the one read at 7: the fields' places are 7's, so the
      // command names 7 and the stale check judges it there, followed where this renderer's own write kept the walk.
      const { client, sent } = recordingClient();
      await flattenFormCommand({
        client,
        toast: () => undefined,
        stamp,
        signatures,
        onApplied: () => undefined,
        selectedFields: () => ({ fields: SELECTED, version: asDocVersion(7) }),
        ask: () => Promise.resolve({ flatten: true, scope: 'selected' }),
      }).run({ ...CONTEXT, version: asDocVersion(8) });
      expect(sent).toMatchObject([{ id: 'document.execute', params: { command: { kind: 'flattenFormFields', version: asDocVersion(7) } } }]);
    });

    it('CONTROL: with fields selected, choosing the whole form flattens the whole form', async () => {
      const { client, sent } = recordingClient();
      await flattenFormCommand({
        client,
        toast: () => undefined,
        stamp,
        signatures,
        onApplied: () => undefined,
        selectedFields: () => ({ fields: SELECTED, version: undefined }),
        ask: () => Promise.resolve({ flatten: true, scope: 'all' }),
      }).run(CONTEXT);
      expect(sent).toStrictEqual([
        {
          id: 'document.execute',
          params: { docId: DOC, command: { kind: 'flattenFormFields', fields: 'all', version: CONTEXT.version } },
        },
      ]);
    });

    it('CONTROL: a DISMISSED question dispatches nothing and says nothing', async () => {
      const { client, sent } = recordingClient();
      const said: unknown[] = [];
      await flattenFormCommand({
        client,
        toast: (_kind, message) => said.push(message),
        stamp,
        signatures,
        onApplied: () => undefined,
        selectedFields: () => ({ fields: SELECTED, version: undefined }),
        ask: () => Promise.resolve(undefined),
      }).run(CONTEXT);

      expect([sent, said]).toStrictEqual([[], []]);
    });

    it('CONTROL: a REFUSED flatten says its problem, never that the form was flattened', async () => {
      const said: unknown[] = [];
      const asked: string[] = [];
      const client = clientOver(() => Promise.resolve(err({ code: 'document-busy' as const })));
      await flattenFormCommand({
        client,
        toast: (_kind, message) => said.push(message),
        stamp,
        signatures,
        onApplied: () => undefined,
        selectedFields: () => ({ fields: [], version: undefined }),
        ask: (id) => {
          asked.push(id);
          return Promise.resolve(id === 'dialog.flatten-form' ? { flatten: true, scope: 'all' } : undefined);
        },
      }).run(CONTEXT);

      expect(said).toStrictEqual([]);
      expect(asked).toStrictEqual(['dialog.flatten-form', 'dialog.command-problem']);
    });
  });

  describe('resetFormCommand (the owner’s R23)', () => {
    type ResetDeps = Parameters<typeof resetFormCommand>[0];
    const deps = (client: ResetDeps['client'], said: unknown[], ask: ResetDeps['ask'], hasFields = true): ResetDeps => ({
      client,
      toast: (_kind, message) => said.push(message),
      stamp,
      signatures,
      onApplied: () => undefined,
      ask,
      hasFields,
    });

    it('ASKS FIRST, then sends exactly one resetWholeForm, then SAYS it did', async () => {
      const { client, sent } = recordingClient();
      const said: unknown[] = [];
      const asked: unknown[] = [];
      await resetFormCommand(
        deps(client, said, (id, props) => {
          // NOTHING SENT YET when the question opens.
          asked.push({ id, props, sent: sent.length });
          return Promise.resolve({ confirmed: true });
        }),
      ).run(CONTEXT);

      expect(asked).toStrictEqual([{ id: 'dialog.reset-form', props: {}, sent: 0 }]);
      expect(sent).toStrictEqual([{ id: 'document.execute', params: { docId: DOC, command: { kind: 'resetWholeForm' } } }]);
      expect(said).toStrictEqual([TOAST_FORM_RESET]);
    });

    it('CONTROL: a DISMISSED question dispatches nothing and says nothing', async () => {
      const { client, sent } = recordingClient();
      const said: unknown[] = [];
      await resetFormCommand(deps(client, said, () => Promise.resolve(undefined))).run(CONTEXT);
      expect([sent, said]).toStrictEqual([[], []]);
    });

    it('sits on the Forms ribbon’s Data group, and exists only while the document has a field', () => {
      const { client } = recordingClient();
      const ask = (): Promise<unknown> => Promise.resolve(undefined);
      const command = resetFormCommand(deps(client, [], ask));
      expect(command.placements).toStrictEqual([{ surface: 'ribbon', section: 'forms', group: GROUP_DATA, order: 99 }]);
      expect(command.when?.(CONTEXT)).toBe(true);
      // CONTROL: the same document with no field, and no document at all.
      expect(resetFormCommand(deps(client, [], ask, false)).when?.(CONTEXT)).toBe(false);
      expect(command.when?.({ ...CONTEXT, docId: undefined })).toBe(false);
    });
  });

  describe('what Detect, Flatten and Tab order say they do', () => {
    it('each carries a one sentence tip that names it, so the ribbon can show what the control does before it is pressed', () => {
      const { client } = recordingClient();
      const deps = {
        client,
        toast: () => undefined,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: () => Promise.resolve(undefined),
        markPlaces: () => undefined,
        orderByClicking: () => undefined,
        selectedFields: () => ({ fields: [], version: undefined }),
      };
      const tips = [detectFlatFieldsCommand(deps), flattenFormCommand(deps), tabOrderCommand(deps)].map((command) => command.tip);
      expect(tips).toStrictEqual([DETECT_FIELDS_TIP, FLATTEN_FORM_TIP, TAB_ORDER_TIP]);
      expect(EN[DETECT_FIELDS_TIP]).toMatch(/^Detect: /u);
      // THE OWNER'S OWN SENTENCE (G1), which names the control first as the others' do.
      expect(EN[FLATTEN_FORM_TIP]).toMatch(/^Flatten turns the form into an ordinary page\./u);
      expect(EN[TAB_ORDER_TIP]).toMatch(/^Tab order: /u);
    });
  });

  describe('tabOrderCommand (ADR-0193, ADR-0226 Decision 15)', () => {
    it('ASKS which order, then sets it on every page with ONE setTabOrder at the version it was asked at, then says it did', async () => {
      const { client, sent } = recordingClient();
      const said: unknown[] = [];
      const asked: string[] = [];
      await tabOrderCommand({
        client,
        toast: (_kind, message) => said.push(message),
        stamp,
        signatures,
        onApplied: () => undefined,
        orderByClicking: () => undefined,
        ask: (id) => {
          asked.push(`${id} after ${String(sent.length)} sent`);
          return Promise.resolve({ order: 'column' });
        },
      }).run(CONTEXT);

      expect(asked).toStrictEqual(['dialog.tab-order after 0 sent']);
      expect(sent).toStrictEqual([
        {
          id: 'document.execute',
          params: { docId: DOC, command: { kind: 'setTabOrder', pages: 'all', order: 'column', version: CONTEXT.version } },
        },
      ]);
      expect(said).toStrictEqual([TOAST_TAB_ORDER_SET]);
    });

    it('IN THE ORDER I CLICK sends nothing yet and puts the page into clicking, for this document at this version', async () => {
      const { client, sent } = recordingClient();
      const started: unknown[] = [];
      await tabOrderCommand({
        client,
        toast: () => undefined,
        stamp,
        signatures,
        onApplied: () => undefined,
        orderByClicking: (docId, version) => started.push({ docId, version }),
        ask: () => Promise.resolve({ order: 'click' }),
      }).run(CONTEXT);
      expect(sent).toStrictEqual([]);
      expect(started).toStrictEqual([{ docId: DOC, version: CONTEXT.version }]);
    });

    it('CONTROL: a dismissed question, and an answer that is not one of the orders, send nothing and start nothing', async () => {
      for (const answer of [undefined, { order: 'diagonal' }, {}]) {
        const { client, sent } = recordingClient();
        const said: unknown[] = [];
        const started: unknown[] = [];
        await tabOrderCommand({
          client,
          toast: (_kind, message) => said.push(message),
          stamp,
          signatures,
          onApplied: () => undefined,
          orderByClicking: () => started.push(true),
          ask: () => Promise.resolve(answer),
        }).run(CONTEXT);
        expect([sent, said, started]).toStrictEqual([[], [], []]);
      }
    });
  });

  describe('redactMatchesCommand', () => {
    it('dispatches the MARKING command, never the burn-in', async () => {
      // THE WHOLE DESIGN OF THE ROW, asserted as the command that was sent: a
      // find-and-redact that removed on the spot would leave the document
      // looking the same to any assertion about the dispatch count.
      const { client, sent } = recordingClient();

      await redactMatchesCommand({
        client,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: () => Promise.resolve({ query: 'Salary', pages: 'all' }),
      }).run(CONTEXT);

      expect(sent).toStrictEqual([
        {
          id: 'document.execute',
          params: {
            docId: DOC,
            command: { kind: 'markMatchesForRedaction', query: 'Salary', pages: 'all' },
          },
        },
      ]);
    });

    it('CONTROL: a DISMISSED dialog dispatches nothing', async () => {
      const { client, sent } = recordingClient();

      await redactMatchesCommand({
        client,
        stamp,
        signatures,
        onApplied: () => undefined,
        ask: () => Promise.resolve(undefined),
      }).run(CONTEXT);

      expect(sent).toStrictEqual([]);
    });
  });
});

describe('applyDocumentCommand stamps a creation command at the moment it is sent (ADR-0103)', () => {
  function sending(): { readonly client: ContractClient; readonly sent: unknown[] } {
    const sent: unknown[] = [];
    const client = clientOver((id, params) => {
      // THE COMMANDS SENT, and nothing a command READS first: a stamp dialog reads the font list before it opens.
      if (id === 'app.fontFamilies') return Promise.resolve(ok(FONTS));
      sent.push((params as { command: unknown }).command);
      return Promise.resolve(ok({ version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }));
    });
    return { client, sent };
  }

  it('a new mark goes out with the stamp deps.stamp answers WHEN it is sent', async () => {
    const { client, sent } = sending();
    let asked = 0;
    const deps = {
      client,
      ask: () => Promise.resolve(undefined),
      onApplied: () => undefined,
      signatures,
      // COUNTED, so the case shows the stamp is asked for at the send and not taken from a value
      // captured earlier — the time must be the send's.
      stamp: (): AnnotationStamp => {
        asked += 1;
        return { author: 'Priya Raman', created: '2026-09-24T09:38:00.000Z' };
      },
    };
    await applyDocumentCommand(deps, DOC, {
      kind: 'addAnnotation',
      page: 0,
      annotation: {
        type: 'square',
        rect: { x0: 10, y0: 20, x1: 110, y1: 70 },
        colour: [1, 0, 0],
        opacity: 1,
        borderWidth: 2,
      },
    });
    expect(asked).toBe(1);
    expect(sent).toStrictEqual([
      {
        kind: 'addAnnotation',
        page: 0,
        annotation: {
          type: 'square',
          rect: { x0: 10, y0: 20, x1: 110, y1: 70 },
          colour: [1, 0, 0],
          opacity: 1,
          borderWidth: 2,
        },
        stamp: { author: 'Priya Raman', created: '2026-09-24T09:38:00.000Z' },
      },
    ]);
  });

  it('two sends through ONE set of deps carry two stamps — the stamp is asked per send, never kept', async () => {
    // One send cannot tell *asked at the send* from *asked once and cached per deps*: both ask once. A clock
    // that answers differently each time can.
    const { client, sent } = sending();
    const times = ['2026-09-24T09:38:00.000Z', '2026-09-24T09:41:00.000Z'];
    const deps = {
      client,
      ask: () => Promise.resolve(undefined),
      signatures,
      onApplied: () => undefined,
      stamp: (): AnnotationStamp => ({ author: 'Priya Raman', created: times.shift() ?? 'exhausted' }),
    };
    const mark: Parameters<typeof applyDocumentCommand>[2] = {
      kind: 'addAnnotation',
      page: 0,
      annotation: { type: 'square', rect: { x0: 10, y0: 20, x1: 110, y1: 70 }, colour: [1, 0, 0], opacity: 1, borderWidth: 2 },
    };
    await applyDocumentCommand(deps, DOC, mark);
    await applyDocumentCommand(deps, DOC, mark);
    expect(sent.map((command) => (command as { stamp?: AnnotationStamp }).stamp?.created ?? null)).toStrictEqual([
      '2026-09-24T09:38:00.000Z',
      '2026-09-24T09:41:00.000Z',
    ]);
  });

  it('ROTATE acts on the pages ticked in the Organize grid, and on the page on show without any', async () => {
    // ADR-0104's `targetPages`, as a direct-dispatch command reads it. The ticked pages exclude the page on show (2),
    // so a command still reading `page` sends [2] here and reads differently. `deletePageCommand` reads the same
    // `targetPages` but now asks first (CR-COR-06), so its coverage is the dialog-opening loop below, not this one.
    const factory = rotatePageCommand;
    const kind = 'rotatePages';

    const ticked = sending();
    await factory({ client: ticked.client, ask: () => Promise.resolve(undefined), onApplied: () => undefined, stamp, signatures }).run({
      ...CONTEXT,
      page: 2,
      selectedPages: [0, 3],
    });
    expect(ticked.sent.map((command) => (command as { pages?: unknown }).pages), kind).toStrictEqual([[0, 3]]);

    const none = sending();
    await factory({ client: none.client, ask: () => Promise.resolve(undefined), onApplied: () => undefined, stamp, signatures }).run({
      ...CONTEXT,
      page: 2,
      selectedPages: [],
    });
    expect(none.sent.map((command) => (command as { pages?: unknown }).pages), kind).toStrictEqual([[2]]);
  });

  it('DELETE PAGE asks first and deletes nothing on a dismissal (CR-COR-06, owner 2026-10-06)', async () => {
    // R12. The context-menu *Delete page* and the ribbon's secondary *Delete page* button dispatched `deletePages`
    // on the first click, while the Delete key and the ribbon's *Delete…* asked. This proves the menu command now
    // shares `askToDeletePages`: it OPENS the dialog with the target pages, and — the control — a dismissal sends
    // nothing. Asserted as the call that was not made, because the document is untouched either way.
    const openedThenDismissed = sending();
    const dismissedOpens: unknown[] = [];
    await deletePageCommand({
      client: openedThenDismissed.client,
      ask: (id, props) => {
        dismissedOpens.push({ id, props });
        return Promise.resolve(undefined);
      },
      onApplied: () => undefined,
      stamp,
      signatures,
    }).run({ ...CONTEXT, page: 2, selectedPages: [0, 3] });
    expect(dismissedOpens).toStrictEqual([{ id: 'dialog.delete-pages', props: { pageCount: CONTEXT.pageCount, pages: [0, 3] } }]);
    expect(openedThenDismissed.sent).toStrictEqual([]);

    // AND ON AN ANSWER it dispatches exactly the answered pages, through the one path.
    const confirmed = sending();
    await deletePageCommand({
      client: confirmed.client,
      ask: () => Promise.resolve({ pages: [0, 3] }),
      onApplied: () => undefined,
      stamp,
      signatures,
    }).run({ ...CONTEXT, page: 2, selectedPages: [0, 3] });
    expect(confirmed.sent).toStrictEqual([{ kind: 'deletePages', pages: [0, 3] }]);
  });

  /**
   * DECISION D, at the one place every command leaves the renderer: a ticked stretch crosses as a RUN. The fixture has
   * a stretch and a lone page, so a dispatcher that sent the list as it came — the build before D — sends five numbers
   * where this asserts two entries. Read through `rotatePages`, the direct-dispatch command: `deletePages` crosses the
   * same `targetPages` run, now by way of the dialog field, which the dialog-opening loop below asserts.
   */
  it('a ticked stretch of pages crosses as one run, and a lone page as its number', async () => {
    const ticked = sending();
    await rotatePageCommand({ client: ticked.client, ask: () => Promise.resolve(undefined), onApplied: () => undefined, stamp, signatures }).run({
      ...CONTEXT,
      page: 2,
      selectedPages: [4, 5, 6, 7, 9],
    });
    expect(ticked.sent.map((command) => (command as { pages?: unknown }).pages)).toStrictEqual([[[4, 7], 9]]);
  });

  it('THE REST OF ORGANIZE reads `targetPages` too: duplicate and insert act, and the dialogs open on the ticked pages', async () => {
    // Work list 2026-09-26, item 4. Same fixture shape as the case above: page 2 on show, pages 0 and 3 ticked, so a
    // command still reading `page` gives 2 — or 3 for an insert — where these give the ticked pages.
    const ticked: CommandContext = { ...CONTEXT, page: 2, selectedPages: [0, 3] };
    const shown: CommandContext = { ...CONTEXT, page: 2, selectedPages: [] };

    for (const [context, pages, at] of [
      [ticked, [0, 3], 4],
      [shown, [2], 3],
    ] as const) {
      const duplicated = sending();
      await duplicatePageCommand({ client: duplicated.client, ask: () => Promise.resolve(undefined), onApplied: () => undefined, stamp, signatures }).run(context);
      expect(duplicated.sent).toStrictEqual([{ kind: 'duplicatePage', pages }]);

      // THE DIALOG OPENS AFTER THE LAST TARGET PAGE, which is the page on show when nothing is ticked (O3), and what
      // it answers is what is sent.
      const inserted = sending();
      const asked: unknown[] = [];
      await insertBlankPageCommand({
        client: inserted.client,
        ask: (id, props) => {
          asked.push({ id, props });
          // A COUNT THAT IS NOT THE DEFAULT, so a command that dropped the dialog's count and sent 1 fails (EEEEEEEE-1).
          return Promise.resolve({ at, count: at + 1 });
        },
        onApplied: () => undefined,
        stamp,
        signatures,
      }).run(context);
      expect(asked).toStrictEqual([{ id: 'dialog.insert-blank-page', props: { pageCount: CONTEXT.pageCount, page: at - 1 } }]);
      expect(inserted.sent).toStrictEqual([{ kind: 'insertBlankPage', at, count: at + 1 }]);

      // EVERY PAGE DIALOG is opened with the same pages; a dismissal sends nothing, so only the props are read.
      for (const [factory, also] of [
        [cropPagesCommand, {}],
        [resizePagesCommand, {}],
        // THE STAMP DIALOGS also carry this computer's fonts (ADR-0235).
        [headerFooterCommand, { fonts: FONTS }],
        [batesNumberCommand, { fonts: FONTS }],
        [watermarkPagesCommand, { fonts: FONTS }],
        [pageTransitionCommand, {}],
      ] as const) {
        const opened: unknown[] = [];
        const quiet = sending();
        await factory({
          client: quiet.client,
          toast: () => undefined,
          ask: (_id, props) => {
            opened.push(props);
            return Promise.resolve(undefined);
          },
          onApplied: () => undefined,
          stamp,
          signatures,
        }).run(context);
        expect(opened).toStrictEqual([{ pages, ...also }]);
        expect(quiet.sent).toStrictEqual([]);
      }

      // THE RANGE DIALOGS start with the same pages, and keep the bound beside them. `deletePageCommand` joins them
      // since CR-COR-06 (2026-10-06): the *Delete page* menu item and secondary button open the same dialog filled
      // with the target pages rather than deleting on the first click.
      for (const factory of [deletePagesCommand, deletePageCommand, extractPagesCommand]) {
        const opened: unknown[] = [];
        const quiet = sending();
        await factory({
          client: quiet.client,
          ask: (_id, props) => {
            opened.push(props);
            return Promise.resolve(undefined);
          },
          onApplied: () => undefined,
          toast: () => undefined,
          stamp,
          signatures,
          settleMarks: NOTHING_MARKED,
        }).run(context);
        expect(opened).toStrictEqual([{ pageCount: CONTEXT.pageCount, pages }]);
      }
    }
  });

  it('CONTROL: a command that creates nothing goes out with no stamp', async () => {
    const { client, sent } = sending();
    await applyDocumentCommand(
      { client, ask: () => Promise.resolve(undefined), onApplied: () => undefined, stamp, signatures },
      DOC,
      { kind: 'rotatePages', pages: [0], quarterTurns: 1 },
    );
    expect(sent).toStrictEqual([{ kind: 'rotatePages', pages: [0], quarterTurns: 1 }]);
  });
});

/**
 * Every file writer in this module, through `confirmWritten`.
 *
 * ## One table, because a writer that stops confirming is otherwise green
 *
 * The cases above each assert what their writer SENDS, and nearly all of them hand it `toast: () => undefined` — so a
 * writer that wrote the file and said nothing passed every one of them. Here each writer runs to a successful write
 * with a recording toast, and the row asserts three things only the confirming path produces: the writer's own
 * message, a *Show in folder* action, and that the action — and nothing before it — asks main to reveal the handle the
 * write answered. A writer that confirmed with a neighbour's message, or confirmed through `confirmDone` with no
 * action, fails its row.
 */
describe('every file write confirms, and its Show in folder reveals the file the write answered', () => {
  interface Said {
    readonly kind: string;
    readonly message: string;
    readonly action: ToastAction | undefined;
  }

  /** A client answering each channel from `answers` and refusing any other, with a toast and dialogs that record. */
  function writing(answers: Readonly<Record<string, unknown>>, dialogAnswers: readonly unknown[]) {
    const sent: { id: string; params: unknown }[] = [];
    const said: Said[] = [];
    const asked: string[] = [];
    const queued = [...dialogAnswers];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      if (id === 'file.reveal') return Promise.resolve(ok({ revealed: true }));
      const answer = answers[id];
      if (answer === undefined) throw new Error(`this writer's fixture answers no ${id}`);
      return Promise.resolve(ok(answer));
    });
    const deps = {
      client,
      stamp,
      signatures,
      onApplied: () => undefined,
      toast: (kind: string, message: MessageKey, action?: ToastAction) => {
        said.push({ kind, message, action });
      },
      ask: (id: string) => {
        asked.push(id);
        return Promise.resolve(queued.shift());
      },
      recogniseFirst: NOTHING_RECOGNISED,
      ...NO_SCANS,
      settleMarks: NOTHING_MARKED,
      track: () => ({ signal: new AbortController().signal, step: () => undefined, end: () => undefined }),
      docusignReady: () => true,
    };
    return { deps, sent, said, asked };
  }

  type Deps = ReturnType<typeof writing>['deps'];
  const COPIED = { kind: 'copied', bytes: 9, written: WRITTEN } as const;
  const SPLIT = { kind: 'split', files: 2, written: WRITTEN } as const;

  const rows: readonly {
    readonly name: string;
    readonly message: MessageKey;
    readonly answers: Readonly<Record<string, unknown>>;
    readonly dialogs: readonly unknown[];
    readonly run: (deps: Deps) => void | Promise<void>;
  }[] = [
    {
      name: 'a snapshot',
      message: TOAST_SNAPSHOT_SAVED,
      answers: { 'document.snapshotRegion': COPIED },
      dialogs: [],
      run: (deps) => snapshotRegion(deps, DOC, 3, { x0: 0, y0: 0, x1: 10, y1: 10 }, 2),
    },
    {
      name: 'extracted pages',
      message: TOAST_PAGES_SAVED,
      answers: { 'document.extract': COPIED },
      dialogs: [{ pages: [0] }],
      run: (deps) => extractPagesCommand(deps).run(CONTEXT),
    },
    {
      name: 'a split',
      message: TOAST_FILES_SAVED,
      answers: { 'document.split': SPLIT },
      dialogs: [{ groups: [[0], [1]] }],
      run: (deps) => splitDocumentCommand(deps).run(CONTEXT),
    },
    {
      name: 'page images',
      message: TOAST_IMAGES_SAVED,
      answers: { 'document.exportPageImages': SPLIT },
      dialogs: [{ pages: [0], format: 'png', dpi: 72, quality: 90 }],
      run: (deps) => exportPageImagesCommand(deps).run(CONTEXT),
    },
    {
      name: 'text',
      message: TOAST_TEXT_SAVED,
      answers: { 'document.exportText': COPIED },
      dialogs: [{ pages: [0] }],
      run: (deps) => exportTextCommand(deps).run(CONTEXT),
    },
    {
      name: 'text with layout',
      message: TOAST_TEXT_SAVED,
      answers: { 'document.exportText': COPIED },
      dialogs: [{ pages: [0] }],
      run: (deps) => exportLayoutTextCommand(deps).run(CONTEXT),
    },
    {
      name: 'Word',
      message: TOAST_WORD_SAVED,
      answers: { 'document.exportWord': COPIED },
      dialogs: [{ mode: 'text', pages: [0], reading: 'typed' }],
      run: (deps) => exportWordCommand(deps).run(CONTEXT),
    },
    {
      name: 'PowerPoint',
      message: TOAST_POWERPOINT_SAVED,
      answers: { 'document.exportPowerPoint': { ...COPIED, fellBack: [], fellBackCount: 0 } },
      dialogs: [{ mode: 'exact', pages: [0] }],
      run: (deps) => exportPowerPointCommand({ ...deps, recognisePages: NO_PAGES_TO_RECOGNISE }).run(CONTEXT),
    },
    {
      name: 'Excel',
      message: TOAST_EXCEL_SAVED,
      answers: {
        'document.pageTables': { version: asDocVersion(5), pageCount: 10, tables: [], truncated: false },
        'document.exportExcel': { ...COPIED, tablesLeftOut: 0 },
      },
      dialogs: [{ kind: 'export', layout: 'one-sheet', engine: 'automatic', edits: [], pages: [0] }],
      run: (deps) => exportExcelCommand(deps).run(CONTEXT),
    },
    {
      // A TABLE THE SERVICE READ AND THIS BUILD COULD NOT PLACE is said, never dropped without a word (AAAAAAAA-6); the
      // case above, with none left out, is the control that this sentence is the count's doing.
      name: 'Excel with tables left out',
      message: TOAST_EXCEL_SAVED_TABLES_LEFT_OUT,
      answers: {
        'document.pageTables': { version: asDocVersion(5), pageCount: 10, tables: [], truncated: false },
        'document.exportExcel': { ...COPIED, tablesLeftOut: 2 },
      },
      dialogs: [{ kind: 'export', layout: 'one-sheet', engine: 'automatic', edits: [], pages: [0] }],
      run: (deps) => exportExcelCommand(deps).run(CONTEXT),
    },
    {
      name: 'PDF/A',
      message: TOAST_PDFA_SAVED,
      answers: { 'document.exportPdfa': { ...COPIED, leftOut: [], leftOutMore: 0, otherLeftOut: 0, tagsDropped: false } },
      dialogs: [{ level: '2b' }],
      run: (deps) => exportPdfaCommand(deps).run(CONTEXT),
    },
    {
      name: 'a smaller copy',
      message: TOAST_SMALLER_COPY_SAVED,
      answers: {
        'document.optimizeMeasure': { kind: 'measured', version: asDocVersion(7), before: 200, after: 100, step: 0, fits: true },
        'document.optimize': { ...COPIED, before: 200 },
      },
      dialogs: [{ kind: 'measure', target: { kind: 'setting', setting: 'high' } }, { kind: 'save' }],
      run: (deps) => optimizeCommand({ ...deps, settings: new SettingsStore(new SettingsRegistry(ALL_SETTINGS)) }).run(CONTEXT),
    },
    ...([
      ['JSON', exportFormDataJsonCommand],
      ['XFDF', exportFormDataXfdfCommand],
      ['FDF', exportFormDataFdfCommand],
    ] as const).map(([format, build]) => ({
      name: `form data as ${format}`,
      message: TOAST_FORM_DATA_SAVED,
      answers: { 'document.exportFormData': COPIED },
      dialogs: [],
      run: (deps: Deps) => build(deps).run(CONTEXT),
    })),
    {
      name: 'a copy',
      message: TOAST_COPY_SAVED,
      answers: { 'document.saveCopy': COPIED },
      dialogs: [],
      run: (deps) => saveCopyCommand(deps).run(CONTEXT),
    },
    {
      name: "DocuSign's signed copy",
      message: TOAST_SIGNED_COPY_SAVED,
      answers: { 'docusign.retrieve': COPIED },
      dialogs: [],
      run: (deps) => docusignRetrieveCommand(deps).run(CONTEXT),
    },
  ];

  it.each(rows.map((row) => [row.name, row] as const))('%s', async (_name, row) => {
    const { deps, sent, said, asked } = writing(row.answers, row.dialogs);

    await row.run(deps);

    // NO PROBLEM WAS RAISED: every dialog opened is the writer's own question, answered from the row.
    expect(asked).toHaveLength(row.dialogs.length);
    expect(said.map(({ kind, message }) => [kind, message])).toStrictEqual([['done', row.message]]);
    expect(said[0]?.action?.label).toBe(TOAST_SHOW_IN_FOLDER);
    // NOTHING IS REVEALED UNTIL THE ACTION RUNS, and then exactly the handle the write answered.
    expect(sent.some((call) => call.id === 'file.reveal')).toBe(false);
    said[0]?.action?.run();
    expect(sent.at(-1)).toStrictEqual({ id: 'file.reveal', params: { handle: WRITTEN } });
  });
});

/**
 * ADR-0149 Decision 4, the renderer's half: main refused an edit of a signed document without changing it, and the
 * one dispatcher asks the person. Main's half — that nothing changed, and that agreed it applies — is
 * `apps/desktop/src/documentCommands.test.ts`' *an edit that would break a signature*.
 */
describe('a change main answers certified for (ADR-0291)', () => {
  const ROTATE: DispatchableCommand = { kind: 'rotatePages', pages: [0], quarterTurns: 1 };
  const DETAIL = { level: 'no-changes', signer: 'Grace Hopper' } as const;

  /** Main for a certified document: `certified` whatever is sent, and `editCopy` answering `copy`. */
  function certifiedMain(copy: unknown = { kind: 'cancelled' }): { client: ContractClient; sent: { id: string; params: unknown }[] } {
    const sent: { id: string; params: unknown }[] = [];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      if (id === 'document.editCopy') return Promise.resolve(ok(copy as never));
      if (id !== 'document.execute') throw new Error(`this fixture has no answer for ${id}`);
      return Promise.resolve(err({ code: 'certified' as const, detail: DETAIL }));
    });
    return { client, sent };
  }

  function answering(answer: unknown): { ask: (id: string, props: unknown) => Promise<unknown>; asked: { id: string; props: unknown }[] } {
    const asked: { id: string; props: unknown }[] = [];
    return {
      asked,
      ask: (id, props) => {
        asked.push({ id, props });
        return Promise.resolve(id === 'dialog.certified-edit' ? answer : undefined);
      },
    };
  }

  it('asks the certified window with the level and the certifier, and WORK ON A COPY sends the command to a copy', async () => {
    // THE COPY AFTER THE EDIT IS VERSION 2, AND ITS FILE HOLDS VERSION 1: the edit is unsaved in the copy.
    const copy = { kind: 'edited', docId: asDocId('doc-copy'), version: 2, savedVersion: 1, byteLength: 2048, name: 'copy.pdf', historyDropped: 0, boxed: [], more: 0 };
    const { client, sent } = certifiedMain(copy);
    const { ask, asked } = answering('copy');
    const opened: unknown[] = [];

    const moved = await applyDocumentCommand(
      {
        client,
        ask,
        stamp,
        signatures: {
          warn: () => true,
          reread: () => undefined,
          onOpened: (document, line, savedVersion) => opened.push({ document, line, savedVersion }),
        },
        onApplied: () => undefined,
      },
      DOC,
      ROTATE,
    );

    expect(moved).toBe(false);
    expect(asked).toStrictEqual([{ id: 'dialog.certified-edit', props: DETAIL }]);
    expect(sent).toStrictEqual([
      { id: 'document.execute', params: { docId: DOC, command: ROTATE } },
      { id: 'document.editCopy', params: { docId: DOC, command: ROTATE } },
    ]);
    // THE COPY OPENS WITH ITS LINE (ADR-0291's amendment): not certified, the original's certifier named.
    expect(opened).toStrictEqual([
      {
        document: { docId: asDocId('doc-copy'), version: 2, byteLength: 2048, name: 'copy.pdf' },
        line: { kind: 'uncertified-copy', signer: 'Grace Hopper' },
        // OPENED AS ITS FILE HOLDS IT, so the tab reads unsaved: the version on show is not the saved one.
        savedVersion: 1,
      },
    ]);
  });

  it('NEVER sends the command again agreed, and the warning turned off does not skip the window', async () => {
    const { client, sent } = certifiedMain();
    const { ask, asked } = answering(undefined);
    const kept: string[] = [];

    const moved = await applyDocumentCommand(
      { client, ask, stamp, signatures: { warn: () => false, reread: () => undefined, onOpened: () => undefined }, onApplied: () => undefined },
      DOC,
      ROTATE,
      {
        keep: (error) => {
          kept.push(error.code);
          return true;
        },
      },
    );

    expect(moved).toBe(false);
    // CANCEL: one send, no agreed resend, and the caller is told so it keeps what was typed.
    expect(sent).toStrictEqual([{ id: 'document.execute', params: { docId: DOC, command: ROTATE } }]);
    expect(asked.map((each) => each.id)).toStrictEqual(['dialog.certified-edit']);
    expect(kept).toStrictEqual(['certified']);
  });

  it('CONTROL: the signed-edit question is not the one asked, so the certified window is the answer’s own', async () => {
    const { client } = certifiedMain();
    const { ask, asked } = answering(undefined);
    await applyDocumentCommand({ client, ask, stamp, signatures: { warn: () => true, reread: () => undefined, onOpened: () => undefined }, onApplied: () => undefined }, DOC, ROTATE);
    expect(asked.map((each) => each.id)).not.toContain('dialog.signed-edit');
    expect(asked.map((each) => each.id)).not.toContain('dialog.command-problem');
  });
});

describe('an edit main answers breaks-signatures for (ADR-0149)', () => {
  const SANITIZE: DispatchableCommand = { kind: 'sanitizeDocument', parts: ['javascript'] };
  const COPY = asDocId('doc-copy');
  const APPLIED = {
    version: asDocVersion(5),
    byteLength: 4096,
    historyDropped: 0,
    boxed: [],
    more: 0,
    unsealedCopies: [],
    unsealedUndoCopies: 0,
    skippedPages: [],
    changedPages: 'all' as const,
  };

  /** Main as ADR-0149 has it: `breaks-signatures` until the edit is sent agreed, and `editCopy` answering `copy`. */
  function signedMain(copy: unknown = { kind: 'cancelled' }): {
    client: ContractClient;
    sent: { id: string; params: unknown }[];
  } {
    const sent: { id: string; params: unknown }[] = [];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      if (id === 'document.editCopy') return Promise.resolve(ok(copy as never));
      if (id !== 'document.execute') throw new Error(`this fixture has no answer for ${id}`);
      const agreed = (params as { breakSignatures?: boolean }).breakSignatures === true;
      return Promise.resolve(agreed ? ok(APPLIED) : err({ code: 'breaks-signatures' as const }));
    });
    return { client, sent };
  }

  /** Answers the signatures question with `answer`, and records every dialog opened. */
  function answering(answer: unknown): { ask: (id: string, props: unknown) => Promise<unknown>; asked: string[] } {
    const asked: string[] = [];
    return {
      asked,
      ask: (id) => {
        asked.push(id);
        return Promise.resolve(id === 'dialog.signed-edit' ? answer : undefined);
      },
    };
  }

  /** The copy's opener, recording what it was handed. */
  function opening(warn = true): { signatures: SignedEditing; opened: unknown[]; lines: unknown[] } {
    const opened: unknown[] = [];
    // THE CERTIFICATION LINE each copy was opened with (ADR-0291's amendment), apart, so `opened` keeps its meaning.
    const lines: unknown[] = [];
    return {
      opened,
      lines,
      signatures: {
        warn: () => warn,
        reread: () => undefined,
        onOpened: (document, line) => {
          opened.push(document);
          lines.push(line);
        },
      },
    };
  }

  it('CHANGE THIS DOCUMENT sends the SAME command again, agreed, and the document moves', async () => {
    const { client, sent } = signedMain();
    const { ask, asked } = answering('this');
    const applied: Applied[] = [];
    const { signatures: signed, opened } = opening();

    const moved = await applyDocumentCommand(
      { client, ask, stamp, signatures: signed, onApplied: (next) => applied.push(next) },
      DOC,
      SANITIZE,
    );

    expect(moved).toBe(true);
    expect(asked).toStrictEqual(['dialog.signed-edit']);
    expect(sent).toStrictEqual([
      { id: 'document.execute', params: { docId: DOC, command: SANITIZE } },
      { id: 'document.execute', params: { docId: DOC, command: SANITIZE, breakSignatures: true } },
    ]);
    expect(applied).toStrictEqual([APPLIED]);
    expect(opened).toStrictEqual([]);
  });

  it('WORK ON A COPY sends the command to a copy, opens it as a tab, and never sends it to the original again', async () => {
    const copy = {
      kind: 'edited',
      docId: COPY,
      version: 2,
      savedVersion: 1,
      byteLength: 2048,
      name: 'signed copy.pdf',
      historyDropped: 0,
      boxed: [],
      more: 0,
    };
    const { client, sent } = signedMain(copy);
    const { ask, asked } = answering('copy');
    const applied: Applied[] = [];
    const { signatures: signed, opened, lines } = opening();

    const moved = await applyDocumentCommand(
      { client, ask, stamp, signatures: signed, onApplied: (next) => applied.push(next) },
      DOC,
      SANITIZE,
    );

    // THE ORIGINAL DID NOT MOVE, so its caller is told so and its view is not reopened.
    expect(moved).toBe(false);
    expect(applied).toStrictEqual([]);
    expect(sent).toStrictEqual([
      { id: 'document.execute', params: { docId: DOC, command: SANITIZE } },
      { id: 'document.editCopy', params: { docId: DOC, command: SANITIZE } },
    ]);
    expect(opened).toStrictEqual([{ docId: COPY, version: 2, byteLength: 2048, name: 'signed copy.pdf' }]);
    // CONTROL for the certified route's line: a SIGNED document's copy is opened with none, since nothing certified it.
    expect(lines).toStrictEqual([undefined]);
    expect(asked).toStrictEqual(['dialog.signed-edit']);
  });

  it('a copy whose edit drew BOXES says so over it, as the direct route does (SSSSSSS-22: no case reached this)', async () => {
    const boxed = [{ character: '中', page: 0 }];
    const { client } = signedMain({
      kind: 'edited',
      docId: COPY,
      version: 2,
      savedVersion: 1,
      byteLength: 2048,
      name: 'signed copy.pdf',
      historyDropped: 0,
      boxed,
      more: 2,
    });
    const asked: { id: string; props: unknown }[] = [];
    const ask = (id: string, props: unknown): Promise<unknown> => {
      asked.push({ id, props });
      return Promise.resolve(id === 'dialog.signed-edit' ? 'copy' : undefined);
    };
    await applyDocumentCommand({ client, ask, stamp, signatures: opening().signatures, onApplied: () => undefined }, DOC, SANITIZE);
    // CONTROL: the case above, whose copy drew none, asks only the signed-edit question.
    expect(asked).toStrictEqual([
      { id: 'dialog.signed-edit', props: expect.anything() as unknown },
      { id: 'dialog.boxed-characters', props: { from: 'edit', boxed, more: 2 } },
    ]);
  });

  it('a copy whose edit was refused is still OPENED, and the refusal is said over it', async () => {
    const copy = {
      kind: 'edit-refused',
      docId: COPY,
      version: 1,
      byteLength: 1024,
      name: 'signed copy.pdf',
      problem: { code: 'text-not-writable', detail: { characters: '中' } },
    };
    const { client } = signedMain(copy);
    const { ask, asked } = answering('copy');
    const { signatures: signed, opened } = opening();

    await applyDocumentCommand({ client, ask, stamp, signatures: signed, onApplied: () => undefined }, DOC, SANITIZE);

    expect(opened).toHaveLength(1);
    expect(asked).toStrictEqual(['dialog.signed-edit', 'dialog.command-problem']);
  });

  it('CANCEL sends nothing more and reports nothing — the caller is told, so it can keep what was typed', async () => {
    const { client, sent } = signedMain();
    const { ask, asked } = answering(undefined);
    const kept: string[] = [];

    const moved = await applyDocumentCommand(
      { client, ask, stamp, signatures, onApplied: () => undefined },
      DOC,
      SANITIZE,
      {
        keep: (error) => {
          kept.push(error.code);
          return true;
        },
      },
    );

    expect(moved).toBe(false);
    expect(sent).toHaveLength(1);
    expect(asked).toStrictEqual(['dialog.signed-edit']);
    expect(kept).toStrictEqual(['breaks-signatures']);
  });

  it('a DISMISSED copy picker is a Cancel too: nothing opened, nothing reported, the caller told', async () => {
    const { client, sent } = signedMain({ kind: 'cancelled' });
    const { ask, asked } = answering('copy');
    const kept: string[] = [];
    const { signatures: signed, opened } = opening();

    await applyDocumentCommand({ client, ask, stamp, signatures: signed, onApplied: () => undefined }, DOC, SANITIZE, {
      keep: (error) => {
        kept.push(error.code);
        return true;
      },
    });

    expect(sent.map((call) => call.id)).toStrictEqual(['document.execute', 'document.editCopy']);
    expect(opened).toStrictEqual([]);
    expect(asked).toStrictEqual(['dialog.signed-edit']);
    expect(kept).toStrictEqual(['breaks-signatures']);
  });

  it('WITH THE WARNING TURNED OFF nobody is asked: the command is sent again agreed', async () => {
    const { client, sent } = signedMain();
    const { ask, asked } = answering('copy');
    const { signatures: unwarned } = opening(false);

    const moved = await applyDocumentCommand(
      { client, ask, stamp, signatures: unwarned, onApplied: () => undefined },
      DOC,
      SANITIZE,
    );

    expect(moved).toBe(true);
    expect(asked).toStrictEqual([]);
    expect(sent.at(-1)).toStrictEqual({
      id: 'document.execute',
      params: { docId: DOC, command: SANITIZE, breakSignatures: true },
    });
  });

  it('CONTROL: an edit main applies at once is never asked about, and is sent exactly once', async () => {
    const sent: unknown[] = [];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      return Promise.resolve(ok(APPLIED));
    });
    const { ask, asked } = answering('this');

    expect(await applyDocumentCommand({ client, ask, stamp, signatures, onApplied: () => undefined }, DOC, SANITIZE)).toBe(true);
    expect(sent).toHaveLength(1);
    expect(asked).toStrictEqual([]);
  });
});

/**
 * The read on open (ADR-0271 section 5), through the real schemas: each run named once, in reads of `MAX_BLOCK_FACE_RUNS`, a
 * block in a form asked about in its form, and only an answer at the block's own version counts.
 */
describe('readBlockFaces', () => {
  const STYLE = { size: 10, colour: { r: 0, g: 0, b: 0 }, serif: false, mono: false, italic: false, bold: false };
  const box = { x0: 0, y0: 0, x1: 10, y1: 10 };
  const AT_FOUR: BlocksRead = { version: asDocVersion(4), rewrite: 'operators' };
  const ARIMO = { family: 'Arimo', weight: 400, italic: false, styles: ['regular' as const, 'bold' as const] };
  const font = (own: boolean) => ({ own, chosen: ARIMO, candidates: [ARIMO] });

  /** A block of `count` runs, its first also on a line of its own, so a read naming runs by line would ask twice. */
  function blockOf(count: number, form?: TextBlock['form']): TextBlock {
    const runs = Array.from({ length: count }, (_, index) => ({ index, text: 'w', style: STYLE }));
    return {
      box,
      lines: [
        { runs: runs.slice(0, 1), box, soft: false, baseline: box.y0 },
        { runs, box, soft: false, baseline: box.y0 },
      ],
      style: STYLE,
      shape: { align: 'left', firstIndent: 0 },
      ...(form === undefined ? {} : { form }),
    };
  }

  it('names each run ONCE, maps every place to its run, and asks about a block in a form in that form', async () => {
    const asked: unknown[] = [];
    const client = clientOver((_id, params) => {
      asked.push(params);
      return Promise.resolve(ok({ version: asDocVersion(4), fonts: [font(false)], runs: [0, null, 0] }));
    });
    const read = await readBlockFaces(client, DOC, 3, blockOf(3), AT_FOUR);
    expect(asked).toStrictEqual([{ docId: DOC, page: 3, indices: [0, 1, 2], version: asDocVersion(4) }]);
    expect(read.fonts).toStrictEqual([font(false)]);
    expect([...read.runs]).toStrictEqual([[0, 0], [2, 0]]);
    // CONTROL: the page's own block above named no form, so the path here is the block's and not a constant.
    await readBlockFaces(client, DOC, 3, blockOf(3, [{ name: 'Fm1', occurrence: 0 }]), AT_FOUR);
    expect(asked.at(-1)).toStrictEqual({ docId: DOC, page: 3, indices: [0, 1, 2], form: [{ name: 'Fm1', occurrence: 0 }], version: asDocVersion(4) });
  });

  it('asks ONCE per block and read, however often the block is opened, and again for a new read (ADR-0274)', async () => {
    let asks = 0;
    const client = clientOver(() => {
      asks += 1;
      return Promise.resolve(ok({ version: asDocVersion(4), fonts: [font(false)], runs: [0] }));
    });
    const read: BlocksRead = { version: asDocVersion(4), rewrite: 'operators' };
    // FIVE FIRST PRESSES on one block of one read: the measured shape, a read at every one.
    for (let press = 0; press < 5; press += 1) await readBlockFaces(client, DOC, 0, blockOf(1), read);
    expect(asks).toBe(1);
    // A NEW READ, a new version of the page: its blocks are asked about again.
    await readBlockFaces(client, DOC, 0, blockOf(1), { version: asDocVersion(5), rewrite: 'operators' });
    expect(asks).toBe(2);
  });

  it('a block past one read asks in reads of MAX_BLOCK_FACE_RUNS, and the second read’s places follow the first’s fonts', async () => {
    const asked: number[][] = [];
    const client = clientOver((_id, params) => {
      const { indices } = params as { indices: number[] };
      asked.push(indices);
      return Promise.resolve(ok({ version: asDocVersion(4), fonts: [font(asked.length === 1)], runs: indices.map(() => 0) }));
    });
    const read = await readBlockFaces(client, DOC, 0, blockOf(MAX_BLOCK_FACE_RUNS + 2), AT_FOUR);
    expect(asked.map((indices) => indices.length)).toStrictEqual([MAX_BLOCK_FACE_RUNS, 2]);
    expect(read.fonts.map((each) => each.own)).toStrictEqual([true, false]);
    expect([read.runs.get(MAX_BLOCK_FACE_RUNS - 1), read.runs.get(MAX_BLOCK_FACE_RUNS), read.runs.get(MAX_BLOCK_FACE_RUNS + 1)]).toStrictEqual([0, 1, 1]);
  });

  it('an answer at ANOTHER version, or a refusal, is no faces', async () => {
    const moved = clientAnswering('document.blockFaces', { version: asDocVersion(5), fonts: [font(true)], runs: [0] });
    expect(await readBlockFaces(moved, DOC, 0, blockOf(1), AT_FOUR)).toBe(NO_BLOCK_FACES);
    expect(await readBlockFaces(clientFailing('document-poisoned'), DOC, 0, blockOf(1), AT_FOUR)).toBe(NO_BLOCK_FACES);
    // CONTROL: the same answer at the block's own version is read.
    const same = clientAnswering('document.blockFaces', { version: asDocVersion(4), fonts: [font(true)], runs: [0] });
    expect((await readBlockFaces(same, DOC, 0, blockOf(1), AT_FOUR)).runs.get(0)).toBe(0);
  });
});

/**
 * A COMMAND THAT NEEDS THE PAGE COUNT IS OFFERED ONLY ONCE IT IS KNOWN (GGGGGGGG-2): right after an open the count arrives
 * after the document, and Insert blank pages, offered under `hasDocument`, ran into its own `pageCount === undefined`
 * guard and opened nothing — the comments walk waited 30 and 60 s for a dialog that was never asked for.
 */
describe('commands that need the page count', () => {
  it('Insert blank pages is hidden while the count is unknown, and opens its dialog once it is known', async () => {
    const asked: string[] = [];
    const command = insertBlankPageCommand({
      // NOTHING IS SENT: the dialog is dismissed, so a client that refuses every call is the honest one.
      client: clientOver(() => Promise.reject(new Error('nothing is sent when the dialog is dismissed'))),
      ask: (id) => {
        asked.push(id);
        return Promise.resolve(undefined);
      },
      onApplied: () => undefined,
      stamp,
      signatures,
    });
    const loading: CommandContext = { ...CONTEXT, pageCount: undefined };
    expect(command.when?.(loading)).toBe(false);
    // CONTROL: with the count, it is offered and its run asks the dialog.
    expect(command.when?.(CONTEXT)).toBe(true);
    await command.run(CONTEXT);
    expect(asked).toStrictEqual(['dialog.insert-blank-page']);
  });

  /**
   * THE CLASS, by the source: every command whose `run` returns at a `pageCount === undefined` guard, or recognises or
   * exports through the helpers that do, is offered under `hasPages` or a predicate that reads the count itself. A
   * command written tomorrow with the guard and the weaker predicate fails here, naming itself.
   */
  it('every command whose run needs the count is offered under a predicate that knows it', () => {
    const offenders: string[] = [];
    const checked: string[] = [];
    for (const source of [DOCUMENT_COMMANDS_SOURCE, IMPORT_MARKDOWN_SOURCE, FIELD_ARRANGE_SOURCE]) {
      for (const block of source.split(/\n {4}id: '/u).slice(1)) {
        const id = block.slice(0, block.indexOf("'"));
        const needs = /context\.pageCount === undefined|recognisedBeforeExport\(|runTextExport\(/u.test(block.split(/\n {4}id: '/u)[0] ?? '');
        if (!needs) continue;
        checked.push(id);
        if (!/when: hasPages,|when: \(context\) => \{[^}]*context\.pageCount/u.test(block)) offenders.push(id);
      }
    }
    // POSITIVE CONTROL: the scan found the command the walk met, so an empty list of offenders is not a blind one.
    expect(checked).toContain('document.insert-blank-page');
    expect(checked.length).toBeGreaterThan(10);
    expect(offenders).toStrictEqual([]);
  });
});
