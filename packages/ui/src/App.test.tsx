// @vitest-environment happy-dom
import { I18nProvider } from '@lingui/react';
import {
  AI_PROVIDER_IDS,
  AI_SETUP_AT_START_SETTING_ID,
  type ContractClient,
  NO_FORMS_LEFT,
  clientOver,
} from '@monstera/contract';
import { type DocId, asDocId, asDocVersion, asFileHandle, err, messageKey, ok } from '@monstera/shared';
import { act, cleanup, fireEvent, render as renderBare, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from './App.js';
import { idsOf, SURFACE_PLACEMENTS } from './commandAnswers.js';
import { formatOpenEditor } from './editorKit/openEditor.js';
import { FALLBACK_FACE_SETTING } from './settings/editing.js';
import type { DropOpener, EventSubscriber } from './bridge.js';
import { CONVERT_SCAN_TARGETS } from './commands/convertScan.js';
import { reportProblem } from './commands/documentCommands.js';
import { START_SCREEN_CONTEXT } from './commands/help.js';
import { commandCoverage } from './help/articleCoverage.js';
import { HELP_ARTICLES, helpFor } from './help/articles.js';
import { COMMANDS_NO_ARTICLE, TAUGHT_IN_OTHER_WORDS, commandsNoArticle } from './help/noArticleNeeded.js';
import { CommandRegistry, type UiCommand } from './registries/commands.js';
import type { DialogRegistry } from './registries/dialogs.js';
import { SECTION_IDS } from './registries/placement.js';
import { START_SCREEN_RECENT } from './RecentFiles.js';
import { RECENT_RECHECK_MS } from './recentLine.js';
import { CONTEXT_PANEL_TAB_SETTING, DOCUMENT_PANEL_SETTING, FLOAT_BAR_POSITION_SETTING } from './settings/layout.js';
import * as projections from './surfaces/projections.js';
import { SECTION_TITLES } from './surfaces/Ribbon.js';
import type { Article, Inline } from './help/article.js';

/** An article's text with its bold written back as `**…**`, one line per block, for the sentence checks below. */
function markdownOf(article: Article): string {
  const line = (parts: readonly Inline[]): string =>
    parts.map((part) => (part.kind === 'bold' ? `**${part.text}**` : part.text)).join('');
  return article.blocks
    .flatMap((block) => {
      switch (block.kind) {
        case 'heading':
        case 'paragraph':
          return [line(block.inline)];
        case 'numbered':
        case 'bulleted':
          return block.items.flatMap((item) => [line(item.inline), ...item.nested.map(line)]);
        case 'table':
          return [...block.header, ...block.rows.flat()].map(line);
        // A PICTURE HOLDS NO SENTENCE the checks below read; its alt describes the screen, not a route.
        case 'screenshot':
          return [];
      }
    })
    .join('\n');
}
import { activateCatalogue, i18n } from './i18n.js';
import { EN } from './messages/en.js';
import { PSEUDO_LOCALE, pseudoCatalogue, pseudoMessage } from './messages/pseudo.js';
import { SettingsRegistry } from './registries/settings.js';
import { ALL_SETTINGS } from './settings/all.js';
import { REDUCE_MOTION_SETTING, THEME_SETTING } from './settings/appearance.js';
import { FIRST_PAGE } from './pageNumbering.js';
import { SettingsStore } from './settingsStore.js';
import { resetSharedPainter } from './searchHighlight.js';
import { SPLIT_VIEW_SETTING } from './settings/viewing.js';
import { AUTOSAVE_SETTING } from './settings/saving.js';
import { applyFullAppLimits } from './fullAppTestLimit.js';
import { manualChecklist } from './manualChecklist.js';

// THIS FILE RENDERS THE WHOLE APP, whose tests' measured spread crosses Vitest's default limit and whose dialog bodies
// arrive by a first import inside Testing Library's wait (`fullAppTestLimit.ts`).
applyFullAppLimits();

/**
 * The UI-level half of the wired-tools pair for `document.open`.
 *
 * §10.4: *"a control that renders but does nothing is a defect"*, and the pair
 * is what proves otherwise — this file asserts the button **dispatches exactly
 * that command**, and the kernel side asserts the command has an effect. Neither
 * counts alone: this one runs against a client whose handler is a stub, so on
 * its own it proves a button dispatches into the void.
 *
 * The rasterised page is not asserted here. happy-dom implements no canvas and
 * no worker, so PDF.js cannot parse — `proof:rendererpolicy` is where pixels are
 * read, in real Chromium.
 */
activateCatalogue('en', EN);

/**
 * THE PARSER IS STUBBED HERE, and continuous scroll is why.
 *
 * These cases are about dispatch and about surfaces: which command a control
 * sends, with what, and what the document surface renders. None is about PDF.js.
 *
 * The single-page version drew into a canvas that existed whether or not the
 * parse finished, so a stub was unnecessary — under happy-dom the parse never
 * finishes, and the cases asserted around it. The scroller cannot: **how many
 * slots a document has is the PARSER's answer**, so a surface with no parser has
 * no shape, and every case here would assert about an empty container.
 *
 * That is the seam being honest rather than a testing inconvenience. What it
 * costs is stated in `AppViewLifetime.test.tsx`'s own header — a mock is per
 * file, not per case — and what it buys is that these cases keep asking their
 * own question instead of PDF.js's.
 */
vi.mock('./documentView.js', () => ({
  openDocumentView: () =>
    Promise.resolve({
      // TWO PAGES, matching the view-model fixture below. A one-page stub would
      // make "a slot per page" and "a slot" the same observation.
      document: { numPages: 2 },
      close: () => Promise.resolve(),
    }),
  createParserWorker: () => ({ destroy: () => undefined }),
}));

// MOCKED FOR THE VIEW'S REASON: happy-dom implements no 2d context, so the real
// `renderPage` refuses before it draws — which these cases would then have to
// treat as a failure rather than as the environment.
vi.mock('./renderPage.js', async (importOriginal) => ({
  // THE REAL MODULE UNDER THE STUB, so `RenderCancelledError` is the class callers test against.
  ...(await importOriginal<typeof import('./renderPage.js')>()),
  // THE CROP AND THE ROTATION TOO, which the real one returns and this stub
  // omitted. Without them a slot measures to a size whose `crop` is undefined,
  // and the overlays that convert through it — the text layer among them — are
  // either not mounted or throw on their first conversion. The omission was
  // invisible while nothing in this file looked at an overlay.
  renderPage: () =>
    Promise.resolve({ width: 595, height: 842, crop: [0, 0, 595, 842] as const, rotation: 0, picturesDropped: false }),
}) satisfies Partial<typeof import('./renderPage.js')>);

// A PASS-THROUGH SPY, so a case can count how many times App reports a refusal. The dialog host
// shows one dialog at a time and a second replaces the first, which makes the screen blind to the
// count. Every case still gets the real function.
vi.mock('./commands/documentCommands.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./commands/documentCommands.js')>();
  return { ...actual, reportProblem: vi.fn(actual.reportProblem) };
});

function Messages({ children }: { children: ReactNode }): ReactElement {
  return <I18nProvider i18n={i18n}>{children}</I18nProvider>;
}

function render(ui: ReactElement): ReturnType<typeof renderBare> {
  return renderBare(ui, { wrapper: Messages });
}

const DOC = asDocId('doc-1');

/**
 * A store per case, because a shared one carries the previous case's writes.
 *
 * `SettingsStore` is not React state and does not reset between renders, so a
 * case that assumed the default would pass in file order and fail alone.
 */
function freshSettings(values: Readonly<Record<string, unknown>> = {}): SettingsStore {
  // THE SHIPPED LIST, not a hand-picked subset. `App` reads four settings and
  // `SettingsStore.get` throws for an unregistered id, so a subset here is a
  // store the component under test cannot run against — and a subset that
  // happened to be enough today is one that silently stops matching `main.tsx`.
  const store = new SettingsStore(new SettingsRegistry(ALL_SETTINGS));
  // THROUGH `set`, so a value a case supplies is validated by its own setting's schema as a stored one would be.
  for (const [id, value] of Object.entries(values)) store.set(id, value);
  return store;
}

// The root element is shared by every case in this file, and the theme cases
// write to it. Without this, "no attribute at the default" would pass only while
// it happened to run before the case that sets one — a case whose result depends
// on file order is one that passes for a reason it does not claim.
afterEach(() => {
  document.documentElement.removeAttribute('data-theme');
});

/**
 * A client that records every channel it is asked for, and answers `answer`.
 *
 * ## One answer for every channel, and the exceptions are declared
 *
 * `createClient` parses what comes back through the real result schema, so an
 * answer shaped for `document.open` is REFUSED by any channel that declares
 * something else — as a rejected promise, from inside a floating handler, which
 * surfaces as an unhandled rejection rather than as a failing case. It passed
 * here and reddened CI.
 *
 * So a channel whose result cannot be `answer` gets its own entry below. The map
 * is the honest shape: this helper's contract is *"one answer unless the schema
 * says otherwise"*, and leaving it implicit is what made the next channel a
 * defect rather than a decision.
 */
/** A Store package's facts: both cloud providers reached, Media Foundation present. */
const STORE_BUILD_INFO = {
  version: '0.0.0',
  installChannel: 'store',
  userName: 'A. Tester',
  cloudProviders: ['onedrive', 'google-drive'],
  mediaFoundation: true,
  regionalLocale: 'en-GB',
  physicalMemory: 0,
} as const;

const OTHER_ANSWERS: Partial<Record<string, unknown>> = {
  // Takes no parameters and answers a boolean. Nothing else in this file's
  // fixtures is shaped like it.
  'log.reveal': { revealed: false },
  // EVERY RECENT CARD ASKS FOR ITS PICTURE (ADR-0100), and a case about something else gets the placeholder.
  'document.recentPreview': { kind: 'none' },
  'document.clearRecent': { cleared: 0 },
  // The start screen asks for this on every mount, so every case that renders
  // one needs an answer. Empty and clean is the first-launch state: a list
  // here would put rows in front of cases that are about something else, and
  // `lastExitClean: false` would put a recovery offer there.
  'document.recent': { entries: [], lastExitClean: true },
  // The shell announces its close subscription on every mount (`windowClose.ts`), so every case
  // here reaches it; without an answer of the channel's own shape the envelope fails validation
  // and each case carries an unhandled rejection.
  'window.closeListening': { acknowledged: true },
  // EVERY WINDOW ASKS AS IT LOADS why the last one ended and what main holds (ADR-0253): nothing, a fresh window.
  'app.rendererEnded': { kind: 'none' },
  'document.held': { documents: [] },
  // EVERY OPEN ASKS whether the file can be saved over (cloud-4 7b); a file a person just opened usually can.
  'document.fileAccess': { access: 'writable' },
  // AND ITS CERTIFICATION, for the line at its top (ADR-0291's amendment): none, unless a case certifies it.
  'document.certification': { certification: null, signed: false },
  // AND THE OLD `.bak` FILES BESIDE IT ARE MOVED SILENTLY (ADR-0198): none moved, which is every case's position.
  'document.adoptOldBackups': { kind: 'adopted', moved: 0 },
  // E3's rating prompt asks once per mount. Not due is every case's position: a banner here would put four
  // buttons in front of cases that are about something else.
  'app.reviewPrompt': { asks: 'nothing' },
  // THE UPDATE CHECK asks once per mount (ADR-0110). Dormant is this build's own answer, and every case's position:
  // an indicator or a security notice here would put a control in front of cases about something else.
  'app.updateStatus': { status: { kind: 'dormant' } },
  // THE COMMAND LINE'S DOCUMENTS are asked for once per mount. None is every case's position: a document here would
  // open a tab in front of cases that are about something else.
  'document.openWaiting': { opened: [] },
  // THE OPEN COMMAND'S DIALOG answers a dismissal — the same default `document.open` has: nothing chosen, nothing opened.
  'document.openSeveral': { opened: [] },
};

/**
 * What `document.openSeveral` answers for ONE file the dialog returned with this outcome — the Open command is the
 * several-files channel now, and a case that is about one file's outcome says it as a list of one. `cancelled` is a
 * dismissed dialog: an empty list, as the channel answers it.
 */
function severalOf(outcome: unknown, name = 'picked.pdf'): { readonly opened: readonly unknown[] } {
  const cancelled = (outcome as { readonly kind?: unknown }).kind === 'cancelled';
  return { opened: cancelled ? [] : [{ name, outcome }] };
}

function recordingClient(answer: unknown): {
  readonly client: ContractClient;
  readonly calls: string[];
} {
  const calls: string[] = [];
  const client = clientOver((id) => {
    calls.push(id);
    return Promise.resolve(ok(OTHER_ANSWERS[id] ?? answer));
  });
  return { client, calls };
}

/**
 * The calls a COMMAND made, with the start screen's own read taken out.
 *
 * The recent list reads `document.recent` when it mounts, so *nothing was
 * dispatched* is no longer *no channel was called* — and the cases below are
 * about what a control does, not about whether a surface loads its own data.
 * Named rather than filtered inline so the exclusion is one decision with a
 * reason on it rather than four `.filter`s that read as noise.
 */
function commandCalls(calls: readonly string[]): readonly string[] {
  // `settings.loadSecrets` joins it (ADR-0056): the cloud tool is hidden until a
  // key is stored, so the registry asks which secrets are stored when the surface
  // loads — an id list, and never something a reader did.
  //
  // `app.info` joins them for the recent list's own reason (design pass H1a):
  // the start screen's footer shows the running build's version, so the shell
  // asks once when it mounts — a surface loading its own data, never a reader
  // using a control.
  // `window.closeListening` joins them, and for the same kind of reason: the shell tells main its
  // close subscription exists (`windowClose.ts`), which is the shell wiring itself up rather than a
  // reader using a control. That it is sent AT ALL is `AppClose.test.tsx`' case, where the
  // announcement is the subject instead of noise to be removed.
  // `app.reviewPrompt` joins them the same way: the shell asks main once whether the rating prompt is due
  // (E3). What the prompt then sends is `ReviewPrompt.test.tsx`' subject.
  // `crashReport.pending` joins them for the recent list's reason: the start screen asks main, each time it is shown
  // (the offer mounts with it, so File › Start screen asks again — a read, with no effect), whether the last
  // run left a crash report to offer (ADR-0109). What the offer sends is `CrashReportOffer.test.tsx`' subject.
  // `app.updateStatus` joins them the same way: the shell asks main once what this start's update check found
  // (ADR-0110). What the indicator and the notice send is the update cases' subject below.
  // `document.openWaiting` joins them the same way: the shell asks main once what the launch named on its command line.
  // What those opens do is the command-line cases' subject below.
  // `app.rendererEnded` and `document.held` join them the same way (ADR-0253): a window asks once as it loads whether
  // its renderer ended and which documents main still holds. What it does with the answer is the reloaded-window cases'
  // subject below.
  // `app.fontFamilies` joins them the same way (ADR-0268): the window reads the font list once at its first idle moment,
  // so Edit text's picker never waits for it. That it is read once, and the picker's read is the same, is
  // `fontList.test.ts`' subject.
  return calls.filter(
    (id) =>
      id !== 'app.fontFamilies' &&
      id !== 'document.recent' &&
      id !== 'settings.loadSecrets' &&
      id !== 'app.info' &&
      id !== 'window.closeListening' &&
      id !== 'app.reviewPrompt' &&
      id !== 'crashReport.pending' &&
      id !== 'app.updateStatus' &&
      id !== 'document.openWaiting' &&
      id !== 'app.rendererEnded' &&
      id !== 'document.held',
  );
}

/** One recorded call, with what the renderer sent. */
interface Sent {
  readonly id: string;
  readonly params: unknown;
}

/**
 * A client that answers each channel differently, and records the PARAMS.
 *
 * The document commands need this and `recordingClient` cannot give it: one
 * answer for every channel is enough to assert *which* command was dispatched,
 * and the wired-tools rule wants *which command with what* — a rotate that sent
 * `quarterTurns: 0` dispatches `document.execute` exactly as correctly as one
 * that rotates.
 *
 * Answers travel through the real schemas: `createClient` parses what comes
 * back, so an answer these cases invent that the contract would refuse fails
 * here rather than teaching a component a shape nothing ships.
 */
function answeringClient(answers: Readonly<Record<string, unknown>>): {
  readonly client: ContractClient;
  readonly sent: Sent[];
} {
  const sent: Sent[] = [];
  const client = clientOver((id, params) => {
    sent.push({ id, params });
    const answer = answers[id];
    if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
    return Promise.resolve(ok(answer));
  });
  return { client, sent };
}

/**
 * What opening Settings asks main before the dialog shows: the stored keys' ids, and every provider's model list as
 * main holds it (ADR-0117) — the unasked fallback here, an empty list each.
 */
const SETTINGS_OPEN_ANSWERS = {
  'settings.loadSecrets': { stored: [], available: true },
  // The Updates page's installed version (item 6): the dialog asks `app.info` as it opens.
  'app.info': { version: '0.0.0', installChannel: 'development', userName: 'A. Tester', cloudProviders: ['onedrive', 'google-drive'], mediaFoundation: true, regionalLocale: 'en-GB', physicalMemory: 0 },
  'ai.models.held': Object.fromEntries(AI_PROVIDER_IDS.map((provider) => [provider, { source: 'fallback', models: [] }])),
  // THE FONTS THE ANNOTATION FONT'S ROW OFFERS (K2): the dialog asks `app.fontFamilies` as it opens.
  'app.fontFamilies': { listed: true, families: [], more: 0 },
};

/** The answers a case needs to reach a document with the toolbar showing. */
const OPEN_DOCUMENT_ANSWERS = {
  // `OTHER_ANSWERS`' reason: the shell announces its close subscription on every mount, and these
  // fixtures throw on a channel they have no answer for.
  'window.closeListening': { acknowledged: true },
  'app.rendererEnded': { kind: 'none' as const },
  // EDIT TEXT asks main to start its engine as it is chosen (R11).
  'app.prepareEditing': { started: true },
  'document.held': { documents: [] },
  'document.fileAccess': { access: 'writable' as const },
  'document.certification': { certification: null, signed: false },
  'document.adoptOldBackups': { kind: 'adopted' as const, moved: 0 },
  'document.openWaiting': { opened: [] },
  'document.open': {
    kind: 'opened' as const,
    docId: DOC,
    version: asDocVersion(1),
    byteLength: 1024,
    name: 'annual.pdf',
  },
  // THE OPEN COMMAND'S CHANNEL (several files), answering the same one document.
  'document.openSeveral': {
    opened: [
      {
        name: 'annual.pdf',
        outcome: { kind: 'opened' as const, docId: DOC, version: asDocVersion(1), byteLength: 1024, name: 'annual.pdf' },
      },
    ],
  },
  // A parse never completes under happy-dom — no canvas, no worker — so the
  // range answer only has to be well formed. What these cases are about is the
  // dispatch, and the pixels have their own proof in real Chromium.
  'document.readRange': { kind: 'bytes' as const, bytes: new Uint8Array(8) },
  // A SETTING WRITE SUCCEEDS, as it does in the product. `persistSettings` saves every
  // change, and a fixture with no answer here refused every save — which opened the
  // "Preference not saved" dialog behind every case that changed a setting. Cases that
  // counted elements never noticed, because a modal hides nothing from
  // `querySelectorAll`; the case that first chose a document panel by its accessible
  // role did, because a modal hides everything else from role queries.
  'settings.save': { stored: true as const },
  // TWO PAGES AND ONE OF THEM TURNED. An all-zero model is what a dropped array
  // and a flat document produce alike, so a fixture of zeros would make "the
  // renderer used the model" and "the renderer ignored it" the same observation.
  'document.viewModel': { version: asDocVersion(1), pageCount: 2, rotations: [90], direction: 'L2R' },
  // NO REDACTION MARKS: a save, a close or an export reads the list first and asks only where it names one (item N1).
  'document.annotations': { version: asDocVersion(1), annotations: [], next: null, truncated: false },
  // THE SCROLLER ASKS FOR EVERY VISIBLE PAGE'S SELECTABLE TEXT, so a fixture
  // without an answer here rejects on every case that opens a document. Empty
  // rather than seeded: what these cases are about is the shell's dispatch, and
  // the text layer's own assertions live in `PageList.test.tsx` where the boxes
  // can be chosen.
  'document.pageTextLayer': {
    version: asDocVersion(1),
    lines: [],
    truncated: false,
    // `'empty'` and not `'image-only'`: these pages hold nothing, and seeding
    // the other would put a note on every page of every case in this file.
    kind: 'empty' as const,
    ownLayer: 'none' as const,
  },
};

it('choosing Organize ends the previous tool, including when Organize is already chosen', async () => {
  const { client } = answeringClient(OPEN_DOCUMENT_ANSWERS);
  const settings = freshSettings();
  render(<App client={client} settings={settings} />);
  await withDocumentOpen();
  await pressCommand('Hand — drag to move the pages', 'Home');
  for (const name of ['Tools', 'Home', 'Organize']) {
    await act(async () => {
      screen.getByRole('button', { name }).click();
      await Promise.resolve();
    });
  }
  expect(screen.getByRole('region', { name: 'Pages to organize' })).toBeTruthy();
  await pressCommand('Rectangle', 'Comment');
  await act(async () => {
    settings.set('appearance.ribbon-section', 'organize');
    await Promise.resolve();
  });
  expect(screen.getByRole('region', { name: 'Pages to organize' })).toBeTruthy();
  // A palette tool starts without changing the section. Rechoosing that same section must put it down.
  await act(async () => {
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
    await Promise.resolve();
  });
  const query = screen.getByRole('combobox', { name: 'Search commands' });
  fireEvent.change(query, { target: { value: 'Rectangle' } });
  await act(async () => {
    screen.getByRole('option', { name: 'Rectangle' }).click();
    await Promise.resolve();
  });
  expect(screen.queryByRole('region', { name: 'Pages to organize' })).toBeNull();
  await act(async () => {
    settings.set('appearance.ribbon-section', 'organize');
    await Promise.resolve();
  });
  expect(screen.getByRole('region', { name: 'Pages to organize' })).toBeTruthy();
});

/** Opens a document and settles the effects, leaving the toolbar rendered. */
/** The first page's slot, for a case about one page where the page ahead of it (ADR-0247) shows the same. */
function firstPageSlot(): HTMLElement {
  const slot = document.querySelector<HTMLElement>('.m-page-slot[data-page="0"]');
  if (slot === null) throw new Error('no first page slot');
  return slot;
}

async function withDocumentOpen(): Promise<void> {
  await act(async () => {
    screen.getByRole('button', { name: 'Open PDF…' }).click();
    await Promise.resolve();
  });
  await act(async () => {
    await Promise.resolve();
  });
}

/**
 * Shows one of §10.3's document panels by its tab, the way a person does.
 *
 * The panel is ONE AT A TIME since design pass C, so the find field, the outline and the
 * form list are not in the document while another panel shows. The tab is found by its
 * accessible name, which is the panel's name, since there is no title row.
 */
async function openPanel(name: string): Promise<void> {
  await act(async () => {
    screen.getByRole('tab', { name }).click();
    await Promise.resolve();
  });
}

/**
 * Clicks a command's control wherever the ribbon has put it.
 *
 * ## Why the cases stopped being able to say `getByRole` on their own
 *
 * The ribbon renders ONE section at a time — that is what a section rail is —
 * so a control in Organize is not in the document while Home is showing. Before
 * 2026-09-08 every command was on the floating pill, which renders all of them
 * at once, and a case could reach any of them with no navigation.
 *
 * This walks the rail the way a person does: try here, and if the control is
 * not here, select the next section that has anything in it. That makes the
 * cases below assert something STRONGER than they did — a command reachable by
 * a reader, rather than a command in a flat list — and it fails loudly, with
 * the sections it tried, when a command is placed nowhere at all.
 */
async function pressCommand(name: string, section?: string): Promise<void> {
  const tried: string[] = [];
  // BY ITS NAME, or by its full title where the row draws a shorter caption: the full title is then the button's
  // accessible description (`ToolButton`), which is how a person reading the title finds the tool on the row. A row
  // caption drops a title's closing ellipsis (*Export text…* is drawn *Export text*), so that spelling is tried too.
  const bare = name.replace(/…$/u, '');
  const found = (): HTMLElement | null =>
    screen.queryByRole('button', { name }) ??
    screen.queryAllByRole('button', { description: name })[0] ??
    screen.queryByRole('button', { name: bare }) ??
    null;

  let control = found();
  if (control === null) {
    // THE NAMED SECTION ALONE when a case names one, for the reason given at the More search below.
    const tabs = section === undefined ? /^(Home|Comment|Edit|Organize|Forms|Review|Protect|Tools)$/u : new RegExp(`^${section}$`, 'u');
    for (const tab of screen.queryAllByRole('button', { name: tabs })) {
      if (tab.hasAttribute('disabled')) continue;
      tried.push(tab.textContent);
      await act(async () => {
        tab.click();
        await Promise.resolve();
      });
      control = found();
      if (control !== null) break;
    }
  }
  if (control === null) {
    // IN A GROUP'S MORE, which is where a narrow window puts a tool — a secondary first (ADR-0098's
    // correction): each More opened and read, then closed again. ONLY IN THE SECTION NAMED
    // when a case names one: opening every More in all eight sections is some sixty renders, which
    // is what pushed three cases past their time under the full suite, and naming the section is
    // also the stronger claim — the tool is reachable where the design puts it.
    const sections = section === undefined ? /^(Home|Comment|Edit|Organize|Forms|Review|Protect|Tools)$/u : new RegExp(`^${section}$`, 'u');
    for (const tab of screen.queryAllByRole('button', { name: sections })) {
      if (tab.hasAttribute('disabled')) continue;
      await act(async () => {
        tab.click();
        await Promise.resolve();
      });
      for (const more of screen.queryAllByRole('button', { name: 'More' })) {
        await act(async () => {
          fireEvent.click(more);
          await Promise.resolve();
        });
        const item = screen.queryByRole('menuitem', { name });
        if (item !== null) {
          await act(async () => {
            item.click();
            await Promise.resolve();
          });
          return;
        }
        await act(async () => {
          fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
          await Promise.resolve();
        });
      }
    }
    throw new Error(
      `No control named "${name}" in any ribbon section or any group's More. Tried: ${tried.join(', ') || 'none'}. ` +
        `A command with no placement is reachable only from the palette, which is legitimate — ` +
        `and then this case is asserting the wrong thing rather than finding a defect.`,
    );
  }
  const target = control;
  await act(async () => {
    target.click();
    await Promise.resolve();
  });
}

/**
 * Runs a command through the MENU BAR, the way a person does (ADR-0107): the named menu opened, the named item
 * chosen. For a command whose only place is a menu — File's Cloud storage, Save a copy — this is its reader's route.
 */
async function pressMenuItem(menu: string, name: string): Promise<void> {
  const bar = screen.getByRole('menubar');
  await act(async () => {
    fireEvent.click(within(bar).getByRole('menuitem', { name: menu }));
    await Promise.resolve();
  });
  const item = await screen.findByRole('menuitem', { name });
  await act(async () => {
    fireEvent.click(item);
    await Promise.resolve();
  });
}

/**
 * Every lazily-imported dialog body a case in this file waits for, loaded once
 * before any of them runs.
 *
 * ## The defect this closes, diagnosed 2026-09-06 on its second occurrence
 *
 * `declareDialog` takes `lazy(() => import('./XBody.js'))`, so opening a dialog
 * starts a dynamic import — and `findBy*` waits **1000 ms of wall clock** for
 * the content. Under the full suite that import competes with forty-five other
 * files, and the two race. Alone it always wins, which is why the failure
 * passed in isolation and on every re-run, and read as *flaky under load*.
 *
 * The DOM at the moment of failure is what named it rather than any hypothesis:
 * `<body>` carried the scroll lock and the background `div` carried
 * `data-base-ui-inert`, so the dialog was open and its portal was mounted, and
 * the only thing missing was the body React was still importing.
 *
 * ## Why a preload and not a longer timeout
 *
 * A bigger number leaves a test whose passing depends on how many other files
 * the worker happens to be running — the same defect further away. This removes
 * the race: by the time a case clicks, the module is in the registry and
 * `lazy` resolves on the first flush.
 *
 * **Nothing a case proves is weakened.** The registry entry, the real body, the
 * parser and each result schema all still run, and `lazy` is still what mounts
 * them. What has stopped being under test is how long an import takes, which no
 * case here ever meant to assert.
 *
 * ## FIVE SITES, NOT ONE
 *
 * Delete-pages is the one that fired. About, duplicate-pages, crop and the save
 * problem wait on their bodies exactly the same way and were the same latent
 * race — closing one and leaving four is the half-fix Rule 0 names.
 *
 * **This list is hand-kept and cannot be derived**, because a `lazy` payload is
 * not awaitable from outside React. A case added for a dialog missing here gets
 * the old race back, and it will present as this one did: green alone, green on
 * a re-run, red about once in a full suite. That is the cost, written down
 * rather than discovered again.
 *
 * **AND IT WAS DISCOVERED AGAIN, 2026-09-26, exactly as predicted.** The POISONED case reads the
 * command-problem dialog's sentence, `CommandProblemBody` was never on this list, and main went red
 * on windows-latest at 7539dd80 — the dialog found, its sentence not. It is on the list now. The
 * commit before this one (6b570c3b) answered the same failure by widening the wait to 10 s
 * (`fullAppTestLimit.ts`), written without reading this block, and so took the route this block had
 * rejected. Both now stand and they are two layers, not two opinions: the preload REMOVES the race
 * for every body named here; the window is the backstop for a body someone forgets to name, so the
 * omission this block predicts costs a slower case rather than a red run. What the window cannot do
 * is make a missing entry visible — that is still this list's to get right.
 *
 * **THE LIST IS GONE, and so is the window** (the stage audit of 1e1bfad..e24eca0e, the same day). It found two more
 * bodies a full-App case reads with no preload — Cloud storage here and the close question in `AppClose.test.tsx` — so
 * the hand list had been incomplete in two files, not one. `fullAppTestLimit.ts` now loads EVERY dialog body by glob
 * when it is imported, which every file that renders `App` does, and Testing Library's default wait is back. The
 * paragraph *"This list is hand-kept and cannot be derived"* above was right about `lazy` and wrong about the list:
 * the modules can be loaded ahead of `lazy` without awaiting it.
 */

describe('App', () => {
  it('renders the document surface as a landmark', () => {
    // RESTORED, finding KKKKK-1. This assertion existed, was deleted when `App`
    // gained its props and the file was rewritten around the registry, and the
    // property survived only in `proof:rendererpolicy` — which needs a
    // provisioned Electron and reports UNVERIFIABLE on the job that installs
    // nothing. A misspelt class went from reddening every runner to reddening
    // half of them, in a commit that said nothing about the exchange.
    //
    // NOT REDUNDANT WITH THE HARNESS, and the difference is the subject: this
    // says `App` renders the landmark, and the harness says the SHIPPED BUNDLE
    // does under the pinned policy. The second is the stronger claim and it is
    // the one that cannot run everywhere, which is exactly why the cheap one
    // belongs here too.
    const { client } = recordingClient({ kind: 'cancelled' });

    const { container } = render(<App client={client} settings={freshSettings()} />);

    // `main` is the landmark role B9 requires of the document surface, and the
    // class is what `app.css` and the harness both key on — so the query is the
    // conjunction rather than either half, which is what the harness asks too.
    expect(container.querySelector('main.m-document-surface')).not.toBeNull();
  });

  it('renders the start screen from the REGISTRY, with the command’s resolved title', () => {
    // Queried by the English name rather than the key: a surface that leaked the
    // key would satisfy a query for `command.open-document.title`, which is the
    // defect the resolver exists to prevent.
    const { client } = recordingClient({ kind: 'cancelled' });

    render(<App client={client} settings={freshSettings()} />);

    expect(screen.getByRole('button', { name: 'Open PDF…' })).toBeDefined();
  });

  it('each feature card is NAMED by its title and DESCRIBED by its checked line (v5-01)', () => {
    const { client } = recordingClient({ kind: 'cancelled' });
    render(<App client={client} settings={freshSettings()} />);

    const card = screen.getByRole('button', { name: 'Export anywhere' });
    const described = document.getElementById(card.getAttribute('aria-describedby') ?? '');
    // The build's claim, not the design's: *fidelity reports* is absent because only PDF/A reports one.
    expect(described?.textContent).toBe('Export to Word, Excel, PowerPoint, images and PDF/A.');
  });

  it('the File menu opens with the three ways to open, then Recent, then Start screen (the owner’s N4)', async () => {
    const { client } = recordingClient({ kind: 'cancelled' });
    render(<App client={client} settings={freshSettings()} />);
    await act(async () => {
      fireEvent.click(within(screen.getByRole('menubar')).getByRole('menuitem', { name: 'File' }));
      await Promise.resolve();
    });
    const popup = await screen.findByRole('menu');
    // THE MENU'S OWN ORDER, read from what it draws: each item's title in sequence (its chord is beside it, not part of
    // its name), the submenu's trigger among them.
    const names = within(popup)
      .getAllByRole('menuitem')
      .map((item) => item.querySelector('.m-menu-bar__title')?.textContent ?? '');
    expect(names.slice(0, 5)).toStrictEqual(['Open PDF…', 'Open from web address…', 'Cloud storage…', 'Recent', 'Start screen']);
  });

  it('the control DISPATCHES document.openSeveral, and nothing else', async () => {
    // The wired-tools requirement, and the second half of the assertion is the
    // one that stops it being vacuous: a component that called every channel it
    // could reach would satisfy "document.openSeveral was called".
    const { client, calls } = recordingClient({ kind: 'cancelled' });
    render(<App client={client} settings={freshSettings()} />);

    await act(async () => {
      screen.getByRole('button', { name: 'Open PDF…' }).click();
      await Promise.resolve();
    });

    expect(commandCalls(calls)).toStrictEqual(['document.openSeveral']);
  });

  it('CONTROL: nothing is dispatched until the control is used', async () => {
    // Without this, the case above passes for an App that opens a document on
    // mount — which would also produce exactly one `document.open` call, and is
    // a different program.
    const { client, calls } = recordingClient({ kind: 'cancelled' });

    render(<App client={client} settings={freshSettings()} />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(commandCalls(calls)).toStrictEqual([]);
  });

  it('*Rate Us* is REGISTERED: the MENU ROW draws it, in violet beside a gold Donate, and it sends the rating answer (E3)', async () => {
    // `rateUs.test.ts` proves the command; this proves the shell registered it, which is the half a
    // tested command beside a missing registration leaves out. The start screen draws the menu row.
    const { client, calls } = recordingClient({ opened: true });
    render(<App client={client} settings={freshSettings()} />);
    await act(async () => {
      await Promise.resolve();
    });
    // NOT DUE here, so the prompt's *Rate now* is absent and this button is the only way to rate — the
    // control for the mounting case below.
    expect(screen.queryByRole('button', { name: 'Rate now' })).toBeNull();

    // WHERE, at the composition root (ADR-0113): both in the menu row, in their tones, and neither in the title bar.
    const rate = screen.getByRole('button', { name: 'Rate Us' });
    const donate = screen.getByRole('button', { name: 'Donate' });
    expect(rate.closest('.m-menu-bar__commands')).not.toBeNull();
    expect(donate.closest('.m-menu-bar__commands')).not.toBeNull();
    expect(rate.className).toContain('m-button--violet');
    expect(donate.className).toContain('m-button--gold');
    expect(document.querySelector('.m-title-bar')?.contains(rate)).toBe(false);

    await act(async () => {
      rate.click();
      await Promise.resolve();
    });

    // A DIALOG FIRST, and nothing sent to main while it is open: the Store is the answer to a button, not to *Rate Us*.
    const dialog = await screen.findByRole('dialog', { name: 'Thank you for choosing Monstera.' });
    expect(commandCalls(calls)).toStrictEqual([]);
    await act(async () => {
      within(dialog).getByRole('button', { name: 'Go to Microsoft Store' }).click();
      await Promise.resolve();
    });

    expect(commandCalls(calls)).toStrictEqual(['app.review']);
  });

  it('*Rate Us* then *Not now* sends NOTHING to main, and closes the dialog', async () => {
    const { client, calls } = recordingClient({ opened: true });
    render(<App client={client} settings={freshSettings()} />);
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      screen.getByRole('button', { name: 'Rate Us' }).click();
      await Promise.resolve();
    });
    const dialog = await screen.findByRole('dialog', { name: 'Thank you for choosing Monstera.' });
    await act(async () => {
      within(dialog).getByRole('button', { name: 'Not Now' }).click();
      await Promise.resolve();
    });
    expect(commandCalls(calls)).toStrictEqual([]);
    expect(screen.queryByRole('dialog', { name: 'Thank you for choosing Monstera.' })).toBeNull();
  });

  it('the rating prompt is MOUNTED, and drawn only when main says one is due', async () => {
    // What each answer sends is `ReviewPrompt.test.tsx`'; this is that the shell mounts it at all, against
    // the not-due answer every other case here gets.
    const client = clientOver((id) =>
      Promise.resolve(ok(id === 'app.reviewPrompt' ? { asks: 'review' } : (OTHER_ANSWERS[id] ?? { kind: 'cancelled' }))),
    );
    render(<App client={client} settings={freshSettings()} />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByRole('button', { name: 'Rate now' })).toBeTruthy();
  });

  it('the shell tells the review note that a DIALOG is open, so a request due under one is not drawn', async () => {
    // MAIN'S ANSWER IS HELD until a dialog is up: the note asked in a calm window, and it is not calm any more. The case
    // above is the control — the same answer with no dialog is drawn.
    let settle: (value: unknown) => void = () => undefined;
    const held = new Promise((resolve) => {
      settle = resolve;
    });
    const client = clientOver((id) =>
      id === 'app.reviewPrompt' ? held : Promise.resolve(ok(OTHER_ANSWERS[id] ?? { kind: 'cancelled' })),
    );
    render(<App client={client} settings={freshSettings()} />);
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      screen.getByRole('button', { name: 'Rate Us' }).click();
      await Promise.resolve();
    });
    await screen.findByRole('dialog', { name: 'Thank you for choosing Monstera.' });
    await act(async () => {
      settle(ok({ asks: 'review' }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.queryByText(/Monstera is free/u)).toBeNull();
  });

  it('a cloud file DOWNLOADING is said on screen until main answers — the note the shell draws (busyNote.ts)', async () => {
    // `cloudStorage.test.ts` proves the command raises and ends the note; this is that the shell DRAWS it, with
    // main's answer held back so the download is still under way when the case looks.
    let answer: (value: unknown) => void = () => undefined;
    const pending = new Promise((settle) => {
      answer = settle;
    });
    const client = clientOver((id) => {
      if (id === 'cloud.open') return pending.then((value) => ok(value));
      if (id === 'cloud.status') return Promise.resolve(ok({ providers: [{ provider: 'onedrive', state: 'signed-in' }] }));
      // A BUILD THAT REACHES A PROVIDER: without it the cloud commands are hidden (ADR-0091, corrected 2026-10-14).
      if (id === 'app.info') return Promise.resolve(ok(STORE_BUILD_INFO));
      if (id === 'cloud.list') {
        return Promise.resolve(ok({ kind: 'listed', files: [{ id: 'f1', name: 'contract.pdf', size: 9, modified: null }] }));
      }
      const known = (OPEN_DOCUMENT_ANSWERS as Record<string, unknown>)[id] ?? OTHER_ANSWERS[id];
      return known === undefined ? Promise.reject(new Error(`no answer for ${id}`)) : Promise.resolve(ok(known));
    });
    render(<App client={client} settings={freshSettings()} />);
    await withDocumentOpen();
    // POLLED INSIDE `act`, one task at a time. The cloud dialog's body is a `React.lazy` import, so when it
    // arrives is a module load rather than a number of promise hops, and `findBy*` — which polls OUTSIDE `act` —
    // never saw it here in three runs of three: this environment is not configured for `act` and draws inside it.
    const until = async <T,>(find: () => T | null, what: string): Promise<T> => {
      for (let tries = 0; tries < 100; tries += 1) {
        const found = find();
        if (found !== null) return found;
        await act(async () => {
          await new Promise((done) => setTimeout(done, 0));
        });
      }
      throw new Error(`${what} never appeared`);
    };

    await pressMenuItem('File', 'Cloud storage…');
    (await until(() => screen.queryByRole('button', { name: 'Show my PDFs' }), 'Show my PDFs')).click();
    (await until(() => screen.queryByRole('button', { name: 'Open contract.pdf' }), 'the listed file')).click();

    expect(await until(() => screen.queryByText('Downloading contract.pdf…'), 'the download note')).toBeTruthy();

    // AND IT GOES when main answers — here with a refusal, which reopens the dialog rather than a tab.
    await act(async () => {
      answer({ kind: 'refused', reason: 'unreachable' });
      await pending;
      await Promise.resolve();
    });
    expect(screen.queryByText('Downloading contract.pdf…')).toBeNull();
  });

  it('shows the page surface once a document is open, and stops showing the start screen', async () => {
    // The `opened` answer is what turns the start screen into a document view.
    // Both halves are asserted because a surface that added the pages WITHOUT
    // removing the start screen is a different defect from one that did neither.
    //
    // `answeringClient` rather than `recordingClient` since continuous scroll:
    // the list's LENGTH comes from the view model's page count, so a client that
    // answers every channel the same way cannot produce a document with pages.
    // That is the scroller's shape being real rather than a test detail — a
    // surface built from a count has to be given one.
    const { client } = answeringClient(OPEN_DOCUMENT_ANSWERS);
    const { container } = render(<App client={client} settings={freshSettings()} />);

    await withDocumentOpen();

    // TWO PAGES, because the fixture's model says two. A list that rendered one
    // slot per document, or a fixed number, passes `not.toBeNull()` and fails
    // this — which is the difference between *a surface appeared* and *the
    // document's shape appeared*.
    expect(container.querySelectorAll('.m-page-slot')).toHaveLength(2);
    // And the first page has a canvas: slots exist for every page, a canvas only
    // for the ones in view.
    expect(container.querySelector('canvas.m-page')).not.toBeNull();
    // THE START SCREEN ITSELF, not the absence of an Open button.
    //
    // That button WAS the proxy, and it stopped being one on 2026-09-08 when
    // the ribbon gained Home › File: opening another document with one already
    // open is a thing a reader does, so the control is correctly present and
    // the old assertion would now fail for a build that is right. The subject
    // is the start screen, so the query names it.
    expect(container.querySelector('.m-start-screen')).toBeNull();
  });

  it('*Accessibility check* chooses the LEFT panel’s Accessibility tab and runs the check; the right panel gains no tab (ADR-0265)', async () => {
    // THE SHELL'S HALF of the pair: `AccessibilityPanel.test.tsx` proves what the panel shows and `DocumentPanel.test.tsx`
    // that it is a tab of the strip; this is that the command registered in the shell reaches that tab, over a document,
    // and that the right panel never gains an Accessibility tab.
    const { client, sent } = answeringClient({
      ...OPEN_DOCUMENT_ANSWERS,
      'document.accessibilityCheck': {
        version: asDocVersion(1),
        rules: [{ clause: '6.2', test: 1, verdict: 'failed' as const, count: 1, pages: [], spots: [] }],
        humanChecks: [],
      },
    });
    render(<App client={client} settings={freshSettings()} />);
    await withDocumentOpen();
    const strip = document.querySelector<HTMLElement>('[data-pane="document-panel"]');
    if (strip === null) throw new Error('no document panel');
    const tab = within(strip).getByRole('tab', { name: 'Accessibility' });
    expect(tab.getAttribute('aria-selected')).toBe('false');

    await pressCommand('Accessibility check', 'Review');
    await act(async () => {
      await Promise.resolve();
    });

    // THE LEFT PANEL'S OWN TAB, chosen, and its panel showing the check's result; the right panel has no such tab.
    expect(within(strip).getByRole('tab', { name: 'Accessibility' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getAllByRole('tab', { name: 'Accessibility' })).toHaveLength(1);
    expect(sent.map((call) => call.id)).toContain('document.accessibilityCheck');
    expect(within(strip).getByText('Needs fixing')).toBeTruthy();
    // NOTHING DISPLACED: the Pages tab is in the strip, and choosing it shows the thumbnails' panel again.
    expect(within(strip).getByRole('tab', { name: 'Pages' })).toBeTruthy();
  });

  it('a cancelled pick leaves the start screen alone', async () => {
    // ASSERT THE STATE THAT DID NOT CHANGE. A user dismissing a picker is an
    // outcome, and the App's correct response is to do nothing — which is also
    // what a broken dispatch produces, so the case above is what separates them.
    const { client } = recordingClient({ kind: 'cancelled' });
    const { container } = render(<App client={client} settings={freshSettings()} />);

    await act(async () => {
      screen.getByRole('button', { name: 'Open PDF…' }).click();
      await Promise.resolve();
    });

    expect(screen.getByRole('button', { name: 'Open PDF…' })).toBeDefined();
    expect(container.querySelector('canvas.m-page')).toBeNull();
  });

  it('the registered CHORD dispatches the same command the button does', async () => {
    // Exit clause 8. The chord is a property of the command — the shortcut map
    // is a projection of the registry — so this asserts the projection reaches a
    // real key press, not that a keymap file has an entry.
    const { client, calls } = recordingClient({ kind: 'cancelled' });
    render(<App client={client} settings={freshSettings()} />);

    await act(async () => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'o', ctrlKey: true, cancelable: true }),
      );
      await Promise.resolve();
    });

    expect(commandCalls(calls)).toStrictEqual(['document.openSeveral']);
  });

  it('CONTROL: an UNREGISTERED chord dispatches nothing and is left to the browser', async () => {
    // Both halves matter. Without the first, the case above passes for a handler
    // that runs the one command on any key at all. The second is the rule
    // `dispatchChord` exists for: a chord no command claims must not be
    // swallowed, because an application that eats a shortcut to run nothing is
    // the report nobody can reproduce.
    const { client, calls } = recordingClient({ kind: 'cancelled' });
    render(<App client={client} settings={freshSettings()} />);

    const event = new KeyboardEvent('keydown', { key: 'j', ctrlKey: true, cancelable: true });
    await act(async () => {
      document.dispatchEvent(event);
      await Promise.resolve();
    });

    expect(commandCalls(calls)).toStrictEqual([]);
    expect(event.defaultPrevented).toBe(false);
  });

  it('a key a person CHOSE runs the command, and the key it had before no longer does (ADR-0111)', async () => {
    const { client, calls } = recordingClient({ kind: 'cancelled' });
    const settings = freshSettings();
    settings.set('keyboard.shortcuts', { 'document.open': 'ctrl+shift+o' });
    render(<App client={client} settings={settings} />);

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', ctrlKey: true, cancelable: true }));
      await Promise.resolve();
    });
    // THE OLD KEY FIRST, so an application still answering it cannot pass on the new one's call.
    expect(commandCalls(calls)).toStrictEqual([]);

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'O', ctrlKey: true, shiftKey: true, cancelable: true }));
      await Promise.resolve();
    });
    expect(commandCalls(calls)).toStrictEqual(['document.openSeveral']);
  });

  it('while a dialog is open the page’s shortcuts do nothing — the key is the dialog’s (ADR-0111)', async () => {
    const { client, calls } = recordingClient({ version: '1.2.3', installChannel: 'development', userName: 'A. Tester', cloudProviders: ['onedrive', 'google-drive'], mediaFoundation: true, regionalLocale: 'en-GB', physicalMemory: 0 });
    render(<App client={client} settings={freshSettings()} />);
    await act(async () => {
      screen.getByRole('button', { name: 'About' }).click();
      await Promise.resolve();
    });
    expect(await screen.findByRole('dialog', { name: 'About Monstera' })).toBeDefined();

    const event = new KeyboardEvent('keydown', { key: 'o', ctrlKey: true, cancelable: true });
    await act(async () => {
      document.dispatchEvent(event);
      await Promise.resolve();
    });
    // THE SAME KEY the cases above show opening a document, with nothing sent and the key left alone.
    expect(commandCalls(calls).filter((id) => id === 'document.openSeveral')).toStrictEqual([]);
    expect(event.defaultPrevented).toBe(false);
  });

  it('the claimed chord IS prevented, so the browser does not act on it too', async () => {
    const { client } = recordingClient({ kind: 'cancelled' });
    render(<App client={client} settings={freshSettings()} />);

    const event = new KeyboardEvent('keydown', { key: 'o', ctrlKey: true, cancelable: true });
    await act(async () => {
      document.dispatchEvent(event);
      await Promise.resolve();
    });

    expect(event.defaultPrevented).toBe(true);
  });

  it('a STORED theme is applied at launch: a hydrate after the first render moves the root attribute', async () => {
    // THE STARTUP ORDER, which the case below does not reach. `main.tsx` fires the hydrate
    // and renders without waiting, so the stored theme lands after `useTheme` first applied
    // the fallback. The notification is `*`, and the effect listened for its own id only.
    // Found by the design pass's screenshot of a stored light theme rendering dark.
    const { client } = recordingClient({ kind: 'cancelled' });
    const settings = freshSettings();
    render(<App client={client} settings={settings} />);
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);

    await act(async () => {
      settings.hydrate({ [THEME_SETTING.id]: 'light' });
      await Promise.resolve();
    });

    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('REDUCE MOTION moves the root to data-motion="reduced", and back, including after a hydrate', async () => {
    // The attribute IS the effect: `app.css` stills every motion under it (`reducedMotion.test.ts` holds that list).
    const { client } = recordingClient({ kind: 'cancelled' });
    const settings = freshSettings();
    render(<App client={client} settings={settings} />);
    expect(document.documentElement.dataset['motion']).toBe('full');

    await act(async () => {
      settings.hydrate({ [REDUCE_MOTION_SETTING.id]: true });
      await Promise.resolve();
    });
    expect(document.documentElement.dataset['motion']).toBe('reduced');

    await act(async () => {
      settings.set(REDUCE_MOTION_SETTING.id, false);
      await Promise.resolve();
    });
    expect(document.documentElement.dataset['motion']).toBe('full');
  });

  it('and WINDOWS asking for reduced motion reduces it with the setting off', () => {
    const matchMedia = vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) =>
        ({
          matches: query === '(prefers-reduced-motion: reduce)',
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    );
    const { client } = recordingClient({ kind: 'cancelled' });
    render(<App client={client} settings={freshSettings()} />);

    expect(document.documentElement.dataset['motion']).toBe('reduced');
    matchMedia.mockRestore();
  });

  it('the registered SETTING is read, and changing it moves the root attribute', async () => {
    // Exit clause 7, and the assertion is the whole point of it: a registered
    // key nothing reads is the display-only sin one layer down. `tokens.css`
    // remaps every token under `[data-theme]`, so the attribute IS the effect —
    // no component consults this value again.
    const { client } = recordingClient({ kind: 'cancelled' });
    const settings = freshSettings();
    render(<App client={client} settings={settings} />);

    // `system` is a value, not an absence: the bare `:root` block is what it
    // resolves to, so the attribute is removed rather than spelt `system`.
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);

    await act(async () => {
      settings.set(THEME_SETTING.id, 'dark');
      await Promise.resolve();
    });

    expect(document.documentElement.dataset['theme']).toBe('dark');
  });

  it('CONTROL: a value the schema refuses does NOT move it', async () => {
    // Without this, the case above passes for a component that writes whatever
    // it is handed — and the registry's validation would then be decoration.
    // `set` refuses, so the attribute must still say what the last valid write
    // said rather than following the rejected one.
    const { client } = recordingClient({ kind: 'cancelled' });
    const settings = freshSettings();
    render(<App client={client} settings={settings} />);

    await act(async () => {
      settings.set(THEME_SETTING.id, 'dark');
      await Promise.resolve();
    });
    expect(() => {
      settings.set(THEME_SETTING.id, 'chartreuse');
    }).toThrow();

    expect(document.documentElement.dataset['theme']).toBe('dark');
  });

  it('the registered DIALOG opens with what main said, through the one mount point', async () => {
    // Exit clause 6, and the content is the point: this dialog shows the running
    // application's real version and channel, so it is wrong the moment anything
    // about it breaks — rather than a dialog that renders correctly whatever the
    // application is doing.
    const { client } = recordingClient({ version: '1.2.3', installChannel: 'development', userName: 'A. Tester', cloudProviders: ['onedrive', 'google-drive'], mediaFoundation: true, regionalLocale: 'en-GB', physicalMemory: 0 });
    render(<App client={client} settings={freshSettings()} />);

    await act(async () => {
      screen.getByRole('button', { name: 'About' }).click();
      await Promise.resolve();
    });

    // The TITLE arrives with the dialog and the BODY arrives with its chunk —
    // Decision 7's laziness — so finding the dialog and then reading its text
    // asserts on the Suspense fallback. Measured, exactly that: `textContent`
    // was "About Monstera" and nothing else. Waiting for the content is the
    // assertion; the dialog it sits in is checked by the query's own ancestry.
    expect(await screen.findByRole('dialog', { name: 'About Monstera' })).toBeDefined();
    expect(await screen.findByText('1.2.3')).toBeDefined();
    // THE CHANNEL IN WORDS, and what Monstera is in place of how a channel is updated (ADR-0236).
    expect(await screen.findByText('Development build')).toBeDefined();
    expect(await screen.findByText('Monstera is a PDF editor for Windows.')).toBeDefined();
    // THE COPYRIGHT HOLDER, inside the dialog: the start screen's footer says it too, so a page-wide query would pass
    // on the footer behind the dialog.
    const about = screen.getByRole('dialog', { name: 'About Monstera' });
    expect(within(about).getByText('©')).toBeDefined();
    // THE WORDS DRAWN, which the button primitive's `shown` puts in an aria-hidden span beside the visually hidden full
    // name — so the button's whole text is both, and the drawn half is read on its own.
    const link = within(about).getByRole('button', { name: 'Tenslor Inc. (opens tenslor.com in your browser)' });
    expect(link.querySelector('[aria-hidden]')?.textContent).toBe('Tenslor Inc.');
  });

  it('About’s pages are OPENED BY NAME — the source, the third-party licences and the © holder’s site — and closing opens nothing', async () => {
    for (const [control, page] of [
      ['Source code', 'source'],
      ['Third-party licences', 'licences'],
      // R5: the start screen's footer behind the dialog has the same link, so the press is looked for in the dialog.
      ['Tenslor Inc. (opens tenslor.com in your browser)', 'publisher'],
    ] as const) {
      const sent: Sent[] = [];
      const client = clientOver((id, params) => {
        sent.push({ id, params });
        if (id === 'app.info') return Promise.resolve(ok({ version: '1.2.3', installChannel: 'store', userName: 'A. Tester', cloudProviders: ['onedrive', 'google-drive'], mediaFoundation: true, regionalLocale: 'en-GB', physicalMemory: 0 }));
        if (id === 'app.openWebPage') return Promise.resolve(ok({ opened: true }));
        return Promise.resolve(ok(OTHER_ANSWERS[id] ?? { kind: 'cancelled' }));
      });
      const { unmount } = render(<App client={client} settings={freshSettings()} />);
      await act(async () => {
        screen.getByRole('button', { name: 'About' }).click();
        await Promise.resolve();
      });
      // The body has arrived (its chunk is lazy) before its buttons are looked for.
      expect(await screen.findByText(/Monstera is a PDF editor for Windows/u)).toBeDefined();
      await act(async () => {
        (await within(screen.getByRole('dialog', { name: 'About Monstera' })).findByRole('button', { name: control })).click();
        await Promise.resolve();
      });
      await act(async () => {
        await new Promise((settle) => setTimeout(settle, 0));
      });
      // THE WHOLE PARAMETER: a place, never an address.
      expect(sent.filter((call) => call.id === 'app.openWebPage'), control).toStrictEqual([
        { id: 'app.openWebPage', params: { page } },
      ]);
      unmount();
    }
  });

  it('the start screen’s "Tenslor Inc." opens the © holder’s site BY NAME, and only on a press (R5)', async () => {
    const sent: Sent[] = [];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      if (id === 'app.openWebPage') return Promise.resolve(ok({ opened: true }));
      return Promise.resolve(ok(OTHER_ANSWERS[id] ?? { kind: 'cancelled' }));
    });
    const { unmount } = render(<App client={client} settings={freshSettings()} />);
    const link = await screen.findByRole('button', { name: 'Tenslor Inc. (opens tenslor.com in your browser)' });
    // NOTHING AT START (invariant 24): drawing the footer opens no page.
    expect(sent.filter((call) => call.id === 'app.openWebPage')).toStrictEqual([]);
    await act(async () => {
      link.click();
      await Promise.resolve();
    });
    expect(sent.filter((call) => call.id === 'app.openWebPage')).toStrictEqual([{ id: 'app.openWebPage', params: { page: 'publisher' } }]);
    unmount();
  });

  describe('the update check’s renderer half (ADR-0110)', () => {
    /** A client whose update check found `status`, recording what the page sends. */
    const updating = (status: unknown): { client: ContractClient; sent: Sent[] } => {
      const sent: Sent[] = [];
      const client = clientOver((id, params) => {
        sent.push({ id, params });
        if (id === 'app.updateStatus') return Promise.resolve(ok({ status }));
        if (id === 'app.info') return Promise.resolve(ok({ version: '1.3.0', installChannel: 'store', userName: 'A. Tester', cloudProviders: ['onedrive', 'google-drive'], mediaFoundation: true, regionalLocale: 'en-GB', physicalMemory: 0 }));
        if (id === 'app.openStore') return Promise.resolve(ok({ opened: true }));
        if (id === 'app.acknowledgeSecurityUpdate') return Promise.resolve(ok({ acknowledged: true }));
        return Promise.resolve(ok(OTHER_ANSWERS[id] ?? { kind: 'cancelled' }));
      });
      return { client, sent };
    };

    it('a newer version puts Update available in the title bar, and pressing it opens the Store’s listing by name', async () => {
      const { client, sent } = updating({ kind: 'newer', version: '1.4.0' });
      render(<App client={client} settings={freshSettings()} />);
      const indicator = await screen.findByRole('button', { name: 'Update available' });
      await act(async () => {
        indicator.click();
        await Promise.resolve();
      });
      expect(sent.filter((call) => call.id === 'app.openStore')).toStrictEqual([
        { id: 'app.openStore', params: { page: 'listing' } },
      ]);
    });

    it('CONTROL: a dormant answer draws no indicator and opens no notice', async () => {
      const { client } = updating({ kind: 'dormant' });
      render(<App client={client} settings={freshSettings()} />);
      // THE ANSWER ARRIVED before absence is read, so the absence is about the answer rather than about timing.
      await act(async () => {
        await new Promise((settle) => setTimeout(settle, 0));
      });
      expect(screen.queryByRole('button', { name: 'Update available' })).toBeNull();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('an unacknowledged security release opens the notice at start, and I understand acknowledges it', async () => {
      const { client, sent } = updating({ kind: 'security', version: '1.4.0', acknowledged: false });
      render(<App client={client} settings={freshSettings()} />);
      // THE START'S ANSWERS SETTLED INSIDE `act`, then the dialog asked for at once: the notice opens after the update
      // status is answered and the whole App drawn again, twice, which measured 789–932 ms alone on 2026-10-17 (the
      // owner's machine, three runs) — inside Testing Library's 1000 ms wait, so a full suite's load ran it past and the
      // case failed at random. `act` waits for the work rather than a clock; a notice that never opens still fails here.
      await act(async () => {
        await new Promise((settle) => setTimeout(settle, 0));
      });
      expect(screen.getByRole('dialog', { name: 'Important security update' })).toBeDefined();
      expect(await screen.findByText(/Monstera 1\.4\.0 fixes a security problem/u)).toBeDefined();
      await act(async () => {
        (await screen.findByRole('button', { name: 'I understand' })).click();
        await Promise.resolve();
      });
      await act(async () => {
        await new Promise((settle) => setTimeout(settle, 0));
      });
      expect(sent.filter((call) => call.id === 'app.acknowledgeSecurityUpdate')).toHaveLength(1);
      expect(sent.filter((call) => call.id === 'app.openStore')).toStrictEqual([]);
    });

    // ADR-0236's correction: About says nothing about updates, even on a run that asked monsterapdf.com — the one
    // status that used to draw a line, so this fixture is the one the old dialog fails on.
    it('About says nothing about updates on a run that asked, and opening it asks main nothing about them', async () => {
      const { client, sent } = updating({ kind: 'current' });
      render(<App client={client} settings={freshSettings()} />);
      await act(async () => {
        await new Promise((settle) => setTimeout(settle, 0));
      });
      const before = sent.filter((call) => call.id === 'app.updateStatus').length;
      await act(async () => {
        screen.getByRole('button', { name: 'About' }).click();
        await Promise.resolve();
      });
      // CONTROL: the dialog's lines are drawn and this query sees them.
      expect(await screen.findByText('Monstera is a PDF editor for Windows.')).toBeDefined();
      const lines = [...document.querySelectorAll('.m-about__line')].map((line) => line.textContent);
      expect(lines.length).toBeGreaterThan(2);
      expect(lines.filter((line) => /update|monsterapdf/iu.test(line))).toStrictEqual([]);
      // THE DECISION, not only its end state: About no longer reads the update status at all.
      expect(sent.filter((call) => call.id === 'app.updateStatus')).toHaveLength(before);
    });
  });

  it('CONTROL: nothing is mounted until the dialog is opened', async () => {
    // `DialogHost` renders nothing when none is open — not a hidden dialog — so
    // without this the case above passes for a host that mounts every registered
    // dialog and shows one. A mounted-but-closed dialog keeps its body's state
    // across opens, which is the defect Decision 7's laziness exists for.
    const { client } = recordingClient({ version: '1.2.3', installChannel: 'development', userName: 'A. Tester', cloudProviders: ['onedrive', 'google-drive'], mediaFoundation: true, regionalLocale: 'en-GB', physicalMemory: 0 });
    render(<App client={client} settings={freshSettings()} />);

    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  describe('the document commands, and the toolbar that projects them', () => {
    it('the toolbar is ABSENT until a document is open', async () => {
      // §10.4's rule one layer up from a dead button: an empty container that
      // looks like a surface under construction. Every command placed here
      // declares `when`, so the model is empty and `QuickToolbar` renders null —
      // and this is what says the `when` is doing the work rather than the
      // component checking application state, which would be the surface
      // deciding its own contents.
      const { client } = answeringClient(OPEN_DOCUMENT_ANSWERS);
      render(<App client={client} settings={freshSettings()} />);

      expect(screen.queryByRole('toolbar')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Rotate page' })).toBeNull();

      await withDocumentOpen();

      expect(screen.getByRole('toolbar', { name: 'Float bar' })).toBeDefined();
    });

    it('a HIDDEN toolbar is restored by its chord, in the real application (§7)', async () => {
      // The guarantee §7 states: a hidden surface can always be restored. The pill's own controls
      // are gone once it is hidden, so what restores it must be something else — here the chord
      // the registry projects, pressed on the document the application listens to.
      const { client } = answeringClient(OPEN_DOCUMENT_ANSWERS);
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();
      expect(screen.getByRole('toolbar', { name: 'Float bar' })).toBeDefined();

      const press = async (): Promise<void> => {
        await act(async () => {
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Q', ctrlKey: true, shiftKey: true, cancelable: true }));
          await Promise.resolve();
        });
      };
      await press();
      expect(screen.queryByRole('toolbar', { name: 'Float bar' })).toBeNull();
      await press();
      expect(screen.getByRole('toolbar', { name: 'Float bar' })).toBeDefined();
    });

    it('a MOVED Float bar goes home from its grip’s Home key, through the REGISTERED reset command (item 4)', async () => {
      // The grip runs `view.reset-float-bar` by id; this is the half that proves the shell registered it — a grip
      // asking a registry without it would do nothing, and every case in the bar's own file would still pass.
      const settings = freshSettings();
      settings.set(FLOAT_BAR_POSITION_SETTING.id, { x: 0.6, y: 0.3 });
      const { client } = answeringClient(OPEN_DOCUMENT_ANSWERS);
      render(<App client={client} settings={settings} />);
      await withDocumentOpen();

      await act(async () => {
        fireEvent.keyDown(screen.getByRole('button', { name: 'Move the Float bar' }), { key: 'Home' });
        await Promise.resolve();
      });
      expect(settings.get(FLOAT_BAR_POSITION_SETTING.id)).toBe('start');
      expect(screen.getByRole('toolbar', { name: 'Float bar' }).classList.contains('m-quick-toolbar--start')).toBe(true);
    });

    it('FOCUS from the keyboard and back: Escape returns to the mode left, and an Escape the palette used does not', async () => {
      // §10.3: "Focus (chrome hidden except the title bar, floating toolbar and status bar; Esc returns)". Two
      // properties only the composed application has: the chord reaches `view.layout-focus` from any mode, and an
      // Escape that closed the palette is consumed there — otherwise one key would close the palette AND leave Focus.
      const settings = freshSettings();
      const { client } = answeringClient(OPEN_DOCUMENT_ANSWERS);
      render(<App client={client} settings={settings} />);
      await withDocumentOpen();
      // SET AFTER THE OPEN, so a hydrate from the client's stored settings cannot put Ribbon back underneath the case.
      await act(async () => {
        settings.set('appearance.layout-mode', 'studio');
        await Promise.resolve();
      });

      const key = async (init: KeyboardEventInit, target: EventTarget = document): Promise<void> => {
        await act(async () => {
          target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
          await Promise.resolve();
        });
      };

      await key({ key: 'F', ctrlKey: true, shiftKey: true });
      expect(settings.get('appearance.layout-mode')).toBe('focus');

      await key({ key: 'k', ctrlKey: true });
      const field = document.querySelector('.m-palette-query');
      if (!(field instanceof HTMLInputElement)) throw new Error('Ctrl+K opened the palette');
      await key({ key: 'Escape' }, field);
      expect(document.querySelector('.m-palette-query')).toBeNull();
      // THE LOAD-BEARING LINE: still Focus after the Escape the palette consumed.
      expect(settings.get('appearance.layout-mode')).toBe('focus');

      // AN ESCAPE THAT CANCELS A COMPOSITION is the input method's, and leaves nothing (CR-COR-07).
      await key({ key: 'Escape', isComposing: true });
      expect(settings.get('appearance.layout-mode')).toBe('focus');

      await key({ key: 'Escape' });
      // RETURNED TO STUDIO, the mode left — not to the Ribbon default.
      expect(settings.get('appearance.layout-mode')).toBe('studio');
    });

    it('the PALETTE closes on its own chord, pressed where focus is while it is open', async () => {
      // THE TOGGLE ROUTE, which only the composed application holds: the chord reaches the command through the
      // document's shortcut listener, and the command reaches the palette's state through the composition root. It
      // only opened until 2026-09-18, so Ctrl+K and the title bar's search could never shut a palette they had opened.
      const settings = freshSettings();
      const { client } = answeringClient(OPEN_DOCUMENT_ANSWERS);
      render(<App client={client} settings={settings} />);
      await withDocumentOpen();

      const chord = async (target: EventTarget): Promise<void> => {
        await act(async () => {
          target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'k', ctrlKey: true }));
          await Promise.resolve();
        });
      };

      await chord(document);
      const field = document.querySelector('.m-palette-query');
      if (!(field instanceof HTMLInputElement)) throw new Error('Ctrl+K opened the palette');
      // FROM THE FIELD, where focus is while the palette is open — not the document, which no key press targets then.
      await chord(field);
      expect(document.querySelector('.m-palette-query')).toBeNull();
      // CONTROL: the same chord opens it again, so the line above is a toggle and not a chord that only ever closes.
      await chord(document);
      expect(document.querySelector('.m-palette-query')).not.toBeNull();
    });

    it('the TITLE BAR: its search opens the palette, and Focus chosen on its switcher still returns to the mode left', async () => {
      // §10.3: the title bar holds "the Ctrl+K command search, and the layout switcher". The Escape line is the one only
      // the composed application can separate: a switcher writing the setting itself would also reach Focus, and would
      // leave nothing remembered, so Escape would land on Ribbon.
      const settings = freshSettings();
      const { client } = answeringClient(OPEN_DOCUMENT_ANSWERS);
      render(<App client={client} settings={settings} />);
      await withDocumentOpen();
      await act(async () => {
        settings.set('appearance.layout-mode', 'studio');
        await Promise.resolve();
      });

      const bar = document.querySelector('.m-title-bar');
      if (bar === null) throw new Error('the title bar is drawn');
      const search = [...bar.querySelectorAll('button')].find((button) => button.textContent.includes('Search commands'));
      if (search === undefined) throw new Error('the title bar carries the command search');
      await act(async () => {
        search.click();
        await Promise.resolve();
      });
      const field = document.querySelector('.m-palette-query');
      if (!(field instanceof HTMLInputElement)) throw new Error('the search opened the palette');
      await act(async () => {
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        await Promise.resolve();
      });
      expect(document.querySelector('.m-palette-query')).toBeNull();

      const focus = [...bar.querySelectorAll('[role="group"] button')].find((button) => button.textContent === 'Focus');
      if (!(focus instanceof HTMLButtonElement)) throw new Error('the switcher offers Focus');
      await act(async () => {
        focus.click();
        await Promise.resolve();
      });
      expect(settings.get('appearance.layout-mode')).toBe('focus');
      // THE TITLE BAR STAYS IN FOCUS — it holds the tabs and the way out.
      expect(document.querySelector('.m-title-bar')).not.toBeNull();

      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        await Promise.resolve();
      });
      expect(settings.get('appearance.layout-mode')).toBe('studio');
    });

    it('the ROTATE control names the SAME page the renderer asked the model about', async () => {
      const { client, sent } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.execute': { version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 },
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      await pressCommand('Rotate page');

      // THE PARAMS, not just the channel. A rotate that sent `quarterTurns: 0`
      // or an empty page list dispatches `document.execute` exactly as
      // correctly as one that rotates, so asserting the id alone would pass for
      // a control that does nothing to the document.
      const executed = sent.filter((call) => call.id === 'document.execute');
      expect(executed).toHaveLength(1);
      expect(executed[0]?.params).toStrictEqual({
        docId: DOC,
        command: { kind: 'rotatePages', pages: [0], quarterTurns: 1 },
      });

      // AND THE CORRESPONDENCE, which is the half a literal cannot carry. This
      // command shipped as `pages: [1]` — PDF.js numbers pages from 1 and the
      // document model indexes from 0 — so it rotated the page after the one on
      // screen, on a build with no navigation, where nothing could disagree. The
      // two call sites are now required to name the same index, and asserting
      // `[0]` above without this would pin the constant and not the property.
      const asked = sent.filter((call) => call.id === 'document.viewModel');
      expect(asked).not.toHaveLength(0);
      // THE PAGE ON SCREEN FIRST, then the page ahead (ADR-0247): the command names the first.
      expect(asked[0]?.params).toStrictEqual({ docId: DOC, pages: [0, 1] });
    });

    describe('A LAYER AN EARLIER VERSION WROTE BACKWARDS (ADR-0301 Decision 4)', () => {
      const EARLIER = {
        ...OPEN_DOCUMENT_ANSWERS,
        'document.pageTextLayer': {
          version: asDocVersion(1),
          lines: [{ text: 'ףתכ', box: { x0: 10, y0: 10, x1: 40, y1: 22 } }],
          truncated: false,
          kind: 'image-only' as const,
          ownLayer: 'earlier' as const,
        },
        'app.ocrLanguages': { languages: ['eng', 'heb'] },
      };
      const said = (): HTMLElement[] => screen.queryAllByText(/was recognised by an earlier version of Monstera/u);

      it('is said ONCE for the document, with the way to read it again; nothing is written for it', async () => {
        const { client, sent } = answeringClient(EARLIER);
        render(<App client={client} settings={freshSettings()} />);
        await withDocumentOpen();
        await vi.waitFor(() => {
          expect(said()).toHaveLength(1);
        });
        // A PAGE WITH WORDS TO SELECT, so it does not also say there are none.
        expect(screen.queryByText(/so there is no text to select or search/u)).toBeNull();
        // THE WINDOW'S BODY LOADS ON FIRST USE, compiled then: fetched here, so the wait below is for the window alone.
        await import('./dialogs/OcrBody.js');
        fireEvent.click(screen.getByRole('button', { name: 'Recognise again…' }));
        expect(await screen.findByRole('dialog', { name: 'Recognise text' })).toBeDefined();
        expect(said()).toHaveLength(0);
        expect(sent.some((call) => call.id === 'document.execute')).toBe(false);
      });

      it('CONTROL: a layer that reads as typed says nothing', async () => {
        const { client } = answeringClient({ ...EARLIER, 'document.pageTextLayer': { ...EARLIER['document.pageTextLayer'], ownLayer: 'current' as const } });
        render(<App client={client} settings={freshSettings()} />);
        await withDocumentOpen();
        await new Promise((resolve) => setTimeout(resolve, 300));
        expect(said()).toHaveLength(0);
      });
    });

    describe('RECOGNISE SCANNED PAGES WHEN EXPORTING, through the composition that wires it (ADR-0118)', () => {
      /** Export text through its pages dialog (ADR-0161), as it opens: every page. */
      async function exportTextOfEveryPage(): Promise<void> {
        await pressCommand('Export text…');
        const dialog = await screen.findByRole('dialog', { name: 'Export text' });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Choose where to save…' }));
      }

      /** Two picture pages, the models `eng` and `deu`, and an export that lands. */
      const SCANNED = {
        ...OPEN_DOCUMENT_ANSWERS,
        'document.pageTextLayer': { version: asDocVersion(1), lines: [], truncated: false, kind: 'image-only' as const, ownLayer: 'none' as const },
        'app.ocrLanguages': { languages: ['eng', 'deu'] },
        'document.execute': { version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 },
        'document.exportText': { kind: 'copied' as const, bytes: 10, written: asFileHandle('Handle-text-export') },
      };

      it('with the setting on, Export text recognises every picture page in the STORED language, then exports', async () => {
        // The unit cases inject the walk; this is the one place App's own composition is crossed — the setting read,
        // the stored languages handed on, the walk reaching the bus. `deu` rather than the fallback `eng`, so a
        // composition that dropped the languages could not pass.
        const { client, sent } = answeringClient(SCANNED);
        render(
          <App
            client={client}
            settings={freshSettings({ 'ocr.recognise-on-export': true, 'editing.ocr-language': ['deu'] })}
          />,
        );
        await withDocumentOpen();

        await exportTextOfEveryPage();
        await vi.waitFor(() => {
          expect(sent.some((call) => call.id === 'document.exportText')).toBe(true);
        });

        const order = sent
          .filter((call) => call.id === 'document.execute' || call.id === 'document.exportText')
          .map((call) => (call.id === 'document.execute' ? (call.params as { command: unknown }).command : call.id));
        expect(order).toStrictEqual([
          { kind: 'ocrPage', page: 0, languages: ['deu'], engine: 'tesseract' },
          { kind: 'ocrPage', page: 1, languages: ['deu'], engine: 'tesseract' },
          'document.exportText',
        ]);
      });

      it('CONTROL: with it off — the default — the same export recognises nothing', async () => {
        const { client, sent } = answeringClient(SCANNED);
        render(<App client={client} settings={freshSettings({ 'editing.ocr-language': ['deu'] })} />);
        await withDocumentOpen();

        await exportTextOfEveryPage();
        await vi.waitFor(() => {
          expect(sent.some((call) => call.id === 'document.exportText')).toBe(true);
        });
        expect(sent.filter((call) => call.id === 'document.execute')).toStrictEqual([]);
      });

      it('THROUGH THE COMPOSITION: an export that lands is confirmed, and Show in folder reveals the file it wrote', async () => {
        // THE PAIR'S UI HALF crossing App's own wiring: the toast is the shell's, and its action reaches main by the
        // handle the export answered. A root that dropped `toast` from the export's dependencies compiles nowhere,
        // and one that showed a toast without the action would pass every command case.
        const { client, sent } = answeringClient({ ...SCANNED, 'file.reveal': { revealed: true } });
        render(<App client={client} settings={freshSettings()} />);
        await withDocumentOpen();

        await exportTextOfEveryPage();
        const show = await screen.findByRole('button', { name: 'Show in folder' });
        expect(screen.getByText('Text file saved')).toBeTruthy();
        fireEvent.click(show);
        await vi.waitFor(() => {
          expect(sent.filter((call) => call.id === 'file.reveal').map((call) => call.params)).toStrictEqual([
            { handle: 'Handle-text-export' },
          ]);
        });
      });
    });

    it('the TAB MENU opens on a right-click with the registered tab commands, and Close tab closes (§7)', async () => {
      // THROUGH THE REAL APPLICATION, because the registration lives here: a command that was never
      // registered, or a strip handed the wrong document, passes every unit case and shows no menu.
      const { client } = answeringClient(OPEN_DOCUMENT_ANSWERS);
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      const tab = document.querySelector(`[data-tab-select="${DOC}"]`);
      if (tab === null) throw new Error('no tab for the open document');
      await act(async () => {
        fireEvent.contextMenu(tab, { clientX: 10, clientY: 10 });
        await Promise.resolve();
      });

      const items = await screen.findAllByRole('menuitem');
      // ONE DOCUMENT OPEN, so *Close other tabs* is hidden rather than present and inert.
      expect(items.map((item) => item.getAttribute('data-command'))).toStrictEqual(['document.close-tab']);
    });

    it('THE THREE ROTATIONS SEND THREE DIFFERENT ANGLES, not one control three times', async () => {
      // D2's rotate row is a surface over the command Stage 0 declared, and the
      // whole of what a surface can get wrong is the argument. A factory that
      // ignored its parameter would put three buttons on the toolbar, pass
      // every existing case, and turn every page 90° — which is the display-only
      // defect with two extra controls on it.
      const { client, sent } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.execute': { version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 },
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      // WHAT A PERSON PRESSES, which is the accessible name where the tool is drawn. The quarter
      // turn is a button carrying its ribbon caption; the half and three-quarter turns are
      // SECONDARIES since the owner's v5 design (ADR-0098), so they are menu items in Pages' More,
      // and a menu item is named by the command's full title.
      for (const name of ['Rotate page', 'Rotate page 180°', 'Rotate page 270°']) {
        await pressCommand(name, 'Organize');
      }

      expect(
        sent
          .filter((call) => call.id === 'document.execute')
          .map((call) => (call.params as { command: { quarterTurns: number } }).command.quarterTurns),
      ).toStrictEqual([1, 2, 3]);
    });

    it('THE DELETE-PAGES CONTROL OPENS A DIALOG, and applying it sends the parsed range', async () => {
      // The mutation-dialog gate, end to end through the REAL dialog: the
      // registry entry, the lazy body, the parser and the result schema. The
      // command-level cases stub `ask` and cannot say the dialog exists; the
      // seam's own cases use a fixture dialog and cannot say this one is
      // registered. This is the case that needs all three to be true.
      const { client, sent } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.execute': { version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 },
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      await pressCommand('Delete pages', 'Organize');

      const field = await screen.findByLabelText('Pages to delete');
      await act(async () => {
        fireEvent.change(field, { target: { value: '1' } });
        await Promise.resolve();
      });
      await act(async () => {
        screen.getByRole('button', { name: 'Delete pages' }).click();
        await Promise.resolve();
      });

      // ONE-BASED IN, ZERO-BASED OUT, and the conversion happened once. A
      // command re-converting what the dialog answered would send `[-1]`, which
      // the contract refuses; one that did not convert at all would send `[1]`
      // and delete the second page.
      const executed = sent.filter((call) => call.id === 'document.execute');
      expect(executed).toHaveLength(1);
      expect(executed[0]?.params).toStrictEqual({
        docId: DOC,
        command: { kind: 'deletePages', pages: [0] },
      });
    });

    it('CONTROL: dismissing the delete-pages dialog sends nothing', async () => {
      // The gate at application scale. Same control, same dialog, closed
      // instead of applied — and the assertion is the call that was not made,
      // because the document is untouched either way.
      const { client, sent } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.execute': { version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 },
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      await pressCommand('Delete pages', 'Organize');
      await screen.findByLabelText('Pages to delete');

      await act(async () => {
        screen.getByRole('button', { name: 'Close' }).click();
        await Promise.resolve();
      });

      expect(sent.filter((call) => call.id === 'document.execute')).toHaveLength(0);
    });

    it('THE DUPLICATE FINDER LISTS WHAT THE ENGINE FOUND, and removes the extra copies', async () => {
      // The UI half of the pair, end to end: the read channel, the real dialog,
      // the page-number conversion in its labels, and the delete it dispatches.
      // `pageDuplicates.test.ts` is the kernel half and says the grouping is
      // right; nothing there can say a person can reach it.
      const { client, sent } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.duplicatePages': {
          version: asDocVersion(1),
          groups: [{ pages: [0, 3] }],
          truncated: false,
        },
        'document.execute': { version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 },
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      // A SECONDARY in Pages' More (ADR-0098), so its menu item's full title.
      await pressCommand('Delete duplicate pages…', 'Organize');

      // ONE-BASED IN THE LABEL. The model's `[0, 3]` reads as pages 1 and 4,
      // and a body that showed the indices would name two pages the reader
      // cannot find.
      await screen.findByText('Pages 1, 4');

      await act(async () => {
        screen.getByRole('button', { name: 'Delete 1 duplicate page' }).click();
        await Promise.resolve();
      });

      const executed = sent.filter((call) => call.id === 'document.execute');
      expect(executed).toHaveLength(1);
      // THE LATER COPY, and the earlier one survives — asserted because the
      // opposite choice deletes the page the document's order is built around
      // and produces a document that also has no duplicates.
      expect(executed[0]?.params).toStrictEqual({
        docId: DOC,
        command: { kind: 'deletePages', pages: [3] },
      });
    });

    it('THE CROP CONTROL OPENS A DIALOG, and applying it sends the margins typed', async () => {
      // The second argument-collecting command, end to end through the real
      // registry, lazy body and parser. `pageCrop.test.ts` is the kernel half.
      //
      // ONE EDGE IS TYPED AND THREE ARE LEFT EMPTY, which is the ordinary crop
      // and the case that says an empty field means zero rather than blocking.
      const { client, sent } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.execute': { version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 },
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      await pressCommand('Crop pages…');

      const top = await screen.findByLabelText('Top (points)');
      await act(async () => {
        fireEvent.change(top, { target: { value: '12' } });
        await Promise.resolve();
      });
      await act(async () => {
        screen.getByRole('button', { name: 'Crop' }).click();
        await Promise.resolve();
      });

      const executed = sent.filter((call) => call.id === 'document.execute');
      expect(executed).toHaveLength(1);
      expect(executed[0]?.params).toStrictEqual({
        docId: DOC,
        command: {
          kind: 'cropPages',
          // `'all'` is the dialog's default scope and it reaches the command
          // unexpanded — a list here would be invariant L11's payload back.
          pages: 'all',
          margins: { top: 12, right: 0, bottom: 0, left: 0 },
        },
      });
    });

    it('THE INSERT-BLANK CONTROL ASKS, and its dialog opens on ONE PAGE ONE PAST the page on screen (O3)', async () => {
      // The UI half of insert blank's pair; `pageOrder.test.ts` says the pages
      // land there, take their neighbour's geometry and leave in one undo.
      //
      // `at: 1` from a document showing page 0 — and the +1 is the assertion,
      // because a dialog opening on `at: context.page` inserts BEFORE the page
      // being read and moves it out from under the reader, which looks like a
      // scroll rather than a bug.
      const { client, sent } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.execute': { version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 },
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      // A SECONDARY in Pages' More (ADR-0098), so its menu item's full title.
      await pressCommand('Insert blank pages…', 'Organize');
      // NOTHING IS SENT UNTIL THE DIALOG IS ANSWERED, which is the control for the send below.
      expect(sent.filter((call) => call.id === 'document.execute')).toHaveLength(0);
      const dialog = await screen.findByRole('dialog', { name: 'Insert blank pages' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Insert' }));
      await act(async () => {
        await Promise.resolve();
      });

      const executed = sent.filter((call) => call.id === 'document.execute');
      expect(executed).toHaveLength(1);
      expect(executed[0]?.params).toStrictEqual({
        docId: DOC,
        command: { kind: 'insertBlankPage', at: 1, count: 1 },
      });
    });

    it('THE DUPLICATE CONTROL SENDS duplicatePage FOR THE PAGE ON SCREEN', async () => {
      // The UI half of duplicate's pair; `pageOrder.test.ts` is the kernel half
      // and says the copy lands after the source and is a separate page object.
      //
      // The two page commands sit next to each other in the toolbar and carry
      // the same argument, so each case asserts the KIND as well as the index —
      // a control wired to its neighbour dispatches just as correctly.
      const { client, sent } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.execute': { version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 },
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      await pressCommand('Duplicate page');

      const executed = sent.filter((call) => call.id === 'document.execute');
      expect(executed).toHaveLength(1);
      expect(executed[0]?.params).toStrictEqual({
        docId: DOC,
        command: { kind: 'duplicatePage', pages: [0] },
      });
    });

    it('THE DELETE CONTROL ASKS FIRST, then sends deletePages FOR THE PAGE ON SCREEN', async () => {
      // The UI half of delete's wired pair. The kernel half is
      // `pageOrder.test.ts`, which reads a saved document back with pdf-lib and
      // says the right pages went; this says a person can reach it and that the
      // index it carries is the one being displayed.
      //
      // IT ASKS FIRST since CR-COR-06 (2026-10-06): *Delete page* opens the
      // **Delete pages** dialog with the page on screen filled in, and nothing
      // is dispatched until the person confirms — the same gate the Delete key
      // and *Delete…* have. A control that still deleted on the first click
      // would send the command without the dialog ever appearing.
      //
      // THE COMMAND KIND IS PART OF THE ASSERTION. A control wired to
      // `rotatePages` dispatches `document.execute` just as correctly, and the
      // toolbar would look identical — which is what the pair exists to
      // separate.
      const { client, sent } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.execute': { version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 },
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      await pressCommand('Delete page');

      // THE DIALOG, not a dispatch — the page on screen (1-based `1`) filled in.
      const field = await screen.findByLabelText('Pages to delete');
      expect((field as HTMLInputElement).value).toBe('1');
      await act(async () => {
        screen.getByRole('button', { name: 'Delete pages' }).click();
        await Promise.resolve();
      });

      const executed = sent.filter((call) => call.id === 'document.execute');
      expect(executed).toHaveLength(1);
      expect(executed[0]?.params).toStrictEqual({
        docId: DOC,
        // ZERO, and it is the KERNEL frame — `SHOWN_PAGE`'s correspondence
        // again, on the command where getting it wrong deletes the wrong page.
        command: { kind: 'deletePages', pages: [0] },
      });
    });

    /**
     * The UI half of SEARCH's wired pair.
     *
     * The kernel half lives in `apps/desktop/src/documentCommands.test.ts` and
     * says a search finds text that is really in a document. This says a person
     * can reach it: type, submit, and `document.searchPage` goes out with the
     * query that was typed and the page that is on screen.
     *
     * Neither half alone counts. A field that dispatched into a handler
     * answering nothing would pass this; a command that searched perfectly with
     * no way to invoke it would pass the other.
     */
    it('the FIND control sends the typed query for the page on screen', async () => {
      const { client, sent } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.searchPage': {
          version: asDocVersion(1),
          matches: [
            { line: 1, offset: 4, endLine: 1, endOffset: 10, text: 'the needle sits here' },
          ],
          truncated: false,
        },
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();
      await openPanel('Search');

      const field = screen.getByLabelText('Find text');
      await act(async () => {
        fireEvent.change(field, { target: { value: 'needle' } });
        await Promise.resolve();
      });
      await act(async () => {
        screen.getByRole('button', { name: 'Search this page' }).click();
        await Promise.resolve();
      });

      // THE PARAMS, not the channel. A bar that sent an empty query, or the
      // wrong page, dispatches `document.searchPage` exactly as correctly as one
      // that searches — which is the whole reason this asserts four fields.
      const searched = sent.filter((call) => call.id === 'document.searchPage');
      expect(searched).toHaveLength(1);
      expect(searched[0]?.params).toStrictEqual({
        docId: DOC,
        page: FIRST_PAGE.kernel,
        query: 'needle',
        limit: 100,
        // THE FLAGS THE BAR IS SHOWING, sent explicitly rather than omitted
        // when unset. A bar that dropped them would look identical here while
        // the checkboxes on screen said something else — the flags are what the
        // user set, and what was asked for is what must cross.
        caseSensitive: false,
        wholeWord: false,
        regex: false,
      });

      // AND THE CORRESPONDENCE, taken from the same place the surface takes it
      // from rather than written as `0` here. Three numbers cross this boundary
      // — a page, a line and an offset — and only the page changes meaning on
      // the other side; asserting a literal would pin the constant instead of
      // the property, which is exactly how the rotate shipped wrong.
      //
      // A document that has just opened is scrolled to the top, so the current
      // page is the first one. What this pins is that the bar sends the page the
      // reader is on, not that the reader is on page 0.
      // THE PAGE ON SCREEN FIRST, then the page ahead of it (ADR-0247).
      const asked = sent.filter((call) => call.id === 'document.viewModel');
      expect(asked[0]?.params).toStrictEqual({ docId: DOC, pages: [FIRST_PAGE.kernel, FIRST_PAGE.kernel + 1] });

      // The matched line reaches the screen, so this is not a dispatch into a
      // void that happens to be well formed.
      expect(screen.getByText('the needle sits here')).toBeDefined();
    });

    it('a search PAINTS its matches on the page, through the whole chain', async () => {
      /*
       * The end-to-end half, and the reason it is here rather than in
       * `TextLayer.test.tsx`. That file proves the layer turns a search into
       * ranges over the right nodes; it hands the layer a painter, so it says
       * nothing about whether a search a person runs ever reaches one. Four
       * components sit between the find field and the glyphs — the bar's
       * effect, App's state, `PageCanvas`, `PageList` — and a prop dropped
       * anywhere in them leaves both halves green and the feature dead.
       *
       * The registry is faked because happy-dom has no Custom Highlight API,
       * and the fake is installed before render for the same reason
       * `sharedPainter` resolves lazily: the module asks the window once.
       */
      const registered = new Map<string, unknown>();
      Reflect.set(globalThis, 'CSS', {
        highlights: {
          set: (name: string, value: unknown) => registered.set(name, value),
          delete: (name: string) => registered.delete(name),
        },
      });
      Reflect.set(
        globalThis,
        'Highlight',
        class {
          readonly ranges: readonly Range[];
          constructor(...ranges: readonly Range[]) {
            this.ranges = ranges;
          }
        },
      );
      resetSharedPainter();

      try {
        const { client } = answeringClient({
          ...OPEN_DOCUMENT_ANSWERS,
          // THE LAYER'S OWN LINES, which is what the highlight is computed
          // from — the channel's match offsets are never used for painting,
          // because they index a string normalised somewhere else.
          'document.pageTextLayer': {
            version: asDocVersion(1),
            lines: [
              { text: 'the needle sits here', box: { x0: 10, y0: 10, x1: 200, y1: 26 } },
            ],
            truncated: false,
            kind: 'text' as const,
            ownLayer: 'none' as const,
          },
          'document.searchPage': {
            version: asDocVersion(1),
            matches: [
              { line: 0, offset: 4, endLine: 0, endOffset: 10, text: 'the needle sits here' },
            ],
            truncated: false,
          },
        });
        render(<App client={client} settings={freshSettings()} />);
        await withDocumentOpen();
        await openPanel('Search');

        const field = screen.getByLabelText('Find text');
        await act(async () => {
          fireEvent.change(field, { target: { value: 'needle' } });
          await Promise.resolve();
        });
        // CONTROL, taken before the search: typing alone must paint nothing,
        // or this case would pass against a build that highlighted whatever is
        // in the box — which is a different feature and the wrong one.
        expect(registered.has('monstera-find')).toBe(false);

        await act(async () => {
          screen.getByRole('button', { name: 'Search this page' }).click();
          await Promise.resolve();
        });

        // The layer's own turns: a page is measured, then its text is fetched,
        // then the effect runs.
        await act(async () => {
          for (let turn = 0; turn < 12; turn += 1) await Promise.resolve();
        });
        // THE PRECONDITION, asserted rather than assumed. A page with no text
        // layer paints nothing for a reason that has nothing to do with the
        // feature, and the empty registry would read the same either way —
        // which is how this case failed on its first run, against a render stub
        // that returned no crop and so mounted no overlay at all.
        expect(document.querySelectorAll('.m-text-line')).toHaveLength(1);
        const painted = registered.get('monstera-find');
        expect(painted).toBeDefined();
        const ranges = (painted as { ranges: readonly Range[] }).ranges;
        expect(ranges).toHaveLength(1);
        // THE OFFSETS, so this is a highlight over the word and not a range
        // that happens to exist. `needle` starts at 4 in the layer's own line.
        expect(ranges[0]?.startOffset).toBe(4);
        expect(ranges[0]?.endOffset).toBe(10);
      } finally {
        Reflect.deleteProperty(globalThis, 'CSS');
        Reflect.deleteProperty(globalThis, 'Highlight');
        resetSharedPainter();
      }
    });

    it('a TOGGLED option reaches the channel, and only the one that was toggled', async () => {
      // The other half of the case above. That one pins that the flags cross;
      // this pins that they carry what the user set — a bar sending three
      // constants passes the first and none of this.
      const { client, sent } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.searchPage': { version: asDocVersion(1), matches: [], truncated: false },
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();
      await openPanel('Search');

      await act(async () => {
        fireEvent.change(screen.getByLabelText('Find text'), {
          target: { value: 'ne+dle' },
        });
        screen.getByLabelText('Regular expression').click();
        await Promise.resolve();
      });
      await act(async () => {
        screen.getByRole('button', { name: 'Search this page' }).click();
        await Promise.resolve();
      });

      const searched = sent.filter((call) => call.id === 'document.searchPage');
      expect(searched[0]?.params).toStrictEqual({
        docId: DOC,
        page: FIRST_PAGE.kernel,
        query: 'ne+dle',
        limit: 100,
        caseSensitive: false,
        wholeWord: false,
        regex: true,
      });
    });

    it('SEARCHES EVERY PAGE when asked, one page at a time', async () => {
      // The whole-document walk, which is `document.searchPage` per page —
      // ADR-0035 keeps a document's text out of `main`, so there is no channel
      // that could answer this in one call.
      const { client, sent } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.searchPage': {
          version: asDocVersion(1),
          matches: [{ line: 0, offset: 0, endLine: 0, endOffset: 1, text: 'a line' }],
          truncated: false,
        },
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();
      await openPanel('Search');

      await act(async () => {
        fireEvent.change(screen.getByLabelText('Find text'), {
          target: { value: 'needle' },
        });
        await Promise.resolve();
      });
      await act(async () => {
        screen.getByRole('button', { name: 'Search all pages' }).click();
        await Promise.resolve();
      });
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      // The fixture's document has two pages, and the walk asked for both —
      // in order, and by the kernel's numbering rather than the reader's.
      expect(
        sent
          .filter((call) => call.id === 'document.searchPage')
          .map((call) => (call.params as { page: number }).page),
      ).toStrictEqual([0, 1]);
      // TWO MATCHES, one per page, reported as a document total. A walk that
      // published the last page's answer alone would say one.
      expect(screen.getByText('2 matches in this document')).toBeDefined();
    });

    it('CANCELLING a whole-document search keeps NOTHING it had already found', async () => {
      // The property the walk exists for, asserted where a reader meets it. A
      // partial count is indistinguishable from a complete one on screen — it
      // says "one match" about a document holding two — so the cancelled state
      // has no matches to show rather than an empty list it chose not to show.
      //
      // The answers are DEFERRED so the walk can be caught mid-flight. With an
      // immediately-resolving client the two-page walk finishes before any
      // click could land, and the case would assert about a completed search.
      const pending: (() => void)[] = [];
      const client = clientOver((id, _params) => {
        if (id === 'document.searchPage') {
          return new Promise((resolve) => {
            pending.push(() => {
              resolve(
                ok({
                  version: asDocVersion(1),
                  matches: [{ line: 0, offset: 0, endLine: 0, endOffset: 1, text: 'a line' }],
                  truncated: false,
                }),
              );
            });
          });
        }
        const answer = (OPEN_DOCUMENT_ANSWERS as Record<string, unknown>)[id];
        if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
        return Promise.resolve(ok(answer));
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();
      await openPanel('Search');

      await act(async () => {
        fireEvent.change(screen.getByLabelText('Find text'), {
          target: { value: 'needle' },
        });
        await Promise.resolve();
      });
      await act(async () => {
        screen.getByRole('button', { name: 'Search all pages' }).click();
        await Promise.resolve();
      });

      // Page 0 is in flight and nothing has been answered yet.
      expect(pending).toHaveLength(1);

      await act(async () => {
        screen.getByRole('button', { name: 'Cancel' }).click();
        await Promise.resolve();
      });
      await act(async () => {
        // The answer to page 0 arrives AFTER the cancel, which is the ordering
        // that matters: it is an answer to a question the reader withdrew.
        pending[0]?.();
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(screen.getByText('Search cancelled. No results were kept.')).toBeDefined();
      // NO COUNT, of any size. `1 match` and `2 matches` are both wrong here,
      // and asserting the absence of the string is what separates *published
      // nothing* from *published the part it had*.
      expect(screen.queryByText(/matches in this document/u)).toBeNull();
      // AND IT STOPPED ASKING. Page 1 was never requested, so the cancel
      // reached the walk rather than only the surface.
      expect(pending).toHaveLength(1);
    });

    it('an UNPARSEABLE pattern says so, rather than "this page could not be searched"', async () => {
      // The one refusal on this channel that is about what the user typed. A
      // person types `(` on the way to `(a)`, and telling them the document is
      // unavailable is both wrong and unactionable.
      const client = clientOver((id, _params) => {
        if (id === 'document.searchPage') {
          return Promise.resolve(err({ code: 'search-pattern-invalid' }));
        }
        const answer = (OPEN_DOCUMENT_ANSWERS as Record<string, unknown>)[id];
        if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
        return Promise.resolve(ok(answer));
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();
      await openPanel('Search');

      await act(async () => {
        fireEvent.change(screen.getByLabelText('Find text'), { target: { value: '(' } });
        screen.getByLabelText('Regular expression').click();
        await Promise.resolve();
      });
      await act(async () => {
        screen.getByRole('button', { name: 'Search this page' }).click();
        await Promise.resolve();
      });

      expect(screen.getByText('That is not a valid regular expression.')).toBeDefined();
      // AND NOT THE OTHER SENTENCE. Without this the case passes for a bar that
      // shows both, which is the state a reader cannot act on.
      expect(screen.queryByText('This page could not be searched just now.')).toBeNull();
    });

    it('CONTROL: an empty query dispatches NOTHING', async () => {
      // Without this the case above passes for a bar that searches on every
      // render, or on focus — and an empty query is the state the box starts in,
      // so that bar would search the document before the user typed anything.
      const { client, sent } = answeringClient({ ...OPEN_DOCUMENT_ANSWERS });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();
      await openPanel('Search');

      await act(async () => {
        screen.getByRole('button', { name: 'Search this page' }).click();
        await Promise.resolve();
      });

      expect(sent.filter((call) => call.id === 'document.searchPage')).toStrictEqual([]);
    });

    it('the find CHORD takes the caret to the field the bar renders', async () => {
      // The command's whole effect, asserted as the effect rather than as a
      // dispatch: `document.find` sends no channel, so a case counting calls
      // would find none and prove nothing.
      const { client } = answeringClient({ ...OPEN_DOCUMENT_ANSWERS });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      // NOT ON SCREEN BEFORE THE CHORD, and this is stronger than the "not focused" this
      // case asserted before design pass C: the Pages panel shows by default, so the field
      // exists only if the chord opened the Search panel. A command that focused a field
      // it did not first reveal would find nothing to focus.
      expect(screen.queryByLabelText('Find text')).toBeNull();

      await act(async () => {
        document.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, cancelable: true }),
        );
        await Promise.resolve();
        // ONE FRAME: the command focuses after the render its setting causes.
        await new Promise((resolve) => {
          requestAnimationFrame(() => {
            resolve(undefined);
          });
        });
      });

      expect(document.activeElement).toBe(screen.getByLabelText('Find text'));
    });

    it('the GO-TO chord takes the caret to the status bar field', async () => {
      // The command's whole effect, asserted as the effect: `view.go-to`
      // carries no page number and sends no channel, for `document.find`'s
      // reason — a registered command's `run` takes no arguments, so the number
      // belongs to the surface and the command's job is to get the reader
      // there.
      //
      // `Ctrl+Shift+G` rather than `Ctrl+G`, which `view.toggle-grid` holds —
      // the shortcut map refused the collision on the first run rather than
      // dispatching to whichever registration came last.
      //
      // WHAT IS NOT ASSERTED HERE: that submitting the field moves the reader.
      // The status readout follows `currentPage`, which the SCROLLER reports
      // from an intersection observer that happy-dom never runs — so a case
      // asserting "Page 2 of 2" fails for the environment rather than for the
      // wiring. The conversion and the dispatch are `StatusBar.test.tsx`'s,
      // against `onGoTo`; what stays uncovered by both is one line in `App`
      // handing that prop `navigator.jumpTo`, which is the same prop three
      // other jump surfaces are wired with in the same block.
      const { client } = answeringClient({ ...OPEN_DOCUMENT_ANSWERS });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      const field = screen.getByLabelText('Go to page');
      expect(document.activeElement).not.toBe(field);

      await act(async () => {
        document.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'G',
            ctrlKey: true,
            shiftKey: true,
            cancelable: true,
          }),
        );
        await Promise.resolve();
      });

      expect(document.activeElement).toBe(field);
    });

    /*
     * WHAT IS NOT ASSERTED HERE, and where it is instead.
     *
     * That the view is rebuilt against the new byte length is the half a
     * dispatch assertion cannot see, and happy-dom cannot see it either: it
     * implements no canvas and no worker, so PDF.js never starts and the
     * transport is never driven — a case reading the range requests found
     * **zero** of them, and its own vacuity guard is what said so rather than
     * letting it pass on an empty lookup.
     *
     * So the claim is split across the levels that can hold it:
     *
     *   - `commands/documentCommands.test.ts` — the command hands `onApplied`
     *     both scalars, and does not call it for an outcome that changed
     *     nothing;
     *   - `documentTransport.test.ts` — a transport is bound to one version and
     *     refuses bytes for another;
     *   - `proof:canvaspixels` — a real Chromium, where a page actually draws.
     *
     * Splitting it is not the same as covering it, and the link that had no test
     * of its own — that `App` feeds the command's answer back into the open
     * document — is finding PPPPP-1 and is covered by the case below. It was
     * found by deleting `onApplied` from both commands and watching 19 of 19
     * cases stay green.
     */

    it('a rotate that MOVED the version makes the renderer read the view model again', async () => {
      // PPPPP-1, and it is the positive direction three neighbouring cases were
      // missing. They all assert a call that was NOT made — an exhausted undo
      // does not rebuild, a save does not rebuild — and a component that could
      // not rebuild at all satisfies every one of them. This asserts the call
      // that MUST be made.
      //
      // The view model is the observable because it is the one thing the
      // renderer asks for per version that happy-dom does not swallow: the
      // canvas never draws here and the transport is never driven, so range
      // requests cannot carry this claim.
      const { client, sent } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.execute': { version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 },
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      const before = sent.filter((call) => call.id === 'document.viewModel').length;
      expect(before).toBeGreaterThan(0);

      await pressCommand('Rotate page');
      await act(async () => {
        await Promise.resolve();
      });

      // The chain this asserts, end to end inside the renderer: the command's
      // answer reaches `onApplied`, `onApplied` moves the open document's
      // version, the moved version re-runs the canvas effect, and the effect
      // re-reads the geometry the kernel now holds. Break any link and the count
      // does not move.
      expect(sent.filter((call) => call.id === 'document.viewModel').length).toBeGreaterThan(before);
    });

    it('the UNDO control dispatches document.undo, and its chord dispatches the same', async () => {
      const { client, sent } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.undo': { kind: 'undone' as const, version: asDocVersion(2), byteLength: 900 },
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      await pressCommand('Undo');
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }));
        await Promise.resolve();
      });

      // TWICE, from two routes, and the count is the assertion. §7 makes the
      // shortcut map a projection of the same registry, so a chord that reached
      // a different command — or no command — is what this separates. One call
      // would mean one of the two routes is dead.
      expect(sent.filter((call) => call.id === 'document.undo')).toHaveLength(2);
    });

    it('the REDO control dispatches document.redo, and Ctrl+Y dispatches the same', async () => {
      // Undo's pair, one direction along. Redo was built in the kernel from Stage 0 and reachable
      // from nothing until 2026-09-24; the count of two is what says both routes are live.
      const { client, sent } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.redo': {
          kind: 'redone' as const,
          version: asDocVersion(3),
          byteLength: 900,
          unsealedCopies: [],
          unsealedUndoCopies: 0,
        },
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      await pressCommand('Redo');
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true }));
        await Promise.resolve();
      });

      expect(sent.filter((call) => call.id === 'document.redo')).toHaveLength(2);
      // AND NEITHER ROUTE REACHED UNDO, which a chord map keyed on the wrong letter would.
      expect(sent.filter((call) => call.id === 'document.undo')).toHaveLength(0);
    });

    it('an exhausted undo changes nothing, so the view is not rebuilt', async () => {
      // ASSERT THE CALL THAT WAS NOT MADE. `nothing-to-undo` is a success, and a
      // renderer that treated it as a move would reopen the document — a visible
      // reparse for a key press that did nothing. The tidy end state is the same
      // either way, so the range requests are what separate them.
      const { client, sent } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.undo': { kind: 'nothing-to-undo' as const },
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      const before = sent.filter((call) => call.id === 'document.readRange').length;
      await pressCommand('Undo');
      await act(async () => {
        await Promise.resolve();
      });

      expect(sent.filter((call) => call.id === 'document.readRange')).toHaveLength(before);
    });

    it('FORMS › MANAGE › FLATTEN asks, then sends flattenFormFields and says it did (F-F1)', async () => {
      const { client, sent } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.execute': { version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 },
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      await pressCommand('Flatten', 'Forms');
      // THROUGH THE COMPOSITION: the shell's own dialog registry opens the question, and nothing is sent before it.
      const question = await screen.findByRole('dialog', { name: 'Flatten the form' });
      expect(sent.filter((call) => call.id === 'document.execute')).toStrictEqual([]);
      fireEvent.click(within(question).getByRole('button', { name: 'Flatten form' }));

      // THE SHELL'S TOAST, which a root that dropped `toast` from flatten's dependencies could not show.
      expect(await screen.findByText('Form flattened. Save to keep the change.')).toBeTruthy();
      const executed = sent.filter((call) => call.id === 'document.execute');
      expect(executed).toHaveLength(1);
      expect((executed[0]?.params as { command: { kind: string } }).command.kind).toBe('flattenFormFields');
    });

    it('the RAIL’S FOOT carries Settings, and pressing it opens the Settings dialog (ADR-0098)', async () => {
      const { client, sent } = answeringClient({ ...OPEN_DOCUMENT_ANSWERS, ...SETTINGS_OPEN_ANSWERS });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      // INSIDE THE RAIL, by its landmark, so the Tools › Application button of the same name is not
      // what this finds.
      const rail = screen.getByRole('navigation', { name: 'Sections' });
      const gear = within(rail).getByRole('button', { name: 'Settings' });
      // COUNTED FROM HERE: the window asks for the stored secrets at startup too.
      const before = sent.filter((call) => call.id === 'settings.loadSecrets').length;
      await act(async () => {
        gear.click();
        await Promise.resolve();
      });

      expect(sent.filter((call) => call.id === 'settings.loadSecrets')).toHaveLength(before + 1);
      expect(await screen.findByRole('dialog', { name: 'Settings' })).toBeDefined();
    });

    it('the WINDOW TITLE carries the tab’s dot: after an edit, cleared by Save and by Save back to cloud', async () => {
      // THE VERSIONS MOVE AS MAIN'S DO: each edit mints the next, and each save states the one it
      // wrote. A fixed answer would make the second edit land on the version already saved, and
      // the dot could never come back for the save-back half of the case.
      let version = 1;
      const client = clientOver((id) => {
        if (id === 'document.execute') {
          version += 1;
          return Promise.resolve(ok({ version: asDocVersion(version), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }));
        }
        if (id === 'document.save') return Promise.resolve(ok({ kind: 'saved' as const, version: asDocVersion(version), cleared: null, held: [] }));
        if (id === 'cloud.saveBack') {
          return Promise.resolve(ok({ kind: 'saved-back' as const, version: asDocVersion(version) }));
        }
        // Save back is offered only in a build that reaches a provider (ADR-0091, corrected 2026-10-14).
        if (id === 'app.info') return Promise.resolve(ok(STORE_BUILD_INFO));
        const answers: Readonly<Record<string, unknown>> = OPEN_DOCUMENT_ANSWERS;
        const answer = answers[id];
        if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
        return Promise.resolve(ok(answer));
      });
      const settle = async (): Promise<void> => {
        await act(async () => {
          await Promise.resolve();
        });
      };
      render(<App client={client} settings={freshSettings()} />);
      // THE PRODUCT'S NAME with no document, never "Monstera" alone.
      expect(document.title).toBe('Monstera PDF Editor');

      await withDocumentOpen();
      expect(document.title).toBe('annual.pdf — Monstera PDF Editor');

      await pressCommand('Rotate page', 'Organize');
      await settle();
      expect(document.title).toBe('annual.pdf ● — Monstera PDF Editor');

      await pressCommand('Save', 'Home');
      await settle();
      expect(document.title).toBe('annual.pdf — Monstera PDF Editor');

      await pressCommand('Rotate page', 'Organize');
      await settle();
      expect(document.title).toBe('annual.pdf ● — Monstera PDF Editor');

      await pressMenuItem('File', 'Save back to cloud');
      await settle();
      expect(document.title).toBe('annual.pdf — Monstera PDF Editor');
    });

    it('AUTOSAVE saves a changed document on its interval, and with the setting off it never does', async () => {
      // `autosave.test.ts` holds the decision; this is that the shell RUNS it — the setting read, the timer set,
      // the tabs' own dirty rule, and Save's channel. Only the interval is faked, so everything else is real.
      // THE THIRD ROW IS THE *ONLY*: the interval set and nothing changed, so the tabs' dirty rule is what keeps the save
      // from being sent. `autosave.test.ts` cannot hold this half — its unit is handed the dirty list and never sees a
      // clean document (the stage audit of 1e1bfad..e24eca0e).
      for (const [interval, expected, change] of [
        ['1min', 1, true],
        ['off', 0, true],
        ['1min', 0, false],
      ] as const) {
        vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
        let version = 1;
        const sent: Sent[] = [];
        const client = clientOver((id, params) => {
          sent.push({ id, params });
          if (id === 'document.execute') {
            version += 1;
            return Promise.resolve(ok({ version: asDocVersion(version), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 }));
          }
          if (id === 'document.save') return Promise.resolve(ok({ kind: 'saved' as const, version: asDocVersion(version), cleared: null, held: [] }));
          const answer = (OPEN_DOCUMENT_ANSWERS as Readonly<Record<string, unknown>>)[id] ?? OTHER_ANSWERS[id];
          if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
          return Promise.resolve(ok(answer));
        });
        const settings = freshSettings();
        settings.set(AUTOSAVE_SETTING.id, interval);
        const { unmount } = render(<App client={client} settings={settings} />);
        await withDocumentOpen();

        // A CHANGE, so there is something to save; a clean document is never autosaved.
        if (change) {
          await pressCommand('Rotate page', 'Organize');
          await act(async () => {
            await Promise.resolve();
          });
          expect(document.title, interval).toBe('annual.pdf ● — Monstera PDF Editor');
        }

        await act(async () => {
          vi.advanceTimersByTime(60_000);
          await Promise.resolve();
          await Promise.resolve();
        });
        expect(sent.filter((call) => call.id === 'document.save'), interval).toHaveLength(expected);
        if (expected === 1) expect(document.title).toBe('annual.pdf — Monstera PDF Editor');
        unmount();
        vi.useRealTimers();
      }
    });

    it('the SAVE control dispatches document.save, and does NOT rebuild the view', async () => {
      // A save changes the file, not the document. The version bumps — §4 bumps
      // it for every applied mutation — and the canonical image is the same
      // bytes the renderer is already showing, so reopening would reparse a
      // document that has not changed.
      const { client, sent } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.save': { kind: 'saved' as const, version: asDocVersion(2), cleared: null, held: [] },
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      const before = sent.filter((call) => call.id === 'document.readRange').length;
      await act(async () => {
        screen.getByRole('button', { name: 'Save' }).click();
        await Promise.resolve();
      });
      await act(async () => {
        await Promise.resolve();
      });

      expect(sent.filter((call) => call.id === 'document.save')).toHaveLength(1);
      expect(sent.filter((call) => call.id === 'document.readRange')).toHaveLength(before);
      // AND NO DIALOG. A save-problem dialog on the successful path is one the
      // user meets every time they press Ctrl+S.
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('a REFUSED save opens the dialog, and it leads with the work being intact', async () => {
      // Invariant 18's obligation read forwards: *"never by a dialog whose only
      // option discards their edits"* is a prohibition, and the thing it implies
      // is that the user must be TOLD their work survived. Until 2026-08-30 a
      // refusal was silent, which is indistinguishable from success.
      //
      // The assertion is the sentence rather than the dialog's presence: a
      // dialog headed "The document was not saved" with an empty body is the
      // shape that renders and says nothing.
      const { client } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.save': { kind: 'refused' as const, reason: 'target-absent' as const },
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      await act(async () => {
        screen.getByRole('button', { name: 'Save' }).click();
        await Promise.resolve();
      });
      // Twice: once for the save's answer, once for the lazy body's chunk. The
      // body is `lazy()` per ADR-0029 Decision 7, so reading its text without
      // waiting asserts on the Suspense fallback.
      await act(async () => {
        await Promise.resolve();
      });
      await act(async () => {
        await Promise.resolve();
      });

      // WAITING FOR THE CONTENT, not for the dialog. `findByRole('dialog')`
      // resolves as soon as the chrome mounts, and at that moment the body is
      // still the Suspense fallback — so a case that read the text there would
      // assert on an empty dialog. The About case learned the same thing.
      expect(await screen.findByRole('dialog', { name: 'The document was not saved' })).toBeDefined();
      expect(await screen.findByText(/Nothing has been lost/u)).toBeDefined();
      // AND THE REASON, because five refusals share one dialog and the whole
      // value of `reason` crossing the boundary is that the user is told which.
      expect(await screen.findByText(/no longer there/u)).toBeDefined();
    });

    it('a POISONED document is told about, and the sentence is invariant 18 clause (i)', async () => {
      // Clause (i) — retain the log, leave the file untouched, refuse rather
      // than close, **tell the user** — binds today, and the last of those four
      // had no mechanism: the code reached the renderer and met a bare
      // `if (!ok) return`. A user whose document the supervisor has given up on
      // saw a control that did nothing.
      //
      // The sentence matters more than the dialog. Refusing is what STRANDS the
      // work rather than destroying it, so a message that only reported a
      // failure would invite the one action that loses it.
      const client = clientOver((id) => {
        if (id === 'document.execute') {
          return Promise.resolve(err({ code: 'document-poisoned' as const }));
        }
        // Read through a string-keyed view rather than `as keyof typeof`. The
        // cast would tell the compiler every id is present, which makes the
        // guard below "always false" — and deleting the guard because a cast
        // said so is how a fixture starts answering `undefined` to a channel
        // nobody added an answer for.
        const answers: Readonly<Record<string, unknown>> = OPEN_DOCUMENT_ANSWERS;
        const answer = answers[id];
        if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
        return Promise.resolve(ok(answer));
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();

      await pressCommand('Rotate page');
      await act(async () => {
        await Promise.resolve();
      });

      expect(await screen.findByRole('dialog', { name: 'That could not be done' })).toBeDefined();
      expect(await screen.findByText(/still open and unsaved/u)).toBeDefined();
    });

    it('EDIT TEXT with no editing engine says so ONCE for every page asking, and LEAVES the mode', async () => {
      // THE COMPOSITION'S OWN RULE, which lives in App and nowhere else: every visible page asks
      // for its blocks at once, so without the once-flag a machine with no PDFium raises the same
      // sentence per page. The dialog host shows one dialog at a time and a second replaces the
      // first, so the screen cannot separate once from twice — the CALLS are counted instead.
      vi.mocked(reportProblem).mockClear();
      const blockReads: string[] = [];
      const client = clientOver((id) => {
        if (id === 'document.textBlocks') {
          blockReads.push(id);
          return Promise.resolve(err({ code: 'engine-unavailable' as const }));
        }
        const answers: Readonly<Record<string, unknown>> = OPEN_DOCUMENT_ANSWERS;
        const answer = answers[id];
        if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
        return Promise.resolve(ok(answer));
      });
      // BOTH PAGES ON SCREEN, which happy-dom never reports: it has no IntersectionObserver, so the
      // scroller shows only the page it was seeded with, and one page asking cannot race another.
      // Installed for this case alone and restored, because every other case here was written
      // against the seeded single page.
      const observed: { callback: IntersectionObserverCallback; elements: Element[] }[] = [];
      const host: { IntersectionObserver?: typeof IntersectionObserver } = globalThis;
      const original = host.IntersectionObserver;
      host.IntersectionObserver = class {
        constructor(callback: IntersectionObserverCallback) {
          observed.push({ callback, elements: [] });
        }
        observe(element: Element): void {
          observed[observed.length - 1]?.elements.push(element);
        }
        unobserve(): void {
          // Nothing here reads the unobserved set.
        }
        disconnect(): void {
          // Recorded by absence.
        }
      } as unknown as typeof IntersectionObserver;
      try {
        render(<App client={client} settings={freshSettings()} />);
        await withDocumentOpen();
        await act(async () => {
          for (const { callback, elements } of observed) {
            const slots = elements.filter((element) => element.classList.contains('m-page-slot'));
            if (slots.length === 0) continue;
            callback(
              slots.map((target) => ({ target, isIntersecting: true }) as unknown as IntersectionObserverEntry),
              {} as IntersectionObserver,
            );
          }
          await Promise.resolve();
        });

        // THE SECTION NAMED, because the search through the rail would pass Organize on the way to Edit (ADR-0105's
        // order), and Organize swaps the reading view for the page grid (ADR-0104) — unmounting the slots whose
        // intersections were fired above, which left one page asking and emptied the vacuity guard below.
        await pressCommand('Edit text', 'Edit');
        await act(async () => {
          await Promise.resolve();
        });
      } finally {
        if (original === undefined) delete host.IntersectionObserver;
        else host.IntersectionObserver = original;
      }

      // VACUITY GUARD: once is only a claim when more than one page asked. WAITED FOR, because a page reads once the
      // visible set has held still for `SETTLE_MS` (`useSettledPages`), and the intersections fired above moved it.
      await vi.waitFor(() => {
        expect(blockReads.length).toBeGreaterThan(1);
      });
      expect(vi.mocked(reportProblem)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(reportProblem).mock.calls[0]?.[1]).toStrictEqual({ code: 'engine-unavailable' });
      expect(await screen.findByText(/cannot edit text in place/u)).toBeDefined();

      // LEFT, asserted by the next press: a mode still on would be turned OFF by it and read
      // nothing, and a mode that was left is turned on again and asks again.
      const before = blockReads.length;
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        await Promise.resolve();
      });
      await pressCommand('Edit text');
      await vi.waitFor(() => {
        expect(blockReads.length).toBeGreaterThan(before);
      });
    });

    it('EDIT OBJECT, chosen from its menu’s face, outlines the page’s objects, and a press then Delete removes the one pressed (ADR-0264)', async () => {
      // THE COMPOSITION'S HALF of the wired pair: the layer's own cases stand on a layer handed its props, and the kernel
      // cases on a writer handed its command; this is the path between them — the ribbon, the mode's read, the layer,
      // the selection Delete reads, and the one dispatcher.
      const { client, sent } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.pageObjects': {
          version: asDocVersion(1),
          next: null,
          truncated: false,
          objects: [{ index: 0, kind: 'path', left: 100, bottom: 600, right: 200, top: 700, fill: { red: 0, green: 0, blue: 0, alpha: 255 } }],
        },
        'document.textBlocks': {
          version: asDocVersion(1),
          next: null,
          blocks: [],
          truncated: false,
          formsLeft: NO_FORMS_LEFT,
          unaddressable: 0,
          rewrite: 'objects',
        },
        'document.execute': { version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 },
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();
      await pressCommand('Edit object', 'Edit');
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      // THE BLOCKS READ AS THE PAGE IS, never unpacked: the operator writer names the page as it is.
      expect(sent.find((call) => call.id === 'document.textBlocks')?.params).toMatchObject({ page: 0, asItIs: true });
      // THE FIRST PAGE'S LAYER: the fixture answers every page alike.
      const shape = await within(await screen.findByRole('group', { name: 'Objects on page 1' })).findByRole('button', { name: 'Shape, 1 of 1' });
      // CONTROL: before the press nothing is selected, so Delete has nothing to remove.
      expect(sent.filter((call) => call.id === 'document.execute')).toHaveLength(0);
      await act(async () => {
        fireEvent.pointerDown(shape, { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
        fireEvent.pointerUp(shape, { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
        await Promise.resolve();
      });
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
        await Promise.resolve();
        await Promise.resolve();
      });
      const executed = sent.filter((call) => call.id === 'document.execute');
      expect(executed).toHaveLength(1);
      expect(executed[0]?.params).toMatchObject({
        docId: DOC,
        command: {
          kind: 'editDrawnObject',
          page: 0,
          index: 0,
          object: 'path',
          ordinal: 0,
          box: { left: 100, bottom: 600, right: 200, top: 700 },
          edit: { op: 'delete' },
          version: asDocVersion(1),
        },
      });
    });

    it('the EDIT SECTION shown asks main to start the editing engine, once while it stays shown, and nothing before (ADR-0264 Decision 9)', async () => {
      const asked: string[] = [];
      const client = clientOver((id) => {
        asked.push(id);
        // THE MODE'S READS refused as an installation with no editing engine refuses them: this case is about the start.
        if (id === 'document.textBlocks' || id === 'document.pageObjects') return Promise.resolve(err({ code: 'engine-unavailable' as const }));
        const answers: Readonly<Record<string, unknown>> = OPEN_DOCUMENT_ANSWERS;
        const answer = answers[id];
        if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
        return Promise.resolve(ok(answer));
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();
      const starts = (): number => asked.filter((id) => id === 'app.prepareEditing').length;
      // CONTROL: a document open in the reading view starts nothing.
      expect(starts()).toBe(0);
      // THE EDIT SECTION SHOWN, before any mode is chosen in it: the engine starts while the person finds the tool.
      await act(async () => {
        screen.getByRole('button', { name: 'Edit' }).click();
        await Promise.resolve();
      });
      expect(starts()).toBe(1);
      // A MODE CHOSEN AND LEFT in the section that is still shown asks nothing more: the engine was started already.
      await pressCommand('Edit text', 'Edit');
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        await Promise.resolve();
      });
      expect(starts()).toBe(1);
      // ANOTHER SECTION, then Edit again: asked again, once for each time the section is shown.
      await act(async () => {
        screen.getByRole('button', { name: 'Home' }).click();
        await Promise.resolve();
      });
      await act(async () => {
        screen.getByRole('button', { name: 'Edit' }).click();
        await Promise.resolve();
      });
      expect(starts()).toBe(2);
    });

    it('EDIT TEXT: a page’s blocks are asked AFTER its view model, so the redraw is never queued behind them', async () => {
      // A DOCUMENT'S READS RUN ONE AT A TIME, first come first served: a block read asked first made the redraw wait
      // 1.3 to 2.3 s behind it on the owner's document 2 (2026-10-25). CONTROL, by construction: choosing the tool makes
      // the viewer ask nothing, so a view model asked after the press and before the blocks is the read's own.
      const calls: { readonly id: string; readonly params: unknown }[] = [];
      const client = clientOver((id, params) => {
        calls.push({ id, params });
        if (id === 'document.textBlocks') return Promise.resolve(err({ code: 'document-poisoned' as const }));
        const answers: Readonly<Record<string, unknown>> = OPEN_DOCUMENT_ANSWERS;
        const answer = answers[id];
        if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
        return Promise.resolve(ok(answer));
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();
      const pressed = calls.length;
      await pressCommand('Edit text', 'Edit');
      await act(async () => {
        await Promise.resolve();
      });
      const after = calls.slice(pressed);
      const blocks = after.findIndex((call) => call.id === 'document.textBlocks');
      const model = after.findIndex((call) => call.id === 'document.viewModel' && JSON.stringify((call.params as { pages?: unknown }).pages) === '[0]');
      expect(blocks).toBeGreaterThan(-1);
      expect(model).toBeGreaterThan(-1);
      expect(model).toBeLessThan(blocks);
    });

    it('EDIT TEXT: a POISONED document ends the mode, since every page of it refuses (VVVVVVV-20)', async () => {
      vi.mocked(reportProblem).mockClear();
      const blockReads: string[] = [];
      const client = clientOver((id) => {
        if (id === 'document.textBlocks') {
          blockReads.push(id);
          return Promise.resolve(err({ code: 'document-poisoned' as const }));
        }
        const answers: Readonly<Record<string, unknown>> = OPEN_DOCUMENT_ANSWERS;
        const answer = answers[id];
        if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
        return Promise.resolve(ok(answer));
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();
      await pressCommand('Edit text', 'Edit');
      await act(async () => {
        await Promise.resolve();
      });
      expect(vi.mocked(reportProblem)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(reportProblem).mock.calls[0]?.[1]).toStrictEqual({ code: 'document-poisoned' });
      // LEFT, asserted by the next press, which turns a left mode on again and so asks again; a mode still on would be
      // turned OFF by it and ask nothing — the outcome the case below asserts for a page's own failure.
      const before = blockReads.length;
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'OK' }));
        await Promise.resolve();
      });
      await pressCommand('Edit text', 'Edit');
      await act(async () => {
        await Promise.resolve();
      });
      expect(blockReads.length).toBeGreaterThan(before);
    });

    it.each([
      // THE PAGE'S OWN: the engine refused it, so the page is what cannot be read.
      ['page-unreadable', { code: 'page-unreadable' as const }, /text is not readable/u],
      // OURS: said as Monstera's, never as the page's, with the incident and a way to try again.
      ['internal', { code: 'internal' as const, incident: 'incident-page' }, /Something went wrong in Monstera.*incident-page/u],
    ])('EDIT TEXT: a page whose read FAILS (%s) says whose failure it was on that page, opens no window, and the mode STAYS on', async (_name, error, said) => {
      vi.mocked(reportProblem).mockClear();
      const blockReads: string[] = [];
      const client = clientOver((id) => {
        if (id === 'document.textBlocks') {
          blockReads.push(id);
          return Promise.resolve(err(error));
        }
        const answers: Readonly<Record<string, unknown>> = OPEN_DOCUMENT_ANSWERS;
        const answer = answers[id];
        if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
        return Promise.resolve(ok(answer));
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();
      await pressCommand('Edit text', 'Edit');
      await act(async () => {
        await Promise.resolve();
      });
      // THE PAGE SAYS IT, in its own words, where the engine-unavailable sentence ends the mode instead. The first page's
      // own slot: the page ahead (ADR-0247) is read for Edit text too, and says the same.
      await waitFor(() => {
        expect(firstPageSlot().textContent).toMatch(said);
      });
      // AND ONLY THE PAGE: one sentence said twice, once in a window over the document, is what this replaced.
      expect(vi.mocked(reportProblem)).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog')).toBeNull();
      // STILL ON, asserted by the next press: a mode that was left is turned on again and asks again, and one still on is
      // turned OFF by it and reads nothing.
      const before = blockReads.length;
      await pressCommand('Edit text', 'Edit');
      await act(async () => {
        await Promise.resolve();
      });
      expect(blockReads.length).toBe(before);
    });

    /** What the two editing modes read of a page that holds nothing: well formed and empty. */
    const EMPTY_PAGE_READS = {
      'document.textBlocks': { version: asDocVersion(1), blocks: [], next: null, truncated: false, formsLeft: NO_FORMS_LEFT, unaddressable: 0, rewrite: 'operators' },
      'document.pageObjects': { version: asDocVersion(1), objects: [], next: null, truncated: false },
    };

    it('EDIT TEXT: *Try again* on a page Monstera failed to read reads it once more, and the words are there', async () => {
      let failing = true;
      const client = clientOver((id) => {
        if (id === 'document.textBlocks' && failing) return Promise.resolve(err({ code: 'internal' as const, incident: 'incident-page' }));
        const answers: Readonly<Record<string, unknown>> = { ...OPEN_DOCUMENT_ANSWERS, ...EMPTY_PAGE_READS };
        const answer = answers[id];
        if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
        return Promise.resolve(ok(answer));
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();
      await pressCommand('Edit text', 'Edit');
      const again = await within(firstPageSlot()).findByRole('button', { name: 'Try again' });
      failing = false;
      await act(async () => {
        fireEvent.click(again);
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(firstPageSlot().textContent).not.toMatch(/went wrong/u);
      });
    });

    it.each([
      ['no mode on', undefined],
      ['Edit text on', 'Edit text'],
      ['Edit object on', 'Edit all objects'],
    ] as const)('OPENING A DOCUMENT shows no error window, with %s and every read behind the open failing inside Monstera', async (_name, mode) => {
      // THE WHOLE CLASS: a person who opens a document asked for the document. Everything the window then reads for
      // itself — its text, lists, links, look — may fail, and each failure is said where its result would have been.
      vi.mocked(reportProblem).mockClear();
      const failed: string[] = [];
      let failing = false;
      const client = clientOver((id) => {
        const answers: Readonly<Record<string, unknown>> = { ...OPEN_DOCUMENT_ANSWERS, ...EMPTY_PAGE_READS };
        // WHAT OPENS THE DOCUMENT and what is not a read of it keeps working; every other read of it fails.
        const opens = !id.startsWith('document.') || ['document.open', 'document.openSeveral', 'document.openWaiting', 'document.held', 'document.viewModel', 'document.adoptOldBackups', 'document.recent'].includes(id);
        if (failing && !opens) {
          failed.push(id);
          return Promise.resolve(err({ code: 'internal' as const, incident: `incident-${id}` }));
        }
        const answer = answers[id];
        if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
        return Promise.resolve(ok(answer));
      });
      render(<App client={client} settings={freshSettings()} />);
      if (mode !== undefined) {
        await withDocumentOpen();
        await pressCommand(mode, 'Edit');
      }
      failing = true;
      if (mode === undefined) await withDocumentOpen();
      // WITH A MODE ON the document is read again at each version, which is what opening another one does to it.
      else {
        await act(async () => {
          fireEvent.keyDown(document.body, { key: 'o', ctrlKey: true });
          await Promise.resolve();
        });
      }
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      // NOT VACUOUS: reads did fail while this case looked.
      expect(failed.length).toBeGreaterThan(0);
      expect(vi.mocked(reportProblem)).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });

    it.each(['serif', 'mono'] as const)(
      'EDIT TEXT: the fallback face the person set (%s) is the one the open editor draws a family it cannot show behind',
      async (kind) => {
        // THE PATH NO OTHER CASE CROSSES: Settings → `App`'s `editing` → the page → the layer → the editor's face stack.
        // `runFaces.test.tsx` holds what the stack does with the kind; this holds that the kind is the person's.
        const style = { size: 11, colour: { r: 0, g: 0, b: 0 }, serif: false, mono: false, italic: false, bold: false };
        const box = { x0: 72, y0: 686, x1: 300, y1: 700 };
        const { client } = answeringClient({
          ...OPEN_DOCUMENT_ANSWERS,
          'document.textBlocks': {
            version: asDocVersion(1),
            next: null,
            blocks: [{ box, lines: [{ runs: [{ index: 1, text: 'Garden club', style }], box, soft: false, baseline: 689 }], style, shape: { align: 'left', firstIndent: 0 } }],
            truncated: false,
            formsLeft: NO_FORMS_LEFT,
            unaddressable: 0,
            rewrite: 'objects',
          },
          'document.blockFaces': { version: asDocVersion(1), fonts: [], runs: [null] },
        });
        render(<App client={client} settings={freshSettings({ [FALLBACK_FACE_SETTING.id]: kind })} />);
        await withDocumentOpen();
        await pressCommand('Edit text', 'Edit');
        // THE PAGE READS ONCE THE VISIBLE SET HOLDS STILL (`useSettledPages`), so the outline is waited for.
        const outline = await vi.waitFor(() => {
          const found = firstPageSlot().querySelector<HTMLElement>('[data-text-block="0"]');
          if (found === null) throw new Error('no outline yet');
          return found;
        });
        fireEvent.click(outline, { detail: 1 });
        // A FAMILY THE BLOCK DOES NOT CARRY, set on the selected box through the open editor's one format channel.
        act(() => {
          formatOpenEditor({ kind: 'set', change: { family: 'A Family Nowhere' } });
        });
        const stacks = [...firstPageSlot().querySelectorAll<HTMLElement>('[data-kit-surface] span')].map((span) => span.style.fontFamily);
        expect(stacks.length).toBeGreaterThan(0);
        for (const stack of stacks) expect(stack).toMatch(new RegExp(`var\\(--m-face-${kind}\\)$`, 'u'));
      },
    );

    it('EDIT TEXT: a page with no text offers to recognise it, and the button runs the registry’s own recognise command (ADR-0181)', async () => {
      // THE WIRED PAIR'S MISSING HALF: `editText/EditTextLayer.test.tsx` proves the button calls `onRecognise`, and the kernel proof
      // proves a recognised scan is edited; this is the line between them, which only the shell holds.
      const asked: string[] = [];
      const client = clientOver((id) => {
        asked.push(id);
        if (id === 'document.textBlocks') {
          return Promise.resolve(
            ok({
              version: asDocVersion(1),
              blocks: [],
              next: null,
              truncated: false,
              formsLeft: NO_FORMS_LEFT,
              unaddressable: 0,
              rewrite: 'objects' as const,
            }),
          );
        }
        if (id === 'app.ocrLanguages') return Promise.resolve(ok({ languages: ['eng'] }));
        const answers: Readonly<Record<string, unknown>> = OPEN_DOCUMENT_ANSWERS;
        const answer = answers[id];
        if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
        return Promise.resolve(ok(answer));
      });
      render(<App client={client} settings={freshSettings()} />);
      await withDocumentOpen();
      await pressCommand('Edit text', 'Edit');
      await act(async () => {
        await Promise.resolve();
      });
      // CONTROL: nothing asked for the languages until the button was pressed.
      expect(asked).not.toContain('app.ocrLanguages');
      await act(async () => {
        fireEvent.click(await within(firstPageSlot()).findByRole('button', { name: /recognise its words/u }));
        await Promise.resolve();
      });
      expect(asked).toContain('app.ocrLanguages');
      expect(await screen.findByRole('dialog', { name: 'Recognise text' })).toBeDefined();
    });
  });

  it('the start screen names no command itself — it renders what the registry holds', () => {
    // §7's rule made observable: the surface has these controls because the
    // registry has these commands, not because a list in a component says so.
    // `check:secondwiring` is the mechanical half; this is the behavioural one.
    //
    // Asserted by NAME rather than by count, and the count is a literal beside
    // them rather than `registry.available(...).length` — a count derived from
    // the registry agrees with any registry, which is 4c's shape in a test.
    // This case earned its keep when the second command landed: it failed, which
    // is what a surface following its registry is supposed to do.
    const { client } = recordingClient({ kind: 'cancelled' });
    const { container } = render(<App client={client} settings={freshSettings()} />);

    // BY SLOT (ADR-0068), each counted inside its own container so it counts COMMANDS rather than every control on
    // the page: Open is the one primary button, and About, the log and Settings are the footer's.
    expect(container.querySelectorAll('.m-start-primary button')).toHaveLength(1);
    // v5-01's FOOTER: Settings, About and Help centre (ADR-0112); the diagnostics log moved to the Help menu on
    // 2026-09-26, so the footer holding it again is the regression this count catches.
    // THE COMMANDS ONLY: the © line's link (R5) is a button in the footer too, but it is the copyright notice's holder,
    // not a command, so it is counted apart and asserted by name.
    const footer = [...container.querySelectorAll('.m-start-footer button')];
    expect(footer.filter((button) => button.closest('.m-copyright') === null)).toHaveLength(3);
    expect(footer.filter((button) => button.closest('.m-copyright') !== null).map((button) => button.getAttribute('aria-label') ?? button.textContent)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Help centre' })).toBeDefined();
    // AND THE GRID: §10.3's six feature shortcuts.
    expect(container.querySelectorAll('.m-start-shortcuts button')).toHaveLength(6);
    expect(screen.getByRole('button', { name: 'Open PDF…' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'About' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Reveal diagnostics log' })).toBeNull();
    // SETTINGS, the fourth (ADR-0056): wanted before anything is open, and where a
    // person whose cloud engine is missing its key comes looking.
    expect(screen.getByRole('button', { name: 'Settings' })).toBeDefined();
  });

  it('Ctrl+/ lists the REGISTRY’s shortcuts, F1 among them as the Help centre’s', async () => {
    // The separating rows are ones only the finished registry can supply — Open's Ctrl+O, Ctrl+/ itself, which is the
    // command that lists them, and F1 on the Help centre (ADR-0112) — so a list captured before the registry existed,
    // or a hard-coded one, cannot pass.
    const { client } = recordingClient({ kind: 'cancelled' });
    render(<App client={client} settings={freshSettings()} />);

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', ctrlKey: true, bubbles: true, cancelable: true }));
      await Promise.resolve();
    });

    const table = await screen.findByRole('table', {}, { timeout: 2000 });
    // THE COMMAND AND ITS KEY, the row's first two cells: since ADR-0111 each row also carries its Change buttons.
    const rows = [...table.querySelectorAll('tbody tr')].map(
      (row) => `${row.querySelector('th')?.textContent ?? ''}${row.querySelector('td')?.textContent ?? ''}`,
    );
    expect(rows).toContain('Open PDF…Ctrl+O');
    expect(rows).toContain('Keyboard shortcutsCtrl+/');
    expect(rows).toContain('Help centreF1');
  });

  it('F1 opens the HELP CENTRE, and the footer names the key only because the registry binds it', async () => {
    // ADR-0112 Decision 3: on the start screen, the start screen's articles first. The separating content is the
    // bundled articles' own — a heading the body draws only over a non-empty context list, and an article title.
    const { client } = recordingClient({ kind: 'cancelled' });
    render(<App client={client} settings={freshSettings()} />);

    expect(screen.getByText('Press F1 for help')).toBeDefined();

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F1', bubbles: true, cancelable: true }));
      await Promise.resolve();
    });

    const dialog = await screen.findByRole('dialog', { name: 'Help centre' }, { timeout: 2000 });
    const here = within(dialog).getByRole('heading', { name: 'Suggested for you' });
    const listed = [...(here.closest('section')?.querySelectorAll('[data-article]') ?? [])].map((item) =>
      item.getAttribute('data-article'),
    );
    const expected = HELP_ARTICLES.filter((article) => article.contexts.includes('start-screen')).map((article) => article.id);
    expect(expected.length).toBeGreaterThan(0);
    expect(listed).toStrictEqual(expected);
  });

  it('NO BACKGROUND GLOW (ADR-0140): the shell writes no glow attribute and no row for it, while the theme still applies', async () => {
    delete document.documentElement.dataset['glow'];
    const settings = freshSettings();
    const { client } = recordingClient({ kind: 'cancelled' });
    render(<App client={client} settings={settings} />);
    await act(async () => {
      settings.set(THEME_SETTING.id, 'light');
      await Promise.resolve();
    });
    // CONTROL: the effect that wrote the glow attribute ran — it wrote the theme the setting asked for.
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(document.documentElement.dataset['glow']).toBeUndefined();
    expect(ALL_SETTINGS.map((setting) => setting.id)).not.toContain('appearance.background-glow');
  });

  it('F6 moves between the PANES in the real shell, and Shift+F6 back (item 12)', async () => {
    // The commands' own file proves the cycle over a fixture; this proves the shell registered them and that its
    // panes carry the attribute — a registered F6 over a shell with no marked pane would move nothing.
    const { client } = answeringClient(OPEN_DOCUMENT_ANSWERS);
    render(<App client={client} settings={freshSettings()} />);
    await withDocumentOpen();
    const panes = [...document.querySelectorAll<HTMLElement>('[data-pane]')].map((pane) => pane.dataset['pane']);
    expect(panes).toStrictEqual(['title-bar', 'ribbon', 'document-panel', 'pages', 'context-panel', 'status-bar']);

    const press = async (shiftKey: boolean): Promise<string | undefined> => {
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F6', shiftKey, bubbles: true, cancelable: true }));
        await Promise.resolve();
      });
      return document.activeElement?.closest<HTMLElement>('[data-pane]')?.dataset['pane'];
    };
    expect(await press(false)).toBe('title-bar');
    expect(await press(false)).toBe('ribbon');
    expect(await press(true)).toBe('title-bar');
    // WRAPPING: back from the first pane is the last.
    expect(await press(true)).toBe('status-bar');
  });

  it('every Help article names only commands and places the application REGISTERS', () => {
    // ADR-0112 Decision 2, against the registries this shell builds rather than a list kept here. The vocabulary of
    // places is each one's own authority: the rail's sections, the two panels' tab settings, the dialog registry, and
    // the start screen's name for itself.
    let built: { readonly commands: CommandRegistry; readonly dialogs: DialogRegistry } | undefined;
    const { client } = recordingClient({ kind: 'cancelled' });
    render(<App client={client} settings={freshSettings()} onRegistries={(registries) => (built = registries)} />);
    if (built === undefined) throw new Error('the shell reported no registries');
    const { commands, dialogs } = built;

    const places = new Set<string>([
      START_SCREEN_CONTEXT,
      ...SECTION_IDS,
      ...DOCUMENT_PANEL_SETTING.schema.options.map((id) => `panel.${id}`),
      ...CONTEXT_PANEL_TAB_SETTING.schema.options.map((id) => `context-panel.${id}`),
    ]);
    const unknown = HELP_ARTICLES.flatMap((article) => [
      ...article.commands.filter((id) => commands.get(id) === undefined).map((id) => `${article.id}: command ${id}`),
      ...article.contexts
        .filter((place) => !places.has(place) && dialogs.get(place) === undefined)
        .map((place) => `${article.id}: place ${place}`),
    ]);
    expect(unknown, `\n${unknown.join('\n')}\n`).toStrictEqual([]);
    // CONTROL: the registries are the application's, so a real id is found and an invented one is not.
    expect(commands.get('document.rotate-page')).toBeDefined();
    expect(commands.get('document.frobnicate')).toBeUndefined();
    expect(dialogs.get('dialog.help')).toBeDefined();
  });

  it('every command the application registers has an article that says its name, or a written reason (ADR-0290)', () => {
    let commands: CommandRegistry | undefined;
    const { client } = recordingClient({ kind: 'cancelled' });
    render(<App client={client} settings={freshSettings()} onRegistries={(registries) => (commands = registries.commands)} />);
    if (commands === undefined) throw new Error('the shell reported no registries');
    const subjects = commands.all().map((command) => ({
      id: command.id,
      names: [command.title, ...(command.ribbonTitle === undefined ? [] : [command.ribbonTitle])].map((key) => i18n._(key)),
    }));
    // THE ANCHORS, written here rather than taken from the registry: a registry that came back short agrees with any
    // list derived from it, so these name two commands that must be in it and a size it has passed.
    expect(subjects.length).toBeGreaterThan(250);
    expect(subjects.map((subject) => subject.id)).toEqual(expect.arrayContaining(['document.properties', 'document.convert-text-to-curves']));

    const report = commandCoverage(subjects, HELP_ARTICLES, COMMANDS_NO_ARTICLE, TAUGHT_IN_OTHER_WORDS);
    const problems = [
      ...report.untaught.map((id) => `no article teaches ${id}: write one, or say why in noArticleNeeded.ts`),
      ...report.listedNotNamed.map((pair) => `${pair} is listed and its name is not in the article`),
      ...report.badExemptions,
    ];
    expect(problems, `\n${problems.join('\n')}\n`).toStrictEqual([]);

    // THE CONTROL, on the application's own registry and articles: the two features that shipped with no article are
    // reported the moment their articles are gone, which is the state of 5dead873. Nothing here is synthetic, so a check
    // that had stopped reading the registry or the articles' lists would fail this and not the case above.
    const gone = new Set(['document-properties', 'convert-text-to-curves']);
    const withoutThem = commandCoverage(
      subjects,
      HELP_ARTICLES.filter((article) => !gone.has(article.id)),
      COMMANDS_NO_ARTICLE,
      TAUGHT_IN_OTHER_WORDS,
    );
    expect(withoutThem.untaught).toStrictEqual(subjects.map((subject) => subject.id).filter((id) => id === 'document.properties' || id === 'document.convert-text-to-curves'));

    // THE UPDATE CHECK IS LIVE (2026-11-17, ADR-0110's note): its button has no exemption, and *Know when a new version
    // is out* teaches it. CONTROL: a dormant build would excuse it, so the exemption is the live value's doing.
    const live = commandCoverage(
      subjects,
      HELP_ARTICLES,
      commandsNoArticle({ state: 'live', url: 'https://monsterapdf.com/updates/v1/store.json' }),
      TAUGHT_IN_OTHER_WORDS,
    );
    expect(live.untaught).toStrictEqual([]);
    expect(commandsNoArticle({ state: 'live', url: 'https://monsterapdf.com/updates/v1/store.json' })).toStrictEqual(COMMANDS_NO_ARTICLE);
    expect(Object.keys(commandsNoArticle({ state: 'dormant' }))).toContain('app.update-available');

    // AND F1 FINDS THEM, by the lookup the Help command calls.
    expect(helpFor({ tool: 'document.properties', context: 'home' }).article?.id).toBe('document-properties');
    expect(helpFor({ tool: 'document.convert-text-to-curves', context: 'tools' }).article?.id).toBe('convert-text-to-curves');
  });

  it('every command with a state, and every surface that draws it, is the list commandStateLive.pw.ts presses (ADR-0258’s correction)', async () => {
    // THE RENDERED CASE PRESSES each of these in each surface that draws it, against the compiled bundle, which is the
    // only place the stale state shows: this suite does not run the React Compiler. Its list is this output, held equal
    // here — regenerate with `npx vitest run packages/ui/src/App.test.tsx -t "every command with a state" -u`.
    let commands: CommandRegistry | undefined;
    const { client } = recordingClient({ kind: 'cancelled' });
    render(<App client={client} settings={freshSettings()} onRegistries={(registries) => (commands = registries.commands)} />);
    if (commands === undefined) throw new Error('the shell reported no registries');
    const stateful = commands.all().filter((command) => command.checked !== undefined);
    // THE ANCHOR, by name and written here rather than taken from the registry: a command that lost its state, or was
    // removed, leaves the derived list without a sound, and this names it.
    const ANCHOR = [
      ...['view.theme-system', 'view.theme-light', 'view.theme-dark'],
      ...['view.layout-ribbon', 'view.layout-studio', 'view.layout-focus'],
      ...['view.page-layout-continuous', 'view.page-layout-single', 'view.page-layout-pair', 'view.page-layout-facing', 'view.cover-page'],
      ...['view.show-properties', 'view.show-pages', 'view.show-bookmarks', 'view.show-layers', 'view.show-search'],
      ...['view.show-comments', 'view.show-fields', 'view.toggle-panel', 'view.toggle-context-panel', 'view.toggle-quick-toolbar'],
      ...['view.toggle-rulers', 'view.toggle-grid', 'view.toggle-dark-page', 'view.toggle-field-highlight', 'view.toggle-loupe'],
      ...['view.toggle-split', 'view.autoscroll', 'view.hand', 'view.select-text', 'view.snapshot'],
      ...['text.edit', 'text.add', 'edit.objects-all', 'edit.objects-text', 'edit.objects-images', 'edit.objects-shapes'],
      ...['text.format.bold', 'text.format.italic', 'text.format.underline', 'text.format.strike'],
      ...['text.format.superscript', 'text.format.subscript'],
      ...['annotate.select', 'annotate.highlight', 'annotate.highlight-area', 'annotate.underline', 'annotate.strikeout'],
      ...['annotate.text-box', 'annotate.typewriter', 'annotate.sticky-note', 'annotate.caret', 'annotate.ink', 'annotate.eraser'],
      ...['annotate.rectangle', 'annotate.ellipse', 'annotate.line', 'annotate.arrow', 'annotate.polygon', 'annotate.polyline'],
      ...['annotate.cloud', 'annotate.callout', 'annotate.redact-text', 'annotate.redact', 'annotate.link-address'],
      ...['annotate.link-page', 'annotate.measure-distance', 'annotate.measure-area', 'annotate.measure-perimeter'],
      ...['annotate.stamp', 'annotate.image', 'annotate.signature', 'annotate.claude-region', 'protect.signature'],
      ...['organize.barcode', 'tools.ocr-region', 'tools.cloud-region', 'forms.edit-fields', 'forms.field-text'],
      ...['forms.field-checkbox', 'forms.field-radio', 'forms.field-dropdown', 'forms.field-listbox', 'forms.field-button'],
      ...['forms.field-signature', 'forms.field-date'],
    ];
    const ids = stateful.map((command) => command.id);
    // BY NAME BOTH WAYS, so a failure says which command arrived or left rather than that two lengths differ.
    expect(ids.filter((id) => !ANCHOR.includes(id)), 'stateful commands the anchor does not name').toStrictEqual([]);
    expect(ANCHOR.filter((id) => !ids.includes(id)), 'anchored commands the registry no longer gives a state').toStrictEqual([]);
    expect(ids).toHaveLength(ANCHOR.length);
    // WHERE EACH IS DRAWN, by the projections' own rules: its ribbon, quick toolbar, status bar and rail placements, and
    // every menu of the bar the menu bar's own model puts it in (a section's menu is its ribbon section, ADR-0107).
    const context = { docId: DOC, version: asDocVersion(1), dirty: false, page: 0, pageCount: 1, openDocuments: [], selectedPages: [] };
    const menus = new Map<string, string[]>();
    for (const menu of projections.menuBarModel(commands, context)) {
      for (const group of menu.groups) {
        for (const entry of group.items) {
          const items = entry.kind === 'submenu' ? entry.items : [entry];
          for (const item of items) menus.set(item.command.id, [...(menus.get(item.command.id) ?? []), menu.id]);
        }
      }
    }
    /** A surface that draws a command: the ribbon's section and named menu, or a menu of the bar, or one of the bars. */
    interface Where {
      readonly surface: string;
      readonly section?: string;
      readonly menu?: string;
    }
    const list = stateful.map((command) => ({
      id: command.id,
      title: i18n._(command.title),
      where: [
        ...command.placements.flatMap((placement): Where[] =>
          placement.surface === 'ribbon'
            ? [{ surface: 'ribbon', section: placement.section, ...(placement.menu === undefined ? {} : { menu: placement.menu }) }]
            : placement.surface === 'quick-toolbar' || placement.surface === 'status-bar' || placement.surface === 'rail'
              ? [{ surface: placement.surface }]
              : [],
        ),
        ...[...new Set(menus.get(command.id) ?? [])].map((menu) => ({ surface: 'menu-bar', menu })),
      ],
    }));
    await expect(`${JSON.stringify(list, null, 2)}\n`).toMatchFileSnapshot('../../testing/fixtures/stateful-commands.json');
  });

  it('every command a surface draws is one whose answers that surface subscribes to (ADR-0272)', () => {
    // A command a surface draws outside its subscription draws the state from before when only its answer moves, which
    // is the defect ADR-0258's correction exists for, arriving one surface at a time.
    let commands: CommandRegistry | undefined;
    const { client } = recordingClient({ kind: 'cancelled' });
    render(<App client={client} settings={freshSettings()} onRegistries={(registries) => (commands = registries.commands)} />);
    if (commands === undefined) throw new Error('the shell reported no registries');
    // EVERY COMMAND SHOWN, so a command a `when` hides in this context is held too: hidden now is drawn later.
    const everything = new CommandRegistry(commands.all().map((command) => ({ ...command, when: () => true })));
    const context = { docId: DOC, version: asDocVersion(1), dirty: false, page: 0, pageCount: 1, openDocuments: [], selectedPages: [] };
    /** The ids of every command a model's output names, wherever in its shape it sits. */
    const drawn = (model: unknown): string[] => {
      const found: string[] = [];
      const walk = (value: unknown): void => {
        if (Array.isArray(value)) {
          for (const each of value) walk(each);
        } else if (value instanceof Map) {
          for (const each of value.values()) walk(each);
        } else if (typeof value === 'object' && value !== null) {
          for (const [key, each] of Object.entries(value) as [string, unknown][]) {
            if (key === 'command' && typeof each === 'object' && each !== null && 'id' in each && typeof each.id === 'string') found.push(each.id);
            else walk(each);
          }
        }
      };
      walk(model);
      return found;
    };
    const menus = ['page', 'annotation', 'selection', 'tab', 'object', 'field'] as const;
    const surfaces = {
      ribbon: [projections.ribbonModel(everything, context), projections.railModel(everything, context)],
      properties: [projections.propertiesModel(everything, context)],
      certificationLine: [projections.certificationLineModel(everything, context)],
      quickToolbar: [projections.quickToolbarModel(everything, context)],
      contextMenu: menus.map((menu) => projections.contextMenuModel(everything, context, menu)),
      startScreen: [projections.startScreenModel(everything, context)],
      statusBar: [projections.statusBarModel(everything, context)],
      menuBar: [projections.menuBarModel(everything, context), projections.menuBarCommandsModel(everything, context)],
    } satisfies Record<keyof typeof SURFACE_PLACEMENTS, readonly unknown[]>;
    for (const [surface, models] of Object.entries(surfaces) as [keyof typeof SURFACE_PLACEMENTS, readonly unknown[]][]) {
      const ids = drawn(models);
      // CONTROL: the walk finds what the model draws, so an empty model cannot pass as one inside its subscription.
      expect(ids.length, surface).toBeGreaterThan(0);
      const subscribed = new Set(idsOf(everything, SURFACE_PLACEMENTS[surface]));
      expect(ids.filter((id) => !subscribed.has(id)), `${surface} draws commands it does not subscribe to`).toStrictEqual([]);
    }
  });

  it('the manual test checklist is generated from the registry — docs/manual-test-checklist.md is never edited by hand', async () => {
    // The owner's list (28 September, item 14). A hand-kept list of tools is the second wiring place the registry
    // forbids: it names a renamed tool and misses a new one. So the document is this output, held equal here —
    // regenerate with `npx vitest run packages/ui/src/App.test.tsx -t "manual test checklist" -u`.
    let commands: CommandRegistry | undefined;
    const { client } = recordingClient({ kind: 'cancelled' });
    render(<App client={client} settings={freshSettings()} onRegistries={(registries) => (commands = registries.commands)} />);
    if (commands === undefined) throw new Error('the shell reported no registries');
    const text = manualChecklist(commands.all(), HELP_ARTICLES, (key) => i18n._(key), SECTION_TITLES);
    // CONTROL: every command the shell registers is a line — a generator that listed none would still produce a file.
    for (const command of commands.all()) expect(text, command.id).toContain(`\`${command.id}\``);
    expect(text).toContain('`app.components`');
    // CONVERT SCAN GOES TO REGISTERED COMMANDS BY ID: an id that names none (a renamed command, a typo) is missing here, which
    // a constant compared with itself would never show. The control is the id nothing registers.
    for (const target of Object.values(CONVERT_SCAN_TARGETS)) expect(text, target).toContain(`\`${target}\``);
    expect(text).not.toContain('`document.convert-scan-typo`');
    await expect(text).toMatchFileSnapshot('../../../docs/manual-test-checklist.md');
  });

  it('EDIT OBJECT’S COMMANDS, AND ONLY THEM, are reachable as objects from the projections of the registry (ADR-0264)', () => {
    // Edit object was withdrawn on 2026-10-21 (R20) and returns under ADR-0264 with exactly its four filters and its two
    // arrange steps. Every `when` is dropped and every projection is walked, and a command is found wherever it sits in a
    // model's shape — by its id, or by the title a person reads — so a command left over from the withdrawn version, or
    // one added beside these without its own decision, is found as well as one of these going missing.
    let commands: CommandRegistry | undefined;
    const { client } = recordingClient({ kind: 'cancelled' });
    render(<App client={client} settings={freshSettings()} onRegistries={(registries) => (commands = registries.commands)} />);
    if (commands === undefined) throw new Error('the shell reported no registries');
    const shell = commands;

    const CONTEXT = {
      selectedPages: [0],
      docId: asDocId('00000000-0000-4000-8000-000000000001'),
      version: asDocVersion(1),
      dirty: true,
      page: 0,
      pageCount: 3,
      openDocuments: [],
    };
    const MENUS = ['page', 'annotation', 'selection', 'tab', 'field', 'object'] as const;
    // EVERY PROJECTION the module exports, named here once; the next line fails the day one is added and not walked.
    const PROJECTIONS: Record<string, (registry: CommandRegistry) => unknown> = {
      ribbonModel: (registry) => projections.ribbonModel(registry, CONTEXT),
      railModel: (registry) => projections.railModel(registry, CONTEXT),
      propertiesModel: (registry) => projections.propertiesModel(registry, CONTEXT),
      certificationLineModel: (registry) => projections.certificationLineModel(registry, CONTEXT),
      showMeModel: (registry) => projections.showMeModel(registry, CONTEXT),
      quickToolbarModel: (registry) => projections.quickToolbarModel(registry, CONTEXT),
      contextMenuModel: (registry) => MENUS.map((menu) => projections.contextMenuModel(registry, CONTEXT, menu)),
      startScreenModel: (registry) => projections.startScreenModel(registry, CONTEXT),
      statusBarModel: (registry) => projections.statusBarModel(registry, CONTEXT),
      menuBarCommandsModel: (registry) => projections.menuBarCommandsModel(registry, CONTEXT),
      menuBarModel: (registry) => projections.menuBarModel(registry, CONTEXT),
      paletteModel: (registry) => projections.paletteModel(registry, CONTEXT),
      shortcutMapOf: (registry) => projections.shortcutMapOf(registry),
    };
    expect(Object.keys(projections).filter((name) => /Model$|^shortcutMapOf$/u.test(name)).sort()).toStrictEqual(Object.keys(PROJECTIONS).sort());

    /** Every command a value holds, however deep: a model is arrays, maps and records of entries. */
    const commandsIn = (value: unknown, found: Map<string, UiCommand>): void => {
      if (value instanceof Map) for (const inner of value.values()) commandsIn(inner, found);
      else if (Array.isArray(value)) for (const inner of value) commandsIn(inner, found);
      else if (typeof value === 'object' && value !== null) {
        if ('id' in value && 'placements' in value && typeof value.id === 'string') found.set(value.id, value as UiCommand);
        else for (const inner of Object.values(value)) commandsIn(inner, found);
      }
    };
    const editObject = (registry: CommandRegistry): string[] => {
      const found = new Map<string, UiCommand>();
      for (const project of Object.values(PROJECTIONS)) commandsIn(project(registry), found);
      return [...found.values()]
        .filter((command) =>
          /object/iu.test(command.id) ||
          [command.title, command.ribbonTitle].some((key) => key !== undefined && /\bobjects?\b/iu.test(i18n._(key))),
        )
        .map((command) => command.id);
    };
    const unconditional = (list: readonly UiCommand[]): CommandRegistry =>
      new CommandRegistry(list.map(({ when: _when, ...command }) => command));

    const reachable = new Map<string, UiCommand>();
    for (const project of Object.values(PROJECTIONS)) commandsIn(project(unconditional(shell.all())), reachable);
    // CONTROL: the walk sees the shell — every registered command is reachable once nothing hides it.
    expect([...reachable.keys()].sort()).toStrictEqual(shell.all().map((command) => command.id).sort());
    const RETURNED = ['edit.object-backward', 'edit.object-forward', 'edit.objects-all', 'edit.objects-images', 'edit.objects-shapes', 'edit.objects-text'];
    expect(editObject(unconditional(shell.all())).sort()).toStrictEqual(RETURNED);

    // CONTROL: a command planted with an object id is found, and so is one whose id says nothing but whose title a
    // person reads as Edit object — on a ribbon and on a right-click menu, hidden by a `when` that is false.
    const planted = (id: string, title: string, placement: UiCommand['placements'][number]): UiCommand => ({
      id,
      title: messageKey(title),
      icon: 'File',
      placements: [placement],
      when: () => false,
      run: () => undefined,
      feedback: { kind: 'visible' },
    });
    // THE TITLE AS DRAWN: the planted key's own spelling says nothing, so only the catalogue's words can be matched.
    activateCatalogue('en', { ...EN, 'test.planted': 'Plain', 'test.planted-title': 'Edit all objects' });
    try {
      expect(
        editObject(
          unconditional([
            ...shell.all(),
            planted('edit.objects-rotate', 'test.planted', { surface: 'ribbon', section: 'edit', group: messageKey('test.group'), order: 1 }),
            planted('edit.planted', 'test.planted-title', { surface: 'context-menu', context: 'page', order: 1 }),
          ]),
        ).sort(),
      ).toStrictEqual([...RETURNED, 'edit.objects-rotate', 'edit.planted'].sort());
    } finally {
      activateCatalogue('en', EN);
    }
  });

  it('every Help article’s “choose SECTION, then TOOL in the GROUP group” is where the ribbon puts that tool', () => {
    // ADR-0112 Decision 2's second half. A bold word that exists is not a bold word in the right PLACE: an article can
    // send a person to a section that no longer holds the tool, in words every one of which the catalogue still has.
    // Read against every placement of every registered command — `when` is about the moment, not the layout.
    let commands: CommandRegistry | undefined;
    const { client } = recordingClient({ kind: 'cancelled' });
    render(<App client={client} settings={freshSettings()} onRegistries={(registries) => (commands = registries.commands)} />);
    if (commands === undefined) throw new Error('the shell reported no registries');

    const places = new Set<string>();
    for (const command of commands.all()) {
      for (const placement of command.placements) {
        if (placement.surface !== 'ribbon') continue;
        // THROUGH THE CATALOGUE THE SCREEN READS, so a caption is compared as it is drawn.
        const label = i18n._(command.ribbonTitle ?? command.title);
        // A NAMED MENU (ADR-0101) is chosen by its caption, so *Export in the Data group* names the menu.
        const menu = placement.menu === undefined ? [] : [i18n._(placement.menu)];
        for (const shown of new Set([label, i18n._(command.title), ...menu])) {
          places.add(`${i18n._(SECTION_TITLES[placement.section])} › ${i18n._(placement.group)} › ${shown}`);
        }
      }
    }
    // THE THREE WAYS THE ARTICLES SAY IT, each read to SECTION › GROUP › TOOL; the third names no section, and is read
    // against every section. A tool inside *More* is named by its ribbon caption.
    const B = String.raw`\*\*([^*]+)\*\*`;
    const sentences = [
      { pattern: new RegExp(String.raw`choose ${B}, then ${B} in the ${B} group`, 'gu'), order: [1, 3, 2] },
      { pattern: new RegExp(String.raw`choose ${B}\. In the ${B} group, choose \*\*More\*\*, then ${B}`, 'gu'), order: [1, 2, 3] },
      { pattern: new RegExp(String.raw`choose \*\*More\*\* in the ${B} group, then ${B}`, 'gu'), order: [0, 1, 2] },
      // THE FOURTH WAY (the owner's D6, 2026-10-15): "In the **Rotate** group, choose **Rotate 90°**", a step after the
      // section was chosen in an earlier one, so it is read against every section. It was the common form and no
      // pattern read it; *More* is the second form's and is left to it.
      { pattern: new RegExp(String.raw`[Ii]n the ${B} group, choose (?!\*\*More\*\*)${B}`, 'gu'), order: [0, 1, 2] },
    ] as const;
    const claims = HELP_ARTICLES.flatMap((article) =>
      sentences.flatMap(({ pattern, order }) =>
        [...markdownOf(article).matchAll(pattern)].map((match) => ({
          article: article.id,
          place: order.map((at) => (at === 0 ? '*' : (match[at] ?? ''))).join(' › '),
        })),
      ),
    );
    // A FLOOR, so a sentence pattern that matched nothing fails here rather than passing on no claims.
    expect(claims.length).toBeGreaterThan(80);
    // AN ELLIPSIS IS NOT A DIFFERENCE IN THE NAME: *Merge…* on the button, *Merge* in a sentence.
    const bare = (place: string): string => place.replaceAll('…', '');
    const known = new Set([...places].flatMap((place) => [bare(place), bare(place).replace(/^[^›]+›/u, '* ›')]));
    const wrong = claims.filter((claim) => !known.has(bare(claim.place))).map((claim) => `${claim.article}: ${claim.place}`);
    expect(wrong, `\n${wrong.join('\n')}\n`).toStrictEqual([]);

    // AND A SECTION AN ARTICLE IS LISTED UNDER holds one of its tools: F1 in that section offers it first, so an
    // article whose tools all moved away would be offered where nothing it teaches is.
    const sections = new Set<string>(SECTION_IDS);
    const misplaced = HELP_ARTICLES.flatMap((article) =>
      article.contexts
        .filter((place) => sections.has(place) && article.commands.length > 0)
        .filter(
          (section) =>
            !article.commands.some((id) =>
              commands?.get(id)?.placements.some((placement) => placement.surface === 'ribbon' && placement.section === section),
            ),
        )
        .map((section) => `${article.id}: ${section}`),
    );
    expect(misplaced, `\n${misplaced.join('\n')}\n`).toStrictEqual([]);
    // CONTROL: the place set is the ribbon's — a real place is in it and the same tool in another section is not.
    expect(known.has('Organize › Combine › Merge')).toBe(true);
    expect(known.has('Protect › Combine › Merge')).toBe(false);
    expect(known.has('* › Combine › Merge')).toBe(true);
  });

  it('a LAYER toggled in its panel reaches the engine and the version it moves reaches the panel', async () => {
    // THE SHELL'S HALF of the Layers pair (LayersPanel.test's is the report). Until 2026-09-27 the panel sent the
    // command itself and dropped the answer: the version main moved to never reached the shell, so the panel did not
    // re-read — the control looked dead — and every range read after it named a version main had left.
    const { client, sent } = answeringClient({
      ...OPEN_DOCUMENT_ANSWERS,
      'document.layers': {
        version: asDocVersion(1),
        layers: [{ index: 7, name: 'Draft stamp', visible: false }],
        next: null,
        truncated: false,
      },
      'document.execute': { version: asDocVersion(2), byteLength: 1024, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 },
    });
    render(<App client={client} settings={freshSettings()} />);
    await withDocumentOpen();
    await openPanel('Layers');
    const box = await screen.findByRole('checkbox', { name: 'Draft stamp' });
    const readsBefore = sent.filter((call) => call.id === 'document.layers').length;
    expect(readsBefore).toBeGreaterThan(0);

    await act(async () => {
      box.click();
      await Promise.resolve();
    });

    await vi.waitFor(() => {
      const executed = sent.filter((call) => call.id === 'document.execute');
      expect(executed).toHaveLength(1);
      expect(executed[0]?.params).toMatchObject({ docId: DOC, command: { kind: 'setLayerVisibility', layer: 7, visible: true } });
      // THE VERSION MOVED IN THE SHELL, which is the only way the panel re-reads — the defect's control: a dropped
      // answer sends the command above and never asks again.
      expect(sent.filter((call) => call.id === 'document.layers').length).toBeGreaterThan(readsBefore);
    });
  });

  it('SHOW ME closes the Help centre and rings the command’s own control in the ribbon', async () => {
    // ADR-0112 Decision 4, end to end in the shell: the article's button answers the command, the command brings the
    // control's section to the front, and the ribbon marks that control — its own button or the More that holds it.
    const { client } = answeringClient(OPEN_DOCUMENT_ANSWERS);
    render(<App client={client} settings={freshSettings()} />);
    await withDocumentOpen();

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F1', bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
    const dialog = await screen.findByRole('dialog', { name: 'Help centre' }, { timeout: 2000 });
    // NOTHING RUNG YET, so the ring below is this case's and not left over.
    expect(document.querySelector('[data-show-me]')).toBeNull();
    const article = dialog.querySelector<HTMLElement>('[data-article="rotate-pages"]');
    if (article === null) throw new Error('the list has no rotate-pages article');
    await act(async () => {
      article.click();
      await Promise.resolve();
    });
    const show = within(dialog).getByRole('group', { name: 'Show me' });
    await act(async () => {
      within(show).getByRole('button', { name: 'Rotate page' }).click();
      await Promise.resolve();
    });

    await vi.waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Help centre' })).toBeNull();
      const rung = document.querySelector('[data-show-me]');
      expect(rung?.getAttribute('data-command') === 'document.rotate-page' || rung?.getAttribute('data-holds')?.split(' ').includes('document.rotate-page')).toBe(true);
    });
  });

  describe('the start screen reports an open that produced no document', () => {
    /** What asked to be scrolled into view, and how. happy-dom implements no `scrollIntoView`, so it is recorded here. */
    const scrolled: { readonly element: Element; readonly options: unknown }[] = [];
    beforeEach(() => {
      scrolled.length = 0;
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
        configurable: true,
        value(this: HTMLElement, options: unknown): void {
          scrolled.push({ element: this, options });
        },
      });
    });
    afterEach(() => {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
    });

    /** A client whose `document.open` answers one outcome. */
    function openAnswering(outcome: unknown): ContractClient {
      return clientOver((id) => {
        if (id === 'document.openSeveral') return Promise.resolve(ok(severalOf(outcome)));
        const answer = OTHER_ANSWERS[id];
        if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
        return Promise.resolve(ok(answer));
      });
    }

    /** Picks a document and settles, returning nothing. */
    async function pick(): Promise<void> {
      await act(async () => {
        screen.getByRole('button', { name: 'Open PDF…' }).click();
        await Promise.resolve();
      });
    }

    it('SAYS SO when the file has gone, where it used to say nothing at all', async () => {
      // The defect this closes: every outcome that was not a document returned
      // silently, so picking a moved file produced no feedback of any kind — a
      // control that appears to do nothing, behind a dispatch that worked.
      render(<App client={openAnswering({ kind: 'absent' })} settings={freshSettings()} />);
      await pick();

      expect(
        screen.getByText('That file could not be opened. It may have been moved, renamed or deleted.'),
      ).toBeDefined();
    });

    /** A client whose Open dialog returns these files, each with the outcome main opened it with. */
    function pickingSeveral(files: readonly { readonly name: string; readonly outcome: unknown }[]): ContractClient {
      return clientOver((id) => {
        if (id === 'document.openSeveral') return Promise.resolve(ok({ opened: files }));
        const answer = (OPEN_DOCUMENT_ANSWERS as Readonly<Record<string, unknown>>)[id] ?? OTHER_ANSWERS[id];
        if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
        return Promise.resolve(ok(answer));
      });
    }

    const OPENED = (name: string, docId: string): { name: string; outcome: unknown } => ({
      name,
      outcome: { kind: 'opened', docId, version: 1, byteLength: 1024, name },
    });

    it('SEVERAL files chosen in the Open dialog each open as their own tab', async () => {
      const files = [
        OPENED('first.pdf', '00000000-0000-4000-8000-000000000001'),
        OPENED('second.pdf', '00000000-0000-4000-8000-000000000002'),
        OPENED('third.pdf', '00000000-0000-4000-8000-000000000003'),
      ];
      render(<App client={pickingSeveral(files)} settings={freshSettings()} />);
      await pick();

      const strip = within(screen.getByRole('navigation', { name: 'Open documents' }));
      for (const { name } of files) expect(strip.getByRole('button', { name: `Close ${name}` })).toBeDefined();
      // CONTROL: nothing was said, because every file opened.
      expect(screen.queryByRole('dialog', { name: 'The document could not be opened' })).toBeNull();
    });

    it('a file of several that does not open is named, and the others still open as tabs', async () => {
      const files = [
        OPENED('first.pdf', '00000000-0000-4000-8000-000000000001'),
        { name: 'gone.pdf', outcome: { kind: 'absent' } },
        { name: 'locked.pdf', outcome: { kind: 'busy' } },
        OPENED('last.pdf', '00000000-0000-4000-8000-000000000004'),
      ];
      render(<App client={pickingSeveral(files)} settings={freshSettings()} />);
      await pick();

      // `hidden`: the dialog over the strip is modal, so the page behind it is out of the accessibility tree.
      const strip = within(screen.getByRole('navigation', { name: 'Open documents', hidden: true }));
      expect(strip.getByRole('button', { name: 'Close first.pdf', hidden: true })).toBeDefined();
      // THE FILE AFTER THE FAILURES opened: a list that ended at the first one never reaches it.
      expect(strip.getByRole('button', { name: 'Close last.pdf', hidden: true })).toBeDefined();
      // EVERY FAILURE IS SAID, each with its own file and its own sentence — not only the last one.
      const dialog = await screen.findByRole('dialog', { name: 'The document could not be opened' });
      expect(within(dialog).getByText('gone.pdf')).toBeDefined();
      expect(
        within(dialog).getByText('That file could not be opened. It may have been moved, renamed or deleted.'),
      ).toBeDefined();
      expect(within(dialog).getByText('locked.pdf')).toBeDefined();
      expect(
        within(dialog).getByText(
          'That file is open in another program that does not let others read it. Close it there, then open it again.',
        ),
      ).toBeDefined();
      // AND THE FILES THAT OPENED ARE NOT LISTED AS PROBLEMS.
      expect(within(dialog).queryByText('first.pdf')).toBeNull();
    });

    it('says something DIFFERENT when there is no room, because the answer is different', async () => {
      // Two outcomes, two next actions: one is *find the file*, the other is
      // *free disk space* — the only time `at-capacity` is answered is a full disk
      // (ADR-0165), which closing a document held in memory would not help
      // (QQQQQQQ-13). One message for both would help with neither.
      render(
        <App
          client={openAnswering({ kind: 'at-capacity', wouldHold: 4096, ceiling: 2048 })}
          settings={freshSettings()}
        />,
      );
      await pick();

      expect(
        screen.getByText('There isn’t enough free disk space to open that document. Free some space on this computer, then try again.'),
      ).toBeDefined();
    });

    it('SAYS WHICH when the file is there and its read was refused (cloud-4 7a)', async () => {
      // The defect this closes: a file another program held open answered EBUSY, which the
      // service threw, which reached here as a failure and was settled as nothing at all.
      const busy = render(<App client={openAnswering({ kind: 'busy' })} settings={freshSettings()} />);
      await pick();
      expect(
        screen.getByText(
          'That file is open in another program that does not let others read it. Close it there, then open it again.',
        ),
      ).toBeDefined();
      // AND BROUGHT INTO VIEW, centred: in a short window the line is below the fold, under the footer. What is scrolled
      // to is the whole problem — the file's name and what happened to it — and not the sentence inside it.
      expect(scrolled).toStrictEqual([{ element: document.querySelector('.m-start-problem'), options: { block: 'center' } }]);
      busy.unmount();

      render(<App client={openAnswering({ kind: 'denied' })} settings={freshSettings()} />);
      await pick();
      expect(
        screen.getByText('You do not have permission to read that file. Ask its owner for access, or open a copy you can read.'),
      ).toBeDefined();
    });

    it('CONTROL: a line already in view is NOT scrolled to, so the screen does not jump under the person', async () => {
      const seen = vi.spyOn(document, 'elementFromPoint').mockImplementation(() => document.querySelector('.m-start-problem'));
      render(<App client={openAnswering({ kind: 'busy' })} settings={freshSettings()} />);
      await pick();

      expect(document.querySelector('.m-start-problem')).not.toBeNull();
      expect(seen).toHaveBeenCalled();
      expect(scrolled).toStrictEqual([]);
      seen.mockRestore();
    });

    it('SAYS SO when main answered the open with a failure, where it used to say nothing', async () => {
      const client = clientOver((id) => {
        if (id === 'document.openSeveral') return Promise.resolve(err({ code: 'internal' as const, incident: 'incident-1' }));
        const answer = OTHER_ANSWERS[id];
        if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
        return Promise.resolve(ok(answer));
      });
      render(<App client={client} settings={freshSettings()} />);
      await pick();

      expect(
        screen.getByText('That file could not be opened. Try again, and if it happens again, restart Monstera.'),
      ).toBeDefined();
    });

    /** A client whose `document.open` answers each outcome in turn, and a document's answers otherwise. */
    function openAnsweringInTurn(outcomes: readonly unknown[]): ContractClient {
      let asked = 0;
      return clientOver((id) => {
        if (id === 'document.openSeveral') return Promise.resolve(ok(severalOf(outcomes[asked++])));
        const answer = (OPEN_DOCUMENT_ANSWERS as Readonly<Record<string, unknown>>)[id] ?? OTHER_ANSWERS[id];
        if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
        return Promise.resolve(ok(answer));
      });
    }

    it('says it in a DIALOG when a document is on screen, because the start screen’s line is not', async () => {
      // The start screen is the only place the line is drawn, so an open from File with a document in
      // front settled into a state nobody could see — the same silence, one surface along.
      const { container } = render(
        <App client={openAnsweringInTurn([OPEN_DOCUMENT_ANSWERS['document.open'], { kind: 'busy' }])} settings={freshSettings()} />,
      );
      await withDocumentOpen();
      expect(container.querySelector('.m-start-area')).toBeNull();

      await pressMenuItem('File', 'Open PDF…');
      const dialog = await screen.findByRole('dialog', { name: 'The document could not be opened' });
      expect(
        within(dialog).getByText(
          'That file is open in another program that does not let others read it. Close it there, then open it again.',
        ),
      ).toBeDefined();

      // SAID ONCE: the start screen, reached later, does not say it again.
      await act(async () => {
        within(dialog).getByRole('button', { name: 'OK' }).click();
        await Promise.resolve();
      });
      await pressMenuItem('File', 'Start screen');
      expect(container.querySelector('.m-start-area')).not.toBeNull();
      expect(container.querySelector('.m-start-problem')).toBeNull();
    });

    it('CONTROL: with no document on screen the same problem is the start screen’s line, and no dialog opens', async () => {
      const { container } = render(<App client={openAnswering({ kind: 'busy' })} settings={freshSettings()} />);
      await pick();

      expect(container.querySelector('.m-start-problem')).not.toBeNull();
      expect(screen.queryByRole('dialog', { name: 'The document could not be opened' })).toBeNull();
    });

    it('a document opened AFTER a problem clears it, so the start screen never shows a sentence about an old open', async () => {
      const { container } = render(
        <App client={openAnsweringInTurn([{ kind: 'absent' }, OPEN_DOCUMENT_ANSWERS['document.open']])} settings={freshSettings()} />,
      );
      await pick();
      expect(container.querySelector('.m-start-problem')).not.toBeNull();

      await withDocumentOpen();
      await pressMenuItem('File', 'Start screen');
      expect(container.querySelector('.m-start-area')).not.toBeNull();
      expect(container.querySelector('.m-start-problem')).toBeNull();
    });

    it('CONTROL: a cancelled pick says nothing', async () => {
      // A person changing their mind is not an error, and a screen that
      // reported one would train the reader to ignore the region entirely.
      const { container } = render(
        <App client={openAnswering({ kind: 'cancelled' })} settings={freshSettings()} />,
      );
      await pick();

      expect(container.querySelector('.m-start-problem')).toBeNull();
    });

    it('is announced ASSERTIVELY, because nothing else answers the reader', async () => {
      // `role="alert"` rather than the status bar's polite region: this appears
      // in response to something they just did, and a polite region would queue
      // behind whatever a screen reader was already saying.
      const { container } = render(
        <App client={openAnswering({ kind: 'absent' })} settings={freshSettings()} />,
      );
      await pick();

      expect(container.querySelector('.m-start-problem')?.getAttribute('role')).toBe('alert');
    });
  });

  describe('a dropped file (ADR-0099)', () => {
    /** A drop as Chromium delivers one: the window entered, then the drop, both listing `Files`. */
    async function dropOn(files: readonly File[]): Promise<void> {
      for (const type of ['dragenter', 'drop']) {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], files, dropEffect: 'none' } });
        await act(async () => {
          window.dispatchEvent(event);
          await Promise.resolve();
        });
      }
      await act(async () => {
        await Promise.resolve();
      });
    }

    const FIRST = new File(['%PDF-1.7'], 'first.pdf');
    const SECOND = new File(['%PDF-1.7'], 'second.pdf');

    it('hands EACH dropped file to the preload in the drop’s order, and each opens as a tab', async () => {
      const handed: File[] = [];
      const names = new Map([
        [FIRST, 'first.pdf'],
        [SECOND, 'second.pdf'],
      ]);
      const dropOpener: DropOpener = (file) => {
        handed.push(file);
        const docId = asDocId(`00000000-0000-4000-8000-00000000000${String(handed.length)}`);
        return Promise.resolve(
          ok({ kind: 'opened' as const, docId, version: asDocVersion(1), byteLength: 1024, name: names.get(file) ?? '' }),
        );
      };
      const { client } = answeringClient({ ...OPEN_DOCUMENT_ANSWERS });
      render(<App client={client} settings={freshSettings()} dropOpener={dropOpener} />);

      await dropOn([FIRST, SECOND]);

      // THE FILE OBJECTS THEMSELVES, in order — the page hands over what the drop gave it and nothing it made.
      expect(handed).toStrictEqual([FIRST, SECOND]);
      // A TAB EACH, found by the close control the strip gives every open document.
      const strip = within(screen.getByRole('navigation', { name: 'Open documents' }));
      expect(strip.getByRole('button', { name: 'Close first.pdf' })).toBeDefined();
      expect(strip.getByRole('button', { name: 'Close second.pdf' })).toBeDefined();
    });

    it('a dropped file that does not open is reported BY NAME and does not stop the files after it', async () => {
      const THIRD = new File(['%PDF-1.7'], 'third.pdf');
      let opening = 0;
      const dropOpener: DropOpener = (file) => {
        opening += 1;
        // THE MIDDLE ONE IS GONE.
        if (file === SECOND) return Promise.resolve(ok({ kind: 'absent' as const }));
        const docId = asDocId(`00000000-0000-4000-8000-00000000000${String(opening)}`);
        return Promise.resolve(ok({ kind: 'opened' as const, docId, version: asDocVersion(1), byteLength: 1024, name: file.name }));
      };
      const { client } = answeringClient({ ...OPEN_DOCUMENT_ANSWERS });
      render(<App client={client} settings={freshSettings()} dropOpener={dropOpener} />);

      await dropOn([FIRST, SECOND, THIRD]);

      // THE THIRD OPENED, which a drop that ended at the failure never reaches.
      expect(opening).toBe(3);
      const strip = within(screen.getByRole('navigation', { name: 'Open documents', hidden: true }));
      expect(strip.getByRole('button', { name: 'Close first.pdf', hidden: true })).toBeDefined();
      expect(strip.getByRole('button', { name: 'Close third.pdf', hidden: true })).toBeDefined();
      // AND THE ONE THAT FAILED IS NAMED, in the dialog over the documents that did open.
      const dialog = await screen.findByRole('dialog', { name: 'The document could not be opened' });
      expect(within(dialog).getByText('second.pdf')).toBeDefined();
      expect(within(dialog).queryByText('first.pdf')).toBeNull();
      expect(within(dialog).getByRole('list')).toBeDefined();
    });

    it('SAYS SO when the dropped item is not a file on this computer', async () => {
      const dropOpener: DropOpener = () => Promise.resolve(ok({ kind: 'no-path' as const }));
      const { client } = answeringClient({ ...OPEN_DOCUMENT_ANSWERS });
      render(<App client={client} settings={freshSettings()} dropOpener={dropOpener} />);

      await dropOn([FIRST]);

      expect(
        screen.getByText(
          'That is not a file on this computer, so it cannot be opened. Drop a PDF from File Explorer instead.',
        ),
      ).toBeDefined();
    });

    it('CONTROL: with no preload behind it, the window is not a drop target at all', () => {
      /** A file drag entering the window, and whether the drop target answered it. */
      function enter(): Event {
        const event = new Event('dragover', { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], files: [], dropEffect: 'none' } });
        act(() => {
          window.dispatchEvent(event);
        });
        return event;
      }
      const { client } = answeringClient({ ...OPEN_DOCUMENT_ANSWERS });

      // WITH an opener the drag is accepted, which is what makes the case below mean something.
      const accepting = render(<App client={client} settings={freshSettings()} dropOpener={() => Promise.reject(new Error('unused'))} />);
      expect(enter().defaultPrevented).toBe(true);
      accepting.unmount();

      // WITHOUT one it is not: Chromium's default stands, and nothing looks like it took the file.
      render(<App client={client} settings={freshSettings()} />);
      expect(enter().defaultPrevented).toBe(false);
    });
  });

  describe('the split view', () => {
    /** Opens a document and returns the settings store driving the surface. */
    async function withDocument(): Promise<{ readonly settings: SettingsStore }> {
      const { client } = answeringClient({ ...OPEN_DOCUMENT_ANSWERS });
      const settings = freshSettings();
      render(<App client={client} settings={settings} />);
      await withDocumentOpen();
      return { settings };
    }

    it('shows ONE viewport by default, and TWO once the setting is on', async () => {
      const { settings } = await withDocument();

      expect(document.querySelectorAll('.m-page-list')).toHaveLength(1);

      await act(async () => {
        settings.set(SPLIT_VIEW_SETTING.id, true);
        await Promise.resolve();
      });

      // TWO SCROLLERS, over one document. The count is the observation because
      // a second pane that failed to mount and a setting that was not read
      // produce the same screen.
      expect(document.querySelectorAll('.m-page-list')).toHaveLength(2);
    });

    it('names both viewports, and names them APART', async () => {
      // Two scrollable regions under one name are two a screen-reader user cannot tell apart, which is the whole of
      // what the split is for. *Corrected 2026-09-26:* the first was left unnamed while the scroller could not take the
      // focus; it is a focusable region now (the menu bar's rendered case found a plain page could not be scrolled from
      // the keyboard), and a focusable region carries a name.
      const { settings } = await withDocument();
      const single = [...document.querySelectorAll('.m-page-list')].map((pane) => pane.getAttribute('aria-label'));
      expect(single).toStrictEqual(['Document pages']);
      await act(async () => {
        settings.set(SPLIT_VIEW_SETTING.id, true);
        await Promise.resolve();
      });

      const panes = [...document.querySelectorAll('.m-page-list')];
      expect(panes.map((pane) => pane.getAttribute('aria-label'))).toStrictEqual([
        'Document pages',
        'Second view of this document',
      ]);
    });

    it('THE CONTROL DISPATCHES, and the setting is what it writes', async () => {
      // The UI half of the wired pair. The other half is the setting itself: a
      // registered definition with a schema and a fallback, which
      // `settings.test.ts` covers, and the surface above, which renders it.
      const { settings } = await withDocument();

      await pressCommand('Split view');

      expect(settings.get(SPLIT_VIEW_SETTING.id)).toBe(true);
      expect(document.querySelectorAll('.m-page-list')).toHaveLength(2);
    });

    it('the header CLOSES it by writing the same setting, and the second half goes with it', async () => {
      const { settings } = await withDocument();
      await act(async () => {
        settings.set(SPLIT_VIEW_SETTING.id, true);
        await Promise.resolve();
      });
      expect(document.querySelector('[data-split-view]')).not.toBeNull();

      await act(async () => {
        screen.getByRole('button', { name: 'Close split view' }).click();
        await Promise.resolve();
      });

      expect(settings.get(SPLIT_VIEW_SETTING.id)).toBe(false);
      expect(document.querySelector('[data-split-view]')).toBeNull();
      expect(document.querySelectorAll('.m-page-list')).toHaveLength(1);
    });

    it('opens NO SECOND PARSER — both panes render through the same view', async () => {
      // The property the feature rests on. A pane that opened its own view
      // would parse the document twice, start a second worker and hold a second
      // copy of every page it drew — invisible on screen and doubled in memory.
      //
      // Read as the number of RANGE READS: a second parser fetches the
      // document's tail to find its trailer, so a second view is a second burst
      // of `document.readRange`. Under happy-dom no parse completes, so what
      // this asserts is that the split adds no new reads at all.
      const { client, sent } = answeringClient({ ...OPEN_DOCUMENT_ANSWERS });
      const settings = freshSettings();
      render(<App client={client} settings={settings} />);
      await withDocumentOpen();
      const before = sent.filter((call) => call.id === 'document.readRange').length;

      await act(async () => {
        settings.set(SPLIT_VIEW_SETTING.id, true);
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(sent.filter((call) => call.id === 'document.readRange')).toHaveLength(before);
      // AND THE SECOND PANE IS REALLY THERE, so the case is not passing because
      // nothing was added at all.
      expect(document.querySelectorAll('.m-page-list')).toHaveLength(2);
    });

    describe('FOCUS FOLLOWS THE PANE — navigation goes to the pane the reader pressed in', () => {
      /**
       * The two halves' page boxes after *Next page*, as a person reads them. The observable is the HEADER, which
       * names each half's page: a half shows one page (the owner's split design), so a request to it changes the page
       * on show rather than scrolling, and the box beside it is where that is visible.
       */
      async function boxesAfter(
        command: 'Next page' | 'Previous page',
        press: 0 | 1 | null,
      ): Promise<readonly string[]> {
        const { settings } = await withDocument();
        await act(async () => {
          settings.set(SPLIT_VIEW_SETTING.id, true);
          await Promise.resolve();
        });
        const panes = [...document.querySelectorAll('.m-page-list')];
        expect(panes).toHaveLength(2);
        const pressed = press === null ? undefined : panes[press];
        if (pressed !== undefined) {
          await act(async () => {
            fireEvent.pointerDown(pressed);
            await Promise.resolve();
          });
        }
        await pressCommand(command);
        return ['left', 'right'].map(
          (side) => document.querySelector<HTMLInputElement>(`[data-split-page="${side}"]`)?.value ?? '',
        );
      }

      // THE SPLIT OPENS on the reader's page at the left and the next at the right: 1 and 2 of this two-page fixture.
      // The second pane's case goes BACK, because its half opens on the last page; the first pane's goes forward.
      // Each still separates: routed to the wrong pane, either command has nowhere to go and both boxes stay 1 and 2.
      it('a press in the SECOND pane sends the page there, and only there', async () => {
        expect(await boxesAfter('Previous page', 1)).toStrictEqual(['1', '1']);
        // ONLY THERE, which the case above cannot see: a Previous sent to BOTH halves also reads 1 and 1, because the
        // left half opens on the first page and has nowhere to go. A Next is the direction only the LEFT half can take
        // here, so a broadcast moves it to 2 while the right half, already at the last page, stays. Measured: with both
        // halves taking the request this reads 2 and 2. The mirror for the first pane cannot be built on two pages,
        // because its Previous is disabled on page 1 and sends nothing at all.
        cleanup();
        expect(await boxesAfter('Next page', 1)).toStrictEqual(['1', '2']);
      });

      it('CONTROL: with no press, and after a press in the first, it goes to the first pane', async () => {
        // The first pane is the reporter until the reader chooses otherwise — the state a split
        // opens in. Without this pair, a build that always routed to the second pane would pass.
        expect(await boxesAfter('Next page', null)).toStrictEqual(['2', '2']);
        cleanup();
        expect(await boxesAfter('Next page', 0)).toStrictEqual(['2', '2']);
      });
    });
  });

  describe('the recent list', () => {
    /** A client answering `document.recent` with what a case wants. */
    function withRecent(
      recent: unknown,
      /** A channel answered by the case instead — a refusal or a rejection the defaults never give. */
      answeredBy: Readonly<Record<string, () => Promise<unknown>>> = {},
    ): { readonly client: ContractClient; readonly sent: Sent[] } {
      const sent: Sent[] = [];
      // MAIN'S LIST, which a clear empties as main's store does — so a view that reads it again after a clear sees what
      // main would answer, and a view that did not read again still shows the old cards.
      let held = recent;
      const client = clientOver((id, params) => {
        sent.push({ id, params });
        const own = answeredBy[id];
        if (own !== undefined) return own();
        if (id === 'document.recent') return Promise.resolve(ok(held));
        if (id === 'document.clearRecent') {
          const before = held as { readonly entries: readonly unknown[] };
          held = { ...before, entries: [] };
          return Promise.resolve(ok({ cleared: before.entries.length }));
        }
        if (id === 'document.openRecent') {
          return Promise.resolve(
            ok({
              kind: 'opened' as const,
              docId: DOC,
              version: asDocVersion(1),
              byteLength: 1024,
              name: 'annual.pdf',
            }),
          );
        }
        const answer = (OPEN_DOCUMENT_ANSWERS as Record<string, unknown>)[id] ?? OTHER_ANSWERS[id];
        if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
        return Promise.resolve(ok(answer));
      });
      return { client, sent };
    }

    /** A listed entry as `document.recent` answers one, with no place or time — what these cases are not about. */
    function row(
      handle: string,
      name: string,
      availability: 'available' | 'unavailable' | 'checking' = 'available',
    ): { handle: string; name: string; location: unknown; openedAt: null; availability: string } {
      return { handle, name, location: { within: null, folder: null }, openedAt: null, availability };
    }

    it('a card shows the picture main kept, asked for by the list’s handle, and the placeholder otherwise', async () => {
      const sent: Sent[] = [];
      const client = clientOver((id, params) => {
        sent.push({ id, params });
        if (id === 'document.recent') {
          return Promise.resolve(
            ok({ entries: [row('handle-a', 'annual.pdf'), row('handle-b', 'notes.pdf')], lastExitClean: true, lastSession: [] }),
          );
        }
        if (id === 'document.recentPreview') {
          const { handle } = params as { handle: string };
          return Promise.resolve(
            ok(handle === 'handle-a' ? { kind: 'picture', jpeg: Uint8Array.of(0xff, 0xd8) } : { kind: 'none' }),
          );
        }
        return Promise.resolve(ok(OTHER_ANSWERS[id] ?? (OPEN_DOCUMENT_ANSWERS as Record<string, unknown>)[id]));
      });
      const created: Blob[] = [];
      const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
        created.push(blob as Blob);
        return `blob:picture-${String(created.length)}`;
      });
      render(<App client={client} settings={freshSettings()} />);
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      // ASKED BY HANDLE, once per card: the page names the file by the capability it was given, nothing else.
      expect(sent.filter((call) => call.id === 'document.recentPreview').map((call) => call.params)).toStrictEqual([
        { handle: 'handle-a' },
        { handle: 'handle-b' },
      ]);
      const first = screen.getByRole('button', { name: 'annual.pdf' });
      expect(first.querySelector('img')?.getAttribute('src')).toBe('blob:picture-1');
      expect(created[0]?.type).toBe('image/jpeg');
      // THE OTHER CARD HAS NONE, and shows the page's shape with its type rather than an empty box.
      const second = screen.getByRole('button', { name: 'notes.pdf' });
      expect(second.querySelector('img')).toBeNull();
      expect(second.querySelector('.m-recent-item__picture--none')?.textContent).toBe('PDF');
      createObjectURL.mockRestore();
    });

    it('*Clear recent files* asks main to empty it, and the cards go only when main has', async () => {
      const { client, sent } = withRecent({
        entries: [row('handle-a', 'annual.pdf')],
        lastExitClean: true,
        lastSession: [],
      });
      render(<App client={client} settings={freshSettings()} />);
      await act(async () => {
        await Promise.resolve();
      });

      await act(async () => {
        screen.getByRole('button', { name: 'Clear recent files' }).click();
        await Promise.resolve();
      });

      expect(sent.some((call) => call.id === 'document.clearRecent')).toBe(true);
      expect(screen.queryByRole('button', { name: 'annual.pdf' })).toBeNull();
    });

    it('*Clear recent files* that main REFUSED, or that never arrived, leaves every card where it was', async () => {
      // The other half of *only when main has*: the case above cannot tell a list cleared on main's answer from
      // one cleared on the press, since main answers yes there. Each failure shape is its own mount.
      for (const failing of [
        // WITH ITS INCIDENT, which `failureSchema` requires of `internal`: without one the envelope is malformed,
        // the client throws, and this would be a second rejection rather than a refusal.
        () => Promise.resolve(err({ code: 'internal' as const, incident: 'incident-1' })),
        () => Promise.reject(new Error('the bridge is gone')),
      ]) {
        const { client, sent } = withRecent(
          { entries: [row('handle-a', 'annual.pdf')], lastExitClean: true, lastSession: [] },
          { 'document.clearRecent': failing },
        );
        const { unmount } = render(<App client={client} settings={freshSettings()} />);
        await act(async () => {
          await Promise.resolve();
        });

        await act(async () => {
          screen.getByRole('button', { name: 'Clear recent files' }).click();
          // A WHOLE TASK, not one microtask: the answer's handler runs a few promise hops after the press, and
          // a card still on screen one hop in is what every version shows, including one that clears on refusal.
          await new Promise((settle) => setTimeout(settle, 0));
        });

        expect(sent.some((call) => call.id === 'document.clearRecent')).toBe(true);
        expect(screen.getByRole('button', { name: /annual\.pdf/u })).toBeTruthy();
        unmount();
      }
    });

    it('the start screen shows the FIRST FOUR of the list main keeps, and File › Recent holds the rest (the owner, 2026-10-02)', async () => {
      // SIX SENT, more than four: a screen showing what it is sent draws six. Main keeps ten (`recentFiles.test.ts`);
      // four is this view's own number, `START_SCREEN_RECENT`.
      const names = ['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf', 'e.pdf', 'f.pdf'];
      const { client } = withRecent({
        entries: names.map((name, at) => row(`handle-${String(at)}`, name)),
        lastExitClean: true,
        lastSession: [],
      });
      render(<App client={client} settings={freshSettings()} />);
      await act(async () => {
        await Promise.resolve();
      });
      expect(START_SCREEN_RECENT).toBe(4);
      expect([...document.querySelectorAll('.m-recent-list > li')].map((card) => card.textContent)).toStrictEqual([
        'PDFa.pdf',
        'PDFb.pdf',
        'PDFc.pdf',
        'PDFd.pdf',
      ]);
      expect(screen.queryByRole('button', { name: 'e.pdf' })).toBeNull();
      expect(screen.queryByRole('button', { name: /^Show (all|fewer)/u })).toBeNull();
    });

    it('a card is NAMED by the file and DESCRIBED by when and where it was opened (ADR-0100)', async () => {
      const { client } = withRecent({
        entries: [
          {
            handle: 'handle-a',
            name: 'annual.pdf',
            location: { within: 'documents', folder: 'Leases' },
            openedAt: new Date().toISOString(),
            availability: 'available',
          },
        ],
        lastExitClean: true,
        lastSession: [],
      });
      render(<App client={client} settings={freshSettings()} />);
      await act(async () => {
        await Promise.resolve();
      });

      // BY ITS NAME ALONE: read from content, the name would be the file and the line run together.
      const card = screen.getByRole('button', { name: 'annual.pdf' });
      const described = document.getElementById(card.getAttribute('aria-describedby') ?? '');
      expect(described?.textContent).toBe('Today · Documents › Leases');
    });

    it('OPENS BY THE HANDLE the list carried, and no path is anywhere in reach', async () => {
      // The renderer names a file here, which nothing else in this build does —
      // and what makes it safe is that the value is a capability main minted,
      // not a path. A row that sent a name, or an index, would be a renderer
      // choosing a file.
      const { client, sent } = withRecent({
        entries: [row('handle-a', 'annual.pdf'), row('handle-b', 'notes.pdf')],
        lastExitClean: true,
        lastSession: [],
      });
      render(<App client={client} settings={freshSettings()} />);
      await act(async () => {
        await Promise.resolve();
      });

      await act(async () => {
        screen.getByRole('button', { name: 'notes.pdf' }).click();
        await Promise.resolve();
      });

      // THE SECOND ROW'S HANDLE, so a surface that always sent the first one
      // fails — which is the shape a list built from an index rather than from
      // the row's own datum produces.
      expect(sent.filter((call) => call.id === 'document.openRecent')).toStrictEqual([
        { id: 'document.openRecent', params: { handle: 'handle-b' } },
      ]);
    });

    it('shows an EMPTY list as empty rather than as nothing', async () => {
      const { client } = withRecent({ entries: [], lastExitClean: true, lastSession: [] });
      render(<App client={client} settings={freshSettings()} />);
      await act(async () => {
        await Promise.resolve();
      });

      expect(screen.getByText('Nothing opened yet.')).toBeDefined();
    });

    it('OFFERS TO REOPEN EVERY DOCUMENT the recorded session held', async () => {
      // The crash-recovery clause, and its subject changed with tabs. Both
      // halves still have to be true — a previous run that did not reach its
      // shutdown, and something to reopen — but the second half is now main's
      // RECORD of what was on screen rather than the head of the recent list.
      //
      // THE FIXTURE MAKES THOSE TWO DISAGREE, which is the whole case: the
      // session holds two documents and NEITHER is the newest recent entry. A
      // surface still inferring the offer from `entries[0]` would offer
      // `annual.pdf`, which is not in the session at all.
      const { client, sent } = withRecent({
        entries: [row('handle-a', 'annual.pdf')],
        lastExitClean: false,
        lastSession: [
          { handle: 'handle-b', name: 'draft.pdf', availability: 'available' },
          { handle: 'handle-c', name: 'notes.pdf', availability: 'available' },
        ],
      });
      render(<App client={client} settings={freshSettings()} />);
      await act(async () => {
        await Promise.resolve();
      });

      // A CARD: its heading and its lead-in, not one loose sentence.
      expect(screen.getByRole('heading', { name: 'Monstera closed unexpectedly' })).toBeDefined();
      expect(screen.getByText('These documents were open:')).toBeDefined();
      // BOTH, named. One control per document, each carrying the file it
      // reopens — a column of buttons all called "Reopen" is a column a
      // screen-reader user cannot tell apart.
      expect(screen.getByRole('button', { name: 'Reopen draft.pdf' })).toBeDefined();
      expect(screen.getByRole('button', { name: 'Reopen notes.pdf' })).toBeDefined();
      expect(screen.queryByRole('button', { name: 'Reopen annual.pdf' })).toBeNull();

      await act(async () => {
        screen.getByRole('button', { name: 'Reopen notes.pdf' }).click();
        await Promise.resolve();
      });

      expect(sent.filter((call) => call.id === 'document.openRecent')).toStrictEqual([
        { id: 'document.openRecent', params: { handle: 'handle-c' } },
      ]);
    });

    it('Reopen all opens every available document in order, and Dismiss closes the card and asks nothing', async () => {
      const { client, sent } = withRecent({
        entries: [row('handle-a', 'annual.pdf')],
        lastExitClean: false,
        lastSession: [
          { handle: 'handle-b', name: 'draft.pdf', availability: 'available' },
          { handle: 'handle-c', name: 'notes.pdf', availability: 'available' },
          // GONE, and so not part of *all*: a file that cannot open is not asked to.
          { handle: 'handle-x', name: 'gone.pdf', availability: 'unavailable' },
        ],
      });
      render(<App client={client} settings={freshSettings()} />);
      await act(async () => {
        await Promise.resolve();
      });

      await act(async () => {
        screen.getByRole('button', { name: 'Reopen all' }).click();
        await Promise.resolve();
      });
      await act(async () => {
        await Promise.resolve();
      });
      expect(sent.filter((call) => call.id === 'document.openRecent').map((call) => call.params)).toStrictEqual([
        { handle: 'handle-b' },
        { handle: 'handle-c' },
      ]);
    });

    it('Dismiss puts the card away and asks main for nothing, and the list under it stays', async () => {
      const { client, sent } = withRecent({
        entries: [row('handle-a', 'annual.pdf')],
        lastExitClean: false,
        lastSession: [
          { handle: 'handle-b', name: 'draft.pdf', availability: 'available' },
          { handle: 'handle-c', name: 'notes.pdf', availability: 'available' },
        ],
      });
      render(<App client={client} settings={freshSettings()} />);
      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.getByRole('heading', { name: 'Monstera closed unexpectedly' })).toBeDefined();

      await act(async () => {
        screen.getByRole('button', { name: 'Dismiss' }).click();
        await Promise.resolve();
      });
      expect(screen.queryByRole('heading', { name: 'Monstera closed unexpectedly' })).toBeNull();
      expect(sent.filter((call) => call.id === 'document.openRecent')).toStrictEqual([]);
      // THE RECENT LIST IS NOT THE OFFER: it is still there.
      expect(screen.getByRole('button', { name: /annual\.pdf/u })).toBeDefined();
    });

    it('CONTROL: with ONE document to reopen there is no Reopen all, only its own Reopen and Dismiss', async () => {
      const { client } = withRecent({
        entries: [row('handle-a', 'annual.pdf')],
        lastExitClean: false,
        lastSession: [{ handle: 'handle-b', name: 'draft.pdf', availability: 'available' }],
      });
      render(<App client={client} settings={freshSettings()} />);
      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.queryByRole('button', { name: 'Reopen all' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Reopen draft.pdf' })).toBeDefined();
      expect(screen.getByRole('button', { name: 'Dismiss' })).toBeDefined();
    });

    it('the offer SKIPS a document that has gone, and shows one still being looked for as such (7c)', async () => {
      const { client } = withRecent({
        entries: [row('handle-a', 'annual.pdf')],
        lastExitClean: false,
        lastSession: [
          { handle: 'handle-b', name: 'draft.pdf', availability: 'unavailable' },
          { handle: 'handle-c', name: 'notes.pdf', availability: 'available' },
          { handle: 'handle-d', name: 'survey.pdf', availability: 'checking' },
        ],
      });
      render(<App client={client} settings={freshSettings()} />);
      await act(async () => {
        await Promise.resolve();
      });

      expect(screen.getByText('These documents were open:')).toBeDefined();
      expect(screen.queryByRole('button', { name: 'Reopen draft.pdf' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Reopen notes.pdf' })).toBeDefined();
      // NOT YET OFFERED, and saying why: a file on a slow drive is neither offered nor dropped until main answers.
      expect(screen.getByRole('button', { name: 'Looking for survey.pdf…' }).hasAttribute('disabled')).toBe(true);
    });

    it('when EVERY document that was open has gone, the offer says so and offers no button that cannot work (7c)', async () => {
      const { client } = withRecent({
        entries: [row('handle-a', 'annual.pdf')],
        lastExitClean: false,
        lastSession: [
          { handle: 'handle-b', name: 'draft.pdf', availability: 'unavailable' },
          { handle: 'handle-c', name: 'notes.pdf', availability: 'unavailable' },
        ],
      });
      render(<App client={client} settings={freshSettings()} />);
      await act(async () => {
        await Promise.resolve();
      });

      expect(screen.getByRole('heading', { name: 'Monstera closed unexpectedly' })).toBeDefined();
      expect(
        screen.getByText('The documents that were open are no longer where they were, so there is nothing to reopen.'),
      ).toBeDefined();
      expect(screen.queryByText('These documents were open:')).toBeNull();
      expect(screen.queryByRole('button', { name: /^Reopen / })).toBeNull();
      // NOTHING THAT CANNOT WORK, but the card can still be put away.
      expect(screen.queryByRole('button', { name: 'Reopen all' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Dismiss' })).toBeDefined();
    });

    it('a card STILL BEING LOOKED FOR says so, opens nothing, and the list is asked again until it resolves (7d)', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        let answers = 0;
        // THE FILE'S DEFAULTS for every other channel, and the list answered by the case: checking, then there.
        const { client, sent } = withRecent(
          { entries: [], lastExitClean: true, lastSession: [] },
          {
            'document.recent': () => {
              answers += 1;
              return Promise.resolve(
                ok({
                  entries: [row('handle-n', 'network.pdf', answers === 1 ? 'checking' : 'available')],
                  lastExitClean: true,
                  lastSession: [],
                }),
              );
            },
          },
        );
        render(<App client={client} settings={freshSettings()} />);
        await act(async () => {
          await Promise.resolve();
        });

        const card = screen.getByRole('button', { name: 'network.pdf' });
        expect(card.getAttribute('aria-disabled')).toBe('true');
        expect(screen.getByText('Checking…')).toBeDefined();
        await act(async () => {
          card.click();
          await Promise.resolve();
        });
        expect(sent.filter((call) => call.id === 'document.openRecent')).toStrictEqual([]);

        // ASKED AGAIN after the recheck interval, and now it opens.
        await act(async () => {
          await vi.advanceTimersByTimeAsync(RECENT_RECHECK_MS);
        });
        expect(answers).toBe(2);
        expect(screen.getByRole('button', { name: 'network.pdf' }).getAttribute('aria-disabled')).toBeNull();
        expect(screen.queryByText('Checking…')).toBeNull();

        // AND THEN IT STOPS ASKING: nothing is checking any more.
        await act(async () => {
          await vi.advanceTimersByTimeAsync(RECENT_RECHECK_MS * 3);
        });
        expect(answers).toBe(2);
      } finally {
        vi.useRealTimers();
      }
    });

    it('CONTROL: an unclean run with NOTHING RECORDED offers nothing', async () => {
      // A run that died before opening anything. Without this case, the offer
      // could be driven by `lastExitClean` alone — and a reader who launched
      // the application and lost it would be shown a recovery prompt with no
      // rows under it, which reads as a defect rather than as *nothing to
      // recover*.
      const { client } = withRecent({
        entries: [row('handle-a', 'annual.pdf')],
        lastExitClean: false,
        lastSession: [],
      });
      render(<App client={client} settings={freshSettings()} />);
      await act(async () => {
        await Promise.resolve();
      });

      expect(
        screen.queryByText('Monstera closed unexpectedly. These documents were open:'),
      ).toBeNull();
      expect(screen.getByRole('button', { name: 'annual.pdf' })).toBeDefined();
    });

    it('CONTROL: a clean previous run offers nothing, on the same list', async () => {
      // Without this, the case above passes for a surface that offers recovery
      // on every launch — which is the version a reader would learn to dismiss.
      // A SESSION IS SUPPLIED HERE, which is what makes this a control over
      // `lastExitClean` rather than over emptiness — and since 2026-09-28 it is
      // exactly what main produces after a clean close, which KEEPS the session
      // for `viewing.restore-session`. So this is now the ordinary clean start,
      // and the flag is the only thing standing between it and an offer.
      const { client } = withRecent({
        entries: [row('handle-a', 'annual.pdf')],
        lastExitClean: true,
        lastSession: [{ handle: 'handle-b', name: 'draft.pdf', availability: 'available' }],
      });
      render(<App client={client} settings={freshSettings()} />);
      await act(async () => {
        await Promise.resolve();
      });

      expect(screen.queryByRole('button', { name: 'Reopen draft.pdf' })).toBeNull();
      // AND THE ROW IS STILL THERE, so the case is not passing because the list
      // failed to render at all.
      expect(screen.getByRole('button', { name: 'annual.pdf' })).toBeDefined();
    });

    describe('REOPEN MY DOCUMENTS AT START (viewing.restore-session)', () => {
      const SESSION = {
        entries: [row('handle-a', 'annual.pdf')],
        lastSession: [
          { handle: 'handle-b', name: 'draft.pdf', availability: 'available' },
          { handle: 'handle-c', name: 'notes.pdf', availability: 'available' },
        ],
      };
      /** The handles a start reopened, in the order it asked for them. */
      const reopened = (sent: readonly Sent[]): unknown[] =>
        sent.filter((call) => call.id === 'document.openRecent').map((call) => (call.params as { handle: unknown }).handle);
      const started = async (restore: boolean, lastExitClean: boolean): Promise<Sent[]> => {
        const { client, sent } = withRecent({ ...SESSION, lastExitClean });
        render(<App client={client} settings={freshSettings({ 'viewing.restore-session': restore })} />);
        await act(async () => {
          for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
        });
        return sent;
      };

      it('ON, after a clean close: every document that was open is reopened, in the order it was open', async () => {
        expect(reopened(await started(true, true))).toStrictEqual(['handle-b', 'handle-c']);
      });

      it('CONTROL: OFF, the same clean start reopens nothing — the start screen is where the launch lands', async () => {
        expect(reopened(await started(false, true))).toStrictEqual([]);
      });

      it('ON, after a CRASH: nothing is reopened unasked — the offer asks instead', async () => {
        const sent = await started(true, false);
        expect(reopened(sent)).toStrictEqual([]);
        expect(screen.getByRole('button', { name: 'Reopen draft.pdf' })).toBeDefined();
      });
    });

    it('CONTROL: an unclean run with NOTHING to reopen offers nothing', async () => {
      // The other half of the conjunction. An offer with no document behind it
      // is a control that cannot work — the display-only defect, arriving as a
      // message rather than as a button.
      const { client } = withRecent({ entries: [], lastExitClean: false });
      render(<App client={client} settings={freshSettings()} />);
      await act(async () => {
        await Promise.resolve();
      });

      expect(screen.queryByRole('button', { name: 'Reopen' })).toBeNull();
    });

    it('says so when a row’s handle is refused, and asks main for the list again rather than dropping the row', async () => {
      // A handle from a list held across a reload resolves to nothing this run minted. The reader gets a sentence, and
      // the list is read again — main still keeps the file, and the fresh read carries a handle this run knows.
      const sent: Sent[] = [];
      const client = clientOver((id, params) => {
        sent.push({ id, params });
        if (id === 'document.recent') {
          return Promise.resolve(
            ok({
              entries: [
                { handle: 'stale', name: 'annual.pdf', location: { within: null, folder: null }, openedAt: null, availability: 'available' },
              ],
              lastExitClean: true,
              lastSession: [],
            }),
          );
        }
        if (id === 'document.openRecent') return Promise.resolve(err({ code: 'unknown-handle' }));
        const answer = (OPEN_DOCUMENT_ANSWERS as Record<string, unknown>)[id] ?? OTHER_ANSWERS[id];
        if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
        return Promise.resolve(ok(answer));
      });
      render(<App client={client} settings={freshSettings()} />);
      await act(async () => {
        await Promise.resolve();
      });
      // COUNTED BEFORE THE CLICK, so the read the refusal causes is told apart from however many the mount made.
      const readsBefore = sent.filter((call) => call.id === 'document.recent').length;
      expect(readsBefore).toBeGreaterThan(0);

      await act(async () => {
        screen.getByRole('button', { name: 'annual.pdf' }).click();
        await new Promise((settle) => setTimeout(settle, 0));
      });

      expect(
        screen.getByText('That document could not be opened. It may have been moved or renamed.'),
      ).toBeDefined();
      // READ AGAIN, and the row is still there: main keeps it (ADR-0143).
      expect(sent.filter((call) => call.id === 'document.recent').length).toBeGreaterThan(readsBefore);
      expect(screen.getByRole('button', { name: 'annual.pdf' })).toBeDefined();
    });

    it('an UNAVAILABLE file is a card that says so, is disabled and opens nothing — listed, never hidden (ADR-0143)', async () => {
      const { client, sent } = withRecent({
        entries: [row('handle-gone', 'gone.pdf', 'unavailable'), row('handle-here', 'here.pdf')],
        lastExitClean: true,
        lastSession: [],
      });
      render(<App client={client} settings={freshSettings()} />);
      await act(async () => {
        await Promise.resolve();
      });

      const gone = screen.getByRole('button', { name: 'gone.pdf' });
      expect(gone.getAttribute('aria-disabled')).toBe('true');
      expect(document.getElementById(gone.getAttribute('aria-describedby') ?? '')?.textContent).toBe('Unavailable');
      // CONTROL: the file that is there is a card like any other.
      const here = screen.getByRole('button', { name: 'here.pdf' });
      expect(here.getAttribute('aria-disabled')).toBeNull();

      await act(async () => {
        gone.click();
        here.click();
        await Promise.resolve();
      });
      // THE AVAILABLE ONE ALONE was asked for — so a card that ignored its state, and a surface that sent nothing at
      // all, both fail.
      expect(sent.filter((call) => call.id === 'document.openRecent')).toStrictEqual([
        { id: 'document.openRecent', params: { handle: 'handle-here' } },
      ]);
    });
  });

  /**
   * The UI half of the wired-tools pair for `log.reveal`. The other half is
   * `shellLog.test.ts`, where a reveal reaches the platform with the log's own
   * directory, and `contractHandlers.test.ts`, where the handler asks once.
   */
  it('the REVEAL LOG control dispatches log.reveal, and nothing else', async () => {
    const { client, calls } = recordingClient({ kind: 'cancelled' });
    render(<App client={client} settings={freshSettings()} />);

    // WITH NO DOCUMENT OPEN, which is when somebody whose file will not open needs it: through the command palette
    // (Ctrl+K), since the start screen's footer no longer carries it.
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'k', ctrlKey: true }));
      await Promise.resolve();
    });
    const field = await vi.waitFor(() => {
      const found = document.querySelector('.m-palette-query');
      if (!(found instanceof HTMLInputElement)) throw new Error('the palette is not open yet');
      return found;
    });
    fireEvent.change(field, { target: { value: 'Reveal diagnostics log' } });
    // `act` with a promise it can settle: the choice dispatches an async `run`,
    // and without something for React to flush the assertion below reads the
    // call list before the command has reached the client.
    await act(() => {
      screen.getByRole('option', { name: /Reveal diagnostics log/u }).click();
      return Promise.resolve();
    });

    // THE WHOLE CALL LIST, not `toContain`. A control that also opened a
    // document, or dispatched twice, satisfies a containment assertion
    // perfectly — and dispatching twice is what a reveal wired into a render
    // rather than a click would do.
    expect(calls.filter((call) => call === 'log.reveal')).toEqual(['log.reveal']);
    expect(calls).not.toContain('document.openSeveral');
  });
});

describe('the first-run AI setup (E5 onboarding)', () => {
  /**
   * Mounts the shell with main answering which keys are stored, and with the stored settings
   * either loaded (`hydrate`) or not yet — the two facts the offer waits for.
   */
  async function started(stored: readonly string[], hydrate: Readonly<Record<string, unknown>> | null): Promise<SettingsStore> {
    const client = clientOver((id) => {
      if (id === 'settings.loadSecrets') return Promise.resolve(ok({ stored, available: true }));
      if (id === 'app.info') return Promise.resolve(ok({ version: '0.0.0', installChannel: 'development', userName: 'A. Tester', cloudProviders: ['onedrive', 'google-drive'], mediaFoundation: true, regionalLocale: 'en-GB', physicalMemory: 0 }));
      const answer = OTHER_ANSWERS[id];
      if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
      return Promise.resolve(ok(answer));
    });
    const settings = freshSettings();
    if (hydrate !== null) settings.hydrate(hydrate);
    render(<App client={client} settings={settings} />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    return settings;
  }

  const OFFER = 'Monstera has an AI assistant. Set it up with a key from a provider you choose?';
  const offer = (): HTMLElement | null => screen.queryByRole('region', { name: OFFER });

  // W11: the offer is part of the start screen, and NO DIALOG OPENS BY ITSELF. Reading only that the offer is drawn
  // would pass beside a dialog popped over the Open button, which is the defect; the absent dialog is the decision.
  it('OFFERS the setup on the start screen once the settings have loaded and no provider has a key — and opens nothing', async () => {
    await started([], {});
    // GET, not find: the same settle the controls below read absence after, so their absence
    // cannot be an offer that simply had not arrived yet.
    expect(offer()).not.toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    // BELOW the Open buttons, in the start area: what arrives late is after what a person may already be pressing.
    const start = document.querySelector('.m-start-area .m-start-screen');
    expect(start).not.toBeNull();
    expect(start?.compareDocumentPosition(screen.getByRole('region', { name: OFFER }))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('Set up… opens the one setup dialog, through the registered command', async () => {
    await started([], {});
    await act(async () => {
      within(screen.getByRole('region', { name: OFFER })).getByRole('button', { name: 'Set up…' }).click();
      await Promise.resolve();
    });
    expect(await screen.findByRole('dialog', { name: 'Set up the AI assistant' })).toBeTruthy();
  });

  it('Skip stores the person’s answer, and the offer goes', async () => {
    const settings = await started([], {});
    await act(async () => {
      within(screen.getByRole('region', { name: OFFER })).getByRole('button', { name: 'Skip' }).click();
      await Promise.resolve();
    });
    expect(settings.get(AI_SETUP_AT_START_SETTING_ID)).toBe(false);
    expect(offer()).toBeNull();
  });

  it('CONTROL: a provider key already stored means no offer', async () => {
    await started(['ai.gemini-key'], {});
    expect(offer()).toBeNull();
  });

  it('CONTROL: a person who SKIPPED — the stored false — is not asked again', async () => {
    await started([], { [AI_SETUP_AT_START_SETTING_ID]: false });
    expect(offer()).toBeNull();
  });

  it('CONTROL: before the stored settings load, nothing is offered — the fallback is not a person’s answer', async () => {
    await started([], null);
    expect(offer()).toBeNull();
  });

  it('CONTROL: a key that is not an AI provider’s — Azure Document Intelligence — does not count as set up', async () => {
    await started(['editing.azure-di-key'], {});
    expect(offer()).not.toBeNull();
  });
});

describe('the menu bar, in the shell (ADR-0107)', () => {
  it('draws v5-14’s menus in order over the application’s own registry — Home is not one', async () => {
    const { client } = answeringClient(OPEN_DOCUMENT_ANSWERS);
    render(<App client={client} settings={freshSettings()} />);
    await withDocumentOpen();
    const menus = within(screen.getByRole('menubar', { name: 'Menu bar' })).getAllByRole('menuitem');
    expect(menus.map((menu) => menu.textContent)).toStrictEqual([
      'File',
      'Edit',
      'View',
      'Organize',
      'Comment',
      'Forms',
      'Review',
      'Protect',
      'Tools',
      'Window',
      'Help',
    ]);
  });

  it('a READ-ONLY file is said as it opens, and Save a copy opens the copy in a tab BESIDE it (cloud-4 7b)', async () => {
    const COPY = asDocId('doc-annual-copy');
    const sent: Sent[] = [];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      if (id === 'document.fileAccess') {
        return Promise.resolve(ok({ access: (params as { docId: DocId }).docId === DOC ? 'read-only' : 'writable' }));
      }
      if (id === 'document.workOnCopy') {
        return Promise.resolve(
          ok({ kind: 'opened', docId: COPY, version: asDocVersion(1), byteLength: 1024, name: 'annual (copy).pdf' }),
        );
      }
      const answer = (OPEN_DOCUMENT_ANSWERS as Readonly<Record<string, unknown>>)[id];
      if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
      return Promise.resolve(ok(answer));
    });
    const { container } = render(<App client={client} settings={freshSettings()} />);
    await withDocumentOpen();

    const dialog = await screen.findByRole('dialog', { name: 'Changes cannot be saved to this file' });
    expect(within(dialog).getByText(/This file is read-only/u)).toBeDefined();
    await act(async () => {
      within(dialog).getByRole('button', { name: 'Save a copy…' }).click();
      await Promise.resolve();
    });

    await vi.waitFor(() => {
      expect(container.querySelector(`[data-tab="${COPY}"]`)).not.toBeNull();
    });
    // THE ORIGINAL STAYS OPEN: closing what the person opened is theirs.
    expect(container.querySelector(`[data-tab="${DOC}"]`)).not.toBeNull();
    expect(sent.filter((one) => one.id === 'document.workOnCopy')).toStrictEqual([
      { id: 'document.workOnCopy', params: { docId: DOC } },
    ]);
    // AND THE COPY WAS ASKED ABOUT TOO, as any document a person opens is.
    expect(sent.filter((one) => one.id === 'document.fileAccess').map((one) => one.params)).toStrictEqual([
      { docId: DOC },
      { docId: COPY },
    ]);
  });

  it('a CERTIFIED document says who certified it at its top, and the line’s button runs Check signatures on it (ADR-0291)', async () => {
    const { client, sent } = answeringClient({
      ...OPEN_DOCUMENT_ANSWERS,
      'document.certification': { certification: { level: 'form-fill', signer: 'Grace Hopper' }, signed: true },
      'document.signatures': { signatures: [], unreadable: false, fileChanged: false },
    });
    const { container } = render(<App client={client} settings={freshSettings()} />);
    await withDocumentOpen();

    const line = await vi.waitFor(() => {
      const found = container.querySelector<HTMLElement>('[data-document-layer="active"] [data-certification-line="certified"]');
      if (found === null) throw new Error('no line yet');
      return found;
    });
    expect(line.textContent).toContain('Certified by Grace Hopper, who allows only filling in its forms and signing it.');
    expect(sent.filter((one) => one.id === 'document.certification').map((one) => one.params)).toStrictEqual([{ docId: DOC }]);

    // THE REGISTERED COMMAND, run with the document on show: it reads that document's signatures.
    const before = sent.length;
    await act(async () => {
      within(line).getByRole('button', { name: 'Check signatures' }).click();
      await Promise.resolve();
    });
    await vi.waitFor(() => {
      expect(sent.slice(before).filter((one) => one.id === 'document.signatures').map((one) => one.params)).toStrictEqual([{ docId: DOC }]);
    });
  });

  it('CONTROL: an uncertified document has no line', async () => {
    const { client } = answeringClient(OPEN_DOCUMENT_ANSWERS);
    const { container } = render(<App client={client} settings={freshSettings()} />);
    await withDocumentOpen();
    await vi.waitFor(() => {
      expect(container.querySelector(`[data-tab="${DOC}"]`)).not.toBeNull();
    });
    expect(container.querySelector('[data-certification-line]')).toBeNull();
  });

  it('File › Start screen shows the start screen and KEEPS the document’s tab', async () => {
    const { client } = answeringClient(OPEN_DOCUMENT_ANSWERS);
    const { container } = render(<App client={client} settings={freshSettings()} />);
    await withDocumentOpen();
    expect(container.querySelector('.m-start-area')).toBeNull();

    await pressMenuItem('File', 'Start screen');
    expect(container.querySelector('.m-start-area')).not.toBeNull();
    expect(container.querySelector(`[data-tab="${DOC}"]`)).not.toBeNull();
  });

  it('Help › Check for updates asks main for the Store’s updates page, and for nothing else', async () => {
    const { client, sent } = answeringClient({ ...OPEN_DOCUMENT_ANSWERS, 'app.openStore': { opened: true } });
    render(<App client={client} settings={freshSettings()} />);
    await withDocumentOpen();
    const before = sent.length;

    await pressMenuItem('Help', 'Check for updates');
    expect(sent.slice(before)).toStrictEqual([{ id: 'app.openStore', params: { page: 'updates' } }]);
  });

  it('Edit › Cut with text selected in a FIELD runs the browser’s cut through main, and leaves the focus in the field', async () => {
    // THE WHOLE PATH, which no unit case crosses: the shell's own typing-focus tracker (with its menu predicate), the
    // registered verb, the menu bar's item, and `window.edit`. The units inject the field; this one is found.
    const { client, sent } = answeringClient({ ...OPEN_DOCUMENT_ANSWERS, 'window.edit': { done: true } });
    render(<App client={client} settings={freshSettings()} />);
    await withDocumentOpen();
    await openPanel('Search');
    const field = screen.getByLabelText<HTMLInputElement>('Find text');
    await act(async () => {
      fireEvent.change(field, { target: { value: 'needle' } });
      field.focus();
      field.setSelectionRange(0, 6);
      await Promise.resolve();
    });
    const before = sent.length;

    await pressMenuItem('Edit', 'Cut');
    expect(sent.slice(before).filter((call) => call.id === 'window.edit')).toStrictEqual([
      { id: 'window.edit', params: { action: 'cut' } },
    ]);
    expect(document.activeElement).toBe(field);
    // A CUT IS NOT A COPY TO CONFIRM: the text leaving the field is its effect.
    expect(screen.queryByText('Copied')).toBeNull();
  });

  /** Edit › Copy with text selected in the find field, main answering whether the copy ran. */
  async function copiedInField(done: boolean): Promise<readonly Sent[]> {
    const { client, sent } = answeringClient({ ...OPEN_DOCUMENT_ANSWERS, 'window.edit': { done } });
    render(<App client={client} settings={freshSettings()} />);
    await withDocumentOpen();
    await openPanel('Search');
    const field = screen.getByLabelText<HTMLInputElement>('Find text');
    await act(async () => {
      fireEvent.change(field, { target: { value: 'needle' } });
      field.focus();
      field.setSelectionRange(0, 6);
      await Promise.resolve();
    });
    const before = sent.length;
    const bar = screen.getByRole('menubar');
    await act(async () => {
      fireEvent.click(within(bar).getByRole('menuitem', { name: 'Edit' }));
      await Promise.resolve();
    });
    // BY ITS COMMAND: the Edit menu also lists the page's own text Copy (disabled here), under the same name.
    const item = screen.getAllByRole('menuitem', { name: 'Copy' }).find((each) => each.dataset['command'] === 'edit.copy');
    if (item === undefined) throw new Error('Edit › Copy is not in the menu');
    await act(async () => {
      fireEvent.click(item);
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });
    return sent.slice(before);
  }

  it('Edit › Copy says Copied once main says the copy ran — every copy’s one confirmation', async () => {
    const sent = await copiedInField(true);
    expect(sent.filter((call) => call.id === 'window.edit')).toStrictEqual([{ id: 'window.edit', params: { action: 'copy' } }]);
    expect(screen.getByText('Copied')).toBeTruthy();
  });

  it('CONTROL: a copy main says did not run says nothing', async () => {
    const sent = await copiedInField(false);
    expect(sent.some((call) => call.id === 'window.edit')).toBe(true);
    expect(screen.queryByText('Copied')).toBeNull();
  });
});

describe('the command line’s documents (a file association, Open with)', () => {
  it('the launch’s document opens as a tab at start, and a later launch’s when main says so — each asked for, never pushed', async () => {
    // THE EVENTS THE CASE DRIVES, as AppClose.test's: `push` delivers to whatever the app subscribed.
    const handlers = new Map<string, () => void>();
    const subscribe: EventSubscriber = (id, handler) => {
      handlers.set(id, handler as () => void);
      return () => {
        handlers.delete(id);
      };
    };
    const LATER = asDocId('doc-2');
    let asks = 0;
    const sent: Sent[] = [];
    const client = clientOver((id, params) => {
      sent.push({ id, params });
      if (id === 'document.openWaiting') {
        asks += 1;
        const docId = asks === 1 ? DOC : LATER;
        const name = asks === 1 ? 'launched.pdf' : 'later.pdf';
        return Promise.resolve(
          ok({
            opened:
              asks > 2 ? [] : [{ name, outcome: { kind: 'opened', docId, version: asDocVersion(1), byteLength: 1024, name } }],
          }),
        );
      }
      return Promise.resolve(ok((OPEN_DOCUMENT_ANSWERS as Record<string, unknown>)[id] ?? OTHER_ANSWERS[id] ?? { kind: 'cancelled' }));
    });
    const { container } = render(<App client={client} settings={freshSettings()} subscribe={subscribe} />);
    await act(async () => {
      await new Promise((settle) => setTimeout(settle, 0));
    });
    // ASKED ONCE AT START, and the answer became a tab — the page named nothing.
    expect(sent.filter((call) => call.id === 'document.openWaiting')).toStrictEqual([{ id: 'document.openWaiting', params: {} }]);
    expect(container.querySelector(`[data-tab="${DOC}"]`)).not.toBeNull();
    // CONTROL: the later document is not there until main says a later launch named it.
    expect(container.querySelector(`[data-tab="${LATER}"]`)).toBeNull();

    await act(async () => {
      handlers.get('document.opens-waiting')?.();
      await new Promise((settle) => setTimeout(settle, 0));
    });
    expect(asks).toBe(2);
    expect(container.querySelector(`[data-tab="${LATER}"]`)).not.toBeNull();
  });
});

describe('Settings › Viewing › Starting zoom (Part F)', () => {
  it('a document opens at the chosen zoom — and CONTROL: at 100% when nothing was chosen', async () => {
    for (const [chosen, shown] of [
      ['200pct', '200%'],
      [undefined, '100%'],
    ] as const) {
      const settings = freshSettings();
      if (chosen !== undefined) settings.set('viewing.starting-zoom', chosen);
      const { client } = answeringClient(OPEN_DOCUMENT_ANSWERS);
      const { container, unmount } = render(<App client={client} settings={settings} />);
      await withDocumentOpen();
      expect(container.querySelector('.m-status-zoom')?.textContent, String(chosen)).toBe(shown);
      unmount();
    }
  });
});

describe('Settings › Saving › Confirm before redacting (Part F)', () => {
  it('OFF, Apply redactions burns in this page at once; CONTROL: on by default, it opens the confirmation and sends nothing', async () => {
    for (const confirmOff of [true, false]) {
      const settings = freshSettings();
      if (confirmOff) settings.set('saving.confirm-redaction', false);
      const { client, sent } = answeringClient({
        ...OPEN_DOCUMENT_ANSWERS,
        'document.execute': { version: asDocVersion(2), byteLength: 2048, historyDropped: 0, boxed: [], more: 0, unsealedCopies: [], unsealedUndoCopies: 0 },
        // ONE MARK, so Apply has something to burn in: with none it says so and offers nothing (F-P1).
        'document.annotations': {
          version: asDocVersion(1),
          annotations: [
            {
              page: 0,
              index: 0,
              rect: { x0: 10, y0: 10, x1: 50, y1: 30 },
              inReplyTo: null,
              kind: 'redact',
              style: { colour: [0, 0, 0], opacity: 1, borderWidth: null },
              contents: '',
              authored: true,
              author: '',
              created: null,
              blend: 'normal',
            },
          ],
          next: null,
          truncated: false,
        },
      });
      const { unmount } = render(<App client={client} settings={settings} />);
      await withDocumentOpen();
      await pressCommand('Apply redactions', 'Protect');
      await act(async () => {
        await new Promise((settle) => setTimeout(settle, 0));
      });
      const executed = sent.filter((call) => call.id === 'document.execute');
      const dialog = screen.queryByRole('dialog', { name: 'Apply redactions' });
      if (confirmOff) {
        expect(dialog, 'no confirmation when it is off').toBeNull();
        expect(executed.map((call) => call.params)).toStrictEqual([
          // EVERY MARK, as the dialog says (the owner, 2026-11-10).
          { docId: DOC, command: { kind: 'applyRedactions', pages: 'all', cover: 'solid', images: 'pixels', keepTitle: false, keepBookmarks: false } },
        ]);
      } else {
        expect(dialog, 'the confirmation, by default').not.toBeNull();
        expect(executed).toStrictEqual([]);
      }
      unmount();
    }
  });
});

describe('Settings › Viewing › Zoom step (Part F)', () => {
  it('Zoom in steps by the chosen step — and CONTROL: by the ladder when nothing was chosen', async () => {
    // THE SEPARATING VALUES: from 100%, a 10-point step reads 110% and the ladder 125%, so a control that ignored
    // the setting would show the ladder's answer here. Ctrl+wheel is proven in `renderedScreen.pw.ts`: happy-dom's
    // WheelEvent carries no `ctrlKey` (measured 2026-09-28, `undefined`), so no wheel here can ask to zoom.
    for (const [chosen, button] of [
      ['10pct', '110%'],
      [undefined, '125%'],
    ] as const) {
      const settings = freshSettings();
      if (chosen !== undefined) settings.set('viewing.zoom-step', chosen);
      const { client } = answeringClient(OPEN_DOCUMENT_ANSWERS);
      const { container, unmount } = render(<App client={client} settings={settings} />);
      await withDocumentOpen();
      const zoom = (): string | null | undefined => container.querySelector('.m-status-zoom')?.textContent;
      expect(zoom(), String(chosen)).toBe('100%');

      const bar = container.querySelector('.m-status-bar');
      if (!(bar instanceof HTMLElement)) throw new Error('the status bar is drawn');
      await act(async () => {
        fireEvent.click(within(bar).getByRole('button', { name: 'Zoom in' }));
        await new Promise((settle) => setTimeout(settle, 0));
      });
      expect(zoom(), `${String(chosen)}: the button`).toBe(button);
      unmount();
    }
  });

  it('a step CHANGED while a document is open takes effect on the next Zoom in', async () => {
    // The commands are built once per registry; a registry not rebuilt on a new step keeps stepping by the old one.
    // Chosen before render, the case above cannot see that — this one changes it after the registry exists.
    const settings = freshSettings();
    const { client } = answeringClient(OPEN_DOCUMENT_ANSWERS);
    const { container } = render(<App client={client} settings={settings} />);
    await withDocumentOpen();
    await act(async () => {
      settings.set('viewing.zoom-step', '10pct');
      await new Promise((settle) => setTimeout(settle, 0));
    });
    const bar = container.querySelector('.m-status-bar');
    if (!(bar instanceof HTMLElement)) throw new Error('the status bar is drawn');
    await act(async () => {
      fireEvent.click(within(bar).getByRole('button', { name: 'Zoom in' }));
      await new Promise((settle) => setTimeout(settle, 0));
    });
    expect(container.querySelector('.m-status-zoom')?.textContent).toBe('110%');
  });
});

describe('the proof locale — every word on screen came through the catalogue (BUILD-PROMPT.md:721)', () => {
  /**
   * A text with what the proof locale marks taken out, INNERMOST FIRST. A message drawing another message's words as
   * a value nests one mark in another — a tip saying a command's title is `⟦⟦title⟧: press Ctrl+End.⟧` — and a pattern
   * ending at the first closing mark would take `⟦⟦title⟧` and leave the outer message's words as though unmarked.
   */
  function withoutMarked(text: string): string {
    let left = text;
    for (let before = ''; before !== left; ) {
      before = left;
      left = left.replace(/⟦[^⟦⟧]*⟧/gu, '');
    }
    return left;
  }

  it('takes out a mark nested in another, and still leaves a word outside every mark', () => {
    expect(withoutMarked('⟦⟦Ţîţļé⟧: þŕéšš Ctrl+End.⟧')).toBe('');
    // CONTROLS: a literal after a nested message, and one between two messages, are still left to be reported.
    expect(withoutMarked('⟦⟦Ţîţļé⟧ þŕéšš⟧ Literal')).toBe(' Literal');
    expect(withoutMarked('⟦þŕéšš ⟦Ţîţļé⟧⟧ and ⟦x⟧ Literal')).toBe(' and  Literal');
  });

  /**
   * Every visible text and every named attribute, with what the proof locale marks — `⟦…⟧` — taken out. What is
   * left and still has a word in it did not come from the catalogue.
   */
  function unmarked(): string[] {
    const found: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if (node.parentElement?.closest('script, style') !== null) continue;
      found.push(node.textContent ?? '');
    }
    for (const element of document.body.querySelectorAll('[aria-label], [title], [placeholder], [alt]')) {
      for (const name of ['aria-label', 'title', 'placeholder', 'alt']) {
        const value = element.getAttribute(name);
        if (value !== null) found.push(value);
      }
    }
    return found
      .map((text) => withoutMarked(text).trim())
      .filter((text) => /[A-Za-z]{2}/u.test(text));
  }

  /**
   * DATA, not interface: key names, which are English in every language (the keyboard row's stated limit), the
   * fixture's own file name, and the build's version. Listed, so a word that is not data cannot hide among them.
   */
  const DATA =
    /^(?:(?:Ctrl|Alt|Shift|Win)\+)*(?:[A-Z0-9]|F\d{1,2}|Esc|Escape|Enter|Tab|Delete|Backspace|Insert|Home|End|PageUp|PageDown|Plus|Space|(?:Arrow)?(?:Left|Right|Up|Down)|[=+\-/])$|^annual\.pdf$/u;

  function renderPseudo(client: ContractClient): void {
    activateCatalogue(PSEUDO_LOCALE, pseudoCatalogue(EN));
    render(<App client={client} settings={freshSettings()} />);
  }

  afterEach(() => {
    activateCatalogue('en', EN);
  });

  it('the start screen shows no word the catalogue did not give it', async () => {
    const { client } = recordingClient({ kind: 'cancelled' });
    renderPseudo(client);
    await act(async () => {
      await Promise.resolve();
    });
    const leaks = unmarked().filter((text) => !DATA.test(text));
    expect(leaks, `\n${leaks.join('\n')}\n`).toStrictEqual([]);
  });

  it('a document’s screen — ribbon, panels, status bar, tabs — shows none either', async () => {
    const { client } = answeringClient(OPEN_DOCUMENT_ANSWERS);
    renderPseudo(client);
    // OPENED BY THE BUTTON'S PROOF-LOCALE NAME, `withDocumentOpen`'s steps: its English name is not on screen here.
    await act(async () => {
      screen.getByRole('button', { name: pseudoMessage('Open PDF…') }).click();
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });
    // CONTROL: the document's screen is the one scanned — its tab carries the file name, and the ribbon's tools are
    // drawn, each named through the catalogue.
    expect(screen.getAllByText('annual.pdf').length).toBeGreaterThan(0);
    const tools = [...document.querySelectorAll('.m-ribbon [data-command]')];
    expect(tools.length).toBeGreaterThan(5);
    // AN ICON BUTTON (ADR-0194) DRAWS NO LABEL: its name is its aria-label, which comes through the catalogue too.
    const named = (tool: Element): string => (tool.textContent.trim() === '' ? (tool.getAttribute('aria-label') ?? '') : tool.textContent);
    expect(tools.every((tool) => named(tool).includes('⟦'))).toBe(true);
    const leaks = unmarked().filter((text) => !DATA.test(text));
    expect(leaks, `\n${leaks.join('\n')}\n`).toStrictEqual([]);
  });

  it('the keyboard shortcuts list — every command’s title — and Settings — every setting — show none either', async () => {
    const { client } = answeringClient({ ...OPEN_DOCUMENT_ANSWERS, ...SETTINGS_OPEN_ANSWERS });
    renderPseudo(client);
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', ctrlKey: true, bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
    const shortcuts = await screen.findByRole('table', {}, { timeout: 2000 });
    // CONTROL: the list is the registry's, well over a hundred rows, so an empty table cannot pass.
    expect(shortcuts.querySelectorAll('tbody tr').length).toBeGreaterThan(100);
    const inShortcuts = unmarked().filter((text) => !DATA.test(text));
    expect(inShortcuts, `\n${inShortcuts.join('\n')}\n`).toStrictEqual([]);
    await act(async () => {
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
      await Promise.resolve();
    });

    await act(async () => {
      screen.getByRole('button', { name: pseudoMessage('Settings') }).click();
      await Promise.resolve();
    });
    await screen.findByRole('dialog', { name: pseudoMessage('Settings') }, { timeout: 2000 });
    const inSettings = unmarked().filter((text) => !DATA.test(text));
    expect(inSettings, `\n${inSettings.join('\n')}\n`).toStrictEqual([]);
  });

  it('CONTROL: the scan sees a word that did not come through the catalogue', () => {
    const { client } = recordingClient({ kind: 'cancelled' });
    renderPseudo(client);
    const stray = document.createElement('p');
    stray.textContent = 'Plain English';
    document.body.append(stray);
    expect(unmarked()).toContain('Plain English');
    stray.remove();
  });
});

/**
 * ADR-0253: a window reloaded after its renderer ended asks why, and takes back the documents main holds. CONTROL: a
 * renderer that ended for any other reason is *Something went wrong* with main's reference, and its documents come back
 * at once.
 */
describe('a window reloaded after its renderer ended', () => {
  const HELD = {
    documents: [{ docId: DOC, version: asDocVersion(3), byteLength: 1024, name: 'annual.pdf', savedVersion: asDocVersion(2) }],
  };

  it('out of memory: the memory window with the computer’s figure, and the document’s tab back, unsaved, after it', async () => {
    const { client } = answeringClient({
      ...OPEN_DOCUMENT_ANSWERS,
      'app.rendererEnded': { kind: 'out-of-memory' as const, totalBytes: 8 * 1024 ** 3, availableBytes: 300 * 1024 ** 2, othersUsingMost: true },
      'document.held': HELD,
    });
    render(<App client={client} settings={freshSettings()} />);
    const window = await screen.findByRole('dialog', { name: 'Out of memory' });
    expect(within(window).getByText(/This computer has 8 GB of memory, and other programs were using most of it\./u)).toBeTruthy();
    // NOT YET: the documents come back when the person carries on.
    expect(document.querySelector(`[data-tab-select="${DOC}"]`)).toBeNull();
    await act(async () => {
      fireEvent.click(within(window).getByRole('button', { name: 'Try again' }));
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });
    const tab = document.querySelector(`[data-tab-select="${DOC}"]`);
    expect(tab?.textContent).toContain('annual.pdf');
    // UNSAVED, from main's two numbers: version 3 against the 2 its file holds.
    expect(document.querySelector(`[data-tab="${DOC}"]`)?.textContent).toMatch(/●|unsaved/iu);
  });

  it('CONTROL: any other ending is Something went wrong with its reference, and the document comes back at once', async () => {
    const answers: Record<string, unknown> = { ...OPEN_DOCUMENT_ANSWERS, 'document.held': HELD };
    const client = clientOver((id) => {
      if (id === 'app.rendererEnded') return Promise.resolve(err({ code: 'internal', incident: 'i9' }));
      const answer = answers[id];
      if (answer === undefined) throw new Error(`this fixture has no answer for ${id}`);
      return Promise.resolve(ok(answer));
    });
    render(<App client={client} settings={freshSettings()} />);
    const problem = await screen.findByRole('dialog', { name: 'That could not be done' });
    expect(within(problem).getByText('i9')).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Out of memory' })).toBeNull();
    await act(async () => {
      await Promise.resolve();
    });
    expect(document.querySelector(`[data-tab-select="${DOC}"]`)?.textContent).toContain('annual.pdf');
  });
});
