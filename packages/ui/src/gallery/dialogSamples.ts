import {
  MAX_SIGNATURE_FIELD,
  OCR_LANGUAGES,
} from '@monstera/contract';
import { asFileHandle } from '@monstera/shared';

import {
  CLOSE_TAB_TITLE,
  EDITING_AZURE_KEY_TITLE,
  FIND_TITLE,
  GRID_TITLE,
  KEYBOARD_SHORTCUTS_COMMAND_TITLE,
  NEXT_PAGE_TITLE,
  OPEN_DOCUMENT_TITLE,
  PREVIOUS_PAGE_TITLE,
  PRINT_COMMAND_TITLE,
  REDO_TITLE,
  ROTATE_PAGE_180_TITLE,
  ROTATE_PAGE_TITLE,
  SAVE_TITLE,
  SHOW_SEARCH_TITLE,
  THEME_TITLE,
  UNDO_TITLE,
  ZOOM_IN_TITLE,
  ZOOM_OUT_TITLE,
} from '../messages/en.js';

/**
 * The states the dialog gallery opens each registered dialog in, for review by eye (`dialogGallery.tsx`).
 *
 * One entry per dialog id the application registers (`APPLICATION_DIALOGS`), and the gallery refuses to run while
 * any id has none, or while an entry names an id nothing registers. A state is the dialog's props, which its own
 * schema validates at the open call exactly as the application's do, plus the steps that bring the body to that
 * state: typing into a field, pressing a tab or a control. The steps are run by the capture
 * (`packages/testing/src/dialogGallery.capture.ts`), never by the gallery.
 *
 * WHICH STATES: every state that changes the layout. The first is how a person meets the dialog. Then, where they
 * exist, filled, refused, long text, and each tab.
 */

/** A field, a tab or a control, found by its accessible name inside the open dialog. */
export type GalleryStep =
  | { readonly kind: 'type'; readonly field: string; readonly text: string }
  | {
      readonly kind: 'click';
      readonly name: string;
      readonly role: 'button' | 'tab' | 'radio' | 'checkbox' | 'option' | 'menuitem' | 'link';
    };

export interface DialogSample {
  /** A short name for the state, shown on the contact sheet: `opened`, `filled`, `refused`, `long`, a tab's name. */
  readonly state: string;
  readonly props: unknown;
  readonly steps?: readonly GalleryStep[];
}

const NAME = 'Quarterly report.pdf';
const LONG_NAME =
  'Regional operations review for the third quarter, with the appendices, the supporting schedules, the ' +
  'reconciliations and the commentary prepared for the annual planning meeting, final version.pdf';
const LONG_SENTENCE =
  'The figures on this page were compared with the ledger for the same period, and the totals in the second ' +
  'table do not agree with the summary on the first page, so they need checking before the report is sent. ';

/** At least `length` characters of ordinary prose, for a field whose limit is the point of the state. */
function prose(length: number): string {
  return LONG_SENTENCE.repeat(Math.ceil(length / LONG_SENTENCE.length) + 1).trim();
}

const type = (field: string, text: string): GalleryStep => ({ kind: 'type', field, text });
const press = (name: string): GalleryStep => ({ kind: 'click', name, role: 'button' });
const tick = (name: string): GalleryStep => ({ kind: 'click', name, role: 'checkbox' });
const choose = (name: string): GalleryStep => ({ kind: 'click', name, role: 'radio' });

/** A real picture behind a `blob:` address, as main hands the renderer one, so the gallery shows an image. */
function picture(svg: string): string {
  return URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
}

const STAMP_PICTURE = picture(
  '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="96" viewBox="0 0 240 96">' +
    '<rect x="6" y="6" width="228" height="84" rx="10" fill="none" stroke="#b42318" stroke-width="6"/>' +
    '<text x="120" y="62" font-family="sans-serif" font-size="40" font-weight="700" fill="#b42318" ' +
    'text-anchor="middle">RECEIVED</text></svg>',
);
const SEAL_PICTURE = picture(
  '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">' +
    '<circle cx="60" cy="60" r="54" fill="none" stroke="#1849a9" stroke-width="6"/>' +
    '<circle cx="60" cy="60" r="40" fill="none" stroke="#1849a9" stroke-width="2"/>' +
    '<text x="60" y="67" font-family="serif" font-size="22" font-weight="700" fill="#1849a9" ' +
    'text-anchor="middle">SEAL</text></svg>',
);
const SIGNATURE_PICTURE = picture(
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="120" viewBox="0 0 320 120">' +
    '<path d="M20 90 C60 10 80 110 120 60 S180 20 200 70 S260 100 300 40" fill="none" stroke="#1d2939" ' +
    'stroke-width="5" stroke-linecap="round"/></svg>',
);

const KEPT_TYPED = {
  id: '00000000-0000-4000-8000-0000000000a1',
  look: { kind: 'typed', text: 'Alex Example', font: 'great-vibes' },
} as const;
const KEPT_DRAWN = {
  id: '00000000-0000-4000-8000-0000000000a2',
  look: {
    kind: 'drawn',
    strokes: [
      [
        [0.08, 0.32],
        [0.2, 0.1],
        [0.3, 0.36],
        [0.42, 0.14],
        [0.55, 0.3],
      ],
      [
        [0.6, 0.28],
        [0.75, 0.12],
        [0.92, 0.22],
      ],
    ],
  },
} as const;

const DOCUMENTS = [
  { docId: '00000000-0000-4000-8000-0000000000b1', name: 'Annual accounts 2025.pdf' },
  { docId: '00000000-0000-4000-8000-0000000000b2', name: 'Board minutes, September.pdf' },
  { docId: '00000000-0000-4000-8000-0000000000b3', name: 'Supplier contract.pdf' },
];
/** The same documents as a second-document dialog is offered them (`sourceDocuments.ts`), each with its page count. */
const SOURCES = DOCUMENTS.map((document, index) => ({ ...document, pageCount: [12, 1, 4][index] ?? 1 }));
const LONG_SOURCES = [{ docId: '00000000-0000-4000-8000-0000000000b4', name: LONG_NAME, pageCount: 230 }, ...SOURCES];

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 9, 1, 9, 30);
const CLOUD_FILES = [
  { id: 'file-1', name: NAME, size: 1_284_000, modified: NOW - 2 * DAY },
  { id: 'file-2', name: 'Annual accounts 2025.pdf', size: 3_912_500, modified: NOW - 9 * DAY },
  { id: 'file-3', name: 'Supplier contract.pdf', size: 418_200, modified: NOW - 30 * DAY },
  { id: 'file-4', name: 'Board minutes, September.pdf', size: 256_000, modified: NOW - 41 * DAY },
];

const COMPONENTS = [
  { id: 'pdfium', name: 'PDFium', version: '7350', state: 'present', missing: 0, altered: 0, extra: 0 },
  { id: 'poppler', name: 'Poppler', version: '25.09.0', state: 'present', missing: 0, altered: 0, extra: 0 },
  { id: 'ghostscript', name: 'Ghostscript', version: '10.06.0', state: 'present', missing: 0, altered: 0, extra: 0 },
  { id: 'onlyoffice', name: 'ONLYOFFICE', version: '9.0.4', state: 'present', missing: 0, altered: 0, extra: 0 },
  { id: 'mupdf-shim', name: 'MuPDF', version: '1.26.10', state: 'present', missing: 0, altered: 0, extra: 0 },
  { id: 'ocr-models', name: 'OCR models', version: '4.1.0', state: 'present', missing: 0, altered: 0, extra: 0 },
  { id: 'fonts', name: 'Bundled open fonts', version: 'google/fonts 7085eb89a950', state: 'present', missing: 0, altered: 0, extra: 0 },
] as const;

const SHORTCUTS = [
  { id: 'document.open', title: OPEN_DOCUMENT_TITLE, chord: 'Ctrl+O', fallback: 'Ctrl+O', also: [] },
  { id: 'document.save', title: SAVE_TITLE, chord: 'Ctrl+S', fallback: 'Ctrl+S', also: [] },
  { id: 'document.print', title: PRINT_COMMAND_TITLE, chord: 'Ctrl+P', fallback: 'Ctrl+P', also: [] },
  { id: 'app.close-tab', title: CLOSE_TAB_TITLE, chord: 'Ctrl+W', fallback: 'Ctrl+W', also: ['Ctrl+F4'] },
  { id: 'edit.undo', title: UNDO_TITLE, chord: 'Ctrl+Z', fallback: 'Ctrl+Z', also: [] },
  { id: 'edit.redo', title: REDO_TITLE, chord: 'Ctrl+Y', fallback: 'Ctrl+Y', also: ['Ctrl+Shift+Z'] },
  { id: 'view.find', title: FIND_TITLE, chord: 'Ctrl+F', fallback: 'Ctrl+F', also: [] },
  { id: 'view.zoom-in', title: ZOOM_IN_TITLE, chord: 'Ctrl+=', fallback: 'Ctrl+=', also: [] },
  { id: 'view.zoom-out', title: ZOOM_OUT_TITLE, chord: 'Ctrl+-', fallback: 'Ctrl+-', also: [] },
  { id: 'view.next-page', title: NEXT_PAGE_TITLE, chord: 'PageDown', fallback: 'PageDown', also: [] },
  { id: 'view.previous-page', title: PREVIOUS_PAGE_TITLE, chord: 'PageUp', fallback: 'PageUp', also: [] },
  { id: 'document.rotate-page', title: ROTATE_PAGE_TITLE, chord: 'Ctrl+Shift+R', fallback: null, also: [] },
  { id: 'view.toggle-grid', title: GRID_TITLE, chord: null, fallback: 'Ctrl+G', also: [] },
  { id: 'view.search-panel', title: SHOW_SEARCH_TITLE, chord: null, fallback: null, also: [] },
  { id: 'app.keyboard-shortcuts', title: KEYBOARD_SHORTCUTS_COMMAND_TITLE, chord: 'Ctrl+/', fallback: 'Ctrl+/', also: [] },
];


const SIGNATURES = [
  {
    signer: 'Example Signer',
    organisation: 'Example Ltd',
    reason: 'I approve this report',
    location: 'Head office',
    notBefore: '2026-01-15T00:00:00Z',
    notAfter: '2027-01-15T00:00:00Z',
    coversDocument: true,
    coversWholeFile: true,
    signedThrough: 18360,
  },
  {
    signer: 'Finance Office',
    organisation: '',
    reason: '',
    location: '',
    notBefore: '2025-06-01T00:00:00Z',
    notAfter: '2026-12-31T00:00:00Z',
    coversDocument: true,
    coversWholeFile: false,
    signedThrough: 18360,
  },
];

/** Twelve signatures, the Signatures window's long state. */
const LONG_SIGNATURES = Array.from({ length: 12 }, (_unused, at) => ({
  signer: `Approver ${String(at + 1)}`,
  organisation: 'Example Holdings International Limited, Finance and Audit Division',
  reason: prose(200).slice(0, 200),
  location: 'Head office, second floor meeting room',
  notBefore: '2026-01-15T00:00:00Z',
  notAfter: '2027-01-15T00:00:00Z',
  coversDocument: at !== 3,
  coversWholeFile: at === 0,
  signedThrough: 18360 + at * 1024,
}));

const TABLE = {
  rows: [
    [
      { text: 'Region', clipped: false },
      { text: 'Quarter 2', clipped: false },
      { text: 'Quarter 3', clipped: false },
    ],
    [
      { text: 'North', clipped: false },
      { text: '1,240', clipped: false },
      { text: '1,310', clipped: false },
    ],
    [
      { text: 'South', clipped: false },
      { text: '980', clipped: false },
      { text: '1,045', clipped: false },
    ],
    [
      { text: 'Total', clipped: false },
      { text: '2,220', clipped: false },
      { text: '2,355', clipped: false },
    ],
  ],
};
const EXCEL = {
  index: 0,
  page: 1,
  pageCount: 4,
  tables: [TABLE],
  truncated: false,
  layout: 'sheet-per-page',
  engines: ['automatic'],
  engine: 'automatic',
  edits: [],
  range: { every: true, text: '' },
};

const SETTINGS = {
  values: {},
  storedSecrets: [],
  secretsAvailable: true,
  models: {
    anthropic: {
      source: 'fetched',
      models: [
        { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5', capabilities: { vision: true, streaming: true } },
        { id: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5', capabilities: { vision: true, streaming: true } },
      ],
    },
  },
};

/** A dialog that asks for one piece of text: opened, then with an ordinary answer typed. */
function textForm(field: string, text: string): readonly DialogSample[] {
  return [
    { state: 'opened', props: {} },
    { state: 'filled', props: {}, steps: [type(field, text)] },
  ];
}

export const DIALOG_SAMPLES: Readonly<Record<string, readonly DialogSample[]>> = {
  'dialog.about': [{ state: 'opened', props: { version: '0.1.1', installChannel: 'store' } }],
  'dialog.components': [
    { state: 'opened', props: { components: COMPONENTS, verified: false } },
    {
      state: 'verified',
      props: { components: COMPONENTS.map((component) => ({ ...component, state: 'verified' })), verified: true },
    },
    {
      state: 'changed',
      props: {
        components: COMPONENTS.map((component) =>
          component.id === 'ghostscript' ? { ...component, state: 'changed', missing: 1, altered: 2, extra: 0 } : component,
        ),
        verified: true,
      },
    },
  ],
  'dialog.ai-setup': [
    { state: 'opened', props: { secretsAvailable: true } },
    { state: 'filled', props: { secretsAvailable: true }, steps: [type('API key', 'sk-example-0000000000000000')] },
    // Azure OpenAI is the one provider that also asks for its endpoint.
    { state: 'azure', props: { secretsAvailable: true, provider: 'azure-openai' } },
    { state: 'problem', props: { secretsAvailable: true, problem: 'unauthorised', provider: 'openai' } },
    { state: 'no-storage', props: { secretsAvailable: false } },
  ],
  'dialog.donate': [{ state: 'opened', props: {} }],
  'dialog.rate-us': [{ state: 'opened', props: {} }],
  'dialog.security-update': [{ state: 'opened', props: { version: '0.2.0' } }],
  'dialog.cloud-storage': [
    {
      state: 'opened',
      props: {
        providers: [
          { provider: 'onedrive', state: 'signed-out' },
          { provider: 'google-drive', state: 'signed-out' },
        ],
        documentOpen: true,
      },
    },
    {
      state: 'listed',
      props: {
        providers: [
          { provider: 'onedrive', state: 'signed-in' },
          { provider: 'google-drive', state: 'signed-out' },
        ],
        listing: { provider: 'onedrive', files: CLOUD_FILES },
        documentOpen: true,
        note: 'signed-in',
      },
    },
    {
      state: 'empty',
      props: {
        providers: [
          { provider: 'onedrive', state: 'signed-in' },
          { provider: 'google-drive', state: 'signed-in' },
        ],
        listing: { provider: 'onedrive', files: [] },
        documentOpen: false,
      },
    },
    {
      state: 'long',
      props: {
        providers: [
          { provider: 'onedrive', state: 'signed-in' },
          { provider: 'google-drive', state: 'signed-out' },
        ],
        listing: {
          provider: 'onedrive',
          files: [
            { id: 'file-long', name: LONG_NAME, size: 12_480_000, modified: NOW - DAY },
            ...Array.from({ length: 30 }, (_unused, at) => ({
              id: `file-${String(at + 10)}`,
              name: `Monthly statement ${String(at + 1)}.pdf`,
              size: 180_000 + at * 1_000,
              modified: NOW - (at + 3) * DAY,
            })),
          ],
        },
        documentOpen: true,
      },
    },
    {
      state: 'problem',
      props: {
        providers: [
          { provider: 'onedrive', state: 'signed-out' },
          { provider: 'google-drive', state: 'signed-out' },
        ],
        documentOpen: true,
        problem: 'sign-in-cancelled',
      },
    },
    {
      state: 'not-configured',
      props: {
        providers: [
          { provider: 'onedrive', state: 'not-configured' },
          { provider: 'google-drive', state: 'not-configured' },
        ],
        documentOpen: true,
      },
    },
  ],
  'dialog.cloud-outcome': [
    { state: 'opened', props: { outcome: 'save-failed' } },
    // A refusal adds the sentence saying the changes are kept here.
    { state: 'refused', props: { outcome: 'unreachable' } },
  ],
  'dialog.cloud-view-only': [{ state: 'opened', props: { provider: 'onedrive', moment: 'opened' } }],
  // PAGES A STAMP LEFT (ADR-0254): two named, and a long document's list counted past the fifty it names.
  'dialog.pages-left': [
    { state: 'opened', props: { pages: [2, 6] } },
    { state: 'many', props: { pages: Array.from({ length: 60 }, (_, at) => at * 2) } },
  ],
  // PROVEN OUT OF MEMORY (ADR-0253): an 8 GB computer with other programs using most of it, and one where they were not,
  // whose sentence names the total alone.
  'dialog.out-of-memory': [
    { state: 'opened', props: { totalBytes: 8 * 1024 ** 3, availableBytes: 400 * 1024 ** 2, othersUsingMost: true } },
    { state: 'own', props: { totalBytes: 8 * 1024 ** 3, availableBytes: 3 * 1024 ** 3, othersUsingMost: false } },
  ],
  'dialog.keyboard-shortcuts': [
    { state: 'opened', props: { rows: SHORTCUTS, dropped: [] } },
    // Change on the first row waits for a key in place of the row's keys.
    { state: 'waiting', props: { rows: SHORTCUTS, dropped: [] }, steps: [press('Change')] },
    { state: 'dropped', props: { rows: SHORTCUTS, dropped: ['view.toggle-grid', 'document.rotate-page'] } },
  ],
  'dialog.help': [
    { state: 'opened', props: { article: null, context: 'organize', showable: [] } },
    { state: 'search', props: { article: null, context: null, showable: [] }, steps: [type('Search help', 'rotate')] },
    { state: 'no-results', props: { article: null, context: null, showable: [] }, steps: [type('Search help', 'xylophone')] },
    {
      state: 'article',
      props: {
        article: 'rotate-pages',
        context: null,
        showable: [
          { id: 'document.rotate-page', title: ROTATE_PAGE_TITLE },
          { id: 'document.rotate-page-180', title: ROTATE_PAGE_180_TITLE },
        ],
      },
    },
  ],
  'dialog.wordCount': [
    {
      state: 'opened',
      props: {
        words: 3_482,
        characters: 21_906,
        charactersNoSpaces: 18_377,
        lines: 611,
        cjkCharacters: 0,
        pagesCounted: 12,
        pageCount: 12,
      },
    },
    {
      state: 'partial',
      props: {
        words: 2_015,
        characters: 12_640,
        charactersNoSpaces: 10_598,
        lines: 352,
        cjkCharacters: 148,
        pagesCounted: 7,
        pageCount: 12,
      },
    },
  ],
  'dialog.ocr': [
    { state: 'opened', props: { pages: [0], languages: ['eng', 'fra', 'deu', 'spa'], chosen: ['eng'], servicesReady: false } },
    { state: 'ready', props: { pages: [0, 1, 2], languages: ['eng', 'fra', 'deu', 'spa'], chosen: ['eng'], servicesReady: true } },
    { state: 'every-language', props: { pages: [0], languages: [...OCR_LANGUAGES], chosen: ['eng'], servicesReady: false } },
    // No language model is provisioned on this machine.
    { state: 'unavailable', props: { pages: [0], languages: [], chosen: ['eng'], servicesReady: false } },
  ],
  'dialog.translate-page': [
    { state: 'opened', props: { providers: ['anthropic', 'openai'], pageCount: 12, hasSelection: true } },
    { state: 'no-provider', props: { providers: [], pageCount: 12, hasSelection: false } },
  ],
  'dialog.ocr-again': [
    { state: 'some', props: { recognised: 12, fresh: 3, earlier: false } },
    { state: 'every', props: { recognised: 1, fresh: 0, earlier: true } },
  ],
  'dialog.ocr-outcome': [
    { state: 'opened', props: { recognised: 4, skipped: 0, stopped: false } },
    { state: 'stopped', props: { recognised: 3, skipped: 2, stopped: true } },
  ],
  'dialog.enhance-outcome': [{ state: 'opened', props: { pages: 5 } }],
  'dialog.scan-outcome': [
    { state: 'opened', props: { scanned: 5, cropped: 4, unreadable: 1, onePage: false } },
    // NOTHING CHANGED, said as itself (N3).
    { state: 'no-sheet', props: { scanned: 1, cropped: 0, unreadable: 0, onePage: true } },
  ],
  'dialog.straighten-outcome': [
    { state: 'opened', props: { pages: 1, straightened: 1 } },
    { state: 'already-straight', props: { pages: 1, straightened: 0 } },
  ],
  'dialog.save-problem': [
    { state: 'opened', props: { outcome: 'write-failed' } },
    // THE LONGEST of the causes a save to the document's own file can be told (cloud-4 7b).
    { state: 'write-held', props: { outcome: 'write-held' } },
  ],
  'dialog.close-unsaved': [
    { state: 'opened', props: { name: NAME } },
    { state: 'long', props: { name: LONG_NAME } },
  ],
  'dialog.words-not-written': [{ state: 'opened', props: {} }],
  'dialog.command-problem': [
    { state: 'opened', props: { code: 'document-busy' } },
    // An internal failure adds the reference a person quotes when reporting it.
    { state: 'internal', props: { code: 'internal', incident: 'inc-20261001-0930-4f2a9c' } },
    // A COPY MADE FOR AN EDIT OF A SIGNED DOCUMENT and not opened: the longest sentence this dialog carries.
    { state: 'copy-at-capacity', props: { code: 'copy-at-capacity' } },
  ],
  'dialog.history-trimmed': [{ state: 'opened', props: { dropped: 25 } }],
  'dialog.permission-password-replaced': [{ state: 'opened', props: {} }],
  'dialog.component-cannot-start': [{ state: 'opened', props: {} }],
  'dialog.delete-fields': [{ state: 'opened', props: { count: 3 } }],
  'dialog.delete-pages': [
    { state: 'opened', props: { pageCount: 12, pages: [2] } },
    { state: 'refused', props: { pageCount: 12, pages: [2] }, steps: [type('Pages to delete', '9-2')] },
    { state: 'everything', props: { pageCount: 12, pages: [2] }, steps: [type('Pages to delete', '1-12')] },
  ],
  'dialog.stamp': [
    { state: 'opened', props: { pictures: [] } },
    {
      state: 'pictures',
      props: {
        pictures: [
          { id: '00000000-0000-4000-8000-0000000000c1', name: 'Received', src: STAMP_PICTURE },
          { id: '00000000-0000-4000-8000-0000000000c2', name: 'Company seal', src: SEAL_PICTURE },
        ],
      },
    },
  ],
  'dialog.signature-break': [{ state: 'opened', props: { signatures: 2 } }],
  'dialog.reset-form': [{ state: 'opened', props: {} }],
  'dialog.flatten-form': [
    { state: 'opened', props: { selected: 0 } },
    { state: 'with-selection', props: { selected: 3 } },
  ],
  'dialog.signed-edit': [{ state: 'opened', props: {} }],
  'dialog.certified-edit': [{ state: 'opened', props: { level: 'form-fill', signer: 'Grace Hopper' } }],
  // ADR-0291 question 4: a save of an uncertified document offers Save anyway; a certified one and a copy, the copy alone.
  'dialog.append-refused': [
    { state: 'save', props: { certified: false, copying: false } },
    { state: 'certified', props: { certified: true, copying: false } },
  ],
  'dialog.save-too-deep': [
    { state: 'bookmarks', props: { bookmarks: true } },
    { state: 'structure', props: { bookmarks: false } },
    { state: 'still', props: { bookmarks: true, still: true } },
  ],
  'dialog.sign-again': [
    { state: 'one', props: { count: 1, unreadable: false } },
    { state: 'several', props: { count: 3, unreadable: false } },
    { state: 'unreadable', props: { count: 0, unreadable: true } },
  ],
  'dialog.pending-redactions': [{ state: 'opened', props: { count: 3, occasion: 'save' } }],
  'dialog.kept-backups': [
    { state: 'opened', props: { kept: ['Quarterly report.bak.pdf'] } },
    {
      state: 'long',
      props: {
        kept: [
          LONG_NAME.replace(/\.pdf$/u, '.backup.pdf'),
          ...Array.from({ length: 14 }, (_unused, at) => `Quarterly report (backup ${String(at + 1)}).pdf`),
        ],
      },
    },
  ],
  'dialog.held-copies': [
    { state: 'opened', props: { held: ['Quarterly report.pdf.bak'], still: false } },
    { state: 'still', props: { held: ['Quarterly report.pdf.bak', 'Quarterly report.pdf.bak2'], still: true } },
    { state: 'long', props: { held: [LONG_NAME.replace(/\.pdf$/u, '.pdf.bak')], still: false } },
  ],
  'dialog.document-password': [
    { state: 'opened', props: { name: NAME, retry: false } },
    { state: 'filled', props: { name: NAME, retry: false }, steps: [type('Password', 'example-password')] },
    { state: 'long', props: { name: LONG_NAME, retry: true } },
  ],
  'dialog.protect-document': [
    { state: 'opened', props: {} },
    {
      state: 'filled',
      props: {},
      steps: [type('Password to open (optional)', 'example-open'), type('Password to change permissions (optional)', 'example-owner')],
    },
  ],
  'dialog.apply-redactions': [{ state: 'opened', props: { counted: { marks: 5, pages: 3 } } }],
  'dialog.redact-matches': [
    { state: 'opened', props: { page: 2 } },
    { state: 'filled', props: { page: 2 }, steps: [type('Find', 'account number')] },
  ],
  // ADR-0283: a document that states everything, one that states nothing and is encrypted, and a date typed wrong.
  'dialog.document-properties': [
    {
      state: 'opened',
      props: {
        information: {
          fields: {
            title: 'Quarterly report',
            author: 'Lin Wei',
            subject: 'Numbers for the board',
            keywords: 'q3, money',
            created: '2026-10-01T09:30:00+01:00',
            modified: '2026-10-28T16:05:00Z',
          },
          has: { info: true, xmp: true },
          creator: 'A word processor',
          producer: 'A PDF library',
          format: 'PDF-1.7',
          encryption: 'None',
          permissions: { print: true, copy: true, edit: true, annotate: true },
          pageCount: 12,
          firstPage: { width: 595.28, height: 841.89 },
          permanentId: null,
        },
        fonts: [
          { name: 'Arial', partial: true },
          { name: 'Times New Roman', partial: false },
        ],
        fontsTruncated: false,
        bytes: 2_516_582,
      },
    },
    {
      state: 'empty',
      props: {
        information: {
          fields: { title: '', author: '', subject: '', keywords: '', created: null, modified: null },
          has: { info: false, xmp: false },
          creator: null,
          producer: null,
          format: 'PDF-1.4',
          encryption: 'Standard V2 R3 128-bit RC4',
          permissions: { print: true, copy: false, edit: false, annotate: true },
          pageCount: 1,
          firstPage: { width: 612, height: 792 },
          permanentId: null,
        },
        fonts: [],
        fontsTruncated: false,
        bytes: 1_638,
      },
    },
    {
      state: 'refused',
      props: {
        information: {
          fields: { title: 'Report', author: '', subject: '', keywords: '', created: null, modified: null },
          has: { info: true, xmp: false },
          creator: null,
          producer: null,
          format: 'PDF-1.7',
          encryption: 'None',
          permissions: { print: true, copy: true, edit: true, annotate: true },
          pageCount: 3,
          firstPage: { width: 595.28, height: 841.89 },
          permanentId: null,
        },
        fonts: [],
        fontsTruncated: false,
        bytes: 40_960,
      },
      steps: [type('Created', 'the first of May')],
    },
  ],
  'dialog.sanitize-document': [
    { state: 'opened', props: {} },
    // Every part unticked, so the dialog says something must be chosen.
    {
      state: 'refused',
      props: {},
      steps: [
        tick('Embedded JavaScript and automatic actions'),
        tick('Attached files'),
        tick('Actions that submit or fetch data'),
        tick('Form fields and comments, flattened into the page'),
        // ADR-0283's fifth part, ticked at the start like the rest: left ticked, nothing was refused.
        tick('Document information: title, author, subject, keywords, dates and the programs that made it'),
      ],
    },
  ],
  'dialog.sign-document': [
    { state: 'opened', props: { placed: false, kept: [], signed: false } },
    // ALREADY SIGNED (ADR-0291, question 3): no certification is offered, and one line says why.
    { state: 'signed', props: { placed: false, kept: [], signed: true } },
    {
      state: 'filled',
      props: { placed: false, kept: [], signed: false },
      steps: [
        type('Certificate password (leave empty if it has none)', 'example-passphrase'),
        type('Signed by (optional)', 'Alex Example'),
        type('Reason (optional)', 'I approve this report'),
        type('Location (optional)', 'Head office'),
      ],
    },
    // A visible signature was drawn on the page, so the dialog also asks how it looks.
    { state: 'placed', props: { placed: true, kept: [], signed: false } },
    { state: 'kept', props: { placed: true, kept: [KEPT_TYPED, KEPT_DRAWN], signed: false } },
    {
      state: 'refused',
      props: { placed: false, kept: [], signed: false },
      steps: [type('Reason (optional)', prose(MAX_SIGNATURE_FIELD))],
    },
  ],
  'dialog.signature': [
    { state: 'opened', props: { kept: [] } },
    { state: 'type', props: { kept: [] }, steps: [press('Type')] },
    { state: 'typed', props: { kept: [] }, steps: [press('Type'), type('Your name', 'Alex Example')] },
    // A NAME ITS STYLE CANNOT WRITE: the status line names the letters, and the style list says it of each face.
    { state: 'cannot-write', props: { kept: [] }, steps: [press('Type'), type('Your name', 'Алекс')] },
    { state: 'upload', props: { kept: [] }, steps: [press('Upload')] },
    {
      state: 'picked',
      props: {
        kept: [],
        picked: { handle: asFileHandle('held-1'), name: 'My signature.png', src: SIGNATURE_PICTURE },
        keep: true,
      },
    },
    { state: 'kept', props: { kept: [KEPT_TYPED, KEPT_DRAWN] } },
  ],
  'dialog.signature-problem': [
    { state: 'opened', props: { reason: 'unreadable' } },
    { state: 'cannot-write', props: { reason: 'cannot-write', characters: 'А л е к с' } },
    // THE LONGEST SENTENCE this dialog says, a scanned PDF with a password (G3d).
    { state: 'scan-locked', props: { reason: 'scan-locked' } },
  ],
  'dialog.sign-problem': [{ state: 'opened', props: { reason: 'wrong-passphrase' } }],
  // EVERY SIGNED VERSION CHECKED AND FOUND (ADR-0291 Decision 7): each sample draws every button it can, as before the
  // checks, and the body still offers none on a signature that covers the whole file.
  'dialog.signatures': [
    {
      state: 'opened',
      props: {
        signatures: SIGNATURES,
        unreadable: false,
        fileChanged: false,
        checked: SIGNATURES.map((each) => each.signedThrough),
        verified: SIGNATURES.map((each) => each.signedThrough),
      },
    },
    { state: 'empty', props: { signatures: [], unreadable: false, fileChanged: false, checked: [], verified: [] } },
    { state: 'file-changed', props: { signatures: SIGNATURES.slice(0, 1), unreadable: false, fileChanged: true, checked: [], verified: [] } },
    {
      state: 'long',
      props: {
        signatures: LONG_SIGNATURES,
        unreadable: false,
        fileChanged: false,
        checked: LONG_SIGNATURES.map((each) => each.signedThrough),
        verified: LONG_SIGNATURES.map((each) => each.signedThrough),
      },
    },
  ],
  'dialog.docusign-send': [
    { state: 'opened', props: {} },
    {
      state: 'filled',
      props: {},
      steps: [
        type('Email subject', 'Please sign: Quarterly report'),
        type('Signer name', 'Alex Example'),
        type('Signer email', 'alex@example.com'),
      ],
    },
    { state: 'signers', props: {}, steps: [press('Add signer'), press('Add signer')] },
  ],
  'dialog.docusign-notice': [{ state: 'opened', props: { reason: 'sent' } }],
  'dialog.crop-pages': [
    { state: 'opened', props: { pages: [0] } },
    {
      state: 'filled',
      props: { pages: [0, 1, 2] },
      steps: [type('Top (points)', '36'), type('Bottom (points)', '36'), type('Left (points)', '18'), type('Right (points)', '18')],
    },
    { state: 'refused', props: { pages: [0] }, steps: [type('Top (points)', '-10')] },
  ],
  'dialog.page-background': [{ state: 'opened', props: { pages: [2] } }],
  'dialog.watermark-pages': [
    { state: 'opened', props: { pages: [0] } },
    { state: 'filled', props: { pages: [0] }, steps: [type('Text', 'CONFIDENTIAL')] },
    { state: 'refused', props: { pages: [0] }, steps: [type('Text', 'DRAFT'), type('Opacity (%)', '150')] },
    {
      state: 'editing',
      props: {
        pages: [0],
        editing: { text: 'CONFIDENTIAL', opacity: 0.25, rotationDegrees: 45, fontSize: 64, family: 'Helvetica', colour: [0.7529, 0, 0] },
      },
    },
    { state: 'picture', props: { pages: [0] }, steps: [press('Picture')] },
    { state: 'picture-editing', props: { pages: [0], editing: { opacity: 0.25, rotationDegrees: 0, scale: 0.6 } } },
  ],
  'dialog.header-footer': [
    { state: 'opened', props: { pages: [0] } },
    {
      state: 'filled',
      props: { pages: [0] },
      steps: [type('Left', 'Quarterly report'), type('Centre', 'Confidential'), type('Right', 'Page {n} of {N}')],
    },
    {
      state: 'editing',
      props: {
        pages: [0],
        editing: {
          header: { left: 'Quarterly report', centre: '', right: '' },
          footer: { left: '', centre: 'Page {n} of {N}', right: '' },
          family: 'Helvetica',
          fontSize: 10,
          marginPoints: 36,
        },
      },
    },
  ],
  'dialog.bates-number': [
    { state: 'opened', props: { pages: [0] } },
    { state: 'filled', props: { pages: [0] }, steps: [type('Prefix', 'CASE-'), type('Start at', '1001'), type('Digits', '6')] },
    { state: 'refused', props: { pages: [0] }, steps: [type('Digits', '20')] },
    {
      state: 'editing',
      props: {
        pages: [0],
        editing: {
          prefix: 'CASE-',
          suffix: '',
          start: 1001,
          digits: 6,
          edge: 'footer',
          slot: 'right',
          family: 'Helvetica',
          fontSize: 9,
          marginPoints: 36,
        },
      },
    },
  ],
  'dialog.form-scripts-notice': [
    { state: 'few', props: { names: ['Total', 'Tax'], more: 0 } },
    { state: 'many', props: { names: ['Total', 'Tax', 'Discount', 'Shipping', 'Grand total', 'Date', 'Signature date', 'Age'], more: 4 } },
  ],
  'dialog.page-marks-notice': [
    { state: 'none', props: { kind: 'watermark', none: true, older: 2, inline: 0 } },
    { state: 'left', props: { kind: 'headerFooter', none: false, older: 0, inline: 3 } },
  ],
  'dialog.page-transition': [
    { state: 'opened', props: { pages: [0] } },
    { state: 'refused', props: { pages: [0] }, steps: [type('Duration (seconds)', '90')] },
  ],
  'dialog.resize-pages': [
    { state: 'opened', props: { pages: [0] } },
    { state: 'refused', props: { pages: [0] }, steps: [type('Width (points)', 'wide')] },
  ],
  'dialog.flat-fields': [
    {
      state: 'opened',
      props: {
        candidates: [
          { key: '0:0', page: 1, name: 'full_name', label: 'Full name', kind: 'text' },
          { key: '0:1', page: 1, name: 'date_of_birth', label: 'Date of birth', kind: 'text' },
          { key: '0:2', page: 1, name: 'address', label: 'Address', kind: 'text' },
          { key: '0:3', page: 1, name: 'newsletter', label: 'Send me the newsletter', kind: 'checkbox' },
          { key: '0:4', page: 1, name: 'Delivery', label: 'Standard', kind: 'radio', option: 'Standard' },
          { key: '0:5', page: 1, name: 'Delivery', label: 'Express', kind: 'radio', option: 'Express' },
        ],
        all: false,
        pageCount: 3,
        fields: 0,
        truncated: false,
        alreadyFields: 2,
      },
    },
    {
      state: 'all-pages',
      props: {
        candidates: [
          { key: '0:0', page: 1, name: 'full_name', label: 'Full name', kind: 'text' },
          { key: '2:0', page: 3, name: 'signature_date', label: 'Date', kind: 'text' },
        ],
        all: true,
        pageCount: 3,
        fields: 12,
        truncated: false,
        alreadyFields: 12,
      },
    },
    { state: 'empty', props: { candidates: [], all: false, pageCount: 1, fields: 0, truncated: false, alreadyFields: 0 } },
    {
      state: 'already-fillable',
      props: { candidates: [], all: false, pageCount: 1, fields: 14, truncated: false, alreadyFields: 14 },
    },
    {
      state: 'long',
      props: {
        candidates: Array.from({ length: 40 }, (_unused, at) => ({
          key: `0:${String(at)}`,
          page: 1,
          name: `line_item_${String(at + 1)}_description_and_amount`,
          label: `Line item ${String(at + 1)}: description of the goods or services supplied, and the amount`,
          kind: 'text' as const,
        })),
        all: false,
        pageCount: 1,
        fields: 0,
        truncated: true,
        alreadyFields: 0,
      },
    },
  ],
  'dialog.field-copy': [
    { state: 'opened', props: { pageCount: 6, from: 0 } },
    { state: 'own-page', props: { pageCount: 6, from: 0 }, steps: [type('Pages', '1-3')] },
    { state: 'outside', props: { pageCount: 6, from: 0 }, steps: [type('Pages', '9')] },
  ],
  'dialog.tab-order': [{ state: 'opened', props: {} }],
  'dialog.import-skipped': [
    {
      state: 'rows-and-pictures',
      props: {
        skipped: [
          { reason: 'quote-never-closed', line: 14, file: null },
          { reason: 'image-unreadable', line: null, file: 'scan 3.png' },
          { reason: 'too-many-pixels', line: null, file: 'panorama.png' },
        ],
        more: 0,
      },
    },
  ],
  'dialog.import-settings-result': [
    {
      state: 'left-some',
      props: {
        applied: 18,
        skipped: [
          { id: 'old.removed-setting', reason: 'not-in-this-version' },
          { id: 'appearance.thumbnail-size', title: 'setting.viewing-thumbnail-size.title', reason: 'not-accepted' },
        ],
        more: 0,
      },
    },
  ],
  'dialog.import-form-data-result': [
    {
      state: 'left-some',
      props: {
        filled: 12,
        skipped: [
          { name: 'order_ref', reason: 'read-only' },
          { name: 'loyalty_number', reason: 'not-in-document' },
          { name: 'region', reason: 'option-not-offered' },
          { name: 'interests', reason: 'several-values' },
          { name: 'submit', reason: 'cannot-be-filled' },
        ],
        more: 0,
      },
    },
    {
      state: 'many',
      props: {
        filled: 3,
        skipped: Array.from({ length: 100 }, (_unused, at) => ({ name: `missing_field_${String(at + 1)}`, reason: 'not-in-document' as const })),
        more: 240,
      },
    },
    { state: 'nothing-needed-filling', props: { filled: 0, skipped: [{ name: 'order_ref', reason: 'read-only' }], more: 0 } },
  ],
  'dialog.import-form-data-problem': [
    { state: 'opened', props: { reason: 'unreadable' } },
    { state: 'wrong-file', props: { reason: 'matched-nothing', named: 7 } },
  ],
  'dialog.import-annotations-problem': [{ state: 'opened', props: { reason: 'unreadable' } }],
  'dialog.import-annotations-result': [
    { state: 'empty', props: { imported: 0, total: 0, pages: 3, skipped: [], more: 0 } },
    { state: 'partial', props: { imported: 1, total: 5, pages: 1, more: 0, skipped: [
      { comment: 2, page: 5, reason: 'missing-page' },
      { comment: 3, page: 1, reason: 'unsupported-kind' },
      { comment: 4, page: 1, reason: 'missing-entry', field: 'rect' },
      { comment: 5, page: 1, reason: 'invalid-entry', field: 'quadPoints' },
    ] } },
    { state: 'long', props: { imported: 2, total: 242, pages: 3, more: 140,
      skipped: Array.from({ length: 100 }, (_unused, at) => ({ comment: at + 3, page: at + 4, reason: 'missing-page' })),
    } },
  ],
  'dialog.insert-image-problem': [{ state: 'opened', props: { reason: 'too-large', limitBytes: 64 * 1024 * 1024, fileBytes: 71_200_000 } }],
  'dialog.markdown-import-problem': [
    { state: 'opened', props: { reason: 'malformed-csv', line: 14 } },
    { state: 'long', props: { reason: 'image-unreadable', file: LONG_NAME.replace(/\.pdf$/u, '.png') } },
  ],
  'dialog.workbook-incomplete': [
    {
      state: 'opened',
      props: {
        missing: [
          { sheet: 'Summary', from: 120, to: 164 },
          { sheet: 'Q3 detail', from: 1_001, to: 1_250 },
        ],
        more: 0,
      },
    },
    {
      state: 'long',
      props: {
        missing: Array.from({ length: 64 }, (_unused, at) => ({
          sheet: at === 0 ? 'Regional operations review, third quarter, supporting schedules and reconciliations' : `Region ${String(at)}`,
          from: 100 + at * 500,
          to: 350 + at * 500,
        })),
        more: 12,
      },
    },
  ],
  'dialog.boxed-characters': [
    {
      state: 'opened',
      props: {
        from: 'import',
        boxed: [
          { character: '中', line: 3, column: 8 },
          { character: '文', line: 3, column: 9 },
          { character: 'ก', line: 12, column: null },
        ],
        more: 0,
      },
    },
    {
      state: 'long',
      props: {
        from: 'import',
        boxed: Array.from({ length: 64 }, (_unused, at) => ({
          character: String.fromCodePoint(0x4e00 + at),
          line: 1_000 + at * 37,
          column: at % 5 === 0 ? null : 10_000 + at,
        })),
        more: 1_250,
      },
    },
    // AN EDIT'S BOXES, named by page (ADR-0174).
    {
      state: 'edited',
      props: {
        from: 'edit',
        boxed: [
          { character: '中', page: 0 },
          { character: String.fromCodePoint(0x1f600), page: 0 },
          { character: 'ก', page: 11 },
        ],
        more: 0,
      },
    },
  ],
  // THE OLDER COPIES A PROTECT COULD NOT ENCRYPT, backups by name and undo copies by count (ADR-0178).
  'dialog.unsealed-copies': [
    { state: 'opened', props: { copies: ['quarterly report.pdf.bak'], undoCopies: 0 } },
    {
      state: 'several',
      props: {
        copies: ['quarterly report.pdf.bak', 'quarterly report.pdf.previous', 'quarterly report (1).pdf.bak'],
        undoCopies: 0,
      },
    },
    { state: 'undo-copies', props: { copies: ['quarterly report.pdf.bak'], undoCopies: 4 } },
  ],
  'dialog.open-from-url': [
    ...textForm('Address', 'https://example.com/reports/quarterly-report.pdf'),
    { state: 'refused', props: {}, steps: [type('Address', 'http://example.com/reports/quarterly-report.pdf')] },
  ],
  'dialog.url-open-problem': [{ state: 'opened', props: { reason: 'not-a-pdf' } }],
  'dialog.open-problem': [
    { state: 'opened', props: { problems: [{ reason: 'busy' }] } },
    // SEVERAL FILES (ADR-0182): each by name, with its own sentence.
    {
      state: 'several',
      props: { problems: [{ reason: 'absent', name: 'quarterly-report.pdf' }, { reason: 'busy', name: 'contract.pdf' }] },
    },
  ],
  'dialog.read-only-file': [
    { state: 'opened', props: { access: 'read-only' } },
    { state: 'held', props: { access: 'held' } },
  ],
  'dialog.camera-capture': [
    { state: 'opened', props: { mediaFoundation: true } },
    { state: 'no-media-pack', props: { mediaFoundation: false } },
  ],
  'dialog.generate-toc': [
    {
      state: 'opened',
      props: {
        entries: [
          { title: 'Introduction', page: 0, depth: 0 },
          { title: 'Method', page: 2, depth: 0 },
          { title: 'Participants', page: 3, depth: 1 },
          { title: 'Results', page: 6, depth: 0 },
          { title: 'Linked from elsewhere', page: null, depth: 1 },
        ],
        pageCount: 12,
        tooLong: false,
      },
    },
    // A DOCUMENT WITH NO BOOKMARKS: no rows, and the person adds their own.
    { state: 'no-bookmarks', props: { entries: [], pageCount: 12, tooLong: false } },
    // AN OUTLINE TOO LONG TO EDIT HERE: said, and Insert writes it as it is.
    { state: 'too-long', props: { entries: [], pageCount: 400, tooLong: true } },
  ],
  'dialog.merge-document': [
    { state: 'opened', props: { choices: SOURCES, pageCount: 12 } },
    {
      state: 'after-page',
      props: { choices: SOURCES, pageCount: 12, draft: { placement: { side: 'after', page: 'page', typed: '4' }, documents: [] } },
    },
    // SEVERAL DOCUMENTS, one of them twice, in the order they go in (ADR-0152).
    {
      state: 'several',
      props: {
        choices: SOURCES,
        pageCount: 12,
        draft: {
          placement: { side: 'after', page: 'last', typed: '1' },
          // THE FIRST TAKES ONLY SOME OF ITS PAGES (ADR-0195), the rest every page.
          documents: [...SOURCES, ...SOURCES.slice(0, 1)].map((source, at) => ({
            docId: source.docId,
            pages: at === 0 ? '1-3, 5' : '',
          })),
        },
      },
    },
    { state: 'none-open', props: { choices: [], pageCount: 12 } },
    { state: 'long', props: { choices: LONG_SOURCES, pageCount: 12 } },
  ],
  'dialog.insert-from-pdf': [
    // AFTER PAGE 3 OF 12, the page on show.
    { state: 'opened', props: { choices: SOURCES, pageCount: 12, page: 2 } },
    {
      state: 'chosen-pages',
      props: {
        choices: SOURCES,
        pageCount: 12,
        page: 2,
        draft: { sourcePages: { every: false, text: '2-5' }, placement: { side: 'before', page: 'first', typed: '1' } },
      },
    },
    { state: 'none-open', props: { choices: [], pageCount: 12, page: 2 } },
    { state: 'long', props: { choices: LONG_SOURCES, pageCount: 12, page: 2 } },
  ],
  'dialog.convert-scan': [{ state: 'opened', props: {} }],
  'dialog.restore-version': [
    { state: 'three-versions', props: { versions: [
      { id: '1.pdf', savedAt: '2026-10-08T09:41:00.000Z', bytes: 184_320 },
      { id: '2.pdf', savedAt: '2026-10-07T16:12:00.000Z', bytes: 181_248 },
      { id: '3.pdf', savedAt: '2026-10-05T11:03:00.000Z', bytes: 2_621_440 },
    ] } },
    { state: 'one-version', props: { versions: [{ id: '1.pdf', savedAt: '2026-10-08T09:41:00.000Z', bytes: 184_320 }] } },
  ],
  'dialog.insert-markdown': [
    // AT THE END is where it opens; the page on show is the third of twelve.
    { state: 'opened', props: { pageCount: 12, page: 2 } },
    { state: 'one-page', props: { pageCount: 1, page: 0 } },
  ],
  'dialog.new-from-text': [
    // THE LIST UNREAD, as in the gallery every font row is: the three built in, and the picker's words saying so.
    { state: 'opened', props: {} },
  ],
  'dialog.insert-blank-page': [
    // ONE PAGE AFTER THE PAGE ON SHOW, the third of twelve (O3).
    { state: 'opened', props: { pageCount: 12, page: 2 } },
    { state: 'one-page', props: { pageCount: 1, page: 0 } },
  ],
  'dialog.insert-images': [
    { state: 'opened', props: { pageCount: 12, page: 2 } },
  ],
  'dialog.replace-page': [
    // ONE PAGE FROM A TWELVE-PAGE FILE: the dialog opens on its first page, so the length is kept.
    { state: 'opened', props: { choices: SOURCES, pages: [2] } },
    // PAGES APART, which pair one for one.
    { state: 'ticked', props: { choices: SOURCES, pages: [1, 4] } },
    // NOTHING ELSE OPEN: Choose file is the way to a source.
    { state: 'none-open', props: { choices: [], pages: [2] } },
    { state: 'long', props: { choices: LONG_SOURCES, pages: [2] } },
  ],
  'dialog.import-page-as-layer': [
    { state: 'opened', props: { choices: SOURCES, page: 2 } },
    { state: 'none-open', props: { choices: [], page: 2 } },
    { state: 'long', props: { choices: LONG_SOURCES, page: 2 } },
  ],
  'dialog.reimport-external-edit': [{ state: 'opened', props: { page: 2 } }],
  'dialog.external-edit-problem': [{ state: 'opened', props: { reason: 'launch-failed' } }],
  'dialog.extract-pages': [
    { state: 'opened', props: { pageCount: 12, pages: [2, 3, 4] } },
    { state: 'refused', props: { pageCount: 12, pages: [2, 3, 4] }, steps: [type('Pages to extract', '3-15')] },
  ],
  'dialog.split-document': [
    { state: 'opened', props: { pageCount: 12 } },
    {
      state: 'ranges',
      props: { pageCount: 12 },
      steps: [choose('One file for each range Each range you type becomes one PDF, for example 1-3, 4-6.'), type('Ranges', '1-4, 5-8, 9-12')],
    },
    // ONE FILE, in the singular (item 13i): "1 files will be written" until the line went through the plural rule.
    {
      state: 'one-range',
      props: { pageCount: 12 },
      steps: [choose('One file for each range Each range you type becomes one PDF, for example 1-3, 4-6.'), type('Ranges', '1-12')],
    },
    {
      state: 'refused',
      props: { pageCount: 12 },
      steps: [choose('One file for each range Each range you type becomes one PDF, for example 1-3, 4-6.'), type('Ranges', '8-3')],
    },
  ],
  'dialog.export-page-images': [
    { state: 'opened', props: { pageCount: 12 } },
    { state: 'select', props: { pageCount: 12 }, steps: [press('Select pages'), type('Page numbers', '1-3, 7')] },
    { state: 'jpeg', props: { pageCount: 12 }, steps: [press('JPEG')] },
    {
      state: 'refused',
      props: { pageCount: 12 },
      steps: [press('Select pages'), type('Page numbers', '20'), press('Choose a folder…')],
    },
  ],
  'dialog.export-word': [
    { state: 'opened', props: { pageCount: 12, readers: ['built-in', 'claude'] } },
    {
      state: 'select',
      props: { pageCount: 12, readers: ['built-in', 'claude'] },
      steps: [press('Select pages'), type('Page numbers', '1-3, 7')],
    },
    {
      state: 'refused',
      props: { pageCount: 12, readers: ['built-in', 'claude'] },
      steps: [press('Select pages'), type('Page numbers', '20'), press('Choose where to save…')],
    },
    // A HANDWRITTEN OR SCANNED DOCUMENT (ADR-0202): the readers this machine has, and what a service is sent.
    {
      state: 'scanned',
      props: { pageCount: 12, readers: ['built-in', 'claude', 'azure'] },
      steps: [choose('Handwritten or scanned')],
    },
    {
      state: 'service',
      props: { pageCount: 12, readers: ['built-in', 'claude', 'azure'] },
      steps: [choose('Handwritten or scanned'), choose('Claude'), press('Select pages'), type('Page numbers', '1-3, 7')],
    },
    { state: 'no reader', props: { pageCount: 12, readers: [] }, steps: [choose('Handwritten or scanned')] },
  ],
  'dialog.export-powerpoint': [
    { state: 'opened', props: { pageCount: 12 } },
    { state: 'select', props: { pageCount: 12 }, steps: [press('Select pages'), type('Page numbers', '1-3, 7')] },
    { state: 'exact', props: { pageCount: 12 }, steps: [press('Exact look')] },
    {
      state: 'refused',
      props: { pageCount: 12 },
      steps: [press('Select pages'), type('Page numbers', '20'), press('Choose where to save…')],
    },
  ],
  'dialog.powerpoint-outcome': [
    { state: 'fell-back', props: { fellBack: [3, 7], fellBackCount: 2, recognised: 0, noModel: false } },
    // THE LONGEST: every sentence at once, with a list the answer cut short.
    { state: 'everything', props: { fellBack: [3, 7, 9], fellBackCount: 140, recognised: 4, noModel: true } },
    { state: 'recognised', props: { fellBack: [], fellBackCount: 0, recognised: 1, noModel: false } },
  ],
  'dialog.export-text': [
    { state: 'opened', props: { pageCount: 12 } },
    {
      state: 'refused',
      props: { pageCount: 12 },
      steps: [press('Select pages'), press('Choose where to save…')],
    },
  ],
  'dialog.export-layout-text': [{ state: 'opened', props: { pageCount: 12 } }],
  'dialog.export-excel': [
    { state: 'opened', props: EXCEL },
    { state: 'select', props: { ...EXCEL, range: { every: false, text: '1, 3-4' } } },
    // With a service key stored, the dialog offers the engines; a network engine replaces the preview.
    { state: 'engines', props: { ...EXCEL, engines: ['automatic', 'built-in', 'azure', 'claude'] } },
    { state: 'service', props: { ...EXCEL, engines: ['automatic', 'built-in', 'azure', 'claude'], engine: 'claude' } },
    // A PRINTED SCAN read on this computer first (ADR-0202): nothing is sent, and the note says what it leaves in the document.
    { state: 'printed scan', props: { ...EXCEL, engines: ['automatic', 'built-in'], engine: 'built-in' } },
    { state: 'empty', props: { ...EXCEL, index: 1, page: 2, tables: [] } },
    { state: 'long', props: { ...EXCEL, tables: [TABLE, TABLE, TABLE], truncated: true } },
  ],
  'dialog.service-refused': [
    { state: 'opened', props: { page: 3, reason: 'refused', detail: 'The service did not read this page.' } },
    { state: 'long', props: { page: 3, reason: 'rejected', detail: prose(500).slice(0, 600) } },
  ],
  'dialog.print': [
    { state: 'opened', props: { dpi: 300, pageCount: 12 } },
    { state: 'select', props: { dpi: 300, pageCount: 12 }, steps: [press('Select pages'), type('Page numbers', '2-5')] },
  ],
  'dialog.pdfa-removals': [
    // THE OWNER'S CASE (N7): one note's pop-up on page 1, said by kind and page.
    {
      state: 'opened',
      props: { level: 2, leftOut: [{ page: 0, kind: 'comment-popup', count: 1 }], leftOutMore: 0, otherLeftOut: 0, tagsDropped: false },
    },
    { state: 'tags', props: { level: 2, leftOut: [], leftOutMore: 0, otherLeftOut: 0, tagsDropped: true } },
    {
      state: 'long',
      props: {
        level: 1,
        leftOut: Array.from({ length: 24 }, (_unused, at) => ({ page: at, kind: 'comment-popup' as const, count: at + 1 })),
        leftOutMore: 40,
        otherLeftOut: 3,
        tagsDropped: true,
      },
    },
  ],
  'dialog.pdfa-level': [{ state: 'opened', props: {} }],
  // ADR-0282: the question with neither fields nor tags, and with both; the report kept, lost and uncounted.
  'dialog.text-to-curves': [
    { state: 'opened', props: { fields: 0, tags: 0 } },
    { state: 'form', props: { fields: 3, tags: 12 } },
  ],
  'dialog.curves-result': [
    { state: 'opened', props: { bytes: 126_976, before: 1_638, lost: [], compared: true, fontsLeft: 0 } },
    {
      state: 'lost',
      props: {
        bytes: 6_246,
        before: 4_096,
        lost: [
          { kind: 'fields', before: 3, after: 0 },
          { kind: 'tags', before: 12, after: 0 },
        ],
        compared: true,
        fontsLeft: 0,
      },
    },
    { state: 'uncounted', props: { bytes: 968_704, before: 3_789, lost: [], compared: false, fontsLeft: 1 } },
  ],
  'dialog.optimize': [
    { state: 'opened', props: { target: { kind: 'setting', setting: 'medium' }, size: 2 * 1024 * 1024, measured: null } },
    {
      state: 'measured',
      props: { target: { kind: 'setting', setting: 'medium' }, size: 2 * 1024 * 1024, measured: { before: 8_400_000, after: 3_150_000, fits: true } },
    },
    {
      state: 'not-smaller',
      props: { target: { kind: 'setting', setting: 'high' }, size: 2 * 1024 * 1024, measured: { before: 420_000, after: 431_000, fits: true } },
    },
    // A SIZE ASKED FOR (ADR-0298): one it fits, and one it cannot reach, which offers the smallest it can go.
    {
      state: 'size-fits',
      props: { target: { kind: 'size', bytes: 2 * 1024 * 1024 }, size: 2 * 1024 * 1024, measured: { before: 8_400_000, after: 1_960_000, fits: true } },
    },
    {
      state: 'size-smallest',
      props: { target: { kind: 'size', bytes: 1024 * 1024 }, size: 1024 * 1024, measured: { before: 8_400_000, after: 3_565_158, fits: false } },
    },
  ],
  'dialog.page-barcodes': [
    {
      state: 'opened',
      props: {
        kind: 'read',
        page: 1,
        all: false,
        pageCount: 6,
        barcodes: [
          { format: 'QRCode', text: 'https://example.com/invoices/2026-0412', page: 1, index: 0 },
          { format: 'Code128', text: 'INV-2026-0412', page: 1, index: 1 },
        ],
        truncated: false,
      },
    },
    // EVERY TYPE OF CONTENT, and a contact card as its lines, over every page (the owner's list of 2026-10-07).
    {
      state: 'all-pages',
      props: {
        kind: 'read',
        page: 1,
        all: true,
        pageCount: 6,
        barcodes: [
          { format: 'QRCode', text: 'https://example.com/invoices/2026-0412', page: 1, index: 0 },
          { format: 'Code128', text: 'INV-2026-0412', page: 2, index: 0 },
          { format: 'QRCode', text: 'tel:+442079460958', page: 2, index: 1 },
          {
            format: 'QRCode',
            text: 'BEGIN:VCARD\nVERSION:3.0\nFN:Dr. Ada Okafor\nORG:Monstera Labs\nTITLE:Head of Design\nTEL;TYPE=CELL:+44 20 7946 0958\nEMAIL:ada@example.org\nADR:;;1 High Street;Leeds;;LS1 1AA;United Kingdom\nEND:VCARD',
            page: 4,
            index: 0,
          },
        ],
        truncated: false,
      },
    },
    { state: 'empty', props: { kind: 'read', page: 1, all: false, pageCount: 1, barcodes: [], truncated: false } },
    {
      state: 'long',
      props: {
        kind: 'read',
        page: 1,
        all: false,
        pageCount: 6,
        barcodes: Array.from({ length: 64 }, (_unused, at) => ({
          format: at % 2 === 0 ? 'QRCode' : 'DataMatrix',
          text: at === 0 ? prose(400).slice(0, 400) : `https://example.com/parcels/2026/${String(100_000 + at)}`,
          page: 1,
          index: at,
        })),
        truncated: true,
      },
    },
    { state: 'refused', props: { kind: 'refused', page: 1 } },
  ],
  'dialog.region-read': [
    { state: 'reading', props: { state: 'reading', engine: 'claude' } },
    { state: 'read', props: { state: 'read', engine: 'tesseract', text: 'Invoice 2026-0412\nTotal due: 1,240.00', table: false } },
    {
      state: 'table',
      props: {
        state: 'read',
        engine: 'claude',
        text: 'Names\tHours\tMinutes\tSeconds\nJohn\t7\t20\t36\nMike\t6\t10\t12\nJoe\t8\t44\t57\nJada\t7\t12\t22\nAlex\t6\t41\t05\nFrank\t5\t32\t41',
        table: true,
      },
    },
    { state: 'long', props: { state: 'read', engine: 'azure', text: prose(3000), table: false } },
    { state: 'nothing', props: { state: 'nothing', engine: 'tesseract' } },
    { state: 'failed', props: { state: 'failed', engine: 'claude', problem: { code: 'service-refused' } } },
  ],
  'dialog.place-barcode': [
    { state: 'opened', props: {} },
    { state: 'filled', props: {}, steps: [type('Text or link', 'https://example.com/invoices/2026-0412')] },
    // The previous answer could not be drawn in that format, so the dialog reopens with it and says so.
    { state: 'refused', props: { refused: { text: 'INV-2026-0412', format: 'EAN13' } } },
  ],
  'dialog.duplicate-pages': [
    { state: 'opened', props: { groups: [{ pages: [2, 7] }, { pages: [4, 9, 11] }], truncated: false } },
    { state: 'empty', props: { groups: [], truncated: false } },
    {
      state: 'long',
      props: {
        groups: Array.from({ length: 40 }, (_unused, at) => ({ pages: [at * 3, at * 3 + 1, at * 3 + 2] })),
        truncated: true,
      },
    },
  ],
  'dialog.settings-problem': [
    { state: 'opened', props: { setting: THEME_TITLE } },
    { state: 'secret', props: { setting: EDITING_AZURE_KEY_TITLE, secret: true } },
  ],
  'dialog.settings': [
    { state: 'opened', props: SETTINGS },
    ...[
      'Viewing',
      'Rendering',
      'Editing defaults',
      'Saving',
      'OCR',
      'AI',
      'Integrations',
      'Keyboard',
      'Privacy',
      'Updates',
      'Advanced',
    ].map((page) => ({ state: page.toLowerCase().replace(/ /gu, '-'), props: SETTINGS, steps: [press(page)] })),
    { state: 'search', props: SETTINGS, steps: [type('Search settings', 'page')] },
    { state: 'no-match', props: SETTINGS, steps: [type('Search settings', 'xylophone')] },
  ],
  'dialog.follow-link': [
    { state: 'opened', props: { address: 'https://example.org/annual-report', followable: true, scheme: 'https:' } },
    // ONE UNBROKEN WORD, as a tracking address is: the dialog shows it whole and breaks it anywhere.
    {
      state: 'long',
      props: {
        address: `https://example.org/track?id=${'a1b2c3d4e5'.repeat(60)}`,
        followable: true,
        scheme: 'https:',
      },
    },
    { state: 'refused', props: { address: 'file:///C:/Windows/System32/calc.exe', followable: false, scheme: 'file:' } },
    { state: 'no-scheme', props: { address: 'example.org/annual-report', followable: false, scheme: null } },
  ],
  'dialog.submit-form': [
    {
      state: 'web',
      props: { address: 'https://forms.example.org/apply', format: 'html', fields: ['applicant.name', 'applicant.city'], mail: false },
    },
    { state: 'mail', props: { address: 'mailto:forms@example.org', format: 'fdf', fields: null, mail: true } },
    // THE WHOLE DOCUMENT (ADR-0263), to a web address and to a mail one: no field list, and the mail one's two routes.
    { state: 'whole', props: { address: 'https://forms.example.org/apply', format: 'pdf', fields: null, mail: false } },
    { state: 'mail-whole', props: { address: 'mailto:forms@example.org', format: 'pdf', fields: null, mail: true } },
  ],
  'dialog.open-button-file': [{ state: 'named', props: { file: 'Applicant guide.pdf' } }],
};
