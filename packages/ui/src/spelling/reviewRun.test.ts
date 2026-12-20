import { NO_FORMS_LEFT, blocksOfEdit, clientOver } from '@monstera/contract';
import { asDocId, asDocVersion, err, ok, tokensOf } from '@monstera/shared';
import { describe, expect, it } from 'vitest';

import { COMMAND_PROBLEM_DIALOG_ID } from '../dialogs/commandProblem.js';
import { type DocumentStore, createDocumentStore } from '../documentStores.js';
import {
  NOTHING_TO_REPLACE,
  PROBLEM_COMMENT_TOO_LONG,
  SPELLING_CHANGED,
  SPELLING_DICTIONARY_FULL,
  SPELLING_NOT_SHOWN,
  TEXT_NOT_IN_PLACE,
} from '../messages/en.js';
import { SettingsRegistry } from '../registries/settings.js';
import { ALL_SETTINGS } from '../settings/all.js';
import {
  MAX_PERSONAL_WORDS,
  PERSONAL_DICTIONARY_SETTING,
  SPELLING_COMMENTS_SETTING,
  SPELLING_FIELDS_SETTING,
} from '../settings/editing.js';
import { SettingsStore } from '../settingsStore.js';
import type { SpellingReviewing } from './review.js';
import {
  type SpellingDeps,
  addToDictionary,
  coverChanged,
  ignoreAll,
  ignoreWord,
  replaceAll,
  replaceWord,
  startReview,
  stopReview,
} from './reviewRun.js';

/**
 * A spelling review's reads and edits (ADR-0156), against a scripted document whose edits change its text — so every
 * re-read after an edit sees the edit, and a case about what the review does next is about the document it changed.
 *
 * ## The geometry is stated so the point can be asserted
 *
 * Each page is drawn 600 x 800 at rotation 0, so `toPdf` maps a display point (x, y) to (x, 800 - y). Line `i`'s box
 * runs from y = 20i + 4 to 20i + 16, and each token is 6 points a character from x = 10, as `tokensOf` cuts it. The
 * document's `replaceTextAt` reads the point back through the same numbers, so a point the review got wrong lands on
 * another word or none, and is refused as the kernel would refuse it.
 */

const DOC = asDocId('00000000-0000-4000-8000-0000000005e1');
const AFFIX = 'SET UTF-8\n';
const VOCABULARY = ['document', 'page', 'the', 'on', 'and', 'cat', 'dog', 'note', 'field', 'see', 'one', 'two', 'end', 'here'];
const WORDS = `${String(VOCABULARY.length)}\n${VOCABULARY.join('\n')}\n`;
const HEIGHT = 800;

interface Comment {
  page: number;
  index: number;
  /** Its whole words. The walk lists them cut at 512 characters and says so, as the kernel's does. */
  contents: string;
  /** Longer than an edit can write back, so its whole words are answered `whole: false`. */
  tooLong?: true;
}

interface Field {
  page: number;
  index: number;
  name: string;
  value: string;
  readOnly?: boolean;
  cut?: true;
}

interface Script {
  version: number;
  pages: string[][];
  comments: Comment[];
  fields: Field[];
  /** `page:line` keys no block holds, so a replacement cannot reach them — text packed in a form. */
  split: Set<string>;
  /** `internal`: refuse every block edit so. `text-not-in-place`: the page's read holds no block at all. */
  refuseAt?: 'text-not-in-place' | 'internal';
  /** The first line's block stands a point's width around this point in user space, worked by hand for a turned page. */
  blockAt?: { readonly x: number; readonly y: number };
  /** Called before each text-layer read of a page, so a case can move the document mid-walk. */
  beforeRead?: (page: number) => void;
  dictionary: boolean;
  /** Every page's rotation and shown box, where a case turns or offsets the page; upright at the origin otherwise. */
  shown?: { readonly rotation: number; readonly crop: readonly [number, number, number, number] };
}

function boxOf(line: number): { x0: number; y0: number; x1: number; y1: number } {
  return { x0: 0, y0: line * 20 + 4, x1: 590, y1: line * 20 + 16 };
}

/** Every token's box in a line, flat, as `document.pageWordBoxes` answers. */
function tokenBoxes(text: string, line: number): number[] {
  const { y0, y1 } = boxOf(line);
  return [...tokensOf(text)].flatMap((token) => [10 + token.index * 6, y0, 10 + (token.index + token.text.length) * 6, y1]);
}

/** A run's style, as `document.textBlocks` answers it: plain, which a replacement never reads. */
const PLAIN = { size: 11, colour: { r: 0, g: 0, b: 0 }, serif: false, mono: false, italic: false, bold: false };

function harness(script: Script): {
  readonly deps: SpellingDeps;
  readonly store: DocumentStore;
  readonly settings: SettingsStore;
  readonly sent: unknown[];
  readonly asked: { id: string; props: unknown }[];
  readonly read: number[];
} {
  const sent: unknown[] = [];
  const asked: { id: string; props: unknown }[] = [];
  const read: number[] = [];
  const version = (): ReturnType<typeof asDocVersion> => asDocVersion(script.version);
  const moved = (): unknown => {
    script.version += 1;
    return ok({ version: version(), byteLength: 1, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 });
  };
  const client = clientOver((id, raw) => {
    const params = raw as Record<string, unknown>;
    switch (id) {
      case 'spelling.dictionary':
        return Promise.resolve(
          script.dictionary
            ? ok({ kind: 'dictionary', language: 'en', affix: new TextEncoder().encode(AFFIX), words: new TextEncoder().encode(WORDS) })
            : ok({ kind: 'unknown-dictionary' }),
        );
      case 'document.pageTextLayer': {
        const page = params['page'] as number;
        script.beforeRead?.(page);
        read.push(page);
        const lines = script.pages[page] ?? [];
        return Promise.resolve(
          ok({
            version: version(),
            lines: lines.map((text, line) => ({ text, box: boxOf(line) })),
            truncated: false,
            kind: lines.length > 0 ? 'text' : 'empty',
            ownLayer: 'none' as const,
          }),
        );
      }
      case 'document.pageWordBoxes': {
        const lines = script.pages[params['page'] as number] ?? [];
        return Promise.resolve(
          ok({
            version: version(),
            lines: lines.map((text, line) => ({ text, box: boxOf(line), boxes: tokenBoxes(text, line) })),
            truncated: false,
          }),
        );
      }
      case 'document.viewModel':
        return Promise.resolve(
          ok({
            version: version(),
            pageCount: script.pages.length,
            rotations: (params['pages'] as number[]).map(() => script.shown?.rotation ?? 0),
            direction: 'L2R' as const,
          }),
        );
      case 'document.annotations':
        return Promise.resolve(
          ok({
            version: version(),
            annotations: script.comments.map((comment) => ({
              page: comment.page,
              index: comment.index,
              rect: null,
              style: { colour: [1, 1, 0], opacity: 1, borderWidth: 1 },
              kind: 'sticky-note',
              contents: comment.contents.slice(0, 512),
              authored: true,
              inReplyTo: null,
              author: '',
              created: null,
              blend: 'normal',
              ...(comment.contents.length > 512 || comment.tooLong === true ? { cut: true } : {}),
            })),
            next: null,
            truncated: false,
          }),
        );
      case 'document.annotationWords': {
        const comment = script.comments.find((each) => each.page === params['page'] && each.index === params['index']);
        const text = comment?.contents ?? '';
        return Promise.resolve(ok({ kind: 'words', text, whole: comment?.tooLong !== true }));
      }
      case 'document.formFields':
        return Promise.resolve(
          ok({
            version: version(),
            fields: script.fields.map((field) => ({
              page: field.page,
              index: field.index,
              kind: 'text',
              name: field.name,
              values: field.value === '' ? [] : [field.value],
              on: null,
              options: [],
              readOnly: field.readOnly === true,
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
              ...(field.cut === undefined ? {} : { cut: true }),
            })),
            next: null,
            truncated: false,
          }),
        );
      case 'document.textBlocks': {
        // EACH LINE ONE BLOCK OF ONE RUN, its run numbered by its line, placed where the line's words are in user space —
        // or, where a case names `blockAt`, the first line's block a point's width around that hand-worked point. A
        // `split` line is one no block holds (text packed in a form), and `refuseAt: 'text-not-in-place'` holds none.
        const page = params['page'] as number;
        const lines = script.refuseAt === 'text-not-in-place' ? [] : (script.pages[page] ?? []);
        const blocks = lines.flatMap((text, line) => {
          if (script.split.has(`${String(page)}:${String(line)}`)) return [];
          const { y0, y1 } = boxOf(line);
          const box =
            line === 0 && script.blockAt !== undefined
              ? { x0: script.blockAt.x - 1, y0: script.blockAt.y - 1, x1: script.blockAt.x + 1, y1: script.blockAt.y + 1 }
              : { x0: 10, y0: HEIGHT - y1, x1: 10 + text.length * 6, y1: HEIGHT - y0 };
          return [{ box, lines: [{ runs: [{ index: line, text, style: PLAIN }], box, soft: false, baseline: box.y0 }], style: PLAIN, shape: { align: 'left' as const, firstIndent: 0 } }];
        });
        return Promise.resolve(ok({ version: version(), blocks, next: null, truncated: false, formsLeft: NO_FORMS_LEFT, unaddressable: 0, rewrite: 'operators' }));
      }
      case 'document.execute': {
        const command = params['command'] as Record<string, unknown>;
        sent.push(command);
        if (command['kind'] === 'editTextOperators') {
          if (script.refuseAt === 'internal') return Promise.resolve(err({ code: 'internal', incident: 'incident-7' }));
          // EACH BLOCK'S WORDS ARE ITS LINE'S, by the run its line is numbered by.
          const lines = script.pages[command['page'] as number] ?? [];
          for (const block of blocksOfEdit(command as Parameters<typeof blocksOfEdit>[0])) {
            const line = block.lines[0]?.[0];
            if (line !== undefined) lines[line] = block.text;
          }
          return Promise.resolve(moved());
        }
        if (command['kind'] === 'editAnnotationText' || command['kind'] === 'fillFormField') {
          if (command['version'] !== version()) return Promise.resolve(err({ code: 'stale-target' }));
          if (command['kind'] === 'editAnnotationText') {
            const comment = script.comments.find((each) => each.page === command['page'] && each.index === command['index']);
            if (comment !== undefined) comment.contents = String(command['text']);
          } else {
            const field = script.fields.find((each) => each.page === command['page'] && each.index === command['index']);
            if (field !== undefined) field.value = (command['value'] as { text: string }).text;
          }
          return Promise.resolve(moved());
        }
        throw new Error(`unexpected command ${String(command['kind'])}`);
      }
      default:
        throw new Error(`unexpected channel ${id}`);
    }
  });
  const settings = new SettingsStore(new SettingsRegistry(ALL_SETTINGS));
  const store = createDocumentStore(DOC, asDocVersion(script.version));
  const deps: SpellingDeps = {
    client,
    settings,
    commands: {
      client,
      onApplied: () => undefined,
      ask: (id, props) => {
        asked.push({ id, props });
        return Promise.resolve(undefined);
      },
      stamp: () => ({ author: 'A. Tester', created: '2026-10-04T12:00:00.000Z' }),
      signatures: {
        warn: () => true,
        reread: () => undefined,
        onOpened: () => {
          throw new Error('the case opened a copy for an edit without asking for one');
        },
      },
    },
    cropOf: (docId, page) => (docId === DOC && page < script.pages.length ? (script.shown?.crop ?? [0, 0, 600, HEIGHT]) : undefined),
  };
  return { deps, store, settings, sent, asked, read };
}

function script(over: Partial<Script> = {}): Script {
  return { version: 1, pages: [], comments: [], fields: [], split: new Set(), dictionary: true, ...over };
}

function reviewOf(store: DocumentStore): SpellingReviewing {
  const held = store.getState().spelling;
  if (held?.phase !== 'reviewing') throw new Error(`the review is ${held?.phase ?? 'not started'}`);
  return held;
}

const currentWord = (store: DocumentStore): string | undefined => reviewOf(store).current?.word;

describe('starting a review', () => {
  it('reads EVERY page and shows the first misspelt word, in reading order, with suggestions', async () => {
    const { deps, store, read } = harness(script({ pages: [['the documnet'], ['page teh']] }));
    await startReview(deps, store, 2);
    expect(read).toStrictEqual([0, 1]);
    const review = reviewOf(store);
    expect(review.occurrences.map((each) => each.word)).toStrictEqual(['documnet', 'teh']);
    expect(review.current?.place).toStrictEqual({ kind: 'text', page: 0, line: 0, offset: 4 });
    expect(review.suggestions).toContain('document');
  });

  it('PASSES a word in the personal dictionary, so a review shows the next one (the round trip the feature is for)', async () => {
    // THE SAME PAGES as the case above, where `documnet` is the first word shown — that case is the control. Held
    // here because only this case puts a personal word on the page (audit PPPPPPP-4): `buildChecker` honours the list, and
    // this is what says the review hands it in.
    const { deps, store, settings } = harness(script({ pages: [['the documnet'], ['page teh']] }));
    settings.set(PERSONAL_DICTIONARY_SETTING.id, ['documnet']);
    await startReview(deps, store, 2);
    expect(currentWord(store)).toBe('teh');
  });

  it('READS AGAIN FROM THE FIRST PAGE when the document moves under the walk, so its words describe one version', async () => {
    const doc = script({ pages: [['documnet'], ['page']] });
    let movedOnce = false;
    doc.beforeRead = (page) => {
      if (page === 1 && !movedOnce) {
        movedOnce = true;
        doc.version += 1;
      }
    };
    const { deps, store, read } = harness(doc);
    await startReview(deps, store, 2);
    // PAGE 1 ANSWERED AT ANOTHER VERSION, so the walk began again: 0, 1, then 0 and 1 at one version.
    expect(read).toStrictEqual([0, 1, 0, 1]);
    expect(reviewOf(store).occurrences).toHaveLength(1);
  });

  it('says the dictionary is missing, and reads NO page — never an empty review that reads as clean', async () => {
    const { deps, store, read } = harness(script({ pages: [['documnet']], dictionary: false }));
    await startReview(deps, store, 1);
    expect(store.getState().spelling?.phase).toBe('unavailable');
    expect(read).toStrictEqual([]);
  });

  it('covers comments and text fields, on their pages, and leaves a read-only field out', async () => {
    const { deps, store } = harness(
      script({
        pages: [['documnet'], ['page']],
        comments: [{ page: 0, index: 0, contents: 'see teh note' }],
        fields: [
          { page: 1, index: 0, name: 'notes', value: 'cat dgo' },
          { page: 1, index: 1, name: 'locked', value: 'dgo' , readOnly: true },
        ],
      }),
    );
    await startReview(deps, store, 2);
    expect(reviewOf(store).occurrences.map((each) => `${each.place.kind}:${each.word}`)).toStrictEqual([
      'text:documnet',
      'comment:teh',
      'field:dgo',
    ]);
  });

  it('CONTROL: with both options off, only the page text is reviewed', async () => {
    const { deps, store, settings } = harness(
      script({ pages: [['documnet']], comments: [{ page: 0, index: 0, contents: 'teh' }], fields: [{ page: 0, index: 0, name: 'f', value: 'dgo' }] }),
    );
    settings.set(SPELLING_COMMENTS_SETTING.id, false);
    settings.set(SPELLING_FIELDS_SETTING.id, false);
    await startReview(deps, store, 1);
    expect(reviewOf(store).occurrences.map((each) => each.word)).toStrictEqual(['documnet']);
  });

  it('a STOPPED review writes nothing when its reads come back', async () => {
    const doc = script({ pages: [['documnet']] });
    const { deps, store } = harness(doc);
    doc.beforeRead = () => {
      stopReview(store);
    };
    await startReview(deps, store, 1);
    expect(store.getState().spelling).toBeUndefined();
  });
});

describe('passing over a word', () => {
  it('Ignore moves to the next occurrence, and Ignore all passes every later one of the word, whatever its case', async () => {
    const { deps, store } = harness(script({ pages: [['teh documnet Teh teh dgo']] }));
    await startReview(deps, store, 1);
    expect(currentWord(store)).toBe('teh');
    ignoreWord(store);
    expect(currentWord(store)).toBe('documnet');
    ignoreWord(store);
    expect(currentWord(store)).toBe('Teh');
    ignoreAll(store);
    expect(currentWord(store)).toBe('dgo');
    ignoreWord(store);
    expect(reviewOf(store).current).toBeUndefined();
  });

  it('Add to dictionary keeps the word for later reviews, merged and once, and passes it now', async () => {
    const { deps, store, settings } = harness(script({ pages: [['Monstera documnet monstera']] }));
    settings.set(PERSONAL_DICTIONARY_SETTING.id, ['Already']);
    await startReview(deps, store, 1);
    addToDictionary(deps, store);
    expect(settings.get(PERSONAL_DICTIONARY_SETTING.id)).toStrictEqual(['Already', 'Monstera']);
    // THE LOWER-CASE ONE IS PASSED TOO, as the personal dictionary compares without case.
    expect(currentWord(store)).toBe('documnet');
    ignoreWord(store);
    expect(reviewOf(store).current).toBeUndefined();
  });

  it('says a FULL dictionary rather than dropping the word, and stays on it', async () => {
    const { deps, store, settings } = harness(script({ pages: [['documnet']] }));
    settings.set(
      PERSONAL_DICTIONARY_SETTING.id,
      Array.from({ length: MAX_PERSONAL_WORDS }, (_, at) => `word${String(at)}`),
    );
    await startReview(deps, store, 1);
    addToDictionary(deps, store);
    expect(reviewOf(store).notice).toBe(SPELLING_DICTIONARY_FULL);
    expect(currentWord(store)).toBe('documnet');
    expect((settings.get(PERSONAL_DICTIONARY_SETTING.id) as string[]).includes('documnet')).toBe(false);
  });
});

describe('replacing one occurrence on the page', () => {
  it('replaces the word at its centre in PDF user space through the block writer, and the review moves to the NEXT word', async () => {
    // `documnet` is token 1 of line 0, at offset 4: x from 10 + 4*6 = 34 to 10 + 12*6 = 82, so 58; y 4 to 16, so 10,
    // which is 800 - 10 = 790 in PDF space. THE BLOCK STANDS THERE ALONE, so a point anywhere else finds no block.
    const { deps, store, sent } = harness(script({ pages: [['the documnet teh', 'teh']], blockAt: { x: 58, y: 790 } }));
    await startReview(deps, store, 1);
    await replaceWord(deps, store, 'document');
    // THE BLOCK WRITER (ADR-0267), that block, that occurrence: the `teh` beside it is left for the review.
    expect(sent.map((each) => (each as { kind: string }).kind)).toStrictEqual(['editTextOperators']);
    expect(blocksOfEdit(sent[0] as Parameters<typeof blocksOfEdit>[0]).map((each) => each.text)).toStrictEqual(['the document teh']);
    const review = reviewOf(store);
    expect(review.current?.word).toBe('teh');
    expect(review.current?.place).toStrictEqual({ kind: 'text', page: 0, line: 0, offset: 13 });
    expect(review.replaced).toBe(1);
  });

  // THE HARD SHAPE: the word boxes are in the shown page's space, so a page whose box starts away from the origin, and
  // one turned as well, must each land the point where the word is in user space. Worked by hand rather than through
  // `toPdf`, so a wrong transform cannot agree with itself. The word's centre is (58, 10) as shown in every case.
  it('a page whose box starts at (50, 100) puts the point at the box’s origin plus the shown point, y up from the box top', async () => {
    // x: 50 + 58. y: the box's top, 900, less 10 down from it. The block stands there alone.
    const { deps, store, sent } = harness(
      script({ pages: [['the documnet']], shown: { rotation: 0, crop: [50, 100, 650, 900] }, blockAt: { x: 108, y: 890 } }),
    );
    await startReview(deps, store, 1);
    await replaceWord(deps, store, 'document');
    expect(blocksOfEdit(sent[0] as Parameters<typeof blocksOfEdit>[0]).map((each) => each.text)).toStrictEqual(['the document']);
  });

  it('the same page TURNED 90 degrees takes the shown x up the page and the shown y across it', async () => {
    // Turned clockwise, the page's left edge is the top of what is shown and its bottom edge the left: so user x is the
    // box's left plus the shown y (50 + 10), and user y the box's bottom plus the shown x (100 + 58). The block stands there.
    const { deps, store, sent } = harness(
      script({ pages: [['the documnet']], shown: { rotation: 90, crop: [50, 100, 650, 900] }, blockAt: { x: 60, y: 158 } }),
    );
    await startReview(deps, store, 1);
    await replaceWord(deps, store, 'document');
    expect(blocksOfEdit(sent[0] as Parameters<typeof blocksOfEdit>[0]).map((each) => each.text)).toStrictEqual(['the document']);
  });

  it('CONTROL: a point that is not where the word is finds no block, writes nothing, and says it is not in place', async () => {
    // THE UPRIGHT PAGE'S POINT for a page TURNED: the block stands where the turned page has the word, so the cases
    // above are the transform's and not a block found anywhere.
    const { deps, store, sent } = harness(
      script({ pages: [['the documnet']], shown: { rotation: 90, crop: [50, 100, 650, 900] }, blockAt: { x: 108, y: 890 } }),
    );
    await startReview(deps, store, 1);
    await replaceWord(deps, store, 'document');
    expect(sent).toStrictEqual([]);
    expect(reviewOf(store).notice).toBe(TEXT_NOT_IN_PLACE);
  });

  it('says a word that cannot be replaced in place, in the panel and not a dialog, and stays on it', async () => {
    const { deps, store, asked } = harness(script({ pages: [['documnet']], refuseAt: 'text-not-in-place' }));
    await startReview(deps, store, 1);
    await replaceWord(deps, store, 'document');
    expect(reviewOf(store).notice).toBe(TEXT_NOT_IN_PLACE);
    expect(currentWord(store)).toBe('documnet');
    expect(asked).toStrictEqual([]);
  });

  it('CONTROL: an internal refusal goes to the problem dialog, which shows its reference', async () => {
    const { deps, store, asked } = harness(script({ pages: [['documnet']], refuseAt: 'internal' }));
    await startReview(deps, store, 1);
    await replaceWord(deps, store, 'document');
    expect(asked).toStrictEqual([{ id: COMMAND_PROBLEM_DIALOG_ID, props: { code: 'internal', incident: 'incident-7' } }]);
  });

  it('sends NOTHING for a line that changed after it was read, reads it again, and says so', async () => {
    const doc = script({ pages: [['the documnet']] });
    const { deps, store, sent } = harness(doc);
    await startReview(deps, store, 1);
    doc.pages[0] = ['a documnet here'];
    await replaceWord(deps, store, 'document');
    expect(sent).toStrictEqual([]);
    const review = reviewOf(store);
    expect(review.notice).toBe(SPELLING_CHANGED);
    expect(review.current?.context).toBe('a documnet here');
  });

  it('sends nothing for a page that has not been drawn, and says to choose Replace again once it is', async () => {
    const { deps, store, sent } = harness(script({ pages: [['documnet']] }));
    await startReview(deps, store, 1);
    await replaceWord({ ...deps, cropOf: () => undefined }, store, 'document');
    expect(sent).toStrictEqual([]);
    expect(reviewOf(store).notice).toBe(SPELLING_NOT_SHOWN);
  });
});

describe('replacing in a comment and in a field', () => {
  it('edits the comment’s whole words at the version the lists were read at', async () => {
    const { deps, store, sent } = harness(script({ pages: [[]], comments: [{ page: 0, index: 2, contents: 'see teh note' }] }));
    await startReview(deps, store, 1);
    await replaceWord(deps, store, 'the');
    expect(sent).toStrictEqual([{ kind: 'editAnnotationText', page: 0, index: 2, text: 'see the note', version: asDocVersion(1) }]);
    expect(reviewOf(store).current).toBeUndefined();
  });

  it('edits a CUT comment from its whole words, never the listing’s slice', async () => {
    const whole = `teh ${'note '.repeat(120)}end`;
    const { deps, store, sent } = harness(script({ pages: [[]], comments: [{ page: 0, index: 0, contents: whole }] }));
    await startReview(deps, store, 1);
    await replaceWord(deps, store, 'the');
    expect(sent).toStrictEqual([{ kind: 'editAnnotationText', page: 0, index: 0, text: `the${whole.slice(3)}`, version: asDocVersion(1) }]);
  });

  it('SHOWS a word in a comment too long to edit, and refuses to write it, saying why', async () => {
    const { deps, store, sent } = harness(
      script({ pages: [[]], comments: [{ page: 0, index: 0, contents: 'teh note', tooLong: true }] }),
    );
    await startReview(deps, store, 1);
    expect(currentWord(store)).toBe('teh');
    await replaceWord(deps, store, 'the');
    expect(sent).toStrictEqual([]);
    expect(reviewOf(store).notice).toBe(PROBLEM_COMMENT_TOO_LONG);
  });

  it('fills a text field with its value spliced, and leaves a field listed cut unwritten', async () => {
    const { deps, store, sent } = harness(
      script({
        pages: [[]],
        fields: [
          { page: 0, index: 0, name: 'pet', value: 'cat dgo' },
          { page: 0, index: 1, name: 'long', value: 'dgo', cut: true },
        ],
      }),
    );
    await startReview(deps, store, 1);
    await replaceWord(deps, store, 'dog');
    expect(sent).toStrictEqual([
      { kind: 'fillFormField', page: 0, index: 0, value: { set: 'text', text: 'cat dog' }, version: asDocVersion(1) },
    ]);
    expect(reviewOf(store).current?.name).toBe('long');
    await replaceWord(deps, store, 'dog');
    expect(sent).toHaveLength(1);
    expect(reviewOf(store).notice).toBe(PROBLEM_COMMENT_TOO_LONG);
  });
});

describe('replacing every occurrence', () => {
  it('sends ONE block edit per page for the page text, then one edit per comment and field that holds the word', async () => {
    const { deps, store, sent } = harness(
      script({
        pages: [['teh cat', 'teh'], ['dog teh']],
        comments: [{ page: 0, index: 0, contents: 'teh and teh' }],
        fields: [{ page: 1, index: 0, name: 'pet', value: 'teh dog' }],
      }),
    );
    await startReview(deps, store, 2);
    await replaceAll(deps, store, 'the');
    // THE BLOCK WRITER, one command per page with every block of it that holds the word (ADR-0267).
    const kinds = sent.map((each) => (each as { kind: string }).kind);
    expect(kinds).toStrictEqual(['editTextOperators', 'editTextOperators', 'editAnnotationText', 'fillFormField']);
    const text = (at: number) => blocksOfEdit(sent[at] as Parameters<typeof blocksOfEdit>[0]).map((each) => each.text);
    expect([text(0), text(1)]).toStrictEqual([['the cat', 'the'], ['dog the']]);
    expect(sent.slice(2)).toStrictEqual([
      { kind: 'editAnnotationText', page: 0, index: 0, text: 'the and the', version: asDocVersion(3) },
      { kind: 'fillFormField', page: 1, index: 0, value: { set: 'text', text: 'the dog' }, version: asDocVersion(4) },
    ]);
    const review = reviewOf(store);
    expect(review.current).toBeUndefined();
    expect(review.replaced).toBe(6);
  });

  it('COUNTS WHAT CHANGED, measured by reading again: a word no block holds is not counted, and is still shown', async () => {
    const { deps, store } = harness(script({ pages: [['teh one', 'teh two']], split: new Set(['0:1']) }));
    await startReview(deps, store, 1);
    await replaceAll(deps, store, 'the');
    const review = reviewOf(store);
    expect(review.replaced).toBe(1);
    expect(review.current?.place).toStrictEqual({ kind: 'text', page: 0, line: 1, offset: 0 });
  });

  it('does not say NOTHING WAS CHANGED when the page text matched nothing but a comment was changed (RRRRRRR-16)', async () => {
    const { deps, store, sent } = harness(
      script({ pages: [['teh one']], split: new Set(['0:0']), comments: [{ page: 0, index: 0, contents: 'teh note' }] }),
    );
    await startReview(deps, store, 1);
    await replaceAll(deps, store, 'the');
    // THE PAGE TEXT HELD NOTHING A BLOCK COULD REACH, so nothing was sent for it, and the comment was edited.
    expect(sent).toMatchObject([{ kind: 'editAnnotationText' }]);
    const review = reviewOf(store);
    expect(review.replaced).toBe(1);
    expect(review.notice).not.toBe(NOTHING_TO_REPLACE);
  });

  it('CONTROL: where nothing at all was changed, it says so', async () => {
    const { deps, store } = harness(script({ pages: [['teh one']], split: new Set(['0:0']) }));
    await startReview(deps, store, 1);
    await replaceAll(deps, store, 'the');
    const review = reviewOf(store);
    expect(review.replaced).toBe(0);
    expect(review.notice).toBe(NOTHING_TO_REPLACE);
  });
});

describe('changing what the review covers', () => {
  it('reads the comments again as the setting now says, and keeps its place', async () => {
    const { deps, store, settings } = harness(
      script({ pages: [['documnet']], comments: [{ page: 0, index: 0, contents: 'teh' }] }),
    );
    settings.set(SPELLING_COMMENTS_SETTING.id, false);
    await startReview(deps, store, 1);
    expect(reviewOf(store).occurrences).toHaveLength(1);
    settings.set(SPELLING_COMMENTS_SETTING.id, true);
    await coverChanged(deps, store);
    expect(reviewOf(store).occurrences.map((each) => each.word)).toStrictEqual(['documnet', 'teh']);
    expect(currentWord(store)).toBe('documnet');
  });
});
