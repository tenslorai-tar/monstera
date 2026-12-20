import { MAX_TEXT_LAYER_LINES, type OcrLanguages } from '@monstera/contract';
import type { DocId, DocVersion } from '@monstera/shared';

import { OCR_DIALOG_ID, openingLanguages } from '../dialogs/ocr.js';
import type { ScanReader } from '../dialogs/scanReader.js';
import { OCR_AGAIN_DIALOG_ID, OCR_AGAIN_RESULT } from '../dialogs/ocrAgain.js';
import { OCR_OUTCOME_DIALOG_ID, type RecognisedWalk } from '../dialogs/ocrOutcome.js';
import { OCR_RESULT } from '../dialogs/ocrResult.js';
import { ENHANCE_OUTCOME_DIALOG_ID } from '../dialogs/enhanceOutcome.js';
import { SAVE_PROBLEM_DIALOG_ID } from '../dialogs/saveProblem.js';
import { SCAN_OUTCOME_DIALOG_ID } from '../dialogs/scanOutcome.js';
import { openHelpArticle } from './help.js';
import { pagesThatChange, readAdjustments } from './pageAdjustments.js';
import {
  CROP_TO_PAPER_PROGRESS,
  ENHANCE_COMMAND_TITLE,
  ENHANCE_PROGRESS,
  GROUP_OCR,
  OCR_COMMAND_TITLE,
  OCR_EXPORT_COMMAND_TITLE,
  OCR_PROGRESS,
  SCAN_COMMAND_TITLE,
  RIBBON_OCR,
  RIBBON_OCR_EXPORT,
  RIBBON_ENHANCE,
  RIBBON_STRAIGHTEN_PHOTOS,
  TOAST_SEARCHABLE_SAVED,
} from '../messages/en.js';
import { type CommandContext, RESULT_DIALOG, targetPages, TOASTS, type UiCommand, VISIBLE } from '../registries/commands.js';
import type { TrackTask } from '../runningTask.js';
import { confirmWritten } from './confirmWritten.js';
import {
  type DocumentCommandDeps,
  type SettlesMarksFirst,
  type WritesAFile,
  applyDocumentCommand,
  hasDocument,
  reportProblem,
  sayTooDeep,
  askAppendRefused,
  saveWholeCopy,
} from './documentCommands.js';
import { copyProblemOf } from './copyProblem.js';

/**
 * Recognises the text on a document's scanned pages and writes it into them.
 *
 * ## ONE COMMAND PER PAGE, and that is the law rather than a convenience
 *
 * `ocrPage` names a single page because
 * [ADR-0035](../../../../docs/DECISIONS/0035-extracted-text-is-never-resident-in-main.md)
 * forbids a document's extracted text being resident in `main` — a scoped command
 * would hold every named page's recognition at once. So the scope the dialog
 * answers is walked **here**, one dispatch per page, which is the shape
 * `showWordCount` and the spelling review (`reviewRun.ts`) already walk for the same ADR's reason.
 *
 * Three things fall out of that rather than being designed:
 *
 * - **Progress with real numbers**, which `BUILD-PROMPT.md` M5 requires for OCR by
 *   name. Recognition is 3.8–4.4 s per page, so a four-hundred-page scan is half
 *   an hour and a dialog that has not opened yet is not feedback.
 * - **A cancel that leaves correct work behind.** A recognised page carries real
 *   text; stopping after three of ten is three pages done, not a partial answer.
 *   That is the opposite of the spelling review's *a stopped walk shows nothing*,
 *   and the asymmetry is the noun: a list of misspellings from some of the pages
 *   reads as the document's whole answer, where a page's text layer is about that
 *   page and nothing else.
 * - **Undo per page.** Ten pages is ten entries, which is what *each page is
 *   independently reversible* means once a cancel can leave half of them done.
 *
 * ## IT ASKS WHAT EACH PAGE IS, and skips the ones that already have text
 *
 * The detector landed as row 1 and `document.pageTextLayer` carries its answer —
 * `kind: 'image-only'` is *a raster and no text*. A page that already carries text
 * is left alone, and that is not tidiness: recognising it would draw a second,
 * worse copy of its words underneath the real ones, and search would then find
 * both. The kernel's apply deliberately does **not** make that check, because *what
 * is this page made of* is the detector's question and the region row will want to
 * recognise a rectangle on a page full of text.
 *
 * **Text MONSTERA recognised is not text the page has** (ADR-0301): such a page is a picture still, and reading it again
 * replaces its layer. Chosen pages are read again because they were chosen. *All pages* asks first, with how many there
 * are, because four hundred pages read again is an hour nobody may have meant.
 *
 * The read is one channel call per page in scope, which is the cost of asking
 * honestly rather than guessing: the alternative is recognising every page and
 * paying four seconds each to find out.
 *
 * ## The language list is the MACHINE's
 *
 * `app.ocrLanguages` answers which models are provisioned, and an empty answer is
 * the state §10.5 requires to be designed — the dialog says what is missing and
 * offers no control to start. The list is asked **at run time** rather than when
 * the registry was built: a model provisioned while the application is open must
 * appear on the next run without a restart.
 */
export function recogniseTextCommand(
  deps: DocumentCommandDeps & {
    /** Reports progress and carries the cancel. `UNTRACKED` where nothing renders one. */
    readonly track: TrackTask;
    /** Whether a recognition service's key is stored — the dialog's handwriting sentence. */
    readonly servicesReady: () => boolean;
    /** The stored `OCR_LANGUAGE_SETTING`, which the dialog opens on — read when the command runs. */
    readonly ocrLanguages: () => OcrLanguages;
  },
): UiCommand {
  return {
    id: 'document.ocr',
    // THE TEXT IT ADDS IS INVISIBLE BY DESIGN, so the walk ends in its outcome dialog.
    feedback: RESULT_DIALOG,
    icon: 'ScanText',
    title: OCR_COMMAND_TITLE,
    ribbonTitle: RIBBON_OCR,
    // TOOLS › OCR, which `BUILD-PROMPT.md`:472 names for D6.
    placements: [{ surface: 'ribbon', section: 'tools', group: GROUP_OCR, order: 10, size: 'small' }],
    when: hasDocument,
    run: async (context: CommandContext): Promise<void> => {
      const { docId, pageCount } = context;
      // `targetPages`' pages (ADR-0104): the ticked ones in the grid, else the page on show.
      const pages = targetPages(context);
      if (docId === undefined || pages.length === 0 || pageCount === undefined) return;

      const models = await deps.client['app.ocrLanguages']({});
      // A CHANNEL REFUSAL IS NOT AN EMPTY LIST. This channel declares no failure
      // code, so `ok === false` here is an internal one — and opening the dialog
      // with no languages would tell a reader their models are missing when what
      // actually happened is that nothing answered.
      if (!models.ok) return;

      const answered = await deps.ask(OCR_DIALOG_ID, {
        pages: [...pages],
        languages: models.value.languages,
        chosen: deps.ocrLanguages(),
        servicesReady: deps.servicesReady(),
      });
      // A DISMISSAL ANSWERS NOTHING, which is the mutation-dialog gate (ADR-0038):
      // nothing was dispatched, so there is nothing to undo.
      const parsed = OCR_RESULT.safeParse(answered);
      if (!parsed.success) return;
      // HOW TO GET A KEY, asked from the handwriting note: the Help centre on that article, and nothing recognised.
      if ('help' in parsed.data) {
        await openHelpArticle(deps.ask, parsed.data.help);
        return;
      }

      let walked: RecognisedWalk;
      if (parsed.data.pages === 'all') {
        const all = Array.from({ length: pageCount }, (_unused, index) => index);
        const known = await pagesMadeOf(deps, docId, all);
        if (known === undefined) return;
        const scanned = [...known.values()].filter((page) => page.kind === 'image-only');
        const recognised = scanned.filter((page) => page.ownLayer !== 'none');
        let already: Already = 'left';
        if (recognised.length > 0) {
          const chosen = OCR_AGAIN_RESULT.safeParse(
            await deps.ask(OCR_AGAIN_DIALOG_ID, {
              recognised: recognised.length,
              fresh: scanned.length - recognised.length,
              earlier: recognised.some((page) => page.ownLayer === 'earlier'),
            }),
          );
          if (!chosen.success) return;
          already = chosen.data === 'again' ? 'read-again' : 'left';
        }
        walked = await recogniseScope(deps, docId, all, parsed.data.languages, 'built-in', already, known);
      } else {
        walked = await recogniseScope(deps, docId, parsed.data.pages, parsed.data.languages, 'built-in', 'read-again');
      }

      // REPORTED EVEN WHEN IT DID NOTHING, because *nothing needed recognising* is
      // the one outcome a reader cannot see in their document — and reported after
      // a cancel too, which is this command's own rule rather than the spell
      // check's: the pages already done carry real text.
      void deps.ask(OCR_OUTCOME_DIALOG_ID, walked);
    },
  };
}

/**
 * Levels the scanned pages' own images.
 *
 * ## ONE COMMAND, a page list, and no dialog
 *
 * `deskewPagesCommand`'s shape: the operation has nothing to choose — the levels
 * come from each image's own histogram — so a dialog would be a step that asks
 * nothing. What it does have is a page **list**, because levelling is only
 * meaningful where the page's content is a raster, and `document.pageTextLayer`'s
 * `kind` is what says which pages those are.
 *
 * So the walk here is a READ and the write is ONE command: a reader who levels a
 * ten-page scan expects one undo, and the checkpoint that undo restores is one
 * document image rather than ten.
 *
 * ## IT SAYS WHEN IT DID NOTHING, which is the state this row can produce most
 *
 * A document with no image-only pages has nothing to level, and an image behind a
 * filter this engine cannot round-trip is skipped. Both arrive as a dialog rather
 * than as silence, for the reason the OCR outcome does: what a reader cannot see in
 * their document has to be said.
 */
export function enhanceScansCommand(
  deps: DocumentCommandDeps & { readonly track: TrackTask },
): UiCommand {
  return {
    id: 'document.enhance-scans',
    feedback: VISIBLE,
    icon: 'WandSparkles',
    title: ENHANCE_COMMAND_TITLE,
    ribbonTitle: RIBBON_ENHANCE,
    placements: [{ surface: 'ribbon', section: 'tools', group: GROUP_OCR, order: 30, size: 'small' }],
    when: hasDocument,
    run: async (context: CommandContext): Promise<void> => {
      const { docId, pageCount } = context;
      if (docId === undefined || pageCount === undefined) return;

      const scanned = await imageOnlyPages(deps, docId, pageCount);
      if (scanned === null) return;

      if (scanned.length === 0) {
        void deps.ask(ENHANCE_OUTCOME_DIALOG_ID, { pages: 0 });
        return;
      }
      const applied = await applyDocumentCommand(deps, docId, {
        kind: 'enhancePages',
        pages: scanned,
      });
      if (!applied) return;
      // THE PAGE COUNT AND NOT THE SKIPPED ONE: `document.execute` answers a version
      // and a byte length rather than what the command found, and the dialog's own
      // note records where that count does live.
      void deps.ask(ENHANCE_OUTCOME_DIALOG_ID, { pages: scanned.length });
    },
  };
}

/**
 * The image-only pages of a document, read one page at a time with progress and a cancel.
 *
 * ONE WALK FOR EVERY COMMAND THAT ACTS ON SCANS — levelling them and straightening them —
 * so the two cannot disagree about which pages are scans (B3a). THE READ IS TRACKED, and
 * it is the only part of either command that takes time per page: the write is one
 * command. A four-hundred-page document is four hundred reads before anything happens,
 * which is what the status bar is for.
 *
 * @returns the pages in order, or `null` when the person cancelled the walk
 */
async function imageOnlyPages(
  deps: DocumentCommandDeps & { readonly track: TrackTask },
  docId: DocId,
  pageCount: number,
): Promise<number[] | null> {
  const task = deps.track(ENHANCE_PROGRESS, pageCount);
  const scanned: number[] = [];
  try {
    for (let page = 0; page < pageCount; page += 1) {
      if (task.signal.aborted) return null;
      const layer = await deps.client['document.pageTextLayer']({
        docId,
        page,
        limit: MAX_TEXT_LAYER_LINES,
      });
      if (!layer.ok) break;
      if (layer.value.kind === 'image-only') scanned.push(page);
      task.step(page + 1);
    }
  } finally {
    task.end();
  }
  return scanned;
}

/**
 * Finds the sheet of paper in each photographed page and crops the page to it, correcting the angle the photograph
 * was taken at — D9's *Document scan (edge detection)*. It CROPS, and it is named *Crop to paper* for that (the
 * owner's N3): this was titled *Straighten*, and a person who wanted a tilted scan turned upright got a page that
 * looked the same, because a scan holds no desk around a sheet to crop.
 *
 * Nothing to choose, so no dialog; the pages that change as one command, so one undo. WHICH PAGES CHANGE is read
 * first, page by page, through the kernel's own decision (`document.pageAdjustment`), so the outcome counts pages
 * cropped rather than pages looked at, and a document with no sheet in it sends nothing.
 */
export function straightenScansCommand(
  deps: DocumentCommandDeps & { readonly track: TrackTask },
): UiCommand {
  return {
    id: 'document.straighten-scans',
    feedback: VISIBLE,
    icon: 'ScanLine',
    title: SCAN_COMMAND_TITLE,
    ribbonTitle: RIBBON_STRAIGHTEN_PHOTOS,
    placements: [{ surface: 'ribbon', section: 'tools', group: GROUP_OCR, order: 40, size: 'small' }],
    when: hasDocument,
    run: async (context: CommandContext): Promise<void> => {
      const { docId, pageCount } = context;
      if (docId === undefined || pageCount === undefined) return;

      const scanned = await imageOnlyPages(deps, docId, pageCount);
      if (scanned === null) return;
      const onePage = pageCount === 1;
      if (scanned.length === 0) {
        void deps.ask(SCAN_OUTCOME_DIALOG_ID, { scanned: 0, cropped: 0, unreadable: 0, onePage });
        return;
      }
      const outcomes = await readAdjustments(deps, docId, scanned, 'crop-to-sheet', CROP_TO_PAPER_PROGRESS);
      if (outcomes === null) return;
      const cropping = pagesThatChange(outcomes);
      const unreadable = [...outcomes.values()].filter((outcome) => outcome === 'unreadable' || outcome === 'too-large').length;
      if (cropping.length > 0) {
        const applied = await applyDocumentCommand(deps, docId, { kind: 'straightenScans', pages: cropping });
        if (!applied) return;
      }
      void deps.ask(SCAN_OUTCOME_DIALOG_ID, { scanned: scanned.length, cropped: cropping.length, unreadable, onePage });
    },
  };
}

/** What a page is made of, as `document.pageTextLayer` answers it, without its text. */
interface PageMadeOf {
  readonly kind: 'text' | 'image-only' | 'empty';
  readonly ownLayer: 'none' | 'current' | 'earlier';
}

/**
 * What a walk does with a page Monstera has recognised already: `left`, as every walk nobody asked for leaves it (an
 * export's, the searchable copy's, the editable presentation's), or `read-again`, its layer replaced, where a person chose
 * so (ADR-0301 Decision 4).
 */
export type Already = 'left' | 'read-again';

/**
 * What each of `pages` is made of, read with progress and a cancel: `undefined` where it was cancelled, and the pages up to
 * one that could not be read.
 */
async function pagesMadeOf(
  deps: Pick<DocumentCommandDeps, 'client'> & { readonly track: TrackTask },
  docId: DocId,
  pages: readonly number[],
): Promise<ReadonlyMap<number, PageMadeOf> | undefined> {
  const task = deps.track(ENHANCE_PROGRESS, pages.length);
  const found = new Map<number, PageMadeOf>();
  try {
    for (const [at, page] of pages.entries()) {
      if (task.signal.aborted) return undefined;
      const layer = await deps.client['document.pageTextLayer']({ docId, page, limit: MAX_TEXT_LAYER_LINES });
      // A PAGE THAT CANNOT BE READ ends the look and not the recognition: the walk asks for what is not known here, does the
      // pages before that one and stops at it, as it always did.
      if (!layer.ok) break;
      found.set(page, { kind: layer.value.kind, ownLayer: layer.value.ownLayer });
      task.step(at + 1);
    }
  } finally {
    task.end();
  }
  return found;
}

/**
 * Recognises the image-only pages of a scope, one command each.
 *
 * **One walk, two commands.** `document.ocr` and
 * `document.export-searchable` both need *recognise the pages that need it, with
 * progress and a cancel*, and two copies of this loop would be two opinions about
 * which pages need it — the second one agreeing with the first for every ordinary
 * document and differing on a blank page (B3a). The export is the caller that
 * made it a function rather than the reason it exists.
 *
 * @param targets the pages to consider, already resolved from the scope.
 */
export async function recogniseScope(
  deps: DocumentCommandDeps & { readonly track: TrackTask },
  docId: DocId,
  targets: readonly number[],
  languages: OcrLanguages,
  /**
   * Who reads (ADR-0202): this computer's recogniser, or a service that sends each page. A service reads WHOLE PAGES here,
   * which is only ever asked for by an export whose dialog said so; the OCR dialog's own scopes read with `built-in`.
   */
  reader: ScanReader = 'built-in',
  already: Already = 'left',
  /** What the pages are made of where the caller has read that, so none is asked twice. */
  known?: ReadonlyMap<number, PageMadeOf>,
): Promise<RecognisedWalk> {
  const task = deps.track(OCR_PROGRESS, targets.length);
  // THE WALK IS ONE UNDO STEP (ADR-0200): each page's write names the version the page before it produced. A cancelled walk
  // is the pages done, as one step; a command of someone else in between breaks the join and leaves the rest steps of their own.
  const step: { version: DocVersion | undefined } = { version: undefined };
  // A FUNCTION rather than a read of `signal.aborted` at each site, which is
  // `showWordCount`'s shape: the two checks in the loop must ask the same
  // question, and a second spelling of it is where they stop doing so.
  const aborted = (): boolean => task.signal.aborted;
  let recognised = 0;
  let skipped = 0;
  let done = 0;
  try {
    for (const target of targets) {
      if (aborted()) break;
      let made = known?.get(target);
      if (made === undefined) {
        const layer = await deps.client['document.pageTextLayer']({
          docId,
          page: target,
          limit: MAX_TEXT_LAYER_LINES,
        });
        if (aborted()) break;
        if (!layer.ok) break;
        made = { kind: layer.value.kind, ownLayer: layer.value.ownLayer };
      }
      if (made.kind !== 'image-only' || (already === 'left' && made.ownLayer !== 'none')) {
        // A BLANK PAGE IS SKIPPED TOO, and it is not counted as one that
        // already had text: `'empty'` is *no raster and no text*, so there is
        // nothing on it to read. Counting it with the skipped pages would tell
        // a reader a blank sheet already carried words. A RECOGNISED PAGE HAS ITS TEXT, so it counts.
        if (made.kind !== 'empty') skipped += 1;
        done += 1;
        task.step(done);
        continue;
      }

      const applied = await applyDocumentCommand(
        deps,
        docId,
        reader === 'built-in'
          ? {
              kind: 'ocrPage',
              page: target,
              languages,
              // TESSERACT, AND NOT A SETTING. The OCR dialog's page and document scope read here, and the contract refuses
              // a network engine without a region or a statement that these pages are to be sent (ADR-0202).
              engine: 'tesseract',
            }
          : {
              kind: 'ocrPage',
              page: target,
              languages,
              // THE PERSON CHOSE TO SEND THESE PAGES: the export's dialog said so beside the reader (ADR-0202).
              engine: reader,
              wholePage: true,
            },
        {
          ...(step.version === undefined ? {} : { joinsStep: step.version }),
          produced: (version) => {
            step.version = version;
          },
        },
      );
      // A REFUSED PAGE STOPS THE WALK. `applyDocumentCommand` has already
      // reported it, and carrying on would stack one dialog per page behind a
      // condition — a closed document, a poisoned one — that is not going to
      // clear itself.
      if (!applied) break;
      recognised += 1;
      done += 1;
      task.step(done);
    }
  } finally {
    task.end();
  }
  return { recognised, skipped, stopped: aborted() };
}

/**
 * The languages a service read carries because the command's schema requires some: each service detects the language, so
 * these are never sent and never believed (`commandDeclarations`' network arm sends none). A named constant, so the
 * placeholder is one thing with one reason rather than `['eng']` typed at a call site that might be read as a choice.
 */
const SERVICE_LANGUAGES: OcrLanguages = ['eng'];

/**
 * The readers this machine can offer for a handwritten or scanned document (ADR-0202): this computer's recogniser where its
 * models are provisioned, and a service only where its key is stored — the rule every network feature follows. Asked when
 * the command runs, so a model provisioned or a key stored a moment ago is offered without a restart.
 */
export async function availableScanReaders(
  client: DocumentCommandDeps['client'],
  stored: { readonly claude: boolean; readonly azure: boolean },
): Promise<readonly ScanReader[]> {
  const models = await client['app.ocrLanguages']({});
  return [
    ...(models.ok && models.value.languages.length > 0 ? (['built-in'] as const) : []),
    ...(stored.claude ? (['claude'] as const) : []),
    ...(stored.azure ? (['azure'] as const) : []),
  ];
}

/**
 * Reads the chosen pages of a handwritten or scanned document with the reader the person chose, and answers what the walk
 * did — or `undefined` where the reader cannot run: this computer's, with no model. {@link recogniseScope}, called, so the
 * export and the OCR dialog cannot disagree about which pages need reading (B3a).
 */
export async function readScannedPages(
  deps: DocumentCommandDeps & { readonly track: TrackTask; readonly ocrLanguages: () => OcrLanguages },
  docId: DocId,
  pages: readonly number[],
  reader: ScanReader,
): Promise<RecognisedWalk | undefined> {
  if (reader !== 'built-in') return await recogniseScope(deps, docId, pages, SERVICE_LANGUAGES, reader);
  const models = await deps.client['app.ocrLanguages']({});
  if (!models.ok) return undefined;
  const languages = openingLanguages(deps.ocrLanguages(), models.value.languages);
  if (languages === undefined) return undefined;
  return await recogniseScope(deps, docId, pages, languages, reader);
}

/**
 * Recognises the scanned pages before an export, where the person has turned that on — Part F's *auto-OCR scanned
 * pages on export* ([ADR-0118](../../../../docs/DECISIONS/0118-recognition-on-export-is-a-setting-applied-as-the-searchable-export-applies-it.md)).
 *
 * **{@link recogniseScope}, called**: the same pages, the same one command each, the same progress and cancel, so an
 * export recognising first and the searchable export cannot disagree about which pages needed it. The languages are
 * the ones the OCR dialog opens on (`openingLanguages`).
 *
 * Answers `undefined` where nothing ran — the setting off, or no model on this machine, where the export goes ahead
 * as it would with the setting off (Decision 5).
 */
export async function recogniseBeforeExport(
  deps: DocumentCommandDeps & {
    readonly track: TrackTask;
    /** The stored `RECOGNISE_ON_EXPORT_SETTING`, read when an export runs. */
    readonly recogniseOnExport: () => boolean;
    readonly ocrLanguages: () => OcrLanguages;
  },
  docId: DocId,
  pageCount: number,
): Promise<RecognisedWalk | undefined> {
  if (!deps.recogniseOnExport()) return undefined;
  const models = await deps.client['app.ocrLanguages']({});
  if (!models.ok) return undefined;
  const languages = openingLanguages(deps.ocrLanguages(), models.value.languages);
  if (languages === undefined) return undefined;
  return await recogniseScope(
    deps,
    docId,
    Array.from({ length: pageCount }, (_unused, index) => index),
    languages,
  );
}

/**
 * Recognises every scanned page and writes a copy of the document.
 *
 * ## IT IS A REGISTRATION OVER TWO THINGS THAT ALREADY EXIST
 *
 * D6 row 5 asks for *export searchable PDF*, and once rows 2 and 3 landed there was
 * nothing left to build but the sequence: recognise the pages that need it, then
 * `document.saveCopy` — the same channel `saveCopyCommand` uses, which puts the
 * picker in main where every other write's picker is.
 *
 * **It does not go through `TessPDFRenderer`**, which is the alternative the core
 * makes available and which would rebuild the document from rasters. That loses
 * every page that already carries real text — replacing typed words with a
 * recognition of a picture of them — and it loses annotations, form fields and the
 * outline with them. A text layer written into the page keeps all of it, which is
 * row 3's shape and is why both rows use it.
 *
 * ## WHAT IT DOES TO THE OPEN DOCUMENT, said rather than hidden
 *
 * The recognition is applied to the document, so an export **also leaves the text
 * in the open document**, undoable page by page. The alternative — write the layer
 * into the copy's bytes only — needs a write path that does not reach the session,
 * which is the *which bytes win* question `savePipeline.ts` already carries as an
 * open B4. Doing it quietly here would be answering that question underneath a
 * feature, which is the failure this project exists to prevent.
 *
 * So the outcome dialog reports both halves, and a reader who wanted only the copy
 * has undo.
 */
export function exportSearchableCommand(
  deps: DocumentCommandDeps & WritesAFile & SettlesMarksFirst & {
    readonly track: TrackTask;
    readonly servicesReady: () => boolean;
    readonly ocrLanguages: () => OcrLanguages;
  },
): UiCommand {
  return {
    id: 'document.export-searchable',
    feedback: TOASTS,
    icon: 'FileSearch',
    title: OCR_EXPORT_COMMAND_TITLE,
    ribbonTitle: RIBBON_OCR_EXPORT,
    placements: [{ surface: 'ribbon', section: 'tools', group: GROUP_OCR, order: 20, size: 'small' }],
    when: hasDocument,
    run: async (context: CommandContext): Promise<void> => {
      const { docId, pageCount } = context;
      // The dialog's scope is ignored here (below), so its first choice only needs to be a page that exists.
      const pages = targetPages(context);
      if (docId === undefined || pages.length === 0 || pageCount === undefined) return;
      if (!(await deps.settleMarks(docId, 'export'))) return;

      const models = await deps.client['app.ocrLanguages']({});
      if (!models.ok) return;

      // THE SAME DIALOG, and the scope it answers is ignored deliberately: an
      // export is the whole document by definition, and a second dialog differing
      // only in the absence of two buttons would be a second place the language
      // list is rendered. The answer's `languages` is what this command needs.
      const answered = await deps.ask(OCR_DIALOG_ID, {
        pages: [...pages],
        languages: models.value.languages,
        chosen: deps.ocrLanguages(),
        servicesReady: deps.servicesReady(),
      });
      const parsed = OCR_RESULT.safeParse(answered);
      if (!parsed.success) return;
      // The same note in the same dialog: the article, and no copy written.
      if ('help' in parsed.data) {
        await openHelpArticle(deps.ask, parsed.data.help);
        return;
      }

      const walked = await recogniseScope(
        deps,
        docId,
        Array.from({ length: pageCount }, (_unused, index) => index),
        parsed.data.languages,
      );
      // A CANCELLED WALK WRITES NO COPY. Half a document's pages recognised and a
      // file on disk called *searchable* is the pair this build must not produce —
      // and the pages already done are still in the open document, which the
      // outcome says.
      if (walked.stopped) {
        void deps.ask(OCR_OUTCOME_DIALOG_ID, walked);
        return;
      }

      const copied = await deps.client['document.saveCopy']({ docId });
      if (!copied.ok) {
        reportProblem(deps, copied.error);
        return;
      }
      if (copied.value.kind === 'copied' || copied.value.kind === 'cancelled') {
        // TWO THINGS HAPPENED, and each is said once. The recognition changed the OPEN
        // document whether or not the copy was written, so its outcome is reported either
        // way; the FILE is confirmed only where it was written (`confirmWritten`), and a
        // cancelled picker writes none, so it says nothing about one.
        if (copied.value.kind === 'copied') confirmWritten(deps, TOAST_SEARCHABLE_SAVED, copied.value.written);
        void deps.ask(OCR_OUTCOME_DIALOG_ID, walked);
        return;
      }
      if (copied.value.kind === 'too-deep') {
        await sayTooDeep(deps, docId, copied.value.bookmarks);
        return;
      }
      // AN APPEND THE FILE COULD NOT TAKE (ADR-0291 question 4), asked as Save a copy asks it; the recognition stands.
      if (copied.value.kind === 'append-refused') {
        if ((await askAppendRefused(deps, docId, true)) === 'copy') await saveWholeCopy(deps, docId);
        void deps.ask(OCR_OUTCOME_DIALOG_ID, walked);
        return;
      }
      void deps.ask(SAVE_PROBLEM_DIALOG_ID, {
        outcome: copyProblemOf(copied.value.kind),
      });
    },
  };
}
