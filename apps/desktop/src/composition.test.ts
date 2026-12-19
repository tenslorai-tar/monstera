import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import {
  AI_MODELS_SETTING_ID,
  AI_PROVIDER_SETTING_ID,
  type AiModel,
  RECENT_PREVIEWS_SETTING_ID,
  REVIEW_PROMPTS_SETTING_ID,
} from '@monstera/contract';
import { asDocId } from '@monstera/shared';
import { afterAll, describe, expect, it } from 'vitest';

import { claudeModel, createShellDependencies } from './composition.js';
import { harnessSurfaces } from './harnessComposition.js';
import { type PictureFiles, pictureName } from './recentPictures.js';
import { createEphemeralSettings } from './settingsFile.js';
import type { ShellLog } from './shellLog.js';
import type { BakedAppInfo as AppInfo } from './contractHandlers.js';

/**
 * The composition root, exercised through the handlers it returns.
 *
 * ## Why these cases live here and not beside `openEngineSession`
 *
 * Every piece below is proven in its own file: the supervisor's bound, the
 * handler's outcomes, the service's open. What none of them can answer is
 * whether this root **joined them up** — and finding KKKK-3 is what that costs
 * when it has not. For one commit `document.open` was registered while nothing
 * asked for a session, so an opened document reached `document.execute` with no
 * entry at all and the renderer was told `internal`, which the contract defines
 * as a defect rather than an outcome.
 *
 * A case against either half alone would have passed throughout. This is the
 * first caller of the assembled graph, which is the only place the join is
 * visible.
 *
 * ## No engine platform, which is the configuration these cases are ABOUT
 *
 * `createShellDependencies` is called with no `EngineHostPlatform`, exactly as
 * every unit test and every non-Windows run calls it. A host cannot be built,
 * so session creation fails — and the property under test is that failing is a
 * **decided** state rather than an absent one.
 */
const appInfo: AppInfo = { version: '0.0.0', installChannel: 'development', userName: 'A. Tester' };

// THE DESTINATION PICKER MOVED TO `harnessComposition.ts`, with its reason:
// every case here is about opening, poisoning or handler assembly and none
// writes a copy, so a stub returning a plausible path would let a case that
// accidentally reached it write a file on a developer's disk while passing.
// It was a copy in three harnesses and two test files; it is one object now.

const scratch = mkdtempSync(join(tmpdir(), 'monstera-composition-'));

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** A file the service can open. Main never parses, so any bytes are a document. */
function aDocument(name: string): string {
  const path = join(scratch, name);
  writeFileSync(path, '%PDF-1.7\n');
  return path;
}

describe('the detailed log, as the composition root assembles it (ADR-0119)', () => {
  /** A log that records the lines written to it, in the shape `createShellLog` answers. */
  function recordingLog(lines: string[]): ShellLog {
    return {
      directory: 'no directory: the lines are held here',
      failures: () => undefined,
      incidents: () => undefined,
      reveal: () => Promise.resolve(false),
      write: (kind, detail) => {
        lines.push(`${kind} ${detail}`);
      },
    };
  }

  it('reads the GRAPH’S OWN settings, is turned on by the graph’s own save, and writes through the graph’s log', async () => {
    // The unit cases hand the observer a store and a writer; this is the one place the root's choice of WHICH store
    // and WHICH writer is crossed. A root that built it over a store of its own, or wrote to stderr, passes those.
    const lines: string[] = [];
    const settings = createEphemeralSettings();
    const deps = createShellDependencies({
      ...harnessSurfaces('the composition test'),
      appInfo,
      settings,
      log: recordingLog(lines),
    });

    // THROUGH THE GRAPH'S OWN HANDLERS, which is where the observer is applied: the save the renderer makes is what
    // turns it on, and the request after it is written.
    await deps.handlers['app.info']({});
    expect(lines).toStrictEqual([]);

    const saved = { values: { 'advanced.log-detail': 'detailed' } };
    expect(await deps.handlers['settings.save'](saved)).toStrictEqual({ ok: true, value: { stored: true } });
    await deps.handlers['app.info']({});
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^REQUEST settings\.save ok \d+ms$/u);
    expect(lines[1]).toMatch(/^REQUEST app\.info ok \d+ms$/u);
  });

  it('CONTROL: a graph with no log answers as before', async () => {
    const deps = createShellDependencies({ ...harnessSurfaces('the composition test'), appInfo });
    expect((await deps.handlers['app.info']({})).ok).toBe(true);
  });
});

/**
 * app.info's cloud providers are the ones cloud storage is given clients for, worked out from the same value here, so
 * the two cannot disagree: a command offered for a provider whose sign-in answers *not configured* is the defect.
 */
describe('app.info, as the root works it out', () => {
  const answer = async (deps: ReturnType<typeof createShellDependencies>) => {
    const info = await deps.handlers['app.info']({});
    if (!info.ok) throw new Error('app.info refused');
    return info.value;
  };

  it('reports the providers the cloud composition carries clients for, and no other', async () => {
    const deps = createShellDependencies({
      ...harnessSurfaces('the composition test'),
      appInfo,
      cloud: { clients: { onedrive: { clientId: 'an-id' }, 'google-drive': null }, workingDirectory: join(scratch, 'cloud') },
    });
    expect((await answer(deps)).cloudProviders).toStrictEqual(['onedrive']);
  });

  // CONTROL: with no cloud composition at all — a harness, a unit test — no provider is reported, where the harnesses
  // used to claim both while their cloud storage answered *not configured* to every call.
  it('reports none for a graph given no cloud clients, and the Media Foundation answer it was given', async () => {
    const full = await answer(createShellDependencies({ ...harnessSurfaces('the composition test'), appInfo }));
    expect(full.cloudProviders).toStrictEqual([]);
    expect(full.mediaFoundation).toBe(true);
    const nEdition = await answer(createShellDependencies({ ...harnessSurfaces('the composition test'), appInfo, mediaFoundation: false }));
    expect(nEdition.mediaFoundation).toBe(false);
  });
});

describe('the title bar overlay, through the assembled handlers', () => {
  it('answers applied:false before a window is attached, then paints the attached window with exactly what crossed', async () => {
    // The join only this root makes: the handler's surface reads the holder `attachWindow` writes. Asserted as the
    // CALL the window received, not the answer alone — an answer of `true` from a surface that painted nothing
    // is what a holder read at the wrong moment would produce.
    const deps = createShellDependencies({ ...harnessSurfaces('the composition test'), appInfo });
    const overlay = { color: '#141618', symbolColor: '#e6e8e6', height: 33 };

    const before = await deps.handlers['window.titleBarOverlay'](overlay);
    expect(before).toStrictEqual({ ok: true, value: { applied: false } });

    const painted: unknown[] = [];
    deps.attachWindow({
      setTitleBarOverlay: (given) => {
        painted.push(given);
      },
      close: () => undefined,
      askToClose: () => false,
      edit: () => undefined,
    });
    const after = await deps.handlers['window.titleBarOverlay'](overlay);
    expect(after).toStrictEqual({ ok: true, value: { applied: true } });
    expect(painted).toStrictEqual([overlay]);
  });
});

describe('the browser’s edit commands, through the assembled handlers', () => {
  it('answers done:false before a window is attached, then runs exactly the verb asked for, once', async () => {
    // The overlay case's join, for *Copy* and the menu bar's edits: asserted as the CALL the window
    // received, because `done: true` from a root that wired the handler to nothing reads the same —
    // and as the VERB, because a root that ran `copy` for every action would answer the same too.
    const deps = createShellDependencies({ ...harnessSurfaces('the composition test'), appInfo });
    expect(await deps.handlers['window.edit']({ action: 'copy' })).toStrictEqual({ ok: true, value: { done: false } });

    const ran: string[] = [];
    deps.attachWindow({
      setTitleBarOverlay: () => undefined,
      close: () => undefined,
      askToClose: () => false,
      edit: (action) => {
        ran.push(action);
      },
    });
    expect(await deps.handlers['window.edit']({ action: 'copy' })).toStrictEqual({ ok: true, value: { done: true } });
    expect(await deps.handlers['window.edit']({ action: 'paste' })).toStrictEqual({ ok: true, value: { done: true } });
    expect(ran).toStrictEqual(['copy', 'paste']);
  });
});

describe('the Store application’s pages, through the assembled handlers', () => {
  it('opens exactly the page named — Check for updates reaches the updates page — and answers false with no opener', async () => {
    // AS THE CALL THE OPENER RECEIVED, for the edit case's reason: `opened: true` from a root that ignored the name
    // and opened the review page reads the same.
    const asked: string[] = [];
    const deps = createShellDependencies({
      ...harnessSurfaces('the composition test'),
      appInfo,
      openStore: (page) => {
        asked.push(page);
        return Promise.resolve(true);
      },
    });
    expect(await deps.handlers['app.openStore']({ page: 'updates' })).toStrictEqual({ ok: true, value: { opened: true } });
    expect(asked).toStrictEqual(['updates']);

    const without = createShellDependencies({ ...harnessSurfaces('the composition test'), appInfo });
    expect(await without.handlers['app.openStore']({ page: 'updates' })).toStrictEqual({ ok: true, value: { opened: false } });
  });
});

describe('About’s source link, through the assembled handlers (ADR-0276)', () => {
  it('opens the RUNNING version’s tag, and a development build the repository', async () => {
    // THE VERSION CROSSES THE ROOT: `webPages.test.ts` proves the address for a version, and only a case through the
    // assembled handlers can see the root hand it the running version rather than none.
    const opened: string[] = [];
    const surfaces = {
      ...harnessSurfaces('the composition test'),
      openInBrowser: (url: string) => {
        opened.push(url);
        return Promise.resolve();
      },
    };
    const packaged = createShellDependencies({ ...surfaces, appInfo: { ...appInfo, version: '1.1.2610.0', installChannel: 'store' } });
    await packaged.handlers['app.openWebPage']({ page: 'source' });
    const development = createShellDependencies({ ...surfaces, appInfo });
    await development.handlers['app.openWebPage']({ page: 'source' });
    expect(opened).toStrictEqual(['https://github.com/tenslorai-tar/monstera/tree/v1.1.2610.0', 'https://github.com/tenslorai-tar/monstera']);
  });
});

describe('the command line’s documents, through the assembled handlers', () => {
  it('the first launch’s paths and a later launch’s reach the ONE queue the page asks, each opened once', async () => {
    // FILES THAT DO NOT EXIST, so the open route answers `absent` without an engine: what this case is about is that
    // both entries reach the channel, and in order — not what opening a PDF does, which is contractHandlers.test's.
    const first = resolve('launch-first', 'missing-one.pdf');
    const later = resolve('launch-later', 'missing-two.pdf');
    const deps = createShellDependencies({
      ...harnessSurfaces('the composition test'),
      appInfo,
      launchDocuments: [first],
    });
    expect(await deps.handlers['document.openWaiting']({})).toStrictEqual({
      ok: true,
      value: { opened: [{ name: 'missing-one.pdf', outcome: { kind: 'absent' } }] },
    });

    deps.documentsLaunched([later]);
    expect(await deps.handlers['document.openWaiting']({})).toStrictEqual({
      ok: true,
      value: { opened: [{ name: 'missing-two.pdf', outcome: { kind: 'absent' } }] },
    });

    // CONTROL: nothing left, so nothing is opened again.
    expect(await deps.handlers['document.openWaiting']({})).toStrictEqual({ ok: true, value: { opened: [] } });
  });
});

describe('the update check, through the assembled handlers (ADR-0110)', () => {
  it('this build is LIVE: a Store build asks the live address ONCE however often the page asks (2026-11-17)', async () => {
    // A STORE BUILD, on, with a fetch that counts and answers nothing: what reached it is the production wiring's address.
    const urls: string[] = [];
    const deps = createShellDependencies({
      ...harnessSurfaces('the composition test'),
      appInfo: { ...appInfo, installChannel: 'store' },
      fetchUpdateManifest: (url) => {
        urls.push(url);
        return Promise.reject(new Error('the composition test serves no manifest'));
      },
    });
    // NO ANSWER IS UNKNOWN, which shows a person nothing.
    expect(await deps.handlers['app.updateStatus']({})).toStrictEqual({ ok: true, value: { status: { kind: 'unknown' } } });
    expect(await deps.handlers['app.updateStatus']({})).toStrictEqual({ ok: true, value: { status: { kind: 'unknown' } } });
    expect(await deps.handlers['app.acknowledgeSecurityUpdate']({})).toStrictEqual({ ok: true, value: { acknowledged: false } });
    expect(urls).toStrictEqual(['https://monsterapdf.com/updates/v1/store.json']);
  });

  it('a development build answers none, the channel with no provider behind it', async () => {
    const deps = createShellDependencies({ ...harnessSurfaces('the composition test'), appInfo });
    expect(await deps.handlers['app.updateStatus']({})).toStrictEqual({ ok: true, value: { status: { kind: 'none' } } });
  });

  it('the indicator’s listing is a Store page the opener receives by name', async () => {
    const asked: string[] = [];
    const deps = createShellDependencies({
      ...harnessSurfaces('the composition test'),
      appInfo,
      openStore: (page) => {
        asked.push(page);
        return Promise.resolve(true);
      },
    });
    expect(await deps.handlers['app.openStore']({ page: 'listing' })).toStrictEqual({ ok: true, value: { opened: true } });
    expect(asked).toStrictEqual(['listing']);
  });
});

describe('closing the window, through the assembled handlers and the shell’s hook', () => {
  it('holds the platform’s close and asks the page, then lets exactly the confirmed close through', async () => {
    // THE JOIN ONLY THIS ROOT MAKES: `closeRequested` (what main.ts binds to the window's close)
    // and `window.close` (what the renderer calls) are two ends of one gate, and a root that built
    // two gates would pass each end's own test while never letting a confirmed close through.
    const deps = createShellDependencies({ ...harnessSurfaces('the composition test'), appInfo });
    let asked = 0;
    let closed = 0;
    deps.attachWindow({
      setTitleBarOverlay: () => undefined,
      close: () => {
        closed += 1;
      },
      askToClose: () => {
        asked += 1;
        return true;
      },
      edit: () => undefined,
    });

    // THE RENDERER SAYS IT IS LISTENING FIRST, as it does at mount: before that the gate lets a
    // close through rather than spending a request on a page that is not subscribed.
    expect(await deps.handlers['window.closeListening']({})).toStrictEqual({ ok: true, value: { acknowledged: true } });

    expect(deps.closeRequested()).toBe(false);
    expect(asked).toBe(1);

    const answer = await deps.handlers['window.close']({});
    expect(answer).toStrictEqual({ ok: true, value: { closing: true } });
    expect(closed).toBe(1);
    expect(deps.closeRequested()).toBe(true);
    // CONTROL: the confirmed close did not ask again.
    expect(asked).toBe(1);
  });

  it('lets the platform’s close through while the renderer has NOT said it is listening, asking nobody', () => {
    // The join only this root makes, and the one `proof:shell` hung on: a quit that arrives
    // before the page subscribes must not be held for an answer that was delivered to nobody.
    const deps = createShellDependencies({ ...harnessSurfaces('the composition test'), appInfo });
    let asked = 0;
    deps.attachWindow({
      setTitleBarOverlay: () => undefined,
      close: () => undefined,
      askToClose: () => {
        asked += 1;
        return true;
      },
      edit: () => undefined,
    });

    expect(deps.closeRequested()).toBe(true);
    // ASSERTED AS THE CALL: a root that asked and let the close through anyway reads the same here.
    expect(asked).toBe(0);
  });

  it('answers closing:false and closes nothing when no window is attached', async () => {
    const deps = createShellDependencies({ ...harnessSurfaces('the composition test'), appInfo });
    expect(await deps.handlers['window.close']({})).toStrictEqual({ ok: true, value: { closing: false } });
    // With no page to ask, the platform's close goes through rather than hanging.
    expect(deps.closeRequested()).toBe(true);
  });
});

describe('the composition root, with no engine host platform', () => {
  it('leaves an opened document POISONED rather than sessionless', async () => {
    const { handlers } = createShellDependencies({
      ...harnessSurfaces('the composition test'),
      appInfo,
      pickDocument: () => Promise.resolve(aDocument('poisoned.pdf')),
    });

    const opened = await handlers['document.open']({});
    expect(opened.ok).toBe(true);
    if (!opened.ok || opened.value.kind !== 'opened') throw new Error('the document did not open');

    // Queues BEHIND the session entry, because both run in this document's
    // lane and the entry was queued before `document.open` returned. So this
    // observes the settled state without waiting on anything.
    const executed = await handlers['document.execute']({
      docId: opened.value.docId,
      command: { kind: 'rotatePages', pages: [1], quarterTurns: 1 },
    });

    // THE WHOLE CASE IS THE CODE, and `internal` is the value that must not
    // appear: it is what a document with no supervisor entry produces, and it
    // reaches the renderer as an inconsistency rather than as something a user
    // can be told. `document-poisoned` is declared.
    expect(executed.ok).toBe(false);
    if (executed.ok) throw new Error('the command should not have succeeded');
    expect(executed.error.code).toBe('document-poisoned');
  });

  it('SAVE IS REACHABLE, and refuses through the same guard as a command', async () => {
    // KKKK-3's shape is why this exists rather than a unit test alone: a
    // channel can be registered while nothing runs the path behind it, and
    // every kernel-level case still passes. This drives the real handler map,
    // so it fails if `document.save` is declared and unwired — and it asserts
    // the DECLARED code, because `internal` is what an unwired or half-wired
    // path produces and it reaches the renderer as an inconsistency.
    const { handlers } = createShellDependencies({
      ...harnessSurfaces('the composition test'),
      appInfo,
      pickDocument: () => Promise.resolve(aDocument('unsaveable.pdf')),
    });

    const opened = await handlers['document.open']({});
    expect(opened.ok).toBe(true);
    if (!opened.ok || opened.value.kind !== 'opened') throw new Error('the document did not open');

    // `false`: the path that asks the host about signatures first — so a poisoned document is refused before it.
    const saved = await handlers['document.save']({ docId: opened.value.docId, breakSignatures: false });

    // A DECLARED code, not the order. This case was written asserting that
    // poison is read before the session and does not prove it: mutating the
    // order left it green, because against the real supervisor a document with
    // no entry has no failure count either, so the two guards cannot both be
    // reachable. What it does prove is that the path runs and answers something
    // the renderer can act on — see `save`'s comment for why the order is kept.
    expect(saved.ok).toBe(false);
    if (saved.ok) throw new Error('the save should not have succeeded');
    expect(saved.error.code).toBe('document-poisoned');
  });

  it('CONTROL: a document that never opened is refused by a DIFFERENT declared code', async () => {
    // Without this, the case above passes for any refusal at all — and
    // `document-not-open` is the refusal that was already there before a
    // session was ever asked for. Two declared codes that are not the same
    // code is what separates *the supervisor decided* from *the service
    // refused first*.
    const { handlers } = createShellDependencies({
      ...harnessSurfaces('the composition test'),
      appInfo,
      pickDocument: () => Promise.resolve(null),
    });

    const executed = await handlers['document.execute']({
      // A well-formed DocId the service has never issued.
      docId: asDocId('0'.repeat(64)),
      command: { kind: 'rotatePages', pages: [1], quarterTurns: 1 },
    });

    expect(executed.ok).toBe(false);
    if (executed.ok) throw new Error('the command should not have succeeded');
    expect(executed.error.code).toBe('document-not-open');
  });

  it('poisons each document on its own, so one failure is not the app', async () => {
    // The bound is PER DOCUMENT (Decision 9a), and a supervisor that counted
    // globally would poison the second document on the first one's failures
    // while producing exactly the same answer for the first. The observable
    // that separates them is the second document reaching the same terminal
    // state by its own route rather than inheriting one.
    const paths = [aDocument('one.pdf'), aDocument('two.pdf')];
    let next = 0;
    const { handlers } = createShellDependencies({
      ...harnessSurfaces('the composition test'),
      appInfo,
      pickDocument: () => Promise.resolve(paths[next++] ?? null),
    });

    const first = await handlers['document.open']({});
    const second = await handlers['document.open']({});
    if (!first.ok || first.value.kind !== 'opened') throw new Error('the first did not open');
    if (!second.ok || second.value.kind !== 'opened') throw new Error('the second did not open');
    expect(second.value.docId).not.toBe(first.value.docId);

    for (const docId of [first.value.docId, second.value.docId]) {
      const executed = await handlers['document.execute']({
        docId,
        command: { kind: 'rotatePages', pages: [1], quarterTurns: 1 },
      });
      expect(executed.ok).toBe(false);
      if (executed.ok) throw new Error('the command should not have succeeded');
      expect(executed.error.code).toBe('document-poisoned');
    }
  });
});

describe('the Store rating prompt, as the root wires it (E3)', () => {
  it('the STORE build rates through the Store application; every other build opens the web listing', async () => {
    // EVERY PAGE THE OPENER RECEIVED, not a count of one page: a web build that opened any other Store page must show
    // here, and a filter on `review` would have hidden it.
    const pages: string[] = [];
    const browsed: string[] = [];
    const rootFor = (installChannel: AppInfo['installChannel']) =>
      createShellDependencies({
        ...harnessSurfaces('the composition test'),
        appInfo: { ...appInfo, installChannel },
        engagementFile: createEphemeralSettings(),
        openStore: (page) => {
          pages.push(page);
          return Promise.resolve(true);
        },
        openInBrowser: (url) => {
          browsed.push(url);
          return Promise.resolve();
        },
      });

    await rootFor('store').handlers['app.review']({ action: 'rate' });
    // THE REVIEW PAGE, by name: the rating prompt asks for that page and no other.
    expect([pages, browsed.length]).toStrictEqual([['review'], 0]);

    await rootFor('web').handlers['app.review']({ action: 'rate' });
    expect(pages).toStrictEqual(['review']);
    expect(browsed).toStrictEqual(['https://apps.microsoft.com/detail/9NHV3B1PV3XS']);
  });

  it('a record that is due asks — and the Settings toggle the page writes is the one the root reads', async () => {
    // A RECORD E3 SAYS IS DUE: installed ten days ago, four sessions, never prompted. Without the due answer
    // first, the toggle's `false` below would be the answer a record that is never due gives anyway.
    const engagementFile = createEphemeralSettings();
    engagementFile.write({ installDate: Date.now() - 10 * 86_400_000, sessions: 4, promptCount: 0 });
    const deps = createShellDependencies({ ...harnessSurfaces('the composition test'), appInfo, engagementFile });
    expect(await deps.handlers['app.reviewPrompt']({})).toStrictEqual({ ok: true, value: { asks: 'review' } });

    const again = createEphemeralSettings();
    again.write({ installDate: Date.now() - 10 * 86_400_000, sessions: 4, promptCount: 0 });
    const off = createShellDependencies({ ...harnessSurfaces('the composition test'), appInfo, engagementFile: again });
    await off.handlers['settings.save']({ values: { [REVIEW_PROMPTS_SETTING_ID]: false } });
    expect(await off.handlers['app.reviewPrompt']({})).toStrictEqual({ ok: true, value: { asks: 'nothing' } });
  });

  it('CONTROL: a root with no engagement record opens nothing and records nothing', async () => {
    // NOT *is never due*, which a fresh record also answers — one session, installed now. What only the
    // absent record does is decline a rating without reaching for the Store: a root that built a record
    // anyway would open the web listing here.
    const browsed: string[] = [];
    const deps = createShellDependencies({
      ...harnessSurfaces('the composition test'),
      appInfo: { ...appInfo, installChannel: 'web' },
      openInBrowser: (url) => {
        browsed.push(url);
        return Promise.resolve();
      },
    });
    expect(await deps.handlers['app.review']({ action: 'rate' })).toStrictEqual({ ok: true, value: { opened: false } });
    expect(browsed).toStrictEqual([]);
    // AND IT NEVER ASKS. Not discriminating on its own — a fresh record answers the same — but it is the behaviour,
    // and nothing else pins it since the case that did was retired (the stage audit of 1e1bfad..e24eca0e).
    expect(await deps.handlers['app.reviewPrompt']({})).toStrictEqual({ ok: true, value: { asks: 'nothing' } });
  });
});

describe('the recent cards’ pictures, as the root wires them (ADR-0100)', () => {
  /** A picture folder in memory, handed in as `entry.ts` hands the real one. */
  function memoryFolder(): PictureFiles & { readonly held: Map<string, Uint8Array> } {
    const held = new Map<string, Uint8Array>();
    return {
      held,
      write: (name, bytes) => held.set(name, bytes),
      read: (name) => (held.has(name) ? new Uint8Array(held.get(name) ?? []) : null),
      remove: (name) => held.delete(name),
      names: () => [...held.keys()],
    };
  }

  it('an entry LEAVING the list takes its picture with it — the store’s listener, registered by the root', async () => {
    // THE JOIN ONLY THIS ROOT MAKES: the recent store says which paths left, and the pictures delete theirs.
    // The handler cases wire the same join in their own harness; this is the one the product runs.
    const folder = memoryFolder();
    const surfaces = harnessSurfaces('the composition test');
    surfaces.recent.record({ path: 'C:/docs/a.pdf', name: 'a.pdf' });
    folder.write(pictureName('C:/docs/a.pdf'), Uint8Array.of(0xff, 0xd8));
    const deps = createShellDependencies({ ...surfaces, appInfo, recentPictureFiles: folder });

    await deps.handlers['document.clearRecent']({});

    expect(folder.held.size).toBe(0);
  });

  it('the Privacy setting, turned off through the channel, empties the folder — the id the root reads is the page’s', async () => {
    const folder = memoryFolder();
    const surfaces = harnessSurfaces('the composition test');
    surfaces.recent.record({ path: 'C:/docs/a.pdf', name: 'a.pdf' });
    folder.write(pictureName('C:/docs/a.pdf'), Uint8Array.of(0xff, 0xd8));
    const deps = createShellDependencies({ ...surfaces, appInfo, recentPictureFiles: folder });

    // CONTROL: a settings write that leaves it on deletes nothing.
    await deps.handlers['settings.save']({ values: { [RECENT_PREVIEWS_SETTING_ID]: true } });
    expect(folder.held.size).toBe(1);

    await deps.handlers['settings.save']({ values: { [RECENT_PREVIEWS_SETTING_ID]: false } });
    expect(folder.held.size).toBe(0);
  });
});

describe('the Claude recogniser’s model (ADR-0117)', () => {
  const model = (id: string, vision: boolean | null): AiModel => ({ id, label: id, capabilities: { vision, streaming: null } });

  it('is Anthropic’s CHOSEN entry — whatever provider the Assistant is on — and nothing is listed to find it', async () => {
    const settings = createEphemeralSettings();
    settings.write({ [AI_PROVIDER_SETTING_ID]: 'openai', [AI_MODELS_SETTING_ID]: { openai: 'gpt-x', anthropic: 'chosen-one' } });
    let listed = 0;
    const answer = await claudeModel(settings, 'k', () => {
      listed += 1;
      return Promise.resolve({ models: [model('listed-first', true)] });
    });
    expect(answer).toBe('chosen-one');
    expect(listed).toBe(0);
  });

  it('with none chosen, is defaultModel of ANTHROPIC’S list for a use that reads images — no id written here', async () => {
    // THE SEPARATING LIST: its first entry says it has no vision, so a rule ignoring the use would answer it.
    const answer = await claudeModel(createEphemeralSettings(), 'k', () =>
      Promise.resolve({ models: [model('blind', false), model('sees', null)] }),
    );
    expect(answer).toBe('sees');
  });

  it('refuses as `unavailable` when Anthropic lists nothing that reads images, rather than sending one that cannot', async () => {
    await expect(
      claudeModel(createEphemeralSettings(), 'k', () => Promise.resolve({ models: [model('blind', false)] })),
    ).rejects.toMatchObject({ reason: 'unavailable' });
  });
});
